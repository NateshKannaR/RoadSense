import { describe, expect, it } from "vitest";
import { frameAt } from "./playback";
import { type Frame } from "./types";

describe("simulation frame sampling", () => {
  it("interpolates geometry and preserves discrete world states", () => {
    const at = (t: number, s: number, status: "CAUTION" | "CONFLICT") => ({
      t,
      status,
      tracks: 1,
      vehicles: [
        { id: "V01", s, v: s, l: 0, stop: s, brake: false, exited: false },
      ],
    });
    const trace = { frames: [at(0, 0, "CAUTION"), at(0.4, 10, "CONFLICT")] };
    expect(frameAt(trace, 0.2)?.vehicles[0].s).toBeCloseTo(5);
    expect(frameAt(trace, 0.2)?.status).toBe("CAUTION");
    expect(frameAt(trace, 0.4)?.status).toBe("CONFLICT");
  });
  it("handles missing frames and clips to the timeline", () => {
    expect(frameAt(undefined, 10)).toBeUndefined();
    const end: Frame = { t: 0, status: "OFFLINE", tracks: 0, vehicles: [] };
    expect(frameAt({ frames: [end] }, 50)).toEqual(end);
  });
});
