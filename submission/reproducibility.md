# Reproducibility Guide

All reported metrics, Replay traces, MILP recommendations, and Judge Mode summaries are generated deterministically from repository code.

## 1. Run Automated Verification Suites
```bash
# Python unit & API integration tests (26 tests)
.venv/bin/python -m pytest -v

# Frontend unit tests (Vitest) & TypeScript build
npm --prefix frontend test
npm --prefix frontend run build

# Public API gateway tests
npm --prefix gateway test

# End-to-end browser verification (desktop + mobile)
cd frontend
ROADPATCH_CHROMIUM=/usr/bin/google-chrome-stable npm run test:e2e
```

## 2. Regenerate Submission Experimental Data
```bash
.venv/bin/python -m scripts.evaluate --runs 100
```
This deterministic command (seeds: MILP training `[11, 27, 43, 71]`, MILP held-out `[103, 117, 139, 163]`, Monte Carlo batch `2027–2126`, replay `17`) produces:
- `experiments/valparai-samples.csv` (500 individual run rows)
- `experiments/valparai-summary.json` (CI tables, transition counts, weight sensitivity, vehicle-class analysis, solver frontier)
- `experiments/corridor-benchmarks.json` (25-seed × 4-corridor benchmark across Valparai, Ooty, Village, Rural)
- `scenarios/judge_bundle.json` (offline precomputed bundle for Judge Mode)
- `submission/evaluation.md` (rendered summary report)

## 3. Deterministic Guarantees
- Vehicle spawn order, desired speeds, driver reaction draws, and compliance draws use `random.Random(seed)`.
- GhostRoad 2.0 sensor noise and packet drops use an isolated `random.Random(seed ^ 51471)` stream so baseline trajectories remain invariant across sensing tests.
- Counterfactual Arena runs identical initial vehicle states (`frames[0]`) for Baseline and Intervention before treatment effects take hold.
