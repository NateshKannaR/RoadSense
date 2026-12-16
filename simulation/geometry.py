"""Metric centreline preparation and supported import formats."""

import csv
import io
import json
import math
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path

import numpy as np
from pyproj import CRS, Transformer
from scipy.interpolate import CubicSpline
from shapely import LineString

ROOT = Path(__file__).resolve().parents[1]


def project(points):
    longitude, latitude = points[0][:2]
    if any(not -180 <= p[0] <= 180 or not -90 <= p[1] <= 90 for p in points):
        raise ValueError("Invalid longitude or latitude.")
    local = CRS.from_proj4(
        f"+proj=aeqd +lat_0={latitude} +lon_0={longitude} +datum=WGS84 +units=m"
    )
    transformer = Transformer.from_crs("EPSG:4326", local, always_xy=True)
    return [
        [x, -y, *point[2:]]
        for point in points
        for x, y in [transformer.transform(*point[:2])]
    ]


def compile_road(spec):
    raw = np.asarray(spec["points"], dtype=float)
    if raw.ndim != 2 or raw.shape[1] not in (2, 3) or not np.all(np.isfinite(raw)):
        raise ValueError("Supply finite XY points and optionally elevation.")
    keep = np.r_[True, np.linalg.norm(np.diff(raw[:, :2], axis=0), axis=1) > 0.01]
    raw = raw[keep]
    if len(raw) < 2:
        raise ValueError("A road needs at least two distinct points.")
    has_elevation = raw.shape[1] == 3
    elevation_origin = float(raw[0, 2]) if has_elevation else None
    horizontal = raw[:, :2] - (raw[:, :2].min(axis=0) + raw[:, :2].max(axis=0)) / 2
    xyz = np.column_stack(
        (
            horizontal,
            raw[:, 2] - elevation_origin if has_elevation else np.zeros(len(raw)),
        )
    )
    shifts = (raw[:, :2].min(axis=0) + raw[:, :2].max(axis=0)) / 2
    chainage = np.r_[
        0.0, np.cumsum(np.linalg.norm(np.diff(xyz[:, :2], axis=0), axis=1))
    ]
    if not 10 <= chainage[-1] <= 25_000:
        raise ValueError("Supported road lengths are 10 m to 25 km.")
    spline = CubicSpline(chainage, xyz, bc_type="natural")
    probe = spline(np.linspace(0, chainage[-1], max(30, math.ceil(chainage[-1] / 1.2))))
    arc = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(probe[:, :2], axis=0), axis=1))]
    distance = np.linspace(0, arc[-1], min(2501, max(6, math.ceil(arc[-1] / 4) + 1)))
    positions = np.column_stack(
        [np.interp(distance, arc, probe[:, i]) for i in range(3)]
    )
    derivatives = np.gradient(positions, distance, axis=0)
    accelerations = np.gradient(derivatives, distance, axis=0)
    curvature = (
        derivatives[:, 0] * accelerations[:, 1]
        - derivatives[:, 1] * accelerations[:, 0]
    ) / np.maximum(np.linalg.norm(derivatives[:, :2], axis=1) ** 3, 0.001)
    occluders = [
        [x - shifts[0], z - shifts[1], radius]
        for x, z, radius in spec.get("occluders", [])
    ]
    if spec.get("width") is not None and not 2 <= spec["width"] <= 30:
        raise ValueError("Width must be within 2–30 m.")
    if spec.get("speed_limit") is not None and not 5 <= spec["speed_limit"] <= 160:
        raise ValueError("Speed limit must be within 5–160 km/h.")
    segments = []
    for i, (s, (x, z, y), k) in enumerate(zip(distance, positions, curvature)):
        slope = derivatives[i, 2] if has_elevation else None
        radius = 1 / abs(k) if abs(k) > 0.0005 else None
        segment_type = (
            "hairpin"
            if radius and radius < 34
            else "curve"
            if radius and radius < 125
            else "straight"
        )
        segments.append(
            {
                "s": float(s),
                "x": float(x),
                "y": float(y),
                "z": float(z),
                "curvature": float(k),
                "radius": radius,
                "grade": float(slope) if has_elevation else None,
                "kind": segment_type,
            }
        )
    peak = max(segments, key=lambda p: abs(p["curvature"]))["s"]
    focus = (
        float(arc[-1] * 0.52)
        if spec.get("crossing") or abs(max(curvature, key=abs)) < 0.005
        else peak
    )
    missing = [
        name
        for name, present in [
            ("elevation", has_elevation),
            ("width", spec.get("width") is not None),
            ("speed limit", spec.get("speed_limit") is not None),
        ]
        if not present
    ]
    return {
        **{k: v for k, v in spec.items() if k != "points"},
        "segments": segments,
        "length": float(arc[-1]),
        "focus": focus,
        "occluders": occluders,
        "elevation_origin": elevation_origin,
        "quality": {
            "missing": missing,
            "completeness": 1 - len(missing) / 3,
            "surveyed": False,
            "simple_alignment": bool(LineString(horizontal).is_simple),
        },
    }


@lru_cache
def demo_roads():
    roads = {}
    real_path = ROOT / "scenarios" / "real_corridors.json"
    if real_path.is_file():
        for item in json.loads(real_path.read_text()):
            coords = item["geographic_coords"]
            roads[item["id"]] = compile_road(
                {
                    **{k: v for k, v in item.items() if k != "geographic_coords"},
                    "points": project(coords),
                    "geographic": [[c[0], c[1]] for c in coords],
                }
            )
    data = json.loads((ROOT / "scenarios" / "roads.json").read_text())
    for item in data:
        roads[item["id"]] = compile_road(
            {**item, "source": "Synthetic demonstration geometry"}
        )
    return roads


def speed_limit(properties):
    value = properties.get("maxspeed", properties.get("speed_limit"))
    if value is None:
        return None
    try:
        number = float(
            str(value).lower().replace("km/h", "").replace("mph", "").strip()
        )
        return round(number * 1.609344) if "mph" in str(value).lower() else number
    except ValueError:
        return None


def parse_road(content, file_format, name, width):
    properties = {}
    geographic = True
    if file_format == "osm" and content.lstrip().startswith("<"):
        if "<!DOCTYPE" in content.upper():
            raise ValueError("OSM document types are unsupported.")
        root = ET.fromstring(content)
        nodes = {
            item.attrib["id"]: [item.attrib["lon"], item.attrib["lat"]]
            for item in root.findall("node")
        }
        ways = root.findall("way")
        if len(ways) != 1:
            raise ValueError("Supply exactly one OSM way with its nodes.")
        way = ways[0]
        points = [nodes[item.attrib["ref"]] for item in way.findall("nd")]
        properties = {item.attrib["k"]: item.attrib["v"] for item in way.findall("tag")}
    elif file_format in {"geojson", "osm"}:
        data = json.loads(content)
        if file_format == "osm":
            elements = data.get("elements", [])
            nodes = {
                item["id"]: (item["lon"], item["lat"])
                for item in elements
                if item["type"] == "node"
            }
            ways = [
                item
                for item in elements
                if item["type"] == "way"
                and len(item.get("nodes", item.get("geometry", []))) > 1
            ]
            if len(ways) != 1:
                raise ValueError("The Overpass JSON must contain exactly one OSM way.")
            way = ways[0]
            points = (
                [[p["lon"], p["lat"]] for p in way["geometry"]]
                if "geometry" in way
                else [list(nodes[i]) for i in way["nodes"]]
            )
            properties = way.get("tags", {})
        else:
            if data.get("type") == "FeatureCollection":
                lines = [
                    feature
                    for feature in data.get("features", [])
                    if (feature.get("geometry") or {}).get("type")
                    in {"LineString", "MultiLineString"}
                ]
                if len(lines) != 1:
                    raise ValueError("Select one continuous road feature per import.")
                data = lines[0]
            properties = data.get("properties") or {}
            geo = data["geometry"] if data.get("type") == "Feature" else data
            if geo["type"] not in {"LineString", "MultiLineString"}:
                raise ValueError("A GeoJSON line is required.")
            points = geo["coordinates"]
            if geo["type"] == "MultiLineString":
                if not points:
                    raise ValueError("A GeoJSON line is required.")
                merged = list(points[0])
                for line in points[1:]:
                    if merged[-1][:2] != line[0][:2]:
                        raise ValueError(
                            "MultiLineString components must share ordered endpoints."
                        )
                    merged.extend(line[1:])
                points = merged
    elif file_format == "gpx":
        if "<!DOCTYPE" in content.upper():
            raise ValueError("GPX document types are unsupported.")
        root = ET.fromstring(content)
        tracks = root.findall(".//{*}trkseg")
        if len(tracks) > 1:
            raise ValueError("Supply one GPX track segment per import.")
        items = tracks[0].findall("{*}trkpt") if tracks else root.findall(".//{*}rtept")
        points = [
            [p.attrib["lon"], p.attrib["lat"], p.findtext("{*}ele")] for p in items
        ]
    elif file_format == "csv":
        reader = csv.DictReader(io.StringIO(content))
        headings = set(reader.fieldnames or ())
        geographic = {"lon", "lat"} <= headings
        if not geographic and not {"x", "z"} <= headings:
            raise ValueError(
                "CSV needs lon,lat or x,z columns and optionally elevation."
            )
        points = [
            [
                row["lon" if geographic else "x"],
                row["lat" if geographic else "z"],
                row.get("elevation"),
            ]
            for row in reader
        ]
    else:
        raise ValueError("Unsupported road format.")
    if (
        not isinstance(points, list)
        or not 2 <= len(points) <= 8000
        or any(not isinstance(point, list) or len(point) < 2 for point in points)
    ):
        raise ValueError("Supply 2–8,000 valid points.")
    with_elevation = all(len(p) > 2 and p[2] is not None and p[2] != "" for p in points)
    numeric = [[float(v) for v in p[: 3 if with_elevation else 2]] for p in points]
    if not np.isfinite(numeric).all():
        raise ValueError("All coordinates must be finite.")
    tagged_width = properties.get("width")
    try:
        parsed_width = (
            float(str(tagged_width).replace("m", "").strip()) if tagged_width else None
        )
    except ValueError:
        parsed_width = None
    return {
        "name": name,
        "region": "Imported corridor",
        "description": "User-supplied road centreline.",
        "source": f"User-supplied {file_format.upper()}",
        "points": project(numeric) if geographic else numeric,
        "geographic": [p[:2] for p in numeric] if geographic else None,
        "width": width if width is not None else parsed_width,
        "speed_limit": speed_limit(properties),
        "default_speed": 50,
        "crossing": False,
    }


def point_at(road, s):
    s = min(max(s, 0), road["length"])
    segments = road["segments"]
    index = min(int(s / road["length"] * (len(segments) - 1)), len(segments) - 2)
    a, b = segments[index : index + 2]
    t = (s - a["s"]) / (b["s"] - a["s"])
    return (a["x"] + (b["x"] - a["x"]) * t, a["z"] + (b["z"] - a["z"]) * t)
