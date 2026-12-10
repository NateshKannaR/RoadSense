import {
  Activity,
  ChartNoAxesCombined,
  Check,
  CircleAlert,
  ClipboardList,
  Coins,
  Download,
  FileText,
  FlaskConical,
  ListChecks,
  Play,
  Radio,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, decimal, download, downloadCsv, INR, waitForJob } from "./api";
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
  type Capabilities,
  type Evaluation,
  type Intervention,
  type Job,
  type PlanResult,
  type Road,
  type Scenario,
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
  return (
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
              {state?.status === "CONFLICT"
                ? "Fresh roadside observations predict opposing trajectories at the focus segment."
                : "Coverage gaps, data loss and stale observations keep the advisory conservative."}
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
  );
}

export function Studio({
  road,
  scenario,
  candidate,
  setCandidate,
  library,
  onCompare,
}: Shared & PlanProps & { onCompare: () => void }) {
  const [selected, select] = useState("");
  const [result, setResult] = useState<Simulation>(),
    [error, setError] = useState("");
  const item = library.find((i) => i.id === selected) || library[0];
  const active = candidate.find((i) => i.id === item?.id);
  const attributes = { ...item, ...active };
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
    setCandidate(
      candidate.some((i) => i.id === id)
        ? candidate.filter((i) => i.id !== id)
        : [...candidate, { id }],
    );
    select(id);
  }
  function update(values: Partial<Intervention>) {
    if (active)
      setCandidate(
        candidate.map((i) => (i.id === active.id ? { ...i, ...values } : i)),
      );
  }
  const cost = candidate.reduce(
    (total, i) =>
      total + (i.cost ?? library.find((l) => l.id === i.id)?.cost ?? 0),
    0,
  );
  return (
    <div className="workspace-columns">
      <div className="stack">
        {error && <ErrorBanner message={error} />}
        <Stage
          road={road}
          simulation={result}
          scenario={scenario}
          title="Treatment Placement Preview"
        />
        <Panel
          title="Intervention Parameters"
          icon={<Wrench size={17} />}
          action={
            item && (
              <button className="button small" onClick={() => toggle(item.id)}>
                {active ? "Remove from plan" : "Add to plan"}
              </button>
            )
          }
        >
          {item && (
            <div className="panel-body stack">
              <h3>{item.name}</h3>
              <p>
                {item.condition}. {item.constraint}.
              </p>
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
        <Panel title="Working Package" icon={<ClipboardList size={17} />}>
          <div className="panel-body stack">
            <p>
              {candidate.length} treatments · {INR(cost)} installation
            </p>
            <button
              className="button primary"
              onClick={onCompare}
              disabled={!candidate.length}
            >
              <Play size={15} /> Compare package
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function Budget({
  scenario,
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
  return (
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
                onChange={(e) => setMaintenance(Number(e.currentTarget.value))}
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
                onChange={(e) => setRobustness(Number(e.currentTarget.value))}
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
                {result.status} Installation cap {INR(result.budget)} · annual
                cap {INR(result.maintenance_cap)}.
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
                seeds {result.held_out_seeds.join(", ")}. Greedy training loss{" "}
                {decimal(result.greedy_loss, 2)}.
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
          title="Cost–Safety Frontier"
          icon={<ChartNoAxesCombined size={17} />}
        >
          {result?.frontier.length ? (
            <div className="chart-body">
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
                Frontier of measured shortlisted plans. Lower loss is preferred.
              </p>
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
            <Empty>Frontier points appear after candidate evaluation.</Empty>
          )}
        </Panel>
        {result && (
          <Panel title="Treatment Selection" icon={<ListChecks size={17} />}>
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
  const [after, setAfter] = useState<Simulation>(),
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
    setAfter(undefined);
    setError("");
    api<Simulation>("/simulations", { scenario, plan }, controller.signal)
      .then(setAfter)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [scenario, variant, candidate, optimised, selection]);
  const signature =
    baseline?.events.find((e) => e.type === "collision") ||
    baseline?.events.find((e) => e.type === "conflict");
  const replayJump = () => {
    setPlaying(false);
    setTime(Math.max(0, (signature?.time ?? 3) - 2));
  };
  const here = (simulation: Simulation | undefined) =>
    simulation?.events.filter((e) => e.time <= time).at(-1)?.message ||
    "No recorded event at this time";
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
  return (
    <div className="stack">
      <Panel
        title="RoadPatch Replay"
        icon={<RotateCcw size={17} />}
        action={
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
                  " s."
                : "No baseline contact or serious conflict recorded."}
            </p>
          </div>
          <button className="button primary" onClick={replayJump}>
            <RotateCcw size={15} /> Rewind to event
          </button>
        </div>
        <TimeControls
          events={[...(baseline?.events || []), ...(after?.events || [])].sort(
            (a, b) => a.time - b.time,
          )}
        />
      </Panel>
      {error && <ErrorBanner message={error} />}
      <div className="arena-grid">
        <div className="stack small-gap">
          <Stage
            key="baseline"
            road={road}
            simulation={baseline}
            scenario={scenario}
            compact
            title="Baseline · Existing road"
          />
          <div className="arena-event">
            <i />
            {here(baseline)}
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
      <div className="workspace-columns">
        <Panel title="Paired Outcome" icon={<Activity size={17} />}>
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
                  const before = baseline?.metrics[key],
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
        <Panel title="Modelled Mechanism" icon={<Shield size={17} />}>
          <div className="panel-body stack">
            <p>{selection.mechanism}</p>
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
            </p>
            <p>
              Timing changes can improve or worsen a particular encounter. Use
              the Research Lab for sample-level uncertainty.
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
  const metrics: Record<string, string> = {
    collisions: "Simulated contacts",
    conflicts: "Serious conflicts",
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
  return (
    <div className="workspace-columns reverse-columns">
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
    [error, setError] = useState("");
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
        const result = optimisation?.result;
        const evaluation = experiment?.result;
        setReport(
          await api<string>("/reports/session", {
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
          }),
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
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
          {report && (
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
          The current corridor, scenario and completed analyses will be
          included.
        </Empty>
      )}
    </Panel>
  );
}
