import time

from fastapi.testclient import TestClient

from backend.app import app

client = TestClient(app)


def test_road_dna_and_district_network():
    analysis = client.get("/api/roads/valparai/analysis?weather=rain").json()
    dna = analysis["road_dna"]
    assert 0 <= dna["overall_risk_index"] <= 100
    assert len(dna["axes"]) == 10
    assert len(dna["segment_profile"]) >= 20
    assert dna["provenance_type"] == "synthetic"

    district = client.get("/api/district/network?weather=day").json()
    assert district["corridor_count"] >= 4
    assert district["synthetic_count"] >= 4
    assert district["corridors"][0]["priority_rank"] == 1
    assert "not real-world crash hotspots" in district["disclaimer"].lower()


def test_batch_geojson_import_and_counterfactual():
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"name": "District Link A", "maxspeed": "45"},
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[77.0, 11.0, 300], [77.001, 11.0005, 295], [77.002, 11.0, 290]],
                },
            },
            {
                "type": "Feature",
                "properties": {"name": "District Link B"},
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[77.01, 11.01], [77.011, 11.012], [77.012, 11.011]],
                },
            },
        ],
    }
    import json

    resp = client.post(
        "/api/roads/import-batch",
        json={"format": "geojson", "name": "Batch", "content": json.dumps(fc)},
    )
    assert resp.status_code == 201
    imported = resp.json()
    assert len(imported) == 2
    assert imported[0]["name"] == "District Link A"

    cf = client.post(
        "/api/counterfactual",
        json={"scenario": {"road_id": "valparai", "seed": 17}, "plan": [{"id": "markings"}, {"id": "markers"}]},
    )
    assert cf.status_code == 200
    body = cf.json()
    assert body["baseline"]["metrics"]["collisions"] == 1
    assert body["treatment"]["metrics"]["collisions"] == 0
    assert len(body["timeline"]) == len(body["baseline"]["frames"])
    assert any(p["baseline_outcome"] == "contact" for p in body["pair_changes"])


def test_ghostroad_telemetry_in_trace():
    sim = client.post(
        "/api/simulations",
        json={"scenario": {"road_id": "valparai", "seed": 17}, "plan": [{"id": "ghost"}]},
    ).json()
    assert "ghost_telemetry" in sim
    assert sim["ghost_telemetry"]["stats"]["generated"] > 0
    assert len(sim["ghost_telemetry"]["packets"]) > 0
    assert any("prediction" in frame for frame in sim["frames"])


def test_district_optimiser_and_copilot_and_validation_and_pdf():
    submitted = client.post(
        "/api/district/optimise",
        json={
            "road_ids": ["valparai", "rural"],
            "budget": 240000,
            "maintenance": 40000,
            "min_corridors_covered": 2,
        },
    )
    assert submitted.status_code == 202
    job_id = submitted.json()["id"]
    for _ in range(120):
        status = client.get(f"/api/district/optimisations/{job_id}").json()
        if status["status"] == "complete":
            break
        time.sleep(0.05)
    assert status["status"] == "complete"
    res = status["result"]
    assert res["cost"] <= 240000
    assert res["maintenance"] <= 40000
    assert res["corridors_covered"] == 2
    assert len(res["frontier"]) >= 1
    assert len(res["rejected"]) >= 1

    # Copilot grounded answers
    q1 = client.post(
        "/api/copilot/ask",
        json={"question": "Why did serious conflicts increase?", "scenario": {"road_id": "valparai"}},
    )
    assert q1.status_code == 200
    assert "serious" in q1.json()["answer"].lower()
    assert q1.json()["mode"] == "deterministic_offline"

    q2 = client.post(
        "/api/copilot/ask",
        json={"question": "What can be improved within 2 lakh?", "scenario": {"road_id": "valparai"}},
    )
    assert q2.status_code == 200
    assert "₹" in q2.json()["answer"]

    # Validation workbench
    val = client.post(
        "/api/validation/compare",
        json={
            "road_id": "valparai",
            "observed_speeds_kmh": [42, 46, 51, 48, 39],
            "measured_sight_m": 24.5,
            "surveyed_width_m": 5.6,
            "source_name": "Test survey",
        },
    )
    assert val.status_code == 200
    v_body = val.json()
    assert v_body["speed_comparison"]["sample_count"] == 5
    assert v_body["sight_comparison"]["measured_sight_m"] == 24.5

    # PDF generation
    pdf = client.post("/api/reports/pdf", json={"road_id": "valparai", "seed": 17})
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-1.4")
    assert b"%%EOF" in pdf.content[-20:]

    # Judge bundle endpoint
    jb = client.get("/api/judge-bundle")
    assert jb.status_code == 200
    assert jb.json()["baseline"]["metrics"]["collisions"] == 1
    assert jb.json()["counterfactual"]["metrics"]["collisions"] == 0


def test_database_migrations_and_rate_limiting(monkeypatch):
    from sqlalchemy import inspect, text
    from backend import app as app_mod
    from backend import store

    if store.PERSISTENT:
        with store.engine.connect() as conn:
            assert "schema_migrations" in inspect(conn).get_table_names()
            row = conn.execute(
                text("SELECT version FROM schema_migrations WHERE version = '0001_entries_updated_at'")
            ).first()
            assert row is not None

    monkeypatch.setattr(app_mod, "_RATE_LIMIT_PER_MIN", 2)
    app_mod._RATE_BUCKETS.clear()
    assert client.post("/api/optimisations", json={"budget": 0, "maintenance": 0}).status_code == 202
    assert client.post("/api/optimisations", json={"budget": 0, "maintenance": 0}).status_code == 202
    assert client.post("/api/optimisations", json={"budget": 0, "maintenance": 0}).status_code == 429
    app_mod._RATE_BUCKETS.clear()


def test_real_osm_dem_corridors_loaded_with_provenance():
    net = client.get("/api/district/network?weather=day").json()
    by_id = {c["id"]: c for c in net["corridors"]}
    for real_id in (
        "valparai-sh78-real",
        "kolli-hills-real",
        "ooty-kalhatti-real",
        "thoppur-nh44-real",
    ):
        assert real_id in by_id
        assert by_id[real_id]["provenance_type"] == "public_map_or_user_import"
        assert by_id[real_id]["has_elevation"] is True
        detail = client.get(f"/api/roads/{real_id}").json()
        assert detail["geographic"] and len(detail["geographic"]) > 50
