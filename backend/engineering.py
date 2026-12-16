"""IRC-aligned sight/curve audit, deterministic AutoDesign mapping, What-If stress sweep, and live OSM+DEM fetch."""

import json
import socket
import urllib.request

from optimisation.solver import loss as compute_loss
from simulation.diagnostics import analyze
from simulation.engine import cached_simulate
from simulation.geometry import project
from simulation.interventions import LIBRARY, placements
from simulation.physics import (
    WEATHER,
    curve_speed,
    sight_distance,
    stopping_distance,
)


def _get_json_ipv4(url, timeout=18):
    orig = socket.getaddrinfo
    def _v4(*args, **kwargs):
        res = orig(*args, **kwargs)
        ipv4 = [r for r in res if r[0] == socket.AF_INET]
        return ipv4 or res
    socket.getaddrinfo = _v4
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "BenX-RoadPatch/2.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read())
    finally:
        socket.getaddrinfo = orig


def fetch_live_osm_corridor(name, start_lon, start_lat, end_lon, end_lat, width=None, speed_limit=None):
    """Fetch real OpenStreetMap centreline via OSRM and Copernicus 30m DEM elevation via Open-Meteo."""
    route_url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{start_lon:.6f},{start_lat:.6f};{end_lon:.6f},{end_lat:.6f}"
        "?geometries=geojson&overview=full"
    )
    data = _get_json_ipv4(route_url, timeout=20)
    if data.get("code") != "Ok" or not data.get("routes"):
        raise ValueError("No drivable OpenStreetMap road route found between those coordinates.")
    coords = data["routes"][0]["geometry"]["coordinates"]
    if len(coords) > 120:
        step = max(1, len(coords) // 110)
        sampled = coords[::step]
        if sampled[-1] != coords[-1]:
            sampled.append(coords[-1])
        coords = sampled

    elevs = []
    for i in range(0, len(coords), 90):
        chunk = coords[i : i + 90]
        lats = ",".join(f"{c[1]:.6f}" for c in chunk)
        lons = ",".join(f"{c[0]:.6f}" for c in chunk)
        elev_url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}"
        elevs.extend(float(v) for v in _get_json_ipv4(elev_url, timeout=15)["elevation"])

    coords_3d = [[c[0], c[1], elevs[idx] if idx < len(elevs) else 0.0] for idx, c in enumerate(coords)]
    return {
        "name": name,
        "region": "OpenStreetMap Public Network",
        "description": f"Live OpenStreetMap alignment ({start_lat:.4f}N, {start_lon:.4f}E to {end_lat:.4f}N, {end_lon:.4f}E) with Copernicus 30m DEM elevation.",
        "source": "OpenStreetMap ODbL (OSRM) + Copernicus 30m DEM (Open-Meteo)",
        "points": project(coords_3d),
        "geographic": [[c[0], c[1]] for c in coords_3d],
        "width": width,
        "speed_limit": speed_limit,
        "default_speed": speed_limit or 50,
        "crossing": False,
    }


def irc_audit(road, weather="day", approach=None):
    """Compute speed-sweep SSD, heavy-vehicle braking, and weather matrix at the focus curve."""
    segments = road["segments"]
    focus = min(segments, key=lambda p: abs(p["s"] - road["focus"]))
    k = focus["curvature"]
    grade_model = -abs(focus["grade"] or 0.0)
    approach_kmh = float(approach or road["default_speed"])
    friction, _, delay_mult = WEATHER[weather]
    available_m = round(sight_distance(k, weather), 1)
    safe_curve_kmh = round(curve_speed(k) * 3.6, 1)

    speed_sweep = []
    safe_design_speed = 20
    for spd_kmh in (20, 30, 40, 50, 60, 70, 80):
        v_ms = spd_kmh / 3.6
        ssd_car = stopping_distance(v_ms, 1.35 * delay_mult, friction, grade_model, 0.88)
        ssd_heavy = stopping_distance(v_ms, 1.45 * delay_mult, friction, grade_model, 0.62)
        min_radius_m = (v_ms**2) / 2.45
        margin_m = available_m - ssd_car
        compliant = margin_m >= 0 and abs(k) <= (1.0 / max(min_radius_m, 1.0))
        if margin_m >= 0:
            safe_design_speed = spd_kmh
        speed_sweep.append(
            {
                "speed_kmh": spd_kmh,
                "ssd_car_m": round(ssd_car, 1),
                "ssd_heavy_m": round(ssd_heavy, 1),
                "available_sight_m": available_m,
                "margin_m": round(margin_m, 1),
                "min_safe_radius_m": round(min_radius_m, 1),
                "sight_compliant": margin_m >= 0,
                "geometry_compliant": compliant,
            }
        )

    weather_matrix = []
    v_app = approach_kmh / 3.6
    for w_key, (w_fric, w_vis, w_delay) in WEATHER.items():
        w_sight = sight_distance(k, w_key)
        w_car = stopping_distance(v_app, 1.35 * w_delay, w_fric, grade_model, 0.88)
        w_heavy = stopping_distance(v_app, 1.45 * w_delay, w_fric, grade_model, 0.62)
        weather_matrix.append(
            {
                "weather": w_key,
                "friction": w_fric,
                "visibility_cap_m": w_vis,
                "available_sight_m": round(w_sight, 1),
                "car_ssd_m": round(w_car, 1),
                "heavy_ssd_m": round(w_heavy, 1),
                "car_margin_m": round(w_sight - w_car, 1),
                "heavy_margin_m": round(w_sight - w_heavy, 1),
            }
        )

    return {
        "road_id": road["id"],
        "weather": weather,
        "focus_chainage_m": round(focus["s"], 1),
        "focus_radius_m": round(1.0 / abs(k), 1) if abs(k) > 0.0001 else None,
        "focus_grade_pct": round((focus["grade"] or 0.0) * 100, 2),
        "approach_kmh": round(approach_kmh, 1),
        "safe_curve_kmh": safe_curve_kmh,
        "available_sight_m": available_m,
        "max_sight_compliant_kmh": safe_design_speed,
        "speed_sweep": speed_sweep,
        "weather_matrix": weather_matrix,
        "note": "Deterministic IRC-aligned screening estimates from focus curvature, grade, and weather friction assumptions.",
    }


def auto_design_package(road, scenario_dict, budget=175000):
    """Map triggered Road DNA diagnostics to chainage-targeted conceptual treatments within budget."""
    road_analysis = analyze(road, scenario_dict.get("weather", "day"), scenario_dict.get("speed"))
    diags = road_analysis["diagnostics"]

    candidate_reasons = {}
    for diag in diags:
        for tid in diag["interventions"]:
            if tid not in candidate_reasons and tid in LIBRARY:
                candidate_reasons[tid] = {
                    "code": diag["code"],
                    "title": diag["title"],
                    "at": round(
                        max(0.0, min(road["length"], diag["segment"] - (42.0 if tid in {"speed-limit", "curve-warning", "dynamic", "rumble"} else 0.0))),
                        1,
                    ),
                }

    # Greedy cost-effectiveness / severity ranking within budget
    ordered = sorted(
        candidate_reasons.items(),
        key=lambda item: (
            -(LIBRARY[item[0]]["speed_effect"] * 120 + LIBRARY[item[0]]["clearance_gain"] * 18),
            LIBRARY[item[0]]["cost"],
        ),
    )

    chosen = []
    spent = 0
    annual = 0
    rationale = []
    for tid, info in ordered:
        spec = LIBRARY[tid]
        if spent + spec["cost"] <= budget and len(chosen) < 5:
            chosen.append({"id": tid, "at": info["at"]})
            spent += spec["cost"]
            annual += spec["maintenance"]
            rationale.append(
                {
                    "id": tid,
                    "name": spec["name"],
                    "at": info["at"],
                    "cost": spec["cost"],
                    "maintenance": spec["maintenance"],
                    "triggered_by": info["code"],
                    "reason": f"Targets {info['code']} ({info['title']}) around chainage {info['at']} m.",
                }
            )

    baseline = cached_simulate(road, scenario_dict, [], trace=False)
    treated = cached_simulate(road, scenario_dict, chosen, trace=False)
    return {
        "road_id": road["id"],
        "budget": budget,
        "plan": chosen,
        "placed": placements(road, chosen),
        "rationale": rationale,
        "install_cost": spent,
        "annual_maintenance": annual,
        "baseline_metrics": baseline["metrics"],
        "treated_metrics": treated["metrics"],
        "disclaimer": "Conceptual auto-generated package from Road DNA thresholds; requires qualified highway engineering review.",
    }


def sensitivity_sweep(road, scenario_dict, plan):
    """Run deterministic What-If stress scenarios comparing Baseline vs Plan under identical seeds."""
    cases = [
        ("Nominal baseline", {}),
        ("Heavy rain (mu=0.39)", {"weather": "rain"}),
        ("Dense fog (vis 29m)", {"weather": "fog"}),
        ("Nighttime unlit", {"weather": "night"}),
        ("Low compliance (-15%)", {"compliance": max(0.15, round(scenario_dict.get("compliance", 0.79) - 0.15, 2))}),
        ("Delayed reaction (+0.4s)", {"reaction_mean": min(4.0, round(scenario_dict.get("reaction_mean", 1.25) + 0.4, 2))}),
    ]
    rows = []
    for label, patch in cases:
        perturbed = {**scenario_dict, **patch}
        base_sim = cached_simulate(road, perturbed, [], trace=False)
        treat_sim = cached_simulate(road, perturbed, plan, trace=False)
        rows.append(
            {
                "stress_case": label,
                "baseline_contacts": base_sim["metrics"]["collisions"],
                "treated_contacts": treat_sim["metrics"]["collisions"],
                "baseline_conflicts": base_sim["metrics"]["conflicts"],
                "treated_conflicts": treat_sim["metrics"]["conflicts"],
                "baseline_stop_margin_m": round(base_sim["metrics"]["stopping_margin"], 1),
                "treated_stop_margin_m": round(treat_sim["metrics"]["stopping_margin"], 1),
                "baseline_min_ttc_s": base_sim["metrics"]["min_ttc"],
                "treated_min_ttc_s": treat_sim["metrics"]["min_ttc"],
                "baseline_loss": round(compute_loss(base_sim["metrics"]), 2),
                "treated_loss": round(compute_loss(treat_sim["metrics"]), 2),
            }
        )
    return {
        "road_id": road["id"],
        "seed": scenario_dict.get("seed", 17),
        "rows": rows,
        "note": "Deterministic paired-seed stress test across environmental and human-factor perturbations.",
    }
