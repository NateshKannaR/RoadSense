import time

from fastapi.testclient import TestClient

from backend.app import app

client = TestClient(app)


def test_roads_validation_and_openapi():
    assert client.get("/api/health").json() == {"status": "ok"}
    assert len(client.get("/api/roads").json()) >= 4
    assert client.get("/api/roads/nonexistent").status_code == 404
    assert (
        client.get("/api/roads/valparai/analysis?weather=invented").status_code == 422
    )
    assert client.get("/api/roads/valparai/analysis?speed=NaN").status_code == 422
    assert "/api/simulations" in client.get("/openapi.json").json()["paths"]


def test_import_manual_osm_and_scenario_storage():
    body = {
        "format": "osm",
        "name": "Example way",
        "content": '{"elements":[{"type":"way","tags":{"maxspeed":"30 mph"},"geometry":[{"lon":77,"lat":11},{"lon":77.001,"lat":11}]}]}',
    }
    response = client.post("/api/roads/import", json=body)
    assert response.status_code == 201
    imported = response.json()
    assert imported["speed_limit"] == 48 and imported["width"] is None
    assert client.get("/api/roads/" + imported["id"]).json()["source"].endswith("OSM")
    assert (
        client.post(
            "/api/roads/import", json={**body, "content": "malformed"}
        ).status_code
        == 422
    )
    manual = client.post(
        "/api/roads/manual",
        json={"name": "Test curve", "points": [[0, 0, 0], [40, 0, -4], [60, 25, -5]]},
    )
    assert manual.status_code == 201
    stored = client.post(
        "/api/scenarios", json={"road_id": manual.json()["id"], "seed": 6}
    ).json()
    assert client.get("/api/scenarios/" + stored["id"]).json()["seed"] == 6


def test_simulation_websocket_and_invalid_plan():
    assert (
        client.post("/api/simulations", json={"plan": [{"id": "invalid"}]}).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulations", json={"plan": [{"id": "dynamic", "at": 10000}]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulations", json={"plan": [{"id": "dynamic"}, {"id": "dynamic"}]}
        ).status_code
        == 422
    )
    response = client.post("/api/simulations", json={"scenario": {"seed": 17}})
    assert response.status_code == 200
    item = response.json()
    assert item["metrics"]["collisions"] == 1
    assert client.get("/api/simulations/" + item["id"]).json()["seed"] == 17
    with client.websocket_connect(
        "/api/simulations/" + item["id"] + "/stream"
    ) as stream:
        assert stream.receive_json()["type"] == "metadata"
        for expected in item["frames"]:
            received = stream.receive_json()
            assert received["t"] == expected["t"] and received["type"] == "frame"
        assert stream.receive_json()["type"] == "complete"


def test_experiment_job_csv_and_report():
    submitted = client.post(
        "/api/experiments",
        json={"runs": 10, "scenario": {"seed": 2027}, "plan": [{"id": "markings"}]},
    )
    assert submitted.status_code == 202
    run_id = submitted.json()["id"]
    for _ in range(100):
        status = client.get("/api/experiments/" + run_id).json()
        if status["status"] == "complete":
            break
        time.sleep(0.05)
    assert status["status"] == "complete"
    csv = client.get("/api/experiments/" + run_id + "/csv")
    assert csv.status_code == 200 and len(csv.text.splitlines()) == 51
    report = client.post("/api/reports?experiment_id=" + run_id, json={})
    assert report.status_code == 200
    assert "10 paired seeds" in report.text
    assert "Synthetic demonstration geometry" in report.text
