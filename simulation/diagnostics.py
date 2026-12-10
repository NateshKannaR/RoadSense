"""Structured, model-qualified RoadCompiler diagnostics."""

from simulation.physics import curve_speed, sight_distance, stopping_distance

CODES = {
    "R001": (
        "Unsafe approach-speed transition",
        "Compare configured approach speed with curvature speed.",
        "Late braking or lane excursion.",
        ["speed-limit", "dynamic", "rumble"],
    ),
    "R002": (
        "Insufficient estimated stopping sight distance",
        "Compare modelled middle-ordinate sight distance with grade-adjusted stopping distance.",
        "Stopping distance can exceed available preview.",
        ["visibility", "dynamic", "ghost"],
    ),
    "R003": (
        "Sharp curve risk",
        "Flag minimum estimated centreline radius below 45 m.",
        "Elevated lateral acceleration at approach speed.",
        ["curve-warning", "markings", "dynamic"],
    ),
    "R004": (
        "Downhill braking risk",
        "Flag absolute centreline grade above 5%.",
        "Reduced downhill braking capacity.",
        ["rumble", "calming", "dynamic"],
    ),
    "R005": (
        "Consecutive curve risk",
        "Locate an opposite signed bend within 180 m.",
        "Rapid changes in steering demand.",
        ["curve-warning", "markers", "markings"],
    ),
    "R006": (
        "Wet-surface sensitivity",
        "Compare wet and dry stopping distance with otherwise matched inputs.",
        "Lower friction reduces usable stopping margin.",
        ["dynamic", "rumble", "markers"],
    ),
    "R007": (
        "Potential blind-curve conflict",
        "Combine configured obstacles with a curvature-limited sight-distance proxy.",
        "Opposing road users can be hidden from drivers.",
        ["ghost", "blind-warning", "visibility"],
    ),
    "R008": (
        "Narrow-road conflict",
        "Flag declared road width below 6.5 m.",
        "Reduced opposing clearance for mixed vehicles.",
        ["markings", "calming", "ghost"],
    ),
    "R009": (
        "Potential pedestrian crossing conflict",
        "Use an explicitly configured crossing.",
        "Mixed vehicle and pedestrian occupancy near the crossing.",
        ["calming", "markers", "speed-limit"],
    ),
    "R010": (
        "Missing or uncertain speed guidance data",
        "Check for a numeric speed attribute in the supplied data.",
        "A model input must be verified before engineering use.",
        ["speed-limit"],
    ),
    "R011": (
        "Night visibility sensitivity",
        "Compare a 48 m night visibility cap with modelled stopping distance.",
        "Reduced night-time preview time.",
        ["markers", "markings", "dynamic"],
    ),
    "R012": (
        "Heavy-vehicle braking sensitivity",
        "Compare heavy and light vehicle braking efficiencies.",
        "Heavy vehicles may need more distance to stop.",
        ["dynamic", "rumble", "calming"],
    ),
}


def analyze(road, weather="day", approach=None):
    focus = min(road["segments"], key=lambda p: abs(p["s"] - road["focus"]))
    s, k, grade = focus["s"], focus["curvature"], focus["grade"]
    approach = (approach or road["default_speed"]) / 3.6
    grade_model = -abs(grade or 0)
    from simulation.physics import WEATHER

    friction, _, delay = WEATHER[weather]
    available = sight_distance(k, weather)
    stop = stopping_distance(approach, 1.35 * delay, friction, grade_model, 0.88)
    wet = stopping_distance(approach, 1.5, 0.39, grade_model, 0.88)
    heavy = stopping_distance(approach, 1.45, friction, grade_model, 0.62)
    following = next(
        (
            p
            for p in road["segments"]
            if 20 < abs(s - p["s"]) < 180 and k * p["curvature"] < -0.00015
        ),
        None,
    )
    candidates = [
        (
            approach > 1.18 * curve_speed(k),
            "critical" if approach > 1.5 * curve_speed(k) else "high",
            {
                "approach_kmh": approach * 3.6,
                "curve_guidance_kmh": curve_speed(k) * 3.6,
            },
        ),
        (
            stop > available * 0.8,
            "critical" if stop > available else "high",
            {"stopping_distance_m": stop, "estimated_sight_distance_m": available},
        ),
        (abs(k) > 1 / 45, "high", {"radius_m": focus["radius"]}),
        (
            grade is not None and abs(grade) > 0.05,
            "high",
            {"grade_percent": abs(grade or 0) * 100},
        ),
        (
            following is not None,
            "moderate",
            {"separation_m": abs(s - following["s"]) if following else None},
        ),
        (wet > available, "high", {"wet_stop_m": wet, "available_m": available}),
        (
            bool(road["occluders"]) and available < 100,
            "critical",
            {
                "configured_occluders": len(road["occluders"]),
                "estimated_sight_distance_m": available,
            },
        ),
        (
            road["width"] is not None and road["width"] < 6.5,
            "high",
            {"width_m": road["width"]},
        ),
        (road["crossing"], "high", {"crossing_chainage_m": s}),
        (
            road["speed_limit"] is None,
            "moderate",
            {"speed_limit_kmh": road["speed_limit"]},
        ),
        (stop > 38, "moderate", {"visibility_cap_m": 48, "stopping_distance_m": stop}),
        (heavy > available * 0.85, "high", {"stop_m": heavy, "available_m": available}),
    ]
    output = []
    for (code, (title, method, consequences, interventions)), (
        shown,
        severity,
        measures,
    ) in zip(CODES.items(), candidates):
        if shown:
            output.append(
                {
                    "id": f"{road['id']}-{code}-{round(s)}",
                    "code": code,
                    "title": title,
                    "severity": severity,
                    "segment": round(s, 1),
                    "measurements": {
                        key: round(value, 2) if value is not None else None
                        for key, value in measures.items()
                    },
                    "methodology": method,
                    "confidence": "modelled"
                    if not road["quality"]["missing"]
                    else "limited",
                    "consequences": consequences,
                    "interventions": interventions,
                    "uncertainty": "Input and model uncertainty; vary weather and driver parameters in Research Lab.",
                    "limitations": "Centreline screening estimate. Confirm sight lines, dimensions and signs by survey.",
                }
            )
    return {
        "diagnostics": output,
        "focus_m": round(s, 1),
        "sight_m": round(available, 1),
        "stopping_m": round(stop, 1),
        "guidance_kmh": round(curve_speed(k) * 3.6, 1),
        "approach_kmh": round(approach * 3.6, 1),
    }
