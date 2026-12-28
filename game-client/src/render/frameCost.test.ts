import { describe, expect, it } from "vitest";
import { RENDER_CONFIG, paceSteps } from "./frameCost";

/** The times a loop steps at over a second of a `hz` screen, each frame up to `jitter` ms off. */
function stepsAt(hz: number, jitter = 0): number[] {
  const stepped: number[] = [];
  const loop = { step: (t: number) => void stepped.push(t) };
  paceSteps(loop);
  for (let i = 0; i < hz; i++) loop.step(100 + (i * 1000) / hz + (i % 2 ? jitter : -jitter));
  return stepped;
}

describe("paceSteps", () => {
  it.each([[60], [75], [90]])("should step on every frame of a %s Hz screen, early and late ones too", (hz) => {
    expect(stepsAt(hz)).toHaveLength(hz);
    expect(stepsAt(60, 2)).toHaveLength(60);
  });

  it("should step on every second frame of a 120 Hz screen, evenly", () => {
    const steps = stepsAt(120, 0.5);
    expect(steps).toHaveLength(60);
    const gaps = steps.slice(1).map((t, i) => t - steps[i]);
    for (const gap of gaps) expect(gap).toBeCloseTo(1000 / 60, 5);
  });

  it("should keep stepping when the clock goes back, with the loop as `this`", () => {
    const seen: unknown[] = [];
    const loop = { step(this: unknown, _time: number) { seen.push(this); } };
    paceSteps(loop);
    loop.step(5000);
    loop.step(10);
    expect(seen).toEqual([loop, loop]);
  });
});

describe("RENDER_CONFIG", () => {
  it("should smooth textures but not multisample the canvas", () => {
    expect(RENDER_CONFIG).toMatchObject({ antialias: true, antialiasGL: false, roundPixels: true });
  });
});
