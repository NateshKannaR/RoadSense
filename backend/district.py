"""District-scale multi-corridor screening, batch import, and comparative intelligence."""

import json

from simulation.diagnostics import analyze
from simulation.geometry import parse_road


def parse_batch_roads(content, file_format, base_name, width=None):
    """Parse one or multiple road corridors from GeoJSON FeatureCollection or single-corridor formats."""
    if file_format == "geojson":
        data = json.loads(content)
        if data.get("type") == "FeatureCollection":
            lines = [
                f
                for f in data.get("features", [])
                if (f.get("geometry") or {}).get("type") in {"LineString", "MultiLineString"}
            ]
            if not lines:
                raise ValueError("GeoJSON FeatureCollection contains no LineString or MultiLineString features.")
            specs = []
            for idx, feature in enumerate(lines[:20]):
                props = feature.get("properties") or {}
                feature_name = (
                    props.get("name")
                    or props.get("road_name")
                    or (f"{base_name} · Corridor {idx + 1}" if len(lines) > 1 else base_name)
                )
                single_fc = json.dumps({"type": "FeatureCollection", "features": [feature]})
                specs.append(parse_road(single_fc, "geojson", str(feature_name)[:100], width))
            return specs
    return [parse_road(content, file_format, base_name, width)]


def district_network(roads, weather="day"):
    """Compile district-wide corridor comparison, priority ranking, and provenance metadata."""
    corridors = []
    for road in roads:
        analysis = analyze(road, weather)
        dna = analysis["road_dna"]
        segments = road["segments"]
        min_radius = min(
            (seg["radius"] for seg in segments if seg["radius"] is not None),
            default=None,
        )
        max_grade_pct = max(
            (abs(seg["grade"]) * 100 for seg in segments if seg["grade"] is not None),
            default=None,
        )
        critical_count = sum(
            1 for d in analysis["diagnostics"] if d["severity"] == "critical"
        )
        high_count = sum(
            1 for d in analysis["diagnostics"] if d["severity"] == "high"
        )
        stopping_margin = round(analysis["sight_m"] - analysis["stopping_m"], 1)
        priority_score = round(
            min(
                100.0,
                dna["overall_risk_index"] * 0.65
                + critical_count * 12.0
                + high_count * 5.0
                + max(0.0, -stopping_margin) * 0.25,
            ),
            1,
        )
        # Compact preview polyline in local metres for fast regional overview rendering
        stride = max(1, len(segments) // 24)
        preview = [
            [round(seg["x"], 1), round(seg["z"], 1)]
            for idx, seg in enumerate(segments)
            if idx % stride == 0 or idx == len(segments) - 1
        ]
        recommended_ids = []
        for diag in analysis["diagnostics"]:
            for tid in diag["interventions"]:
                if tid not in recommended_ids:
                    recommended_ids.append(tid)
        corridors.append(
            {
                "id": road["id"],
                "name": road["name"],
                "region": road["region"],
                "description": road["description"],
                "source": road["source"],
                "provenance_type": dna["provenance_type"],
                "surveyed": dna["surveyed"],
                "length_m": round(road["length"], 1),
                "width_m": road["width"],
                "speed_limit_kmh": road["speed_limit"],
                "has_elevation": road["elevation_origin"] is not None,
                "crossing": bool(road["crossing"]),
                "occluders_count": len(road["occluders"]),
                "completeness": round(road["quality"]["completeness"], 2),
                "missing_data": road["quality"]["missing"],
                "min_radius_m": round(min_radius, 1) if min_radius is not None else None,
                "max_grade_pct": round(max_grade_pct, 1) if max_grade_pct is not None else None,
                "sight_m": analysis["sight_m"],
                "stopping_m": analysis["stopping_m"],
                "stopping_margin_m": stopping_margin,
                "guidance_kmh": analysis["guidance_kmh"],
                "approach_kmh": analysis["approach_kmh"],
                "overall_risk_index": dna["overall_risk_index"],
                "risk_tier": dna["risk_tier"],
                "priority_score": priority_score,
                "diagnostic_count": len(analysis["diagnostics"]),
                "critical_count": critical_count,
                "high_count": high_count,
                "top_codes": [d["code"] for d in analysis["diagnostics"][:4]],
                "recommended_treatments": recommended_ids[:4],
                "preview": preview,
                "geographic": road.get("geographic"),
            }
        )

    corridors.sort(key=lambda c: (-c["priority_score"], -c["overall_risk_index"], c["name"]))
    for rank, c in enumerate(corridors, start=1):
        c["priority_rank"] = rank

    return {
        "weather": weather,
        "corridor_count": len(corridors),
        "total_length_km": round(sum(c["length_m"] for c in corridors) / 1000, 2),
        "synthetic_count": sum(1 for c in corridors if c["provenance_type"] == "synthetic"),
        "imported_count": sum(1 for c in corridors if c["provenance_type"] != "synthetic"),
        "corridors": corridors,
        "disclaimer": (
            "Modelled corridor rankings reflect geometry and simulation assumptions. "
            "Synthetic corridors are NOT real-world crash hotspots and require field survey verification."
        ),
    }
