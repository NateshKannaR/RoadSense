"""Paired Monte Carlo evaluation with transition, vehicle-class, and sensitivity analysis."""

import csv
import io
import math
from collections import defaultdict
from itertools import combinations

import numpy as np
from scipy.stats import t

from optimisation.solver import loss
from simulation.engine import simulate
from simulation.interventions import COMPATIBILITY, LIBRARY, placements, plan_cost

WEIGHT_PRESETS = {
    "Balanced (30 / 7)": {
        "collisions": 30.0,
        "conflicts": 7.0,
        "speed_excess": 1.6,
        "stopping_margin": 0.13,
        "travel_time": 0.35,
    },
    "Contact-dominant (60 / 5)": {
        "collisions": 60.0,
        "conflicts": 5.0,
        "speed_excess": 1.0,
        "stopping_margin": 0.10,
        "travel_time": 0.20,
    },
    "Conflict-averse (20 / 15)": {
        "collisions": 20.0,
        "conflicts": 15.0,
        "speed_excess": 1.8,
        "stopping_margin": 0.18,
        "travel_time": 0.25,
    },
    "Mobility-weighted (25 / 6)": {
        "collisions": 25.0,
        "conflicts": 6.0,
        "speed_excess": 2.4,
        "stopping_margin": 0.10,
        "travel_time": 1.10,
    },
}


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


def _encounter_map(sim_result):
    mapping = {}
    for enc in sim_result.get("encounters", []):
        pair = enc["pair"]
        # Contact dominates conflict if both somehow logged
        if pair not in mapping or enc["outcome"] == "contact":
            mapping[pair] = enc["outcome"]
    return mapping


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
    transitions = {
        label: {
            "contacts_avoided_to_safe": 0,
            "contacts_shifted_to_conflict": 0,
            "newly_induced_conflicts": 0,
            "newly_induced_contacts": 0,
            "persistent_contacts": 0,
            "persistent_conflicts": 0,
            "conflicts_resolved_to_safe": 0,
        }
        for label in keys
        if label != "Baseline"
    }
    vehicle_agg = {
        label: defaultdict(
            lambda: {
                "count": 0,
                "max_speeds": [],
                "min_margins": [],
                "contacts": 0,
                "conflicts": 0,
            }
        )
        for label in ("Baseline", "RoadPatch plan")
    }
    weight_scores = {
        preset: {label: [] for label in keys} for preset in WEIGHT_PRESETS
    }

    for index in range(runs):
        seed = config["seed"] + index
        weather = weather_modes[index % len(weather_modes)]
        base_encounters = None
        for label, package in treatments.items():
            sim = simulate(road, {**config, "seed": seed, "weather": weather}, package)
            results = sim["metrics"]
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
            for preset, weights in WEIGHT_PRESETS.items():
                weight_scores[preset][label].append(loss(results, weights))

            enc_map = _encounter_map(sim)
            if label == "Baseline":
                base_encounters = enc_map
            else:
                tr = transitions[label]
                all_pairs = set(base_encounters) | set(enc_map)
                for pair in all_pairs:
                    b_out = base_encounters.get(pair, "safe")
                    t_out = enc_map.get(pair, "safe")
                    if b_out == "contact" and t_out == "safe":
                        tr["contacts_avoided_to_safe"] += 1
                    elif b_out == "contact" and t_out == "conflict":
                        tr["contacts_shifted_to_conflict"] += 1
                    elif b_out == "contact" and t_out == "contact":
                        tr["persistent_contacts"] += 1
                    elif b_out == "conflict" and t_out == "safe":
                        tr["conflicts_resolved_to_safe"] += 1
                    elif b_out == "conflict" and t_out == "conflict":
                        tr["persistent_conflicts"] += 1
                    elif b_out == "safe" and t_out == "conflict":
                        tr["newly_induced_conflicts"] += 1
                    elif b_out == "safe" and t_out == "contact":
                        tr["newly_induced_contacts"] += 1

            if label in vehicle_agg:
                for vs in sim.get("vehicle_stats", []):
                    bucket = vehicle_agg[label][vs["kind"]]
                    bucket["count"] += 1
                    bucket["max_speeds"].append(vs["max_speed_kmh"])
                    if vs["min_margin_m"] is not None:
                        bucket["min_margins"].append(vs["min_margin_m"])
                    bucket["contacts"] += vs["contacts"]
                    bucket["conflicts"] += vs["conflicts"]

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
                for metric in ("collisions", "conflicts", "dangerous_encounters", "loss", "travel_time")
            }
            for key, rows in groups.items()
        }
        for weather in weather_modes
    }

    vehicle_class_summary = {}
    for label, buckets in vehicle_agg.items():
        vehicle_class_summary[label] = {
            kind: {
                "vehicles_observed": data["count"],
                "mean_max_speed_kmh": round(float(np.mean(data["max_speeds"])), 1)
                if data["max_speeds"]
                else None,
                "mean_min_margin_m": round(float(np.mean(data["min_margins"])), 1)
                if data["min_margins"]
                else None,
                "contacts_per_vehicle": round(data["contacts"] / max(1, data["count"]), 3),
                "conflicts_per_vehicle": round(data["conflicts"] / max(1, data["count"]), 3),
            }
            for kind, data in buckets.items()
        }

    weight_sensitivity = {
        preset: {
            label: round(float(np.mean(vals)), 2) for label, vals in per_t.items()
        }
        for preset, per_t in weight_scores.items()
    }

    # Measure pairwise interaction residuals among core candidate interventions on a compact seed subset
    interaction_seeds = [config["seed"] + i for i in range(min(runs, 6))]
    interaction_ids = ["speed-limit", "dynamic", "rumble", "markings", "markers", "visibility", "ghost"]
    solo_loss = {}
    base_mean = float(np.mean([row["loss"] for row in groups["Baseline"][: len(interaction_seeds)]]))
    for tid in interaction_ids:
        vals = [
            loss(
                simulate(
                    road,
                    {**config, "seed": s, "weather": weather_modes[i % len(weather_modes)]},
                    [tid],
                )["metrics"]
            )
            for i, s in enumerate(interaction_seeds)
        ]
        solo_loss[tid] = float(np.mean(vals))
    interaction_matrix = []
    for a, b in combinations(interaction_ids, 2):
        if (a, b) in COMPATIBILITY or (b, a) in COMPATIBILITY:
            continue
        pair_vals = [
            loss(
                simulate(
                    road,
                    {**config, "seed": s, "weather": weather_modes[i % len(weather_modes)]},
                    [a, b],
                )["metrics"]
            )
            for i, s in enumerate(interaction_seeds)
        ]
        pair_mean = float(np.mean(pair_vals))
        synergy = pair_mean - solo_loss[a] - solo_loss[b] + base_mean
        interaction_matrix.append(
            {
                "a": LIBRARY[a]["name"],
                "b": LIBRARY[b]["name"],
                "a_id": a,
                "b_id": b,
                "pair_loss": round(pair_mean, 2),
                "interaction_residual": round(synergy, 2),
                "interpretation": "synergistic"
                if synergy < -1.0
                else "diminishing_returns"
                if synergy > 1.0
                else "near_additive",
            }
        )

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
        "encounter_transitions": transitions,
        "weight_sensitivity": weight_sensitivity,
        "vehicle_class_summary": vehicle_class_summary,
        "interaction_matrix": interaction_matrix,
        "samples": samples,
        "failure_cases": [
            row
            for row in samples
            if row["treatment"] == "RoadPatch plan" and row["collisions"] > 0
        ][:20],
        "limitations": "95% Student t intervals describe model samples and are not field estimates. TTC and PET condition on defined observations. Contact pairs are excluded from the serious-conflict count within the same run.",
    }


def benchmark_corridors(roads, config, plan, runs=25, weather_modes=("day", "rain", "night")):
    """Run matched paired evaluations across multiple built-in or imported corridors."""
    rows = []
    for road in roads:
        res = experiment(road, config, plan, runs, list(weather_modes))
        base = res["summary"]["Baseline"]
        rp = res["summary"]["RoadPatch plan"]
        delta_c = res["paired_deltas"]["RoadPatch plan"]["collisions"]
        delta_cf = res["paired_deltas"]["RoadPatch plan"]["conflicts"]
        delta_de = res["paired_deltas"]["RoadPatch plan"]["dangerous_encounters"]
        rows.append(
            {
                "road_id": road["id"],
                "road_name": road["name"],
                "region": road["region"],
                "source": road["source"],
                "runs": runs,
                "baseline_contacts": round(base["collisions"]["mean"] or 0, 3),
                "plan_contacts": round(rp["collisions"]["mean"] or 0, 3),
                "contact_delta": round(delta_c["mean"] or 0, 3),
                "contact_ci": [
                    round(delta_c["low"], 3) if delta_c["low"] is not None else None,
                    round(delta_c["high"], 3) if delta_c["high"] is not None else None,
                ],
                "baseline_conflicts": round(base["conflicts"]["mean"] or 0, 3),
                "plan_conflicts": round(rp["conflicts"]["mean"] or 0, 3),
                "conflict_delta": round(delta_cf["mean"] or 0, 3),
                "dangerous_encounters_delta": round(delta_de["mean"] or 0, 3),
                "baseline_loss": round(base["loss"]["mean"] or 0, 2),
                "plan_loss": round(rp["loss"]["mean"] or 0, 2),
                "transitions": res["encounter_transitions"]["RoadPatch plan"],
            }
        )
    return {
        "runs_per_corridor": runs,
        "weather_modes": list(weather_modes),
        "plan": placements(roads[0], plan) if roads else [],
        "corridors": rows,
    }


def to_csv(result):
    output = io.StringIO()
    writer = csv.DictWriter(
        output, fieldnames=list(result["samples"][0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(result["samples"])
    return output.getvalue()
