import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  Box,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CloudSun,
  Command,
  FileText,
  FlaskConical,
  GitCompareArrows,
  Globe2,
  Layers3,
  MapPin,
  Menu,
  Moon,
  Presentation,
  Radio,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  Sparkles,
  Sun,
  Target,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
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

const Compiler = lazy(() => import("./Compiler"));
const DistrictIntelligence = lazy(() =>
  import("./DistrictIntel").then((m) => ({ default: m.DistrictIntelligence })),
);
const CopilotPanel = lazy(() =>
  import("./DistrictIntel").then((m) => ({ default: m.CopilotPanel })),
);
const JudgeMode = lazy(() =>
  import("./DistrictIntel").then((m) => ({ default: m.JudgeMode })),
);
const ValidationWorkbench = lazy(() =>
  import("./DistrictIntel").then((m) => ({ default: m.ValidationWorkbench })),
);
const Arena = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.Arena })),
);
const Budget = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.Budget })),
);
const GhostLab = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.GhostLab })),
);
const Reports = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.Reports })),
);
const Research = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.Research })),
);
const Studio = lazy(() =>
  import("./Laboratories").then((m) => ({ default: m.Studio })),
);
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
  type ValidationResult,
} from "./types";

const pages = [
  {
    id: "mission-control",
    label: "Mission Control",
    icon: Target,
    group: "OPERATIONS",
    description:
      "Explore corridor risk, inspect vehicles and replay traffic scenarios.",
  },
  {
    id: "district-intelligence",
    label: "District Intelligence",
    icon: Globe2,
    group: "OPERATIONS",
    description:
      "Compare regional corridors, inspect data provenance, and launch corridor simulations.",
  },
  {
    id: "road-compiler",
    label: "Road DNA · Compiler",
    icon: Waypoints,
    group: "OPERATIONS",
    description:
      "Inspect structural Road DNA fingerprints, sight distance, and segment-level safety defects.",
  },
  {
    id: "ghostroad-lab",
    label: "GhostRoad 2.0 Lab",
    icon: Radio,
    group: "OPERATIONS",
    description:
      "Test cooperative perception at blind bends under noisy and unreliable communications.",
  },
  {
    id: "intervention-studio",
    label: "AutoDesign Studio",
    icon: Layers3,
    group: "PLANNING",
    description:
      "Place treatments on the corridor with undo/redo, saved designs, and assumed cost-effect comparison.",
  },
  {
    id: "budget-optimiser",
    label: "Budget Optimiser",
    icon: ChartNoAxesCombined,
    group: "PLANNING",
    description:
      "Optimise corridor and multi-corridor packages under installation and annual maintenance caps.",
  },
  {
    id: "counterfactual-arena",
    label: "Counterfactual Arena",
    icon: GitCompareArrows,
    group: "PLANNING",
    description:
      "Accident Time Machine: replay matched initial seeds side by side and inspect trace deltas.",
  },
  {
    id: "research-lab",
    label: "Research Lab",
    icon: FlaskConical,
    group: "EVALUATION",
    description:
      "Run seeded experiments, inspect contact-conflict shifts, and export reproducible samples.",
  },
  {
    id: "validation-workbench",
    label: "Validation Workbench",
    icon: ClipboardCheck,
    group: "EVALUATION",
    description:
      "Compare model outputs against surveyed speeds, visibility, and aggregate collision records.",
  },
  {
    id: "safety-copilot",
    label: "Road Safety Copilot",
    icon: Bot,
    group: "EVALUATION",
    description:
      "Ask deterministic, evidence-grounded engineering questions about risks, budgets, and conflicts.",
  },
  {
    id: "engineering-reports",
    label: "Engineering Reports",
    icon: FileText,
    group: "EVALUATION",
    description:
      "Export downloadable PDF, Markdown, JSON, and CSV engineering dossiers.",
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

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <Shield size={25} strokeWidth={1.65} />
        <Activity size={15} strokeWidth={2.3} />
      </span>
      {!compact && (
        <div>
          <strong>
            BenX <span>RoadPatch</span>
          </strong>
          <small>IITM ROAD SAFETY 2027</small>
        </div>
      )}
    </div>
  );
}

const defaultCandidate: Intervention[] = [
  { id: "markings" },
  { id: "markers" },
];

export default function App() {
  const osReduceMotion = useReducedMotion();
  const [reducedMotionPref, setReducedMotionPref] = useState(
    () => localStorage.getItem("roadpatch_reduced_motion") === "1",
  );
  const reduceMotion = Boolean(osReduceMotion || reducedMotionPref);
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    localStorage.getItem("roadpatch_theme") === "light" ? "light" : "dark",
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [judgeMode, setJudgeMode] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  const [page, setPage] = useState(route),
    [drawer, setDrawer] = useState(false),
    [settings, setSettings] = useState(false);
  const [scenario, setScenario] = useState<Scenario>(initialScenario);
  const activeScenario = useRef(scenario);
  const [draft, setDraft] = useState<Scenario>(initialScenario),
    [roads, setRoads] = useState<RoadSummary[]>([]);
  const [road, setRoad] = useState<Road>(),
    [analysis, setAnalysis] = useState<Analysis>(),
    [baseline, setBaseline] = useState<Simulation>(),
    [counterfactualSim, setCounterfactualSim] = useState<Simulation>(),
    [missionMode, setMissionMode] = useState<"baseline" | "counterfactual">(
      "baseline",
    );
  const [library, setLibrary] = useState<Treatment[]>([]),
    [candidate, setCandidate] = useState<Intervention[]>(defaultCandidate);
  const [optimised, setOptimised] = useState<{
      result: PlanResult;
      id: string;
    }>(),
    [evaluation, setEvaluation] = useState<{
      result: Evaluation;
      id: string;
    }>(),
    [validation, setValidation] = useState<ValidationResult>();
  const [budget, setBudget] = useState(175000),
    [maintenance, setMaintenance] = useState(28000),
    [robustness, setRobustness] = useState(0.4);
  const [variant, setVariant] = useState("delineation"),
    [selectedCode, setSelectedCode] = useState("");
  const [focusChainage, setFocusChainage] = useState<number | null>(null);
  const [inspectedVehicle, setInspectedVehicle] = useState("");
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("roadpatch_theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.motion = reduceMotion ? "reduced" : "full";
    localStorage.setItem(
      "roadpatch_reduced_motion",
      reducedMotionPref ? "1" : "0",
    );
  }, [reduceMotion, reducedMotionPref]);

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
    setPaletteOpen(false);
    setPage(id);
    if (id !== route()) window.location.hash = id;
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
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery("");
      }
      if (event.key === "Escape") {
        setSettings(false);
        setPaletteOpen(false);
        setJudgeMode(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    Promise.all([
      api<RoadSummary[]>("/roads", undefined, abort.signal),
      api<Treatment[]>("/interventions", undefined, abort.signal),
      api<Capabilities>("/capabilities", undefined, abort.signal),
    ])
      .then(([list, items, caps]) => {
        setCapabilities(caps);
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
    setFocusChainage(null);
    setInspectedVehicle("");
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

  const missionPlan = useMemo(
    () =>
      optimised?.result.plan.length
        ? optimised.result.plan
        : candidate.length
          ? candidate
          : defaultCandidate,
    [optimised, candidate],
  );
  const missionPlanSource = optimised?.result.plan.length
    ? "MILP Optimal"
    : candidate.length
      ? "Studio Plan"
      : "Delineation + Markers";
  useEffect(() => {
    if (!baseline) {
      setCounterfactualSim(undefined);
      return;
    }
    const abort = new AbortController();
    api<Simulation>(
      "/simulations",
      { scenario, plan: missionPlan },
      abort.signal,
    )
      .then((sim) => {
        if (activeScenario.current === scenario) setCounterfactualSim(sim);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setCounterfactualSim(undefined);
      });
    return () => abort.abort();
  }, [baseline, scenario, missionPlan, refetch]);

  const activeMissionSim =
    missionMode === "counterfactual" && counterfactualSim
      ? counterfactualSim
      : baseline;

  function selectRoad(id: string) {
    setCandidate(candidate.map(({ at, ...item }) => item));
    setVariant("delineation");
    setMissionMode("baseline");
    setChanges({ road_id: id, speed: null });
  }
  function importRoad(imported: Road) {
    setRoads((prev) => [...prev, imported]);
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
  function focusTwinAt(chainage: number) {
    setFocusChainage(chainage);
    navigate("mission-control");
  }

  const commandActions = useMemo(() => {
    const navItems = pages.map((p) => ({
      id: "nav-" + p.id,
      title: `Go to ${p.label}`,
      subtitle: p.description,
      group: p.group,
      run: () => navigate(p.id),
    }));
    const roadItems = roads.map((r) => ({
      id: "road-" + r.id,
      title: `Switch corridor: ${r.name}`,
      subtitle: `${r.region} · ${(r.length / 1000).toFixed(2)} km`,
      group: "CORRIDORS",
      run: () => {
        selectRoad(r.id);
        setPaletteOpen(false);
      },
    }));
    const utilItems = [
      {
        id: "act-judge",
        title: "Launch Judge Mode (2-Minute Demo)",
        subtitle: "Guided 6-step hackathon presentation sequence",
        group: "ACTIONS",
        run: () => {
          setPaletteOpen(false);
          setJudgeMode(true);
        },
      },
      {
        id: "act-theme",
        title: `Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`,
        subtitle: "Toggle high-contrast light or dark engineering surface",
        group: "ACTIONS",
        run: () => {
          setTheme((t) => (t === "dark" ? "light" : "dark"));
          setPaletteOpen(false);
        },
      },
      {
        id: "act-motion",
        title: `${reducedMotionPref ? "Disable" : "Enable"} Reduced Motion`,
        subtitle: "Toggle UI transition animations",
        group: "ACTIONS",
        run: () => {
          setReducedMotionPref((v) => !v);
          setPaletteOpen(false);
        },
      },
      {
        id: "act-scenario",
        title: "Open Scenario Configuration",
        subtitle: "Adjust weather, traffic composition, seed, and vehicle dynamics",
        group: "ACTIONS",
        run: () => {
          setDraft(scenario);
          setPaletteOpen(false);
          setSettings(true);
        },
      },
    ];
    return [...utilItems, ...navItems, ...roadItems].filter((item) =>
      `${item.title} ${item.subtitle} ${item.group}`
        .toLowerCase()
        .includes(paletteQuery.toLowerCase()),
    );
  }, [roads, theme, reducedMotionPref, scenario, paletteQuery, navigate]);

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
          <span className="top-telemetry-chip">
            Seed {scenario.seed} · {scenario.weather}
          </span>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className="button small cmd-trigger"
            onClick={() => {
              setPaletteQuery("");
              setPaletteOpen(true);
            }}
            aria-label="Open command palette"
          >
            <Search size={14} />
            <span>Search</span>
            <kbd>Ctrl+K</kbd>
          </button>
          <button
            type="button"
            className="button small primary"
            onClick={() => setJudgeMode(true)}
          >
            <Presentation size={14} />
            <span>Judge Mode</span>
          </button>
          <button
            type="button"
            className="icon"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className={"icon " + (reducedMotionPref ? "active" : "")}
            aria-label="Toggle reduced motion"
            title="Toggle reduced motion"
            onClick={() => setReducedMotionPref(!reducedMotionPref)}
          >
            <Sparkles size={15} />
          </button>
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
      <div className={"shell" + (sidebarCollapsed ? " collapsed" : "")}>
        <aside
          className={
            "sidebar " +
            (drawer ? "show " : "") +
            (sidebarCollapsed ? "is-collapsed" : "")
          }
        >
          <div className="sidebar-collapse-row">
            <button
              type="button"
              className="icon collapse-btn"
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            >
              {sidebarCollapsed ? (
                <ChevronRight size={15} />
              ) : (
                <ChevronLeft size={15} />
              )}
            </button>
          </div>
          <nav aria-label="Workspace navigation">
            {groups.map((group) => (
              <div className="nav-group" key={group}>
                {!sidebarCollapsed && <div className="nav-label">{group}</div>}
                {pages
                  .filter((p) => p.group === group)
                  .map((item) => (
                    <a
                      href={"#" + item.id}
                      key={item.id}
                      title={item.label}
                      className={
                        "nav-item " + (page === item.id ? "active" : "")
                      }
                      aria-current={page === item.id ? "page" : undefined}
                      onClick={() => setDrawer(false)}
                    >
                      <item.icon size={17} />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                      {!sidebarCollapsed &&
                        item.id === "road-compiler" &&
                        analysis?.diagnostics.length ? (
                        <span className="nav-badge">{analysis.diagnostics.length}</span>
                      ) : null}
                      {!sidebarCollapsed && page === item.id && (
                        <ChevronRight size={14} className="nav-arrow" />
                      )}
                    </a>
                  ))}
              </div>
            ))}
          </nav>
          {!sidebarCollapsed && (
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
                BENX ROADPATCH <span>V2.0</span>
              </small>
            </div>
          )}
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
              {page === "mission-control" && (
                <button
                  type="button"
                  className={"button" + (!hudVisible ? " primary" : "")}
                  onClick={() => setHudVisible(!hudVisible)}
                  title="Toggle Mission Control telemetry wing"
                >
                  <Presentation size={16} /><span>{hudVisible ? "Cinema mode" : "Show telemetry"}</span>
                </button>
              )}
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
              <div
                className="corridor-strip"
                role="group"
                aria-label="Corridor quick selector"
              >
                <span className="strip-label">CORRIDORS</span>
                <div className="strip-pills">
                  {[
                    { id: "valparai", label: "Valparai Hairpin 07", tag: "Benchmark" },
                    { id: "valparai-sh78-real", label: "SH-78 Valparai", tag: "OSM+DEM" },
                    { id: "kolli-hills-real", label: "Kolli Hills", tag: "OSM+DEM" },
                    { id: "ooty-kalhatti-real", label: "Kalhatti Ooty", tag: "OSM+DEM" },
                    { id: "thoppur-nh44-real", label: "NH-44 Thoppur", tag: "OSM+DEM" },
                  ]
                    .filter((item) => roads.some((r) => r.id === item.id))
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={
                          "strip-pill" +
                          (scenario.road_id === item.id ? " active" : "")
                        }
                        onClick={() => selectRoad(item.id)}
                      >
                        <span>{item.label}</span>
                        <small
                          className={
                            item.tag === "OSM+DEM" ? "tag-real" : "tag-bench"
                          }
                        >
                          {item.tag}
                        </small>
                      </button>
                    ))}
                  <button
                    type="button"
                    className="strip-pill strip-more"
                    onClick={() => navigate("district-intelligence")}
                  >
                    <span>District Map ({roads.length})</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
              </div>
              <MissionMetrics analysis={analysis} road={road} />
              <div className={"mission-grid" + (!hudVisible ? " cinema" : "")}>
                <div className="stack">
                  {road ? (
                    <Stage
                      road={road}
                      scenario={scenario}
                      simulation={activeMissionSim}
                      variant={
                        missionMode === "counterfactual"
                          ? "intervention"
                          : "baseline"
                      }
                      title={
                        missionMode === "counterfactual"
                          ? `Digital Twin · ${missionPlanSource}`
                          : "Digital Twin"
                      }
                      analysis={analysis}
                      focusChainage={focusChainage}
                      onClearFocus={() => setFocusChainage(null)}
                      inspectedVehicle={inspectedVehicle}
                      onInspectVehicle={(id) =>
                        setInspectedVehicle((cur) => (cur === id ? "" : id))
                      }
                      onWeatherChange={(weather) => setChanges({ weather })}
                    />
                  ) : (
                    <Panel title="Digital Twin" icon={<Box size={17} />}>
                      <div className="scene loading-scene">
                        <Empty>Loading corridor geometry…</Empty>
                      </div>
                    </Panel>
                  )}
                  <EventTimeline
                    events={activeMissionSim?.events || []}
                    onReplay={() =>
                      openReplay(
                        missionMode === "counterfactual" && optimised
                          ? "optimised"
                          : missionMode === "counterfactual"
                            ? "candidate"
                            : "delineation",
                      )
                    }
                  />
                </div>
                {hudVisible && (
                  <div className="stack mission-wing">
                    <Telemetry
                      simulation={activeMissionSim}
                      scenario={scenario}
                      inspectedVehicle={inspectedVehicle}
                      onInspectVehicle={(id) =>
                        setInspectedVehicle((cur) => (cur === id ? "" : id))
                      }
                    />
                    <Hazards analysis={analysis} onOpen={openCompiler} />
                    <Panel
                      title="Counterfactual Twin"
                      icon={<ClipboardList size={17} />}
                      action={
                        <span className="count-chip">{missionPlanSource}</span>
                      }
                    >
                      <div className="twin-mode-toggle" role="group" aria-label="Mission twin mode">
                        <button
                          type="button"
                          className={
                            "mode-btn" +
                            (missionMode === "baseline" ? " active" : "")
                          }
                          aria-pressed={missionMode === "baseline"}
                          onClick={() => setMissionMode("baseline")}
                        >
                          Baseline (As-Is)
                        </button>
                        <button
                          type="button"
                          className={
                            "mode-btn" +
                            (missionMode === "counterfactual" ? " active" : "")
                          }
                          aria-pressed={missionMode === "counterfactual"}
                          disabled={!counterfactualSim}
                          onClick={() => setMissionMode("counterfactual")}
                        >
                          With RoadPatch
                        </button>
                      </div>
                      {baseline && counterfactualSim ? (
                        <div className="mission-delta-grid">
                          <div>
                            <small>Contacts</small>
                            <strong
                              className={
                                counterfactualSim.metrics.collisions <
                                baseline.metrics.collisions
                                  ? "delta-good"
                                  : ""
                              }
                            >
                              {baseline.metrics.collisions} →{" "}
                              {counterfactualSim.metrics.collisions}
                            </strong>
                          </div>
                          <div>
                            <small>Conflicts</small>
                            <strong>
                              {baseline.metrics.conflicts} →{" "}
                              {counterfactualSim.metrics.conflicts}
                            </strong>
                          </div>
                          <div>
                            <small>Stop margin</small>
                            <strong>
                              {baseline.metrics.min_stopping_margin != null
                                ? baseline.metrics.min_stopping_margin.toFixed(1)
                                : "—"}{" "}
                              →{" "}
                              {counterfactualSim.metrics.min_stopping_margin != null
                                ? counterfactualSim.metrics.min_stopping_margin.toFixed(1)
                                : "—"}{" "}
                              m
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <div className="intervention-state">
                          <span className="status-dot" />
                          <div>
                            <strong>Baseline active</strong>
                            <p>Computing matched counterfactual preview…</p>
                          </div>
                        </div>
                      )}
                      <div className="mission-wing-actions">
                        <button
                          type="button"
                          className="button small primary"
                          onClick={() =>
                            openReplay(optimised ? "optimised" : "candidate")
                          }
                        >
                          <GitCompareArrows size={14} /> Side-by-Side
                        </button>
                        <button
                          type="button"
                          className="button small"
                          onClick={() => navigate("intervention-studio")}
                        >
                          <Layers3 size={14} /> Tune Studio
                        </button>
                      </div>
                    </Panel>
                  </div>
                )}
              </div>
            </div>
          )}
          <Suspense
            fallback={
              <Panel title="Workspace" icon={<Box size={17} />}>
                <Empty>Loading workspace module…</Empty>
              </Panel>
            }
          >
            {page === "district-intelligence" && (
              <DistrictIntelligence
                weather={scenario.weather}
                activeRoadId={scenario.road_id}
                canSave={capabilities.saved_runs}
                onLaunchRoad={(id) => {
                  selectRoad(id);
                  navigate("mission-control");
                }}
                onBatchImported={(imported) =>
                  setRoads((prev) => [...prev, ...imported])
                }
              />
            )}
            {road && page === "road-compiler" && (
              <Compiler
                key={road.id}
                road={road}
                analysis={analysis}
                selectedCode={selectedCode}
                onDiagnose={setSelectedCode}
                onImport={importRoad}
                onFocusTwin={focusTwinAt}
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
                roads={roads}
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
            {road && page === "validation-workbench" && (
              <ValidationWorkbench
                road={road}
                weather={scenario.weather}
                canSave={capabilities.saved_runs}
                onImportSurveyed={importRoad}
                onResult={setValidation}
              />
            )}
            {road && page === "safety-copilot" && (
              <CopilotPanel
                scenario={scenario}
                optimised={optimised}
                evaluation={evaluation}
                validation={validation}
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
          </Suspense>
          <footer className="content-footer">
            <span>BenX RoadPatch · IIT Madras Road Safety Hackathon 2027</span>
            <span>Fix the road before it costs a life.</span>
          </footer>
        </main>
      </div>

      {paletteOpen && (
        <div
          className="modal-overlay palette-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <section
            className="modal panel palette-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
          >
            <div className="palette-input-row">
              <Command size={16} />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.currentTarget.value)}
                placeholder="Jump to workspace, road corridor, Judge Mode, or theme…"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && commandActions[0]) {
                    commandActions[0].run();
                  }
                }}
              />
              <button
                type="button"
                className="icon bare"
                aria-label="Close command palette"
                onClick={() => setPaletteOpen(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="palette-list">
              {commandActions.map((act) => (
                <button
                  type="button"
                  key={act.id}
                  className="palette-item"
                  onClick={act.run}
                >
                  <div>
                    <strong>{act.title}</strong>
                    <small>{act.subtitle}</small>
                  </div>
                  <span className="provenance-chip">{act.group}</span>
                </button>
              ))}
              {!commandActions.length && (
                <Empty>No matching commands or corridors.</Empty>
              )}
            </div>
          </section>
        </div>
      )}

      {judgeMode && (
        <Suspense fallback={null}>
          <JudgeMode
            onNavigate={navigate}
            onClose={() => setJudgeMode(false)}
          />
        </Suspense>
      )}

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
