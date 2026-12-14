"""Sample-average constrained intervention selection with simulated pair interactions."""

from collections import defaultdict
from itertools import combinations

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

from simulation.engine import simulate
from simulation.interventions import (
    COMPATIBILITY,
    DEFAULT_CANDIDATES,
    LIBRARY,
    placements,
    plan_cost,
)

TRAINING_SEEDS = (11, 27, 43, 71)
HELD_OUT_SEEDS = (103, 117, 139, 163)


def loss(metrics, weights=None):
    w = weights or {
        "collisions": 30.0,
        "conflicts": 7.0,
        "speed_excess": 1.6,
        "stopping_margin": 0.13,
        "travel_time": 0.35,
    }
    return (
        w["collisions"] * metrics["collisions"]
        + w["conflicts"] * metrics["conflicts"]
        + w["speed_excess"] * metrics["speed_excess"]
        + w["stopping_margin"] * max(0, -metrics["stopping_margin"])
        + w["travel_time"] * metrics["travel_time"]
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
            "alternatives": [],
            "individual_strategies": [],
            "explanations": [],
            "training_seeds": list(TRAINING_SEEDS),
            "held_out_seeds": list(HELD_OUT_SEEDS),
            "baseline_loss": None,
            "heldout_loss": None,
            "optimality_note": "Frontier covers evaluated plans only; not a global certificate over all simulator trajectories.",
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
            "maintenance": int(m[list(ids)].sum()),
            "loss": round(measured(ids), 2),
            "items": [candidates[i]["name"] for i in ids],
            "ids": [candidates[i]["id"] for i in ids],
        }
        for ids in sorted(packages, key=lambda ids: (c[list(ids)].sum(), measured(ids)))
    ]
    frontier = []
    for point in curve:
        if not frontier or point["loss"] < frontier[-1]["loss"] - 1e-7:
            frontier.append(point)
    alternatives = sorted(
        [
            {
                "items": [candidates[i]["name"] for i in ids],
                "ids": [candidates[i]["id"] for i in ids],
                "cost": int(c[list(ids)].sum()),
                "maintenance": int(m[list(ids)].sum()),
                "training_loss": round(measured(ids), 2),
                "is_selected": ids == selected,
                "is_greedy": ids == tuple(sorted(greedy)),
            }
            for ids in packages
        ],
        key=lambda row: (row["training_loss"], row["cost"]),
    )[:6]
    individual_strategies = [
        {
            "id": item["id"],
            "name": item["name"],
            "cost": item["cost"],
            "maintenance": item["maintenance"],
            "feasible": bool(item["cost"] <= budget and item["maintenance"] <= maintenance),
            "training_loss": round(robust_loss(singles[i], robustness), 2),
            "benefit": round(
                robust_loss(base, robustness) - robust_loss(singles[i], robustness), 2
            ),
        }
        for i, item in enumerate(candidates)
    ]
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
                "maintenance": item["maintenance"],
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
        "alternatives": alternatives,
        "individual_strategies": individual_strategies,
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
        "optimality_note": "Mixed-integer solution is globally optimal for the pairwise surrogate over candidate shortlist; reported frontier spans evaluated simulator plans rather than all combinatorial subsets.",
    }


def optimise_district(
    roads,
    config,
    budget,
    maintenance,
    road_constraints=None,
    preferred_categories=None,
    min_corridors_covered=1,
    robustness=0.4,
    progress=lambda _: None,
):
    """Multi-corridor district portfolio MILP with greedy & individual strategy comparison."""
    road_constraints = road_constraints or {}
    preferred_categories = set(preferred_categories or [])
    scenarios = list(dict.fromkeys([config.get("weather", "day"), "rain", "night"]))
    seeds = TRAINING_SEEDS[:2]  # Fast calibration seeds across district corridors

    active_roads = [
        road
        for road in roads
        if not road_constraints.get(road["id"], {}).get("exclude", False)
    ]
    if not active_roads:
        return {
            "feasible": False,
            "status": "All corridors were excluded by road-level constraints.",
            "assignments": [],
            "rejected": [
                {
                    "road_id": r["id"],
                    "road_name": r["name"],
                    "treatment_id": None,
                    "reason": "Corridor excluded by authority constraint.",
                }
                for r in roads
            ],
            "cost": 0,
            "maintenance": 0,
            "corridors_covered": 0,
            "baseline_loss": 0.0,
            "modelled_loss": 0.0,
            "heldout_baseline_loss": 0.0,
            "heldout_plan_loss": 0.0,
            "greedy_loss": 0.0,
            "frontier": [],
            "alternatives": [],
            "individual_strategies": [],
            "optimality_note": "No active corridors available for optimisation.",
        }

    # Pre-evaluate baseline and candidate singletons per corridor
    candidate_ids = [
        tid
        for tid in DEFAULT_CANDIDATES
        if not preferred_categories or LIBRARY[tid]["category"] in preferred_categories
    ]
    if not candidate_ids:
        candidate_ids = list(DEFAULT_CANDIDATES)

    variables = []  # (road_idx, road, item, single_loss, priority_weight)
    road_base = {}
    road_candidates = {}
    total_roads = len(active_roads)

    for r_idx, road in enumerate(active_roads):
        rid = road["id"]
        rc = road_constraints.get(rid, {})
        weight = float(rc.get("priority_weight", 1.0))
        base = evaluate(road, config, [], seeds, scenarios)
        base_r = robust_loss(base, robustness)
        road_base[rid] = base_r

        road_cands = placements(road, candidate_ids)
        road_candidates[rid] = road_cands
        for item in road_cands:
            res = evaluate(road, config, [item], seeds, scenarios)
            r_loss = robust_loss(res, robustness)
            benefit = (base_r - r_loss) * weight
            variables.append(
                {
                    "road_idx": r_idx,
                    "road_id": rid,
                    "road_name": road["name"],
                    "item": item,
                    "cost": item["cost"],
                    "maintenance": item["maintenance"],
                    "benefit": benefit,
                    "solo_loss": r_loss,
                    "weight": weight,
                }
            )
        progress(0.08 + 0.42 * (r_idx + 1) / total_roads)

    n_vars = len(variables)
    n_roads = len(active_roads)
    # Decision variables: x_0..x_{n_vars-1} (binary treatment on corridor), y_0..y_{n_roads-1} (corridor covered)
    total_dim = n_vars + n_roads

    def solve_portfolio(cap, penalty_w=1 / 300000):
        rows, lows, highs = [], [], []

        def add_con(vec_dict, low, high):
            vec = np.zeros(total_dim)
            for idx, val in vec_dict.items():
                vec[idx] = val
            rows.append(vec)
            lows.append(low)
            highs.append(high)

        # Global capital and maintenance caps
        add_con({i: v["cost"] for i, v in enumerate(variables)}, -np.inf, cap)
        add_con({i: v["maintenance"] for i, v in enumerate(variables)}, -np.inf, maintenance)

        # Per-road compatibility, max treatments, must_include, and coverage indicator y_r
        for r_idx, road in enumerate(active_roads):
            rid = road["id"]
            rc = road_constraints.get(rid, {})
            r_vars = [i for i, v in enumerate(variables) if v["road_idx"] == r_idx]
            by_tid = {variables[i]["item"]["id"]: i for i in r_vars}
            for a, b in COMPATIBILITY:
                if a in by_tid and b in by_tid:
                    add_con({by_tid[a]: 1, by_tid[b]: 1}, -np.inf, 1)
            max_t = int(rc.get("max_treatments", 3))
            if r_vars:
                add_con({i: 1 for i in r_vars}, -np.inf, max_t)
                # y_r <= sum(x_i for i in r_vars)
                con_y = {i: -1 for i in r_vars}
                con_y[n_vars + r_idx] = 1
                add_con(con_y, -np.inf, 0)
            else:
                add_con({n_vars + r_idx: 1}, -np.inf, 0)
            for req_id in rc.get("must_include", []):
                if req_id in by_tid:
                    add_con({by_tid[req_id]: 1}, 1, 1)

        # Minimum safety coverage across district corridors
        min_cov = min(int(min_corridors_covered), n_roads)
        if min_cov > 0:
            add_con({n_vars + r_idx: 1 for r_idx in range(n_roads)}, min_cov, np.inf)

        # Objective: minimize (-sum(benefit_i * x_i) + penalty_w * sum(cost_i * x_i))
        objective = np.zeros(total_dim)
        for i, v in enumerate(variables):
            objective[i] = -v["benefit"] + v["cost"] * penalty_w

        res = milp(
            objective,
            integrality=np.ones(total_dim),
            bounds=Bounds(np.zeros(total_dim), np.ones(total_dim)),
            constraints=LinearConstraint(np.vstack(rows), lows, highs),
            options={"time_limit": 8},
        )
        if res.x is None:
            return None
        return tuple(i for i in range(n_vars) if res.x[i] > 0.5)

    def measure_portfolio(indices, eval_seeds):
        if indices is None:
            return None
        by_road = defaultdict(list)
        for i in indices:
            v = variables[i]
            by_road[v["road_id"]].append(v["item"])
        total_loss = 0.0
        per_road = {}
        for road in active_roads:
            rid = road["id"]
            weight = float(road_constraints.get(rid, {}).get("priority_weight", 1.0))
            plan_items = by_road.get(rid, [])
            r_eval = evaluate(road, config, plan_items, eval_seeds, scenarios)
            r_loss = robust_loss(r_eval, robustness)
            total_loss += r_loss * weight
            per_road[rid] = {
                "road_id": rid,
                "road_name": road["name"],
                "plan": plan_items,
                "loss": round(r_loss, 2),
                "baseline_loss": round(road_base[rid], 2),
                "cost": sum(item["cost"] for item in plan_items),
                "maintenance": sum(item["maintenance"] for item in plan_items),
            }
        cost_sum = sum(variables[i]["cost"] for i in indices)
        maint_sum = sum(variables[i]["maintenance"] for i in indices)
        return {
            "indices": indices,
            "loss": round(total_loss, 2),
            "cost": cost_sum,
            "maintenance": maint_sum,
            "corridors_covered": len(by_road),
            "per_road": per_road,
        }

    # Greedy district baseline (benefit per rupee)
    greedy = []
    g_cost = 0
    g_maint = 0
    by_road_counts = defaultdict(int)
    by_road_ids = defaultdict(set)
    ranked = sorted(
        range(n_vars),
        key=lambda i: variables[i]["benefit"] / max(1, variables[i]["cost"]),
        reverse=True,
    )
    for i in ranked:
        v = variables[i]
        rid = v["road_id"]
        tid = v["item"]["id"]
        max_t = int(road_constraints.get(rid, {}).get("max_treatments", 3))
        if (
            v["benefit"] > 0
            and g_cost + v["cost"] <= budget
            and g_maint + v["maintenance"] <= maintenance
            and by_road_counts[rid] < max_t
            and not any(
                (tid == a and b in by_road_ids[rid]) or (tid == b and a in by_road_ids[rid])
                for a, b in COMPATIBILITY
            )
        ):
            greedy.append(i)
            g_cost += v["cost"]
            g_maint += v["maintenance"]
            by_road_counts[rid] += 1
            by_road_ids[rid].add(tid)

    # Budget & penalty sweep for Pareto frontier and alternative plans
    caps = sorted(set(int(budget * f) for f in (0, 0.35, 0.65, 0.85, 1.0)))
    candidate_sets = {()}
    for cap in caps:
        sol = solve_portfolio(cap, 1 / 300000)
        if sol is not None:
            candidate_sets.add(sol)
    for pen in (0, 1 / 120000, 1 / 50000):
        sol = solve_portfolio(budget, pen)
        if sol is not None:
            candidate_sets.add(sol)
    if greedy:
        candidate_sets.add(tuple(sorted(greedy)))

    measured_plans = []
    for idx_pos, idxs in enumerate(candidate_sets):
        measured_plans.append(measure_portfolio(idxs, seeds))
        progress(0.55 + 0.25 * (idx_pos + 1) / max(1, len(candidate_sets)))

    measured_plans = [p for p in measured_plans if p is not None]
    baseline_total = sum(
        road_base[r["id"]] * float(road_constraints.get(r["id"], {}).get("priority_weight", 1.0))
        for r in active_roads
    )
    best = min(
        measured_plans,
        key=lambda p: (
            p["loss"] + p["cost"] / 300000,
            p["cost"],
        ),
    )

    progress(0.85)
    # Held-out verification across disjoint seeds
    held_base = measure_portfolio((), HELD_OUT_SEEDS[:2])
    held_best = measure_portfolio(best["indices"], HELD_OUT_SEEDS[:2])
    greedy_eval = measure_portfolio(tuple(sorted(greedy)), seeds)

    # Individual single-category / single-treatment district strategies
    individual_strategies = []
    for tid in candidate_ids:
        t_idxs = tuple(
            i for i, v in enumerate(variables) if v["item"]["id"] == tid
        )
        t_cost = sum(variables[i]["cost"] for i in t_idxs)
        t_maint = sum(variables[i]["maintenance"] for i in t_idxs)
        if t_cost <= budget and t_maint <= maintenance and len(t_idxs) > 0:
            ev = measure_portfolio(t_idxs, seeds)
            individual_strategies.append(
                {
                    "strategy": f"Uniform {LIBRARY[tid]['name']}",
                    "cost": t_cost,
                    "maintenance": t_maint,
                    "loss": ev["loss"],
                    "feasible": True,
                }
            )
        else:
            individual_strategies.append(
                {
                    "strategy": f"Uniform {LIBRARY[tid]['name']}",
                    "cost": t_cost,
                    "maintenance": t_maint,
                    "loss": None,
                    "feasible": False,
                }
            )

    # Frontier (Pareto non-dominated over evaluated plans)
    sorted_plans = sorted(measured_plans, key=lambda p: (p["cost"], p["loss"]))
    frontier = []
    for p in sorted_plans:
        if not frontier or p["loss"] < frontier[-1]["loss"] - 1e-7:
            frontier.append(
                {
                    "cost": p["cost"],
                    "maintenance": p["maintenance"],
                    "loss": p["loss"],
                    "corridors_covered": p["corridors_covered"],
                    "summary": ", ".join(
                        f"{rd['road_name'].split('·')[0].strip()} ({len(rd['plan'])})"
                        for rd in p["per_road"].values()
                        if rd["plan"]
                    )
                    or "No-intervention baseline",
                }
            )

    alternatives = sorted(
        [
            {
                "cost": p["cost"],
                "maintenance": p["maintenance"],
                "loss": p["loss"],
                "corridors_covered": p["corridors_covered"],
                "is_selected": p["indices"] == best["indices"],
                "assignments": [
                    {
                        "road_id": rd["road_id"],
                        "road_name": rd["road_name"],
                        "treatments": [it["name"] for it in rd["plan"]],
                    }
                    for rd in p["per_road"].values()
                    if rd["plan"]
                ],
            }
            for p in measured_plans
        ],
        key=lambda x: (x["loss"], x["cost"]),
    )[:5]

    selected_set = set(best["indices"])
    selected_by_road = defaultdict(set)
    for i in selected_set:
        selected_by_road[variables[i]["road_id"]].add(variables[i]["item"]["id"])

    rejected = []
    for r in roads:
        if road_constraints.get(r["id"], {}).get("exclude", False):
            rejected.append(
                {
                    "road_id": r["id"],
                    "road_name": r["name"],
                    "treatment_id": None,
                    "reason": "Corridor excluded by authority constraint.",
                }
            )
    for i, v in enumerate(variables):
        if i in selected_set:
            continue
        rid = v["road_id"]
        tid = v["item"]["id"]
        if v["cost"] > budget or v["maintenance"] > maintenance:
            reason = "Exceeds global installation or maintenance budget."
        elif any(
            (tid == a and b in selected_by_road[rid]) or (tid == b and a in selected_by_road[rid])
            for a, b in COMPATIBILITY
        ):
            reason = "Incompatible with a co-deployed treatment on the same corridor."
        elif v["benefit"] <= 0:
            reason = "Did not reduce robust training loss on calibration seeds."
        else:
            reason = "Outranked in cost-adjusted district safety benefit under shared budget cap."
        rejected.append(
            {
                "road_id": rid,
                "road_name": v["road_name"],
                "treatment_id": tid,
                "treatment_name": v["item"]["name"],
                "cost": v["cost"],
                "reason": reason,
            }
        )

    assignments = []
    for rd in best["per_road"].values():
        if rd["plan"]:
            assignments.append(
                {
                    "road_id": rd["road_id"],
                    "road_name": rd["road_name"],
                    "treatments": [
                        {
                            "id": item["id"],
                            "name": item["name"],
                            "at": round(item["at"], 1),
                            "cost": item["cost"],
                            "maintenance": item["maintenance"],
                        }
                        for item in rd["plan"]
                    ],
                    "cost": rd["cost"],
                    "maintenance": rd["maintenance"],
                    "baseline_loss": rd["baseline_loss"],
                    "plan_loss": rd["loss"],
                    "loss_reduction": round(rd["baseline_loss"] - rd["loss"], 2),
                }
            )

    progress(1.0)
    feasible = len(assignments) > 0
    return {
        "feasible": feasible,
        "status": (
            f"Selected {sum(len(a['treatments']) for a in assignments)} treatments across {len(assignments)} corridor(s)."
            if feasible
            else "No nonempty district package satisfied budget, coverage, and benefit thresholds."
        ),
        "budget": budget,
        "maintenance_cap": maintenance,
        "cost": best["cost"],
        "maintenance": best["maintenance"],
        "corridors_covered": best["corridors_covered"],
        "total_corridors": len(active_roads),
        "baseline_loss": round(baseline_total, 2),
        "modelled_loss": best["loss"],
        "heldout_baseline_loss": held_base["loss"],
        "heldout_plan_loss": held_best["loss"],
        "greedy_loss": greedy_eval["loss"],
        "assignments": assignments,
        "rejected": rejected[:24],
        "frontier": frontier,
        "alternatives": alternatives,
        "individual_strategies": individual_strategies,
        "training_seeds": list(seeds),
        "held_out_seeds": list(HELD_OUT_SEEDS[:2]),
        "optimality_note": "MILP solves the additive-with-compatibility district surrogate; final plan and Pareto frontier reflect evaluated simulator re-runs and are not a global optimality certificate over all combinatorial portfolios.",
    }
