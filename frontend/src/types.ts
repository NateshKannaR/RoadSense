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
  affected_chainages?: number[];
  measurements: Record<string, number | null>;
  methodology: string;
  missing_data?: string[];
  confidence: string;
  consequences: string;
  interventions: string[];
  recommended_investigation?: string;
  uncertainty: string;
  limitations: string;
};
export type RoadDNAAxis = {
  key: string;
  label: string;
  score: number;
  status: "low" | "moderate" | "high" | "critical";
  value_label: string;
  missing_data: string[];
  confidence: string;
  methodology: string;
};
export type SegmentRiskPoint = {
  s: number;
  x: number;
  y: number;
  z: number;
  curvature: number;
  radius: number | null;
  grade_pct: number | null;
  sight_m: number;
  stopping_m: number;
  margin_m: number;
  guidance_kmh: number;
  risk_score: number;
  risk_tier: "low" | "moderate" | "high" | "critical";
};
export type RoadDNA = {
  road_id: string;
  overall_risk_index: number;
  risk_tier: "low" | "moderate" | "high" | "critical";
  provenance_type: "synthetic" | "surveyed" | "public_map_or_user_import";
  surveyed: boolean;
  completeness: number;
  missing_data: string[];
  assumptions: Record<string, string | number | null>;
  axes: RoadDNAAxis[];
  segment_profile: SegmentRiskPoint[];
  recommended_investigations: string[];
  disclaimer: string;
};
export type Analysis = {
  diagnostics: Diagnostic[];
  focus_m: number;
  sight_m: number;
  stopping_m: number;
  guidance_kmh: number;
  approach_kmh: number;
  road_dna?: RoadDNA;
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
  category?: string;
  affected_parameters?: string[];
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
  reaction?: number;
};
export type VehicleState = {
  id: string;
  s: number;
  v: number;
  l: number;
  stop: number;
  react?: number;
  brake: boolean;
  exited: boolean;
};
export type GhostPrediction = {
  t: number;
  status: "CAUTION" | "CONFLICT";
  active_tracks: number;
  in_transit: number;
  reason: string;
  eta_pairs: {
    left: string;
    right: string;
    left_eta_s: number;
    right_eta_s: number;
    delta_s: number;
    conflict: boolean;
  }[];
};
export type Frame = {
  t: number;
  status: "OFFLINE" | "CAUTION" | "CONFLICT";
  tracks: number;
  advisory_kmh?: number | null;
  min_pair_sep?: number | null;
  prediction?: GhostPrediction;
  track_ids?: string[];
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
  dangerous_encounters?: number;
  speed_compliance: number;
  travel_time: number;
  stopping_margin: number;
  min_separation: number | null;
};
export type GhostPacket = {
  t: number;
  deliver_at: number | null;
  vehicle_id: string;
  direction: number;
  true_s: number;
  observed_s: number | null;
  error_m: number | null;
  speed_kmh: number | null;
  state: "queued" | "delivered" | "dropped";
};
export type GhostTelemetry = {
  stats: Record<string, number>;
  packets: GhostPacket[];
  network_center_m: number;
  coverage_m: number;
  delay_s: number;
  packet_loss: number;
  stale_after_s: number;
  disabled: boolean;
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
  encounters?: {
    pair: string;
    kind_a: string;
    kind_b: string;
    outcome: "contact" | "conflict";
    time: number;
    s: number;
    separation_m: number;
  }[];
  ghost_telemetry?: GhostTelemetry;
};
export type CounterfactualResult = {
  seed: number;
  weather: Weather;
  road_id: string;
  baseline: Simulation;
  treatment: Simulation;
  pair_changes: {
    pair: string;
    baseline_outcome: string;
    treatment_outcome: string;
    baseline_time_s: number | null;
    treatment_time_s: number | null;
    transition: string;
  }[];
  timeline: {
    t: number;
    baseline_mean_kmh: number;
    treatment_mean_kmh: number;
    baseline_max_stop_m: number;
    treatment_max_stop_m: number;
    baseline_min_sep_m: number | null;
    treatment_min_sep_m: number | null;
  }[];
  note: string;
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
  frontier: { cost: number; maintenance?: number; loss: number; items: string[] }[];
  alternatives?: {
    items: string[];
    ids: string[];
    cost: number;
    maintenance: number;
    training_loss: number;
    is_selected: boolean;
    is_greedy: boolean;
  }[];
  individual_strategies?: {
    id: string;
    name: string;
    cost: number;
    maintenance: number;
    feasible: boolean;
    training_loss: number;
    benefit: number;
  }[];
  sensitivity: { budget: number; cost: number; loss: number }[];
  explanations: {
    id: string;
    name: string;
    selected: boolean;
    reason: string;
    cost: number;
    maintenance?: number;
  }[];
  optimality_note?: string;
};
export type DistrictCorridor = {
  id: string;
  name: string;
  region: string;
  description: string;
  source: string;
  provenance_type: "synthetic" | "surveyed" | "public_map_or_user_import";
  surveyed: boolean;
  length_m: number;
  width_m: number | null;
  speed_limit_kmh: number | null;
  has_elevation: boolean;
  crossing: boolean;
  occluders_count: number;
  completeness: number;
  missing_data: string[];
  min_radius_m: number | null;
  max_grade_pct: number | null;
  sight_m: number;
  stopping_m: number;
  stopping_margin_m: number;
  guidance_kmh: number;
  approach_kmh: number;
  overall_risk_index: number;
  risk_tier: "low" | "moderate" | "high" | "critical";
  priority_score: number;
  priority_rank: number;
  diagnostic_count: number;
  critical_count: number;
  high_count: number;
  top_codes: string[];
  recommended_treatments: string[];
  preview: number[][];
  geographic?: number[][] | null;
};
export type DistrictNetwork = {
  weather: Weather;
  corridor_count: number;
  total_length_km: number;
  synthetic_count: number;
  imported_count: number;
  corridors: DistrictCorridor[];
  disclaimer: string;
};
export type DistrictOptimiseResult = {
  feasible: boolean;
  status: string;
  budget: number;
  maintenance_cap: number;
  cost: number;
  maintenance: number;
  corridors_covered: number;
  total_corridors: number;
  baseline_loss: number;
  modelled_loss: number;
  heldout_baseline_loss: number;
  heldout_plan_loss: number;
  greedy_loss: number;
  assignments: {
    road_id: string;
    road_name: string;
    treatments: { id: string; name: string; at: number; cost: number; maintenance: number }[];
    cost: number;
    maintenance: number;
    baseline_loss: number;
    plan_loss: number;
    loss_reduction: number;
  }[];
  rejected: {
    road_id: string;
    road_name: string;
    treatment_id: string | null;
    treatment_name?: string;
    cost?: number;
    reason: string;
  }[];
  frontier: { cost: number; maintenance: number; loss: number; corridors_covered: number; summary: string }[];
  alternatives: {
    cost: number;
    maintenance: number;
    loss: number;
    corridors_covered: number;
    is_selected: boolean;
    assignments: { road_id: string; road_name: string; treatments: string[] }[];
  }[];
  individual_strategies: {
    strategy: string;
    cost: number;
    maintenance: number;
    loss: number | null;
    feasible: boolean;
  }[];
  optimality_note: string;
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
  encounter_transitions?: Record<string, Record<string, number>>;
  weight_sensitivity?: Record<string, Record<string, number>>;
  vehicle_class_summary?: Record<
    string,
    Record<
      string,
      {
        vehicles_observed: number;
        mean_max_speed_kmh: number | null;
        mean_min_margin_m: number | null;
        contacts_per_vehicle: number;
        conflicts_per_vehicle: number;
      }
    >
  >;
  interaction_matrix?: {
    a: string;
    b: string;
    a_id: string;
    b_id: string;
    pair_loss: number;
    interaction_residual: number;
    interpretation: string;
  }[];
  failure_cases: { seed: number; weather: string; collisions: number }[];
  limitations: string;
};
export type BenchmarkResult = {
  runs_per_corridor: number;
  weather_modes: Weather[];
  corridors: {
    road_id: string;
    road_name: string;
    region: string;
    source: string;
    runs: number;
    baseline_contacts: number;
    plan_contacts: number;
    contact_delta: number;
    contact_ci: [number | null, number | null];
    baseline_conflicts: number;
    plan_conflicts: number;
    conflict_delta: number;
    dangerous_encounters_delta: number;
    baseline_loss: number;
    plan_loss: number;
    transitions: Record<string, number>;
  }[];
};
export type ValidationResult = {
  road_id: string;
  road_name: string;
  weather: Weather;
  provenance: {
    source_name: string;
    collection_date: string;
    license: string;
    notes: string;
  };
  speed_comparison: {
    sample_count: number;
    observed_mean_kmh: number;
    observed_p85_kmh: number;
    model_mean_kmh: number;
    model_p85_kmh: number;
    guidance_kmh: number;
    mean_bias_kmh: number;
    mae_kmh: number;
    rmse_kmh: number;
  } | null;
  sight_comparison: {
    measured_sight_m: number;
    model_sight_m: number;
    difference_m: number;
    relative_error_pct: number;
  } | null;
  width_comparison: {
    surveyed_width_m: number;
    model_width_m: number;
    was_assumed: boolean;
    difference_m: number;
  } | null;
  composition_comparison: {
    observed_heavy_pct: number | null;
    model_default_mixed_heavy_pct: number;
    observed_two_wheeler_pct: number | null;
    model_default_mixed_two_wheeler_pct: number;
    note: string;
  } | null;
  crash_comparison: {
    published_annual_crashes: number;
    observation_years: number | null;
    simulated_contacts_per_40s_run: number;
    simulated_conflicts_per_40s_run: number;
    calibration_note: string;
  } | null;
  validation_gap: string;
  model_baseline: {
    approach_kmh: number;
    guidance_kmh: number;
    sight_m: number;
    stopping_m: number;
    sim_mean_speed_kmh: number;
  };
};
export type CopilotResponse = {
  question: string;
  road_id: string;
  mode: string;
  answer: string;
  evidence_points: string[];
  missing_data: string[];
  recommended_actions: string[];
  disclaimer: string;
};
export type JudgeBundle = {
  generated_by: string;
  road_id: string;
  seed: number;
  analysis: Analysis;
  baseline: Simulation;
  counterfactual: Simulation;
  optimisation?: PlanResult;
  evaluation?: Evaluation;
  district: DistrictNetwork;
};
export type Job<T> = {
  id: string;
  status: "queued" | "running" | "complete" | "failed";
  progress?: number;
  result?: T;
  error?: string;
};

export type IrcAuditResult = {
  road_id: string;
  weather: Weather;
  focus_chainage_m: number;
  focus_radius_m: number | null;
  focus_grade_pct: number;
  approach_kmh: number;
  safe_curve_kmh: number;
  available_sight_m: number;
  max_sight_compliant_kmh: number;
  speed_sweep: {
    speed_kmh: number;
    ssd_car_m: number;
    ssd_heavy_m: number;
    available_sight_m: number;
    margin_m: number;
    min_safe_radius_m: number;
    sight_compliant: boolean;
    geometry_compliant: boolean;
  }[];
  weather_matrix: {
    weather: Weather;
    friction: number;
    visibility_cap_m: number;
    available_sight_m: number;
    car_ssd_m: number;
    heavy_ssd_m: number;
    car_margin_m: number;
    heavy_margin_m: number;
  }[];
  note: string;
};

export type AutoDesignResult = {
  road_id: string;
  budget: number;
  plan: Intervention[];
  placed: Simulation["interventions"];
  rationale: {
    id: string;
    name: string;
    at: number;
    cost: number;
    maintenance: number;
    triggered_by: string;
    reason: string;
  }[];
  install_cost: number;
  annual_maintenance: number;
  baseline_metrics: Record<string, number>;
  treated_metrics: Record<string, number>;
  disclaimer: string;
};

export type SensitivitySweepResult = {
  road_id: string;
  seed: number;
  rows: {
    stress_case: string;
    baseline_contacts: number;
    treated_contacts: number;
    baseline_conflicts: number;
    treated_conflicts: number;
    baseline_stop_margin_m: number;
    treated_stop_margin_m: number;
    baseline_min_ttc_s: number | null;
    treated_min_ttc_s: number | null;
    baseline_loss: number;
    treated_loss: number;
  }[];
  note: string;
};

export type CameraMode =
  | "Cinematic"
  | "Orbit"
  | "Survey flyover"
  | "Drone"
  | "Satellite overhead"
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
