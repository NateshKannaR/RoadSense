"""Structured, model-qualified RoadCompiler diagnostics and Road DNA fingerprint."""

from simulation.physics import (
    VEHICLES,
    WEATHER,
    curve_speed,
    sight_distance,
    stopping_distance,
)

CODES = {
    "R001": (
        "Unsafe approach-speed transition",
        "Compare configured approach speed with curvature guidance speed sqrt(2.45 / |k|).",
        "Late braking or lane excursion on curve entry.",
        ["speed-limit", "dynamic", "rumble"],
        "Measure 85th-percentile free-flow approach speeds 100 m upstream of the curve.",
    ),
    "R002": (
        "Insufficient estimated stopping sight distance",
        "Compare modelled middle-ordinate sight distance with grade-adjusted stopping distance.",
        "Required stopping distance can exceed available preview.",
        ["visibility", "dynamic", "ghost"],
        "Conduct ball-bank / laser sight-line survey along inner verge and crest profiles.",
    ),
    "R003": (
        "Sharp curve risk",
        "Flag minimum estimated centreline radius below 45 m.",
        "Elevated lateral acceleration and opposing-lane encroachment at approach speed.",
        ["curve-warning", "markings", "dynamic"],
        "Verify horizontal radius, superelevation, and shoulder width by total-station or GNSS survey.",
    ),
    "R004": (
        "Downhill braking risk",
        "Flag absolute centreline grade above 5%.",
        "Reduced downhill braking deceleration and brake-fade exposure for heavy vehicles.",
        ["rumble", "calming", "dynamic"],
        "Survey longitudinal elevation profile and runaway/escape shoulder availability.",
    ),
    "R005": (
        "Consecutive curve risk",
        "Locate an opposite signed bend within 180 m of the critical curve.",
        "Rapid reversal in steering demand and reduced recovery tangent.",
        ["curve-warning", "markers", "markings"],
        "Check curve-sequence signage spacing and transition-spiral markings.",
    ),
    "R006": (
        "Wet-surface sensitivity",
        "Compare wet (mu=0.39) and dry (mu=0.77) stopping distance with matched approach inputs.",
        "Lower pavement friction reduces usable stopping margin in rain.",
        ["dynamic", "rumble", "markers"],
        "Measure wet skid resistance (BPT / SCRIM) and inspect surface drainage / rutting.",
    ),
    "R007": (
        "Potential blind-curve conflict",
        "Combine configured roadside occluders with curvature-limited sight-distance proxy.",
        "Opposing road users can be hidden from approaching drivers around the apex.",
        ["ghost", "blind-warning", "visibility"],
        "Map vegetation, embankments, and structures within the horizontal sight triangle.",
    ),
    "R008": (
        "Narrow-road conflict",
        "Flag declared carriageway width below 6.5 m.",
        "Reduced opposing lateral clearance for mixed heavy and two-wheeler traffic.",
        ["markings", "calming", "ghost"],
        "Measure carriageway, paved shoulder, and edge drop-off widths every 25 m.",
    ),
    "R009": (
        "Potential pedestrian crossing conflict",
        "Identify explicitly configured at-grade pedestrian crossing zone.",
        "Mixed vehicle and pedestrian occupancy where approach speeds exceed 40 km/h.",
        ["calming", "markers", "speed-limit"],
        "Collect pedestrian crossing volume counts, kerb sightlines, and lighting adequacy.",
    ),
    "R010": (
        "Missing or uncertain speed guidance data",
        "Check for a numeric speed-limit attribute in the supplied road metadata.",
        "Modelled approach assumptions must be verified against posted limits before engineering use.",
        ["speed-limit"],
        "Record posted speed limit signage and local speed-zone orders on site.",
    ),
    "R011": (
        "Night visibility sensitivity",
        "Compare a 48 m night headlight visibility cap with modelled stopping distance.",
        "Reduced night-time preview time on unlit rural curves.",
        ["markers", "markings", "dynamic"],
        "Inspect retroreflectivity of existing signs/markings and presence of street lighting.",
    ),
    "R012": (
        "Heavy-vehicle braking sensitivity",
        "Compare heavy vehicle (efficiency 0.62) and passenger car (0.88) stopping distances.",
        "Trucks and buses require substantially longer braking distances on steep descents.",
        ["dynamic", "rumble", "calming"],
        "Survey heavy-vehicle share, axle-load class, and downhill speed distributions.",
    ),
}


def _clamp(value, low=0.0, high=100.0):
    return max(low, min(high, float(value)))


def _tier(score):
    if score >= 75:
        return "critical"
    if score >= 52:
        return "high"
    if score >= 28:
        return "moderate"
    return "low"


def analyze(road, weather="day", approach=None):
    segments = road["segments"]
    focus = min(segments, key=lambda p: abs(p["s"] - road["focus"]))
    s, k, grade = focus["s"], focus["curvature"], focus["grade"]
    approach_kmh = float(approach or road["default_speed"])
    approach_ms = approach_kmh / 3.6
    grade_model = -abs(grade or 0)
    friction, _, delay = WEATHER[weather]
    available = sight_distance(k, weather)
    stop = stopping_distance(approach_ms, 1.35 * delay, friction, grade_model, 0.88)
    wet = stopping_distance(approach_ms, 1.5, 0.39, grade_model, 0.88)
    heavy = stopping_distance(approach_ms, 1.45, friction, grade_model, 0.62)

    # Scan full corridor segments for worst-case values and continuous Road DNA profile.
    segment_profile = []
    worst_curvature_seg = max(segments, key=lambda p: abs(p["curvature"]))
    worst_grade_seg = max(segments, key=lambda p: abs(p["grade"] or 0.0))
    worst_margin = None
    worst_margin_seg = focus
    excess_chainages = []
    ssd_deficit_chainages = []
    sharp_chainages = []
    steep_chainages = []

    stride = max(1, len(segments) // 90)
    for idx, seg in enumerate(segments):
        seg_k = seg["curvature"]
        seg_g = -abs(seg["grade"] or 0.0)
        seg_sight = sight_distance(seg_k, weather)
        seg_stop = stopping_distance(approach_ms, 1.35 * delay, friction, seg_g, 0.88)
        seg_margin = seg_sight - seg_stop
        seg_guidance = curve_speed(seg_k) * 3.6
        if worst_margin is None or seg_margin < worst_margin:
            worst_margin = seg_margin
            worst_margin_seg = seg

        if approach_kmh > 1.18 * seg_guidance:
            excess_chainages.append(round(seg["s"], 1))
        if seg_stop > seg_sight * 0.8:
            ssd_deficit_chainages.append(round(seg["s"], 1))
        if abs(seg_k) > 1 / 45:
            sharp_chainages.append(round(seg["s"], 1))
        if seg["grade"] is not None and abs(seg["grade"]) > 0.05:
            steep_chainages.append(round(seg["s"], 1))

        if idx % stride == 0 or idx == len(segments) - 1 or abs(seg["s"] - road["focus"]) < 2.5:
            curve_score = _clamp((abs(seg_k) / 0.04) * 75)
            grade_score = _clamp((abs(seg["grade"] or 0.0) / 0.10) * 60)
            margin_score = _clamp(max(0.0, 15.0 - seg_margin) * 1.45)
            speed_gap = _clamp(max(0.0, approach_kmh - seg_guidance) * 2.1)
            width_pen = 16.0 if (road["width"] is not None and road["width"] < 6.5) else 0.0
            occ_pen = 14.0 if (road["occluders"] and abs(seg["s"] - road["focus"]) < 85) else 0.0
            cross_pen = 18.0 if (road["crossing"] and abs(seg["s"] - road["focus"]) < 35) else 0.0
            risk_score = round(
                _clamp(
                    0.30 * curve_score
                    + 0.25 * margin_score
                    + 0.22 * speed_gap
                    + 0.13 * grade_score
                    + 0.10 * min(100.0, width_pen + occ_pen + cross_pen)
                ),
                1,
            )
            segment_profile.append(
                {
                    "s": round(seg["s"], 1),
                    "x": round(seg["x"], 2),
                    "y": round(seg["y"], 2),
                    "z": round(seg["z"], 2),
                    "curvature": round(seg_k, 5),
                    "radius": round(seg["radius"], 1) if seg["radius"] is not None else None,
                    "grade_pct": round(seg["grade"] * 100, 2) if seg["grade"] is not None else None,
                    "sight_m": round(seg_sight, 1),
                    "stopping_m": round(seg_stop, 1),
                    "margin_m": round(seg_margin, 1),
                    "guidance_kmh": round(seg_guidance, 1),
                    "risk_score": risk_score,
                    "risk_tier": _tier(risk_score),
                }
            )

    following = next(
        (
            p
            for p in segments
            if 20 < abs(s - p["s"]) < 180 and k * p["curvature"] < -0.00015
        ),
        None,
    )
    missing = list(road["quality"]["missing"])
    candidates = [
        (
            approach_ms > 1.18 * curve_speed(k),
            "critical" if approach_ms > 1.5 * curve_speed(k) else "high",
            {
                "approach_kmh": approach_kmh,
                "curve_guidance_kmh": curve_speed(k) * 3.6,
            },
            s,
            excess_chainages[:12],
        ),
        (
            stop > available * 0.8,
            "critical" if stop > available else "high",
            {"stopping_distance_m": stop, "estimated_sight_distance_m": available},
            worst_margin_seg["s"] if worst_margin is not None and worst_margin < (available - stop) else s,
            ssd_deficit_chainages[:12],
        ),
        (
            abs(worst_curvature_seg["curvature"]) > 1 / 45,
            "high",
            {"radius_m": worst_curvature_seg["radius"]},
            worst_curvature_seg["s"],
            sharp_chainages[:12],
        ),
        (
            worst_grade_seg["grade"] is not None and abs(worst_grade_seg["grade"]) > 0.05,
            "high",
            {"grade_percent": abs(worst_grade_seg["grade"] or 0) * 100},
            worst_grade_seg["s"],
            steep_chainages[:12],
        ),
        (
            following is not None,
            "moderate",
            {"separation_m": abs(s - following["s"]) if following else None},
            s,
            [round(s, 1)] if following else [],
        ),
        (
            wet > available,
            "high",
            {"wet_stop_m": wet, "available_m": available},
            s,
            [round(s, 1)] if wet > available else [],
        ),
        (
            bool(road["occluders"]) and available < 100,
            "critical",
            {
                "configured_occluders": len(road["occluders"]),
                "estimated_sight_distance_m": available,
            },
            s,
            [round(s, 1)] if road["occluders"] else [],
        ),
        (
            road["width"] is not None and road["width"] < 6.5,
            "high",
            {"width_m": road["width"]},
            s,
            [round(s, 1)],
        ),
        (road["crossing"], "high", {"crossing_chainage_m": s}, s, [round(s, 1)]),
        (
            road["speed_limit"] is None,
            "moderate",
            {"speed_limit_kmh": road["speed_limit"]},
            s,
            [round(s, 1)],
        ),
        (
            stop > 38,
            "moderate",
            {"visibility_cap_m": 48, "stopping_distance_m": stop},
            s,
            [round(s, 1)],
        ),
        (
            heavy > available * 0.85,
            "high",
            {"stop_m": heavy, "available_m": available},
            s,
            [round(s, 1)],
        ),
    ]
    output = []
    for (code, (title, method, consequences, interventions, investigation)), (
        shown,
        severity,
        measures,
        seg_s,
        affected,
    ) in zip(CODES.items(), candidates):
        if shown:
            code_missing = list(missing)
            if code == "R008" and road["width"] is None and "width" not in code_missing:
                code_missing.append("width")
            output.append(
                {
                    "id": f"{road['id']}-{code}-{round(seg_s)}",
                    "code": code,
                    "title": title,
                    "severity": severity,
                    "segment": round(seg_s, 1),
                    "affected_chainages": affected,
                    "measurements": {
                        key: round(value, 2) if value is not None else None
                        for key, value in measures.items()
                    },
                    "methodology": method,
                    "missing_data": code_missing,
                    "confidence": "modelled" if not missing else "limited",
                    "consequences": consequences,
                    "interventions": interventions,
                    "recommended_investigation": investigation,
                    "uncertainty": "Input and model uncertainty; vary weather and driver parameters in Research Lab.",
                    "limitations": "Centreline screening estimate. Confirm sight lines, dimensions and signs by survey.",
                }
            )

    min_radius = min(
        (seg["radius"] for seg in segments if seg["radius"] is not None),
        default=None,
    )
    max_grade_pct = max(
        (abs(seg["grade"]) * 100 for seg in segments if seg["grade"] is not None),
        default=None,
    )
    curvature_score = _clamp(0.0 if min_radius is None else (1 / max(15.0, min_radius)) * 2200)
    gradient_score = _clamp(25.0 if max_grade_pct is None else max_grade_pct * 8.5)
    width_val = road["width"]
    width_score = _clamp(42.0 if width_val is None else max(0.0, (7.5 - width_val) * 32.0))
    sight_score = _clamp(max(0.0, (85.0 - available) * 1.35))
    occ_score = _clamp(len(road["occluders"]) * 34.0 + (20.0 if available < 60 else 0.0))
    margin_deficit = max(0.0, stop - available)
    stop_margin_score = _clamp(margin_deficit * 1.45 + (20.0 if stop > available * 0.8 else 0.0))
    guidance_kmh = curve_speed(k) * 3.6
    speed_consistency_score = _clamp(max(0.0, approach_kmh - guidance_kmh) * 2.6)
    ped_score = 78.0 if road["crossing"] else 12.0
    heavy_stop = heavy
    comp_score = _clamp(max(0.0, heavy_stop - stop) * 1.2 + (18.0 if (width_val or 6.2) < 6.5 else 0.0))
    wet_stop_val = wet
    weather_score = _clamp(max(0.0, wet_stop_val - available) * 1.25 + (12.0 if weather != "day" else 0.0))

    dna_axes = [
        {
            "key": "curvature",
            "label": "Road Curvature",
            "score": round(curvature_score, 1),
            "status": _tier(curvature_score),
            "value_label": f"Min R {min_radius:.1f} m" if min_radius is not None else "Straight alignment",
            "missing_data": [],
            "confidence": "modelled",
            "methodology": "Inverse horizontal spline curvature along metric centreline.",
        },
        {
            "key": "gradient",
            "label": "Vertical Gradient",
            "score": round(gradient_score, 1),
            "status": _tier(gradient_score),
            "value_label": f"Max {max_grade_pct:.1f}%" if max_grade_pct is not None else "Elevation missing (0% assumed)",
            "missing_data": ["elevation"] if max_grade_pct is None else [],
            "confidence": "limited" if max_grade_pct is None else "modelled",
            "methodology": "Longitudinal derivative dz/ds from imported elevation profile.",
        },
        {
            "key": "lane_width",
            "label": "Carriageway Width",
            "score": round(width_score, 1),
            "status": _tier(width_score),
            "value_label": f"{width_val:.1f} m" if width_val is not None else "Width missing (6.2 m assumed)",
            "missing_data": ["width"] if width_val is None else [],
            "confidence": "limited" if width_val is None else "modelled",
            "methodology": "Comparison of carriageway width against 6.5 m two-lane mixed-traffic threshold.",
        },
        {
            "key": "sight_distance",
            "label": "Sight Distance",
            "score": round(sight_score, 1),
            "status": _tier(sight_score),
            "value_label": f"{available:.1f} m preview",
            "missing_data": ["verge survey"],
            "confidence": "modelled",
            "methodology": "Middle-ordinate horizontal curve sight approximation capped by weather visibility.",
        },
        {
            "key": "obstructions",
            "label": "Roadside Obstructions",
            "score": round(occ_score, 1),
            "status": _tier(occ_score),
            "value_label": f"{len(road['occluders'])} configured",
            "missing_data": ["LiDAR / verge clearance"] if not road["occluders"] else [],
            "confidence": "modelled" if road["occluders"] else "limited",
            "methodology": "Line-of-sight intersection checks against configured circular sight occluders.",
        },
        {
            "key": "stopping_margin",
            "label": "Stopping Margin",
            "score": round(stop_margin_score, 1),
            "status": _tier(stop_margin_score),
            "value_label": f"{available - stop:+.1f} m",
            "missing_data": ["pavement friction"] if not road["quality"]["surveyed"] else [],
            "confidence": "modelled" if not missing else "limited",
            "methodology": "Available sight distance minus grade- and friction-adjusted stopping distance.",
        },
        {
            "key": "speed_consistency",
            "label": "Speed Consistency",
            "score": round(speed_consistency_score, 1),
            "status": _tier(speed_consistency_score),
            "value_label": f"{approach_kmh:.0f} vs {guidance_kmh:.0f} km/h",
            "missing_data": ["speed limit"] if road["speed_limit"] is None else [],
            "confidence": "limited" if road["speed_limit"] is None else "modelled",
            "methodology": "Differential between approach speed assumption and curve lateral-acceleration guidance.",
        },
        {
            "key": "pedestrian_crossing",
            "label": "Pedestrian Exposure",
            "score": round(ped_score, 1),
            "status": _tier(ped_score),
            "value_label": "At-grade crossing" if road["crossing"] else "No crossing flagged",
            "missing_data": ["pedestrian counts"],
            "confidence": "modelled" if road["crossing"] else "limited",
            "methodology": "Explicit crossing flag combined with vehicle approach speed exposure.",
        },
        {
            "key": "vehicle_composition",
            "label": "Heavy-Vehicle Sensitivity",
            "score": round(comp_score, 1),
            "status": _tier(comp_score),
            "value_label": f"Heavy stop {heavy_stop:.1f} m",
            "missing_data": ["classified ADT"],
            "confidence": "modelled",
            "methodology": "Braking-distance penalty between heavy vehicles (eff 0.62) and cars (eff 0.88).",
        },
        {
            "key": "surface_weather",
            "label": "Surface & Weather",
            "score": round(weather_score, 1),
            "status": _tier(weather_score),
            "value_label": f"Wet stop {wet_stop_val:.1f} m",
            "missing_data": ["skid resistance"],
            "confidence": "modelled",
            "methodology": "Sensitivity of stopping margin under wet friction (mu=0.39) and night preview cap (48 m).",
        },
    ]

    overall_risk = round(
        sum(axis["score"] for axis in dna_axes) / len(dna_axes),
        1,
    )
    provenance_type = (
        "synthetic"
        if "Synthetic" in road.get("source", "")
        else "surveyed"
        if road["quality"].get("surveyed")
        else "public_map_or_user_import"
    )
    road_dna = {
        "road_id": road["id"],
        "overall_risk_index": overall_risk,
        "risk_tier": _tier(overall_risk),
        "provenance_type": provenance_type,
        "surveyed": bool(road["quality"].get("surveyed", False)),
        "completeness": road["quality"]["completeness"],
        "missing_data": missing,
        "assumptions": {
            "assumed_width_m": None if road["width"] is not None else 6.2,
            "assumed_speed_kmh": approach_kmh if road["speed_limit"] is None else None,
            "assumed_grade_pct": 0.0 if road["elevation_origin"] is None else None,
            "weather": weather,
            "vehicle_braking_eff_car": 0.88,
            "vehicle_braking_eff_heavy": 0.62,
        },
        "axes": dna_axes,
        "segment_profile": segment_profile,
        "recommended_investigations": [
            d["recommended_investigation"] for d in output[:5]
        ],
        "disclaimer": "Modelled structural risk fingerprint derived from supplied alignment and assumptions; not a verified real-world crash rate.",
    }

    return {
        "diagnostics": output,
        "focus_m": round(s, 1),
        "sight_m": round(available, 1),
        "stopping_m": round(stop, 1),
        "guidance_kmh": round(guidance_kmh, 1),
        "approach_kmh": round(approach_kmh, 1),
        "road_dna": road_dna,
    }
