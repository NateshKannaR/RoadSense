"""Timestamped roadside observations and a conservative advisory state machine (GhostRoad 2.0)."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Observation:
    vehicle_id: str
    s: float
    direction: int
    speed: float
    captured: float
    true_s: float = 0.0
    position_error_m: float = 0.0


@dataclass
class RoadsideNetwork:
    focus: float
    coverage: float = 90
    delay: float = 0.35
    packet_loss: float = 0.04
    stale_after: float = 1.2
    disabled: bool = False
    inbox: list = field(default_factory=list)
    known: dict = field(default_factory=dict)
    packet_log: list = field(default_factory=list)
    stats: dict = field(
        default_factory=lambda: {
            "generated": 0,
            "delivered": 0,
            "dropped": 0,
            "missed_out_of_range": 0,
            "expired_stale": 0,
            "sensor_outage_ticks": 0,
            "conflict_predictions": 0,
            "caution_ticks": 0,
        }
    )
    last_prediction: dict = field(default_factory=dict)

    def tick(self, now, readings, random_source):
        if self.disabled:
            self.stats["sensor_outage_ticks"] += 1
        else:
            for vehicle_id, s, direction, speed in readings:
                upstream = (self.focus - s) * direction
                if 0 <= upstream <= self.coverage:
                    self.stats["generated"] += 1
                    if random_source.random() >= self.packet_loss:
                        pos_err = random_source.gauss(0, 1.25)
                        obs_speed = max(0, speed + random_source.gauss(0, 0.35))
                        reading = Observation(
                            vehicle_id,
                            s + pos_err,
                            direction,
                            obs_speed,
                            now,
                            true_s=s,
                            position_error_m=pos_err,
                        )
                        deliver_at = round(now + self.delay, 3)
                        self.inbox.append((now + self.delay, reading))
                        if len(self.packet_log) < 240:
                            self.packet_log.append(
                                {
                                    "t": round(now, 2),
                                    "deliver_at": deliver_at,
                                    "vehicle_id": vehicle_id,
                                    "direction": direction,
                                    "true_s": round(s, 2),
                                    "observed_s": round(reading.s, 2),
                                    "error_m": round(pos_err, 2),
                                    "speed_kmh": round(obs_speed * 3.6, 1),
                                    "state": "queued" if self.delay > 0 else "delivered",
                                }
                            )
                    else:
                        self.stats["dropped"] += 1
                        if len(self.packet_log) < 240:
                            self.packet_log.append(
                                {
                                    "t": round(now, 2),
                                    "deliver_at": None,
                                    "vehicle_id": vehicle_id,
                                    "direction": direction,
                                    "true_s": round(s, 2),
                                    "observed_s": None,
                                    "error_m": None,
                                    "speed_kmh": None,
                                    "state": "dropped",
                                }
                            )
                else:
                    self.stats["missed_out_of_range"] += 1

        ready = [(time, reading) for time, reading in self.inbox if time <= now]
        self.inbox = [(time, reading) for time, reading in self.inbox if time > now]
        for _, reading in ready:
            current = self.known.get(reading.vehicle_id)
            if current is None or reading.captured > current.captured:
                self.known[reading.vehicle_id] = reading
                self.stats["delivered"] += 1

        next_known = {}
        for key, obs in self.known.items():
            if now - obs.captured <= self.stale_after:
                next_known[key] = obs
            else:
                self.stats["expired_stale"] += 1
        self.known = next_known

        tracks = list(self.known.values())
        self.last_prediction = {
            "t": round(now, 2),
            "status": "CAUTION",
            "active_tracks": len(tracks),
            "in_transit": len(self.inbox),
            "eta_pairs": [],
            "reason": (
                "Sensor unit disabled — conservative caution enforced."
                if self.disabled
                else "Insufficient fresh opposing tracks within prediction horizon."
                if len(tracks) < 2
                else "No converging blind-curve arrival overlap predicted."
            ),
        }
        for left in tracks:
            for right in tracks:
                if left.direction == 1 and right.direction == -1:
                    left_time = (self.focus - left.s) / max(left.speed, 1) - (
                        now - left.captured
                    )
                    right_time = (right.s - self.focus) / max(right.speed, 1) - (
                        now - right.captured
                    )
                    converging = (
                        min(left_time, right_time) > -1
                        and max(left_time, right_time) < 12
                        and abs(left_time - right_time) < 5
                    )
                    self.last_prediction["eta_pairs"].append(
                        {
                            "left": left.vehicle_id,
                            "right": right.vehicle_id,
                            "left_eta_s": round(left_time, 2),
                            "right_eta_s": round(right_time, 2),
                            "delta_s": round(abs(left_time - right_time), 2),
                            "conflict": converging,
                        }
                    )
                    if converging:
                        self.stats["conflict_predictions"] += 1
                        self.last_prediction["status"] = "CONFLICT"
                        self.last_prediction["reason"] = (
                            f"Opposing {left.vehicle_id} (ETA {left_time:.1f}s) & "
                            f"{right.vehicle_id} (ETA {right_time:.1f}s) converge near focus."
                        )
                        return "CONFLICT", tracks
        self.stats["caution_ticks"] += 1
        return "CAUTION", tracks if tracks else []
