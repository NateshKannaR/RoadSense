"""Run the reproducible submission experiment from the repository root."""

import argparse
import json
from pathlib import Path

from backend.models import Scenario
from experiments.evaluation import experiment, to_csv
from optimisation.solver import optimise
from simulation.engine import simulate
from simulation.geometry import demo_roads

ROOT = Path(__file__).resolve().parents[1]


def render(plan, results, replay):
    table = []
    for label, row in results["summary"].items():
        collisions, conflicts, travel, margin = (
            row[k]
            for k in ("collisions", "conflicts", "travel_time", "stopping_margin")
        )
        table.append(
            f"| {label} | {collisions['mean']:.3f} [{collisions['low']:.3f}, {collisions['high']:.3f}] | "
            f"{conflicts['mean']:.3f} | {travel['mean']:.2f} | {margin['mean']:.2f} |"
        )
    paired = results["paired_deltas"]["RoadPatch plan"]["collisions"]
    near = results["paired_deltas"]["RoadPatch plan"]["conflicts"]
    plan_names = ", ".join(item["name"] for item in plan["plan"]) or "baseline only"
    start = results["seed_start"]
    stop = start + results["runs"] - 1
    return f"""# BenX RoadPatch evaluation

## Experimental design

Synthetic Valparai Ghat · Hairpin 07, mixed traffic, 40-second horizon, 0.2-second physics step. Installation cap ₹175,000 and annual maintenance cap ₹28,000. The optimiser used seeds {plan["training_seeds"]} and reserved {plan["held_out_seeds"]} for its independent weather-stratified check. The separate five-treatment batch used seeds {start}–{stop}, rotating day, heavy rain and night with matched traffic and weather within each seed. There are {results["runs"]} runs per treatment and {results["sample_count"]} scenario executions.

## Observed simulation outcomes

| Treatment | Contacts/run [95% CI] | Serious conflicts/run | Time to focus (s) | Minimum stopping margin (m) |
| --- | ---: | ---: | ---: | ---: |
{chr(10).join(table)}

The optimiser selected **{plan_names}** for **₹{plan["cost"]:,}** installation plus **₹{plan["maintenance"]:,}/year** in illustrative upkeep. Its robust held-out objective was {plan["baseline_loss"]:.2f} for baseline and {plan["heldout_loss"]:.2f} for the plan. The objective combines contact count, serious conflicts, excess speed, stopping deficit and time to focus, with a {40}% weight on the worst weather stratum. Lower is preferred.

The separate batch found a paired mean difference of **{paired["mean"]:+.3f} contacts/run** (95% t interval {paired["low"]:+.3f} to {paired["high"]:+.3f}) and **{near["mean"]:+.3f} serious conflicts/run** (interval {near["low"]:+.3f} to {near["high"]:+.3f}) for the RoadPatch plan versus baseline. Contact pairs are omitted from the serious-conflict count for that same run. A shift from contacts to serious conflicts can increase the latter count. Inspect both metrics, rather than treating the objective as a single crash forecast.

## Curated replay

Daytime, seed 17, Valparai. Baseline {replay["baseline"]["collisions"]} contact and {replay["baseline"]["conflicts"]} serious conflicts. Markings plus reflective markers produce {replay["delineation"]["collisions"]} contacts and {replay["delineation"]["conflicts"]} serious conflicts for the same initial state. The model grants extra preview and reduces lateral excursion, which changes separation and encounter timing. This case was chosen for demonstration. The separate batch measures variation.

## Reproduce

```bash
.venv/bin/python -m scripts.evaluate --runs {results["runs"]}
```

Raw samples are in [experiments/valparai-samples.csv](../experiments/valparai-samples.csv). Structured metrics, effective sample counts, sensitivity, solver frontier and provenance are in [experiments/valparai-summary.json](../experiments/valparai-summary.json). Wall-clock processing latency varies by machine.

## Limits

The deliberately constrained, synthetic encounters are neither traffic-volume forecasts nor field crash rates. The t intervals quantify model-sample variation under the selected seed and scenario distributions. They do not cover structural uncertainty from unmeasured friction, geometry, driver response, network reliability or deployment conditions. TTC and post-encroachment time are conditional quantities with effective counts in the JSON. Reported post-encroachment time is separation in crossing times at the focus station, not a field conflict-zone estimate.
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--runs", type=int, default=100, choices=(10, 25, 100, 500, 1000)
    )
    args = parser.parse_args()
    road = demo_roads()["valparai"]
    config = Scenario(seed=2027).model_dump()
    plan = optimise(road, config, 175000, 28000)
    results = experiment(
        road, config, plan["plan"], args.runs, ["day", "rain", "night"]
    )
    replay_config = {**config, "seed": 17}
    replay = {
        "baseline": simulate(road, replay_config)["metrics"],
        "delineation": simulate(road, replay_config, ["markings", "markers"])[
            "metrics"
        ],
    }
    (ROOT / "experiments" / "valparai-samples.csv").write_text(to_csv(results))
    summary = {key: value for key, value in results.items() if key != "samples"}
    (ROOT / "experiments" / "valparai-summary.json").write_text(
        json.dumps(
            {"optimisation": plan, "evaluation": summary, "replay": replay}, indent=2
        )
        + "\n"
    )
    document = render(plan, results, replay)
    (ROOT / "submission" / "evaluation.md").write_text(document)
    print(document)


if __name__ == "__main__":
    main()
