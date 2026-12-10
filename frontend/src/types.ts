export type Weather = "day" | "night" | "rain" | "fog" | "slippery";
export type RoadSummary = {
  id: string;
  name: string;
  region: string;
  source: string;
  description: string;
  length: number;
};
export type Segment = {
  s: number;
  x: number;
  y: number;
  z: number;
  curvature: number;
  radius: number | null;
  grade: number | null;
  kind: string;
};
export type Road = RoadSummary & {
  segments: Segment[];
  width: number | null;
  speed_limit: number | null;
  default_speed: number;
  focus: number;
  crossing: boolean;
  occluders: number[][];
  geographic?: number[][];
  elevation_origin: number | null;
  quality: {
    completeness: number;
    missing: string[];
    surveyed: boolean;
    simple_alignment: boolean;
  };
};
export type Diagnostic = {
  id: string;
  code: string;
  title: string;
  severity: "critical" | "high" | "moderate";
  segment: number;
  measurements: Record<string, number | null>;
  methodology: string;
  confidence: string;
  consequences: string;
  interventions: string[];
  uncertainty: string;
  limitations: string;
};
export type Analysis = {
  diagnostics: Diagnostic[];
  focus_m: number;
  sight_m: number;
  stopping_m: number;
  guidance_kmh: number;
  approach_kmh: number;
};
export type Intervention = {
  id: string;
  at?: number;
  cost?: number;
  maintenance?: number;
  speed_effect?: number;
  uncertainty?: number;
  clearance_gain?: number;
};
export type Treatment = Required<Intervention> & {
  name: string;
  condition: string;
  constraint: string;
  disadvantage: string;
  evidence: string;
  source_url: string;
};
export type VehicleClass =
  | "motorcycle"
  | "scooter"
  | "car"
  | "bus"
  | "truck"
  | "auto-rickshaw"
  | "bicycle";
export type Scenario = {
  road_id: string;
  seed: number;
  weather: Weather;
  traffic: "light" | "mixed" | "high" | "cars";
  speed: number | null;
  compliance: number;
  reaction_mean: number;
  reaction_sd: number;
  sensor_range: number;
  network_delay: number;
  packet_loss: number;
  sensor_failure: boolean;
  communication_failure: boolean;
  obstacle: boolean;
  vehicle_dynamics: Partial<
    Record<VehicleClass, { acceleration?: number; braking_efficiency?: number }>
  >;
};
export const initialScenario: Scenario = {
  road_id: "valparai",
  seed: 17,
  weather: "day",
  traffic: "mixed",
  speed: null,
  compliance: 0.79,
  reaction_mean: 1.25,
  reaction_sd: 0.3,
  sensor_range: 95,
  network_delay: 0.4,
  packet_loss: 0.04,
  sensor_failure: false,
  communication_failure: false,
  obstacle: false,
  vehicle_dynamics: {},
};
export type Vehicle = {
  id: string;
  kind: string;
  color: string;
  direction: number;
};
export type VehicleState = {
  id: string;
  s: number;
  v: number;
  l: number;
  stop: number;
  brake: boolean;
  exited: boolean;
};
export type Frame = {
  t: number;
  status: "OFFLINE" | "CAUTION" | "CONFLICT";
  tracks: number;
  advisory_kmh?: number | null;
  vehicles: VehicleState[];
};
export type SimEvent = {
  time: number;
  type: "collision" | "conflict" | "braking" | "warning" | "network";
  message: string;
  s?: number;
  vehicle?: string;
};
export type Metrics = Record<string, number | null> & {
  collisions: number;
  conflicts: number;
  speed_compliance: number;
  travel_time: number;
  stopping_margin: number;
  min_separation: number | null;
};
export type Simulation = {
  id: string;
  seed: number;
  duration: number;
  weather: Weather;
  metrics: Metrics;
  vehicles: Vehicle[];
  frames: Frame[];
  events: SimEvent[];
  interventions: Treatment[];
};
export type PlanResult = {
  plan: Treatment[];
  cost: number;
  budget: number;
  maintenance_cap: number;
  maintenance: number;
  status: string;
  baseline_loss: number | null;
  heldout_loss: number | null;
  training_loss?: number;
  greedy_loss?: number;
  benefit_per_rupee?: number | null;
  training_seeds: number[];
  held_out_seeds: number[];
  frontier: { cost: number; loss: number; items: string[] }[];
  sensitivity: { budget: number; cost: number; loss: number }[];
  explanations: {
    id: string;
    name: string;
    selected: boolean;
    reason: string;
    cost: number;
  }[];
};
export type Interval = {
  mean: number | null;
  low: number | null;
  high: number | null;
  n: number;
};
export type Capabilities = { saved_runs: boolean; max_experiment_runs: number };
export type Evaluation = {
  samples: Record<string, string | number | null>[];
  runs: number;
  sample_count: number;
  seed_start: number;
  weather_modes: Weather[];
  summary: Record<string, Record<string, Interval>>;
  paired_deltas: Record<string, Record<string, Interval>>;
  sensitivity: Record<string, Record<string, Record<string, Interval>>>;
  failure_cases: { seed: number; weather: string; collisions: number }[];
  limitations: string;
};
export type Job<T> = {
  id: string;
  status: "queued" | "running" | "complete" | "failed";
  progress?: number;
  result?: T;
  error?: string;
};

export type CameraMode =
  | "Cinematic"
  | "Survey flyover"
  | "Bird’s-eye"
  | "Driver"
  | "Motorcycle"
  | "Roadside sensor"
  | "Free camera"
  | "Follow vehicle";
export type Layers = {
  risk: boolean;
  contours: boolean;
  trajectories: boolean;
  stopping: boolean;
  visibility: boolean;
  occlusion: boolean;
  coverage: boolean;
  communications: boolean;
  conflicts: boolean;
  interventions: boolean;
};
export const defaultLayers: Layers = {
  risk: true,
  contours: false,
  trajectories: false,
  stopping: false,
  visibility: false,
  occlusion: false,
  coverage: false,
  communications: false,
  conflicts: true,
  interventions: true,
};
export const weatherNames: Record<Weather, string> = {
  day: "Daytime",
  night: "Night",
  rain: "Heavy rain",
  fog: "Dense fog",
  slippery: "Slippery surface",
};
