import { describe, expect, it } from "vitest";
import { RECENT_MS, outputProblem, watchOutput, type OutputWatch } from "./outputHealth";

const h = (droppedFrames: number, fps = 60) => ({ fps, droppedFrames, cpuPercent: 1, ramMb: 1 });
const run = (...samples: [number, number][]) =>
  samples.reduce<OutputWatch | null>((w, [at, dropped]) => watchOutput(w, h(dropped), at), null)!;

describe("output health", () => {
  it("does not alarm for frames lost before it was watching, nor for a stray one", () => {
    expect(outputProblem(run([0, 40]), h(40), 0)).toBeNull();
    expect(outputProblem(run([0, 40], [5000, 41]), h(41), 5000)).toBeNull();
  });
  it("says how many frames are being lost, and stops when it recovers", () => {
    const w = run([0, 0], [5000, 4], [10000, 9]);
    expect(outputProblem(w, h(9), 10000)).toEqual({ kind: "dropped", count: 9 });
    expect(outputProblem(w, h(9), 10000 + RECENT_MS + 1)).toBeNull();
  });
  it("counts a later bad spell from zero", () => {
    const t = 5000 + RECENT_MS + 1000;
    const w = run([0, 0], [5000, 30], [t, 34]);
    expect(outputProblem(w, h(34), t)).toEqual({ kind: "dropped", count: 4 });
  });
  it("starts over when the output window is opened again", () => {
    const w = run([0, 50], [5000, 0], [10000, 5]);
    expect(outputProblem(w, h(5), 10000)).toEqual({ kind: "dropped", count: 5 });
  });
  it("notices an output that crawls, but not a closed one", () => {
    expect(outputProblem(run([0, 0]), h(0, 12), 0)).toEqual({ kind: "slow", fps: 12 });
    expect(outputProblem(run([0, 0]), h(0, 0), 0)).toBeNull();
    expect(outputProblem(run([0, 0]), h(0, 30), 0)).toBeNull();
  });
  it("has nothing to say without data", () => expect(outputProblem(null, null, 0)).toBeNull());
});
