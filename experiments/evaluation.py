"""Paired Monte Carlo evaluation with conditional metric sample counts."""

import csv
import io
import math

import numpy as np
from scipy.stats import t

from optimisation.solver import loss
from simulation.engine import simulate
from simulation.interventions import placements, plan_cost


def interval(values):
    samples = np.array([item for item in values if item is not None], dtype=float)
    n = len(samples)
    if not n:
        return {"mean": None, "low": None, "high": None, "n": 0}
    mean = float(samples.mean())
    if n == 1:
        return {"mean": mean, "low": None, "high": None, "n": 1}
    margin = float(t.ppf(0.975, n - 1) * samples.std(ddof=1) / math.sqrt(n))
    return {"mean": mean, "low": mean - margin, "high": mean + margin, "n": n}


def experiment(road, config, plan, runs, weather_modes, progress=lambda _: None):
    treatments = {
        "Baseline": [],
        "Static signage": ["speed-limit"],
        "Dynamic advisory": ["dynamic"],
        "GhostRoad": ["ghost"],
        "RoadPatch plan": plan,
    }
    samples = []
    keys = list(treatments)
    for index in range(runs):
        seed = config["seed"] + index
        weather = weather_modes[index % len(weather_modes)]
        for label, package in treatments.items():
            results = simulate(
                road, {**config, "seed": seed, "weather": weather}, package
            )["metrics"]
            cost, maintenance = plan_cost(placements(road, package))
            samples.append(
                {
                    "seed": seed,
                    "weather": weather,
                    "treatment": label,
                    **results,
                    "loss": loss(results),
                    "cost": cost,
                    "maintenance": maintenance,
                }
            )
        if index % max(1, runs // 20) == 0:
            progress((index + 1) / runs)
    metrics = [key for key in samples[0] if key not in ("seed", "weather", "treatment")]
    groups = {key: [row for row in samples if row["treatment"] == key] for key in keys}
    summary = {
        key: {metric: interval([row[metric] for row in rows]) for metric in metrics}
        for key, rows in groups.items()
    }
    deltas = {
        key: {
            metric: interval(
                [
                    right[metric] - left[metric]
                    if right[metric] is not None and left[metric] is not None
                    else None
                    for left, right in zip(groups["Baseline"], rows)
                ]
            )
            for metric in metrics
        }
        for key, rows in groups.items()
        if key != "Baseline"
    }
    sensitivity = {
        weather: {
            key: {
                metric: interval(
                    [row[metric] for row in rows if row["weather"] == weather]
                )
                for metric in ("collisions", "conflicts", "loss", "travel_time")
            }
            for key, rows in groups.items()
        }
        for weather in weather_modes
    }
    return {
        "runs": runs,
        "sample_count": len(samples),
        "seed_start": config["seed"],
        "weather_modes": weather_modes,
        "road_id": road["id"],
        "configuration": config,
        "plan": placements(road, plan),
        "summary": summary,
        "paired_deltas": deltas,
        "sensitivity": sensitivity,
        "samples": samples,
        "failure_cases": [
            row
            for row in samples
            if row["treatment"] == "RoadPatch plan" and row["collisions"] > 0
        ][:20],
        "limitations": "95% Student t intervals describe model samples and are not field estimates. TTC and PET condition on defined observations.",
    }


def to_csv(result):
    output = io.StringIO()
    writer = csv.DictWriter(
        output, fieldnames=list(result["samples"][0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(result["samples"])
    return output.getvalue()
