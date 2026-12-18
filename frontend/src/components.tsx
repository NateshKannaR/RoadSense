import {
  Activity, Car, Truck, Bus, Bike,
  AlertTriangle,
  Box,
  ChevronDown,
  CloudSun,
  Crosshair,
  FastForward,
  Focus,
  Gauge,
  Layers3,
  Map,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipBack,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { decimal } from "./api";
import { frameAt, usePlayback } from "./playback";
import Twin from "./Twin";
import SurveyInset from "./SurveyInset";
import {
  defaultLayers,
  weatherNames,
  type Analysis,
  type CameraMode,
  type Diagnostic,
  type Layers,
  type Road,
  type Scenario,
  type SimEvent,
  type Simulation,
  type VehicleClass,
  type Weather,
} from "./types";

export const cameraModes: CameraMode[] = [
  "Cinematic",
  "Orbit",
  "Survey flyover",
  "Drone",
  "Satellite overhead",
  "Bird’s-eye",
  "Driver",
  "Motorcycle",
  "Roadside sensor",
  "Free camera",
  "Follow vehicle",
];
const layerLabels: Record<keyof Layers, string> = {
  risk: "Road risk heatmap",
  contours: "Terrain contours",
  trajectories: "Vehicle trajectories",
  stopping: "Stopping envelopes",
  visibility: "Visibility estimates",
  occlusion: "Occlusion regions",
  coverage: "Sensor coverage",
  communications: "Communication link",
  conflicts: "Conflict locations",
  interventions: "Treatment locations",
};

export function Panel({
  title,
  icon,
  children,
  action,
  className = "",
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="panel-head">
        <div>
          {icon}
          <h2>{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div className="error-banner" role="alert">
      <AlertTriangle size={17} />
      <span>{message}</span>
      {onDismiss && (
        <button
          className="icon bare"
          aria-label="Dismiss error"
          onClick={onDismiss}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export function RadialArc({
  value,
  max = 100,
  tone = "cyan",
  size = 44,
}: {
  value: number | null | undefined;
  max?: number;
  tone?: string;
  size?: number;
}) {
  const pct =
    value == null ? 0 : Math.max(0, Math.min(1, value / Math.max(1, max)));
  const r = (size - 7) / 2;

  const color =
    tone === "red"
      ? "#f43f5e"
      : tone === "amber"
        ? "#f59e0b"
        : tone === "blue"
          ? "#60a5fa"
          : tone === "slate"
            ? "#34d399"
            : "#38bdf8";
  return (
    <svg
      className="radial-arc"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <g transform={`translate(${size / 2} ${size / 2})`}>
        {Array.from({ length: 36 }, (_, i) => (
          <path key={i} d={`M0 -${r} v7`} transform={`rotate(${-135 + i * 270 / 35})`}
            stroke={i < Math.round(pct * 36) ? color : "rgba(148,163,184,.24)"}
            strokeWidth="2.4" />
        ))}
        <g transform={`rotate(${pct * 270 - 135})`} fill={color}>
          <path d={`M-2 0 L0 -${r - 10} L2 0Z`} />
          <circle r="3" />
        </g>
      </g>
    </svg>
  );
}

export function Metric({
  label,
  value,
  unit,
  detail,
  icon,
  tone = "cyan",
  progress,
}: {
  label: string;
  value: string | number;
  unit?: string;
  detail: string;
  icon: ReactNode;
  tone?: string;
  progress?: number;
}) {
  return (
    <section className={"metric panel tone-" + tone}>
      <div className="metric-main">
        <div className="metric-meta">
          <div className="metric-header">
            <span className={"metric-icon " + tone}>{icon}</span>
            <h2>{label}</h2>
          </div>
          <div className={"metric-value " + tone}>
            {value}
            {unit && <small>{unit}</small>}
          </div>
          <p>{detail}</p>
        </div>
        {progress !== undefined && (
          <div className="metric-ring-wrap">
            <RadialArc value={progress} max={100} tone={tone} size={64} />
          </div>
        )}
      </div>
    </section>
  );
}

export function PlaybackClock() {
  useEffect(() => {
    let handle = 0,
      last = 0;
    function tick(now: number) {
      const state = usePlayback.getState();
      if (last && state.playing) {
        const time = Math.min(
          40,
          state.time + Math.min(0.08, (now - last) / 1000) * state.speed,
        );
        state.setTime(time);
        if (time === 40) state.setPlaying(false);
      }
      last = now;
      handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, []);
  return null;
}

export function TimeControls({
  events = [],
  compact = false,
}: {
  events?: SimEvent[];
  compact?: boolean;
}) {
  const { time, playing, speed, setTime, setPlaying, setSpeed } = usePlayback();
  const display = (s: number) =>
    [
      Math.floor(s / 60)
        .toString()
        .padStart(2, "0"),
      (s % 60).toFixed(1).padStart(4, "0"),
    ].join(":");
  return (
    <div className={"time-controls" + (compact ? " compact" : "")}>
      <div className="transport">
        <button
          className="icon bare"
          aria-label="Restart replay"
          onClick={() => setTime(0)}
        >
          <SkipBack size={16} />
        </button>
        <button
          className="play"
          aria-label={playing ? "Pause simulation" : "Play simulation"}
          onClick={() => {
            if (time >= 40) setTime(0);
            setPlaying(!playing);
          }}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </button>
        <button
          className="icon bare"
          aria-label="Jump to next event"
          onClick={() =>
            setTime(
              events.find((event) => event.time > time + 0.15)?.time ??
                Math.min(40, time + 5),
            )
          }
        >
          <FastForward size={16} />
        </button>
      </div>
      <output className="time-readout tabular-nums">
        {display(time)}
        <span> / 00:40.0</span>
      </output>
      <div className="slider-wrap">
        <input
          aria-label="Replay time"
          type="range"
          min="0"
          max="40"
          step=".1"
          value={time}
          style={{
            background:
              "linear-gradient(to right, #58cde9 " +
              time * 2.5 +
              "%, #344253 " +
              time * 2.5 +
              "%)",
          }}
          onChange={(e) => setTime(Number(e.currentTarget.value))}
        />
        <div className="event-pips" aria-hidden="true">
          {events
            .filter(
              (e) =>
                e.type === "collision" ||
                e.type === "conflict" ||
                e.type === "warning",
            )
            .map((e, i) => (
              <i
                className={e.type}
                key={i}
                style={{ left: e.time * 2.5 + "%" }}
              />
            ))}
        </div>
      </div>
      <select
        aria-label="Playback speed"
        className="speed-control"
        value={speed}
        onChange={(e) => setSpeed(Number(e.currentTarget.value))}
      >
        {[0.1, 0.25, 0.5, 1, 2, 4].map((n) => (
          <option key={n} value={n}>
            {n}×
          </option>
        ))}
      </select>
    </div>
  );
}

export function Stage({
  road,
  simulation,
  analysis,
  scenario,
  variant = "baseline",
  compact = false,
  title = "Digital Twin",
  focusChainage,
  onClearFocus,
  inspectedVehicle: controlledInspect,
  onInspectVehicle,
  onWeatherChange,
}: {
  road: Road;
  simulation?: Simulation;
  analysis?: Analysis;
  scenario: Scenario;
  variant?: string;
  compact?: boolean;
  title?: string;
  focusChainage?: number | null;
  onClearFocus?: () => void;
  inspectedVehicle?: string;
  onInspectVehicle?: (id: string) => void;
  onWeatherChange?: (weather: Weather) => void;
}) {
  const [mode, setMode] = useState<CameraMode>("Cinematic");
  const [layers, setLayers] = useState<Layers>(() =>
    variant === "ghost"
      ? {
          ...defaultLayers,
          coverage: true,
          communications: true,
          occlusion: true,
        }
      : defaultLayers,
  );
  const [flat, setFlat] = useState(false);
  const [quality, setQuality] = useState<"low" | "medium" | "high" | "auto">(
    compact ? "low" : "high",
  );
  const [menu, setMenu] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState("");
  const [localInspect, setLocalInspect] = useState("");
  const inspected = controlledInspect ?? localInspect;
  const setInspected = (id: string) => {
    const next = inspected === id ? "" : id;
    setLocalInspect(next);
    onInspectVehicle?.(next);
  };
  const time = usePlayback((state) => state.time);
  const frame = frameAt(simulation, time);
  const inspectedMeta = simulation?.vehicles.find((v) => v.id === inspected);
  const inspectedState = frame?.vehicles.find((v) => v.id === inspected);

  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExpanded(false);
        setMenu(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const activeCount = Object.values(layers).filter(Boolean).length;
  const startFlyover = () => {
    const playback = usePlayback.getState();
    setMode("Survey flyover");
    setFlat(false);
    playback.setTime(0);
    playback.setPlaying(true);
  };
  const cycleQuality = () => {
    const order: ("high" | "medium" | "low" | "auto")[] = [
      "high",
      "medium",
      "low",
      "auto",
    ];
    setQuality(order[(order.indexOf(quality) + 1) % order.length]);
  };
  return (
    <section
      ref={section}
      className={`panel stage ${compact ? "stage-compact" : ""} ${expanded ? "stage-expanded" : ""}`}
    >
      <div className="panel-head stage-head">
        <div>
          <Box size={17} />
          <h2>{title}</h2>
          {!compact && <span className="head-separator" />}
          {!compact && (
            <span className="stage-caption">
              Corridor simulation · click any vehicle to inspect
            </span>
          )}
        </div>
        <div className="stage-actions">
          <label className="select-camera">
            <Focus size={15} />
            <select
              aria-label="Camera mode"
              value={mode}
              onChange={(e) => setMode(e.currentTarget.value as CameraMode)}
            >
              {cameraModes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
          <button
            className={"icon " + (menu ? "active" : "")}
            aria-label="Visual layers"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Layers3 size={16} />
          </button>
          <button
            className="icon fullscreen"
            aria-label={expanded ? "Exit expanded view" : "Expand digital twin"}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
      </div>
      <div className="scene">
        <Twin
          road={road}
          simulation={simulation}
          analysis={analysis}
          mode={mode}
          layers={layers}
          is2D={flat}
          quality={quality}
          selected={selected}
          inspectedVehicle={inspected}
          onInspectVehicle={setInspected}
          focusChainage={focusChainage}
          obstacle={scenario.obstacle}
          sensorRange={scenario.sensor_range}
        />
        <div className="scene-top select-none">
          <div className="hud-cluster">
            <div className="scene-tag live-tag">
              <span className="status-dot" />
              {flat ? "2D TOPO" : "3D DIGITAL TWIN"}
            </div>
            {!compact && (
              <div className="hud-pills" role="group" aria-label="Quick camera presets">
                {(["Cinematic", "Orbit", "Driver", "Drone", "Satellite overhead", "Roadside sensor"] as CameraMode[]).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={"hud-pill" + (mode === preset ? " active" : "")}
                      onClick={() => setMode(preset)}
                    >
                      {preset === "Satellite overhead"
                        ? "Sat"
                        : preset === "Roadside sensor"
                          ? "V2I"
                          : preset}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
          <div className="hud-cluster">
            {!compact && onWeatherChange ? (
              <div className="hud-pills" role="group" aria-label="Quick weather conditions">
                {(["day", "rain", "fog", "night"] as Weather[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={"hud-pill" + (scenario.weather === w ? " active" : "")}
                    onClick={() => onWeatherChange(w)}
                  >
                    {w[0].toUpperCase() + w.slice(1)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="scene-tag">
                <CloudSun size={13} />
                {weatherNames[simulation?.weather || scenario.weather]}
              </div>
            )}
            {focusChainage != null && (
              <button
                type="button"
                className="scene-tag focus-tag"
                onClick={onClearFocus}
                title="Reset camera focus to road focal point"
              >
                Focus {Math.round(focusChainage)} m ×
              </button>
            )}
          </div>
        </div>
        {inspectedMeta && inspectedState && !compact && (
          <div className="vehicle-hud" role="status">
            <div className="vehicle-hud-head">
              <strong>
                {inspectedMeta.id} · {inspectedMeta.kind}
              </strong>
              <button
                type="button"
                className="icon bare"
                aria-label="Close vehicle inspector"
                onClick={() => setInspected("")}
              >
                <X size={13} />
              </button>
            </div>
            <div className="vehicle-hud-grid">
              <span>
                Speed<b>{decimal(inspectedState.v * 3.6, 1)} km/h</b>
              </span>
              <span>
                Chainage<b>{decimal(inspectedState.s, 1)} m</b>
              </span>
              <span>
                Reaction<b>{decimal(inspectedState.react ?? 0, 1)} m</b>
              </span>
              <span>
                Stopping<b>{decimal(inspectedState.stop, 1)} m</b>
              </span>
            </div>
            <small>
              {inspectedState.brake ? "Braking active" : "Cruising / free-flow"} ·
              Reaction zone (amber) + Stopping zone (cyan)
            </small>
          </div>
        )}
        {!compact && !flat && (
          <>
            <button
              className="survey-flyover"
              type="button"
              onClick={startFlyover}
            >
              <Play size={13} fill="currentColor" /> Survey flyover
            </button>
            <SurveyInset
              road={road}
              simulation={simulation}
              onOverhead={() => setMode("Bird’s-eye")}
            />
          </>
        )}
        {menu && (
          <div className="layer-menu">
            <div className="menu-title">
              Visual layers <span>{activeCount} active</span>
            </div>
            {(Object.keys(layerLabels) as (keyof Layers)[]).map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={layers[id]}
                  onChange={(e) =>
                    setLayers({ ...layers, [id]: e.currentTarget.checked })
                  }
                />
                {layerLabels[id]}
              </label>
            ))}
            <div className="layer-footer">
              <button className="button small" onClick={() => setFlat(!flat)}>
                <Map size={14} />
                {flat ? "3D view" : "2D view"}
              </button>
              <button className="button small" onClick={cycleQuality}>
                {quality[0].toUpperCase() + quality.slice(1)} quality
              </button>
            </div>
          </div>
        )}
        {mode === "Follow vehicle" && (
          <select
            className="follow-select"
            aria-label="Vehicle to follow"
            value={selected}
            onChange={(e) => setSelected(e.currentTarget.value)}
          >
            <option value="">Lead vehicle</option>
            {simulation?.vehicles.map((v) => (
              <option value={v.id} key={v.id}>
                {v.id} · {v.kind}
              </option>
            ))}
          </select>
        )}
        {!compact && (
          <div className="hud-quick-layers" role="group" aria-label="Quick overlays">
            {(
              [
                ["risk", "Heatmap"],
                ["stopping", "Braking"],
                ["visibility", "Sight Cone"],
                ["contours", "Contours"],
                ["coverage", "V2I Zone"],
              ] as [keyof Layers, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={"hud-pill" + (layers[key] ? " active" : "")}
                onClick={() => setLayers({ ...layers, [key]: !layers[key] })}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={"hud-pill" + (flat ? " active" : "")}
              onClick={() => setFlat(!flat)}
            >
              {flat ? "3D" : "2D"}
            </button>
          </div>
        )}
        <div className="scene-bottom">
          <div className="scene-label">
            <Crosshair size={15} />
            <div>
              <strong>{road.name}</strong>
              <small>{road.source}</small>
            </div>
          </div>
          <div className="scene-legend">
            {layers.risk && (
              <span>
                <i className="amber-dot" />
                Risk heatmap
              </span>
            )}
            {layers.interventions && !!simulation?.interventions.length && (
              <span>
                <i />
                Treatment
              </span>
            )}
          </div>
        </div>
      </div>
      {!compact && <TimeControls events={simulation?.events} />}
    </section>
  );
}

export function Telemetry({
  simulation,
  scenario,
  inspectedVehicle,
  onInspectVehicle,
}: {
  simulation?: Simulation;
  scenario: Scenario;
  inspectedVehicle?: string;
  onInspectVehicle?: (id: string) => void;
}) {
  const time = usePlayback((state) => state.time);
  const frame = frameAt(simulation, time);
  return (
    <Panel
      title="Live Telemetry"
      icon={<Activity size={16} />}
      action={
        <span className="micro-status">
          <i /> SIMULATED
        </span>
      }
    >
      <div className="telemetry-summary">
        <div>
          <span>Active vehicles</span>
          <strong>
            {frame?.vehicles.filter((v) => !v.exited).length ?? "—"}
          </strong>
        </div>
        <div>
          <span>Simulation seed</span>
          <strong>{scenario.seed}</strong>
        </div>
      </div>
      <div className="vehicle-table">
        {simulation?.vehicles.map((v) => {
          const state = frame?.vehicles.find((item) => item.id === v.id);
          const isSel = inspectedVehicle === v.id;
          const VehicleIcon = v.kind.toLowerCase() === "truck" ? Truck : v.kind.toLowerCase() === "bus" ? Bus : v.kind.toLowerCase() === "motorcycle" ? Bike : Car;
          const speedKmh = state?.exited ? 0 : (state?.v ?? 0) * 3.6;
          const pct = Math.min(100, Math.round((speedKmh / 80) * 100));
          return (
            <button
              type="button"
              className={"vehicle-row" + (isSel ? " inspected" : "")}
              key={v.id}
              onClick={() => onInspectVehicle?.(v.id)}
            >
              <span className="vehicle-symbol" style={{ color: v.color }}><VehicleIcon size={19} /></span>
              <span className="vehicle-info-col">
                <strong>{v.kind}</strong>
                <small>
                  {v.id} · {v.direction === 1 ? "Outbound" : "Inbound"}
                </small>
                <span className="speed-bar-track" aria-hidden="true">
                  <span
                    className={"speed-bar-fill" + (state?.brake ? " braking" : "")}
                    style={{ width: `${pct}%`, background: state?.brake ? "#f43f5e" : v.color }}
                  />
                </span>
              </span>
              <div className="vehicle-speed-col">
                <strong>{state?.exited ? "—" : decimal(speedKmh, 0)}</strong>
                <small className={state?.brake ? "brake-tag" : ""}>
                  {state?.brake ? "BRAKE" : "km/h"}
                </small>
              </div>
            </button>
          );
        }) || <Empty>Loading vehicle telemetry…</Empty>}
      </div>
    </Panel>
  );
}

export function Hazards({
  analysis,
  onOpen,
}: {
  analysis?: Analysis;
  onOpen: (diagnostic?: Diagnostic) => void;
}) {
  const diagnostics = analysis?.diagnostics || [];
  const visible = [...diagnostics]
    .sort(
      (a, b) =>
        ["critical", "high", "moderate"].indexOf(a.severity) -
        ["critical", "high", "moderate"].indexOf(b.severity),
    )
    .slice(0, 4);
  return (
    <Panel
      title="Road Diagnostics"
      icon={<TriangleAlert size={16} />}
      action={<span className="count-chip">{diagnostics.length}</span>}
    >
      <div className="hazard-list">
        {visible.map((item) => (
          <button
            className="hazard-row"
            key={item.id}
            onClick={() => onOpen(item)}
          >
            <span className={"hazard-icon " + item.severity}>
              <AlertTriangle size={14} />
            </span>
            <span>
              <strong>{item.title}</strong>
              <small>
                {item.code} · {Math.round(item.segment)} m
              </small>
            </span>
            <i className={"severity-dot " + item.severity} />
          </button>
        ))}
        {!visible.length && (
          <Empty>
            {analysis
              ? "No screening thresholds triggered."
              : "Calculating road diagnostics…"}
          </Empty>
        )}
      </div>
      <button className="panel-link" onClick={() => onOpen()}>
        Open Road DNA & Compiler <ChevronDown size={13} className="link-arrow" />
      </button>
    </Panel>
  );
}

export function EventTimeline({
  events,
  onReplay,
}: {
  events: SimEvent[];
  onReplay?: () => void;
}) {
  const setTime = usePlayback((state) => state.setTime),
    setPlaying = usePlayback((state) => state.setPlaying);
  return (
    <Panel
      title="Event Timeline"
      icon={<Activity size={16} />}
      action={
        onReplay && (
          <button className="button small" onClick={onReplay}>
            <RotateCcw size={14} /> RoadPatch Replay
          </button>
        )
      }
    >
      <div className="timeline-list">
        {events.length ? (
          events.map((event, i) => (
            <button
              key={i}
              className="event-row"
              onClick={() => {
                setTime(event.time);
                setPlaying(false);
              }}
            >
              <span className="event-time">{event.time.toFixed(1)} s</span>
              <i className={event.type} />
              <span>{event.message}</span>
              <small>{event.type}</small>
            </button>
          ))
        ) : (
          <Empty>No flagged events in this run.</Empty>
        )}
      </div>
    </Panel>
  );
}

export function ScenarioControls({
  scenario,
  onChange,
  advanced = false,
}: {
  scenario: Scenario;
  onChange: (changes: Partial<Scenario>) => void;
  advanced?: boolean;
}) {
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>("car");
  const dynamics = scenario.vehicle_dynamics[vehicleClass];
  const vehicleParam = (
    key: "acceleration" | "braking_efficiency",
    value: string,
  ) =>
    onChange({
      vehicle_dynamics: {
        ...scenario.vehicle_dynamics,
        [vehicleClass]: {
          ...dynamics,
          [key]: value === "" ? undefined : Number(value),
        },
      },
    });
  return (
    <div className="form-grid">
      <label>
        Environment
        <select
          value={scenario.weather}
          onChange={(e) =>
            onChange({ weather: e.currentTarget.value as Weather })
          }
        >
          {Object.entries(weatherNames).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Traffic mix
        <select
          value={scenario.traffic}
          onChange={(e) =>
            onChange({ traffic: e.currentTarget.value as Scenario["traffic"] })
          }
        >
          <option value="light">Light · two vehicles</option>
          <option value="mixed">Mixed traffic</option>
          <option value="high">High density</option>
          <option value="cars">Passenger cars</option>
        </select>
      </label>
      <label>
        Random seed
        <input
          type="number"
          min="0"
          max="2147483647"
          value={scenario.seed}
          onChange={(e) =>
            onChange({
              seed: Math.max(
                0,
                Math.min(2147483647, Number(e.currentTarget.value) || 0),
              ),
            })
          }
        />
      </label>
      {advanced && (
        <>
          <label>
            Approach speed (km/h)
            <input
              type="number"
              min="5"
              max="140"
              value={scenario.speed ?? ""}
              placeholder="Corridor default"
              onChange={(e) =>
                onChange({
                  speed:
                    e.currentTarget.value === ""
                      ? null
                      : Number(e.currentTarget.value),
                })
              }
            />
          </label>
          <label>
            Driver compliance
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={scenario.compliance}
              onChange={(e) =>
                onChange({ compliance: Number(e.currentTarget.value) })
              }
            />
            <small>{(scenario.compliance * 100).toFixed(0)}%</small>
          </label>
          <label>
            Mean reaction time (s)
            <input
              type="number"
              min=".35"
              max="4"
              step=".05"
              value={scenario.reaction_mean}
              onChange={(e) =>
                onChange({ reaction_mean: Number(e.currentTarget.value) })
              }
            />
          </label>
          <label>
            Reaction spread (s)
            <input
              type="number"
              min="0"
              max="1.5"
              step=".05"
              value={scenario.reaction_sd}
              onChange={(e) =>
                onChange({ reaction_sd: Number(e.currentTarget.value) })
              }
            />
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={scenario.obstacle}
              onChange={(e) => onChange({ obstacle: e.currentTarget.checked })}
            />{" "}
            Unexpected obstacle
          </label>
          <details className="wide vehicle-dynamics">
            <summary>Vehicle dynamics overrides</summary>
            <div className="form-grid">
              <label>
                Vehicle class
                <select
                  value={vehicleClass}
                  onChange={(e) =>
                    setVehicleClass(e.currentTarget.value as VehicleClass)
                  }
                >
                  {[
                    "motorcycle",
                    "scooter",
                    "car",
                    "bus",
                    "truck",
                    "auto-rickshaw",
                    "bicycle",
                  ].map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </select>
              </label>
              <label>
                Acceleration (m/s²)
                <input
                  type="number"
                  min=".1"
                  max="8"
                  step=".05"
                  placeholder="Class default"
                  value={dynamics?.acceleration ?? ""}
                  onChange={(e) =>
                    vehicleParam("acceleration", e.currentTarget.value)
                  }
                />
              </label>
              <label>
                Braking efficiency
                <input
                  type="number"
                  min=".05"
                  max="1"
                  step=".01"
                  placeholder="Class default"
                  value={dynamics?.braking_efficiency ?? ""}
                  onChange={(e) =>
                    vehicleParam("braking_efficiency", e.currentTarget.value)
                  }
                />
              </label>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

export function MissionMetrics({
  analysis,
  road,
}: {
  analysis?: Analysis;
  road?: Road;
}) {
  const dna = analysis?.road_dna;
  const critical = analysis?.diagnostics.filter(
    (d) => d.severity === "critical",
  ).length;
  const riskScore = dna?.overall_risk_index;
  const speedRatio = analysis
    ? Math.min(100, (analysis.guidance_kmh / Math.max(1, analysis.approach_kmh)) * 100)
    : undefined;
  const sightRatio = analysis
    ? Math.min(100, (analysis.sight_m / Math.max(1, analysis.stopping_m)) * 100)
    : undefined;
  const completenessPct = road ? Math.round(road.quality.completeness * 100) : undefined;
  return (
    <div className="metrics-grid">
      <Metric
        icon={<AlertTriangle size={17} />}
        tone={dna && dna.overall_risk_index >= 55 ? "red" : "amber"}
        label="Road DNA Risk"
        value={dna ? decimal(dna.overall_risk_index, 0) : "—"}
        unit="/ 100"
        progress={riskScore}
        detail={
          critical == null
            ? "Structural screening"
            : `${analysis?.diagnostics.length ?? 0} defects (${critical} critical)`
        }
      />
      <Metric
        icon={<Gauge size={18} />}
        label="Curve guidance"
        value={decimal(analysis?.guidance_kmh, 0)}
        unit="km/h"
        progress={speedRatio}
        detail={`vs ${decimal(analysis?.approach_kmh, 0)} km/h approach`}
      />
      <Metric
        icon={<Focus size={17} />}
        tone={
          analysis && analysis.sight_m < analysis.stopping_m ? "amber" : "blue"
        }
        label="Sight vs Stopping"
        value={
          analysis
            ? `${decimal(analysis.sight_m, 0)} / ${decimal(analysis.stopping_m, 0)}`
            : "—"
        }
        unit="m"
        progress={sightRatio}
        detail="Sight vs braking distance"
      />
      <Metric
        icon={<Radio size={17} />}
        tone="slate"
        label="Data completeness"
        value={completenessPct != null ? completenessPct + "%" : "—"}
        progress={completenessPct}
        detail={
          road?.quality.missing.length
            ? road.quality.missing.join(", ") + " missing"
            : "All core fields present"
        }
      />
    </div>
  );
}
