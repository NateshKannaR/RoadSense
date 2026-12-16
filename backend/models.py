from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from simulation.interventions import LIBRARY

Weather = Literal["day", "night", "rain", "fog", "slippery"]
VehicleClass = Literal[
    "motorcycle", "scooter", "car", "bus", "truck", "auto-rickshaw", "bicycle"
]
TreatmentCategory = Literal[
    "signage", "delineation", "traffic_calming", "visibility", "cooperative_sensing"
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


class RoadConstraint(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    exclude: bool = False
    must_include: list[str] = Field(default_factory=list, max_length=6)
    max_treatments: int = Field(default=3, ge=0, le=6)
    priority_weight: float = Field(default=1.0, gt=0, le=10.0)


class DistrictOptimise(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    scenario: Scenario = Field(default_factory=Scenario)
    road_ids: list[str] = Field(default_factory=list, max_length=25)
    budget: int = Field(default=420000, ge=0, le=50000000)
    maintenance: int = Field(default=65000, ge=0, le=10000000)
    robustness: float = Field(default=0.4, ge=0, le=1)
    min_corridors_covered: int = Field(default=2, ge=0, le=25)
    preferred_categories: list[TreatmentCategory] = Field(default_factory=list, max_length=5)
    road_constraints: dict[str, RoadConstraint] = Field(default_factory=dict)


class Experiment(Plan):
    runs: Literal[10, 25, 100, 500, 1000] = 100
    weather_modes: list[Weather] = Field(
        default_factory=lambda: ["day", "rain", "night"], min_length=1, max_length=5
    )


class BenchmarkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    scenario: Scenario = Field(default_factory=Scenario)
    plan: list[Intervention] = Field(default_factory=list, max_length=10)
    runs: Literal[10, 25, 50] = 25
    weather_modes: list[Weather] = Field(
        default_factory=lambda: ["day", "rain", "night"], min_length=1, max_length=5
    )


class ImportRoad(BaseModel):
    format: Literal["geojson", "gpx", "csv", "osm"]
    content: str = Field(min_length=1, max_length=2000000)
    name: str = Field(min_length=1, max_length=100)
    width: float | None = Field(default=None, ge=2, le=30)


class LiveRouteImport(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: str = Field(min_length=1, max_length=100)
    start_lon: float = Field(ge=-180, le=180)
    start_lat: float = Field(ge=-90, le=90)
    end_lon: float = Field(ge=-180, le=180)
    end_lat: float = Field(ge=-90, le=90)
    width: float | None = Field(default=None, ge=2, le=30)
    speed_limit: float | None = Field(default=None, ge=5, le=160)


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


class ValidationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    road_id: str = Field(default="valparai", max_length=80)
    weather: Weather = "day"
    source_name: str = Field(default="Field survey sample", max_length=160)
    collection_date: str = Field(default="", max_length=40)
    license: str = Field(default="Operator internal / research use", max_length=120)
    notes: str = Field(default="", max_length=1000)
    observed_speeds_kmh: list[float] = Field(default_factory=list, max_length=5000)
    measured_sight_m: float | None = Field(default=None, gt=0, le=1000)
    surveyed_width_m: float | None = Field(default=None, gt=1, le=35)
    observed_heavy_share_pct: float | None = Field(default=None, ge=0, le=100)
    observed_two_wheeler_share_pct: float | None = Field(default=None, ge=0, le=100)
    published_annual_crashes: float | None = Field(default=None, ge=0, le=10000)
    observation_years: float | None = Field(default=None, gt=0, le=50)

    @field_validator("observed_speeds_kmh")
    @classmethod
    def valid_speeds(cls, value):
        if any(not (1 <= s <= 180) for s in value):
            raise ValueError("Observed speeds must lie within 1–180 km/h.")
        return value


class AutoDesignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    scenario: Scenario = Field(default_factory=Scenario)
    budget: int = Field(default=175000, ge=0, le=10000000)


class CopilotQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    question: str = Field(min_length=2, max_length=500)
    scenario: Scenario = Field(default_factory=Scenario)
    optimisation_id: str | None = Field(default=None, max_length=80)
    experiment_id: str | None = Field(default=None, max_length=80)
    optimisation_summary: dict | None = None
    experiment_summary: dict | None = None
    validation_summary: dict | None = None
