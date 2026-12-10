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
) {
  const vertices: number[] = [],
    indices: number[] = [];
  const steps = Math.max(1, Math.ceil((end - start) / 3));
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

function Band({
  geometry,
  color,
  opacity = 1,
}: {
  geometry: THREE.BufferGeometry;
  color: string;
  opacity?: number;
}) {
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial
        side={THREE.DoubleSide}
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        roughness={0.84}
        depthWrite={opacity > 0.5}
      />
    </mesh>
  );
}

function terrainHeight(x: number, z: number, road: Road) {
  let nearest = road.segments[0],
    distance = Infinity;
  for (const point of road.segments) {
    const delta = (x - point.x) ** 2 + (z - point.z) ** 2;
    if (delta < distance) {
      distance = delta;
      nearest = point;
    }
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
  return nearest.y - 1.65 + blend * (broad + gullies + hill + ridge + 4);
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
  quality: "low" | "high";
  weather: Weather;
  contours: boolean;
}) {
  const data = useMemo(() => {
    const extent = Math.min(5000, Math.max(440, road.length * 0.72));
    const geometry = new THREE.PlaneGeometry(
      extent * 2,
      extent * 2,
      quality === "high" ? 115 : 67,
      quality === "high" ? 115 : 67,
    ).rotateX(-Math.PI / 2);
    const position = geometry.getAttribute("position"),
      colors = [];
    const palette = ["#314834", "#3e5234", "#53623a", "#657044", "#777750"].map(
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
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute("normal");
    const stone = new THREE.Color("#817760");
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
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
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
    for (let i = 0; i < (quality === "high" ? 950 : 450); i++) {
      const x = (rng() - 0.5) * Math.min(extent * 1.14, 650) + focus.x * 0.45,
        z = (rng() - 0.5) * Math.min(extent * 1.08, 610) + focus.z * 0.45;
      if (
        road.segments.some(
          (point) =>
            (x - point.x) ** 2 + (z - point.z) ** 2 <
            (road.width || 6) ** 2 * 1.15,
        )
      )
        continue;
      const cluster =
        Math.sin(x * 0.027 + z * 0.038) + Math.cos(z * 0.041 - x * 0.013);
      if (rng() > 0.65 + cluster * 0.14) continue;
      const size = 3 + rng() ** 1.6 * 9.8;
      trees.push({
        x,
        y: terrainHeight(x, z, road),
        z,
        size,
        angle: rng() * Math.PI,
        color: ["#223c32", "#365342", "#466047", "#284735", "#53694a"][
          Math.floor(rng() * 5)
        ],
      });
    }
    return { geometry, trees };
  }, [road, quality]);
  const tops = useRef<THREE.InstancedMesh>(null);
  const understory = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const dummy = new THREE.Object3D();
    data.trees.forEach((tree, i) => {
      dummy.position.set(tree.x, tree.y + tree.size * 0.63, tree.z);
      dummy.rotation.set(tree.angle * 0.06, tree.angle, 0);
      dummy.scale.set(tree.size * 0.39, tree.size * 0.44, tree.size * 0.32);
      dummy.updateMatrix();
      tops.current?.setMatrixAt(i, dummy.matrix);
      const foliage = new THREE.Color(tree.color);
      tops.current?.setColorAt(i, foliage);
      dummy.position.set(
        tree.x + tree.size * 0.14,
        tree.y + tree.size * 0.42,
        tree.z + tree.size * 0.16,
      );
      dummy.scale.set(tree.size * 0.34, tree.size * 0.33, tree.size * 0.39);
      dummy.updateMatrix();
      understory.current?.setMatrixAt(i, dummy.matrix);
      understory.current?.setColorAt(i, foliage.multiplyScalar(0.78));
      dummy.position.set(tree.x, tree.y + tree.size * 0.25, tree.z);
      dummy.scale.set(tree.size * 0.05, tree.size * 0.5, tree.size * 0.05);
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
              diffuseColor.rgb *= mix(0.88, 1.12, grain);
              ${contours ? "float interval = groundPoint.y / 5.0; float contour = 1.0 - smoothstep(0.0, max(0.035, fwidth(interval) * 1.25), abs(fract(interval + .5) - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.39,.59,.58), contour * .38);" : ""}
            `,
              );
          }}
          customProgramCacheKey={() =>
            contours ? "survey-terrain" : "terrain"
          }
          vertexColors
          color={weather === "rain" ? "#9faab0" : "#dae3d9"}
          roughness={0.99}
        />
      </mesh>
      <instancedMesh
        ref={tops}
        args={[undefined, undefined, data.trees.length]}
        castShadow={quality === "high"}
        receiveShadow
      >
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.94} flatShading />
      </instancedMesh>
      {quality === "high" && (
        <instancedMesh
          ref={understory}
          args={[undefined, undefined, data.trees.length]}
          receiveShadow
        >
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial roughness={0.95} flatShading />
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

function RoadMesh({
  road,
  weather,
  layers,
  simulation,
  sensorRange,
}: {
  road: Road;
  weather: Weather;
  layers: Layers;
  simulation?: Simulation;
  sensorRange: number;
}) {
  const width = road.width || 6.2;
  const model = useMemo(() => {
    const stripes: THREE.BufferGeometry[] = [];
    for (let s = 0; s < road.length; s += 10)
      stripes.push(
        laneBand(road, -0.075, 0.075, 0.07, s, Math.min(s + 4.1, road.length)),
      );
    const near = Math.max(0, road.focus - 53),
      far = Math.min(road.length, road.focus + 53);
    return {
      bed: laneBand(road, -width / 2 - 1, width / 2 + 1, 0.005),
      asphalt: laneBand(road, -width / 2, width / 2, 0.035),
      edges: [
        laneBand(road, -width / 2 + 0.22, -width / 2 + 0.31, 0.06),
        laneBand(road, width / 2 - 0.31, width / 2 - 0.22, 0.06),
      ],
      stripes,
      risk: laneBand(
        road,
        -width / 2 + 0.35,
        width / 2 - 0.35,
        0.055,
        near,
        far,
      ),
      markings: [-1, 1].map((side) =>
        road.segments
          .filter((p) => Math.abs(p.s - road.focus) < 105)
          .map((p) => {
            const here = roadPosition(
              road,
              p.s,
              side * (width / 2 + 0.77),
            ).position;
            return [here.x, here.y + 0.66, here.z] as [number, number, number];
          }),
      ),
      crossing: Array.from({ length: 8 }, (_, i) =>
        laneBand(
          road,
          -width / 2 + 0.28,
          width / 2 - 0.28,
          0.065,
          Math.max(0, road.focus - 5 + i * 1.15),
          Math.min(road.length, road.focus - 4.55 + i * 1.15),
        ),
      ),
      paths: [-1, 1].map((n) =>
        road.segments.map((p) => {
          const at = roadPosition(road, p.s, n * width * 0.23).position;
          return [at.x, at.y + 0.18, at.z] as [number, number, number];
        }),
      ),
    };
  }, [road, width]);
  const used = simulation?.interventions || [];
  const station = used.find((item) =>
    ["ghost", "blind-warning"].includes(item.id),
  );
  const networkCenter = station?.at ?? road.focus;
  return (
    <>
      <Band geometry={model.bed} color="#827964" />
      <mesh geometry={model.asphalt} receiveShadow>
        <meshStandardMaterial
          side={THREE.DoubleSide}
          color={weather === "rain" ? "#272e36" : "#393e40"}
          roughness={weather === "rain" ? 0.28 : 0.87}
        />
      </mesh>
      {layers.risk && (
        <Band geometry={model.risk} color="#fa9c57" opacity={0.47} />
      )}
      {model.edges.map((g, i) => (
        <Band key={i} geometry={g} color="#d7e4d7" />
      ))}
      {model.stripes.map((g, i) => (
        <Band key={i} geometry={g} color="#eee0a3" />
      ))}
      {road.crossing &&
        model.crossing.map((g, i) => (
          <Band key={i} geometry={g} color="#e7edec" />
        ))}
      {road.occluders.length > 0 &&
        model.markings
          .filter((line) => line.length > 1)
          .map((line, i) => (
            <Line key={i} points={line} color="#aeb7b6" lineWidth={2.6} />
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
            position={[x, terrainHeight(x, z, road) + 0.1, z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[r, 36]} />
            <meshBasicMaterial
              color="#f3646d"
              transparent
              opacity={0.26}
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
                opacity={0.24}
                depthWrite={false}
              />
            </mesh>
          );
        })}
      {layers.interventions &&
        used.map((item) => {
          const { position, angle } = roadPosition(
            road,
            item.at,
            width / 2 + 1.55,
          );
          return (
            <group key={item.id} position={position} rotation={[0, angle, 0]}>
              <mesh position={[0, 1.3, 0]}>
                <cylinderGeometry args={[0.1, 0.13, 2.6, 8]} />
                <meshStandardMaterial color="#b1bbc3" metalness={0.55} />
              </mesh>
              <mesh position={[0, 2.8, 0]}>
                <boxGeometry args={[1.5, 1.06, 0.26]} />
                <meshStandardMaterial
                  color="#44bfdc"
                  emissive="#1f99b8"
                  emissiveIntensity={0.4}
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
              <mesh position={[0, 2, 0]}>
                <cylinderGeometry args={[0.12, 0.16, 4, 8]} />
                <meshStandardMaterial color="#90a9ba" metalness={0.5} />
              </mesh>
              <mesh position={[0, 4, 0]}>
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
          lineWidth={2}
          dashed
          dashSize={5}
          gapSize={3}
        />
      )}
    </>
  );
}

function VehicleModel({
  vehicle,
  road,
  simulation,
  stopping,
}: {
  vehicle: Vehicle;
  road: Road;
  simulation?: Simulation;
  stopping: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const envelope = useRef<THREE.Mesh>(null);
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
      braking.current.emissiveIntensity = state.brake ? 2.5 : 0.1;
    if (envelope.current) {
      const distance = state.stop;
      envelope.current.position.z = distance / 2 + 2;
      envelope.current.scale.z = distance;
    }
  });
  const heavy = ["truck", "bus"].includes(vehicle.kind);
  const compact = ["scooter", "motorcycle", "bicycle"].includes(vehicle.kind);
  const length =
    vehicle.kind === "bus"
      ? 10.5
      : vehicle.kind === "truck"
        ? 8.3
        : compact
          ? 2.1
          : 4.35;
  const width = heavy ? 2.5 : compact ? 0.72 : 1.81;
  const bodyHeight = heavy ? 2.4 : compact ? 0.58 : 0.68;
  return (
    <group ref={group}>
      <mesh position={[0, bodyHeight / 2 + 0.38, 0]} castShadow>
        <boxGeometry args={[width, bodyHeight, length]} />
        <meshStandardMaterial
          color={vehicle.color}
          metalness={0.43}
          roughness={0.46}
        />
      </mesh>
      <mesh position={[0, bodyHeight + 0.47, heavy ? length * 0.31 : -0.1]}>
        <boxGeometry
          args={[
            width * 0.81,
            compact ? 0.18 : 0.46,
            length * (heavy ? 0.19 : 0.48),
          ]}
        />
        <meshStandardMaterial
          color="#192b38"
          metalness={0.2}
          roughness={0.37}
        />
      </mesh>
      {[-1, 1].map((side) =>
        [-1, 1].map((axle) => (
          <mesh
            key={side + ":" + axle}
            position={[side * width * 0.47, 0.32, axle * length * 0.32]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry
              args={[
                heavy ? 0.46 : 0.3,
                heavy ? 0.46 : 0.3,
                compact ? 0.08 : 0.24,
                10,
              ]}
            />
            <meshStandardMaterial color="#152026" />
          </mesh>
        )),
      )}
      <mesh position={[0, 0.57, length / 2 + 0.013]}>
        <boxGeometry args={[width * 0.82, 0.13, 0.04]} />
        <meshStandardMaterial
          color="#fff5d1"
          emissive="#ffdf9b"
          emissiveIntensity={0.55}
        />
      </mesh>
      <mesh position={[0, 0.55, -length / 2 - 0.025]}>
        <boxGeometry args={[width * 0.8, 0.16, 0.045]} />
        <meshStandardMaterial
          ref={braking}
          color="#d43e37"
          emissive="#ff4937"
        />
      </mesh>
      {stopping && (
        <mesh ref={envelope} position={[0, 0.12, 2]}>
          <boxGeometry args={[width + 0.6, 0.04, 1]} />
          <meshBasicMaterial
            color="#65d5f0"
            opacity={0.25}
            transparent
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

function Camera({
  road,
  simulation,
  mode,
  selected,
}: {
  road: Road;
  simulation?: Simulation;
  mode: CameraMode;
  selected?: string;
}) {
  const camera = useThree((state) => state.camera);
  const orient = useMemo(() => new THREE.Vector3(), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const initial = useRef(true);
  useEffect(() => {
    initial.current = true;
  }, [mode, road]);
  useFrame((_, dt) => {
    if (mode === "Free camera") return;
    const focus = roadPosition(road, road.focus).position;
    const viewScale = THREE.MathUtils.clamp(road.length / 600, 0.65, 6);
    target.copy(focus);
    if (mode === "Bird’s-eye") {
      desired.copy(focus).add(new THREE.Vector3(-1, 330 * viewScale, 8));
    } else if (mode === "Survey flyover") {
      const progress = THREE.MathUtils.smoothstep(
        usePlayback.getState().time / 30,
        0,
        1,
      );
      const start = Math.max(0, road.focus - 160);
      const end = Math.min(road.length, road.focus + 140);
      const chainage = THREE.MathUtils.lerp(start, end, progress);
      const position = roadPosition(road, chainage, -34).position;
      desired
        .copy(position)
        .add(new THREE.Vector3(0, 28 + 9 * Math.sin(progress * Math.PI), 0));
      target.copy(
        roadPosition(road, Math.min(road.length, chainage + 37)).position,
      );
    } else if (mode === "Cinematic") {
      target.add(new THREE.Vector3(-39 * viewScale, 0, -9));
      desired
        .copy(target)
        .add(
          new THREE.Vector3(105 * viewScale, 137 * viewScale, 160 * viewScale),
        );
    } else if (mode === "Roadside sensor") {
      const here = roadPosition(
        road,
        road.focus - 47,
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
      target={roadPosition(road, road.focus).position}
      maxPolarAngle={Math.PI * 0.49}
    />
  ) : null;
}

function SurveyPin({
  road,
  label,
}: {
  road: Road;
  label: RefObject<HTMLDivElement | null>;
}) {
  const at = useMemo(() => roadPosition(road, road.focus).position, [road]);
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
      item.visible = events[i].time <= time && time - events[i].time < 8;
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
    for (let i = 0; i < 220; i++) {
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
}: {
  road: Road;
  simulation?: Simulation;
  layers: Layers;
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
          const p = roadPosition(road, v.s, v.l).position;
          return (
            <circle
              key={v.id}
              r="3.5"
              cx={p.x}
              cy={p.z}
              fill={
                simulation?.vehicles.find((item) => item.id === v.id)?.color
              }
              stroke="#111820"
              strokeWidth=".7"
            />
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
  mode = "Cinematic",
  layers = defaultLayers,
  quality = "high",
  is2D = false,
  selected,
  obstacle = false,
  sensorRange = 95,
}: {
  road: Road;
  simulation?: Simulation;
  mode?: CameraMode;
  layers?: Layers;
  quality?: "low" | "high";
  is2D?: boolean;
  selected?: string;
  obstacle?: boolean;
  sensorRange?: number;
}) {
  const pin = useRef<HTMLDivElement>(null);
  const annotate =
    layers.risk && (mode === "Cinematic" || mode === "Survey flyover");
  const [available] = useState(() => {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl2"));
    } catch {
      return false;
    }
  });
  const fallback = (
    <FallbackMap road={road} simulation={simulation} layers={layers} />
  );
  if (is2D || !available) return fallback;
  const weather = simulation?.weather || "day";
  const fog = weather === "fog",
    night = weather === "night";
  return (
    <TwinBoundary fallback={fallback}>
      <div className="twin-render">
        <Canvas
          shadows={quality === "high"}
          dpr={[0.75, quality === "high" ? 1.35 : 1]}
          camera={{
            position: [120, 160, 180],
            fov: 42,
            near: 0.55,
            far: 10000,
          }}
          gl={{
            antialias: quality === "high",
            powerPreference: "high-performance",
          }}
        >
          <color
            attach="background"
            args={[night ? "#0b192b" : fog ? "#a7bbc2" : "#a8b9b1"]}
          />
          <fog
            attach="fog"
            args={[
              night ? "#162539" : fog ? "#a9bdc4" : "#a8b9b1",
              fog ? 38 : 195,
              fog ? 300 : 630,
            ]}
          />
          <ambientLight
            intensity={night ? 0.43 : 0.88}
            color={night ? "#809de7" : "#d5e8ec"}
          />
          <hemisphereLight
            args={[
              night ? "#88a7e9" : "#d4ece9",
              "#606142",
              night ? 0.4 : 1.05,
            ]}
          />
          <directionalLight
            position={[-136, 122, -82]}
            color={night ? "#82a8fc" : "#ffedbe"}
            intensity={night ? 0.92 : 2.2}
            castShadow={quality === "high"}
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
            quality={quality}
            weather={weather}
            contours={layers.contours}
          />
          {annotate && <SurveyPin road={road} label={pin} />}
          <RoadMesh
            road={road}
            weather={weather}
            layers={layers}
            simulation={simulation}
            sensorRange={sensorRange}
          />
          {simulation?.vehicles.map((vehicle) => (
            <VehicleModel
              key={vehicle.id}
              vehicle={vehicle}
              road={road}
              simulation={simulation}
              stopping={layers.stopping}
            />
          ))}
          {layers.conflicts && (
            <Conflicts road={road} simulation={simulation} />
          )}
          {(road.crossing || obstacle) && (
            <Crossing road={road} simulation={simulation} obstacle={obstacle} />
          )}
          {weather === "rain" && quality === "high" && <Rain road={road} />}
          <Camera
            road={road}
            simulation={simulation}
            mode={mode}
            selected={selected}
          />
        </Canvas>
        {annotate && (
          <div ref={pin} className="survey-pin">
            <span>FOCUS SEGMENT</span>
            <strong>{Math.round(road.focus).toLocaleString()} m</strong>
          </div>
        )}
      </div>
    </TwinBoundary>
  );
}
