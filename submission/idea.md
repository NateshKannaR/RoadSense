# BenX RoadPatch — Final Idea Submission

- **Team:** BenX
- **Competition:** IIT Madras Road Safety Hackathon 2027
- **Theme:** Safer Speeds on Rural Roads and Highways
- **Mission:** **Fix the road before it costs a life.**

## 1. Problem Statement
Rural ghat hairpins, narrow two-lane links, and ungraded village crossings in India face compounded safety deficits: short curve sight lines, steep downhill grades, missing posted speed tags, mixed traffic (two-wheelers, auto-rickshaws, passenger cars, heavy trucks and buses), and wet/night visibility collapse. Road authorities often have limited near-term capital (₹1.5–4 lakh per corridor) and annual maintenance budgets, yet lack an interactive, evidence-backed tool to screen geometric hazards, test intervention interactions before civil work, and justify why one treatment package beats another.

## 2. Proposed Solution: BenX RoadPatch V2.0
BenX RoadPatch is an interactive, research-backed road safety intelligence and infrastructure investment platform that turns raw road centrelines (`GeoJSON`, `GPX`, `CSV`, offline `OSM`, or manual geometry) into:

1. **District-Level Road Safety Intelligence:** Multi-corridor screening, provenance tracking (`Synthetic` vs `Imported/Public Map` vs `Surveyed`), priority ranking, and one-click simulation launch.
2. **Road DNA Structural Safety Fingerprint:** A 10-dimension explainable diagnostic fingerprint (`curvature`, `gradient`, `lane width`, `sight distance`, `obstructions`, `stopping margin`, `speed consistency`, `pedestrian exposure`, `heavy-vehicle sensitivity`, `surface & weather`) plus a chainage risk strip and click-to-focus 3D inspection.
3. **Next-Gen Three.js Digital Twin:** Physically based mountain terrain, continuous road-surface risk heatmaps, guardrails, chevron signs, cat's-eye studs, distinct 3D vehicles (truck, bus, car, auto-rickshaw, motorcycle, scooter, bicycle) with headlights/brake lights, weather rendering, interactive vehicle inspection, 10 camera modes, and a reliable 2D fallback.
4. **Accident Time Machine (Counterfactual Arena):** Synchronized matched-seed replay comparing Existing Road vs Intervention side by side, with slow-motion replay (`0.1×`–`4×`), event bookmarks, synchronized speed/stopping/separation charts, and trace-derived encounter transition explanations.
5. **District & Corridor Budget Optimiser (MILP):** SciPy mixed-integer programming accounting for pairwise intervention interactions, installation & annual maintenance caps, compatibility constraints, greedy & single-treatment baselines, and held-out seed validation.
6. **GhostRoad 2.0 Virtual Cooperative Sensing:** Timestamped V2I observation streams with detection noise, latency, packet loss, stale track expiration, interactive fault injection, and conservative caution defaults.
7. **RoadPatch AutoDesign Studio & Road Safety Copilot:** Interactive intervention designer with undo/redo and saved plans, paired with a deterministic offline engineering assistant grounded strictly in computed diagnostics, traces, and solver outputs.
8. **Advanced Research Lab, Validation Workbench & PDF Dossiers:** Paired Monte Carlo evaluation with 95% Student *t* intervals, contact-to-conflict shift decomposition, objective weight sensitivity, multi-corridor benchmarking, field observation comparison, and automated PDF/Markdown/JSON/CSV engineering reports.

## 3. Research Evidence (Actual Engine Runs)
- **Valparai 100-seed paired batch (500 executions, `day`/`rain`/`night`):**
  - MILP selected **Improved road markings + Visibility improvements** at **₹163,000** installation + **₹15,800/yr** upkeep (under ₹175k / ₹28k caps), reducing held-out robust objective loss from `96.54` to `55.80`.
  - Mean simulated contacts dropped from **2.380 [2.261, 2.499]** to **1.080 [0.976, 1.184]** per run (paired Δ **−1.300**).
  - Mean serious conflicts shifted from **1.170** to **2.010** per run (+0.840) because avoided collisions (130 pairs) shifted from the contact bin into the serious proximity conflict bin, while 2 pairs cleared to safe. Total dangerous encounters decreased.
- **Multi-corridor benchmark (25 paired seeds × 4 corridors):** Contacts decreased across Valparai (`2.400 -> 1.040`), Ooty (`1.960 -> 0.640`), Rural (`2.160 -> 1.040`), and Village (`1.040 -> 1.000`).

## 4. Expected Contribution & Field Pathway
RoadPatch does not claim to replace physical engineering surveys or certify real-world crash reductions. Its contribution is an auditable, offline-capable screening and counterfactual decision workflow that links geometry, mixed-traffic dynamics, and constrained portfolio optimisation—showing authorities what to survey first, which treatments fit the budget, and why trade-offs occur.
