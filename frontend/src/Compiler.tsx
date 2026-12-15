import {
  Activity,
  Code2,
  Crosshair,
  Dna,
  FileUp,
  Gauge,
  MapPin,
  Mountain,
  Ruler,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, decimal } from "./api";
import { Empty, ErrorBanner, Panel } from "./components";
import type { Analysis, Diagnostic, IrcAuditResult, Road, Segment } from "./types";

function GeographicMap({ road }: { road: Road }) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const coords = road.geographic;
    if (!coords || !target.current) return;
    let disposed = false,
      cleanup = () => {};
    void Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl.css"),
    ])
      .then(([{ Map, LngLatBounds }]) => {
        if (disposed || !target.current) return;
        try {
          const map = new Map({
            container: target.current,
            style: {
              version: 8,
              sources: {
                road: {
                  type: "geojson",
                  data: {
                    type: "Feature",
                    properties: {},
                    geometry: { type: "LineString", coordinates: coords },
                  },
                },
              },
              layers: [
                {
                  id: "background",
                  type: "background",
                  paint: { "background-color": "#17252e" },
                },
                {
                  id: "road",
                  type: "line",
                  source: "road",
                  paint: { "line-color": "#59d1ef", "line-width": 5 },
                },
              ],
            },
            attributionControl: false,
          });
          const bounds = new LngLatBounds();
          for (const [lng, lat] of coords) bounds.extend([lng, lat]);
          map.fitBounds(bounds, { padding: 43, duration: 0, maxZoom: 17 });
          cleanup = () => map.remove();
        } catch {
          if (target.current)
            target.current.textContent =
              "Geographic map unavailable in this browser. The local chainage view remains available.";
        }
      })
      .catch(() => {
        if (target.current)
          target.current.textContent = "Geographic map could not load.";
      });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [road]);
  return <div className="geo-map" ref={target} />;
}

function LocalMap({
  road,
  selected,
  onSelect,
}: {
  road: Road;
  selected: Segment;
  onSelect: (segment: Segment) => void;
}) {
  const xs = road.segments.map((p) => p.x),
    zs = road.segments.map((p) => p.z);
  const xMin = Math.min(...xs) - 20,
    zMin = Math.min(...zs) - 25,
    w = Math.max(...xs) - xMin + 20,
    h = Math.max(...zs) - zMin + 25;
  const line = road.segments.map((p) => p.x + "," + p.z).join(" ");
  return (
    <svg
      className="compiler-map"
      aria-label="Metric corridor with selectable road segments"
      viewBox={[xMin, zMin, w, h].join(" ")}
    >
      <defs>
        <pattern
          id="local-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path d="M20 0H0V20" stroke="#304753" fill="none" strokeWidth=".45" />
        </pattern>
      </defs>
      <rect x={xMin} y={zMin} width={w} height={h} fill="url(#local-grid)" />
      {road.occluders.map(([x, z, r], i) => (
        <circle
          key={i}
          cx={x}
          cy={z}
          r={r}
          fill="#a25043"
          fillOpacity=".17"
          stroke="#9b6657"
          strokeDasharray="3 4"
          strokeWidth=".7"
        />
      ))}
      <polyline
        points={line}
        fill="none"
        stroke="#364b59"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points={line}
        fill="none"
        stroke="#55bdd8"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {road.segments.map((segment) => (
        <circle
          className="map-pick"
          key={segment.s}
          cx={segment.x}
          cy={segment.z}
          r={Math.max(3, road.length / 300)}
          fill="transparent"
          onClick={() => onSelect(segment)}
        />
      ))}
      <circle
        cx={selected.x}
        cy={selected.z}
        r={Math.max(3, road.length / 150)}
        fill="#ffc57f"
        stroke="#f5ebce"
        strokeWidth=".7"
        pointerEvents="none"
      />
    </svg>
  );
}

function Notation({ name, value }: { name: string; value: number | null }) {
  return (
    <div>
      <span>{name.replaceAll("_", " ")}</span>
      <strong>{decimal(value, 2)}</strong>
    </div>
  );
}

function Inspector({
  diagnostic,
  onFocusTwin,
}: {
  diagnostic: Diagnostic;
  onFocusTwin?: (chainage: number) => void;
}) {
  return (
    <div className="inspector">
      <div className="inspector-head-row">
        <div className={"severity-pill " + diagnostic.severity}>
          {diagnostic.severity} · {diagnostic.code}
        </div>
        {onFocusTwin && (
          <button
            type="button"
            className="button small primary"
            onClick={() => onFocusTwin(diagnostic.segment)}
          >
            <Crosshair size={13} /> Focus 3D Twin ({diagnostic.segment} m)
          </button>
        )}
      </div>
      <h3>{diagnostic.title}</h3>
      <p>{diagnostic.methodology}</p>
      <div className="inspector-data">
        {Object.entries(diagnostic.measurements).map(([name, value]) => (
          <Notation key={name} name={name} value={value} />
        ))}
      </div>
      <dl className="details">
        <dt>Confidence</dt>
        <dd>{diagnostic.confidence}</dd>
        <dt>Missing data</dt>
        <dd>
          {diagnostic.missing_data?.length
            ? diagnostic.missing_data.join(", ")
            : "None of elevation, width, speed limit"}
        </dd>
        <dt>Consequences</dt>
        <dd>{diagnostic.consequences}</dd>
        <dt>Recommended investigation</dt>
        <dd>{diagnostic.recommended_investigation || diagnostic.limitations}</dd>
        <dt>Candidate treatments</dt>
        <dd>{diagnostic.interventions.join(", ")}</dd>
        <dt>Uncertainty</dt>
        <dd>{diagnostic.uncertainty}</dd>
        <dt>Limits</dt>
        <dd>{diagnostic.limitations}</dd>
      </dl>
    </div>
  );
}

export default function Compiler({
  road,
  analysis,
  selectedCode,
  onDiagnose,
  onImport,
  onFocusTwin,
  canSave,
}: {
  road: Road;
  analysis?: Analysis;
  selectedCode: string;
  onDiagnose: (code: string) => void;
  onImport: (road: Road) => void;
  onFocusTwin?: (chainage: number) => void;
  canSave: boolean;
}) {
  const [index, setIndex] = useState(
    Math.max(
      0,
      road.segments.findIndex((s) => s.s >= road.focus),
    ),
  );
  const [geographic, setGeographic] = useState(false);
  const [mode, setMode] = useState<"file" | "manual">("file");
  const [name, setName] = useState("");
  const [width, setWidth] = useState("");
  const [file, setFile] = useState<File>();
  const [points, setPoints] = useState("0,0,5\n60,0,3\n100,30,0\n140,55,-2");
  const [manualSpeed, setManualSpeed] = useState("");
  const [crossing, setCrossing] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [dnaChartMode, setDnaChartMode] = useState<"radar" | "bars">("radar");
  const [ircAudit, setIrcAudit] = useState<IrcAuditResult>();

  useEffect(() => {
    const abort = new AbortController();
    api<IrcAuditResult>(`/roads/${road.id}/irc-audit`, undefined, abort.signal)
      .then(setIrcAudit)
      .catch(() => undefined);
    return () => abort.abort();
  }, [road.id]);

  const selected = road.segments[Math.max(0, index)];
  const diagnostic =
    analysis?.diagnostics.find((d) => d.code === selectedCode) ??
    analysis?.diagnostics[0];
  const dna = analysis?.road_dna;
  const profile = road.segments.map((p) => ({
    s: Math.round(p.s),
    radius: p.radius == null ? null : Math.min(p.radius, 400),
    elevation:
      road.elevation_origin == null
        ? null
        : Number((p.y + road.elevation_origin).toFixed(2)),
  }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "manual") {
        const parsed = points
          .trim()
          .split("\n")
          .map((line) => line.split(",").map((v) => Number(v.trim())));
        onImport(
          await api<Road>("/roads/manual", {
            name: name || "Manual corridor",
            width: width ? Number(width) : null,
            speed_limit: manualSpeed ? Number(manualSpeed) : null,
            crossing,
            points: parsed,
          }),
        );
      } else {
        if (!file) throw new Error("Choose a road file.");
        const ext = file.name.split(".").at(-1)?.toLowerCase();
        const format = ["gpx", "csv", "geojson"].includes(ext || "")
          ? ext
          : ext === "osm"
            ? "osm"
            : ext === "json"
              ? (await file.text()).includes('"elements"')
                ? "osm"
                : "geojson"
              : undefined;
        if (!format)
          throw new Error(
            "Use a GeoJSON, GPX, CSV, OSM XML or Overpass JSON file.",
          );
        onImport(
          await api<Road>("/roads/import", {
            format,
            content: await file.text(),
            name: name || file.name,
            width: width ? Number(width) : null,
          }),
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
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
      {dna && (
        <Panel
          title="Road DNA — Structural Safety Fingerprint"
          icon={<Dna size={17} />}
          action={
            <div className="dna-badges">
              <div className="segmented compact-seg">
                <button
                  type="button"
                  className={dnaChartMode === "radar" ? "selected" : ""}
                  onClick={() => setDnaChartMode("radar")}
                >
                  Radar
                </button>
                <button
                  type="button"
                  className={dnaChartMode === "bars" ? "selected" : ""}
                  onClick={() => setDnaChartMode("bars")}
                >
                  Bars
                </button>
              </div>
              <span className={"severity-pill " + dna.risk_tier}>
                Risk Index {dna.overall_risk_index}/100
              </span>
              <span className="provenance-chip">
                {dna.provenance_type === "synthetic"
                  ? "Synthetic Geometry"
                  : dna.surveyed
                    ? "Surveyed"
                    : "Imported / Public Map"}
              </span>
            </div>
          }
        >
          <div className="dna-grid">
            <div className="dna-chart-wrap">
              {dnaChartMode === "radar" ? (
                <ResponsiveContainer width="100%" height={280}>
                  <RadarChart data={dna.axes} cx="50%" cy="50%" outerRadius="72%">
                    <PolarGrid stroke="#2c3e50" />
                    <PolarAngleAxis
                      dataKey="label"
                      tick={{ fill: "#b7c8da", fontSize: 10 }}
                    />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 100]}
                      tick={{ fill: "#7a8da1", fontSize: 9 }}
                    />
                    <Radar
                      name="Risk Score"
                      dataKey="score"
                      stroke="#38bdf8"
                      fill="#38bdf8"
                      fillOpacity={0.28}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                    <Tooltip
                      formatter={(value: unknown, _name, item) => [
                        `${value}/100 · ${item.payload.value_label}`,
                        "Structural Risk",
                      ]}
                      contentStyle={{
                        background: "#0f1722",
                        borderColor: "#33485d",
                      }}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={dna.axes}
                    layout="vertical"
                    margin={{ left: 10, right: 16, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#2b3947" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tick={{ fill: "#8797aa", fontSize: 10 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={158}
                      tick={{ fill: "#b7c4d4", fontSize: 10 }}
                    />
                    <Tooltip
                      formatter={(value: unknown, _name, item) => [
                        `${value}/100 · ${item.payload.value_label}`,
                        "Risk Score",
                      ]}
                      contentStyle={{
                        background: "#0f1722",
                        borderColor: "#3d4d60",
                      }}
                    />
                    <Bar dataKey="score" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                      {dna.axes.map((entry) => (
                        <Cell key={entry.key} fill={tierColor(entry.status)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="dna-axes-list">
              {dna.axes.map((axis) => (
                <div className="dna-axis-item" key={axis.key}>
                  <div>
                    <strong>{axis.label}</strong>
                    <small>{axis.value_label}</small>
                  </div>
                  <div className="dna-axis-right">
                    <span className={"severity-pill " + axis.status}>
                      {axis.score}
                    </span>
                    {axis.missing_data.length > 0 && (
                      <small className="missing-tag">
                        missing: {axis.missing_data.join(", ")}
                      </small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="dna-barcode-wrap">
            <div className="dna-barcode-head">
              <span>Chainage Risk Barcode (click any segment to inspect)</span>
              <small>{dna.disclaimer}</small>
            </div>
            <div className="dna-barcode" role="group" aria-label="Chainage risk strip">
              {dna.segment_profile.map((seg) => (
                <button
                  key={seg.s}
                  type="button"
                  title={`${seg.s} m · Risk ${seg.risk_score}/100 · Margin ${seg.margin_m} m`}
                  style={{ background: tierColor(seg.risk_tier) }}
                  className={
                    Math.abs(seg.s - selected.s) < road.length / 40 ? "active" : ""
                  }
                  onClick={() => {
                    const next = road.segments.findIndex((p) => p.s >= seg.s);
                    if (next >= 0) setIndex(next);
                  }}
                />
              ))}
            </div>
          </div>
        </Panel>
      )}
      <div className="workspace-columns">
        <div className="stack">
          <Panel
            title="Corridor Geometry"
            icon={<MapPin size={17} />}
            action={
              road.geographic && (
                <button
                  className="button small"
                  onClick={() => setGeographic(!geographic)}
                >
                  {geographic ? "Local chainage" : "Geographic map"}
                </button>
              )
            }
          >
            {geographic && road.geographic ? (
              <GeographicMap road={road} />
            ) : (
              <LocalMap
                road={road}
                selected={selected}
                onSelect={(segment) => setIndex(road.segments.indexOf(segment))}
              />
            )}
            <div className="segment-tools">
              <label>
                Chainage{" "}
                <input
                  aria-label="Segment chainage"
                  type="range"
                  min="0"
                  max={road.segments.length - 1}
                  value={Math.max(0, index)}
                  onChange={(e) => setIndex(Number(e.currentTarget.value))}
                />
              </label>
              <strong>{decimal(selected.s)} m</strong>
              <span>{selected.kind}</span>
              {onFocusTwin && (
                <button
                  type="button"
                  className="button small"
                  onClick={() => onFocusTwin(selected.s)}
                >
                  <Crosshair size={13} /> Focus 3D
                </button>
              )}
            </div>
            <div className="geometry-values">
              <div>
                Curve radius<strong>{decimal(selected.radius)} m</strong>
              </div>
              <div>
                Grade
                <strong>
                  {decimal(
                    selected.grade == null ? null : selected.grade * 100,
                  )}
                  %
                </strong>
              </div>
              <div>
                Road width<strong>{decimal(road.width)} m</strong>
              </div>
              <div>
                Speed tag<strong>{decimal(road.speed_limit, 0)} km/h</strong>
              </div>
            </div>
          </Panel>
          <Panel title="Alignment Profiles" icon={<Mountain size={17} />}>
            <div className="chart-pair">
              {[
                { key: "radius", label: "Radius (m)", color: "#64cce5" },
                { key: "elevation", label: "Elevation (m)", color: "#f3ab66" },
              ].map((series) => (
                <div key={series.key}>
                  <h3>{series.label}</h3>
                  {series.key === "elevation" &&
                  road.elevation_origin == null ? (
                    <Empty>Elevation was not supplied.</Empty>
                  ) : (
                    <ResponsiveContainer width="100%" height={190}>
                      <LineChart data={profile}>
                        <CartesianGrid stroke="#2b3947" vertical={false} />
                        <XAxis
                          dataKey="s"
                          minTickGap={30}
                          tick={{ fill: "#8797aa", fontSize: 10 }}
                        />
                        <YAxis
                          width={40}
                          tick={{ fill: "#8797aa", fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "#17212c",
                            borderColor: "#3d4d60",
                          }}
                        />
                        <ReferenceLine
                          x={Math.round(selected.s)}
                          stroke="#a0aeb8"
                          strokeDasharray="4 4"
                        />
                        <Line
                          name={series.label}
                          type="monotone"
                          dataKey={series.key}
                          stroke={series.color}
                          dot={false}
                          strokeWidth={2}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              ))}
            </div>
            <p className="panel-note">
              Radius chart capped at 400 m. Chainage is in metres. Source ·{" "}
              {road.source}.
              {!road.quality.simple_alignment &&
                " The input alignment intersects itself. Inspect the source line."}
            </p>
            {dna && dna.segment_profile.length > 0 && (
              <div className="dna-profile-chart">
                <h3>Sight Distance (m) vs Braking Demand (m) Along Chainage</h3>
                <ResponsiveContainer width="100%" height={175}>
                  <AreaChart data={dna.segment_profile}>
                    <CartesianGrid stroke="#263445" vertical={false} />
                    <XAxis dataKey="s" minTickGap={30} tick={{ fill: "#8797aa", fontSize: 10 }} />
                    <YAxis width={38} tick={{ fill: "#8797aa", fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ background: "#0f1722", borderColor: "#33485d" }}
                    />
                    <ReferenceLine
                      x={Math.round(selected.s)}
                      stroke="#a0aeb8"
                      strokeDasharray="4 4"
                    />
                    <Area
                      name="Available Sight (m)"
                      type="monotone"
                      dataKey="sight_m"
                      stroke="#38bdf8"
                      fill="#38bdf8"
                      fillOpacity={0.14}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                    <Area
                      name="Required Stopping (m)"
                      type="monotone"
                      dataKey="stopping_m"
                      stroke="#f43f5e"
                      fill="#f43f5e"
                      fillOpacity={0.16}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
          {ircAudit && (
            <Panel
              title="IRC Speed-Envelope & Weather Friction Audit"
              icon={<Gauge size={17} />}
              action={
                <span className="provenance-chip">
                  Safe sight speed ≤ {ircAudit.max_sight_compliant_kmh} km/h
                </span>
              }
            >
              <div className="panel-body stack">
                <div className="geometry-values">
                  <div>
                    Focus Radius
                    <strong>
                      {ircAudit.focus_radius_m != null ? `${ircAudit.focus_radius_m} m` : "—"}
                    </strong>
                  </div>
                  <div>
                    Safe Curve Speed
                    <strong>{ircAudit.safe_curve_kmh} km/h</strong>
                  </div>
                  <div>
                    Available Sight
                    <strong>{ircAudit.available_sight_m} m</strong>
                  </div>
                  <div>
                    Approach Speed
                    <strong>{ircAudit.approach_kmh} km/h</strong>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Design Speed</th>
                        <th>Car SSD</th>
                        <th>Heavy SSD</th>
                        <th>Sight Margin</th>
                        <th>Min Safe R</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ircAudit.speed_sweep.map((row) => (
                        <tr key={row.speed_kmh}>
                          <td>{row.speed_kmh} km/h</td>
                          <td>{row.ssd_car_m} m</td>
                          <td>{row.ssd_heavy_m} m</td>
                          <td>
                            {row.margin_m > 0 ? "+" : ""}
                            {row.margin_m} m
                          </td>
                          <td>{row.min_safe_radius_m} m</td>
                          <td>
                            <span
                              className={
                                "severity-pill " +
                                (row.geometry_compliant
                                  ? "low"
                                  : row.sight_compliant
                                    ? "moderate"
                                    : "critical")
                              }
                            >
                              {row.geometry_compliant
                                ? "Compliant"
                                : row.sight_compliant
                                  ? "Curve tight"
                                  : "SSD deficit"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="panel-note">{ircAudit.note}</p>
              </div>
            </Panel>
          )}
          <Panel title="Import or Define a Road" icon={<FileUp size={17} />}>
            {canSave ? (
              <form className="panel-body stack" onSubmit={submit}>
                <div className="segmented">
                  <button
                    type="button"
                    className={mode === "file" ? "selected" : ""}
                    onClick={() => setMode("file")}
                  >
                    Upload geometry
                  </button>
                  <button
                    type="button"
                    className={mode === "manual" ? "selected" : ""}
                    onClick={() => setMode("manual")}
                  >
                    Manual geometry
                  </button>
                </div>
                <div className="form-grid">
                  <label>
                    Corridor name
                    <input
                      value={name}
                      onChange={(e) => setName(e.currentTarget.value)}
                      placeholder="Optional"
                    />
                  </label>
                  <label>
                    Width (m)
                    <input
                      type="number"
                      min="2"
                      max="30"
                      step=".1"
                      value={width}
                      onChange={(e) => setWidth(e.currentTarget.value)}
                      placeholder="Optional"
                    />
                  </label>
                  {mode === "file" ? (
                    <label>
                      Road data file
                      <input
                        type="file"
                        accept=".geojson,.json,.gpx,.csv,.osm"
                        onChange={(e) => setFile(e.currentTarget.files?.[0])}
                      />
                    </label>
                  ) : (
                    <>
                      <label>
                        Speed tag (km/h)
                        <input
                          type="number"
                          min="5"
                          max="160"
                          value={manualSpeed}
                          onChange={(e) => setManualSpeed(e.currentTarget.value)}
                          placeholder="Optional"
                        />
                      </label>
                      <label className="check-field">
                        <input
                          type="checkbox"
                          checked={crossing}
                          onChange={(e) => setCrossing(e.currentTarget.checked)}
                        />{" "}
                        Model a crossing
                      </label>
                      <label className="wide">
                        Local points, x,z[,elevation] in metres
                        <textarea
                          rows={4}
                          value={points}
                          onChange={(e) => setPoints(e.currentTarget.value)}
                        />
                      </label>
                    </>
                  )}
                </div>
                {error && <ErrorBanner message={error} />}
                <button className="button primary self-start" disabled={busy}>
                  <FileUp size={16} />
                  {busy ? "Importing…" : "Load and analyse"}
                </button>
              </form>
            ) : (
              <Empty>
                The hosted demo uses the built-in corridors. A connected
                database enables custom road imports.
              </Empty>
            )}
          </Panel>
        </div>
        <div className="stack">
          <Panel
            title="Safety Defects"
            icon={<Activity size={17} />}
            action={
              <span className="count-chip">
                {analysis?.diagnostics.length ?? 0}
              </span>
            }
          >
            <div className="hazard-list">
              {analysis?.diagnostics.map((item) => (
                <button
                  key={item.id}
                  className={
                    "hazard-row " +
                    (diagnostic?.id === item.id ? "selected" : "")
                  }
                  onClick={() => {
                    onDiagnose(item.code);
                    const next = road.segments.findIndex(
                      (s) => s.s >= item.segment - 0.1,
                    );
                    if (next >= 0) setIndex(next);
                  }}
                >
                  <span className={"hazard-icon " + item.severity}>
                    <Ruler size={14} />
                  </span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>
                      {item.code} · {item.segment} m
                    </small>
                  </span>
                  <i className={"severity-dot " + item.severity} />
                </button>
              ))}
              {!analysis?.diagnostics.length && (
                <Empty>No flagged defects.</Empty>
              )}
            </div>
          </Panel>
          <Panel title="Calculation Inspector" icon={<Code2 size={17} />}>
            {diagnostic ? (
              <Inspector
                diagnostic={diagnostic}
                onFocusTwin={onFocusTwin}
              />
            ) : (
              <Empty>Select a diagnostic to find its inputs and method.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
