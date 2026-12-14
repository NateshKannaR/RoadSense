# Installation & Deployment Feasibility Guide

## Local Offline Installation

### Prerequisites
- Git
- Python 3.12–3.14 (with `venv`)
- Node.js 22+ and `npm`

### One-Step Setup
```bash
git clone https://github.com/NateshKannaR/RoadSense.git
cd RoadSense
./scripts/setup.sh
./scripts/start.sh
```
Open `http://127.0.0.1:3000/` for the full application and `http://127.0.0.1:3000/docs` for live OpenAPI documentation. Once dependencies are installed, **all simulations, Road DNA diagnostics, GhostRoad 2.0, MILP optimisation, Copilot queries, Judge Mode, and PDF report exports work 100% offline** with no external map tiles, paid APIs, or cloud LLM keys required.

### Development Mode (Hot Reload)
```bash
# Terminal 1 — Backend
.venv/bin/python -m uvicorn backend.app:app --port 8008 --reload

# Terminal 2 — Frontend
npm --prefix frontend run dev
```
Open `http://localhost:5173/`.

### Docker Deployment
```bash
docker compose up --build
```
Serves on `http://localhost:3000/` with persistent SQLite storage in the `roadpatch-data` volume.

### Vercel Hosted Services
`vercel.json` configures three services:
- `frontend` (Vite static bundle)
- `gateway` (Express proxy forwarding `/api/*`, `/docs`, `/openapi.json`)
- `backend` (FastAPI via `backend.vercel:app`, maxDuration 120 s)

Hosted serverless constraints (`ROADPATCH_SERVERLESS=1`):
- Experiment runs are capped at 100 paired seeds per request (1,000 locally).
- Synchronous job execution within request lifetime; custom road persistence requires `ROADPATCH_DATABASE_URL` (PostgreSQL).
