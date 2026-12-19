# BenX RoadPatch evaluation

## Experimental design

Synthetic Valparai Ghat · Hairpin 07, mixed traffic, 40-second horizon, 0.2-second physics step. Installation cap ₹175,000 and annual maintenance cap ₹28,000. The optimiser used seeds [11, 27, 43, 71] and reserved [103, 117, 139, 163] for its independent weather-stratified check. The separate five-treatment batch used seeds 2027–2126, rotating day, heavy rain and night with matched traffic and weather within each seed. There are 100 runs per treatment and 500 scenario executions.

## Observed simulation outcomes (Valparai 100-seed batch)

| Treatment | Contacts/run [95% CI] | Serious conflicts/run | Time to focus (s) | Minimum stopping margin (m) |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 2.380 [2.261, 2.499] | 1.170 | 9.33 | -39.17 |
| Static signage | 2.440 [2.304, 2.576] | 1.130 | 9.95 | -30.76 |
| Dynamic advisory | 2.190 [2.034, 2.346] | 1.560 | 10.88 | -24.73 |
| GhostRoad | 1.360 [1.229, 1.491] | 1.870 | 12.04 | -29.57 |
| RoadPatch plan | 1.080 [0.976, 1.184] | 2.010 | 10.04 | -17.94 |

The optimiser selected **Improved road markings, Visibility improvements** for **₹163,000** installation plus **₹15,800/year** in illustrative upkeep. Its robust held-out objective was 96.54 for baseline and 55.80 for the plan. The objective combines contact count, serious conflicts, excess speed, stopping deficit and time to focus, with a 40% weight on the worst weather stratum. Lower is preferred.

## Contact–conflict shift investigation

The separate batch found a paired mean difference of **-1.300 contacts/run** (95% t interval -1.445 to -1.155) and **+0.840 serious conflicts/run** (interval +0.684 to +0.996) for the RoadPatch plan versus baseline.

Why did serious conflicts rise from 1.170 to 2.010 per run?
- Within each run, colliding pairs are excluded from the serious-conflict bin.
- Across the 100 paired runs for the RoadPatch plan: **2** baseline contact pairs cleared completely to safe, **130** baseline contact pairs shifted into serious proximity conflicts, and **1** newly shifted timing conflicts occurred.
- Inspect both metrics alongside total dangerous encounters (`contacts + serious conflicts`), rather than treating the objective as a single crash forecast.

## Multi-corridor benchmark (25 paired seeds per corridor)

| Corridor | Geometry Source | Contacts/run (Δ) | Serious conflicts/run (Δ) | Dangerous encounters Δ | Robust loss |
| --- | --- | ---: | ---: | ---: | ---: |
| SH-78 Valparai Ghat · Real Hairpins (OSM) | Real OSM + DEM | 2.320 -> 2.280 (-0.040) | 0.800 -> 0.880 (+0.080) | +0.040 | 127.2 -> 116.2 |
| Kolli Hills Ghat · Real Switchbacks (OSM) | Real OSM + DEM | 1.760 -> 2.120 (+0.360) | 1.400 -> 1.240 (-0.160) | +0.200 | 95.5 -> 98.6 |
| Kalhatti Ghat · Real Ooty Descent (OSM) | Real OSM + DEM | 2.040 -> 2.360 (+0.320) | 1.200 -> 1.080 (-0.120) | +0.200 | 120.1 -> 128.5 |
| NH-44 Thoppur Ghat · Real Freight Grade (OSM) | Real OSM + DEM | 2.800 -> 2.920 (+0.120) | 0.680 -> 0.960 (+0.280) | +0.400 | 112.9 -> 116.2 |
| Valparai Ghat · Hairpin 07 | Synthetic | 2.400 -> 1.040 (-1.360) | 1.240 -> 2.040 (+0.800) | -0.560 | 95.2 -> 56.3 |
| Ooty Ridge · S-bend | Synthetic | 1.960 -> 0.640 (-1.320) | 1.160 -> 2.320 (+1.160) | -0.160 | 83.8 -> 48.4 |
| Tamil Nadu · Village Crossing | Synthetic | 1.040 -> 1.000 (-0.040) | 0.000 -> 0.000 (+0.000) | -0.040 | 35.4 -> 34.3 |
| Tamil Nadu · Rural Link | Synthetic | 2.160 -> 1.040 (-1.120) | 1.320 -> 2.080 (+0.760) | -0.360 | 86.6 -> 53.4 |

## Curated replay

Daytime, seed 17, Valparai. Baseline 1 contact and 2 serious conflicts. Markings plus reflective markers produce 0 contacts and 2 serious conflicts for the same initial state. The model grants extra preview and reduces lateral excursion, which changes separation and encounter timing. This case was chosen for demonstration. The separate batch measures variation.

## Reproduce

```bash
.venv/bin/python -m scripts.evaluate --runs 100
```

Raw samples are in [experiments/valparai-samples.csv](../experiments/valparai-samples.csv). Structured metrics, transition tables, weight sensitivity, vehicle-class summaries, and solver frontier are in [experiments/valparai-summary.json](../experiments/valparai-summary.json) and [experiments/corridor-benchmarks.json](../experiments/corridor-benchmarks.json).

## Limits

The deliberately constrained, synthetic encounters are neither traffic-volume forecasts nor field crash rates. The t intervals quantify model-sample variation under the selected seed and scenario distributions. They do not cover structural uncertainty from unmeasured friction, geometry, driver response, network reliability or deployment conditions. TTC and post-encroachment time are conditional quantities with effective counts in the JSON. Reported post-encroachment time is separation in crossing times at the focus station, not a field conflict-zone estimate.
