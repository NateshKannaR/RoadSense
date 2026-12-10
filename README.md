# BenX RoadPatch

**Fix the road before it costs a life.**

BenX RoadPatch is an interactive road safety engineering lab for the IIT Madras Road Safety Hackathon 2027. It asks which treatment packages a road authority could afford and how the packages change simulated outcomes under matched rural-road encounters.

A centreline compiler screens visibility, geometry and speed-related hazards. A deterministic traffic model runs driver, vehicle and weather scenarios. An interaction-aware mixed-integer optimiser recommends deployment packages under installation and annual maintenance caps. An interactive Three.js digital twin plays the actual traces in a browser.

## Run locally

Requires Git, Python 3.12 recommended, and Node.js 22.12+ or 24. On Arch Linux, the native package prerequisites are `git`, `python`, `nodejs`, and `npm`. On Debian-based distributions, install the corresponding packages and Python's `venv`. Use `PYTHON=python3.12` with the setup command if the default Python is outside the supported range.

```bash
git clone https://github.com/NateshKannaR/RoadSense.git
cd RoadSense
./scripts/setup.sh
./scripts/start.sh
```

Open [localhost:3000](http://127.0.0.1:3000/) and [OpenAPI docs](http://127.0.0.1:3000/docs). Dependency installation needs network access. The installed demo includes its own scenario geometry, renderer assets and fonts. SQLite defaults to `roadpatch.sqlite`. Override its path with `ROADPATCH_DB`.

For frontend development, run the following in separate terminals.

```bash
.venv/bin/python -m uvicorn backend.app:app --port 8008 --reload
npm --prefix frontend run dev
```

Open Vite at [localhost:5173](http://localhost:5173/).

### Vercel

The repository defines a public Vite website, a public API gateway, and a private FastAPI service. Use the repository root as the Vercel project root. See the [Vercel deployment guide](docs/vercel.md) for service routing, the private binding, local verification, and database setup.

### Docker

```bash
docker compose up --build
```

Open [localhost:3000](http://127.0.0.1:3000/). Compose keeps SQLite in the `roadpatch-data` volume.

## Offline demonstration

1. Open **Mission Control**. The default Valparai hairpin uses synthetic geometry and seed 17. Play or scrub the simulation to the reported contact.
2. Open **RoadPatch Replay** from the timeline and choose **Rewind to event**. Play the baseline and the markings-plus-markers counterfactual together. On this seed, simulated contacts change from one to zero. Both runs have two other serious conflicts.
3. Run **Budget Optimiser** at ₹175,000 capital and ₹28,000 annual maintenance. Inspect the measured frontier and deployment explanation, then compare the selected package.
4. In **GhostRoad Lab**, inject a sensor or communications outage. The system enters a conservative caution mode when usable observations are absent.
5. In **Research Lab**, run 100 paired seeds. Export CSV and JSON, then generate a Markdown report from **Engineering Reports**.

Use **Survey flyover** for a replay-synchronised route camera, or select the live corridor inset for an overhead view. The visual layers menu provides terrain contours, a 2D fallback, and a graphics quality switch. The scenario dialog controls weather, traffic composition, seed, speed, reaction parameters, compliance and vehicle dynamics overrides.

## Architecture

```mermaid
flowchart LR
  Files["Offline roads, GeoJSON, GPX, CSV, OSM"] --> Geometry["Metric geometry and data provenance"]
  Geometry --> Diagnostics["RoadCompiler diagnostics"]
  Geometry --> Model["Fixed-step traffic simulation"]
  Vehicles["Vehicle, weather and driver configuration"] --> Model
  Model --> Sensing["GhostRoad timestamped observations"]
  Sensing --> Model
  Model --> Solver["MILP plus matched-seed plan evaluation"]
  Solver --> Model
  Model --> Research["Paired experiments and reports"]
  Model --> API["FastAPI REST / WebSocket"]
  Solver --> API
  Research --> API
  API <--> DB[("SQLite")]
  API --> Twin["React workspace and Three.js digital twin"]
```

| Directory | Responsibility |
| --- | --- |
| `frontend/` | Mission Control, compiler, GhostRoad, studio, optimiser, arena, research and reports |
| `backend/` | Validated REST, trace-streaming WebSocket, persistence and Markdown report |
| `simulation/` | Metric geometry ingestion, diagnostics, physical equations, sensing and trace generation |
| `optimisation/` | Seeded calibration, pair interactions, MILP, greedy baseline, frontier and held-out evaluation |
| `scenarios/`, `datasets/`, `assets/` | Synthetic scenarios, import examples and rendering/asset provenance |
| `experiments/`, `tests/` | Actual batch samples, evaluation code and automated regression tests |
| `docs/`, `submission/` | Methods, API reference, prior art and hackathon materials |

## Scientific methodology and results

Interventions modify explicit model parameters such as approach-speed targets, sight-distance clearance and lateral excursion. The optimiser fits marginal and pairwise changes from common random seeds, solves a binary cost-constrained model, then re-simulates the shortlist. It reports the measured frontier of that shortlist and tests the selected package against a disjoint set of seeds. The bundle includes a separate 100-seed, five-treatment experiment with 500 actual simulations.

| Metric | Baseline | RoadPatch plan |
| --- | ---: | ---: |
| Mean simulated contacts per run | 2.380 | 1.080 |
| Mean serious conflicts per run | 1.170 | 2.010 |
| Mean time to the focus station | 9.33 s | 10.04 s |
| Mean minimum stopping margin | −39.17 m | −17.94 m |

With the synthetic Valparai corridor and the stated caps, the selected treatments were improved road markings and visibility improvements at an illustrative ₹163,000 installation and ₹15,800 annual upkeep. The paired contact difference was −1.300 per run (95% interval −1.445 to −1.155). The higher serious-conflict count is an important result. The metric counts pairs that did not contact in that run, and the model can also change which encounters occur. See the [actual evaluation](submission/evaluation.md), [methodology](docs/methodology.md) and [prior-art comparison](submission/prior-art.md).

## Verify and reproduce

```bash
.venv/bin/python -m pytest
npm --prefix frontend test
npm --prefix frontend run build
cd frontend
npx playwright install chromium
npm run test:e2e
cd ..
.venv/bin/python -m scripts.evaluate --runs 100
```

The Playwright suite launches the built application if port 3000 is free. Set `ROADPATCH_TEST_URL` to target an existing instance or `ROADPATCH_CHROMIUM` to use a compatible installed Chromium. See the [API guide](docs/api.md) for import formats and reproducible requests.

## Scope and limitations

- The model is a one-corridor, two-direction traffic research prototype. Contacts and proximity conflicts use simplified vehicle envelopes. Time to focus is a capped passage-time proxy. The demo traffic intentionally creates stressful encounters.
- Geometry diagnostics screen a focus segment using centreline calculations, source attributes and configured occluders. Field sight distance, pavement friction, speed guidance and installed infrastructure require survey.
- Sensing and communication are simulated. GhostRoad uses delayed, noisy observations and defaults to caution. Reported warning lead time and false alarms are matched to subsequent modelled encounters.
- A radius, grade or speed tag represents the supplied data or an identified modelling assumption. The dataset and scenario files document provenance. Installation and maintenance figures are illustrative estimates.
- Model results and experimental speed guidance have no field certification. SUMO/TraCI, regional network analysis, terrain streaming and field deployment are outside this prototype.

## Credits and licensing

Team BenX. Application code and original synthetic assets are under the [MIT License](LICENSE). Map data supplied by users retains its original license and attribution requirements. See [asset provenance](assets/README.md), [dataset provenance](datasets/README.md), and [technical references](docs/methodology.md#references).
