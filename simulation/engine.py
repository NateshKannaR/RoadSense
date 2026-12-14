"""Deterministic fixed-step road experiments, with optional replay frames."""

import copy
import hashlib
import itertools
import json
import random
import threading
import time
import zlib
from collections import OrderedDict
from dataclasses import dataclass

from simulation.geometry import point_at
from simulation.interventions import placements
from simulation.physics import (
    VEHICLES,
    WEATHER,
    blocked,
    braking_acceleration,
    curve_speed,
    pair_clearance,
    sight_distance,
    stopping_distance,
)
from simulation.sensors import RoadsideNetwork

STEP = 0.2
DURATION = 40
COLORS = ["#37c8f0", "#f8a955", "#e6edf0", "#a8dd99", "#bd97e5", "#fb727e"]

_SIM_CACHE: OrderedDict[str, dict] = OrderedDict()
_SIM_CACHE_LOCK = threading.Lock()
_SIM_CACHE_MAX = 128


@dataclass
class Vehicle:
    id: str
    kind: str
    s: float
    speed: float
    desired: float
    direction: int
    reaction: float
    obedience: float
    lane: float = 0
    brake: bool = False
    response: float = 0
    crossed: float | None = None
    exited: bool = False

    @property
    def length(self):
        return VEHICLES[self.kind][0]

    @property
    def width(self):
        return VEHICLES[self.kind][1]


def spawn(road, config, rng):
    focus = road["focus"]
    approach = (config.get("speed") or road["default_speed"]) / 3.6
    density = config.get("traffic", "mixed")
    kinds = ["motorcycle", "truck", "car", "bus", "scooter", "auto-rickshaw", "bicycle"]
    if density == "light":
        kinds = kinds[:2]
    elif density == "mixed":
        kinds = kinds[:4]
    elif density == "cars":
        kinds = ["car"] * 4
    vehicles = []
    for i, kind in enumerate(kinds):
        direction = 1 if i % 2 == 0 else -1
        setback = min(
            96 + i // 2 * 30,
            max(
                8,
                (focus if direction > 0 else road["length"] - focus)
                * (0.66 + 0.09 * (i // 2)),
            ),
        )
        position = focus - direction * setback + rng.uniform(-0.08, 0.08) * setback
        desired = (
            approach
            * (
                0.83
                if kind in {"truck", "bus"}
                else 0.57
                if kind == "bicycle"
                else 1.03
            )
            * rng.uniform(0.85, 1.14)
        )
        obey = rng.random()
        reaction = max(
            0.45,
            rng.gauss(
                config.get("reaction_mean", 1.25), config.get("reaction_sd", 0.30)
            ),
        )
        vehicles.append(
            Vehicle(
                f"V{i + 1:02}",
                kind,
                position,
                desired * 0.79,
                desired,
                direction,
                reaction,
                obey,
            )
        )
    return vehicles


def simulate(road, config, plan=(), trace=False):
    started = time.perf_counter()
    seed = config.get("seed", 17)
    rng = random.Random(seed)
    sensor_rng = random.Random(seed ^ 51471)
    weather = config.get("weather", "day")
    friction, visibility, delay_factor = WEATHER[weather]
    friction *= rng.uniform(0.9, 1.1)
    vehicles = spawn(road, config, rng)
    interventions = placements(road, plan)
    physical_effects = [
        (
            item,
            min(
                0.95,
                max(
                    0,
                    item["speed_effect"]
                    + random.Random(seed ^ zlib.crc32(item["id"].encode())).uniform(
                        -1, 1
                    )
                    * item["uncertainty"],
                ),
            ),
        )
        for item in interventions
    ]
    has_network = any(i["id"] in {"ghost", "blind-warning"} for i in interventions)
    focus, width = road["focus"], road["width"] or 6.2
    network_at = next(
        (
            item["at"]
            for item in interventions
            if item["id"] in {"ghost", "blind-warning"}
        ),
        focus,
    )
    network_center = network_at
    network = RoadsideNetwork(
        network_center,
        config.get("sensor_range", 95),
        config.get("network_delay", 0.4),
        config.get("packet_loss", 0.04),
        disabled=config.get("sensor_failure", False),
    )
    if config.get("communication_failure"):
        network.packet_loss = 1
    segments = road["segments"]
    scale = (len(segments) - 1) / road["length"]
    feature = min(segments, key=lambda p: abs(p["s"] - focus))
    curvature = feature["curvature"]
    guidance = curve_speed(curvature)
    vehicle_dynamics = config.get("vehicle_dynamics", {})
    specs = {}
    for kind, (_, _, default_acceleration, default_efficiency) in VEHICLES.items():
        override = vehicle_dynamics.get(kind, {})
        specs[kind] = (
            override.get("acceleration") or default_acceleration,
            override.get("braking_efficiency") or default_efficiency,
        )
    vehicles_count = len(vehicles)
    events, frames = [], []
    collisions, near_misses, warning_times, encountered = set(), set(), [], []
    encounters = []
    min_separation = min_ttc = min_pet = min_margin = None
    false_alarms = attempts = inside_guidance = 0
    speed_excess = 0
    warning_duration = 0
    previous_status = "OFFLINE"
    prior_pass = {}
    obstacle = bool(config.get("obstacle"))
    pedestrian = road["crossing"]
    diag_at = min(road["length"], max(0, focus))
    vehicle_by_id = {v.id: v for v in vehicles}
    veh_tracker = {
        v.id: {
            "id": v.id,
            "kind": v.kind,
            "direction": v.direction,
            "max_speed_kmh": 0.0,
            "braked_ticks": 0,
            "min_margin_m": None,
            "contacts": 0,
            "conflicts": 0,
        }
        for v in vehicles
    }
    for vehicle in vehicles:
        vehicle.lane = vehicle.direction * width * 0.23

    def current_min_pair_sep():
        active_list = [v for v in vehicles if not v.exited]
        best = None
        for a, b in itertools.combinations(active_list, 2):
            if a.direction != b.direction:
                sep = pair_clearance(a, b)
                best = sep if best is None else min(best, sep)
        return round(best, 2) if best is not None else None

    def snapshot(t, status, tracks):
        advice = None
        if has_network:
            effectiveness = next(
                (
                    value
                    for item, value in physical_effects
                    if item["id"] in {"ghost", "blind-warning"}
                ),
                0,
            )
            approach = (config.get("speed") or road["default_speed"]) / 3.6
            advice = round(
                min(
                    guidance,
                    approach
                    * (1 - effectiveness * (1 if status == "CONFLICT" else 0.43)),
                )
                * 3.6,
                1,
            )
        veh_rows = []
        for v in vehicles:
            seg_grade = (
                segments[max(0, min(len(segments) - 1, round(v.s * scale)))]["grade"]
                or 0
            ) * v.direction
            react_d = v.speed * v.reaction * delay_factor
            stop_d = stopping_distance(
                v.speed,
                v.reaction * delay_factor,
                friction,
                seg_grade,
                specs[v.kind][1],
            )
            veh_rows.append(
                {
                    "id": v.id,
                    "s": round(v.s, 2),
                    "v": round(v.speed, 2),
                    "l": round(v.lane, 3),
                    "brake": v.brake,
                    "exited": v.exited,
                    "stop": round(stop_d, 2),
                    "react": round(react_d, 2),
                }
            )
        frame = {
            "t": t,
            "status": status,
            "tracks": len(tracks),
            "advisory_kmh": advice,
            "min_pair_sep": current_min_pair_sep(),
            "vehicles": veh_rows,
        }
        if has_network:
            frame["prediction"] = network.last_prediction
            frame["track_ids"] = [obs.vehicle_id for obs in tracks]
        return frame

    for tick in range(int(DURATION / STEP)):
        t = round(tick * STEP, 2)
        active = [v for v in vehicles if not v.exited]
        if not active and not trace:
            break
        status, tracks = "OFFLINE", []
        if has_network:
            readings = []
            for vehicle in active:
                station = network_center - vehicle.direction * min(
                    network.coverage * 0.65, 60
                )
                if abs(vehicle.s - station) <= network.coverage * 0.72:
                    readings.append(
                        (vehicle.id, vehicle.s, vehicle.direction, vehicle.speed)
                    )
            status, tracks = network.tick(t, readings, sensor_rng)
        if trace and tick % 2 == 0:
            frames.append(snapshot(t, status, tracks))
        if status != previous_status:
            if trace:
                events.append(
                    {
                        "time": t,
                        "type": "warning" if status == "CONFLICT" else "network",
                        "message": "Opposing trajectories detected"
                        if status == "CONFLICT"
                        else "Conservative network advisory",
                    }
                )
            if status == "CONFLICT":
                warning_times.append(t)
            previous_status = status
        if status == "CONFLICT":
            warning_duration += STEP

        pre_step = {v.id: (v.s, v.speed) for v in active}
        next_time = round(t + STEP, 2)
        for vehicle in active:
            vehicle_position = vehicle.s
            segment = segments[max(0, min(len(segments) - 1, round(vehicle.s * scale)))]
            grade = (segment["grade"] or 0) * vehicle.direction
            distance = (focus - vehicle.s) * vehicle.direction
            in_approach = -18 < distance < 90
            target = vehicle.desired
            compliance = config.get("compliance", 0.79)
            gain = 0
            effect_remaining = 1.0
            marking = False
            visibility_treatment = False
            for item, effectiveness in physical_effects:
                deployed_distance = (
                    max((focus - item["at"]) * vehicle.direction, 20) + 40
                )
                if (
                    distance < -24
                    or abs(vehicle.s - item["at"]) > deployed_distance + 45
                ):
                    continue
                gain += item["clearance_gain"] * (
                    1.5 if weather in {"night", "rain"} else 1
                )
                marking |= item["id"] == "markings"
                visibility_treatment |= item["id"] == "visibility"
                if vehicle.obedience > compliance:
                    continue
                if item["id"] in {"ghost", "blind-warning"}:
                    if status == "CONFLICT":
                        effect_remaining *= 1 - effectiveness
                    elif status == "CAUTION":
                        effect_remaining *= 1 - 0.43 * effectiveness
                else:
                    effect_remaining *= 1 - effectiveness
            target *= max(0.45, effect_remaining)
            available_sight = sight_distance(curvature, weather, 2 + gain)
            imminent = -22 < distance < max(19, available_sight * 0.66)
            if imminent:
                target = min(target, guidance * (1.08 + 0.42 * vehicle.obedience))
            opposing = [
                other
                for other in active
                if other.direction != vehicle.direction
                and 0
                < (pre_step[other.id][0] - vehicle_position) * vehicle.direction
                < min(visibility + 12 * gain, available_sight * 1.5 + 7)
            ]
            for other in opposing:
                if abs(distance) < 105 and (
                    not road["occluders"]
                    or not blocked(
                        point_at(road, vehicle_position),
                        point_at(road, pre_step[other.id][0]),
                        [
                            (x, z, r * (0.72 if visibility_treatment else 1))
                            for x, z, r in road["occluders"]
                        ],
                    )
                ):
                    if abs(distance) < 52:
                        target = min(target, max(4.8, guidance * 0.94))
            for leader in active:
                gap = (pre_step[leader.id][0] - vehicle_position) * vehicle.direction
                if leader.direction == vehicle.direction and 0 < gap < min(
                    visibility, 45
                ):
                    clearance = max(0, gap - (leader.length + vehicle.length) / 2)
                    target = min(
                        target,
                        max(
                            0,
                            pre_step[leader.id][1]
                            + (clearance - 3 - 1.2 * vehicle.speed) * 0.55,
                        ),
                    )
            crossing_time = 7.4 + (seed % 5) * 0.35
            if (
                (obstacle or pedestrian)
                and crossing_time <= t <= crossing_time + 3.8
                and 0 < distance < min(visibility, 24)
            ):
                target = 0.0
            accelerative, efficiency = specs[vehicle.kind]
            brake_capacity = braking_acceleration(friction, grade, efficiency)
            if target < vehicle.speed - 0.40:
                vehicle.response += STEP
            else:
                vehicle.response = 0.0
            prior_brake = vehicle.brake
            vehicle.brake = (
                vehicle.response >= vehicle.reaction * delay_factor
                and target < vehicle.speed - 0.38
            )
            if vehicle.brake:
                acceleration = -min(
                    brake_capacity * (0.83 if imminent else 0.66),
                    max(0.4, (vehicle.speed - target) / STEP),
                )
            else:
                acceleration = min(
                    accelerative, max(0.0, (target - vehicle.speed) * 0.95)
                )
            if trace and vehicle.brake and not prior_brake and in_approach:
                events.append(
                    {
                        "time": t,
                        "type": "braking",
                        "vehicle": vehicle.id,
                        "s": round(vehicle.s, 1),
                        "message": f"{vehicle.kind.title()} {vehicle.id} braking",
                    }
                )
            if in_approach:
                attempts += 1
                inside_guidance += vehicle.speed <= guidance * 1.10
                speed_excess += max(0, vehicle.speed - guidance)
                margin = available_sight - stopping_distance(
                    vehicle.speed,
                    vehicle.reaction * delay_factor,
                    friction,
                    grade,
                    efficiency,
                )
                min_margin = margin if min_margin is None else min(min_margin, margin)
                v_stat = veh_tracker[vehicle.id]
                v_stat["min_margin_m"] = (
                    margin
                    if v_stat["min_margin_m"] is None
                    else min(v_stat["min_margin_m"], margin)
                )
            local_k = abs(segment["curvature"])
            excursion = max(0, (vehicle.speed**2 * local_k - 1.15) * 0.28)
            if vehicle.kind in {"truck", "bus"}:
                excursion += min(0.6, local_k * 10)
            if marking:
                excursion *= 0.64
            vehicle.lane = vehicle.direction * max(
                -0.20, width * 0.235 - min(width * 0.27, excursion)
            )
            vehicle.s += (
                vehicle.direction
                * max(0, vehicle.speed + acceleration * STEP / 2)
                * STEP
            )
            vehicle.speed = max(0, vehicle.speed + acceleration * STEP)
            v_stat = veh_tracker[vehicle.id]
            v_stat["max_speed_kmh"] = max(v_stat["max_speed_kmh"], vehicle.speed * 3.6)
            if vehicle.brake:
                v_stat["braked_ticks"] += 1

            if (
                (diag_at - vehicle_position) * vehicle.direction
                >= 0
                > (diag_at - vehicle.s) * vehicle.direction
            ):
                vehicle.crossed = next_time
                if -vehicle.direction in prior_pass:
                    pet = abs(next_time - prior_pass[-vehicle.direction])
                    min_pet = pet if min_pet is None else min(min_pet, pet)
                prior_pass[vehicle.direction] = next_time
            if vehicle.s < 0 or vehicle.s > road["length"]:
                vehicle.exited = True
            hazard_lane = (
                0 if obstacle else ((next_time - crossing_time) / 3.8 - 0.5) * width
            )
            if (
                (obstacle or pedestrian)
                and crossing_time <= next_time <= crossing_time + 3.8
                and abs(focus - vehicle.s) < vehicle.length / 2 + 0.65
                and abs(hazard_lane - vehicle.lane) < vehicle.width / 2 + 0.55
            ):
                label = (vehicle.id, "crossing")
                if vehicle.speed > 1.5 and label not in collisions:
                    collisions.add(label)
                    encountered.append(next_time)
                    veh_tracker[vehicle.id]["contacts"] += 1
                    encounters.append(
                        {
                            "pair": f"{vehicle.id}/crossing",
                            "kind_a": vehicle.kind,
                            "kind_b": "crossing",
                            "outcome": "contact",
                            "time": next_time,
                            "s": round(focus, 1),
                            "separation_m": 0.0,
                        }
                    )
                    vehicle.speed *= 0.14
                    if trace:
                        events.append(
                            {
                                "time": next_time,
                                "type": "collision",
                                "s": focus,
                                "message": f"{vehicle.id} struck the configured crossing obstruction",
                            }
                        )

        for a, b in itertools.combinations((v for v in active if not v.exited), 2):
            distance = abs(a.s - b.s)
            lateral = abs(a.lane - b.lane)
            closing = (a.speed * a.direction - b.speed * b.direction) * (
                1 if b.s >= a.s else -1
            )
            longitudinal_gap = max(0, distance - (a.length + b.length) / 2)
            overlap = lateral <= (a.width + b.width) / 2
            contact = overlap and longitudinal_gap < 0.10
            separation = pair_clearance(a, b)
            if a.direction != b.direction or contact:
                min_separation = (
                    separation
                    if min_separation is None
                    else min(separation, min_separation)
                )
                if overlap and closing > 0.3 and not contact:
                    ttc = longitudinal_gap / closing
                    min_ttc = ttc if min_ttc is None else min(min_ttc, ttc)
            pair = (a.id, b.id)
            if (
                a.direction != b.direction
                and distance < 17
                and pair not in near_misses
                and pair not in collisions
            ):
                if (
                    lateral - (a.width + b.width) / 2 < 0.75
                    and max(a.speed, b.speed) > 2.5
                ):
                    near_misses.add(pair)
                    encountered.append(next_time)
                    veh_tracker[a.id]["conflicts"] += 1
                    veh_tracker[b.id]["conflicts"] += 1
                    encounters.append(
                        {
                            "pair": f"{a.id}/{b.id}",
                            "kind_a": a.kind,
                            "kind_b": b.kind,
                            "outcome": "conflict",
                            "time": next_time,
                            "s": round((a.s + b.s) / 2, 1),
                            "separation_m": round(separation, 2),
                        }
                    )
                    if trace:
                        events.append(
                            {
                                "time": next_time,
                                "type": "conflict",
                                "s": (a.s + b.s) / 2,
                                "message": f"Serious proximity conflict · {a.id} / {b.id}",
                            }
                        )
            if contact and pair not in collisions:
                collisions.add(pair)
                encountered.append(next_time)
                veh_tracker[a.id]["contacts"] += 1
                veh_tracker[b.id]["contacts"] += 1
                encounters.append(
                    {
                        "pair": f"{a.id}/{b.id}",
                        "kind_a": a.kind,
                        "kind_b": b.kind,
                        "outcome": "contact",
                        "time": next_time,
                        "s": round((a.s + b.s) / 2, 1),
                        "separation_m": round(separation, 2),
                    }
                )
                a.speed *= 0.44
                b.speed *= 0.44
                if trace:
                    events.append(
                        {
                            "time": next_time,
                            "type": "collision",
                            "s": (a.s + b.s) / 2,
                            "message": f"Simulated contact · {a.id} / {b.id}",
                        }
                    )
    if trace:
        frames.append(snapshot(DURATION, previous_status, tracks))
        events.sort(key=lambda event: event["time"])
    matched_leads = []
    for warning in warning_times:
        matches = [event for event in encountered if 0 <= event - warning <= 12]
        if matches:
            matched_leads.append(min(matches) - warning)
        else:
            false_alarms += 1
    travel_time = (
        sum(v.crossed if v.crossed is not None else DURATION for v in vehicles)
        / vehicles_count
    )
    average_excess = speed_excess / max(1, attempts)
    safe_margin = min_margin if min_margin is not None else 0.0
    metrics = {
        "collisions": len(collisions),
        "conflicts": len(near_misses - collisions),
        "dangerous_encounters": len(collisions) + len(near_misses - collisions),
        "min_ttc": min_ttc,
        "min_separation": min_separation,
        "pet": min_pet,
        "warning_lead": max(matched_leads, default=None),
        "false_alarms": false_alarms,
        "warning_duration": round(warning_duration, 2),
        "speed_compliance": inside_guidance / max(1, attempts),
        "speed_excess": average_excess,
        "stopping_margin": safe_margin,
        "travel_time": travel_time,
        "latency_ms": (time.perf_counter() - started) * 1000,
    }
    output = {
        "seed": seed,
        "weather": weather,
        "duration": DURATION,
        "metrics": metrics,
        "events": events,
        "vehicles": [
            {
                "id": v.id,
                "kind": v.kind,
                "direction": v.direction,
                "color": COLORS[i % len(COLORS)],
                "reaction": round(v.reaction, 2),
            }
            for i, v in enumerate(vehicles)
        ],
        "interventions": interventions,
        "frames": frames,
        "encounters": encounters,
        "vehicle_stats": [
            {
                **row,
                "max_speed_kmh": round(row["max_speed_kmh"], 1),
                "min_margin_m": round(row["min_margin_m"], 1)
                if row["min_margin_m"] is not None
                else None,
            }
            for row in veh_tracker.values()
        ],
    }
    if has_network and trace:
        output["ghost_telemetry"] = {
            "stats": network.stats,
            "packets": network.packet_log,
            "network_center_m": round(network_center, 1),
            "coverage_m": network.coverage,
            "delay_s": network.delay,
            "packet_loss": network.packet_loss,
            "stale_after_s": network.stale_after,
            "disabled": network.disabled,
        }
    return output


def cached_simulate(road, config, plan=(), trace=False):
    """Thread-safe memoized wrapper around simulate() for interactive endpoints."""
    key_payload = json.dumps(
        {
            "road_id": road.get("id"),
            "length": round(road.get("length", 0), 3),
            "focus": round(road.get("focus", 0), 3),
            "config": config,
            "plan": plan,
            "trace": trace,
        },
        sort_keys=True,
        default=str,
    )
    key = hashlib.sha256(key_payload.encode()).hexdigest()
    with _SIM_CACHE_LOCK:
        hit = _SIM_CACHE.get(key)
        if hit is not None:
            _SIM_CACHE.move_to_end(key)
            return copy.deepcopy(hit)
    result = simulate(road, config, plan, trace=trace)
    with _SIM_CACHE_LOCK:
        _SIM_CACHE[key] = copy.deepcopy(result)
        _SIM_CACHE.move_to_end(key)
        while len(_SIM_CACHE) > _SIM_CACHE_MAX:
            _SIM_CACHE.popitem(last=False)
    return result
