"""Sample-average constrained intervention selection with simulated pair interactions."""

from collections import defaultdict
from itertools import combinations

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

from simulation.engine import simulate
from simulation.interventions import (
    COMPATIBILITY,
    DEFAULT_CANDIDATES,
    placements,
    plan_cost,
)

TRAINING_SEEDS = (11, 27, 43, 71)
HELD_OUT_SEEDS = (103, 117, 139, 163)


def loss(metrics):
    return (
        30 * metrics["collisions"]
        + 7 * metrics["conflicts"]
        + 1.6 * metrics["speed_excess"]
        + 0.13 * max(0, -metrics["stopping_margin"])
        + 0.35 * metrics["travel_time"]
    )


def summarize(rows):
    keys = rows[0].keys()
    return {
        key: float(np.mean(data))
        if (data := [row[key] for row in rows if row[key] is not None])
        else None
        for key in keys
    }


def evaluate(road, config, plan, seeds, weather_modes):
    by_weather = defaultdict(list)
    for weather in weather_modes:
        for seed in seeds:
            result = simulate(road, {**config, "seed": seed, "weather": weather}, plan)[
                "metrics"
            ]
            by_weather[weather].append({**result, "loss": loss(result)})
    return {weather: summarize(rows) for weather, rows in by_weather.items()}


def robust_loss(result, weight=0.4):
    losses = [item["loss"] for item in result.values()]
    return float((1 - weight) * np.mean(losses) + weight * max(losses))


def optimise(
    road,
    config,
    budget,
    maintenance,
    candidates=None,
    robustness=0.4,
    progress=lambda _: None,
):
    candidates = placements(
        road, DEFAULT_CANDIDATES if candidates is None else candidates
    )
    scenarios = list(dict.fromkeys([config.get("weather", "day"), "rain", "night"]))
    if not candidates:
        return {
            "feasible": False,
            "plan": [],
            "status": "No nonempty plan is feasible because no candidates were supplied.",
            "cost": 0,
            "maintenance": 0,
            "frontier": [],
            "sensitivity": [],
            "explanations": [],
            "training_seeds": list(TRAINING_SEEDS),
            "held_out_seeds": list(HELD_OUT_SEEDS),
            "baseline_loss": None,
            "heldout_loss": None,
        }
    by_id = {item["id"]: i for i, item in enumerate(candidates)}
    exclusions = [
        (by_id[a], by_id[b]) for a, b in COMPATIBILITY if a in by_id and b in by_id
    ]
    c = np.asarray([item["cost"] for item in candidates])
    m = np.asarray([item["maintenance"] for item in candidates])
    base = evaluate(road, config, [], TRAINING_SEEDS, scenarios)
    progress(0.12)
    singles = [
        evaluate(road, config, [candidate], TRAINING_SEEDS, scenarios)
        for candidate in candidates
    ]
    pairs = [
        pair
        for pair in combinations(range(len(candidates)), 2)
        if pair not in exclusions
        and pair[::-1] not in exclusions
        and c[list(pair)].sum() <= budget
        and m[list(pair)].sum() <= maintenance
    ]
    progress(0.30)
    pair_results = {}
    for index, pair in enumerate(pairs):
        pair_results[pair] = evaluate(
            road, config, [candidates[i] for i in pair], TRAINING_SEEDS, scenarios
        )
        if index % max(1, len(pairs) // 5) == 0:
            progress(0.30 + 0.37 * (index + 1) / len(pairs))
    weather_effects = np.array(
        [
            [item[weather]["loss"] - base[weather]["loss"] for item in singles]
            + [
                pair_results[(i, j)][weather]["loss"]
                - singles[i][weather]["loss"]
                - singles[j][weather]["loss"]
                + base[weather]["loss"]
                for i, j in pairs
            ]
            for weather in scenarios
        ]
    )
    baseline = np.array([base[w]["loss"] for w in scenarios])
    n, p = len(candidates), len(pairs)
    size = n + p + 1

    def solve(cap, cost_weight):
        rows, lows, highs = [], [], []

        def constraint(values, low, high):
            vector = np.zeros(size)
            for index, value in values.items():
                vector[index] = value
            rows.append(vector)
            lows.append(low)
            highs.append(high)

        constraint(dict(enumerate(c)), -np.inf, cap)
        constraint(dict(enumerate(m)), -np.inf, maintenance)
        for i, j in exclusions:
            constraint({i: 1, j: 1}, -np.inf, 1)
        for k, (i, j) in enumerate(pairs, n):
            constraint({k: 1, i: -1}, -np.inf, 0)
            constraint({k: 1, j: -1}, -np.inf, 0)
            constraint({k: 1, i: -1, j: -1}, -1, np.inf)
        for effects, base_loss in zip(weather_effects, baseline):
            constraint({**dict(enumerate(effects)), size - 1: -1}, -np.inf, -base_loss)
        objective = np.r_[(1 - robustness) * weather_effects.mean(axis=0), robustness]
        objective[:n] += c * cost_weight
        result = milp(
            objective,
            integrality=np.r_[np.ones(size - 1), 0],
            bounds=Bounds(
                np.r_[np.zeros(size - 1), -np.inf], np.r_[np.ones(size - 1), np.inf]
            ),
            constraints=LinearConstraint(np.vstack(rows), lows, highs),
            options={"time_limit": 8},
        )
        if result.x is None:
            return ()
        return tuple(i for i, v in enumerate(result.x[:n]) if v > 0.5)

    def test(indices, seeds):
        return evaluate(
            road, config, [candidates[i] for i in indices], seeds, scenarios
        )

    proposed = solve(budget, 1 / 250000)
    greedy = []
    rank = sorted(
        range(n),
        key=lambda i: (
            (robust_loss(base, robustness) - robust_loss(singles[i], robustness))
            / max(1, c[i])
        ),
        reverse=True,
    )
    for i in rank:
        attempt = greedy + [i]
        if (
            c[attempt].sum() <= budget
            and m[attempt].sum() <= maintenance
            and not any(a in attempt and b in attempt for a, b in exclusions)
            and robust_loss(singles[i], robustness) < robust_loss(base, robustness)
        ):
            greedy.append(i)
    evaluated = {(): base}

    def measured(indices):
        if indices not in evaluated:
            evaluated[indices] = test(indices, TRAINING_SEEDS)
        return robust_loss(evaluated[indices], robustness)

    caps = sorted(set(int(budget * f) for f in (0, 0.25, 0.5, 0.75, 1)))
    packages = {(), proposed, tuple(sorted(greedy))}
    caps_plans = [(cap, solve(cap, 1 / 250000)) for cap in caps]
    packages.update(ids for _, ids in caps_plans)
    packages.update(solve(budget, penalty) for penalty in (0, 1 / 100000, 1 / 45000))
    packages.update((i,) for i in range(n) if c[i] <= budget and m[i] <= maintenance)
    selected = min(
        packages,
        key=lambda ids: (
            measured(ids) + c[list(ids)].sum() / 250000,
            c[list(ids)].sum(),
            ids,
        ),
    )
    curve = [
        {
            "cost": int(c[list(ids)].sum()),
            "loss": measured(ids),
            "items": [candidates[i]["name"] for i in ids],
        }
        for ids in sorted(packages, key=lambda ids: (c[list(ids)].sum(), measured(ids)))
    ]
    frontier = []
    for point in curve:
        if not frontier or point["loss"] < frontier[-1]["loss"] - 1e-7:
            frontier.append(point)
    progress(0.82)
    held_base = test((), HELD_OUT_SEEDS)
    held_plan = test(selected, HELD_OUT_SEEDS)
    explanations = []
    for i, item in enumerate(candidates):
        solo_benefit = robust_loss(base, robustness) - robust_loss(
            singles[i], robustness
        )
        if i in selected:
            without = tuple(j for j in selected if j != i)
            reason = f"Marginal change in robust training loss: {measured(without) - measured(selected):+.2f} units."
        elif c[i] > budget or m[i] > maintenance:
            reason = "Exceeds the configured installation or annual maintenance cap."
        elif any(
            i in pair and any(j in selected for j in pair if j != i)
            for pair in exclusions
        ):
            reason = "Incompatible with a selected treatment."
        else:
            reason = "Excluded by the cost-adjusted robust objective over evaluated feasible plans."
        explanations.append(
            {
                "id": item["id"],
                "name": item["name"],
                "selected": i in selected,
                "reason": reason,
                "standalone_benefit": solo_benefit,
                "cost": item["cost"],
            }
        )
    chosen = [candidates[i] for i in selected]
    cost, upkeep = plan_cost(chosen)
    feasible = bool(np.any((c <= budget) & (m <= maintenance)))
    if selected:
        status = "Plan evaluated on disjoint seeds."
    elif feasible:
        status = (
            "The baseline scored better than the evaluated feasible treatment packages."
        )
    else:
        status = (
            "No nonempty treatment plan fits the installation and maintenance caps."
        )
    return {
        "feasible": feasible,
        "status": status,
        "plan": chosen,
        "cost": cost,
        "maintenance": upkeep,
        "baseline_loss": robust_loss(held_base, robustness),
        "heldout_loss": robust_loss(held_plan, robustness),
        "heldout_scenarios": held_plan,
        "baseline_scenarios": held_base,
        "training_loss": measured(selected),
        "greedy_loss": measured(tuple(sorted(greedy))),
        "greedy_plan": [candidates[i]["id"] for i in greedy],
        "frontier": frontier,
        "sensitivity": [
            {"budget": cap, "cost": int(c[list(ids)].sum()), "loss": measured(ids)}
            for cap, ids in caps_plans
        ],
        "training_seeds": list(TRAINING_SEEDS),
        "held_out_seeds": list(HELD_OUT_SEEDS),
        "explanations": explanations,
        "benefit_per_rupee": (
            robust_loss(held_base, robustness) - robust_loss(held_plan, robustness)
        )
        / cost
        if cost
        else None,
    }
