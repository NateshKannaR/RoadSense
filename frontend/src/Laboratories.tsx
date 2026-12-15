import {
  Activity,
  Bookmark,
  ChartNoAxesCombined,
  Check,
  CircleAlert,
  ClipboardList,
  Coins,
  Download,
  FileText,
  FlaskConical,
  Globe2,
  ListChecks,
  Play,
  Radio,
  Redo2,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  api,
  apiBlob,
  decimal,
  download,
  downloadCsv,
  INR,
  waitForJob,
} from "./api";
import {
  Empty,
  ErrorBanner,
  EventTimeline,
  Panel,
  Stage,
  TimeControls,
} from "./components";
import { frameAt, usePlayback } from "./playback";
import {
  weatherNames,
  type AutoDesignResult,
  type BenchmarkResult,
  type Capabilities,
  type CounterfactualResult,
  type DistrictOptimiseResult,
  type Evaluation,
  type Intervention,
  type Job,
  type PlanResult,
  type Road,
  type RoadSummary,
  type Scenario,
  type SensitivitySweepResult,
  type Simulation,
  type Treatment,
  type Weather,
} from "./types";

export const packages: Record<
  string,
  { name: string; plan: Intervention[]; mechanism: string }
> = {
  static: {
    name: "Static signage",
    plan: [{ id: "speed-limit" }],
    mechanism:
      "Static signage reduces target approach speed for complying drivers. It changes braking and the time at which opposing vehicles meet.",
  },
  dynamic: {
    name: "Dynamic advisory",
    plan: [{ id: "dynamic" }],
    mechanism:
      "The advisory changes the desired approach speed before the bend, subject to driver compliance and reaction delay.",
  },
  ghost: {
    name: "GhostRoad",
    plan: [{ id: "ghost" }],
    mechanism:
      "Delayed, noisy roadside readings can trigger a lower desired approach speed. Stale or missing observations trigger a conservative advisory.",
  },
  delineation: {
    name: "Markings + markers",
    plan: [{ id: "markings" }, { id: "markers" }],
    mechanism:
      "Delineation improves the sight-distance proxy. Markings reduce lateral excursion in bends.",
  },
  candidate: {
    name: "Studio plan",
    plan: [],
    mechanism:
      "Configured treatments change approach targets, sight-distance proxies or lane excursions through the same vehicle model.",
  },
  optimised: {
    name: "RoadPatch plan",
    plan: [],
    mechanism:
      "The selected package changes approach speed, visibility or lane behaviour through the modelled effects of its treatments.",
  },
};

export const overrides = (items: Treatment[]): Intervention[] =>
  items.map(
    ({
      id,
      at,
      cost,
      maintenance,
      speed_effect,
      uncertainty,
      clearance_gain,
    }) => ({
      id,
      at,
      cost,
      maintenance,
      speed_effect,
      uncertainty,
      clearance_gain,
    }),
  );

type Shared = { road: Road; scenario: Scenario; baseline?: Simulation };
type PlanProps = {
  candidate: Intervention[];
  setCandidate: (plan: Intervention[]) => void;
  library: Treatment[];
};

export function GhostLab({
  road,
  scenario,
  setScenario,
}: {
  road: Road;
  scenario: Scenario;
  setScenario: (changes: Partial<Scenario>) => void;
}) {
  const [result, setResult] = useState<Simulation>(),
    [error, setError] = useState("");
  const time = usePlayback((state) => state.time);
  const state = frameAt(result, time);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    api<Simulation>(
      "/simulations",
      { scenario, plan: [{ id: "ghost" }] },
      controller.signal,
    )
      .then(setResult)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [scenario]);

  const gt = result?.ghost_telemetry;
  const recentPackets = (gt?.packets || [])
    .filter((p) => p.t <= time + 0.01)
    .slice(-8)
    .reverse();

  return (
    <div className="stack">
      <div className="disclaimer-banner">
        <Shield size={16} />
        <span>
          Simulated V2I sensing defaults to conservative caution during uncertainty, packet loss, or outages. Never indicate that a real road is safe to proceed based on simulated sensor data.
        </span>
      </div>
      <div className="workspace-columns">
        <div className="stack">
          {error && <ErrorBanner message={error} />}
          <Stage
            road={road}
            simulation={result}
            scenario={scenario}
            title="GhostRoad Sensor Corridor"
            variant="ghost"
          />
          <EventTimeline events={result?.events || []} />
          <Panel title="Timestamped Observation Stream" icon={<Radio size={17} />}>
            {gt ? (
              <div className="panel-body stack">
                <div className="geometry-values">
                  <div>
                    Generated<strong>{gt.stats.generated}</strong>
                  </div>
                  <div>
                    Delivered<strong>{gt.stats.delivered}</strong>
                  </div>
                  <div>
                    Dropped<strong>{gt.stats.dropped}</strong>
                  </div>
                  <div>
                    Stale expired<strong>{gt.stats.expired_stale}</strong>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Captured</th>
                        <th>Vehicle</th>
                        <th>True s</th>
                        <th>Observed s</th>
                        <th>Error</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentPackets.map((pkt, i) => (
                        <tr key={i}>
                          <td>{pkt.t.toFixed(1)} s</td>
                          <td>{pkt.vehicle_id}</td>
                          <td>{pkt.true_s.toFixed(1)} m</td>
                          <td>
                            {pkt.observed_s != null
                              ? `${pkt.observed_s.toFixed(1)} m`
                              : "—"}
                          </td>
                          <td>
                            {pkt.error_m != null
                              ? `${pkt.error_m > 0 ? "+" : ""}${pkt.error_m.toFixed(2)} m`
                              : "—"}
                          </td>
                          <td>
                            <span
                              className={
                                "severity-pill " +
                                (pkt.state === "dropped" ? "critical" : "moderate")
                              }
                            >
                              {pkt.state}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {!recentPackets.length && (
                        <tr>
                          <td colSpan={6}>
                            No packets generated at t = {time.toFixed(1)} s (outage or out-of-range).
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <Empty>Running GhostRoad 2.0 sensing trace…</Empty>
            )}
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Cooperative Advisory" icon={<Radio size={17} />}>
            <div className="panel-body advisory">
              <span
                className={
                  "severity-pill " +
                  (state?.status === "CONFLICT" ? "critical" : "moderate")
                }
              >
                {state?.status ?? "Awaiting trace"}
              </span>
              <h3>
                {state?.status === "CONFLICT"
                  ? "Opposing traffic predicted"
                  : "Proceed with caution"}
              </h3>
              <p>
                {state?.prediction?.reason ||
                  (state?.status === "CONFLICT"
                    ? "Fresh roadside observations predict opposing trajectories at the focus segment."
                    : "Coverage gaps, data loss and stale observations keep the advisory conservative.")}
              </p>
              <div className="telemetry-summary">
                <div>
                  Observed tracks<strong>{state?.tracks ?? "—"}</strong>
                </div>
                <div>
                  Advisory target
                  <strong>{decimal(state?.advisory_kmh, 0)} km/h</strong>
                </div>
              </div>
              {state?.prediction?.eta_pairs?.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Pair</th>
                        <th>ETA Left</th>
                        <th>ETA Right</th>
                        <th>Δt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.prediction.eta_pairs.slice(0, 4).map((p, i) => (
                        <tr key={i}>
                          <td>
                            {p.left} / {p.right}
                          </td>
                          <td>{p.left_eta_s.toFixed(1)} s</td>
                          <td>{p.right_eta_s.toFixed(1)} s</td>
                          <td>{p.delta_s.toFixed(1)} s</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </Panel>
          <Panel title="Failure Injection" icon={<SlidersHorizontal size={17} />}>
            <div className="panel-body stack">
              <label>
                Sensor range ({scenario.sensor_range} m)
                <input
                  type="range"
                  min="10"
                  max="200"
                  value={scenario.sensor_range}
                  onChange={(e) =>
                    setScenario({ sensor_range: Number(e.currentTarget.value) })
                  }
                />
              </label>
              <label>
                Network delay ({scenario.network_delay.toFixed(1)} s)
                <input
                  type="range"
                  min="0"
                  max="5"
                  step=".1"
                  value={scenario.network_delay}
                  onChange={(e) =>
                    setScenario({ network_delay: Number(e.currentTarget.value) })
                  }
                />
              </label>
              <label>
                Packet loss ({Math.round(scenario.packet_loss * 100)}%)
                <input
                  type="range"
                  min="0"
                  max="1"
                  step=".01"
                  value={scenario.packet_loss}
                  onChange={(e) =>
                    setScenario({ packet_loss: Number(e.currentTarget.value) })
                  }
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={scenario.sensor_failure}
                  onChange={(e) =>
                    setScenario({ sensor_failure: e.currentTarget.checked })
                  }
                />{" "}
                Sensor outage
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={scenario.communication_failure}
                  onChange={(e) =>
                    setScenario({
                      communication_failure: e.currentTarget.checked,
                    })
                  }
                />{" "}
                Communications outage
              </label>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

type SavedDesign = { name: string; road_id: string; plan: Intervention[] };

export function Studio({
  road,
  scenario,
  baseline,
  candidate,
  setCandidate,
  library,
  onCompare,
}: Shared & PlanProps & { onCompare: () => void }) {
  const [selected, select] = useState("");
  const [result, setResult] = useState<Simulation>(),
    [error, setError] = useState("");
  const [undoStack, setUndoStack] = useState<Intervention[][]>([]);
  const [redoStack, setRedoStack] = useState<Intervention[][]>([]);
  const [planName, setPlanName] = useState("Hairpin Delineation Plan");
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoProposal, setAutoProposal] = useState<AutoDesignResult>();
  const [savedPlans, setSavedPlans] = useState<SavedDesign[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("roadpatch_designs") || "[]");
    } catch {
      return [];
    }
  });

  const item = library.find((i) => i.id === selected) || library[0];
  const active = candidate.find((i) => i.id === item?.id);
  const attributes = { ...item, ...active };

  const pushPlan = (next: Intervention[]) => {
    setUndoStack((prev) => [...prev.slice(-19), candidate]);
    setRedoStack([]);
    setCandidate(next);
  };
  const undo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, candidate]);
    setUndoStack((u) => u.slice(0, -1));
    setCandidate(prev);
  };
  const redo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, candidate]);
    setRedoStack((r) => r.slice(0, -1));
    setCandidate(next);
  };

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<Simulation>(
        "/simulations",
        { scenario, plan: candidate },
        controller.signal,
      )
        .then((r) => {
          setResult(r);
          setError("");
        })
        .catch((e) => {
          if (e.name !== "AbortError") setError(e.message);
        });
    }, 170);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [candidate, scenario]);

  function toggle(id: string) {
    pushPlan(
      candidate.some((i) => i.id === id)
        ? candidate.filter((i) => i.id !== id)
        : [...candidate, { id }],
    );
    select(id);
  }
  function update(values: Partial<Intervention>) {
    if (active)
      pushPlan(
        candidate.map((i) => (i.id === active.id ? { ...i, ...values } : i)),
      );
  }
  function saveCurrentPlan() {
    const entry: SavedDesign = {
      name: planName.trim() || "Saved Design",
      road_id: road.id,
      plan: candidate,
    };
    const next = [entry, ...savedPlans.filter((p) => p.name !== entry.name)].slice(0, 8);
    setSavedPlans(next);
    localStorage.setItem("roadpatch_designs", JSON.stringify(next));
  }

  const cost = candidate.reduce(
    (total, i) =>
      total + (i.cost ?? library.find((l) => l.id === i.id)?.cost ?? 0),
    0,
  );
  const maint = candidate.reduce(
    (total, i) =>
      total +
      (i.maintenance ?? library.find((l) => l.id === i.id)?.maintenance ?? 0),
    0,
  );

  async function runAutoDesign() {
    setAutoBusy(true);
    setError("");
    try {
      const proposal = await api<AutoDesignResult>("/roads/auto-design", {
        scenario,
        budget: 175000,
      });
      setAutoProposal(proposal);
      pushPlan(proposal.plan);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAutoBusy(false);
    }
  }

  const cadBounds = (() => {
    const xs = road.segments.map((p) => p.x);
    const zs = road.segments.map((p) => p.z);
    const xMin = Math.min(...xs) - 18;
    const zMin = Math.min(...zs) - 18;
    return {
      xMin,
      zMin,
      w: Math.max(...xs) - xMin + 18,
      h: Math.max(...zs) - zMin + 18,
      line: road.segments.map((p) => `${p.x},${p.z}`).join(" "),
    };
  })();

  return (
    <div className="stack">
      <div className="disclaimer-banner">
        <Shield size={16} />
        <span>
          RoadPatch AutoDesign Studio: all placements, parameter shifts, and INR estimates are conceptual designs subject to qualified engineering review.
        </span>
      </div>
      <div className="workspace-columns">
        <div className="stack">
          {error && <ErrorBanner message={error} />}
          <Stage
            road={road}
            simulation={result}
            scenario={scenario}
            title="RoadPatch AutoDesign Preview"
          />
          <Panel
            title="Interactive Plan-View Corridor CAD (click alignment to place/move active treatment)"
            icon={<SlidersHorizontal size={17} />}
            action={
              <button
                type="button"
                className="button small primary"
                disabled={autoBusy}
                onClick={() => void runAutoDesign()}
              >
                <Sparkles size={13} />
                {autoBusy ? "Synthesising…" : "AutoDesign from Road DNA (₹1.75L)"}
              </button>
            }
          >
            <div className="panel-body stack">
              <svg
                className="compiler-map studio-cad-map"
                viewBox={`${cadBounds.xMin} ${cadBounds.zMin} ${cadBounds.w} ${cadBounds.h}`}
                aria-label="Interactive CAD placement strip"
              >
                <polyline
                  points={cadBounds.line}
                  fill="none"
                  stroke="#283847"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={cadBounds.line}
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity={0.65}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {road.segments
                  .filter((_, i) => i % Math.max(1, Math.floor(road.segments.length / 45)) === 0)
                  .map((seg) => (
                    <circle
                      key={seg.s}
                      cx={seg.x}
                      cy={seg.z}
                      r={Math.max(4, cadBounds.w / 95)}
                      fill="transparent"
                      style={{ cursor: "crosshair" }}
                      onClick={() => {
                        if (!item) return;
                        const sVal = Math.round(seg.s);
                        if (active) {
                          update({ at: sVal });
                        } else {
                          pushPlan([...candidate, { id: item.id, at: sVal }]);
                        }
                      }}
                    >
                      <title>{`Place ${item?.name ?? "treatment"} @ ${Math.round(seg.s)} m`}</title>
                    </circle>
                  ))}
                {(result?.interventions || []).map((pl) => {
                  const pt =
                    road.segments.find((s) => s.s >= pl.at) ||
                    road.segments[road.segments.length - 1];
                  const isSel = item?.id === pl.id;
                  return (
                    <g key={pl.id}>
                      <circle
                        cx={pt.x}
                        cy={pt.z}
                        r={isSel ? 8 : 6}
                        fill={isSel ? "#22d3ee" : "#f59e0b"}
                        stroke="#091019"
                        strokeWidth={1.8}
                      />
                      <text
                        x={pt.x + 8}
                        y={pt.z - 5}
                        fill="#e2ecf6"
                        fontSize={Math.max(6, cadBounds.w / 42)}
                        fontWeight="700"
                      >
                        {pl.id} ({Math.round(pl.at)}m)
                      </text>
                    </g>
                  );
                })}
              </svg>
              {autoProposal?.rationale.length ? (
                <div className="prompt-chips">
                  {autoProposal.rationale.map((r) => (
                    <span key={r.id} className="provenance-chip" title={r.reason}>
                      {r.triggered_by} → {r.name} @ {r.at} m ({INR(r.cost)})
                    </span>
                  ))}
                </div>
              ) : (
                <p className="panel-note">
                  Select a treatment on the right, then click anywhere along the blue alignment curve to deploy or reposition it at that chainage.
                </p>
              )}
            </div>
          </Panel>
          <Panel
            title="Intervention Parameters"
            icon={<Wrench size={17} />}
            action={
              <div className="button-row">
                <button
                  type="button"
                  className="button small"
                  onClick={undo}
                  disabled={!undoStack.length}
                  aria-label="Undo intervention edit"
                >
                  <Undo2 size={14} /> Undo
                </button>
                <button
                  type="button"
                  className="button small"
                  onClick={redo}
                  disabled={!redoStack.length}
                  aria-label="Redo intervention edit"
                >
                  <Redo2 size={14} /> Redo
                </button>
                {item && (
                  <button
                    className="button small primary"
                    onClick={() => toggle(item.id)}
                  >
                    {active ? "Remove from plan" : "Add to plan"}
                  </button>
                )}
              </div>
            }
          >
            {item && (
              <div className="panel-body stack">
                <h3>{item.name}</h3>
                <p>
                  {item.condition}. {item.constraint}.
                </p>
                {item.affected_parameters?.length ? (
                  <div className="prompt-chips">
                    {item.affected_parameters.map((param, idx) => (
                      <span key={idx} className="provenance-chip">
                        {param}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="form-grid">
                  <label>
                    Deployment chainage (m)
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max={Math.floor(road.length)}
                      value={
                        attributes.at ??
                        Math.round(
                          item.speed_effect > 0.1 &&
                            !["ghost", "blind-warning"].includes(item.id)
                            ? Math.max(0, road.focus - 55)
                            : road.focus,
                        )
                      }
                      onChange={(e) =>
                        update({ at: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                  <label>
                    Installation cost (₹)
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max="10000000"
                      value={attributes.cost}
                      onChange={(e) =>
                        update({ cost: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                  <label>
                    Annual cost (₹)
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max="2000000"
                      value={attributes.maintenance}
                      onChange={(e) =>
                        update({ maintenance: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                  <label>
                    Target speed effect
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max=".8"
                      step=".01"
                      value={attributes.speed_effect}
                      onChange={(e) =>
                        update({ speed_effect: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                  <label>
                    Effect uncertainty
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max=".4"
                      step=".01"
                      value={attributes.uncertainty}
                      onChange={(e) =>
                        update({ uncertainty: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                  <label>
                    Clearance gain (m)
                    <input
                      disabled={!active}
                      type="number"
                      min="0"
                      max="12"
                      step=".1"
                      value={attributes.clearance_gain}
                      onChange={(e) =>
                        update({ clearance_gain: Number(e.currentTarget.value) })
                      }
                    />
                  </label>
                </div>
                <p>
                  {item.disadvantage}.{" "}
                  <a href={item.source_url} target="_blank" rel="noreferrer">
                    {item.evidence}
                  </a>
                </p>
              </div>
            )}
          </Panel>
        </div>
        <div className="stack">
          <Panel
            title="Treatment Library"
            icon={<ListChecks size={17} />}
            action={<span className="count-chip">{candidate.length}</span>}
          >
            <div className="library-list">
              {library.map((i) => (
                <div key={i.id} className={item?.id === i.id ? "selected" : ""}>
                  <input
                    type="checkbox"
                    aria-label={"Include " + i.name}
                    checked={candidate.some((c) => c.id === i.id)}
                    onChange={() => toggle(i.id)}
                  />
                  <button onClick={() => select(i.id)}>
                    <strong>{i.name}</strong>
                    <small>{INR(i.cost)}</small>
                  </button>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Baseline vs Design Impact" icon={<ClipboardList size={17} />}>
            <div className="panel-body stack">
              <div className="geometry-values">
                <div>
                  Install / Upkeep
                  <strong>
                    {INR(cost)} / {INR(maint)}
                  </strong>
                </div>
                <div>
                  Contacts
                  <strong>
                    {baseline?.metrics.collisions ?? "—"} →{" "}
                    {result?.metrics.collisions ?? "—"}
                  </strong>
                </div>
                <div>
                  Serious conflicts
                  <strong>
                    {baseline?.metrics.conflicts ?? "—"} →{" "}
                    {result?.metrics.conflicts ?? "—"}
                  </strong>
                </div>
                <div>
                  Min stopping margin
                  <strong>
                    {decimal(baseline?.metrics.stopping_margin)} →{" "}
                    {decimal(result?.metrics.stopping_margin)} m
                  </strong>
                </div>
              </div>
              <div className="button-row">
                <button
                  className="button primary"
                  onClick={onCompare}
                  disabled={!candidate.length}
                >
                  <Play size={15} /> Compare package
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    download(
                      `roadpatch-design-${road.id}.json`,
                      "application/json",
                      JSON.stringify(
                        {
                          road_id: road.id,
                          cost,
                          maintenance: maint,
                          plan: candidate,
                          simulated_metrics: result?.metrics,
                        },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  <Download size={14} /> Export JSON
                </button>
              </div>
              <div className="save-plan-row">
                <input
                  value={planName}
                  onChange={(e) => setPlanName(e.currentTarget.value)}
                  aria-label="Design plan name"
                />
                <button
                  type="button"
                  className="button small"
                  onClick={saveCurrentPlan}
                >
                  <Save size={13} /> Save plan
                </button>
              </div>
              {savedPlans.length > 0 && (
                <div className="saved-plans-list">
                  {savedPlans.map((sp) => (
                    <button
                      type="button"
                      key={sp.name}
                      className="button small"
                      onClick={() => pushPlan(sp.plan)}
                    >
                      Load: {sp.name} ({sp.plan.length})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function Budget({
  scenario,
  roads,
  candidate,
  library,
  result,
  budget,
  maintenance,
  robustness,
  setBudget,
  setMaintenance,
  setRobustness,
  setResult,
  onCompare,
}: {
  scenario: Scenario;
  roads: RoadSummary[];
  candidate: Intervention[];
  library: Treatment[];
  result?: PlanResult;
  budget: number;
  maintenance: number;
  robustness: number;
  setBudget: (v: number) => void;
  setMaintenance: (v: number) => void;
  setRobustness: (v: number) => void;
  setResult: (result: PlanResult, id: string) => void;
  onCompare: () => void;
}) {
  const [scope, setScope] = useState<"corridor" | "district">("corridor");
  const [studio, setStudio] = useState(false),
    [running, setRunning] = useState(""),
    [error, setError] = useState("");
  const [selected, setSelected] = useState([
    "speed-limit",
    "dynamic",
    "rumble",
    "markings",
    "visibility",
    "ghost",
  ]);
  const [distBudget, setDistBudget] = useState(420000);
  const [distMaint, setDistMaint] = useState(65000);
  const [minCovered, setMinCovered] = useState(2);
  const [distResult, setDistResult] = useState<DistrictOptimiseResult>();
  const [excludedRoads, setExcludedRoads] = useState<string[]>([]);
  const [prefCats, setPrefCats] = useState<string[]>([]);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setRunning("Submitting scenario");
    try {
      const job = await api<Job<PlanResult>>("/optimisations", {
        scenario,
        budget,
        maintenance,
        robustness,
        plan: studio ? candidate : selected.map((id) => ({ id })),
        use_library_defaults: false,
      });
      const output = await waitForJob<PlanResult>(
        "/optimisations",
        job,
        (state) =>
          setRunning(
            state.status === "queued"
              ? "Queued"
              : "Scoring plans · " +
                  Math.round((state.progress ?? 0) * 100) +
                  "%",
          ),
      );
      setResult(output, job.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning("");
    }
  }

  async function runDistrict(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setRunning("Running district portfolio MILP");
    try {
      const road_constraints: Record<string, { exclude: boolean; max_treatments: number; priority_weight: number }> = {};
      for (const r of roads) {
        road_constraints[r.id] = {
          exclude: excludedRoads.includes(r.id),
          max_treatments: 3,
          priority_weight: r.id === "valparai" ? 1.4 : 1.0,
        };
      }
      const job = await api<Job<DistrictOptimiseResult>>("/district/optimise", {
        scenario,
        road_ids: roads.map((r) => r.id),
        budget: distBudget,
        maintenance: distMaint,
        robustness,
        min_corridors_covered: minCovered,
        preferred_categories: prefCats,
        road_constraints,
      });
      const output = await waitForJob<DistrictOptimiseResult>(
        "/district/optimisations",
        job,
        (state) =>
          setRunning(
            state.status === "queued"
              ? "Queued"
              : "District MILP · " + Math.round((state.progress ?? 0) * 100) + "%",
          ),
      );
      setDistResult(output);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning("");
    }
  }

  return (
    <div className="stack">
      <div className="segmented self-start">
        <button
          type="button"
          className={scope === "corridor" ? "selected" : ""}
          onClick={() => setScope("corridor")}
        >
          Single Corridor MILP
        </button>
        <button
          type="button"
          className={scope === "district" ? "selected" : ""}
          onClick={() => setScope("district")}
        >
          District Portfolio MILP
        </button>
      </div>

      {scope === "corridor" ? (
        <div className="workspace-columns reverse-columns">
          <div className="stack">
            <Panel title="Optimisation Constraints" icon={<Coins size={17} />}>
              <form className="panel-body stack" onSubmit={run}>
                <label>
                  Installation budget (₹)
                  <input
                    type="number"
                    min="0"
                    max="10000000"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.currentTarget.value))}
                  />
                </label>
                <label>
                  Annual maintenance cap (₹)
                  <input
                    type="number"
                    min="0"
                    max="2000000"
                    value={maintenance}
                    onChange={(e) =>
                      setMaintenance(Number(e.currentTarget.value))
                    }
                  />
                </label>
                <label>
                  Worst-case weight ({Math.round(robustness * 100)}%)
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".05"
                    value={robustness}
                    onChange={(e) =>
                      setRobustness(Number(e.currentTarget.value))
                    }
                  />
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={studio}
                    onChange={(e) => setStudio(e.currentTarget.checked)}
                  />{" "}
                  Use Studio candidates and overrides
                </label>
                {!studio && (
                  <div className="check-list">
                    {library.map((item) => (
                      <label key={item.id} className="check-field">
                        <input
                          type="checkbox"
                          checked={selected.includes(item.id)}
                          onChange={(e) =>
                            setSelected(
                              e.currentTarget.checked
                                ? [...selected, item.id]
                                : selected.filter((i) => i !== item.id),
                            )
                          }
                        />
                        {item.name}
                      </label>
                    ))}
                  </div>
                )}
                {error && <ErrorBanner message={error} />}
                <button className="button primary" disabled={Boolean(running)}>
                  <Activity size={16} />
                  {running || "Run optimisation"}
                </button>
              </form>
            </Panel>
          </div>
          <div className="stack">
            <Panel
              title="Recommended Deployment"
              icon={<Shield size={17} />}
              action={
                result?.plan.length ? (
                  <button className="button small" onClick={onCompare}>
                    <Play size={14} /> Compare plan
                  </button>
                ) : undefined
              }
            >
              {result ? (
                <div className="panel-body stack">
                  <p>
                    {result.status} Installation cap {INR(result.budget)} ·
                    annual cap {INR(result.maintenance_cap)}.
                  </p>
                  <div className="geometry-values">
                    <div>
                      Installation<strong>{INR(result.cost)}</strong>
                    </div>
                    <div>
                      Annual upkeep<strong>{INR(result.maintenance)}</strong>
                    </div>
                    <div>
                      Held-out loss
                      <strong>{decimal(result.heldout_loss, 2)}</strong>
                    </div>
                    <div>
                      Baseline loss
                      <strong>{decimal(result.baseline_loss, 2)}</strong>
                    </div>
                  </div>
                  <div className="data-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Treatment</th>
                          <th>Station</th>
                          <th>Installation</th>
                          <th>Annual</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.plan.map((p) => (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td>{decimal(p.at)} m</td>
                            <td>{INR(p.cost)}</td>
                            <td>{INR(p.maintenance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="panel-note">
                    Training seeds {result.training_seeds.join(", ")} · held-out
                    seeds {result.held_out_seeds.join(", ")}. Greedy training
                    loss {decimal(result.greedy_loss, 2)}.{" "}
                    {result.optimality_note}
                  </p>
                </div>
              ) : (
                <Empty>
                  Run the optimiser to compare feasible packages against matched
                  baseline runs.
                </Empty>
              )}
            </Panel>
            <Panel
              title="Cost–Safety Frontier & Alternatives"
              icon={<ChartNoAxesCombined size={17} />}
            >
              {result?.frontier.length ? (
                <div className="chart-body stack">
                  <ResponsiveContainer width="100%" height={245}>
                    <LineChart data={result.frontier}>
                      <CartesianGrid stroke="#2d3b49" vertical={false} />
                      <XAxis
                        type="number"
                        dataKey="cost"
                        tickFormatter={(v) => "₹" + v / 1000 + "k"}
                        tick={{ fill: "#899bae", fontSize: 11 }}
                      />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fill: "#899bae", fontSize: 11 }}
                      />
                      <Tooltip
                        labelFormatter={(item) => INR(Number(item))}
                        contentStyle={{
                          background: "#16212c",
                          borderColor: "#38485b",
                        }}
                      />
                      <Line
                        name="Robust training loss"
                        type="linear"
                        dataKey="loss"
                        stroke="#5fd1ed"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                  <p className="panel-note">
                    Frontier of measured shortlisted plans (lower is preferred).
                  </p>
                  {result.alternatives?.length ? (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Alternative Plan</th>
                            <th>Install</th>
                            <th>Annual</th>
                            <th>Loss</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.alternatives.map((alt, i) => (
                            <tr
                              key={i}
                              className={alt.is_selected ? "row-selected" : ""}
                            >
                              <td>
                                {alt.items.join(" + ") || "Baseline (no plan)"}
                                {alt.is_selected ? " · Selected" : ""}
                                {alt.is_greedy && !alt.is_selected
                                  ? " · Greedy"
                                  : ""}
                              </td>
                              <td>{INR(alt.cost)}</td>
                              <td>{INR(alt.maintenance)}</td>
                              <td>{alt.training_loss.toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Budget cap</th>
                          <th>Used</th>
                          <th>Training loss</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.sensitivity.map((row) => (
                          <tr key={row.budget}>
                            <td>{INR(row.budget)}</td>
                            <td>{INR(row.cost)}</td>
                            <td>{decimal(row.loss, 2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <Empty>
                  Frontier points appear after candidate evaluation.
                </Empty>
              )}
            </Panel>
            {result && (
              <Panel title="Treatment Selection & Rejections" icon={<ListChecks size={17} />}>
                <div className="explanations">
                  {result.explanations.map((item) => (
                    <div key={item.id}>
                      <span className={item.selected ? "checked" : "muted"}>
                        {item.selected ? (
                          <Check size={16} />
                        ) : (
                          <CircleAlert size={16} />
                        )}
                      </span>
                      <div>
                        <strong>
                          {item.name} · {INR(item.cost)}
                        </strong>
                        <p>{item.reason}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      ) : (
        <div className="workspace-columns reverse-columns">
          <Panel title="District Portfolio Constraints" icon={<Globe2 size={17} />}>
            <form className="panel-body stack" onSubmit={runDistrict}>
              <label>
                District installation budget (₹)
                <input
                  type="number"
                  min="0"
                  max="50000000"
                  value={distBudget}
                  onChange={(e) => setDistBudget(Number(e.currentTarget.value))}
                />
              </label>
              <label>
                District annual maintenance cap (₹)
                <input
                  type="number"
                  min="0"
                  max="10000000"
                  value={distMaint}
                  onChange={(e) => setDistMaint(Number(e.currentTarget.value))}
                />
              </label>
              <label>
                Minimum corridors covered ({minCovered})
                <input
                  type="range"
                  min="0"
                  max={Math.max(1, roads.length)}
                  value={minCovered}
                  onChange={(e) => setMinCovered(Number(e.currentTarget.value))}
                />
              </label>
              <div className="stack small-gap">
                <small>Preferred intervention categories (optional)</small>
                <div className="check-list">
                  {[
                    ["delineation", "Delineation"],
                    ["signage", "Signage"],
                    ["traffic_calming", "Traffic calming"],
                    ["visibility", "Visibility"],
                    ["cooperative_sensing", "GhostRoad sensing"],
                  ].map(([id, label]) => (
                    <label key={id} className="check-field">
                      <input
                        type="checkbox"
                        checked={prefCats.includes(id)}
                        onChange={(e) =>
                          setPrefCats(
                            e.currentTarget.checked
                              ? [...prefCats, id]
                              : prefCats.filter((c) => c !== id),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="stack small-gap">
                <small>Exclude corridors from investment (optional)</small>
                <div className="check-list">
                  {roads.map((r) => (
                    <label key={r.id} className="check-field">
                      <input
                        type="checkbox"
                        checked={excludedRoads.includes(r.id)}
                        onChange={(e) =>
                          setExcludedRoads(
                            e.currentTarget.checked
                              ? [...excludedRoads, r.id]
                              : excludedRoads.filter((x) => x !== r.id),
                          )
                        }
                      />
                      {r.name}
                    </label>
                  ))}
                </div>
              </div>
              {error && <ErrorBanner message={error} />}
              <button className="button primary" disabled={Boolean(running)}>
                <Activity size={16} />
                {running || "Optimise district portfolio"}
              </button>
            </form>
          </Panel>
          <div className="stack">
            <Panel title="District Investment Allocation" icon={<Shield size={17} />}>
              {distResult ? (
                <div className="panel-body stack">
                  <p>{distResult.status}</p>
                  <div className="geometry-values">
                    <div>
                      Total install<strong>{INR(distResult.cost)}</strong>
                    </div>
                    <div>
                      Annual upkeep<strong>{INR(distResult.maintenance)}</strong>
                    </div>
                    <div>
                      Corridors covered
                      <strong>
                        {distResult.corridors_covered} / {distResult.total_corridors}
                      </strong>
                    </div>
                    <div>
                      Held-out loss
                      <strong>
                        {distResult.heldout_baseline_loss.toFixed(1)} →{" "}
                        {distResult.heldout_plan_loss.toFixed(1)}
                      </strong>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Corridor</th>
                          <th>Selected Interventions</th>
                          <th>Install</th>
                          <th>Loss Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {distResult.assignments.map((a) => (
                          <tr key={a.road_id}>
                            <td>{a.road_name}</td>
                            <td>
                              {a.treatments.map((t) => t.name).join(", ")}
                            </td>
                            <td>{INR(a.cost)}</td>
                            <td>-{a.loss_reduction.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="panel-note">
                    Greedy loss: {distResult.greedy_loss.toFixed(2)} vs Portfolio MILP loss: {distResult.modelled_loss.toFixed(2)}.{" "}
                    {distResult.optimality_note}
                  </p>
                </div>
              ) : (
                <Empty>
                  Configure district caps and run the multi-corridor MILP solver.
                </Empty>
              )}
            </Panel>
            {distResult && (
              <>
                <Panel
                  title="District Cost–Safety Frontier & Strategy Comparison"
                  icon={<ChartNoAxesCombined size={17} />}
                >
                  <div className="panel-body stack">
                    {distResult.frontier.length > 0 && (
                      <ResponsiveContainer width="100%" height={220}>
                        <LineChart data={distResult.frontier}>
                          <CartesianGrid stroke="#2d3b49" vertical={false} />
                          <XAxis
                            type="number"
                            dataKey="cost"
                            tickFormatter={(v) => "₹" + Math.round(v / 1000) + "k"}
                            tick={{ fill: "#899bae", fontSize: 11 }}
                          />
                          <YAxis
                            domain={["auto", "auto"]}
                            tick={{ fill: "#899bae", fontSize: 11 }}
                          />
                          <Tooltip
                            labelFormatter={(item) => INR(Number(item))}
                            contentStyle={{
                              background: "#16212c",
                              borderColor: "#38485b",
                            }}
                          />
                          <Line
                            name="District robust loss"
                            type="linear"
                            dataKey="loss"
                            stroke="#5fd1ed"
                            strokeWidth={2.5}
                            dot={{ r: 4 }}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Strategy</th>
                            <th>Install</th>
                            <th>Annual</th>
                            <th>Robust Loss</th>
                            <th>Feasible</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>No-intervention baseline</td>
                            <td>₹0</td>
                            <td>₹0</td>
                            <td>{distResult.baseline_loss.toFixed(2)}</td>
                            <td>Yes</td>
                          </tr>
                          <tr className="row-selected">
                            <td>
                              <strong>District Portfolio MILP</strong>
                            </td>
                            <td>{INR(distResult.cost)}</td>
                            <td>{INR(distResult.maintenance)}</td>
                            <td>
                              <strong>{distResult.modelled_loss.toFixed(2)}</strong>
                            </td>
                            <td>{distResult.feasible ? "Yes" : "No"}</td>
                          </tr>
                          <tr>
                            <td>Greedy benefit/₹ baseline</td>
                            <td>—</td>
                            <td>—</td>
                            <td>{distResult.greedy_loss.toFixed(2)}</td>
                            <td>Yes</td>
                          </tr>
                          {distResult.individual_strategies.map((st, idx) => (
                            <tr key={idx}>
                              <td>{st.strategy}</td>
                              <td>{INR(st.cost)}</td>
                              <td>{INR(st.maintenance)}</td>
                              <td>
                                {st.loss != null ? st.loss.toFixed(2) : "—"}
                              </td>
                              <td>{st.feasible ? "Yes" : "Exceeds cap"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {distResult.alternatives.length > 0 && (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Alternative Feasible Portfolio</th>
                              <th>Corridors</th>
                              <th>Install</th>
                              <th>Loss</th>
                            </tr>
                          </thead>
                          <tbody>
                            {distResult.alternatives.map((alt, i) => (
                              <tr
                                key={i}
                                className={alt.is_selected ? "row-selected" : ""}
                              >
                                <td>
                                  {alt.assignments
                                    .map(
                                      (a) =>
                                        `${a.road_name.split("·")[0].trim()}: ${a.treatments.join("+")}`,
                                    )
                                    .join(" | ") || "Baseline"}
                                  {alt.is_selected ? " · Selected" : ""}
                                </td>
                                <td>{alt.corridors_covered}</td>
                                <td>{INR(alt.cost)}</td>
                                <td>{alt.loss.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </Panel>
                <Panel title="Rejected Allocations" icon={<ListChecks size={17} />}>
                  <div className="panel-body stack">
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Corridor</th>
                            <th>Treatment</th>
                            <th>Cost</th>
                            <th>Rejection Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {distResult.rejected.slice(0, 10).map((r, i) => (
                            <tr key={i}>
                              <td>{r.road_name}</td>
                              <td>{r.treatment_name || "Corridor"}</td>
                              <td>{r.cost != null ? INR(r.cost) : "—"}</td>
                              <td>{r.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </Panel>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Arena({
  road,
  scenario,
  baseline,
  candidate,
  optimised,
  variant,
  setVariant,
}: Shared & {
  candidate: Intervention[];
  optimised?: PlanResult;
  variant: string;
  setVariant: (variant: string) => void;
}) {
  const [cf, setCf] = useState<CounterfactualResult>(),
    [error, setError] = useState("");
  const time = usePlayback((state) => state.time),
    setTime = usePlayback((state) => state.setTime),
    setPlaying = usePlayback((state) => state.setPlaying);
  const selection = packages[variant] || packages.delineation;

  useEffect(() => {
    const controller = new AbortController();
    const plan =
      variant === "candidate"
        ? candidate
        : variant === "optimised"
          ? overrides(optimised?.plan || [])
          : selection.plan;
    setCf(undefined);
    setError("");
    api<CounterfactualResult>(
      "/counterfactual",
      { scenario, plan },
      controller.signal,
    )
      .then(setCf)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [scenario, variant, candidate, optimised, selection]);

  const baseSim = cf?.baseline || baseline;
  const after = cf?.treatment;
  const signature =
    baseSim?.events.find((e) => e.type === "collision") ||
    baseSim?.events.find((e) => e.type === "conflict");
  const replayJump = () => {
    setPlaying(false);
    setTime(Math.max(0, (signature?.time ?? 3) - 2));
  };
  const here = (simulation: Simulation | undefined) =>
    simulation?.events.filter((e) => e.time <= time).at(-1)?.message ||
    "No recorded event at this time";

  const bookmarks = [
    ...(baseSim?.events || []).map((e) => ({ ...e, side: "Baseline" })),
    ...(after?.events || []).map((e) => ({ ...e, side: selection.name })),
  ]
    .filter((e) => e.type === "collision" || e.type === "conflict" || e.type === "warning")
    .sort((a, b) => a.time - b.time)
    .slice(0, 10);

  const differences = [
    ["Simulated contacts", "collisions"],
    ["Serious conflicts", "conflicts"],
    ["Mean time to focus (s)", "travel_time"],
    ["Worst stopping margin (m)", "stopping_margin"],
    ["Minimum TTC (s)", "min_ttc"],
    ["Minimum separation (m)", "min_separation"],
    ["Post-encroachment proxy (s)", "pet"],
    ["Warning lead time (s)", "warning_lead"],
    ["False alarms", "false_alarms"],
  ];

  const exportEvidence = () => {
    if (!cf) return;
    download(
      `roadpatch-counterfactual-${road.id}-seed${scenario.seed}.json`,
      "application/json",
      JSON.stringify(cf, null, 2),
    );
  };
  const exportTimelineCsv = () => {
    if (!cf) return;
    downloadCsv(
      `roadpatch-time-machine-${road.id}-seed${scenario.seed}.csv`,
      cf.timeline,
    );
  };

  const baseFrame = frameAt(baseSim, time);
  const afterFrame = frameAt(after, time);
  const frameMeanSpeed = (f: typeof baseFrame) => {
    const active = f?.vehicles.filter((v) => !v.exited) || [];
    if (!active.length) return null;
    return (active.reduce((s, v) => s + v.v * 3.6, 0) / active.length).toFixed(1);
  };
  const sepBase = baseFrame?.min_pair_sep;
  const sepTreat = afterFrame?.min_pair_sep;

  return (
    <div className="stack">
      <Panel
        title="RoadPatch Replay · Accident Time Machine"
        icon={<RotateCcw size={17} />}
        action={
          <div className="button-row">
            <label className="inline-control">
              Compare with{" "}
              <select
                value={variant}
                onChange={(e) => setVariant(e.currentTarget.value)}
              >
                {Object.entries(packages).map(([id, item]) => (
                  <option
                    key={id}
                    value={id}
                    disabled={
                      (id === "optimised" && !optimised?.plan.length) ||
                      (id === "candidate" && !candidate.length)
                    }
                  >
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button small"
              disabled={!cf}
              onClick={exportEvidence}
            >
              <Download size={13} /> Evidence JSON
            </button>
            <button
              type="button"
              className="button small"
              disabled={!cf}
              onClick={exportTimelineCsv}
            >
              <Download size={13} /> Chart CSV
            </button>
          </div>
        }
      >
        <div className="replay-head">
          <div>
            <strong>Seed {scenario.seed} · matched initial conditions</strong>
            <p>
              {signature
                ? "Baseline " +
                  signature.type +
                  " recorded at " +
                  signature.time.toFixed(1) +
                  " s. All outcomes are simulated."
                : "No baseline contact or serious conflict recorded. All outcomes are simulated."}
            </p>
          </div>
          <button className="button primary" onClick={replayJump}>
            <RotateCcw size={15} /> Rewind to event
          </button>
        </div>
        <TimeControls
          events={[...(baseSim?.events || []), ...(after?.events || [])].sort(
            (a, b) => a.time - b.time,
          )}
        />
        {bookmarks.length > 0 && (
          <div className="bookmark-strip">
            <span>
              <Bookmark size={13} /> Event bookmarks:
            </span>
            {bookmarks.map((bm, i) => (
              <button
                type="button"
                key={i}
                className={"bookmark-pill " + bm.type}
                onClick={() => {
                  setPlaying(false);
                  setTime(bm.time);
                }}
              >
                {bm.time.toFixed(1)}s · {bm.side} · {bm.type}
              </button>
            ))}
          </div>
        )}
      </Panel>
      {error && <ErrorBanner message={error} />}
      <div className="arena-live-hud panel">
        <div>
          <span>Live Timestamp</span>
          <strong className="tabular-nums">{time.toFixed(1)} s</strong>
        </div>
        <div>
          <span>Mean Speed (Base → Treated)</span>
          <strong>
            {frameMeanSpeed(baseFrame) ?? "—"} → {frameMeanSpeed(afterFrame) ?? "—"} km/h
          </strong>
        </div>
        <div>
          <span>Min Pair Separation (Base → Treated)</span>
          <strong
            className={
              sepBase != null && sepBase < 2
                ? "tone-red"
                : sepTreat != null && sepTreat < 6
                  ? "tone-amber"
                  : "tone-cyan"
            }
          >
            {sepBase != null ? `${sepBase.toFixed(1)} m` : "—"} →{" "}
            {sepTreat != null ? `${sepTreat.toFixed(1)} m` : "—"}
          </strong>
        </div>
      </div>
      <div className="arena-grid">
        <div className="stack small-gap">
          <Stage
            key="baseline"
            road={road}
            simulation={baseSim}
            scenario={scenario}
            compact
            title="Baseline · Existing road"
          />
          <div className="arena-event">
            <i />
            {here(baseSim)}
          </div>
        </div>
        <div className="stack small-gap">
          <Stage
            key={variant}
            road={road}
            simulation={after}
            scenario={scenario}
            compact
            title={selection.name}
            variant={variant}
          />
          <div className="arena-event cyan">
            <i />
            {here(after)}
          </div>
        </div>
      </div>

      {cf && (
        <Panel title="Synchronized Speed, Stopping & Separation Traces" icon={<ChartNoAxesCombined size={17} />}>
          <div className="chart-pair">
            <div>
              <h3>Mean Speed (km/h)</h3>
              <ResponsiveContainer width="100%" height={185}>
                <LineChart data={cf.timeline}>
                  <CartesianGrid stroke="#2b3947" vertical={false} />
                  <XAxis dataKey="t" tick={{ fill: "#8797aa", fontSize: 10 }} />
                  <YAxis tick={{ fill: "#8797aa", fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      background: "#17212c",
                      borderColor: "#3d4d60",
                    }}
                  />
                  <ReferenceLine
                    x={Number((Math.round(time / 0.4) * 0.4).toFixed(1))}
                    stroke="#a0aeb8"
                    strokeDasharray="3 3"
                  />
                  <Line
                    name="Baseline"
                    dataKey="baseline_mean_kmh"
                    stroke="#f4b36e"
                    dot={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Line
                    name={selection.name}
                    dataKey="treatment_mean_kmh"
                    stroke="#67d0e8"
                    dot={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div>
              <h3>Max Stopping Distance (m) & Min Separation (m)</h3>
              <ResponsiveContainer width="100%" height={185}>
                <LineChart data={cf.timeline}>
                  <CartesianGrid stroke="#2b3947" vertical={false} />
                  <XAxis dataKey="t" tick={{ fill: "#8797aa", fontSize: 10 }} />
                  <YAxis tick={{ fill: "#8797aa", fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      background: "#17212c",
                      borderColor: "#3d4d60",
                    }}
                  />
                  <ReferenceLine
                    x={Number((Math.round(time / 0.4) * 0.4).toFixed(1))}
                    stroke="#a0aeb8"
                    strokeDasharray="3 3"
                  />
                  <Line
                    name="Baseline Stop (m)"
                    dataKey="baseline_max_stop_m"
                    stroke="#f58388"
                    dot={false}
                    strokeWidth={1.8}
                    isAnimationActive={false}
                  />
                  <Line
                    name="Treatment Stop (m)"
                    dataKey="treatment_max_stop_m"
                    stroke="#65d8a5"
                    dot={false}
                    strokeWidth={1.8}
                    isAnimationActive={false}
                  />
                  <Line
                    name="Treatment Separation (m)"
                    dataKey="treatment_min_sep_m"
                    stroke="#67d0e8"
                    strokeDasharray="4 3"
                    dot={false}
                    strokeWidth={1.6}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Panel>
      )}

      <div className="workspace-columns">
        <Panel title="Paired Outcome (Simulated)" icon={<Activity size={17} />}>
          <div className="panel-body table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th>Baseline</th>
                  <th>Treatment</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {differences.map(([label, key]) => {
                  const before = baseSim?.metrics[key],
                    next = after?.metrics[key],
                    delta =
                      before == null || next == null ? null : next - before;
                  return (
                    <tr key={key}>
                      <td>{label}</td>
                      <td>{decimal(before)}</td>
                      <td>{decimal(next)}</td>
                      <td>
                        {delta == null
                          ? "—"
                          : (delta > 0 ? "+" : "") + decimal(delta)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Trace-Derived Event Explanation" icon={<Shield size={17} />}>
          <div className="panel-body stack">
            <p>{selection.mechanism}</p>
            {cf?.pair_changes.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Vehicle Pair</th>
                      <th>Baseline</th>
                      <th>Treatment</th>
                      <th>Timing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cf.pair_changes.map((pc) => (
                      <tr key={pc.pair}>
                        <td>{pc.pair}</td>
                        <td>{pc.baseline_outcome}</td>
                        <td>{pc.treatment_outcome}</td>
                        <td>
                          {pc.baseline_time_s != null
                            ? `${pc.baseline_time_s.toFixed(1)}s`
                            : "—"}
                          {" → "}
                          {pc.treatment_time_s != null
                            ? `${pc.treatment_time_s.toFixed(1)}s`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="panel-note">No contact or conflict pairs recorded in either trace.</p>
            )}
            <p>
              Installation estimate ·{" "}
              <strong>
                {INR(
                  after?.interventions.reduce(
                    (sum, item) => sum + item.cost,
                    0,
                  ) ?? 0,
                )}
              </strong>
              . Outcomes reflect deterministic trace differences under seed {scenario.seed}.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

type ResearchData = { id: string; result: Evaluation };
export function Research({
  scenario,
  candidate,
  optimised,
  evaluation,
  capabilities,
  setEvaluation,
}: {
  scenario: Scenario;
  candidate: Intervention[];
  optimised?: PlanResult;
  evaluation?: ResearchData;
  capabilities: Capabilities;
  setEvaluation: (data: ResearchData) => void;
}) {
  const [runs, setRuns] = useState(100),
    [progress, setProgress] = useState<number | null>(null),
    [error, setError] = useState("");
  const [seed, setSeed] = useState(2027),
    [variants, setVariants] = useState<Weather[]>(["day", "rain", "night"]);
  const [metric, setMetric] = useState("collisions");
  const [benchmark, setBenchmark] = useState<BenchmarkResult>();
  const [benchBusy, setBenchBusy] = useState(false);
  const [sweep, setSweep] = useState<SensitivitySweepResult>();
  const [sweepBusy, setSweepBusy] = useState(false);

  const metrics: Record<string, string> = {
    collisions: "Simulated contacts",
    conflicts: "Serious conflicts",
    dangerous_encounters: "Total dangerous encounters",
    loss: "Objective loss",
    travel_time: "Time to focus (s)",
    stopping_margin: "Stopping margin (m)",
    min_ttc: "Minimum TTC (s)",
    pet: "Post-encroachment proxy (s)",
    min_separation: "Minimum separation (m)",
    warning_lead: "Warning lead time (s)",
    false_alarms: "False alarms",
    speed_compliance: "Speed compliance (fraction)",
    latency_ms: "Processing latency (ms)",
    cost: "Installation cost (₹)",
  };
  const stats = evaluation?.result;
  const plan = optimised?.plan?.length ? overrides(optimised.plan) : candidate;
  async function run(e: React.FormEvent) {
    e.preventDefault();
    setProgress(0);
    setError("");
    try {
      const job = await api<Job<Evaluation>>("/experiments", {
        scenario: { ...scenario, seed },
        plan,
        runs,
        weather_modes: variants,
      });
      const result = await waitForJob<Evaluation>(
        "/experiments",
        job,
        (state) => setProgress(state.progress ?? 0),
      );
      setEvaluation({ id: job.id, result });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  async function runBench() {
    setBenchBusy(true);
    setError("");
    try {
      const job = await api<Job<BenchmarkResult>>("/benchmarks", {
        scenario: { ...scenario, seed },
        plan,
        runs: 25,
        weather_modes: variants.length ? variants : ["day", "rain", "night"],
      });
      const res = await waitForJob<BenchmarkResult>(
        "/benchmarks",
        job,
        () => undefined,
      );
      setBenchmark(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBenchBusy(false);
    }
  }

  async function runSweep() {
    setSweepBusy(true);
    setError("");
    try {
      const res = await api<SensitivitySweepResult>("/simulations/sensitivity-sweep", {
        scenario: { ...scenario, seed },
        plan,
      });
      setSweep(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSweepBusy(false);
    }
  }

  return (
    <div className="workspace-columns reverse-columns">
      <div className="stack">
        <Panel title="Experiment Design" icon={<FlaskConical size={17} />}>
          <form className="panel-body stack" onSubmit={run}>
            <label>
              Paired runs per treatment
              <select
                value={runs}
                onChange={(e) => setRuns(Number(e.currentTarget.value))}
              >
                {[10, 25, 100, 500, 1000]
                  .filter((n) => n <= capabilities.max_experiment_runs)
                  .map((n) => (
                    <option key={n}>{n}</option>
                  ))}
              </select>
            </label>
            <label>
              Starting seed
              <input
                type="number"
                min="0"
                max="2147483647"
                value={seed}
                onChange={(e) => setSeed(Number(e.currentTarget.value))}
              />
            </label>
            <div className="check-list">
              {Object.entries(weatherNames).map(([value, name]) => (
                <label key={value} className="check-field">
                  <input
                    type="checkbox"
                    checked={variants.includes(value as Weather)}
                    onChange={(e) =>
                      setVariants(
                        e.currentTarget.checked
                          ? [...variants, value as Weather]
                          : variants.filter((v) => v !== value),
                      )
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
            <p>
              Across five treatments · {runs * 5} scenario executions. RoadPatch
              package: {plan.length} treatments.
            </p>
            {error && <ErrorBanner message={error} />}
            <button
              className="button primary"
              disabled={progress !== null || !variants.length}
            >
              <Play size={16} />
              {progress === null
                ? "Run batch experiment"
                : `Running · ${Math.round(progress * 100)}%`}
            </button>
            {progress !== null && <progress value={progress} max="1" />}
          </form>
        </Panel>
        <Panel title="Multi-Corridor Benchmark" icon={<Globe2 size={17} />}>
          <div className="panel-body stack">
            <p className="panel-note">
              Benchmark Valparai, Ooty, Village, and Rural scenarios across 25 paired seeds each.
            </p>
            <button
              type="button"
              className="button"
              disabled={benchBusy}
              onClick={() => void runBench()}
            >
              <Play size={15} />
              {benchBusy ? "Running 4 corridors…" : "Run 4-corridor benchmark"}
            </button>
            <button
              type="button"
              className="button"
              disabled={sweepBusy}
              onClick={() => void runSweep()}
            >
              <SlidersHorizontal size={15} />
              {sweepBusy ? "Stress testing…" : "Run 6-case What-If stress matrix"}
            </button>
          </div>
        </Panel>
      </div>
      <div className="stack">
        <Panel
          title="Paired Statistical Summary"
          icon={<ChartNoAxesCombined size={17} />}
          action={
            stats && (
              <select
                aria-label="Summary metric"
                value={metric}
                onChange={(e) => setMetric(e.currentTarget.value)}
              >
                {Object.entries(metrics).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )
          }
        >
          {stats ? (
            <div className="panel-body stack">
              <p>
                {stats.runs} matched seeds per treatment · {stats.sample_count}{" "}
                executions · seeds {stats.seed_start}–
                {stats.seed_start + stats.runs - 1}.
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Treatment</th>
                      <th>Mean</th>
                      <th>95% interval</th>
                      <th>N</th>
                      <th>Paired Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(stats.summary).map(([name, values]) => {
                      const item = values[metric],
                        delta = stats.paired_deltas[name]?.[metric];
                      if (!item) return null;
                      return (
                        <tr key={name}>
                          <td>{name}</td>
                          <td>{decimal(item.mean, 3)}</td>
                          <td>
                            {decimal(item.low, 3)} to {decimal(item.high, 3)}
                          </td>
                          <td>{item.n}</td>
                          <td>{decimal(delta?.mean, 3)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p>{stats.limitations}</p>
              <div className="button-row">
                {capabilities.saved_runs ? (
                  <a
                    className="button"
                    href={"/api/experiments/" + evaluation.id + "/csv"}
                    download
                  >
                    <Download size={15} /> CSV samples
                  </a>
                ) : (
                  <button
                    className="button"
                    onClick={() =>
                      downloadCsv("roadpatch-samples.csv", stats.samples)
                    }
                  >
                    <Download size={15} /> CSV samples
                  </button>
                )}
                <button
                  className="button"
                  onClick={() =>
                    download(
                      "roadpatch-experiment.json",
                      "application/json",
                      JSON.stringify(stats, null, 2),
                    )
                  }
                >
                  <Download size={15} /> JSON results
                </button>
              </div>
            </div>
          ) : (
            <Empty>
              Batch comparisons show means, paired changes, intervals and
              effective sample sizes.
            </Empty>
          )}
        </Panel>

        {stats?.encounter_transitions && (
          <Panel
            title="Contact–Conflict Shift Investigation"
            icon={<Activity size={17} />}
          >
            <div className="panel-body stack">
              <p className="panel-note">
                Because serious conflicts exclude pairs that collided in the same run, preventing a collision shifts pairs from Contact into Serious Conflict—explaining why serious conflicts can rise while contacts fall.
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Treatment</th>
                      <th>Cleared to Safe</th>
                      <th>Contact → Conflict</th>
                      <th>New Timing Conflict</th>
                      <th>Persistent Contact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(stats.encounter_transitions).map(
                      ([name, tr]) => (
                        <tr key={name}>
                          <td>{name}</td>
                          <td>{tr.contacts_avoided_to_safe}</td>
                          <td>{tr.contacts_shifted_to_conflict}</td>
                          <td>{tr.newly_induced_conflicts}</td>
                          <td>{tr.persistent_contacts}</td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>
        )}

        {stats?.weight_sensitivity && (
          <Panel
            title="Objective Weight Sensitivity"
            icon={<SlidersHorizontal size={17} />}
          >
            <div className="panel-body table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Weight Preset</th>
                    <th>Baseline</th>
                    <th>Static</th>
                    <th>Dynamic</th>
                    <th>GhostRoad</th>
                    <th>RoadPatch</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(stats.weight_sensitivity).map(
                    ([preset, row]) => (
                      <tr key={preset}>
                        <td>{preset}</td>
                        <td>{row["Baseline"]?.toFixed(1)}</td>
                        <td>{row["Static signage"]?.toFixed(1)}</td>
                        <td>{row["Dynamic advisory"]?.toFixed(1)}</td>
                        <td>{row["GhostRoad"]?.toFixed(1)}</td>
                        <td>
                          <strong>{row["RoadPatch plan"]?.toFixed(1)}</strong>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {stats?.vehicle_class_summary && (
          <Panel title="Vehicle-Class Analysis" icon={<Activity size={17} />}>
            <div className="panel-body table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Base Max km/h</th>
                    <th>Plan Max km/h</th>
                    <th>Base Contacts/veh</th>
                    <th>Plan Contacts/veh</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(stats.vehicle_class_summary.Baseline || {}).map(
                    ([kind, baseRow]) => {
                      const planRow =
                        stats.vehicle_class_summary?.["RoadPatch plan"]?.[kind];
                      return (
                        <tr key={kind}>
                          <td>{kind}</td>
                          <td>{decimal(baseRow.mean_max_speed_kmh, 1)}</td>
                          <td>{decimal(planRow?.mean_max_speed_kmh, 1)}</td>
                          <td>{baseRow.contacts_per_vehicle.toFixed(3)}</td>
                          <td>
                            {planRow
                              ? planRow.contacts_per_vehicle.toFixed(3)
                              : "—"}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {stats?.interaction_matrix?.length ? (
          <Panel
            title="Pairwise Intervention Interaction Analysis"
            icon={<SlidersHorizontal size={17} />}
          >
            <div className="panel-body stack">
              <p className="panel-note">
                Interaction residual = loss(A+B) − loss(A) − loss(B) + loss(Baseline). Negative values indicate synergy; positive values indicate diminishing returns.
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Treatment A</th>
                      <th>Treatment B</th>
                      <th>Pair Loss</th>
                      <th>Interaction Residual</th>
                      <th>Classification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.interaction_matrix.slice(0, 12).map((row, i) => (
                      <tr key={i}>
                        <td>{row.a}</td>
                        <td>{row.b}</td>
                        <td>{row.pair_loss.toFixed(2)}</td>
                        <td>
                          {row.interaction_residual > 0 ? "+" : ""}
                          {row.interaction_residual.toFixed(2)}
                        </td>
                        <td>{row.interpretation.replaceAll("_", " ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>
        ) : null}

        {stats && (
          <>
            <Panel title="Weather Sensitivity" icon={<Activity size={17} />}>
              <div className="panel-body table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Environment</th>
                      <th>Baseline loss</th>
                      <th>Plan loss</th>
                      <th>Plan contacts</th>
                      <th>Runs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(stats.sensitivity).map(([mode, data]) => (
                      <tr key={mode}>
                        <td>{weatherNames[mode as Weather]}</td>
                        <td>{decimal(data.Baseline.loss.mean, 2)}</td>
                        <td>{decimal(data["RoadPatch plan"].loss.mean, 2)}</td>
                        <td>
                          {decimal(data["RoadPatch plan"].collisions.mean, 3)}
                        </td>
                        <td>{data.Baseline.loss.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel title="Plan Failure Cases" icon={<CircleAlert size={17} />}>
              <div className="panel-body table-scroll">
                {stats.failure_cases.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Seed</th>
                        <th>Environment</th>
                        <th>Contacts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.failure_cases.map((row) => (
                        <tr key={row.seed}>
                          <td>{row.seed}</td>
                          <td>{weatherNames[row.weather as Weather]}</td>
                          <td>{row.collisions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>No contacts in this set of simulated plan runs.</p>
                )}
              </div>
            </Panel>
          </>
        )}

        {sweep && (
          <Panel
            title={`What-If Stress Matrix (Seed ${sweep.seed})`}
            icon={<SlidersHorizontal size={17} />}
          >
            <div className="panel-body stack">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Perturbation</th>
                      <th>Contacts (Base→Plan)</th>
                      <th>Conflicts (Base→Plan)</th>
                      <th>Stop Margin (m)</th>
                      <th>Min TTC (s)</th>
                      <th>Loss Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sweep.rows.map((r) => (
                      <tr key={r.stress_case}>
                        <td>{r.stress_case}</td>
                        <td>
                          {r.baseline_contacts} → {r.treated_contacts}
                        </td>
                        <td>
                          {r.baseline_conflicts} → {r.treated_conflicts}
                        </td>
                        <td>
                          {r.baseline_stop_margin_m} → {r.treated_stop_margin_m} m
                        </td>
                        <td>
                          {r.baseline_min_ttc_s ?? "—"} → {r.treated_min_ttc_s ?? "—"}
                        </td>
                        <td>{(r.treated_loss - r.baseline_loss).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="panel-note">{sweep.note}</p>
            </div>
          </Panel>
        )}

        {benchmark && (
          <Panel
            title="Multi-Corridor Benchmark (Valparai / Ooty / Village / Rural)"
            icon={<Globe2 size={17} />}
          >
            <div className="panel-body table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Corridor</th>
                    <th>Base Contacts</th>
                    <th>Plan Contacts</th>
                    <th>Contact Δ</th>
                    <th>Conflict Δ</th>
                    <th>Dangerous Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.corridors.map((c) => (
                    <tr key={c.road_id}>
                      <td>{c.road_name}</td>
                      <td>{c.baseline_contacts.toFixed(3)}</td>
                      <td>{c.plan_contacts.toFixed(3)}</td>
                      <td>{c.contact_delta.toFixed(3)}</td>
                      <td>{c.conflict_delta.toFixed(3)}</td>
                      <td>{c.dangerous_encounters_delta.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}

export function Reports({
  scenario,
  optimisation,
  experiment,
  savedRuns,
}: {
  scenario: Scenario;
  optimisation?: { id: string; result: PlanResult };
  experiment?: ResearchData;
  savedRuns: boolean;
}) {
  const [report, setReport] = useState(""),
    [busy, setBusy] = useState(false),
    [pdfBusy, setPdfBusy] = useState(false),
    [error, setError] = useState("");

  function sessionPayload() {
    const result = optimisation?.result;
    const evaluation = experiment?.result;
    return {
      scenario,
      plan: result ? overrides(result.plan) : [],
      loss:
        result?.baseline_loss != null && result.heldout_loss != null
          ? {
              baseline_loss: result.baseline_loss,
              heldout_loss: result.heldout_loss,
              held_out_seeds: result.held_out_seeds,
            }
          : undefined,
      evaluation: evaluation
        ? {
            runs: evaluation.runs,
            ...evaluation.summary["RoadPatch plan"].collisions,
          }
        : undefined,
    };
  }

  async function generate() {
    setBusy(true);
    setError("");
    const query = new URLSearchParams();
    if (optimisation) query.set("optimisation_id", optimisation.id);
    if (experiment) query.set("experiment_id", experiment.id);
    try {
      if (savedRuns) {
        setReport(await api<string>("/reports?" + query.toString(), scenario));
      } else {
        setReport(await api<string>("/reports/session", sessionPayload()));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadPdf() {
    setPdfBusy(true);
    setError("");
    const query = new URLSearchParams();
    if (optimisation) query.set("optimisation_id", optimisation.id);
    if (experiment) query.set("experiment_id", experiment.id);
    try {
      const blob = savedRuns
        ? await apiBlob("/reports/pdf?" + query.toString(), scenario)
        : await apiBlob("/reports/session/pdf", sessionPayload());
      download(`roadpatch-${scenario.road_id}-report.pdf`, "application/pdf", blob);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPdfBusy(false);
    }
  }

  useEffect(() => {
    setReport("");
  }, [scenario, optimisation, experiment]);

  return (
    <Panel
      title="Engineering Report"
      icon={<FileText size={17} />}
      action={
        <div className="button-row">
          <button
            className="button primary"
            onClick={() => void generate()}
            disabled={busy}
          >
            <FileText size={15} />
            {busy ? "Generating…" : "Generate report"}
          </button>
          <button
            type="button"
            className="button"
            onClick={() => void downloadPdf()}
            disabled={pdfBusy}
          >
            <Download size={15} />
            {pdfBusy ? "Building PDF…" : "Download PDF"}
          </button>
          {report && (
            <>
              <button
                className="button"
                onClick={() =>
                  download(
                    "roadpatch-engineering-report.md",
                    "text/markdown",
                    report,
                  )
                }
              >
                <Download size={15} /> Markdown
              </button>
              <button
                className="button"
                onClick={() =>
                  download(
                    `roadpatch-${scenario.road_id}-bundle.json`,
                    "application/json",
                    JSON.stringify(
                      {
                        scenario,
                        optimisation: optimisation?.result,
                        experiment: experiment?.result,
                        markdown_report: report,
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                <Download size={15} /> JSON
              </button>
              {experiment?.result?.samples?.length ? (
                <button
                  className="button"
                  onClick={() =>
                    downloadCsv(
                      `roadpatch-${scenario.road_id}-samples.csv`,
                      experiment.result.samples,
                    )
                  }
                >
                  <Download size={15} /> CSV
                </button>
              ) : null}
            </>
          )}
        </div>
      }
    >
      {error && <ErrorBanner message={error} />}
      {report ? (
        <article className="report-body">
          {report
            .split("\n")
            .filter(Boolean)
            .map((line, i) =>
              line.startsWith("# ") ? (
                <h2 key={i}>{line.slice(2)}</h2>
              ) : line.startsWith("## ") ? (
                <h3 key={i}>{line.slice(3)}</h3>
              ) : (
                <p key={i}>{line.replaceAll("**", "").replace(/^- /, "• ")}</p>
              ),
            )}
        </article>
      ) : (
        <Empty>
          The current corridor, Road DNA, scenario, optimisation, and research results will be compiled into Markdown, JSON, CSV, and PDF.
        </Empty>
      )}
    </Panel>
  );
}
