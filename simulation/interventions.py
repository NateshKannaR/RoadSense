"""Interventions specify model parameter changes and illustrative INR costs."""

ITEMS = [
    (
        "speed-limit",
        "Static speed-limit signage",
        18500,
        1800,
        0.13,
        0.05,
        0,
        "high approach speed",
        "Site-authority review; placement before approach",
        "Habituation and inconsistent compliance",
        "signage",
        ["target_speed (-13% +/-5% for complying drivers)"],
    ),
    (
        "curve-warning",
        "Curve warning signage",
        24000,
        2300,
        0.17,
        0.06,
        0,
        "sharp or successive curves",
        "Sight line to sign required",
        "Limited effect for inattentive drivers",
        "signage",
        ["target_speed (-17% +/-6% upstream of curve)"],
    ),
    (
        "dynamic",
        "Dynamic speed advisory board",
        92000,
        9200,
        0.32,
        0.08,
        0,
        "large or variable speed transition",
        "Power, maintainable detection and compliant placement",
        "Power and maintenance dependency",
        "signage",
        ["target_speed (-32% +/-8% approach target)"],
    ),
    (
        "markers",
        "Reflective road markers",
        36000,
        5100,
        0.05,
        0.03,
        0.8,
        "night or wet visibility risk",
        "Suitable pavement and periodic cleaning",
        "Visibility degrades under contamination",
        "delineation",
        ["clearance_gain (+0.8 m preview; 1.5x in rain/night)", "target_speed (-5% +/-3%)"],
    ),
    (
        "markings",
        "Improved road markings",
        48000,
        5800,
        0.07,
        0.04,
        0.65,
        "narrow road or weak delineation",
        "Adequate marked width and pavement",
        "Wear and recurring maintenance",
        "delineation",
        ["lateral_excursion (-36% curve encroachment)", "clearance_gain (+0.65 m)", "target_speed (-7% +/-4%)"],
    ),
    (
        "rumble",
        "Rumble strips",
        42000,
        4400,
        0.25,
        0.07,
        0,
        "isolated curve approach",
        "Noise review and two-wheeler-safe design",
        "Noise and rider comfort",
        "traffic_calming",
        ["target_speed (-25% +/-7% approach deceleration)"],
    ),
    (
        "visibility",
        "Visibility improvements",
        115000,
        10000,
        0.06,
        0.04,
        2.2,
        "occluded approaches",
        "Landowner and environmental review",
        "Clearing is constrained by topography and ecology",
        "visibility",
        ["clearance_gain (+2.2 m sightline)", "occluder_radius (-28% sight obstruction)", "target_speed (-6% +/-4%)"],
    ),
    (
        "calming",
        "Speed-calming measures",
        72500,
        9400,
        0.35,
        0.08,
        0,
        "village approach or narrow road",
        "Engineering approval for road class",
        "Travel-time and emergency-access impacts",
        "traffic_calming",
        ["target_speed (-35% +/-8% in approach zone)"],
    ),
    (
        "ghost",
        "GhostRoad cooperative sensing",
        142000,
        18400,
        0.41,
        0.10,
        0,
        "blind curve with opposing traffic",
        "Two maintained units and communications",
        "Latency, missed detections and false alarms",
        "cooperative_sensing",
        ["cooperative_v2i_warning (-41% on predicted conflict; -17.6% conservative caution)"],
    ),
    (
        "blind-warning",
        "Intelligent blind-curve warning",
        110000,
        12600,
        0.33,
        0.09,
        0,
        "occluded bidirectional curve",
        "Paired sensing and compatible power supply",
        "Communication and detection failures",
        "cooperative_sensing",
        ["cooperative_warning (-33% on predicted conflict; -14.2% conservative caution)"],
    ),
]
LIBRARY = {
    key: {
        "id": key,
        "name": name,
        "cost": cost,
        "maintenance": maintenance,
        "speed_effect": effect,
        "uncertainty": uncertainty,
        "clearance_gain": visibility,
        "condition": condition,
        "constraint": constraint,
        "disadvantage": drawback,
        "category": category,
        "affected_parameters": params,
        "evidence": "Illustrative cost and effect assumptions. FHWA Proven Safety Countermeasures informs treatment categories.",
        "source_url": "https://highways.dot.gov/safety/proven-safety-countermeasures",
    }
    for key, name, cost, maintenance, effect, uncertainty, visibility, condition, constraint, drawback, category, params in ITEMS
}
COMPATIBILITY = [
    ("speed-limit", "dynamic"),
    ("ghost", "blind-warning"),
    ("rumble", "calming"),
]
DEFAULT_CANDIDATES = [
    "speed-limit",
    "dynamic",
    "rumble",
    "markings",
    "visibility",
    "ghost",
]


def placements(road, plan):
    output = []
    for raw in plan:
        overrides = {"id": raw} if isinstance(raw, str) else raw
        item = LIBRARY[overrides["id"]]
        location = (
            max(0, road["focus"] - 55)
            if item["speed_effect"] > 0.1
            and item["id"] not in {"ghost", "blind-warning"}
            else road["focus"]
        )
        output.append(
            {
                **item,
                "at": location,
                **{k: v for k, v in overrides.items() if v is not None},
            }
        )
    return output


def plan_cost(plan):
    return sum(item["cost"] for item in plan), sum(item["maintenance"] for item in plan)
