import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import { frameAt, usePlayback } from "./playback";
import {
  defaultLayers,
  type Analysis,
  type CameraMode,
  type Layers,
  type Road,
  type Simulation,
  type Vehicle,
  type Weather,
} from "./types";

export function roadPosition(road: Road, s: number, offset = 0) {
  const samples = road.segments;
  const i = Math.min(
    samples.length - 2,
    Math.max(0, Math.floor((s / road.length) * (samples.length - 1))),
  );
  const a = samples[i],
    b = samples[i + 1];
  const t = THREE.MathUtils.clamp((s - a.s) / (b.s - a.s), 0, 1);
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const length = Math.hypot(dx, dz) || 1;
  return {
    position: new THREE.Vector3(
      a.x + dx * t + (offset * dz) / length,
      a.y + (b.y - a.y) * t,
      a.z + dz * t - (offset * dx) / length,
    ),
    angle: Math.atan2(dx, dz),
  };
}

function laneBand(
  road: Road,
  left: number,
  right: number,
  y: number,
  start = 0,
  end = road.length,
  stepSize = 3,
) {
  const vertices: number[] = [],
    indices: number[] = [];
  const steps = Math.max(1, Math.ceil((end - start) / stepSize));
  for (let i = 0; i <= steps; i++) {
    const s = start + ((end - start) * i) / steps;
    for (const offset of [left, right]) {
      const p = roadPosition(road, s, offset).position;
      vertices.push(p.x, p.y + y, p.z);
    }
    if (i < steps) {
      const j = i * 2;
      indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function riskHeatmapGeometry(road: Road, width: number, analysis?: Analysis) {
  const profile = analysis?.road_dna?.segment_profile;
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const steps = Math.max(24, Math.ceil(road.length / 4));
  const cLow = new THREE.Color("#22c55e");
  const cMed = new THREE.Color("#f59e0b");
  const cHigh = new THREE.Color("#ef4444");

  const scoreAt = (s: number) => {
    if (profile && profile.length > 1) {
      let best = profile[0];
      let minDist = Math.abs(s - best.s);
      for (let i = 1; i < profile.length; i++) {
        const d = Math.abs(s - profile[i].s);
        if (d < minDist) {
          minDist = d;
          best = profile[i];
        }
      }
      return best.risk_score;
    }
    const dist = Math.abs(s - road.focus);
    return dist < 53 ? 72 : Math.max(12, 48 - dist * 0.25);
  };

  for (let i = 0; i <= steps; i++) {
    const s = (road.length * i) / steps;
    const score = scoreAt(s);
    const col =
      score >= 62
        ? cMed.clone().lerp(cHigh, Math.min(1, (score - 62) / 30))
        : cLow.clone().lerp(cMed, Math.min(1, Math.max(0, (score - 18) / 44)));
    for (const offset of [-width / 2 + 0.34, width / 2 - 0.34]) {
      const p = roadPosition(road, s, offset).position;
      vertices.push(p.x, p.y + 0.052, p.z);
      colors.push(col.r, col.g, col.b);
    }
    if (i < steps) {
      const j = i * 2;
      indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function Band({
  geometry,
  color,
  opacity = 1,
  roughness = 0.84,
}: {
  geometry: THREE.BufferGeometry;
  color: string;
  opacity?: number;
  roughness?: number;
}) {
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial
        side={THREE.DoubleSide}
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        roughness={roughness}
        depthWrite={opacity > 0.5}
      />
    </mesh>
  );
}

function terrainHeight(x: number, z: number, road: Road) {
  // Blend elevations across switchbacks to avoid cliffs at the nearest-point boundary.
  let elevation = 0, weights = 0, distance = Infinity;
  for (const point of road.segments) {
    const delta = (x - point.x) ** 2 + (z - point.z) ** 2;
    distance = Math.min(distance, delta);
    const weight = 1 / ((delta + 12) ** 2);
    elevation += point.y * weight;
    weights += weight;
  }
  distance = Math.sqrt(distance);
  const blend = THREE.MathUtils.smoothstep(distance, 7, 63);
  const broad =
    13 * Math.sin(x * 0.011 + z * 0.015) +
    14 * Math.cos(z * 0.018 - x * 0.006) +
    8 * Math.sin(x * 0.025 + z * 0.035);
  const hill = road.occluders.reduce(
    (height, [ox, oz, radius]) =>
      height +
      Math.max(0, 1 - Math.hypot(x - ox, z - oz) / (radius * 2.8)) ** 1.5 *
        radius *
        1.45,
    0,
  );
  const gullies =
    4.7 * Math.sin(z * 0.047 - x * 0.026) * Math.cos(x * 0.021 + z * 0.012);
  const ridge =
    22 *
    Math.sin(x * 0.007 - z * 0.012) ** 2 *
    THREE.MathUtils.smoothstep(distance, 48, 270);
  return elevation / weights - 1.65 + blend * (broad + gullies + hill + ridge + 4);
}

function random(seed: number) {
  let state = seed;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function Ground({
  road,
  quality,
  weather,
  contours,
}: {
  road: Road;
  quality: "low" | "medium" | "high";
  weather: Weather;
  contours: boolean;
}) {
  const data = useMemo(() => {
    const extent = Math.min(5000, Math.max(440, road.length * 0.72));
    const segs = quality === "high" ? 200 : quality === "medium" ? 152 : 112;
    const geometry = new THREE.PlaneGeometry(
      extent * 2,
      extent * 2,
      segs,
      segs,
    ).rotateX(-Math.PI / 2);
    const position = geometry.getAttribute("position"),
      colors = [];
    const palette = ["#183f3c", "#285745", "#4b7554", "#79935e", "#abb976"].map(
      (c) => new THREE.Color(c),
    );
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i);
      const y = terrainHeight(x, z, road);
      position.setY(i, y);
      const v =
        Math.sin(x * 0.042 + z * 0.018) +
        Math.cos(z * 0.033 - x * 0.018) +
        Math.sin((x + z) * 0.11) * 0.29;
      const angle =
        THREE.MathUtils.clamp((v + 2.3) / 4.6, 0, 0.999) * (palette.length - 1);
      const c = palette[Math.floor(angle)]
        .clone()
        .lerp(palette[Math.ceil(angle)], angle % 1);
      colors.push(c.r, c.g, c.b);
    }
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute("normal");
    const stone = new THREE.Color("#7f755f");
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i);
      const scree =
        1 -
        THREE.MathUtils.smoothstep(
          normals.getY(i) + Math.sin(x * 0.12 + z * 0.19) * 0.12,
          0.57,
          0.89,
        );
      for (const [axis, component] of [stone.r, stone.g, stone.b].entries()) {
        const c = i * 3 + axis;
        colors[c] = THREE.MathUtils.lerp(colors[c], component, scree * 0.72);
      }
    }
    const rng = random(3349),
      trees: {
        x: number;
        y: number;
        z: number;
        size: number;
        angle: number;
        color: string;
      }[] = [];
    const focus = roadPosition(road, road.focus).position;
    const treeCount = quality === "high" ? 5000 : quality === "medium" ? 3400 : 2100;
    for (let i = 0; i < treeCount; i++) {
      const x = (rng() - 0.5) * Math.min(extent, 450) + focus.x,
        z = (rng() - 0.5) * Math.min(extent, 420) + focus.z;
      if (
        road.segments.some(
          (point) =>
            (x - point.x) ** 2 + (z - point.z) ** 2 <
            (road.width || 6) ** 2 * 1.25,
        )
      )
        continue;
      const cluster =
        Math.sin(x * 0.027 + z * 0.038) + Math.cos(z * 0.041 - x * 0.013);
      if (rng() > 0.58 + cluster * 0.31) continue;
      const size = 3.4 + rng() ** 1.45 * 10;
      trees.push({
        x,
        y: terrainHeight(x, z, road),
        z,
        size,
        angle: rng() * Math.PI,
        color: ["#12433d", "#236451", "#52835a", "#185049", "#70964f"][
          Math.floor(rng() * 5)
        ],
      });
    }
    // Bake soft shade into the terrain even when real-time shadows are disabled.
    const spacing = extent * 2 / segs;
    const shade = new Float32Array(position.count);
    for (const tree of trees) {
      const col = Math.round((tree.x + extent) / spacing);
      const row = Math.round((tree.z + extent) / spacing);
      for (let j = Math.max(0, row - 2); j <= Math.min(segs, row + 2); j++) {
        for (let k = Math.max(0, col - 2); k <= Math.min(segs, col + 2); k++) {
          const index = j * (segs + 1) + k;
          const distance = Math.hypot(position.getX(index) - tree.x, position.getZ(index) - tree.z);
          shade[index] = Math.max(shade[index], 0.59 * Math.exp(-5 * (distance / tree.size) ** 2));
        }
      }
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(
      colors.map((c, i) => c * (1 - shade[Math.floor(i / 3)])), 3,
    ));
    return { geometry, trees };
  }, [road, quality]);
  const tops = useRef<THREE.InstancedMesh>(null);
  const understory = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const dummy = new THREE.Object3D();
    data.trees.forEach((tree, i) => {
      dummy.position.set(tree.x, tree.y + tree.size * 0.64, tree.z);
      dummy.rotation.set(tree.angle * 0.04, tree.angle, 0);
      dummy.scale.set(tree.size * 0.23, tree.size * 0.56, tree.size * 0.23);
      dummy.updateMatrix();
      tops.current?.setMatrixAt(i, dummy.matrix);
      const foliage = new THREE.Color(tree.color);
      tops.current?.setColorAt(i, foliage);
      dummy.position.set(
        tree.x + tree.size * 0.06,
        tree.y + tree.size * 0.38,
        tree.z + tree.size * 0.06,
      );
      dummy.scale.set(tree.size * 0.29, tree.size * 0.42, tree.size * 0.29);
      dummy.updateMatrix();
      understory.current?.setMatrixAt(i, dummy.matrix);
      understory.current?.setColorAt(i, foliage.clone().multiplyScalar(0.74));
      dummy.position.set(tree.x, tree.y + tree.size * 0.2, tree.z);
      dummy.scale.set(tree.size * 0.045, tree.size * 0.82, tree.size * 0.045);
      dummy.updateMatrix();
      trunks.current?.setMatrixAt(i, dummy.matrix);
    });
    if (tops.current) {
      tops.current.instanceMatrix.needsUpdate = true;
      if (tops.current.instanceColor)
        tops.current.instanceColor.needsUpdate = true;
    }
    if (understory.current) {
      understory.current.instanceMatrix.needsUpdate = true;
      if (understory.current.instanceColor)
        understory.current.instanceColor.needsUpdate = true;
    }
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
  }, [data]);
  return (
    <>
      <mesh geometry={data.geometry} receiveShadow>
        <meshStandardMaterial
          key={String(contours)}
          onBeforeCompile={(shader) => {
            shader.vertexShader =
              "varying vec3 groundPoint;\n" +
              shader.vertexShader.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\ngroundPoint = position;",
              );
            shader.fragmentShader =
              "varying vec3 groundPoint;\n" +
              shader.fragmentShader.replace(
                "#include <color_fragment>",
                `
              #include <color_fragment>
              vec2 grainPoint = groundPoint.xz * 1.34;
              float grain = fract(sin(dot(floor(grainPoint), vec2(12.9898, 78.233))) * 43758.5453);
              diffuseColor.rgb *= mix(0.96, 1.04, grain);
              ${contours ? "float interval = groundPoint.y / 5.0; float contour = 1.0 - smoothstep(0.0, max(0.035, fwidth(interval) * 1.25), abs(fract(interval + .5) - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.39,.59,.58), contour * .38);" : ""}
            `,
              );
          }}
          customProgramCacheKey={() =>
            contours ? "survey-terrain" : "terrain"
          }
          vertexColors
          color={
            weather === "night"
              ? "#5e6d7a"
              : weather === "rain"
                ? "#9faab0"
                : "#dae3d9"
          }
          roughness={0.99}
        />
      </mesh>
      <instancedMesh
        ref={tops}
        args={[undefined, undefined, data.trees.length]}
        castShadow={quality === "high"}
        receiveShadow
      >
        <coneGeometry args={[1, 1.3, 6]} />
        <meshStandardMaterial roughness={0.92} flatShading />
      </instancedMesh>
      {quality !== "low" && (
        <instancedMesh
          ref={understory}
          args={[undefined, undefined, data.trees.length]}
          receiveShadow
        >
          <coneGeometry args={[1, 1.15, 6]} />
          <meshStandardMaterial roughness={0.94} flatShading />
        </instancedMesh>
      )}
      <instancedMesh
        ref={trunks}
        args={[undefined, undefined, data.trees.length]}
      >
        <cylinderGeometry args={[0.75, 1, 1, 5]} />
        <meshStandardMaterial color="#594a33" />
      </instancedMesh>
    </>
  );
}

function ObservationPulses({
  road,
  networkCenter,
  sensorRange,
  width,
  simulation,
}: {
  road: Road;
  networkCenter: number;
  sensorRange: number;
  width: number;
  simulation?: Simulation;
}) {
  const pulseA = useRef<THREE.Mesh>(null);
  const pulseB = useRef<THREE.Mesh>(null);
  const endpoints = useMemo(() => {
    return [-1, 1].map((n) => {
      const p = roadPosition(
        road,
        networkCenter + n * Math.min(sensorRange * 0.65, 60),
        n * (width / 2 + 2),
      ).position;
      return new THREE.Vector3(p.x, p.y + 4, p.z);
    });
  }, [road, networkCenter, sensorRange, width]);

  useFrame(() => {
    const t = usePlayback.getState().time;
    const frame = frameAt(simulation, t);
    const active = frame && frame.tracks > 0 && frame.status !== "OFFLINE";
    const color = frame?.status === "CONFLICT" ? "#ff5b66" : "#4ee2ff";
    if (pulseA.current) {
      pulseA.current.visible = Boolean(active);
      if (active) {
        const u = (t * 0.9) % 1;
        pulseA.current.position.lerpVectors(endpoints[0], endpoints[1], u);
        (pulseA.current.material as THREE.MeshBasicMaterial).color.set(color);
      }
    }
    if (pulseB.current) {
      pulseB.current.visible = Boolean(active);
      if (active) {
        const u = (t * 0.9 + 0.5) % 1;
        pulseB.current.position.lerpVectors(endpoints[1], endpoints[0], u);
        (pulseB.current.material as THREE.MeshBasicMaterial).color.set(color);
      }
    }
  });

  return (
    <>
      <mesh ref={pulseA}>
        <sphereGeometry args={[0.62, 10, 8]} />
        <meshBasicMaterial color="#4ee2ff" />
      </mesh>
      <mesh ref={pulseB}>
        <sphereGeometry args={[0.62, 10, 8]} />
        <meshBasicMaterial color="#4ee2ff" />
      </mesh>
    </>
  );
}

function RoadMesh({
  road,
  weather,
  layers,
  simulation,
  analysis,
  sensorRange,
}: {
  road: Road;
  weather: Weather;
  layers: Layers;
  simulation?: Simulation;
  analysis?: Analysis;
  sensorRange: number;
}) {
  const width = road.width || 6.2;
  const used = simulation?.interventions || [];
  const hasMarkers = used.some((item) => item.id === "markers");
  const hasMarkings = used.some((item) => item.id === "markings");
  const hasVisibility = used.some((item) => item.id === "visibility");

  const model = useMemo(() => {
    const stripes: THREE.BufferGeometry[] = [];
    for (let s = 0; s < road.length; s += 10)
      stripes.push(
        laneBand(road, -0.08, 0.08, 0.072, s, Math.min(s + 4.1, road.length)),
      );

    // Guardrail lines along sharp curvature segments
    const guardrails: [number, number, number][][] = [];
    const chevronPos: { pos: THREE.Vector3; angle: number }[] = [];
    const studs: THREE.Vector3[] = [];
    for (let s = 8; s < road.length - 8; s += 14) {
      const p = roadPosition(road, s, 0);
      studs.push(new THREE.Vector3(p.position.x, p.position.y + 0.085, p.position.z));
    }
    const sharpSegments = road.segments.filter((seg) => Math.abs(seg.curvature) > 0.011);
    if (sharpSegments.length > 1) {
      for (const side of [-1, 1]) {
        const pts: [number, number, number][] = [];
        let lastS = -999;
        for (const seg of sharpSegments) {
          if (seg.s - lastS > 28 && pts.length > 1) {
            guardrails.push([...pts]);
            pts.length = 0;
          }
          const here = roadPosition(road, seg.s, side * (width / 2 + 0.78));
          pts.push([here.position.x, here.position.y + 0.68, here.position.z]);
          lastS = seg.s;
        }
        if (pts.length > 1) guardrails.push(pts);
      }
      for (let i = 0; i < sharpSegments.length; i += Math.max(4, Math.floor(sharpSegments.length / 4))) {
        const seg = sharpSegments[i];
        const side = seg.curvature >= 0 ? -1 : 1;
        const pos = roadPosition(road, seg.s, side * (width / 2 + 1.25));
        chevronPos.push({ pos: pos.position, angle: pos.angle });
      }
    }

    const edgeW = hasMarkings ? 0.16 : 0.09;
    return {
      bed: laneBand(road, -width / 2 - 1.1, width / 2 + 1.1, 0.005),
      asphalt: laneBand(road, -width / 2, width / 2, 0.035),
      edges: [
        laneBand(road, -width / 2 + 0.2, -width / 2 + 0.2 + edgeW, 0.062),
        laneBand(road, width / 2 - 0.2 - edgeW, width / 2 - 0.2, 0.062),
      ],
      stripes,
      heatmap: riskHeatmapGeometry(road, width, analysis),
      guardrails,
      chevronPos,
      studs,
      crossing: Array.from({ length: 8 }, (_, i) =>
        laneBand(
          road,
          -width / 2 + 0.28,
          width / 2 - 0.28,
          0.068,
          Math.max(0, road.focus - 5 + i * 1.15),
          Math.min(road.length, road.focus - 4.55 + i * 1.15),
        ),
      ),
      paths: [-1, 1].map((n) =>
        road.segments.map((p) => {
          const at = roadPosition(road, p.s, n * width * 0.23).position;
          return [at.x, at.y + 0.19, at.z] as [number, number, number];
        }),
      ),
    };
  }, [road, width, analysis, hasMarkings]);

  const station = used.find((item) =>
    ["ghost", "blind-warning"].includes(item.id),
  );
  const networkCenter = station?.at ?? road.focus;
  const isWet = weather === "rain" || weather === "slippery";

  return (
    <>
      <Band geometry={model.bed} color="#7c735f" />
      <mesh geometry={model.asphalt} receiveShadow>
        <meshStandardMaterial
          side={THREE.DoubleSide}
          color={
            weather === "rain"
              ? "#222931"
              : weather === "slippery"
                ? "#2a353c"
                : "#363b3e"
          }
          roughness={isWet ? 0.24 : 0.86}
          metalness={isWet ? 0.22 : 0.04}
        />
      </mesh>
      {layers.risk && (
        <mesh geometry={model.heatmap} receiveShadow>
          <meshStandardMaterial
            vertexColors
            transparent
            opacity={0.44}
            roughness={0.7}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {model.edges.map((g, i) => (
        <Band key={i} geometry={g} color={hasMarkings ? "#f4fff5" : "#d7e4d7"} />
      ))}
      {model.stripes.map((g, i) => (
        <Band key={i} geometry={g} color="#f0df94" />
      ))}
      {model.studs.map((pt, i) => (
        <mesh key={"stud-" + i} position={pt}>
          <boxGeometry args={[0.16, 0.04, 0.2]} />
          <meshStandardMaterial
            color={hasMarkers ? "#fff1a6" : "#b9b392"}
            emissive={hasMarkers ? "#ffb84d" : "#444"}
            emissiveIntensity={hasMarkers || weather === "night" ? 1.4 : 0.15}
          />
        </mesh>
      ))}
      {road.crossing &&
        model.crossing.map((g, i) => (
          <Band key={i} geometry={g} color="#e7edec" />
        ))}
      {model.guardrails.map((line, i) => (
        <Line key={"gr-" + i} points={line} color="#b4bec2" lineWidth={2.8} />
      ))}
      {model.chevronPos.map((ch, i) => (
        <group
          key={"chev-" + i}
          position={ch.pos}
          rotation={[0, ch.angle, 0]}
        >
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.05, 0.06, 1.8, 6]} />
            <meshStandardMaterial color="#8d99a6" metalness={0.6} />
          </mesh>
          <mesh position={[0, 1.85, 0]}>
            <boxGeometry args={[0.65, 0.5, 0.06]} />
            <meshStandardMaterial
              color="#f59e0b"
              emissive="#b45309"
              emissiveIntensity={weather === "night" ? 0.8 : 0.2}
            />
          </mesh>
        </group>
      ))}
      {layers.trajectories &&
        model.paths.map((line, i) => (
          <Line
            key={i}
            points={line}
            color={i ? "#ffa16e" : "#4ce5ff"}
            dashed
            dashSize={4}
            gapSize={2}
            lineWidth={2}
          />
        ))}
      {layers.occlusion &&
        road.occluders.map(([x, z, r], i) => (
          <mesh
            key={i}
            position={[x, terrainHeight(x, z, road) + 0.15, z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[r * (hasVisibility ? 0.72 : 1), 36]} />
            <meshBasicMaterial
              color="#f3646d"
              transparent
              opacity={0.25}
              depthWrite={false}
            />
          </mesh>
        ))}
      {layers.visibility &&
        [-1, 1].map((n) => {
          const points = [
            roadPosition(road, road.focus + n * 11).position,
            roadPosition(road, road.focus + n * 65, -18).position,
            roadPosition(road, road.focus + n * 65, 18).position,
          ];
          const g = new THREE.BufferGeometry().setFromPoints(
            points.map((p) => p.add(new THREE.Vector3(0, 1.1, 0))),
          );
          g.setIndex([0, 1, 2]);
          return (
            <mesh key={n} geometry={g}>
              <meshBasicMaterial
                color="#d9ee9e"
                side={THREE.DoubleSide}
                transparent
                opacity={0.22}
                depthWrite={false}
              />
            </mesh>
          );
        })}
      {layers.interventions &&
        used.map((item) => {
          if (item.id === "rumble" || item.id === "calming") {
            return [-2.4, -0.8, 0.8, 2.4].map((offsetS, j) => {
              const p = roadPosition(road, Math.max(0, item.at + offsetS), 0);
              return (
                <mesh
                  key={`${item.id}-${j}`}
                  position={[p.position.x, p.position.y + 0.08, p.position.z]}
                  rotation={[0, p.angle, 0]}
                >
                  <boxGeometry
                    args={[width * 0.88, item.id === "calming" ? 0.14 : 0.06, 0.38]}
                  />
                  <meshStandardMaterial
                    color={item.id === "calming" ? "#ef4444" : "#f59e0b"}
                    emissive={item.id === "calming" ? "#7f1d1d" : "#92400e"}
                    emissiveIntensity={0.35}
                  />
                </mesh>
              );
            });
          }
          const { position, angle } = roadPosition(
            road,
            item.at,
            width / 2 + 1.55,
          );
          const isDynamic = item.id === "dynamic";
          const isWarning = item.id === "curve-warning" || item.id === "speed-limit";
          return (
            <group key={item.id} position={position} rotation={[0, angle, 0]}>
              <mesh position={[0, 1.4, 0]}>
                <cylinderGeometry args={[0.1, 0.13, 2.8, 8]} />
                <meshStandardMaterial color="#b1bbc3" metalness={0.55} />
              </mesh>
              <mesh position={[0, 2.9, 0]}>
                <boxGeometry
                  args={isDynamic ? [1.9, 1.15, 0.28] : [1.35, 1.0, 0.2]}
                />
                <meshStandardMaterial
                  color={isDynamic ? "#1e293b" : isWarning ? "#f59e0b" : "#38bdf8"}
                  emissive={isDynamic ? "#f59e0b" : isWarning ? "#b45309" : "#0ea5e9"}
                  emissiveIntensity={isDynamic ? 0.75 : 0.35}
                />
              </mesh>
            </group>
          );
        })}
      {station &&
        [-1, 1].map((direction) => {
          const s =
            networkCenter + direction * Math.min(sensorRange * 0.65, 60);
          const { position } = roadPosition(
            road,
            s,
            direction * (width / 2 + 2),
          );
          return (
            <group key={direction} position={position}>
              <mesh position={[0, 2.1, 0]}>
                <cylinderGeometry args={[0.12, 0.16, 4.2, 8]} />
                <meshStandardMaterial color="#90a9ba" metalness={0.5} />
              </mesh>
              <mesh position={[0, 4.2, 0]}>
                <sphereGeometry args={[0.42, 12, 8]} />
                <meshBasicMaterial color="#57d6f2" />
              </mesh>
              {layers.coverage && (
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1, 0]}>
                  <ringGeometry
                    args={[sensorRange * 0.69, sensorRange * 0.72, 48]}
                  />
                  <meshBasicMaterial
                    color="#64d6ef"
                    transparent
                    opacity={0.45}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>
          );
        })}
      {layers.communications && station && (
        <>
          <Line
            points={[-1, 1].map((n) => {
              const p = roadPosition(
                road,
                networkCenter + n * Math.min(sensorRange * 0.65, 60),
                n * (width / 2 + 2),
              ).position;
              return [p.x, p.y + 4, p.z] as [number, number, number];
            })}
            color="#57dafa"
            lineWidth={2.2}
            dashed
            dashSize={5}
            gapSize={3}
          />
          <ObservationPulses
            road={road}
            networkCenter={networkCenter}
            sensorRange={sensorRange}
            width={width}
            simulation={simulation}
          />
        </>
      )}
    </>
  );
}

function VehicleModel({
  vehicle,
  road,
  simulation,
  stopping,
  inspected,
  weather,
  onInspect,
}: {
  vehicle: Vehicle;
  road: Road;
  simulation?: Simulation;
  stopping: boolean;
  inspected: boolean;
  weather: Weather;
  onInspect?: (id: string) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const envelope = useRef<THREE.Mesh>(null);
  const reactEnvelope = useRef<THREE.Mesh>(null);
  const braking = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(() => {
    if (!group.current) return;
    const state = frameAt(
      simulation,
      usePlayback.getState().time,
    )?.vehicles.find((item) => item.id === vehicle.id);
    group.current.visible = Boolean(state && !state.exited);
    if (!state) return;
    const p = roadPosition(road, state.s, state.l);
    group.current.position.copy(p.position);
    group.current.rotation.y =
      p.angle + (vehicle.direction === -1 ? Math.PI : 0);
    if (braking.current)
      braking.current.emissiveIntensity = state.brake ? 3.2 : 0.15;
    if (envelope.current) {
      const distance = Math.max(0.5, state.stop);
      envelope.current.position.z = distance / 2 + 2;
      envelope.current.scale.z = distance;
    }
    if (reactEnvelope.current) {
      const reactD = Math.max(0.3, state.react ?? state.v * 1.25);
      reactEnvelope.current.position.z = reactD / 2 + 1.5;
      reactEnvelope.current.scale.z = reactD;
    }
  });

  const kind = vehicle.kind;
  const heavy = kind === "truck" || kind === "bus";
  const twoWheeler = kind === "motorcycle" || kind === "scooter" || kind === "bicycle";
  const rickshaw = kind === "auto-rickshaw";
  const length =
    kind === "bus"
      ? 10.5
      : kind === "truck"
        ? 8.3
        : rickshaw
          ? 2.7
          : twoWheeler
            ? 2.0
            : 4.35;
  const width = heavy ? 2.5 : rickshaw ? 1.35 : twoWheeler ? 0.7 : 1.81;
  const showBeam = weather === "night" || weather === "fog" || weather === "rain";

  return (
    <group
      ref={group}
      onClick={(e) => {
        e.stopPropagation();
        onInspect?.(vehicle.id);
      }}
    >
      {inspected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]}>
          <ringGeometry args={[Math.max(width, 1.5) * 0.9, Math.max(width, 1.5) * 1.15, 28]} />
          <meshBasicMaterial color="#4ee2ff" side={THREE.DoubleSide} />
        </mesh>
      )}

      {kind === "truck" && (
        <>
          <mesh position={[0, 1.65, -length * 0.12]} castShadow>
            <boxGeometry args={[width, 2.2, length * 0.68]} />
            <meshStandardMaterial color={vehicle.color} metalness={0.3} roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.4, length * 0.34]} castShadow>
            <boxGeometry args={[width * 0.92, 1.8, length * 0.25]} />
            <meshStandardMaterial color="#e5edf4" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.68, length * 0.455]}>
            <boxGeometry args={[width * 0.82, 0.65, 0.08]} />
            <meshStandardMaterial color="#162836" roughness={0.2} metalness={0.5} />
          </mesh>
        </>
      )}

      {kind === "bus" && (
        <>
          <mesh position={[0, 1.65, 0]} castShadow>
            <boxGeometry args={[width, 2.45, length]} />
            <meshStandardMaterial color={vehicle.color} metalness={0.35} roughness={0.42} />
          </mesh>
          <mesh position={[0, 2.05, 0.05]}>
            <boxGeometry args={[width + 0.04, 0.72, length * 0.9]} />
            <meshStandardMaterial color="#152635" roughness={0.18} metalness={0.6} />
          </mesh>
          <mesh position={[0, 2.95, 0]}>
            <boxGeometry args={[width * 0.6, 0.22, length * 0.45]} />
            <meshStandardMaterial color="#d2dbe3" roughness={0.6} />
          </mesh>
        </>
      )}

      {kind === "car" && (
        <>
          <mesh position={[0, 0.68, 0]} castShadow>
            <boxGeometry args={[width, 0.64, length]} />
            <meshStandardMaterial color={vehicle.color} metalness={0.52} roughness={0.34} />
          </mesh>
          <mesh position={[0, 1.2, -0.15]} castShadow>
            <boxGeometry args={[width * 0.82, 0.52, length * 0.52]} />
            <meshStandardMaterial color="#192b38" metalness={0.25} roughness={0.22} />
          </mesh>
        </>
      )}

      {rickshaw && (
        <>
          <mesh position={[0, 0.62, -0.15]} castShadow>
            <boxGeometry args={[width, 0.62, length * 0.74]} />
            <meshStandardMaterial color="#f5c518" metalness={0.3} roughness={0.45} />
          </mesh>
          <mesh position={[0, 1.32, -0.08]} castShadow>
            <boxGeometry args={[width * 0.94, 0.78, length * 0.68]} />
            <meshStandardMaterial color="#1d2b36" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.9, length * 0.34]} rotation={[-0.25, 0, 0]}>
            <boxGeometry args={[width * 0.65, 0.7, 0.4]} />
            <meshStandardMaterial color={vehicle.color} metalness={0.35} roughness={0.4} />
          </mesh>
        </>
      )}

      {twoWheeler && (
        <>
          <mesh position={[0, 0.56, 0]} castShadow>
            <boxGeometry args={[0.38, 0.48, length * 0.76]} />
            <meshStandardMaterial color={vehicle.color} metalness={0.48} roughness={0.38} />
          </mesh>
          <mesh position={[0, 1.18, -0.12]} castShadow>
            <capsuleGeometry args={[0.18, 0.48, 4, 8]} />
            <meshStandardMaterial color="#273847" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.62, -0.02]}>
            <sphereGeometry args={[0.17, 10, 8]} />
            <meshStandardMaterial color="#f2f6fa" roughness={0.3} metalness={0.2} />
          </mesh>
        </>
      )}

      {/* Wheels */}
      {twoWheeler
        ? [-0.68, 0.68].map((zOff, i) => (
            <mesh
              key={"tw-" + i}
              position={[0, 0.3, zOff]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.3, 0.3, 0.1, 12]} />
              <meshStandardMaterial color="#152026" />
            </mesh>
          ))
        : rickshaw
          ? [
              [0, 0.28, length * 0.38],
              [-width * 0.46, 0.28, -length * 0.32],
              [width * 0.46, 0.28, -length * 0.32],
            ].map(([wx, wy, wz], i) => (
              <mesh
                key={"rk-" + i}
                position={[wx, wy, wz]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.28, 0.28, 0.16, 10]} />
                <meshStandardMaterial color="#152026" />
              </mesh>
            ))
          : [-1, 1].map((side) =>
              (kind === "truck" ? [-0.36, -0.05, 0.35] : [-0.32, 0.32]).map((axle) => (
                <mesh
                  key={side + ":" + axle}
                  position={[side * width * 0.47, 0.34, axle * length]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry
                    args={[heavy ? 0.46 : 0.31, heavy ? 0.46 : 0.31, 0.24, 10]}
                  />
                  <meshStandardMaterial color="#152026" />
                </mesh>
              )),
            )}

      {/* Headlights */}
      <mesh position={[0, 0.58, length / 2 + 0.02]}>
        <boxGeometry args={[width * 0.82, 0.14, 0.04]} />
        <meshStandardMaterial
          color="#fff7d6"
          emissive="#ffe29a"
          emissiveIntensity={showBeam ? 2.2 : 0.65}
        />
      </mesh>

      {/* Headlight beam cone in night / fog / rain */}
      {showBeam && (
        <mesh
          position={[0, 0.52, length / 2 + 7.5]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <coneGeometry args={[width * 1.45, 15, 12, 1, true]} />
          <meshBasicMaterial
            color="#fff2bd"
            transparent
            opacity={weather === "night" ? 0.16 : 0.08}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Brake / Taillights */}
      <mesh position={[0, 0.56, -length / 2 - 0.025]}>
        <boxGeometry args={[width * 0.8, 0.16, 0.045]} />
        <meshStandardMaterial
          ref={braking}
          color="#d43e37"
          emissive="#ff4136"
        />
      </mesh>

      {/* Stopping & reaction distance overlays */}
      {(stopping || inspected) && (
        <>
          <mesh ref={envelope} position={[0, 0.11, 2]}>
            <boxGeometry args={[width + 0.6, 0.04, 1]} />
            <meshBasicMaterial
              color={inspected ? "#44d9f8" : "#65d5f0"}
              opacity={inspected ? 0.38 : 0.23}
              transparent
              depthWrite={false}
            />
          </mesh>
          {inspected && (
            <mesh ref={reactEnvelope} position={[0, 0.14, 1.5]}>
              <boxGeometry args={[width + 0.3, 0.05, 1]} />
              <meshBasicMaterial
                color="#f59e0b"
                opacity={0.42}
                transparent
                depthWrite={false}
              />
            </mesh>
          )}
        </>
      )}
    </group>
  );
}

function Camera({
  road,
  simulation,
  mode,
  selected,
  focusChainage,
  onFpsAdapt,
}: {
  road: Road;
  simulation?: Simulation;
  mode: CameraMode;
  selected?: string;
  focusChainage?: number | null;
  onFpsAdapt?: () => void;
}) {
  const camera = useThree((state) => state.camera);
  const orient = useMemo(() => new THREE.Vector3(), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const initial = useRef(true);
  const orbitAngle = useRef(0);
  const slowFrames = useRef(0);

  useEffect(() => {
    initial.current = true;
  }, [mode, road]);

  useFrame((_, dt) => {
    if (onFpsAdapt && dt > 0.055) {
      slowFrames.current += 1;
      if (slowFrames.current > 24) {
        slowFrames.current = 0;
        onFpsAdapt();
      }
    } else {
      slowFrames.current = Math.max(0, slowFrames.current - 1);
    }

    if (mode === "Free camera") return;
    const anchorS = focusChainage ?? road.focus;
    const focus = roadPosition(road, anchorS).position;
    const viewScale = THREE.MathUtils.clamp(road.length / 600, 0.65, 6);
    target.copy(focus);
    if (mode === "Bird’s-eye" || mode === "Satellite overhead") {
      const alt = mode === "Satellite overhead" ? 410 * viewScale : 320 * viewScale;
      desired.copy(focus).add(new THREE.Vector3(0, alt, 4));
    } else if (mode === "Orbit") {
      orbitAngle.current += Math.min(dt, 0.1) * 0.16;
      const angle = orbitAngle.current + 0.55;
      const orbitScale = Math.max(1, Math.min(viewScale, 2.2));
      desired.copy(focus).add(new THREE.Vector3(
        Math.sin(angle) * 74 * orbitScale,
        48 * Math.min(orbitScale, 1.75),
        Math.cos(angle) * 74 * orbitScale,
      ));
    } else if (mode === "Drone") {
      const t = usePlayback.getState().time;
      const theta = t * 0.18 + 0.7;
      desired.copy(focus).add(
        new THREE.Vector3(
          Math.cos(theta) * 95 * viewScale,
          56 * viewScale,
          Math.sin(theta) * 95 * viewScale,
        ),
      );
    } else if (mode === "Survey flyover") {
      const progress = THREE.MathUtils.smoothstep(
        usePlayback.getState().time / 30,
        0,
        1,
      );
      const start = Math.max(0, anchorS - 160);
      const end = Math.min(road.length, anchorS + 140);
      const chainage = THREE.MathUtils.lerp(start, end, progress);
      const position = roadPosition(road, chainage, -34).position;
      desired
        .copy(position)
        .add(new THREE.Vector3(0, 28 + 9 * Math.sin(progress * Math.PI), 0));
      target.copy(
        roadPosition(road, Math.min(road.length, chainage + 37)).position,
      );
    } else if (mode === "Cinematic") {
      target.add(new THREE.Vector3(-30 * viewScale, 0, -11));
      desired
        .copy(target)
        .add(
          new THREE.Vector3(68 * viewScale, 96 * viewScale, 107 * viewScale),
        );
    } else if (mode === "Roadside sensor") {
      const here = roadPosition(
        road,
        anchorS - 47,
        road.width || 6,
      ).position;
      desired.copy(here).add(new THREE.Vector3(0, 10, 0));
    } else {
      const frame = frameAt(simulation, usePlayback.getState().time);
      const candidate =
        mode === "Motorcycle"
          ? simulation?.vehicles.find(
              (vehicle) => vehicle.kind === "motorcycle",
            )
          : simulation?.vehicles.find((vehicle) => vehicle.id === selected) ||
            simulation?.vehicles[0];
      const datum = frame?.vehicles.find((item) => item.id === candidate?.id);
      if (datum && candidate) {
        const p = roadPosition(road, datum.s, datum.l).position;
        desired
          .copy(p)
          .add(new THREE.Vector3(0, mode === "Follow vehicle" ? 7 : 1.7, 0));
        if (mode === "Follow vehicle")
          desired.add(
            roadPosition(road, datum.s - candidate.direction * 14).position.sub(
              roadPosition(road, datum.s).position,
            ),
          );
        target
          .copy(
            roadPosition(
              road,
              datum.s +
                candidate.direction * (mode === "Follow vehicle" ? 8 : 19),
            ).position,
          )
          .add(new THREE.Vector3(0, 1.3, 0));
      } else desired.copy(focus).add(new THREE.Vector3(115, 170, 150));
    }
    if (initial.current) {
      camera.position.copy(desired);
      orient.copy(target);
      initial.current = false;
    }
    const blend = 1 - Math.exp(-Math.min(dt, 0.15) * 7);
    camera.position.lerp(desired, blend);
    orient.lerp(target, blend);
    camera.lookAt(orient);
    camera.updateMatrixWorld();
  }, -1);

  return mode === "Free camera" ? (
    <OrbitControls
      makeDefault
      target={roadPosition(road, focusChainage ?? road.focus).position}
      maxPolarAngle={Math.PI * 0.49}
    />
  ) : null;
}

function SurveyPin({
  road,
  chainage,
  label,
}: {
  road: Road;
  chainage: number;
  label: RefObject<HTMLDivElement | null>;
}) {
  const at = useMemo(() => roadPosition(road, chainage).position, [road, chainage]);
  const projected = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, size }) => {
    if (!label.current) return;
    projected.copy(at);
    projected.y += 12;
    projected.project(camera);
    const visible =
      Math.abs(projected.x) < 0.96 &&
      Math.abs(projected.y) < 0.88 &&
      projected.z < 1 &&
      projected.z > -1;
    label.current.style.visibility = visible ? "visible" : "hidden";
    if (visible) {
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (0.5 - projected.y * 0.5) * size.height;
      label.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  });

  return (
    <group position={at}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.19, 0]}>
        <ringGeometry args={[4.1, 4.65, 48]} />
        <meshBasicMaterial
          color="#ffc389"
          transparent
          opacity={0.82}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 6, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 12, 5]} />
        <meshBasicMaterial color="#ffc389" transparent opacity={0.72} />
      </mesh>
    </group>
  );
}

function SkyDome({ weather }: { weather: Weather }) {
  const palette = useMemo(() => {
    if (weather === "night") {
      return { top: new THREE.Color("#040913"), horizon: new THREE.Color("#0f1c30") };
    }
    if (weather === "rain") {
      return { top: new THREE.Color("#253445"), horizon: new THREE.Color("#4e6170") };
    }
    if (weather === "fog") {
      return { top: new THREE.Color("#6b7f8c"), horizon: new THREE.Color("#9db0b8") };
    }
    return { top: new THREE.Color("#1f3a56"), horizon: new THREE.Color("#7ea1ab") };
  }, [weather]);

  const uniforms = useMemo(
    () => ({
      uTop: { value: palette.top },
      uHorizon: { value: palette.horizon },
    }),
    [palette],
  );

  return (
    <mesh scale={[4800, 4800, 4800]}>
      <sphereGeometry args={[1, 24, 16]} />
      <shaderMaterial
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec3 vWorld;
          void main() {
            vWorld = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          varying vec3 vWorld;
          void main() {
            float h = clamp(normalize(vWorld).y * 1.65, 0.0, 1.0);
            gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.65)), 1.0);
          }
        `}
      />
    </mesh>
  );
}

function Conflicts({
  road,
  simulation,
}: {
  road: Road;
  simulation?: Simulation;
}) {
  const group = useRef<THREE.Group>(null);
  const events =
    simulation?.events.filter(
      (item) =>
        item.s !== undefined && ["collision", "conflict"].includes(item.type),
    ) || [];
  useFrame(() => {
    if (!group.current) return;
    const time = usePlayback.getState().time;
    group.current.children.forEach((item, i) => {
      const dt = time - events[i].time;
      const active = dt >= 0 && dt < 8;
      item.visible = active;
      if (active) {
        const pulse = 1 + 0.25 * Math.sin(dt * 5.2);
        item.scale.set(pulse, pulse, 1);
      }
    });
  });
  return (
    <group ref={group}>
      {events.map((event, i) => (
        <mesh
          key={i}
          position={roadPosition(road, event.s!).position.add(
            new THREE.Vector3(0, 0.3, 0),
          )}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[4.25, 5, 24]} />
          <meshBasicMaterial
            color={event.type === "collision" ? "#ff545d" : "#ffba65"}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

function Rain({ road }: { road: Road }) {
  const ref = useRef<THREE.LineSegments>(null);
  const origin = roadPosition(road, road.focus).position;
  const data = useMemo(() => {
    const rng = random(258);
    const points: number[] = [];
    for (let i = 0; i < 240; i++) {
      const x = (rng() - 0.5) * 280,
        y = rng() * 105,
        z = (rng() - 0.5) * 280;
      points.push(x, y, z, x + 1.1, y - 4, z + 0.7);
    }
    return new Float32Array(points);
  }, []);
  useFrame((_, dt) => {
    if (ref.current)
      ref.current.position.y =
        origin.y +
        20 -
        ((ref.current.position.y - origin.y - 20 + 120 + dt * 35) % 60);
  });
  return (
    <lineSegments ref={ref} position={[origin.x, origin.y + 20, origin.z]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#b0dcf7" transparent opacity={0.34} />
    </lineSegments>
  );
}

function Crossing({
  road,
  simulation,
  obstacle,
}: {
  road: Road;
  simulation?: Simulation;
  obstacle: boolean;
}) {
  const body = useRef<THREE.Group>(null);
  const beginning = 7.4 + ((simulation?.seed ?? 17) % 5) * 0.35;
  useFrame(() => {
    if (!body.current) return;
    const t = usePlayback.getState().time - beginning;
    body.current.visible = t >= 0 && t <= 3.8;
    body.current.position.copy(
      roadPosition(
        road,
        road.focus,
        obstacle ? 0 : (t / 3.8 - 0.5) * (road.width || 6),
      ).position,
    );
  });
  return (
    <group ref={body} visible={false}>
      {obstacle ? (
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[1.2, 0.9, 1.2]} />
          <meshStandardMaterial color="#b37a40" />
        </mesh>
      ) : (
        <>
          <mesh position={[0, 1, 0]}>
            <capsuleGeometry args={[0.18, 0.85, 5, 8]} />
            <meshStandardMaterial color="#f7a54c" />
          </mesh>
          <mesh position={[0, 1.68, 0]}>
            <sphereGeometry args={[0.16, 12, 8]} />
            <meshStandardMaterial color="#8a5b46" />
          </mesh>
        </>
      )}
    </group>
  );
}

function FallbackMap({
  road,
  simulation,
  layers,
  inspectedVehicle,
  onInspectVehicle,
}: {
  road: Road;
  simulation?: Simulation;
  layers: Layers;
  inspectedVehicle?: string;
  onInspectVehicle?: (id: string) => void;
}) {
  const time = usePlayback((state) => state.time);
  const frame = frameAt(simulation, time);
  const xs = road.segments.map((point) => point.x),
    zs = road.segments.map((point) => point.z);
  const xMin = Math.min(...xs) - 45,
    zMin = Math.min(...zs) - 45;
  const width = Math.max(...xs) - xMin + 45,
    height = Math.max(...zs) - zMin + 45;
  const line = road.segments.map((p) => [p.x, p.z].join(",")).join(" ");
  const risk = road.segments
    .filter((p) => Math.abs(p.s - road.focus) < 53)
    .map((p) => [p.x, p.z].join(","))
    .join(" ");
  return (
    <svg
      className="map-fallback"
      viewBox={[xMin, zMin, width, height].join(" ")}
      role="img"
      aria-label="2D simulation road and vehicles"
    >
      <defs>
        <pattern
          id={"grid-" + (simulation?.id || road.id)}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="#263e48"
            strokeWidth=".65"
          />
        </pattern>
      </defs>
      <rect
        x={xMin}
        y={zMin}
        width={width}
        height={height}
        fill={"url(#grid-" + (simulation?.id || road.id) + ")"}
      />
      {layers.occlusion &&
        road.occluders.map(([x, z, r], i) => (
          <circle key={i} cx={x} cy={z} r={r} fill="#964050" opacity=".45" />
        ))}
      <polyline
        points={line}
        fill="none"
        stroke="#7e9699"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <polyline
        points={line}
        fill="none"
        stroke="#293940"
        strokeWidth="8"
        strokeLinejoin="round"
      />
      <polyline
        points={line}
        fill="none"
        stroke="#c5c0a0"
        strokeWidth="1"
        strokeDasharray="5 6"
      />
      {layers.risk && (
        <polyline
          points={risk}
          fill="none"
          stroke="#f48e55"
          strokeWidth="8"
          strokeOpacity=".61"
        />
      )}
      {layers.interventions &&
        simulation?.interventions.map((item) => {
          const p = roadPosition(road, item.at).position;
          return (
            <rect
              key={item.id}
              x={p.x - 3}
              y={p.z - 3}
              width="6"
              height="6"
              fill="#59d6ef"
            />
          );
        })}
      {frame?.vehicles
        .filter((v) => !v.exited)
        .map((v) => {
          const veh = simulation?.vehicles.find((item) => item.id === v.id);
          const p = roadPosition(road, v.s, v.l).position;
          const dir = veh?.direction ?? 1;
          const ahead = roadPosition(road, v.s + dir * Math.min(24, v.stop), v.l).position;
          const selected = inspectedVehicle === v.id;
          return (
            <g
              key={v.id}
              style={{ cursor: "pointer" }}
              onClick={() => onInspectVehicle?.(v.id)}
            >
              {(layers.stopping || selected) && (
                <line
                  x1={p.x}
                  y1={p.z}
                  x2={ahead.x}
                  y2={ahead.z}
                  stroke={v.brake ? "#ff5b66" : "#4ee2ff"}
                  strokeWidth={selected ? "2.4" : "1.4"}
                  strokeOpacity="0.7"
                />
              )}
              <circle
                r={selected ? "5.2" : "3.8"}
                cx={p.x}
                cy={p.z}
                fill={veh?.color}
                stroke={selected ? "#4ee2ff" : "#111820"}
                strokeWidth={selected ? "1.6" : ".7"}
              />
            </g>
          );
        })}
    </svg>
  );
}

class TwinBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default function Twin({
  road,
  simulation,
  analysis,
  mode = "Cinematic",
  layers = defaultLayers,
  quality = "high",
  is2D = false,
  selected,
  inspectedVehicle,
  onInspectVehicle,
  focusChainage,
  obstacle = false,
  sensorRange = 95,
}: {
  road: Road;
  simulation?: Simulation;
  analysis?: Analysis;
  mode?: CameraMode;
  layers?: Layers;
  quality?: "low" | "medium" | "high" | "auto";
  is2D?: boolean;
  selected?: string;
  inspectedVehicle?: string;
  onInspectVehicle?: (id: string) => void;
  focusChainage?: number | null;
  obstacle?: boolean;
  sensorRange?: number;
}) {
  const pin = useRef<HTMLDivElement>(null);
  const [effectiveQuality, setEffectiveQuality] = useState<"low" | "medium" | "high">(
    quality === "auto" ? "high" : quality,
  );
  useEffect(() => {
    if (quality !== "auto") setEffectiveQuality(quality);
  }, [quality]);

  const anchorS = focusChainage ?? road.focus;
  const annotate =
    layers.risk && (mode === "Cinematic" || mode === "Survey flyover" || focusChainage != null);
  const [available] = useState(() => {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl2"));
    } catch {
      return false;
    }
  });
  const fallback = (
    <FallbackMap
      road={road}
      simulation={simulation}
      layers={layers}
      inspectedVehicle={inspectedVehicle}
      onInspectVehicle={onInspectVehicle}
    />
  );
  if (is2D || !available) return fallback;
  const weather = simulation?.weather || "day";
  const fog = weather === "fog",
    night = weather === "night";
  return (
    <TwinBoundary fallback={fallback}>
      <div className="twin-render">
        <Canvas
          shadows={effectiveQuality === "high"}
          dpr={[0.75, effectiveQuality === "high" ? 1.35 : effectiveQuality === "medium" ? 1.1 : 0.9]}
          camera={{
            position: [120, 160, 180],
            fov: 42,
            near: 0.55,
            far: 10000,
          }}
          gl={{
            antialias: effectiveQuality !== "low",
            powerPreference: "high-performance",
          }}
        >
          <color
            attach="background"
            args={[night ? "#08121f" : fog ? "#a7bbc2" : "#9db1aa"]}
          />
          <fog
            attach="fog"
            args={[
              night ? "#0d1828" : fog ? "#97acb4" : weather === "rain" ? "#4e6170" : "#97bdce",
              fog ? 34 : 125,
              fog ? 290 : 540,
            ]}
          />
          <SkyDome weather={weather} />
          <ambientLight
            intensity={night ? 0.36 : 1.2}
            color={night ? "#7d9be6" : "#d5e8ec"}
          />
          <hemisphereLight
            args={[
              night ? "#82a4eb" : "#d4ece9",
              "#5d5f41",
              night ? 0.36 : 1.02,
            ]}
          />
          <directionalLight
            position={[-136, 122, -82]}
            color={night ? "#7ca2f8" : "#ffedbe"}
            intensity={night ? 0.85 : 2.15}
            castShadow={effectiveQuality === "high"}
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-220}
            shadow-camera-right={220}
            shadow-camera-top={190}
            shadow-camera-bottom={-190}
            shadow-camera-far={570}
            shadow-normalBias={0.37}
            shadow-bias={-0.0003}
          />
          <Ground
            road={road}
            quality={effectiveQuality}
            weather={weather}
            contours={layers.contours}
          />
          {annotate && (
            <SurveyPin road={road} chainage={anchorS} label={pin} />
          )}
          <RoadMesh
            road={road}
            weather={weather}
            layers={layers}
            simulation={simulation}
            analysis={analysis}
            sensorRange={sensorRange}
          />
          {simulation?.vehicles.map((vehicle) => (
            <VehicleModel
              key={vehicle.id}
              vehicle={vehicle}
              road={road}
              simulation={simulation}
              stopping={layers.stopping}
              inspected={inspectedVehicle === vehicle.id}
              weather={weather}
              onInspect={onInspectVehicle}
            />
          ))}
          {layers.conflicts && (
            <Conflicts road={road} simulation={simulation} />
          )}
          {(road.crossing || obstacle) && (
            <Crossing road={road} simulation={simulation} obstacle={obstacle} />
          )}
          {weather === "rain" && effectiveQuality !== "low" && (
            <Rain road={road} />
          )}
          <Camera
            road={road}
            simulation={simulation}
            mode={mode}
            selected={selected}
            focusChainage={focusChainage}
            onFpsAdapt={
              quality === "auto"
                ? () =>
                    setEffectiveQuality((q) =>
                      q === "high" ? "medium" : "low",
                    )
                : undefined
            }
          />
        </Canvas>
        {annotate && (
          <div ref={pin} className="survey-pin">
            <span>{focusChainage != null ? "DIAGNOSTIC FOCUS" : "FOCUS SEGMENT"}</span>
            <strong>{Math.round(anchorS).toLocaleString()} m</strong>
          </div>
        )}
      </div>
    </TwinBoundary>
  );
}
