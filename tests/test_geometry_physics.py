import math
from types import SimpleNamespace

import pytest

from simulation.diagnostics import analyze
from simulation.geometry import compile_road, demo_roads, parse_road, project
from simulation.physics import (
    GRAVITY,
    blocked,
    braking_acceleration,
    curve_speed,
    pair_clearance,
    stopping_distance,
)


def test_metric_projection_and_distance():
    points = project([[77, 11, 480], [77.001, 11, 490], [77, 11.001, 480]])
    assert points[0] == pytest.approx([0, 0, 480])
    assert points[1][0] == pytest.approx(109.3, abs=1)
    assert points[2][1] == pytest.approx(-110.6, abs=1)


def test_circular_arc_radius_and_elevation():
    points = [
        [42 * math.cos(i / 20), 42 * math.sin(i / 20), 50 + i * 0.1] for i in range(34)
    ]
    road = compile_road({"id": "arc", "points": points})
    mid = road["segments"][len(road["segments"]) // 2]
    assert mid["radius"] == pytest.approx(42, rel=0.05)
    assert road["elevation_origin"] == 50
    assert mid["grade"] > 0


def test_missing_measurement_remains_missing():
    spec = parse_road(
        "lon,lat,elevation\n77,11,50\n77.0008,11,\n77.001,11.001,58",
        "csv",
        "Import",
        None,
    )
    road = compile_road({"id": "missing", **spec})
    assert road["width"] is None and road["elevation_origin"] is None
    assert all(p["grade"] is None for p in road["segments"])
    assert set(road["quality"]["missing"]) == {"width", "elevation", "speed limit"}


def test_invalid_geometry_and_disconnected_geojson():
    with pytest.raises(ValueError, match="distinct"):
        compile_road({"points": [[0, 0], [0, 0]]})
    with pytest.raises(ValueError, match="endpoints"):
        parse_road(
            '{"type":"MultiLineString","coordinates":[[[77,11],[77.001,11]],[[78,11],[78.001,11]]]}',
            "geojson",
            "Multi",
            None,
        )


def test_stopping_equation_and_downhill_adjustment():
    expected = 15 * 1.4 + 15**2 / (2 * GRAVITY * 0.7)
    assert stopping_distance(15, 1.4, 0.7) == pytest.approx(expected)
    assert stopping_distance(15, 1.4, 0.4, -0.09, 0.65) > stopping_distance(
        15, 1.4, 0.4, 0.09, 0.65
    )
    assert braking_acceleration(0.1, -0.35) > 0
    assert curve_speed(0.025) == pytest.approx(math.sqrt(2.45 / 0.025))


def test_occlusion_and_pair_distance():
    assert blocked((0, 0), (20, 0), [(9, 1, 3)])
    assert not blocked((0, 0), (20, 0), [(24, 0, 3)])
    a = SimpleNamespace(s=0, lane=0, length=4, width=2)
    b = SimpleNamespace(s=5, lane=3, length=4, width=2)
    assert pair_clearance(a, b) == pytest.approx(math.sqrt(2))
    b.s, b.lane = 2, 1
    assert pair_clearance(a, b) == 0


def test_diagnostics_distinguish_missing_from_absent():
    result = analyze(demo_roads()["valparai"])
    codes = {item["code"]: item for item in result["diagnostics"]}
    assert codes["R010"]["measurements"]["speed_limit_kmh"] is None
    assert "survey" in codes["R010"]["limitations"]
    assert len({item["id"] for item in result["diagnostics"]}) == len(codes)
    assert "R009" in {
        item["code"] for item in analyze(demo_roads()["village"])["diagnostics"]
    }


def test_gpx_and_openstreetmap_xml_imports():
    gpx = '<gpx><trk><trkseg><trkpt lat="11" lon="77"><ele>20</ele></trkpt><trkpt lat="11" lon="77.001"><ele>18</ele></trkpt></trkseg></trk></gpx>'
    imported = compile_road({"id": "gpx", **parse_road(gpx, "gpx", "GPX", None)})
    assert imported["elevation_origin"] == 20
    assert imported["segments"][-1]["y"] == pytest.approx(-2)
    osm = '<osm><node id="a" lat="11" lon="77"/><node id="b" lat="11" lon="77.001"/><way id="c"><nd ref="a"/><nd ref="b"/><tag k="maxspeed" v="40"/><tag k="width" v="5.5 m"/></way></osm>'
    geometry = parse_road(osm, "osm", "OSM", None)
    assert geometry["speed_limit"] == 40
    assert geometry["width"] == 5.5
