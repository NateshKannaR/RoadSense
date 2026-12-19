# BenX RoadPatch — Ten-Slide Pitch Deck

---

## Slide 1: Fix the Road Before It Costs a Life
- **BenX RoadPatch V2.0** — Research-Backed Road Safety Intelligence & Infrastructure Investment Platform
- **Team BenX** | IIT Madras Road Safety Hackathon 2027 (Safer Speeds on Rural Roads and Highways)
- **Core Idea:** Screen road geometry, simulate matched counterfactual encounters, and optimise affordable intervention packages before breaking ground.

---

## Slide 2: The Rural Corridor Safety Gap
- Mountain ghats, narrow two-lane rural connectors, and village crossings suffer from tight curves, downhill braking deficits, blind occluders, and missing speed signage.
- **The Authority Dilemma:** Given a ₹1.75 lakh capital cap and ₹28,000/yr maintenance cap, which combination of markings, signage, visibility clearing, or sensing actually improves safety under rain and night conditions?
- Existing workflows separate geometric screening, traffic simulation, and budget allocation into disconnected silos.

---

## Slide 3: Prior Art & Where RoadPatch Fits
- **iRAP / Road Assessment:** Static star ratings & investment plans; lacks interactive matched-seed trajectory replay.
- **FHWA IHSDM / SSAM:** Design consistency and trajectory conflict surrogates; requires external traffic runs and lacks integrated MILP budget portfolio selection.
- **Cooperative Perception (ETSI TS 103 324):** Shares roadside detections; rarely paired with physical treatment trade-offs and fault-caution testing.
- **BenX RoadPatch Contribution:** Integrates centreline Road DNA screening, fixed-step counterfactual simulation, interaction-aware MILP optimisation, and fault-tolerant V2I emulation in one reproducible workspace. *(No unverified "world's first" claims.)*

---

## Slide 4: District Intelligence, Real OSM+DEM Corridors & Road DNA
- Built with **8 preloaded corridors**: 4 real OpenStreetMap (ODbL) + Copernicus 30m DEM Tamil Nadu routes (`SH-78 Valparai`, `Kolli Hills 70-Hairpins`, `Kalhatti Ghat Ooty`, `NH-44 Thoppur`) plus 4 reproducible benchmark scenarios, alongside live **Import OSM Route** and MoRTH 2022 state benchmarks (`64,105` crashes / `17,884` fatalities in TN).
- Strict provenance labels (`Synthetic` vs `Imported` vs `Surveyed`) ensure model outputs are never mispresented as verified crash blackspots.
- **Road DNA** scores 10 structural risk axes and lets engineers click any flagged defect (**Focus 3D Twin**) to snap the camera directly to that chainage.

---

## Slide 5: Next-Generation 3D Digital Twin
- Built with React Three Fiber + Three.js + physically based materials:
  - Elevation terrain with contour shaders, guardrails, chevron signs, cat's-eye studs, and road-surface risk heatmaps.
  - Distinct 3D models: **trucks, buses, cars, auto-rickshaws, motorcycles, scooters, bicycles** with headlights and dynamic brake lights.
  - 10 cameras (`Cinematic`, `Survey flyover`, `Drone`, `Satellite overhead`, `Driver`, `Motorcycle`, `Roadside sensor`, `Follow vehicle`, `Bird's-eye`, `Free camera`), click-to-inspect stopping/reaction envelopes, adaptive quality, and 2D SVG fallback.

---

## Slide 6: Accident Time Machine — Counterfactual Replay
- Synchronized side-by-side 3D replay under **identical initial random seeds**:
  - **LEFT:** Existing road (`Valparai Seed 17` -> 1 simulated contact, 2 serious conflicts).
  - **RIGHT:** After Markings + Reflective Markers (`Seed 17` -> **0 simulated contacts**, 2 serious conflicts).
- Includes slow-motion (`0.1×`–`4×`), event bookmarks, synchronized speed/stopping/separation charts, trace-derived encounter explanations, and JSON/CSV evidence export.

---

## Slide 7: District & Corridor Budget Optimiser (MILP)
- SciPy mixed-integer linear programming (`milp`) with pairwise interaction residuals (`z_ij = x_i x_j`), installation & annual maintenance caps, compatibility exclusions, and worst-weather robustness (`40%` minimax weight).
- Supports both **Single Corridor MILP** and **District Multi-Corridor Portfolio MILP** with road-level constraints, preferred categories, rejected reasons, greedy/individual baselines, and Pareto cost–safety frontier.

---

## Slide 8: GhostRoad 2.0 & Road Safety Copilot
- **GhostRoad 2.0:** Simulates timestamped V2I observations with Gaussian range/speed error, network delay, packet loss, stale expiration (`1.2 s`), and blind-curve ETA conflict prediction. Fault injection defaults strictly to conservative **CAUTION**—never claiming a real road is safe.
- **Road Safety Copilot:** Deterministic, offline explainable engineering assistant answering budget, rejection, missing-data, and conflict-shift queries directly from live model outputs.

---

## Slide 9: Scientific Validation & Experimental Results
- **100-Seed Valparai Experiment (500 executions across day, rain, night):**
  - MILP selected **Improved road markings + Visibility improvements** (₹163,000 install, ₹15,800/yr upkeep); held-out robust loss improved **96.54 → 55.80**.
  - Contacts/run dropped **2.380 [2.261, 2.499] → 1.080 [0.976, 1.184]** (paired Δ **−1.300**).
  - Serious conflicts rose **1.170 → 2.010** (+0.840): **130 former contacts shifted into serious proximity conflicts** (avoiding collision) while 2 cleared to safe.
- **8-Corridor Benchmark (25 seeds × 8 corridors):** Contacts dropped across synthetic Valparai (`2.400 → 1.040`), Ooty (`1.960 → 0.640`), Rural Link (`2.160 → 1.040`), Village (`1.040 → 1.000`), and real SH-78 Valparai (`2.320 → 2.280`, robust loss `127.2 → 116.2`)—while applying Valparai's package to steeper/longer real switchbacks (Kalhatti `120.1 → 128.5`, Kolli Hills `95.5 → 98.6`) worsened outcomes, proving why corridor-specific MILP optimisation is required rather than cookie-cutter deployment.

---

## Slide 10: Engineering Reliability, Field Pathway & Judge Mode
- **Offline & Portable:** Runs locally via Python + Node (or Docker) with zero paid APIs; also structured for Vercel deployment.
- **Validation Workbench & PDF Reports:** Compares model speeds/sight distance against uploaded field surveys and exports multi-page PDF, Markdown, JSON, and CSV dossiers.
- **Staged Field Pathway:** (1) Survey geometry, friction & spot speeds → (2) Authority design review → (3) Shadow sensing validation → (4) Controlled pilot monitoring.
