import { useMemo } from "react";
import { ArrowUpRight, Navigation } from "lucide-react";

import { frameAt, usePlayback } from "./playback";
import { roadPosition } from "./Twin";
import type { Road, Simulation } from "./types";

type Point = readonly [number, number];

export default function SurveyInset({
  road,
  simulation,
  onOverhead,
}: {
  road: Road;
  simulation?: Simulation;
  onOverhead: () => void;
}) {
  const time = usePlayback((state) => state.time);
  const { project, route, focus } = useMemo(() => {
    const xs = road.segments.map((point) => point.x);
    const zs = road.segments.map((point) => point.z);
    const xMin = Math.min(...xs);
    const zMin = Math.min(...zs);
    const spanX = Math.max(...xs) - xMin;
    const spanZ = Math.max(...zs) - zMin;
    const scale = Math.min(129 / Math.max(1, spanX), 57 / Math.max(1, spanZ));
    const project = (x: number, z: number): Point => [
      (156 - spanX * scale) / 2 + (x - xMin) * scale,
      (76 - spanZ * scale) / 2 + (z - zMin) * scale,
    ];
    const focal = roadPosition(road, road.focus).position;
    return {
      project,
      route: road.segments
        .map((point) => project(point.x, point.z).join(","))
        .join(" "),
      focus: project(focal.x, focal.z),
    };
  }, [road]);

  const vehicles =
    frameAt(simulation, time)?.vehicles.filter((state) => !state.exited) ?? [];
  return (
    <button
      className="survey-inset"
      type="button"
      onClick={onOverhead}
      aria-label="Open overhead survey camera"
    >
      <span className="survey-inset-head">
        <Navigation size={12} />
        Corridor overview
        <ArrowUpRight size={13} className="survey-inset-open" />
      </span>
      <svg viewBox="0 0 156 76" aria-hidden="true">
        <polyline
          points={route}
          fill="none"
          stroke="#91b9c1"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle
          cx={focus[0]}
          cy={focus[1]}
          r="5.4"
          fill="none"
          stroke="#eeb882"
          strokeWidth="1"
        />
        {vehicles.map((vehicle) => {
          const point = roadPosition(road, vehicle.s, vehicle.l).position;
          const [x, y] = project(point.x, point.z);
          return (
            <circle
              key={vehicle.id}
              cx={x}
              cy={y}
              r="2.8"
              fill={
                simulation?.vehicles.find((item) => item.id === vehicle.id)
                  ?.color || "#70def3"
              }
              stroke="#15232b"
              strokeWidth="0.65"
            />
          );
        })}
      </svg>
      <span className="survey-inset-foot">
        {(road.length / 1_000).toFixed(2)} km{" "}
        <span>{vehicles.length} active</span>
      </span>
    </button>
  );
}
