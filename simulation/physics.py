"""Vehicle dynamics in SI units. Grades are rise over horizontal distance."""

import math

GRAVITY = 9.80665
VEHICLES = {
    "motorcycle": (2.1, 0.75, 2.7, 0.91),
    "scooter": (1.8, 0.7, 2.0, 0.78),
    "car": (4.4, 1.8, 2.2, 0.88),
    "bus": (10.5, 2.5, 1.3, 0.65),
    "truck": (8.3, 2.45, 1.15, 0.62),
    "auto-rickshaw": (2.7, 1.35, 1.6, 0.72),
    "bicycle": (1.8, 0.65, 0.8, 0.60),
}
WEATHER = {
    "day": (0.77, 160, 1.0),
    "night": (0.72, 48, 1.15),
    "rain": (0.39, 65, 1.12),
    "fog": (0.62, 29, 1.18),
    "slippery": (0.26, 66, 1.15),
}


def braking_acceleration(friction, grade=0, efficiency=1):
    angle = math.atan(grade)
    return max(
        0.25, GRAVITY * (friction * efficiency * math.cos(angle) + math.sin(angle))
    )


def stopping_distance(speed, delay, friction, grade=0, efficiency=1):
    return speed * delay + speed**2 / (
        2 * braking_acceleration(friction, grade, efficiency)
    )


def curve_speed(curvature, lateral_limit=2.45):
    return math.sqrt(lateral_limit / max(abs(curvature), 0.0001))


def sight_distance(curvature, weather, clearance=2.0):
    """Horizontal middle-ordinate approximation for a circular curve."""
    if abs(curvature) < 0.001:
        return WEATHER[weather][1]
    radius = 1 / abs(curvature)
    angle = math.acos(max(-1, min(1, 1 - clearance / radius)))
    return min(WEATHER[weather][1], 2 * radius * angle)


def blocked(point_a, point_b, obstacles):
    dx, dz = point_b[0] - point_a[0], point_b[1] - point_a[1]
    squared = dx * dx + dz * dz
    if not squared:
        return False
    for x, z, radius in obstacles:
        t = ((x - point_a[0]) * dx + (z - point_a[1]) * dz) / squared
        if (
            0 < t < 1
            and (point_a[0] + dx * t - x) ** 2 + (point_a[1] + dz * t - z) ** 2
            < radius**2
        ):
            return True
    return False


def pair_clearance(a, b):
    longitudinal = max(0.0, abs(a.s - b.s) - (a.length + b.length) / 2)
    lateral = max(0.0, abs(a.lane - b.lane) - (a.width + b.width) / 2)
    return math.hypot(longitudinal, lateral)
