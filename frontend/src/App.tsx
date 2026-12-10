import {
  Activity,
  ArrowRight,
  BookOpen,
  Box,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CloudSun,
  FileText,
  FlaskConical,
  GitCompareArrows,
  Layers3,
  MapPin,
  Menu,
  Radio,
  RotateCcw,
  Settings2,
  Shield,
  Target,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import Compiler from "./Compiler";
import {
  Empty,
  ErrorBanner,
  EventTimeline,
  Hazards,
  MissionMetrics,
  Panel,
  PlaybackClock,
  ScenarioControls,
  Stage,
  Telemetry,
} from "./components";
import {
  Arena,
  Budget,
  GhostLab,
  Reports,
  Research,
  Studio,
} from "./Laboratories";
import { usePlayback } from "./playback";
import {
  initialScenario,
  type Analysis,
  type Capabilities,
  type Diagnostic,
  type Evaluation,
  type Intervention,
  type PlanResult,
  type Road,
  type RoadSummary,
  type Scenario,
  type Simulation,
  type Treatment,
} from "./types";

const pages = [
  {
    id: "mission-control",
    label: "Mission Control",
    icon: Target,
    group: "OPERATIONS",
    description:
      "Monitor corridor risk and run reproducible road safety simulations.",
  },
  {
    id: "road-compiler",
    label: "Road Compiler",
    icon: Waypoints,
    group: "OPERATIONS",
    description:
      "Inspect road geometry, estimated sight distance and segment-level safety defects.",
  },
  {
    id: "ghostroad-lab",
    label: "GhostRoad Lab",
    icon: Radio,
    group: "OPERATIONS",
    description:
      "Test cooperative perception at blind bends under noisy and unreliable communications.",
  },
  {
    id: "intervention-studio",
    label: "Intervention Studio",
    icon: Layers3,
    group: "PLANNING",
    description:
      "Place treatments on the corridor and configure their assumed costs and effects.",
  },
  {
    id: "budget-optimiser",
    label: "Budget Optimiser",
    icon: ChartNoAxesCombined,
    group: "PLANNING",
    description:
      "Compare feasible treatment packages under installation and maintenance caps.",
  },
  {
    id: "counterfactual-arena",
    label: "Counterfactual Arena",
    icon: GitCompareArrows,
    group: "PLANNING",
    description:
      "Replay matched traffic conditions and inspect the moments that change across treatments.",
  },
  {
    id: "research-lab",
    label: "Research Lab",
    icon: FlaskConical,
    group: "EVALUATION",
    description:
      "Run seeded experiments, inspect uncertainty and export reproducible samples.",
  },
  {
    id: "engineering-reports",
    label: "Engineering Reports",
    icon: FileText,
    group: "EVALUATION",
    description:
      "Generate a corridor report from the selected scenario and completed results.",
  },
] satisfies {
  id: string;
  label: string;
  icon: LucideIcon;
  group: string;
  description: string;
}[];
const groups = ["OPERATIONS", "PLANNING", "EVALUATION"];

function route() {
  const hash = window.location.hash.replace(/^#\/?/, "");
  return pages.some((p) => p.id === hash) ? hash : pages[0].id;
}

function Logo() {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <Shield size={25} strokeWidth={1.65} />
        <Activity size={15} strokeWidth={2.3} />
      </span>
      <div>
        <strong>
          BenX <span>RoadPatch</span>
        </strong>
        <small>ROAD SAFETY LAB</small>
      </div>
    </div>
  );
}

const defaultCandidate: Intervention[] = [
  { id: "markings" },
  { id: "markers" },
];

export default function App() {
  const reduceMotion = useReducedMotion();
  const [page, setPage] = useState(route),
    [drawer, setDrawer] = useState(false),
    [settings, setSettings] = useState(false);
  const [scenario, setScenario] = useState<Scenario>(initialScenario);
  const activeScenario = useRef(scenario);
  const [draft, setDraft] = useState<Scenario>(initialScenario),
    [roads, setRoads] = useState<RoadSummary[]>([]);
  const [road, setRoad] = useState<Road>(),
    [analysis, setAnalysis] = useState<Analysis>(),
    [baseline, setBaseline] = useState<Simulation>();
  const [library, setLibrary] = useState<Treatment[]>([]),
    [candidate, setCandidate] = useState<Intervention[]>(defaultCandidate);
  const [optimised, setOptimised] = useState<{
      result: PlanResult;
      id: string;
    }>(),
    [evaluation, setEvaluation] = useState<{
      result: Evaluation;
      id: string;
    }>();
  const [budget, setBudget] = useState(175000),
    [maintenance, setMaintenance] = useState(28000),
    [robustness, setRobustness] = useState(0.4);
  const [variant, setVariant] = useState("delineation"),
    [selectedCode, setSelectedCode] = useState("");
  const [status, setStatus] = useState<"connecting" | "connected" | "offline">(
      "connecting",
    ),
    [error, setError] = useState("");
  const [refetch, setRefetch] = useState(0);
  const [capabilities, setCapabilities] = useState<Capabilities>({
    saved_runs: true,
    max_experiment_runs: 1000,
  });
  const current = pages.find((p) => p.id === page) ?? pages[0];
  const resetPlayback = () => {
    const state = usePlayback.getState();
    state.setPlaying(false);
    state.setTime(0);
  };
  const setChanges = useCallback((changes: Partial<Scenario>) => {
    const next = { ...activeScenario.current, ...changes };
    activeScenario.current = next;
    setScenario(next);
    setOptimised(undefined);
    setEvaluation(undefined);
  }, []);
  const navigate = useCallback((id: string) => {
    setDrawer(false);
    if (id === route()) return;
    window.location.hash = id;
  }, []);
  useEffect(() => {
    function changed() {
      setPage(route());
      window.scrollTo(0, 0);
      usePlayback.getState().setPlaying(false);
    }
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettings(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    Promise.all([
      api<RoadSummary[]>("/roads", undefined, abort.signal),
      api<Treatment[]>("/interventions", undefined, abort.signal),
      api<Capabilities>("/capabilities", undefined, abort.signal),
    ])
      .then(([list, items, settings]) => {
        setCapabilities(settings);
        setRoads(list);
        setLibrary(items);
        setStatus("connected");
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setStatus("offline");
          setError(e.message);
        }
      });
    return () => abort.abort();
  }, [refetch]);
  useEffect(() => {
    const abort = new AbortController();
    setRoad(undefined);
    setSelectedCode("");
    api<Road>("/roads/" + scenario.road_id, undefined, abort.signal)
      .then(setRoad)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => abort.abort();
  }, [scenario.road_id, refetch]);
  useEffect(() => {
    const abort = new AbortController();
    const suffix =
      "?weather=" +
      scenario.weather +
      (scenario.speed !== null ? "&speed=" + scenario.speed : "");
    setAnalysis(undefined);
    setBaseline(undefined);
    resetPlayback();
    Promise.all([
      api<Analysis>(
        "/roads/" + scenario.road_id + "/analysis" + suffix,
        undefined,
        abort.signal,
      ),
      api<Simulation>("/simulations", { scenario, plan: [] }, abort.signal),
    ])
      .then(([next, simulation]) => {
        setAnalysis(next);
        setBaseline(simulation);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => abort.abort();
  }, [scenario, refetch]);
  function selectRoad(id: string) {
    setCandidate(candidate.map(({ at, ...item }) => item));
    setVariant("delineation");
    setChanges({ road_id: id, speed: null });
  }
  function importRoad(imported: Road) {
    setRoads([...roads, imported]);
    selectRoad(imported.id);
  }
  function openReplay(value = "delineation") {
    setVariant(value);
    resetPlayback();
    navigate("counterfactual-arena");
  }
  function openCompiler(diagnostic?: Diagnostic) {
    if (diagnostic) setSelectedCode(diagnostic.code);
    navigate("road-compiler");
  }

  return (
    <>
      <PlaybackClock />
      <header className="topbar">
        <button
          className="icon mobile-toggle"
          aria-label="Open navigation"
          onClick={() => setDrawer(!drawer)}
        >
          <Menu size={21} />
        </button>
        <a href="#mission-control" aria-label="BenX RoadPatch home">
          <Logo />
        </a>
        <div className="top-context">
          <span className="top-divider" />
          <span>Engineering Workspace</span>
          <ChevronRight size={14} />
          <strong>{current.label}</strong>
        </div>
        <div className="top-actions">
          <a className="top-link" href="/docs" target="_blank" rel="noreferrer">
            <BookOpen size={15} /> <span>API Docs</span>
          </a>
          <span className={"api-status " + status}>
            <i />
            {status === "connected"
              ? "Engine online"
              : status === "connecting"
                ? "Connecting"
                : "Engine offline"}
          </span>
        </div>
      </header>
      <div className="shell">
        <aside className={"sidebar " + (drawer ? "show" : "")}>
          <nav aria-label="Workspace navigation">
            {groups.map((group) => (
              <div className="nav-group" key={group}>
                <div className="nav-label">{group}</div>
                {pages
                  .filter((p) => p.group === group)
                  .map((item) => (
                    <a
                      href={"#" + item.id}
                      key={item.id}
                      className={
                        "nav-item " + (page === item.id ? "active" : "")
                      }
                      aria-current={page === item.id ? "page" : undefined}
                      onClick={() => setDrawer(false)}
                    >
                      <item.icon size={17} />
                      <span>{item.label}</span>
                      {page === item.id && (
                        <ChevronRight size={14} className="nav-arrow" />
                      )}
                    </a>
                  ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-source">
              <span>
                <Shield size={15} />
              </span>
              <div>
                <strong>Research prototype</strong>
                <small>Simulated safety outcomes</small>
              </div>
            </div>
            <small className="side-version">
              BENX ROADPATCH <span>V0.1</span>
            </small>
          </div>
        </aside>
        {drawer && (
          <button
            className="drawer-mask"
            aria-label="Close navigation"
            onClick={() => setDrawer(false)}
          />
        )}
        <main>
          <div className="page-header">
            <div>
              <div className="page-overline">
                <current.icon size={14} />
                {current.group}
              </div>
              <h1>{current.label}</h1>
              <p>{current.description}</p>
            </div>
            <div className="page-actions">
              <label className="corridor-select">
                <MapPin size={17} />
                <select
                  aria-label="Road corridor"
                  value={scenario.road_id}
                  onChange={(e) => selectRoad(e.currentTarget.value)}
                >
                  {!roads.length && (
                    <option value="valparai">Valparai Ghat · Hairpin 07</option>
                  )}
                  {roads.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} />
              </label>
              <button
                className="button scenario-button"
                onClick={() => {
                  setDraft(scenario);
                  setSettings(true);
                }}
              >
                <Settings2 size={17} />
                <span>Scenario</span>
              </button>
            </div>
          </div>
          {error && (
            <ErrorBanner message={error} onDismiss={() => setError("")} />
          )}
          {status === "offline" && (
            <button
              className="button"
              onClick={() => {
                setError("");
                setStatus("connecting");
                setRefetch(refetch + 1);
              }}
            >
              Reconnect to engine
            </button>
          )}
          {page === "mission-control" && (
            <div className="stack mission">
              <MissionMetrics analysis={analysis} road={road} />
              <div className="mission-grid">
                <div className="stack">
                  {road ? (
                    <Stage
                      road={road}
                      scenario={scenario}
                      simulation={baseline}
                    />
                  ) : (
                    <Panel title="Digital Twin" icon={<Box size={17} />}>
                      <div className="scene loading-scene">
                        <Empty>Loading corridor geometry…</Empty>
                      </div>
                    </Panel>
                  )}
                  <EventTimeline
                    events={baseline?.events || []}
                    onReplay={() => openReplay()}
                  />
                </div>
                <div className="stack">
                  <Telemetry simulation={baseline} scenario={scenario} />
                  <Hazards analysis={analysis} onOpen={openCompiler} />
                  <Panel
                    title="Intervention Status"
                    icon={<ClipboardList size={17} />}
                  >
                    <div className="intervention-state">
                      <span className="status-dot" />
                      <div>
                        <strong>Baseline active</strong>
                        <p>Existing road conditions</p>
                      </div>
                      <button
                        className="icon bare"
                        aria-label="Open Intervention Studio"
                        onClick={() => navigate("intervention-studio")}
                      >
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </Panel>
                </div>
              </div>
            </div>
          )}
          {road && page === "road-compiler" && (
            <Compiler
              key={road.id}
              road={road}
              analysis={analysis}
              selectedCode={selectedCode}
              onDiagnose={setSelectedCode}
              onImport={importRoad}
              canSave={capabilities.saved_runs}
            />
          )}
          {road && page === "ghostroad-lab" && (
            <GhostLab
              road={road}
              scenario={scenario}
              setScenario={setChanges}
            />
          )}
          {road && page === "intervention-studio" && (
            <Studio
              road={road}
              scenario={scenario}
              baseline={baseline}
              candidate={candidate}
              setCandidate={setCandidate}
              library={library}
              onCompare={() => openReplay("candidate")}
            />
          )}
          {road && page === "budget-optimiser" && (
            <Budget
              scenario={scenario}
              candidate={candidate}
              library={library}
              result={optimised?.result}
              budget={budget}
              maintenance={maintenance}
              robustness={robustness}
              setBudget={setBudget}
              setMaintenance={setMaintenance}
              setRobustness={setRobustness}
              setResult={(result, id) => {
                if (activeScenario.current === scenario)
                  setOptimised({ result, id });
              }}
              onCompare={() => openReplay("optimised")}
            />
          )}
          {road && page === "counterfactual-arena" && (
            <Arena
              road={road}
              scenario={scenario}
              baseline={baseline}
              candidate={candidate}
              optimised={optimised?.result}
              variant={variant}
              setVariant={setVariant}
            />
          )}
          {road && page === "research-lab" && (
            <Research
              scenario={scenario}
              candidate={candidate}
              optimised={optimised?.result}
              evaluation={evaluation}
              capabilities={capabilities}
              setEvaluation={(completed) => {
                if (activeScenario.current === scenario)
                  setEvaluation(completed);
              }}
            />
          )}
          {road && page === "engineering-reports" && (
            <Reports
              scenario={scenario}
              optimisation={optimised}
              experiment={evaluation}
              savedRuns={capabilities.saved_runs}
            />
          )}
          <footer className="content-footer">
            <span>BenX RoadPatch</span>
            <span>Fix the road before it costs a life.</span>
          </footer>
        </main>
      </div>
      {settings && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSettings(false);
          }}
        >
          <motion.section
            className="modal panel"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="scenario-title"
          >
            <div className="panel-head">
              <div>
                <CloudSun size={18} />
                <h2 id="scenario-title">Scenario Configuration</h2>
              </div>
              <button
                className="icon bare"
                aria-label="Close scenario"
                onClick={() => setSettings(false)}
              >
                <X size={20} />
              </button>
            </div>
            <form
              className="panel-body stack"
              onSubmit={(e) => {
                e.preventDefault();
                setChanges(draft);
                setSettings(false);
              }}
            >
              <ScenarioControls
                scenario={draft}
                advanced
                onChange={(changes) => setDraft({ ...draft, ...changes })}
              />
              <div className="button-row">
                <button
                  className="button"
                  type="button"
                  onClick={() =>
                    setDraft({ ...initialScenario, road_id: scenario.road_id })
                  }
                >
                  <RotateCcw size={15} /> Reset defaults
                </button>
                <button className="button primary">Apply scenario</button>
              </div>
            </form>
          </motion.section>
        </div>
      )}
    </>
  );
}
