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
        "evidence": "Illustrative cost and effect assumptions. FHWA Proven Safety Countermeasures informs treatment categories.",
        "source_url": "https://highways.dot.gov/safety/proven-safety-countermeasures",
    }
    for key, name, cost, maintenance, effect, uncertainty, visibility, condition, constraint, drawback in ITEMS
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
