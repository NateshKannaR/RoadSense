from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4
from xml.etree.ElementTree import ParseError

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from backend import store
from backend.models import (
    Experiment,
    ImportRoad,
    ManualRoad,
    Optimise,
    Plan,
    Scenario,
    SessionReport,
    Weather,
)
from backend.report import report
from experiments.evaluation import experiment, to_csv
from optimisation.solver import optimise
from simulation.diagnostics import analyze
from simulation.engine import simulate
from simulation.geometry import compile_road, demo_roads, parse_road
from simulation.interventions import LIBRARY, placements

app = FastAPI(
    title="BenX RoadPatch",
    version="0.1.0",
    description="Research prototype for simulated road safety interventions.",
)
pool = ThreadPoolExecutor(max_workers=2)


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
    entries = [*demo_roads().values(), *store.all_in("road")]
    return [
        {
            key: road[key]
            for key in ("id", "name", "region", "description", "source", "length")
        }
        for road in entries
    ]


@app.get("/api/roads/{road_id}")
def road_detail(road_id: str):
    return get_road(road_id)


@app.get("/api/roads/{road_id}/analysis")
def analysis(road_id: str, weather: Weather = "day", speed: float | None = None):
    if speed is not None and not 5 <= speed <= 140:
        raise HTTPException(422, "Speed must be within 5–140 km/h.")
    return analyze(get_road(road_id), weather, speed)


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
    result = simulate(
        road, payload.scenario.model_dump(), plan_data(payload, road), trace=True
    )
    identifier = uuid4().hex
    result["id"] = identifier
    store.put(identifier, "simulation", result)
    return result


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
def optimisation(payload: Optimise):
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


@app.post("/api/experiments", status_code=202)
def start_experiment(payload: Experiment):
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


def job(identifier, category):
    result = store.get(identifier, category)
    if result is None:
        raise HTTPException(404, "Run not found.")
    return result


@app.get("/api/optimisations/{identifier}")
def optimisation_status(identifier: str):
    return job(identifier, "optimisation")


@app.get("/api/experiments/{identifier}")
def experiment_status(identifier: str):
    return job(identifier, "experiment")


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
