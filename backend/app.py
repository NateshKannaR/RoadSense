from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import threading
import time
from uuid import uuid4
from xml.etree.ElementTree import ParseError

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

from backend import store
from backend.copilot import answer_question
from backend.district import district_network, parse_batch_roads
from backend.engineering import (
    auto_design_package,
    fetch_live_osm_corridor,
    irc_audit,
    sensitivity_sweep,
)
from backend.models import (
    AutoDesignRequest,
    BenchmarkRequest,
    CopilotQuery,
    DistrictOptimise,
    Experiment,
    ImportRoad,
    LiveRouteImport,
    ManualRoad,
    Optimise,
    Plan,
    Scenario,
    SessionReport,
    ValidationPayload,
    Weather,
)
from backend.pdf_report import generate_pdf
from backend.report import report
from backend.validation import compare_observations
from experiments.evaluation import benchmark_corridors, experiment, to_csv
from optimisation.solver import optimise, optimise_district
from simulation.diagnostics import analyze
from simulation.engine import cached_simulate, simulate
from simulation.geometry import compile_road, demo_roads, parse_road
from simulation.interventions import LIBRARY, placements

app = FastAPI(
    title="BenX RoadPatch",
    version="0.2.0",
    description="Research prototype for simulated road safety interventions.",
)
pool = ThreadPoolExecutor(max_workers=2)

_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LOCK = threading.Lock()
_RATE_LIMIT_PER_MIN = int(os.getenv("ROADPATCH_COMPUTE_RPM", "90"))


def enforce_rate_limit(request: Request, bucket: str):
    if _RATE_LIMIT_PER_MIN <= 0:
        return
    host = request.client.host if request.client else "local"
    key = f"{host}:{bucket}"
    now = time.monotonic()
    with _RATE_LOCK:
        q = _RATE_BUCKETS[key]
        while q and now - q[0] > 60.0:
            q.popleft()
        if len(q) >= _RATE_LIMIT_PER_MIN:
            raise HTTPException(
                429,
                "Rate limit reached for heavy computational endpoint. Retry in a few seconds.",
            )
        q.append(now)


def all_roads():
    return [*demo_roads().values(), *store.all_in("road")]


def get_road(road_id):
    road = demo_roads().get(road_id) or store.get(road_id, "road")
    if road is None:
        raise HTTPException(404, "Road not found.")
    return road


def plan_data(request, road):
    plan = [item.model_dump(exclude_none=True) for item in request.plan]
    if any(item.get("at", 0) > road["length"] for item in plan):
        raise HTTPException(422, "Intervention chainage must be within the road.")
    return plan


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/capabilities")
def capabilities():
    return {
        "saved_runs": store.PERSISTENT,
        "max_experiment_runs": 100 if store.SERVERLESS else 1000,
    }


def require_storage():
    if not store.PERSISTENT:
        raise HTTPException(
            409, "Saving custom roads and scenarios requires a connected database."
        )


@app.get("/api/roads")
def roads():
    entries = all_roads()
    return [
        {
            key: road[key]
            for key in ("id", "name", "region", "description", "source", "length")
        }
        for road in entries
    ]


@app.get("/api/district/network")
def district(weather: Weather = "day"):
    return district_network(all_roads(), weather)


@app.get("/api/roads/{road_id}")
def road_detail(road_id: str):
    return get_road(road_id)


@app.get("/api/roads/{road_id}/analysis")
def analysis(road_id: str, weather: Weather = "day", speed: float | None = None):
    if speed is not None and not 5 <= speed <= 140:
        raise HTTPException(422, "Speed must be within 5–140 km/h.")
    return analyze(get_road(road_id), weather, speed)


@app.get("/api/roads/{road_id}/irc-audit")
def road_irc_audit(road_id: str, weather: Weather = "day", speed: float | None = None):
    if speed is not None and not 5 <= speed <= 140:
        raise HTTPException(422, "Speed must be within 5–140 km/h.")
    return irc_audit(get_road(road_id), weather, speed)


@app.post("/api/roads/auto-design")
def road_auto_design(payload: AutoDesignRequest):
    road = get_road(payload.scenario.road_id)
    return auto_design_package(road, payload.scenario.model_dump(), payload.budget)


@app.post("/api/simulations/sensitivity-sweep")
def run_sensitivity_sweep(payload: Plan):
    road = get_road(payload.scenario.road_id)
    return sensitivity_sweep(road, payload.scenario.model_dump(), plan_data(payload, road))


def save_road(spec):
    try:
        road = compile_road({**spec, "id": uuid4().hex})
    except (ValueError, TypeError, IndexError) as error:
        raise HTTPException(422, str(error)) from error
    store.put(road["id"], "road", road)
    return road


@app.post("/api/roads/import", status_code=201)
def import_road(payload: ImportRoad):
    require_storage()
    try:
        spec = parse_road(payload.content, payload.format, payload.name, payload.width)
    except (ValueError, TypeError, KeyError, IndexError, ParseError) as error:
        raise HTTPException(422, f"Invalid road input. {error}") from error
    return save_road(spec)


@app.post("/api/roads/import-batch", status_code=201)
def import_roads_batch(payload: ImportRoad):
    require_storage()
    try:
        specs = parse_batch_roads(
            payload.content, payload.format, payload.name, payload.width
        )
    except (ValueError, TypeError, KeyError, IndexError, ParseError) as error:
        raise HTTPException(422, f"Invalid batch road input. {error}") from error
    return [save_road(spec) for spec in specs]


@app.post("/api/roads/import-live-route", status_code=201)
def import_live_route(payload: LiveRouteImport, request: Request):
    enforce_rate_limit(request, "live_osm")
    require_storage()
    try:
        spec = fetch_live_osm_corridor(
            payload.name,
            payload.start_lon,
            payload.start_lat,
            payload.end_lon,
            payload.end_lat,
            payload.width,
            payload.speed_limit,
        )
    except Exception as error:
        raise HTTPException(422, f"Live OpenStreetMap/DEM fetch failed: {error}") from error
    return save_road(spec)


@app.post("/api/roads/manual", status_code=201)
def manual_road(payload: ManualRoad):
    require_storage()
    return save_road(
        {
            "region": "User-configured road",
            "source": "Manual scenario geometry",
            "description": "User-configured local coordinates.",
            "default_speed": payload.speed_limit or 50,
            **payload.model_dump(),
        }
    )


@app.get("/api/interventions")
def interventions():
    return list(LIBRARY.values())


@app.post("/api/scenarios", status_code=201)
def save_scenario(payload: Scenario):
    require_storage()
    get_road(payload.road_id)
    identifier = uuid4().hex
    scenario = {"id": identifier, **payload.model_dump()}
    store.put(identifier, "scenario", scenario)
    return scenario


@app.get("/api/scenarios/{identifier}")
def scenario_detail(identifier: str):
    data = store.get(identifier, "scenario")
    if data is None:
        raise HTTPException(404, "Scenario not found.")
    return data


@app.post("/api/simulations")
def simulation(payload: Plan):
    road = get_road(payload.scenario.road_id)
    result = cached_simulate(
        road, payload.scenario.model_dump(), plan_data(payload, road), trace=True
    )
    identifier = uuid4().hex
    result["id"] = identifier
    store.put(identifier, "simulation", result)
    return result


@app.post("/api/counterfactual")
def counterfactual(payload: Plan):
    """Run matched-seed Baseline vs Intervention and compute trace-derived encounter diff."""
    road = get_road(payload.scenario.road_id)
    sc = payload.scenario.model_dump()
    plan = plan_data(payload, road)
    baseline = cached_simulate(road, sc, [], trace=True)
    treated = cached_simulate(road, sc, plan, trace=True)

    base_enc = {e["pair"]: e for e in baseline.get("encounters", [])}
    treat_enc = {e["pair"]: e for e in treated.get("encounters", [])}
    pair_changes = []
    for pair in sorted(set(base_enc) | set(treat_enc)):
        b_item = base_enc.get(pair)
        t_item = treat_enc.get(pair)
        b_status = b_item["outcome"] if b_item else "safe"
        t_status = t_item["outcome"] if t_item else "safe"
        pair_changes.append(
            {
                "pair": pair,
                "baseline_outcome": b_status,
                "treatment_outcome": t_status,
                "baseline_time_s": b_item["time"] if b_item else None,
                "treatment_time_s": t_item["time"] if t_item else None,
                "transition": f"{b_status} -> {t_status}",
            }
        )

    timeline = []
    for b_frame, t_frame in zip(baseline["frames"], treated["frames"]):
        b_speeds = [v["v"] * 3.6 for v in b_frame["vehicles"] if not v["exited"]]
        t_speeds = [v["v"] * 3.6 for v in t_frame["vehicles"] if not v["exited"]]
        b_stops = [v["stop"] for v in b_frame["vehicles"] if not v["exited"]]
        t_stops = [v["stop"] for v in t_frame["vehicles"] if not v["exited"]]
        timeline.append(
            {
                "t": b_frame["t"],
                "baseline_mean_kmh": round(sum(b_speeds) / len(b_speeds), 1)
                if b_speeds
                else 0.0,
                "treatment_mean_kmh": round(sum(t_speeds) / len(t_speeds), 1)
                if t_speeds
                else 0.0,
                "baseline_max_stop_m": round(max(b_stops), 1) if b_stops else 0.0,
                "treatment_max_stop_m": round(max(t_stops), 1) if t_stops else 0.0,
                "baseline_min_sep_m": b_frame.get("min_pair_sep"),
                "treatment_min_sep_m": t_frame.get("min_pair_sep"),
            }
        )

    return {
        "seed": sc["seed"],
        "weather": sc["weather"],
        "road_id": road["id"],
        "baseline": baseline,
        "treatment": treated,
        "pair_changes": pair_changes,
        "timeline": timeline,
        "note": "All replay outcomes and frame deltas are simulated directly from matched initial seeds.",
    }


@app.get("/api/simulations/{identifier}")
def simulation_detail(identifier: str):
    result = store.get(identifier, "simulation")
    if result is None:
        raise HTTPException(404, "Simulation not found.")
    return result


@app.websocket("/api/simulations/{identifier}/stream")
async def simulation_stream(websocket: WebSocket, identifier: str):
    result = store.get(identifier, "simulation")
    if result is None:
        await websocket.close(code=4404)
        return
    await websocket.accept()
    try:
        await websocket.send_json(
            {
                "type": "metadata",
                "seed": result["seed"],
                "vehicles": result["vehicles"],
                "duration": result["duration"],
            }
        )
        for frame in result["frames"]:
            await websocket.send_json({"type": "frame", **frame})
        await websocket.send_json(
            {
                "type": "complete",
                "metrics": result["metrics"],
                "events": result["events"],
            }
        )
        await websocket.close()
    except WebSocketDisconnect:
        return


def enqueue(category, work):
    identifier = uuid4().hex
    if store.SERVERLESS:
        # The function must finish the computation before responding.
        result = {
            "id": identifier,
            "status": "complete",
            "progress": 1,
            "result": work(lambda _: None),
        }
        store.put(identifier, category, result)
        return result
    store.put(
        identifier, category, {"id": identifier, "status": "queued", "progress": 0}
    )

    def run():
        def update(progress):
            store.put(
                identifier,
                category,
                {"id": identifier, "status": "running", "progress": progress},
            )

        try:
            update(0)
            result = work(update)
            store.put(
                identifier,
                category,
                {
                    "id": identifier,
                    "status": "complete",
                    "progress": 1,
                    "result": result,
                },
            )
        except Exception:
            import logging

            logging.exception("RoadPatch job failed")
            store.put(
                identifier,
                category,
                {
                    "id": identifier,
                    "status": "failed",
                    "error": "Calculation failed. Review service logs.",
                },
            )

    pool.submit(run)
    return {"id": identifier, "status": "queued", "progress": 0}


@app.post("/api/optimisations", status_code=202)
def optimisation(payload: Optimise, request: Request):
    enforce_rate_limit(request, "optimisation")
    road = get_road(payload.scenario.road_id)
    plan = plan_data(payload, road)

    def evaluate(progress):
        result = optimise(
            road,
            payload.scenario.model_dump(),
            payload.budget,
            payload.maintenance,
            None if payload.use_library_defaults else plan,
            payload.robustness,
            progress,
        )
        return {
            **result,
            "road_id": road["id"],
            "budget": payload.budget,
            "maintenance_cap": payload.maintenance,
        }

    return enqueue("optimisation", evaluate)


@app.post("/api/district/optimise", status_code=202)
def district_optimisation(payload: DistrictOptimise, request: Request):
    enforce_rate_limit(request, "district_optimise")
    available = {r["id"]: r for r in all_roads()}
    selected_roads = (
        [get_road(rid) for rid in payload.road_ids]
        if payload.road_ids
        else list(available.values())
    )
    constraints = {k: v.model_dump() for k, v in payload.road_constraints.items()}

    def work(progress):
        return optimise_district(
            selected_roads,
            payload.scenario.model_dump(),
            payload.budget,
            payload.maintenance,
            constraints,
            payload.preferred_categories,
            payload.min_corridors_covered,
            payload.robustness,
            progress,
        )

    return enqueue("district_optimisation", work)


@app.post("/api/experiments", status_code=202)
def start_experiment(payload: Experiment, request: Request):
    enforce_rate_limit(request, "experiment")
    if store.SERVERLESS and payload.runs > 100:
        raise HTTPException(
            422, "The hosted lab supports up to 100 paired seeds per run."
        )
    road = get_road(payload.scenario.road_id)
    plan = plan_data(payload, road)
    return enqueue(
        "experiment",
        lambda progress: experiment(
            road,
            payload.scenario.model_dump(),
            plan,
            payload.runs,
            list(dict.fromkeys(payload.weather_modes)),
            progress,
        ),
    )


@app.post("/api/benchmarks", status_code=202)
def start_benchmark(payload: BenchmarkRequest, request: Request):
    enforce_rate_limit(request, "benchmark")
    if store.SERVERLESS and payload.runs > 25:
        raise HTTPException(422, "Hosted multi-corridor benchmarks support up to 25 runs per corridor.")
    roads = list(demo_roads().values())
    plan = [item.model_dump(exclude_none=True) for item in payload.plan] or [
        {"id": "markings"},
        {"id": "visibility"},
    ]
    return enqueue(
        "benchmark",
        lambda _: benchmark_corridors(
            roads,
            payload.scenario.model_dump(),
            plan,
            payload.runs,
            tuple(dict.fromkeys(payload.weather_modes)),
        ),
    )


def job(identifier, category):
    result = store.get(identifier, category)
    if result is None:
        raise HTTPException(404, "Run not found.")
    return result


@app.get("/api/optimisations/{identifier}")
def optimisation_status(identifier: str):
    return job(identifier, "optimisation")


@app.get("/api/district/optimisations/{identifier}")
def district_optimisation_status(identifier: str):
    return job(identifier, "district_optimisation")


@app.get("/api/experiments/{identifier}")
def experiment_status(identifier: str):
    return job(identifier, "experiment")


@app.get("/api/benchmarks/{identifier}")
def benchmark_status(identifier: str):
    return job(identifier, "benchmark")


@app.get("/api/experiments/{identifier}/csv", response_class=PlainTextResponse)
def experiment_csv(identifier: str):
    result = job(identifier, "experiment").get("result")
    if not result:
        raise HTTPException(409, "Experiment has not finished.")
    return PlainTextResponse(
        to_csv(result),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="roadpatch-{identifier}.csv"'
        },
    )


@app.post("/api/validation/compare")
def validation_compare(payload: ValidationPayload):
    road = get_road(payload.road_id)
    return compare_observations(road, payload.model_dump(), payload.weather)


@app.post("/api/copilot/ask")
def copilot_ask(payload: CopilotQuery):
    road = get_road(payload.scenario.road_id)
    sc = payload.scenario.model_dump()
    road_analysis = analyze(road, payload.scenario.weather, payload.scenario.speed)
    sim = cached_simulate(road, sc, [], trace=False)
    opt_res = (
        store.get(payload.optimisation_id, "optimisation").get("result")
        if payload.optimisation_id and store.get(payload.optimisation_id, "optimisation")
        else payload.optimisation_summary
    )
    exp_res = (
        store.get(payload.experiment_id, "experiment").get("result")
        if payload.experiment_id and store.get(payload.experiment_id, "experiment")
        else payload.experiment_summary
    )
    dist = district_network(all_roads(), payload.scenario.weather)
    return answer_question(
        payload.question,
        road,
        road_analysis,
        simulation=sim,
        optimisation=opt_res,
        experiment=exp_res,
        district=dist,
        validation=payload.validation_summary,
    )


@app.post("/api/reports", response_class=PlainTextResponse)
def create_report(
    scenario: Scenario,
    optimisation_id: str | None = None,
    experiment_id: str | None = None,
):
    road = get_road(scenario.road_id)
    optimisation_result = (
        job(optimisation_id, "optimisation").get("result") if optimisation_id else None
    )
    experiment_result = (
        job(experiment_id, "experiment").get("result") if experiment_id else None
    )
    if optimisation_result and optimisation_result["road_id"] != road["id"]:
        raise HTTPException(422, "The optimisation belongs to another road.")
    if experiment_result and experiment_result["road_id"] != road["id"]:
        raise HTTPException(422, "The experiment belongs to another road.")
    return report(
        road,
        analyze(road, scenario.weather, scenario.speed),
        scenario.model_dump(),
        optimisation_result,
        experiment_result,
    )


@app.post("/api/reports/session", response_class=PlainTextResponse)
def create_session_report(payload: SessionReport):
    scenario = payload.scenario
    road = get_road(scenario.road_id)
    plan = placements(road, plan_data(payload, road))
    result = {"plan": plan, **(payload.loss.model_dump() if payload.loss else {})}
    evaluation = None
    if payload.evaluation:
        evaluation = {
            "runs": payload.evaluation.runs,
            "summary": {
                "RoadPatch plan": {
                    "collisions": payload.evaluation.model_dump(exclude={"runs"})
                }
            },
        }
    return (
        report(
            road,
            analyze(road, scenario.weather, scenario.speed),
            scenario.model_dump(),
            result,
            evaluation,
        )
        + "\n_This report includes results supplied by the current browser session._\n"
    )


@app.post("/api/reports/pdf")
def create_pdf_report(
    scenario: Scenario,
    optimisation_id: str | None = None,
    experiment_id: str | None = None,
):
    road = get_road(scenario.road_id)
    optimisation_result = (
        job(optimisation_id, "optimisation").get("result") if optimisation_id else None
    )
    experiment_result = (
        job(experiment_id, "experiment").get("result") if experiment_id else None
    )
    if optimisation_result and optimisation_result["road_id"] != road["id"]:
        raise HTTPException(422, "The optimisation belongs to another road.")
    if experiment_result and experiment_result["road_id"] != road["id"]:
        raise HTTPException(422, "The experiment belongs to another road.")
    pdf_bytes = generate_pdf(
        road,
        analyze(road, scenario.weather, scenario.speed),
        scenario.model_dump(),
        optimisation_result,
        experiment_result,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="roadpatch-{road["id"]}-report.pdf"'
        },
    )


@app.post("/api/reports/session/pdf")
def create_session_pdf_report(payload: SessionReport):
    scenario = payload.scenario
    road = get_road(scenario.road_id)
    plan = placements(road, plan_data(payload, road))
    result = {"plan": plan, **(payload.loss.model_dump() if payload.loss else {})}
    evaluation = None
    if payload.evaluation:
        evaluation = {
            "runs": payload.evaluation.runs,
            "summary": {
                "RoadPatch plan": {
                    "collisions": payload.evaluation.model_dump(exclude={"runs"})
                }
            },
        }
    pdf_bytes = generate_pdf(
        road,
        analyze(road, scenario.weather, scenario.speed),
        scenario.model_dump(),
        result,
        evaluation,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="roadpatch-{road["id"]}-report.pdf"'
        },
    )


@app.get("/api/judge-bundle")
def judge_bundle():
    """Return precomputed engine-verified Judge Mode results (computing cleanly if absent)."""
    bundle_path = Path(__file__).resolve().parents[1] / "scenarios" / "judge_bundle.json"
    if bundle_path.is_file():
        return json.loads(bundle_path.read_text())
    road = demo_roads()["valparai"]
    sc = Scenario(road_id="valparai", seed=17, weather="day").model_dump()
    baseline = cached_simulate(road, sc, [], trace=True)
    treated = cached_simulate(road, sc, ["markings", "markers"], trace=True)
    road_analysis = analyze(road, "day")
    dist = district_network(list(demo_roads().values()), "day")
    summary_path = Path(__file__).resolve().parents[1] / "experiments" / "valparai-summary.json"
    summary_data = json.loads(summary_path.read_text()) if summary_path.is_file() else {}
    return {
        "generated_by": "RoadPatch deterministic engine",
        "road_id": "valparai",
        "seed": 17,
        "analysis": road_analysis,
        "baseline": baseline,
        "counterfactual": treated,
        "optimisation": summary_data.get("optimisation"),
        "evaluation": summary_data.get("evaluation"),
        "district": dist,
    }


dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if (
    not store.SERVERLESS
    and (dist / "index.html").is_file()
    and (dist / "assets").is_dir()
):
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="frontend-assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "API route not found.")
        return FileResponse(dist / "index.html")
