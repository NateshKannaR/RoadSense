import { create } from "zustand";
import type { Frame, Simulation } from "./types";

type Playback = {
  time: number;
  playing: boolean;
  speed: number;
  setTime: (time: number) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
};
export const usePlayback = create<Playback>((set) => ({
  time: 0,
  playing: false,
  speed: 1,
  setTime: (time) => set({ time }),
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
}));

export function frameAt(
  simulation: Pick<Simulation, "frames"> | undefined,
  time: number,
): Frame | undefined {
  if (!simulation?.frames.length) return;
  const frames = simulation.frames;
  const index = Math.min(
    frames.length - 1,
    Math.max(0, Math.floor(time / 0.4 + 1e-7)),
  );
  const a = frames[index],
    b = frames[index + 1];
  if (!b || b.t <= a.t) return a;
  const ratio = Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t)));
  return {
    ...a,
    vehicles: a.vehicles.map((vehicle, i) => ({
      ...vehicle,
      s: vehicle.s + (b.vehicles[i].s - vehicle.s) * ratio,
      v: vehicle.v + (b.vehicles[i].v - vehicle.v) * ratio,
      l: vehicle.l + (b.vehicles[i].l - vehicle.l) * ratio,
      stop: vehicle.stop + (b.vehicles[i].stop - vehicle.stop) * ratio,
    })),
  };
}
