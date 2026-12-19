import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Globe2,
  Layers,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, decimal, INR } from "./api";
import { Empty, ErrorBanner, Panel } from "./components";
import type {
  CopilotResponse,
  DistrictCorridor,
  DistrictNetwork,
  Evaluation,
  JudgeBundle,
  PlanResult,
  Road,
  Scenario,
  ValidationResult,
  Weather,
} from "./types";

export function DistrictIntelligence({
  weather,
  activeRoadId,
  canSave,
  onLaunchRoad,
  onBatchImported,
}: {
  weather: Weather;
  activeRoadId: string;
  canSave: boolean;
  onLaunchRoad: (roadId: string) => void;
  onBatchImported: (roads: Road[]) => void;
}) {
  const [network, setNetwork] = useState<DistrictNetwork>();
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(activeRoadId);
  const [provenanceFilter, setProvenanceFilter] = useState<
    "all" | "synthetic" | "imported"
  >("all");
  const [riskFilter, setRiskFilter] = useState<string>("all");
  const [dataFilter, setDataFilter] = useState<"all" | "complete" | "missing">(
    "all",
  );
  const [search, setSearch] = useState("");
  const [networkView, setNetworkView] = useState<"spatial" | "cards">("spatial");
  const [importFile, setImportFile] = useState<File>();
  const [importName, setImportName] = useState("");
  const [busyImport, setBusyImport] = useState(false);
  const [liveName, setLiveName] = useState("Kodaikanal Ghat · SH-156 Real OSM");
  const [startCoords, setStartCoords] = useState("77.5230,10.2280");
  const [endCoords, setEndCoords] = useState("77.5080,10.2360");
  const [liveBusy, setLiveBusy] = useState(false);

  const loadNetwork = () => {
    setError("");
    api<DistrictNetwork>(`/district/network?weather=${weather}`)
      .then((res) => {
        setNetwork(res);
        if (
          res.corridors.length &&
          !res.corridors.some((c) => c.id === selectedId)
        ) {
          setSelectedId(res.corridors[0].id);
        }
      })
      .catch((e) => setError((e as Error).message));
  };

  useEffect(() => {
    loadNetwork();
  }, [weather]);

  const filtered = useMemo(() => {
    if (!network) return [];
    return network.corridors.filter((c) => {
      if (provenanceFilter === "synthetic" && c.provenance_type !== "synthetic")
        return false;
      if (provenanceFilter === "imported" && c.provenance_type === "synthetic")
        return false;
      if (riskFilter !== "all" && c.risk_tier !== riskFilter) return false;
      if (dataFilter === "complete" && c.missing_data.length > 0) return false;
      if (dataFilter === "missing" && c.missing_data.length === 0) return false;
      if (
        search &&
        !`${c.name} ${c.region} ${c.top_codes.join(" ")}`
          .toLowerCase()
          .includes(search.toLowerCase())
      )
        return false;
      return true;
    });
  }, [network, provenanceFilter, riskFilter, dataFilter, search]);

  const inspected: DistrictCorridor | undefined =
    filtered.find((c) => c.id === selectedId) ?? filtered[0];

  async function handleBatchImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importFile) {
      setError("Select a GeoJSON, GPX, CSV, or OSM file to import.");
      return;
    }
    setBusyImport(true);
    setError("");
    try {
      const text = await importFile.text();
      const ext = importFile.name.split(".").at(-1)?.toLowerCase();
      const format = ["gpx", "csv", "geojson"].includes(ext || "")
        ? ext
        : ext === "osm"
          ? "osm"
          : ext === "json"
            ? text.includes('"elements"')
              ? "osm"
              : "geojson"
            : undefined;
      if (!format)
        throw new Error(
          "Use GeoJSON FeatureCollection, GPX, CSV, or OSM XML/JSON.",
        );
      const imported = await api<Road[]>("/roads/import-batch", {
        format,
        content: text,
        name: importName || importFile.name.replace(/\.[^.]+$/, ""),
      });
      onBatchImported(imported);
      loadNetwork();
      if (imported[0]) setSelectedId(imported[0].id);
      setImportFile(undefined);
      setImportName("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyImport(false);
    }
  }

  async function handleLiveOsmFetch(e: React.FormEvent) {
    e.preventDefault();
    setLiveBusy(true);
    setError("");
    try {
      const [slon, slat] = startCoords.split(",").map((v) => Number(v.trim()));
      const [elon, elat] = endCoords.split(",").map((v) => Number(v.trim()));
      if (![slon, slat, elon, elat].every(Number.isFinite)) {
        throw new Error("Enter valid lon,lat pairs for Start and End.");
      }
      const imported = await api<Road>("/roads/import-live-route", {
        name: liveName.trim() || "Live OSM Corridor",
        start_lon: slon,
        start_lat: slat,
        end_lon: elon,
        end_lat: elat,
        width: 6.2,
      });
      onBatchImported([imported]);
      loadNetwork();
      setSelectedId(imported.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLiveBusy(false);
    }
  }

  const tierColor = (tier: string) =>
    tier === "critical"
      ? "#ef5350"
      : tier === "high"
        ? "#f59e0b"
        : tier === "moderate"
          ? "#38bdf8"
          : "#34d399";

  return (
    <div className="stack">
      <div className="disclaimer-banner">
        <ShieldAlert size={16} />
        <span>
          {network?.disclaimer ||
            "Synthetic locations and model-derived risks are screening indicators, never verified real-world accident hotspots."}
        </span>
      </div>
      {error && <ErrorBanner message={error} onDismiss={() => setError("")} />}
      <div className="metrics-grid">
        <section className="metric panel">
          <div className="metric-header">
            <span className="metric-icon cyan">
              <Globe2 size={17} />
            </span>
            <h2>District Corridors</h2>
          </div>
          <div className="metric-value cyan">
            {network?.corridor_count ?? "—"}
          </div>
          <p>{network ? `${network.total_length_km} km total alignment` : "Loading…"}</p>
        </section>
        <section className="metric panel">
          <div className="metric-header">
            <span className="metric-icon amber">
              <Layers size={17} />
            </span>
            <h2>Real Map vs Synthetic</h2>
          </div>
          <div className="metric-value amber">
            {network
              ? `${network.imported_count} / ${network.synthetic_count}`
              : "—"}
          </div>
          <p>OSM + DEM real maps vs calibrated benchmarks</p>
        </section>
        <section className="metric panel">
          <div className="metric-header">
            <span className="metric-icon red">
              <AlertTriangle size={17} />
            </span>
            <h2>Top Priority</h2>
          </div>
          <div className="metric-value red">
            {network?.corridors[0]?.priority_score ?? "—"}
            <small>/100</small>
          </div>
          <p>{network?.corridors[0]?.name ?? "Screening priority"}</p>
        </section>
        <section className="metric panel">
          <div className="metric-header">
            <span className="metric-icon blue">
              <ClipboardCheck size={17} />
            </span>
            <h2>Visible Selection</h2>
          </div>
          <div className="metric-value blue">{filtered.length}</div>
          <p>Corridors matching active filters</p>
        </section>
      </div>

      <div className="workspace-columns">
        <div className="stack">
          <Panel
            title="Regional Road Network Overview"
            icon={<Globe2 size={17} />}
            action={
              <div className="button-row">
                <div className="segmented compact-seg">
                  <button
                    type="button"
                    className={networkView === "spatial" ? "selected" : ""}
                    onClick={() => setNetworkView("spatial")}
                  >
                    Spatial Canvas
                  </button>
                  <button
                    type="button"
                    className={networkView === "cards" ? "selected" : ""}
                    onClick={() => setNetworkView("cards")}
                  >
                    Grid Cards
                  </button>
                </div>
                <input
                  type="search"
                  className="compact-search"
                  placeholder="Filter corridors or codes…"
                  aria-label="Filter district corridors"
                  value={search}
                  onChange={(e) => setSearch(e.currentTarget.value)}
                />
              </div>
            }
          >
            <div className="district-filters">
              <label>
                Provenance
                <select
                  value={provenanceFilter}
                  onChange={(e) =>
                    setProvenanceFilter(
                      e.currentTarget.value as "all" | "synthetic" | "imported",
                    )
                  }
                >
                  <option value="all">All sources</option>
                  <option value="synthetic">Synthetic scenarios</option>
                  <option value="imported">Imported / public map</option>
                </select>
              </label>
              <label>
                Risk Tier
                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.currentTarget.value)}
                >
                  <option value="all">All risk tiers</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="moderate">Moderate</option>
                  <option value="low">Low</option>
                </select>
              </label>
              <label>
                Data Completeness
                <select
                  value={dataFilter}
                  onChange={(e) =>
                    setDataFilter(
                      e.currentTarget.value as "all" | "complete" | "missing",
                    )
                  }
                >
                  <option value="all">All corridors</option>
                  <option value="complete">100% core attributes</option>
                  <option value="missing">Missing geometry attributes</option>
                </select>
              </label>
            </div>
            {networkView === "spatial" ? (
              filtered.length > 0 ? (
                <div className="district-spatial-shell">
                  {(() => {
                    const cols = Math.min(2, Math.max(1, filtered.length));
                    const rows = Math.ceil(filtered.length / cols);
                    const svgH = Math.max(320, rows * 138);
                    return (
                      <svg
                        className="district-spatial-map"
                        viewBox={`0 0 900 ${svgH}`}
                        role="img"
                        aria-label="Interactive regional corridor network canvas"
                      >
                        <defs>
                          <pattern id="dist-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                            <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.7" />
                          </pattern>
                        </defs>
                        <rect width="900" height={svgH} fill="#091019" />
                        <rect width="900" height={svgH} fill="url(#dist-grid)" />
                        {filtered.map((corridor, idx) => {
                          const cellW = 900 / cols;
                          const cellH = svgH / Math.max(1, rows);
                          const cx0 = (idx % cols) * cellW;
                          const cy0 = Math.floor(idx / cols) * cellH;
                          const xs = corridor.preview.map((p) => p[0]);
                          const zs = corridor.preview.map((p) => p[1]);
                          const minX = Math.min(...xs);
                          const maxX = Math.max(...xs);
                          const minZ = Math.min(...zs);
                          const maxZ = Math.max(...zs);
                          const spanX = Math.max(20, maxX - minX);
                          const spanZ = Math.max(20, maxZ - minZ);
                          const padX = 34;
                          const topHeader = 58;
                          const padBot = 20;
                          const scale = Math.min(
                            (cellW - padX * 2) / spanX,
                            (cellH - topHeader - padBot) / spanZ,
                          );
                          const mapped = corridor.preview.map((p) => {
                            const px = cx0 + cellW / 2 + (p[0] - (minX + maxX) / 2) * scale;
                            const py =
                              cy0 +
                              topHeader +
                              (cellH - topHeader - padBot) / 2 +
                              (p[1] - (minZ + maxZ) / 2) * scale;
                            return `${px.toFixed(1)},${py.toFixed(1)}`;
                          });
                          const midPt = mapped[Math.floor(mapped.length / 2)].split(",").map(Number);
                          const isSel = inspected?.id === corridor.id;
                          const col = tierColor(corridor.risk_tier);
                          return (
                            <g
                              key={corridor.id}
                              style={{ cursor: "pointer" }}
                              onClick={() => setSelectedId(corridor.id)}
                            >
                              <rect
                                x={cx0 + 8}
                                y={cy0 + 8}
                                width={cellW - 16}
                                height={cellH - 16}
                                rx={10}
                                fill={isSel ? "rgba(56, 189, 248, 0.08)" : "rgba(15, 23, 34, 0.58)"}
                                stroke={isSel ? "#38bdf8" : "rgba(148,163,184,0.16)"}
                                strokeWidth={isSel ? 1.5 : 1}
                              />
                              <polyline
                                points={mapped.join(" ")}
                                fill="none"
                                stroke={col}
                                strokeOpacity={0.22}
                                strokeWidth={13}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <polyline
                                points={mapped.join(" ")}
                                fill="none"
                                stroke={col}
                                strokeWidth={isSel ? 4 : 3}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <circle cx={midPt[0]} cy={midPt[1]} r={isSel ? 6.5 : 4.5} fill={col} stroke="#091019" strokeWidth={2} />
                              <text x={cx0 + 20} y={cy0 + 29} fill="#e2ecf6" fontSize="12" fontWeight="700">
                                #{corridor.priority_rank} · {corridor.name}
                              </text>
                              <text x={cx0 + 20} y={cy0 + 45} fill="#8ea4bb" fontSize="10">
                                {corridor.provenance_type === "synthetic" ? "Synthetic scenario" : "OpenStreetMap + DEM"} · Risk {corridor.overall_risk_index}/100 · {Math.round(corridor.completeness * 100)}% data
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>
              ) : (
                <Empty>No corridors match the active district filters.</Empty>
              )
            ) : (
              <div className="district-canvas-grid">
                {filtered.map((corridor) => {
                  const xs = corridor.preview.map((p) => p[0]);
                  const zs = corridor.preview.map((p) => p[1]);
                  const xMin = Math.min(...xs) - 18;
                  const zMin = Math.min(...zs) - 18;
                  const w = Math.max(40, Math.max(...xs) - xMin + 18);
                  const h = Math.max(40, Math.max(...zs) - zMin + 18);
                  const pts = corridor.preview
                    .map((p) => `${p[0]},${p[1]}`)
                    .join(" ");
                  const isSel = inspected?.id === corridor.id;
                  return (
                    <button
                      type="button"
                      key={corridor.id}
                      className={
                        "corridor-card" + (isSel ? " selected" : "")
                      }
                      onClick={() => setSelectedId(corridor.id)}
                    >
                      <div className="corridor-card-head">
                        <span className="rank-badge">#{corridor.priority_rank}</span>
                        <span className={"severity-pill " + corridor.risk_tier}>
                          {corridor.risk_tier} · {corridor.priority_score}
                        </span>
                      </div>
                      <svg
                        viewBox={`${xMin} ${zMin} ${w} ${h}`}
                        className="corridor-mini-svg"
                        aria-hidden="true"
                      >
                        <polyline
                          points={pts}
                          fill="none"
                          stroke={tierColor(corridor.risk_tier)}
                          strokeWidth={Math.max(3, w / 42)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <strong>{corridor.name}</strong>
                      <small>
                        {corridor.region} · {(corridor.length_m / 1000).toFixed(2)}{" "}
                        km
                      </small>
                      <div className="corridor-card-meta">
                        <span>
                          {corridor.provenance_type === "synthetic"
                            ? "Synthetic"
                            : "OSM + DEM"}
                        </span>
                        <span>{Math.round(corridor.completeness * 100)}% data</span>
                      </div>
                    </button>
                  );
                })}
                {!filtered.length && (
                  <Empty>No corridors match the active district filters.</Empty>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="Corridor Geometry & Visibility Comparison"
            icon={<Layers size={17} />}
          >
            {filtered.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Corridor</th>
                      <th>Provenance</th>
                      <th>Min R (m)</th>
                      <th>Max Grade</th>
                      <th>Sight / Stop (m)</th>
                      <th>Risk Index</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => (
                      <tr
                        key={c.id}
                        className={inspected?.id === c.id ? "row-selected" : ""}
                        onClick={() => setSelectedId(c.id)}
                      >
                        <td>#{c.priority_rank}</td>
                        <td>
                          <strong>{c.name}</strong>
                        </td>
                        <td>
                          {c.provenance_type === "synthetic"
                            ? "Synthetic"
                            : "Imported"}
                        </td>
                        <td>{decimal(c.min_radius_m, 1)}</td>
                        <td>
                          {c.max_grade_pct != null
                            ? `${c.max_grade_pct.toFixed(1)}%`
                            : "—"}
                        </td>
                        <td>
                          {decimal(c.sight_m, 0)} / {decimal(c.stopping_m, 0)}
                        </td>
                        <td>
                          <span className={"severity-pill " + c.risk_tier}>
                            {c.overall_risk_index}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button small primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              onLaunchRoad(c.id);
                            }}
                          >
                            <Play size={12} /> Simulate
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Adjust filters to compare corridors.</Empty>
            )}
          </Panel>
        </div>

        <div className="stack">
          <Panel title="Selected Corridor Evidence" icon={<ClipboardCheck size={17} />}>
            {inspected ? (
              <div className="panel-body stack">
                <div className="inspector-head-row">
                  <span className={"severity-pill " + inspected.risk_tier}>
                    Priority #{inspected.priority_rank} · {inspected.priority_score}/100
                  </span>
                  <span className="provenance-chip">
                    {inspected.provenance_type === "synthetic"
                      ? "Synthetic Scenario"
                      : "Imported Corridor"}
                  </span>
                </div>
                <h3>{inspected.name}</h3>
                <p>{inspected.description}</p>
                <div className="geometry-values">
                  <div>
                    Length<strong>{(inspected.length_m / 1000).toFixed(2)} km</strong>
                  </div>
                  <div>
                    Width<strong>{decimal(inspected.width_m)} m</strong>
                  </div>
                  <div>
                    Stopping margin
                    <strong>{inspected.stopping_margin_m.toFixed(1)} m</strong>
                  </div>
                  <div>
                    Defects<strong>{inspected.diagnostic_count} flagged</strong>
                  </div>
                </div>
                <dl className="details">
                  <dt>Source & Attribution</dt>
                  <dd>{inspected.source}</dd>
                  <dt>Missing Data</dt>
                  <dd>
                    {inspected.missing_data.length
                      ? inspected.missing_data.join(", ")
                      : "None of elevation, width, speed limit"}
                  </dd>
                  <dt>Triggered Codes</dt>
                  <dd>{inspected.top_codes.join(", ") || "None"}</dd>
                  <dt>Candidate Treatments</dt>
                  <dd>{inspected.recommended_treatments.join(", ") || "None"}</dd>
                </dl>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => onLaunchRoad(inspected.id)}
                >
                  <Play size={15} /> Launch Corridor Simulation
                </button>
              </div>
            ) : (
              <Empty>Select a corridor from the regional network.</Empty>
            )}
          </Panel>

          <Panel title="Fetch Live OpenStreetMap + 30m DEM" icon={<Globe2 size={17} />}>
            {canSave ? (
              <form className="panel-body stack" onSubmit={handleLiveOsmFetch}>
                <p className="panel-note">
                  Pull real OpenStreetMap highway alignments and Copernicus 30m DEM elevations from live GPS coordinates.
                </p>
                <div className="prompt-chips">
                  {[
                    ["Kodaikanal SH-156", "77.5230,10.2280", "77.5080,10.2360"],
                    ["Yercaud Ghat", "78.2035,11.7510", "78.2095,11.7715"],
                    ["Munnar Gap NH-85", "77.1450,10.0150", "77.1290,10.0320"],
                  ].map(([label, st, en]) => (
                    <button
                      type="button"
                      key={label}
                      className="button small"
                      onClick={() => {
                        setLiveName(`${label} (Live OSM)`);
                        setStartCoords(st);
                        setEndCoords(en);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label>
                  Corridor name
                  <input value={liveName} onChange={(e) => setLiveName(e.currentTarget.value)} />
                </label>
                <div className="form-grid">
                  <label>
                    Start (lon, lat)
                    <input value={startCoords} onChange={(e) => setStartCoords(e.currentTarget.value)} />
                  </label>
                  <label>
                    End (lon, lat)
                    <input value={endCoords} onChange={(e) => setEndCoords(e.currentTarget.value)} />
                  </label>
                </div>
                <button className="button primary" disabled={liveBusy}>
                  <Globe2 size={15} />
                  {liveBusy ? "Fetching OSM + DEM…" : "Fetch Live OSM Route"}
                </button>
              </form>
            ) : (
              <Empty>Live route storage requires a connected database.</Empty>
            )}
          </Panel>

          <Panel title="Multi-Corridor Import" icon={<FileUp size={17} />}>
            {canSave ? (
              <form className="panel-body stack" onSubmit={handleBatchImport}>
                <p className="panel-note">
                  Import a multi-feature GeoJSON FeatureCollection (up to 20
                  corridors) or single GPX, CSV, or offline OSM file.
                </p>
                <label>
                  Batch / Corridor label
                  <input
                    value={importName}
                    onChange={(e) => setImportName(e.currentTarget.value)}
                    placeholder="e.g. Nilgiri Ghat Network"
                  />
                </label>
                <label>
                  Network file
                  <input
                    type="file"
                    accept=".geojson,.json,.gpx,.csv,.osm"
                    onChange={(e) => setImportFile(e.currentTarget.files?.[0])}
                  />
                </label>
                <button className="button primary" disabled={busyImport}>
                  <Upload size={15} />
                  {busyImport ? "Importing network…" : "Import corridors"}
                </button>
              </form>
            ) : (
              <Empty>
                Batch network persistence requires a connected database.
              </Empty>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function ValidationWorkbench({
  road,
  weather,
  canSave,
  onImportSurveyed,
  onResult,
}: {
  road: Road;
  weather: Weather;
  canSave?: boolean;
  onImportSurveyed?: (road: Road) => void;
  onResult?: (res: ValidationResult) => void;
}) {
  const [sourceName, setSourceName] = useState("");
  const [collectionDate, setCollectionDate] = useState("");
  const [license, setLicense] = useState("Site Survey / ODbL");
  const [notes, setNotes] = useState("");
  const [speedsText, setSpeedsText] = useState("");
  const [sightM, setSightM] = useState("");
  const [widthM, setWidthM] = useState(road.width ? String(road.width) : "");
  const [heavyPct, setHeavyPct] = useState("");
  const [twoWheelerPct, setTwoWheelerPct] = useState("");
  const [annualCrashes, setAnnualCrashes] = useState("");
  const [obsYears, setObsYears] = useState("");
  const [result, setResult] = useState<ValidationResult>();
  const [busy, setBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [error, setError] = useState("");

  async function runCompare(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const observed_speeds_kmh = speedsText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      const res = await api<ValidationResult>("/validation/compare", {
        road_id: road.id,
        weather,
        source_name: sourceName,
        collection_date: collectionDate,
        license,
        notes,
        observed_speeds_kmh,
        measured_sight_m: sightM ? Number(sightM) : null,
        surveyed_width_m: widthM ? Number(widthM) : null,
        observed_heavy_share_pct: heavyPct ? Number(heavyPct) : null,
        observed_two_wheeler_share_pct: twoWheelerPct
          ? Number(twoWheelerPct)
          : null,
        published_annual_crashes: annualCrashes ? Number(annualCrashes) : null,
        observation_years: obsYears ? Number(obsYears) : null,
      });
      setResult(res);
      onResult?.(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleCsvUpload(file: File | undefined) {
    if (!file) return;
    void file.text().then((txt) => {
      const nums = txt
        .split(/[\r\n,;]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 5 && n <= 160);
      if (nums.length) {
        setSpeedsText(nums.slice(0, 500).join(", "));
        setSourceName(file.name);
      } else {
        setError("No numeric speeds (5–160 km/h) found in uploaded file.");
      }
    });
  }

  async function handleSurveyGeometryUpload(file: File | undefined) {
    if (!file) return;
    if (!canSave) {
      setError("Surveyed road persistence requires a connected database.");
      return;
    }
    setGeoBusy(true);
    setError("");
    try {
      const text = await file.text();
      const ext = file.name.split(".").at(-1)?.toLowerCase();
      const format = ["gpx", "csv", "geojson"].includes(ext || "")
        ? ext
        : ext === "osm"
          ? "osm"
          : ext === "json"
            ? text.includes('"elements"')
              ? "osm"
              : "geojson"
            : undefined;
      if (!format) {
        throw new Error("Use GeoJSON, GPX, CSV, or OSM geometry for surveyed road import.");
      }
      const imported = await api<Road>("/roads/import", {
        format,
        content: text,
        name: file.name.replace(/\.[^.]+$/, ""),
        width: widthM ? Number(widthM) : null,
      });
      setSourceName(`Surveyed geometry: ${imported.name}`);
      onImportSurveyed?.(imported);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGeoBusy(false);
    }
  }

  return (
    <div className="workspace-columns reverse-columns">
      <Panel title="Import Field Observations" icon={<Upload size={17} />}>
        <form className="panel-body stack" onSubmit={runCompare}>
          <label>
            Dataset / Survey source
            <input
              value={sourceName}
              onChange={(e) => setSourceName(e.currentTarget.value)}
            />
          </label>
          <div className="form-grid">
            <label>
              Collection date
              <input
                value={collectionDate}
                onChange={(e) => setCollectionDate(e.currentTarget.value)}
              />
            </label>
            <label>
              Data license
              <input
                value={license}
                onChange={(e) => setLicense(e.currentTarget.value)}
              />
            </label>
            <label>
              Measured sight (m)
              <input
                type="number"
                step="0.5"
                value={sightM}
                onChange={(e) => setSightM(e.currentTarget.value)}
              />
            </label>
            <label>
              Surveyed width (m)
              <input
                type="number"
                step="0.1"
                value={widthM}
                onChange={(e) => setWidthM(e.currentTarget.value)}
              />
            </label>
            <label>
              Heavy vehicle share (%)
              <input
                type="number"
                min="0"
                max="100"
                value={heavyPct}
                onChange={(e) => setHeavyPct(e.currentTarget.value)}
              />
            </label>
            <label>
              Two-wheeler share (%)
              <input
                type="number"
                min="0"
                max="100"
                value={twoWheelerPct}
                onChange={(e) => setTwoWheelerPct(e.currentTarget.value)}
              />
            </label>
            <label>
              Published annual crashes
              <input
                type="number"
                min="0"
                step="0.1"
                placeholder="Optional"
                value={annualCrashes}
                onChange={(e) => setAnnualCrashes(e.currentTarget.value)}
              />
            </label>
            <label>
              Observation years
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={obsYears}
                onChange={(e) => setObsYears(e.currentTarget.value)}
              />
            </label>
          </div>
          <label>
            Anonymised speed observations (km/h, comma-separated or upload CSV)
            <textarea
              rows={3}
              value={speedsText}
              onChange={(e) => setSpeedsText(e.currentTarget.value)}
            />
          </label>
          <label>
            Upload speed CSV
            <input
              type="file"
              accept=".csv,.txt"
              onChange={(e) => handleCsvUpload(e.currentTarget.files?.[0])}
            />
          </label>
          <label>
            Import surveyed road geometry (GeoJSON / GPX / CSV / OSM)
            <input
              type="file"
              accept=".geojson,.json,.gpx,.csv,.osm"
              disabled={geoBusy}
              onChange={(e) =>
                void handleSurveyGeometryUpload(e.currentTarget.files?.[0])
              }
            />
          </label>
          <label>
            Provenance & limitation notes
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.currentTarget.value)}
            />
          </label>
          {error && <ErrorBanner message={error} />}
          <button className="button primary" disabled={busy}>
            <ClipboardCheck size={16} />
            {busy ? "Comparing…" : "Compare model vs observations"}
          </button>
        </form>
      </Panel>

      <div className="stack">
        <Panel title="Published State Context (MoRTH 2022)" icon={<Globe2 size={17} />}>
          <div className="panel-body stack">
            <div className="geometry-values">
              <div>
                TN Total Crashes (2022)
                <strong>64,105</strong>
              </div>
              <div>
                TN Fatalities (2022)
                <strong>17,884</strong>
              </div>
              <div>
                TN Nat. Highway Crashes
                <strong>18,972</strong>
              </div>
              <div>
                Active Geometry Source
                <strong>{road.source.includes("OpenStreetMap") ? "Real OSM + DEM" : "Benchmark"}</strong>
              </div>
            </div>
            <p className="panel-note">
              Source: Ministry of Road Transport &amp; Highways (MoRTH), &quot;Road Accidents in India - 2022&quot;. Upload site spot-speed CSV or GPS survey tracks on the left to calibrate this corridor without synthetic estimates.
            </p>
          </div>
        </Panel>

        <Panel title="Model vs Field Comparison" icon={<CheckCircle2 size={17} />}>
          {result ? (
            <div className="panel-body stack">
              <div className="disclaimer-banner">
                <ShieldAlert size={16} />
                <span>{result.validation_gap}</span>
              </div>
              {result.speed_comparison && (
                <>
                  <div className="geometry-values">
                    <div>
                      Observed Mean
                      <strong>{result.speed_comparison.observed_mean_kmh} km/h</strong>
                    </div>
                    <div>
                      Simulated Mean
                      <strong>{result.speed_comparison.model_mean_kmh} km/h</strong>
                    </div>
                    <div>
                      Mean Bias
                      <strong>
                        {result.speed_comparison.mean_bias_kmh > 0 ? "+" : ""}
                        {result.speed_comparison.mean_bias_kmh} km/h
                      </strong>
                    </div>
                    <div>
                      MAE / RMSE
                      <strong>
                        {result.speed_comparison.mae_kmh} / {result.speed_comparison.rmse_kmh}
                      </strong>
                    </div>
                  </div>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart
                      data={[
                        {
                          metric: "Mean Speed",
                          Observed: result.speed_comparison.observed_mean_kmh,
                          Model: result.speed_comparison.model_mean_kmh,
                        },
                        {
                          metric: "85th Speed",
                          Observed: result.speed_comparison.observed_p85_kmh,
                          Model: result.speed_comparison.model_p85_kmh,
                        },
                        ...(result.sight_comparison
                          ? [
                              {
                                metric: "Sight Dist (m)",
                                Observed: result.sight_comparison.measured_sight_m,
                                Model: result.sight_comparison.model_sight_m,
                              },
                            ]
                          : []),
                      ]}
                    >
                      <CartesianGrid stroke="#2b3947" vertical={false} />
                      <XAxis dataKey="metric" tick={{ fill: "#8797aa", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#8797aa", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          background: "#17212c",
                          borderColor: "#3d4d60",
                        }}
                      />
                      <Bar dataKey="Observed" fill="#f4b36e" isAnimationActive={false} />
                      <Bar dataKey="Model" fill="#67d0e8" isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
              <dl className="details">
                {result.sight_comparison && (
                  <>
                    <dt>Visibility Check</dt>
                    <dd>
                      Measured {result.sight_comparison.measured_sight_m} m vs Modelled{" "}
                      {result.sight_comparison.model_sight_m} m (Δ{" "}
                      {result.sight_comparison.difference_m > 0 ? "+" : ""}
                      {result.sight_comparison.difference_m} m,{" "}
                      {result.sight_comparison.relative_error_pct}%)
                    </dd>
                  </>
                )}
                {result.width_comparison && (
                  <>
                    <dt>Width Check</dt>
                    <dd>
                      Surveyed {result.width_comparison.surveyed_width_m} m vs Model{" "}
                      {result.width_comparison.model_width_m} m
                    </dd>
                  </>
                )}
                {result.composition_comparison && (
                  <>
                    <dt>Traffic Composition</dt>
                    <dd>
                      Observed heavy {result.composition_comparison.observed_heavy_pct ?? "—"}%, 2W{" "}
                      {result.composition_comparison.observed_two_wheeler_pct ?? "—"}%.{" "}
                      {result.composition_comparison.note}
                    </dd>
                  </>
                )}
                {result.crash_comparison && (
                  <>
                    <dt>Aggregate Collision Context</dt>
                    <dd>
                      Published {result.crash_comparison.published_annual_crashes} crashes/yr.{" "}
                      {result.crash_comparison.calibration_note}
                    </dd>
                  </>
                )}
                <dt>Provenance & License</dt>
                <dd>
                  {result.provenance.source_name} · {result.provenance.collection_date} ·{" "}
                  {result.provenance.license}
                </dd>
              </dl>
            </div>
          ) : (
            <Empty>
              Submit field speeds, sight-line measurements, or aggregate collision counts to quantify model calibration gaps.
            </Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}

const COPILOT_PROMPTS = [
  "Why is this road segment flagged?",
  "Which conditions contribute most to the simulated risk?",
  "What can be improved within ₹2 lakh?",
  "Why was this intervention rejected?",
  "Why did serious conflicts increase?",
  "What further data should be collected?",
];

export function CopilotPanel({
  scenario,
  optimised,
  evaluation,
  validation,
}: {
  scenario: Scenario;
  optimised?: { id: string; result: PlanResult };
  evaluation?: { id: string; result: Evaluation };
  validation?: ValidationResult;
}) {
  const [question, setQuestion] = useState(COPILOT_PROMPTS[0]);
  const [history, setHistory] = useState<CopilotResponse[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(qText: string) {
    if (!qText.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<CopilotResponse>("/copilot/ask", {
        question: qText.trim(),
        scenario,
        optimisation_id: optimised?.id,
        experiment_id: evaluation?.id,
        optimisation_summary: optimised?.result,
        experiment_summary: evaluation?.result,
        validation_summary: validation,
      });
      setHistory((prev) => [res, ...prev]);
      setQuestion("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <Panel
        title="Road Safety Copilot (Offline Grounded)"
        icon={<Bot size={17} />}
        action={<span className="provenance-chip">Deterministic · No API key</span>}
      >
        <div className="panel-body stack">
          <div className="prompt-chips">
            {COPILOT_PROMPTS.map((p) => (
              <button
                type="button"
                key={p}
                className="button small"
                onClick={() => void ask(p)}
                disabled={busy}
              >
                <Sparkles size={12} /> {p}
              </button>
            ))}
          </div>
          <form
            className="copilot-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.currentTarget.value)}
              placeholder="Ask about diagnostics, budget rejections, conflicts, or missing data…"
              aria-label="Ask Road Safety Copilot"
            />
            <button className="button primary" disabled={busy || !question.trim()}>
              <Send size={15} /> {busy ? "Checking…" : "Ask"}
            </button>
          </form>
          {error && <ErrorBanner message={error} />}
        </div>
      </Panel>

      {history.map((item, idx) => (
        <Panel
          key={idx}
          title={item.question}
          icon={<Bot size={16} />}
          action={<span className="micro-status"><i /> {item.mode}</span>}
        >
          <div className="panel-body stack">
            <p className="copilot-answer">{item.answer}</p>
            {item.evidence_points.length > 0 && (
              <ul className="evidence-list">
                {item.evidence_points.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            )}
            <div className="copilot-meta">
              <span>
                Missing data:{" "}
                {item.missing_data.length
                  ? item.missing_data.join(", ")
                  : "None of elevation, width, speed limit"}
              </span>
              <span>Next: {item.recommended_actions[0]}</span>
            </div>
          </div>
        </Panel>
      ))}
    </div>
  );
}

const DEMO_STEPS = [
  {
    id: 1,
    range: "0–20s",
    startSec: 0,
    endSec: 20,
    title: "Synthetic Hazardous Mountain Corridor",
    page: "mission-control",
    summary:
      "Valparai Ghat · Hairpin 07 (synthetic geometry, seed 17). Sharp 24 m curve, downhill grade, hillside occluders, and missing speed tag produce a modelled contact and two serious conflicts.",
  },
  {
    id: 2,
    range: "20–40s",
    startSec: 20,
    endSec: 40,
    title: "Road DNA Structural Safety Fingerprint",
    page: "road-compiler",
    summary:
      "Road DNA scores 10 structural dimensions along the centreline, exposes missing attributes honestly, and flags unsafe approach transition (R001), sight-distance deficit (R002), and blind-curve conflict (R007).",
  },
  {
    id: 3,
    range: "40–65s",
    startSec: 40,
    endSec: 65,
    title: "Accident Time Machine — Counterfactual Replay",
    page: "counterfactual-arena",
    summary:
      "Side-by-side replay under identical random seed 17: Baseline vs Markings + Reflective Markers. Simulated contacts drop from 1 to 0 while revealing why serious conflicts remain visible.",
  },
  {
    id: 4,
    range: "65–90s",
    startSec: 65,
    endSec: 90,
    title: "Budget Optimiser (₹175k Cap / ₹28k Upkeep)",
    page: "budget-optimiser",
    summary:
      "Interaction-aware MILP evaluates pairs and selects Improved Road Markings + Visibility Improvements (₹163,000 install, ₹15,800/yr), lowering held-out robust loss from 96.54 to 55.80.",
  },
  {
    id: 5,
    range: "90–105s",
    startSec: 90,
    endSec: 105,
    title: "8-Corridor Priority & 100-Seed Evidence",
    page: "research-lab",
    summary:
      "District network ranks 4 real Tamil Nadu OSM+DEM corridors (SH-78 Valparai, Kolli Hills, Kalhatti, NH-44 Thoppur) alongside 4 benchmarks. Across 500 matched Valparai runs, contacts drop 2.380 → 1.080/run while showing the contact-to-conflict shift transparently.",
  },
  {
    id: 6,
    range: "105–120s",
    startSec: 105,
    endSec: 120,
    title: "Limitations, Field Validation & Engineering Report",
    page: "engineering-reports",
    summary:
      "Synthetic prototype results require field survey, speed/friction calibration in Validation Workbench, shadow sensing checks, and downloadable PDF/Markdown reports.",
  },
];

export function JudgeMode({
  onNavigate,
  onClose,
}: {
  onNavigate: (page: string) => void;
  onClose: () => void;
}) {
  const [bundle, setBundle] = useState<JudgeBundle>();
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api<JudgeBundle>("/judge-bundle")
      .then(setBundle)
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setElapsed((prev) => {
        if (prev >= 120) {
          setRunning(false);
          return 120;
        }
        return Number((prev + 0.5).toFixed(1));
      });
    }, 500);
    return () => clearInterval(id);
  }, [running]);

  const activeStep =
    DEMO_STEPS.find((s) => elapsed >= s.startSec && elapsed < s.endSec) ??
    DEMO_STEPS[DEMO_STEPS.length - 1];

  useEffect(() => {
    if (running) {
      onNavigate(activeStep.page);
    }
  }, [activeStep.id, running, onNavigate, activeStep.page]);

  return (
    <div className="judge-dock" role="dialog" aria-label="Judge Mode 2-Minute Demonstration">
      <div className="judge-card panel">
        <div className="panel-head">
          <div>
            <Presentation size={18} />
            <h2>Judge Mode · Two-Minute Interactive Demo</h2>
          </div>
          <div className="button-row">
            <span className="time-readout tabular-nums">
              {Math.floor(elapsed / 60)}:
              {String(Math.floor(elapsed % 60)).padStart(2, "0")} / 2:00
            </span>
            <button
              type="button"
              className="button small"
              onClick={() => setRunning(!running)}
            >
              {running ? <Pause size={14} /> : <Play size={14} />}
              {running ? "Pause" : "Resume"}
            </button>
            <button
              type="button"
              className="button small"
              onClick={() => {
                setElapsed(0);
                setRunning(true);
              }}
            >
              <RotateCcw size={14} /> Restart
            </button>
            <button type="button" className="button small" onClick={onClose}>
              Exit Judge Mode
            </button>
          </div>
        </div>

        <div className="judge-progress">
          <div style={{ width: `${(elapsed / 120) * 100}%` }} />
        </div>

        <div className="judge-steps">
          {DEMO_STEPS.map((step) => (
            <button
              type="button"
              key={step.id}
              className={
                "judge-step-btn" + (activeStep.id === step.id ? " active" : "")
              }
              onClick={() => {
                setElapsed(step.startSec);
                onNavigate(step.page);
              }}
            >
              <small>{step.range}</small>
              <strong>{step.title}</strong>
            </button>
          ))}
        </div>

        {error && <ErrorBanner message={error} />}

        <div className="judge-stage">
          <div className="judge-narrative">
            <span className="severity-pill high">
              Step {activeStep.id}/6 · {activeStep.range}
            </span>
            <h3>{activeStep.title}</h3>
            <p>{activeStep.summary}</p>
            <div className="button-row">
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  onNavigate(activeStep.page);
                  setRunning(false);
                }}
              >
                <Play size={14} /> Open Live Workspace
              </button>
            </div>
          </div>

          <div className="judge-evidence">
            {bundle ? (
              <div className="geometry-values">
                <div>
                  Road DNA Risk
                  <strong>
                    {bundle.analysis.road_dna?.overall_risk_index ?? "—"}/100
                  </strong>
                </div>
                <div>
                  Seed 17 Replay
                  <strong>
                    {bundle.baseline.metrics.collisions} →{" "}
                    {bundle.counterfactual.metrics.collisions} contacts
                  </strong>
                </div>
                <div>
                  MILP Plan Cost
                  <strong>
                    {bundle.optimisation ? INR(bundle.optimisation.cost) : "₹1,63,000"}
                  </strong>
                </div>
                <div>
                  100-Seed Batch
                  <strong>
                    {bundle.evaluation
                      ? `${bundle.evaluation.summary.Baseline.collisions.mean?.toFixed(2)} → ${bundle.evaluation.summary["RoadPatch plan"].collisions.mean?.toFixed(2)}`
                      : "2.38 → 1.08"}
                  </strong>
                </div>
              </div>
            ) : (
              <Empty>Loading precomputed engine-verified bundle…</Empty>
            )}
            <p className="panel-note">
              Backed by precomputed deterministic outputs from the RoadPatch
              simulation & optimisation engine so live demos never stall.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
