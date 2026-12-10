from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from simulation.interventions import LIBRARY

Weather = Literal["day", "night", "rain", "fog", "slippery"]
VehicleClass = Literal[
    "motorcycle", "scooter", "car", "bus", "truck", "auto-rickshaw", "bicycle"
]


class VehicleDynamics(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    acceleration: float | None = Field(default=None, gt=0, le=8)
    braking_efficiency: float | None = Field(default=None, gt=0, le=1)


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    road_id: str = Field(default="valparai", max_length=80)
    seed: int = Field(default=17, ge=0, le=2147483647)
    weather: Weather = "day"
    traffic: Literal["light", "mixed", "high", "cars"] = "mixed"
    speed: float | None = Field(default=None, ge=5, le=140)
    compliance: float = Field(default=0.79, ge=0, le=1)
    reaction_mean: float = Field(default=1.25, ge=0.35, le=4)
    reaction_sd: float = Field(default=0.30, ge=0, le=1.5)
    sensor_range: float = Field(default=95, ge=10, le=300)
    network_delay: float = Field(default=0.4, ge=0, le=10)
    packet_loss: float = Field(default=0.04, ge=0, le=1)
    sensor_failure: bool = False
    communication_failure: bool = False
    obstacle: bool = False
    vehicle_dynamics: dict[VehicleClass, VehicleDynamics] = Field(default_factory=dict)


class Intervention(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: str
    at: float | None = Field(default=None, ge=0, le=30000)
    cost: int | None = Field(default=None, ge=0, le=10000000)
    maintenance: int | None = Field(default=None, ge=0, le=2000000)
    speed_effect: float | None = Field(default=None, ge=0, le=0.8)
    clearance_gain: float | None = Field(default=None, ge=0, le=12)
    uncertainty: float | None = Field(default=None, ge=0, le=0.4)

    @field_validator("id")
    @classmethod
    def known_id(cls, value):
        if value not in LIBRARY:
            raise ValueError("Unknown intervention.")
        return value


class Plan(BaseModel):
    scenario: Scenario = Field(default_factory=Scenario)
    plan: list[Intervention] = Field(default_factory=list, max_length=10)

    @field_validator("plan")
    @classmethod
    def unique_items(cls, value):
        if len({item.id for item in value}) != len(value):
            raise ValueError("Each intervention type may be placed once.")
        return value


class Optimise(Plan):
    budget: int = Field(default=175000, ge=0, le=10000000)
    maintenance: int = Field(default=28000, ge=0, le=2000000)
    robustness: float = Field(default=0.4, ge=0, le=1)
    use_library_defaults: bool = True


class Experiment(Plan):
    runs: Literal[10, 25, 100, 500, 1000] = 100
    weather_modes: list[Weather] = Field(
        default_factory=lambda: ["day", "rain", "night"], min_length=1, max_length=5
    )


class ImportRoad(BaseModel):
    format: Literal["geojson", "gpx", "csv", "osm"]
    content: str = Field(min_length=1, max_length=2000000)
    name: str = Field(min_length=1, max_length=100)
    width: float | None = Field(default=None, ge=2, le=30)


class ManualRoad(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: str = Field(min_length=1, max_length=100)
    width: float | None = Field(default=None, ge=2, le=30)
    speed_limit: float | None = Field(default=None, ge=5, le=160)
    crossing: bool = False
    points: list[list[float]] = Field(min_length=2, max_length=8000)
    occluders: list[tuple[float, float, Annotated[float, Field(gt=0, le=500)]]] = Field(
        default_factory=list, max_length=40
    )


class ReportLoss(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    baseline_loss: float
    heldout_loss: float
    held_out_seeds: list[int] = Field(max_length=30)


class ReportEvaluation(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    runs: int = Field(ge=1, le=1000)
    mean: float = Field(ge=0)
    low: float | None = None
    high: float | None = None

    @model_validator(mode="after")
    def valid_interval(self):
        if (self.low is None) != (self.high is None):
            raise ValueError("Supply both interval bounds or neither.")
        if self.low is not None and not self.low <= self.mean <= self.high:
            raise ValueError("The interval must contain the mean.")
        return self


class SessionReport(Plan):
    loss: ReportLoss | None = None
    evaluation: ReportEvaluation | None = None
