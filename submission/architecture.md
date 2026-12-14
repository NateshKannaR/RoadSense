# Technical Architecture

## System Overview

```mermaid
flowchart LR
  Inputs["GeoJSON / GPX / CSV / OSM / Manual + Survey Observations"] --> Geometry["Metric Geometry & Provenance (pyproj, Shapely, SciPy Spline)"]
  Geometry --> District["District Intelligence & Priority Screening"]
  Geometry --> DNA["Road DNA 10-Axis Fingerprint & Diagnostics (R001–R012)"]
  Geometry --> Sim["Fixed-Step 0.2s Deterministic Simulator (SI Physics + Caching)"]
  Ghost["GhostRoad 2.0 V2I Sensor Network (Noise, Latency, Loss, Staleness)"] <--> Sim
  Sim --> Counterfactual["Accident Time Machine (Matched-Seed Trace Diff)"]
  Sim --> MILP["Corridor & District Portfolio MILP (SciPy MILP + Held-Out Check)"]
  Sim --> Research["Research Lab (Monte Carlo, Transitions, Weight Sensitivity, Benchmarks)"]
  DNA --> Copilot["Offline Deterministic Road Safety Copilot"]
  MILP --> Copilot
  Research --> Copilot
  Sim --> API["FastAPI REST / WebSocket + Rate Limiter + PDF Generator"]
  API <--> DB[("SQLite / PostgreSQL")]
  API --> UI["React 19 + TypeScript + Three.js / R3F Digital Twin + Recharts"]
```

## Component Layers

| Layer | Modules | Responsibilities |
| --- | --- | --- |
| **Simulation & Physics** | `simulation/geometry.py`, `physics.py`, `diagnostics.py`, `interventions.py`, `sensors.py`, `engine.py` | WGS84→AEQD projection, cubic spline curvature/grade, 10-axis Road DNA, SI stopping & sight equations, GhostRoad 2.0 packet state machine, deterministic trace generation + LRU memoization |
| **Mathematical Optimisation** | `optimisation/solver.py` | Single-corridor interaction-aware MILP (`z_ij = x_i x_j`), multi-corridor district portfolio MILP with road constraints & coverage floors, greedy & solo baselines, Pareto frontier, disjoint held-out validation |
| **Research & Validation** | `experiments/evaluation.py`, `backend/validation.py` | Paired-seed Monte Carlo evaluation, 95% Student *t* intervals, contact→conflict encounter transition decomposition, objective weight sensitivity, vehicle-class analysis, 4-corridor benchmarking, field survey MAE/RMSE comparison |
| **API, Copilot & Reports** | `backend/app.py`, `models.py`, `district.py`, `copilot.py`, `pdf_report.py`, `report.py`, `store.py` | Pydantic-validated REST & WebSocket API, per-IP rate limiting on heavy jobs, deterministic offline Q&A engine, pure-Python multi-page PDF generator, SQLite/PostgreSQL persistence & serverless mode |
| **Frontend Workspace** | `frontend/src/App.tsx`, `Twin.tsx`, `Compiler.tsx`, `DistrictIntel.tsx`, `Laboratories.tsx`, `components.tsx`, `style.css` | Collapsible dark/light workspace, `Ctrl+K` command palette, Three.js digital twin (10 cameras, distinct vehicle meshes, road heatmaps, click-to-inspect, 2D fallback), Accident Time Machine, Judge Mode |
| **Deployment & Gateway** | `gateway/index.js`, `Dockerfile`, `compose.yaml`, `vercel.json` | Express public API gateway for Vercel Services, Docker multi-stage build, offline laptop execution |
