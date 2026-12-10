"""Timestamped roadside observations and a conservative advisory state machine."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Observation:
    vehicle_id: str
    s: float
    direction: int
    speed: float
    captured: float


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

    def tick(self, now, readings, random_source):
        if not self.disabled:
            for vehicle_id, s, direction, speed in readings:
                upstream = (self.focus - s) * direction
                if (
                    0 <= upstream <= self.coverage
                    and random_source.random() >= self.packet_loss
                ):
                    reading = Observation(
                        vehicle_id,
                        s + random_source.gauss(0, 1.25),
                        direction,
                        max(0, speed + random_source.gauss(0, 0.35)),
                        now,
                    )
                    self.inbox.append((now + self.delay, reading))
        ready = [(time, reading) for time, reading in self.inbox if time <= now]
        self.inbox = [(time, reading) for time, reading in self.inbox if time > now]
        for _, reading in ready:
            current = self.known.get(reading.vehicle_id)
            if current is None or reading.captured > current.captured:
                self.known[reading.vehicle_id] = reading
        self.known = {
            key: obs
            for key, obs in self.known.items()
            if now - obs.captured <= self.stale_after
        }
        tracks = list(self.known.values())
        for left in tracks:
            for right in tracks:
                if left.direction == 1 and right.direction == -1:
                    left_time = (self.focus - left.s) / max(left.speed, 1) - (
                        now - left.captured
                    )
                    right_time = (right.s - self.focus) / max(right.speed, 1) - (
                        now - right.captured
                    )
                    if (
                        min(left_time, right_time) > -1
                        and max(left_time, right_time) < 12
                        and abs(left_time - right_time) < 5
                    ):
                        return "CONFLICT", tracks
        return "CAUTION", tracks if tracks else []
