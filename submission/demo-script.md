# Two-Minute Demonstration Script & Storyboard (Judge Mode)

An interactive **Judge Mode** button in the top navigation bar runs this exact 120-second sequence offline using precomputed engine-verified results (`scenarios/judge_bundle.json`) with Pause, Resume, Restart, and Step 1–6 controls.

---

## 0:00–0:20 · Step 1: Hazardous Mountain Scenario & Real OSM Corridors (Mission Control)
- **Visual:** Full-screen 3D Digital Twin of *Valparai Ghat · Hairpin 07* (synthetic geometry, seed 17), showing mountain terrain, guardrails, road-surface risk heatmap, mixed vehicles, and the one-click **Corridors** strip (featuring 4 real OpenStreetMap + Copernicus 30m DEM Tamil Nadu corridors alongside benchmark scenarios) plus the live **Baseline (As-Is) vs With RoadPatch** 3D toggle.
- **Narration:** "BenX RoadPatch's mission is *Fix the road before it costs a life*. Right in Mission Control, judges can inspect both our deterministic hairpin benchmark and four real Tamil Nadu blackspot corridors built from OpenStreetMap and 30m Copernicus DEM—and flip live between Baseline and With RoadPatch right inside the 3D scene."

## 0:20–0:40 · Step 2: Road DNA Structural Safety Fingerprint
- **Visual:** Open **Road DNA · Compiler**. Show the 10-axis structural risk bar chart, the chainage risk strip, and click **R002 Insufficient estimated stopping sight distance** -> click **Focus 3D Twin**.
- **Narration:** "Road DNA turns the centreline into an explainable 10-axis fingerprint. It exposes missing field attributes—such as the absent posted speed tag—rather than hiding them, and lets an engineer click any defect to focus the 3D twin directly on that chainage."

## 0:40–1:05 · Step 3: Accident Time Machine (Counterfactual Arena)
- **Visual:** Open **Counterfactual Arena**, click **Rewind to event**, and play Baseline (left) vs Markings + Reflective Markers (right) in synchronized slow motion (`0.5×`) alongside the Speed/Stopping/Separation charts.
- **Narration:** "In the Accident Time Machine, both sides start from the exact same seed-17 vehicles and driver parameters. Adding markings and reflective markers reduces lateral excursion and improves preview, shifting simulated contacts from 1 to 0 while transparently showing the two remaining conflicts."

## 1:05–1:30 · Step 4: Budget Optimiser (MILP)
- **Visual:** Open **Budget Optimiser** with ₹175,000 installation and ₹28,000 annual maintenance caps. Show the selected plan (*Improved road markings + Visibility improvements* at ₹163,000 install, ₹15,800/yr), Pareto frontier, and rejected treatment explanations.
- **Narration:** "Given real capital and annual upkeep limits, our SciPy mixed-integer optimiser accounts for pairwise treatment interactions and worst-weather performance. It selects markings plus visibility improvements, lowers held-out robust loss from 96.54 to 55.80, and explains why costlier or incompatible options were rejected."

## 1:30–1:45 · Step 5: 8-Corridor District Prioritisation & 100-Seed Research Evidence
- **Visual:** Show **District Intelligence** priority ranking across all 8 corridors (4 real OSM+DEM Tamil Nadu ghats/highways + 4 benchmarks), then **Research Lab** showing the 100-seed paired batch (500 executions), Contact–Conflict Shift table, and 8-corridor benchmark.
- **Narration:** "At district scale, authorities rank real OSM+DEM and benchmark corridors alongside MoRTH 2022 baselines (64,105 crashes and 17,884 fatalities in Tamil Nadu). In our 100-seed Valparai experiment, contacts fell 2.38 → 1.08 per run while serious conflicts rose 1.17 → 2.01 as avoided collisions shifted bins. Across our 8-corridor benchmark, Valparai's package worsened Kalhatti and Kolli Hills—proving one-size-fits-all retrofits fail without corridor-specific MILP optimisation."

## 1:45–2:00 · Step 6: Limitations, Field Validation & PDF Report
- **Visual:** Briefly show **Validation Workbench** (model vs field speed comparison) and click **Download PDF** in **Engineering Reports**.
- **Narration:** "We never present synthetic risks as verified real-world crash hotspots. RoadPatch pairs a Validation Workbench for site speed/sight calibration with an automated PDF engineering dossier so authorities know what to survey and pilot next."
