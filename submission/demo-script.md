# Two-Minute Demonstration Script & Storyboard (Judge Mode)

An interactive **Judge Mode** button in the top navigation bar runs this exact 120-second sequence offline using precomputed engine-verified results (`scenarios/judge_bundle.json`) with Pause, Resume, Restart, and Step 1–6 controls.

---

## 0:00–0:20 · Step 1: Hazardous Mountain Scenario (Mission Control)
- **Visual:** Full-screen 3D Digital Twin of *Valparai Ghat · Hairpin 07* (synthetic geometry, seed 17), showing mountain terrain, guardrails, road-surface risk heatmap, and mixed vehicles (motorcycle, truck, car, bus) approaching the 24 m hairpin.
- **Narration:** "BenX RoadPatch's mission is *Fix the road before it costs a life*. Here is a synthetic Valparai-inspired hairpin with a tight 24 m radius, downhill gradient, hillside sight occluders, and mixed heavy/two-wheeler traffic. Under seed 17, our deterministic 0.2-second traffic simulation records a modelled contact and two serious proximity conflicts."

## 0:20–0:40 · Step 2: Road DNA Structural Safety Fingerprint
- **Visual:** Open **Road DNA · Compiler**. Show the 10-axis structural risk bar chart, the chainage risk strip, and click **R002 Insufficient estimated stopping sight distance** -> click **Focus 3D Twin**.
- **Narration:** "Road DNA turns the centreline into an explainable 10-axis fingerprint. It exposes missing field attributes—such as the absent posted speed tag—rather than hiding them, and lets an engineer click any defect to focus the 3D twin directly on that chainage."

## 0:40–1:05 · Step 3: Accident Time Machine (Counterfactual Arena)
- **Visual:** Open **Counterfactual Arena**, click **Rewind to event**, and play Baseline (left) vs Markings + Reflective Markers (right) in synchronized slow motion (`0.5×`) alongside the Speed/Stopping/Separation charts.
- **Narration:** "In the Accident Time Machine, both sides start from the exact same seed-17 vehicles and driver parameters. Adding markings and reflective markers reduces lateral excursion and improves preview, shifting simulated contacts from 1 to 0 while transparently showing the two remaining conflicts."

## 1:05–1:30 · Step 4: Budget Optimiser (MILP)
- **Visual:** Open **Budget Optimiser** with ₹175,000 installation and ₹28,000 annual maintenance caps. Show the selected plan (*Improved road markings + Visibility improvements* at ₹163,000 install, ₹15,800/yr), Pareto frontier, and rejected treatment explanations.
- **Narration:** "Given real capital and annual upkeep limits, our SciPy mixed-integer optimiser accounts for pairwise treatment interactions and worst-weather performance. It selects markings plus visibility improvements, lowers held-out robust loss from 96.54 to 55.80, and explains why costlier or incompatible options were rejected."

## 1:30–1:45 · Step 5: District Prioritisation & 100-Seed Research Evidence
- **Visual:** Show **District Intelligence** priority ranking across the 4 corridors, then **Research Lab** showing the 100-seed paired batch (500 executions) and Contact–Conflict Shift table.
- **Narration:** "At district scale, authorities rank corridors by modelled priority and provenance. In our 100-seed experiment, contacts fell from 2.38 to 1.08 per run while serious conflicts rose from 1.17 to 2.01—because 130 avoided collisions shifted into the proximity conflict bin rather than vanishing silently."

## 1:45–2:00 · Step 6: Limitations, Field Validation & PDF Report
- **Visual:** Briefly show **Validation Workbench** (model vs field speed comparison) and click **Download PDF** in **Engineering Reports**.
- **Narration:** "We never present synthetic risks as verified real-world crash hotspots. RoadPatch pairs a Validation Workbench for site speed/sight calibration with an automated PDF engineering dossier so authorities know what to survey and pilot next."
