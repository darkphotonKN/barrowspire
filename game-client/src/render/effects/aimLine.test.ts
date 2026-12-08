import { describe, expect, it } from "vitest";
import { worldToScreen } from "@/render/iso/projection";
import { BOW_LIFT, BOW_REACH } from "./arrow";
import { AIM_ARROW, AimLine, aimArrow } from "./aimLine";
import { alongAim } from "./projectile";

/** A Graphics stand-in recording what the aim arrow drew with. */
function fakeGraphics() {
  const made: { destroyed: boolean; calls: { method: string; args: unknown[] }[] }[] = [];
  const make = () => {
    const record = { destroyed: false, calls: [] as { method: string; args: unknown[] }[] };
    made.push(record);
    const rec =
      (method: string) =>
      (...args: unknown[]) => (record.calls.push({ method, args }), g);
    const g = {
      clear: rec("clear"),
      lineStyle: rec("lineStyle"),
      lineBetween: rec("lineBetween"),
      fillStyle: rec("fillStyle"),
      fillTriangle: rec("fillTriangle"),
      setDepth: rec("setDepth"),
      destroy: () => {
        record.destroyed = true;
      },
    };
    return g;
  };
  const last = (method: string) =>
    made.at(-1)?.calls.filter((c) => c.method === method).at(-1)?.args;
  return { make, made, last };
}

const raised = (p: { x: number; y: number }) => {
  const s = worldToScreen(p.x, p.y);
  return { x: s.x, y: s.y - BOW_LIFT };
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(b.x - a.x, b.y - a.y);
const reach = AIM_ARROW.gap + AIM_ARROW.shaft + AIM_ARROW.head;

describe("aimArrow (FS-JTNPR req 11)", () => {
  it("should be short: the tip a fixed few screen px past the bow, however far the cursor is", () => {
    const from = { x: 500, y: 500 };
    const bow = raised(alongAim(from, { x: 2000, y: 500 }, BOW_REACH));
    for (const toward of [{ x: 520, y: 500 }, { x: 2000, y: 500 }, { x: 9000, y: 500 }]) {
      const { tip } = aimArrow(from, toward);
      expect(dist(bow, tip)).toBeCloseTo(reach);
    }
    // a hint, never a ruler: well inside the screen, nowhere near the shot's 650 world px
    expect(reach).toBeLessThanOrEqual(64);
  });

  it("should stand a little way out from the bow, the arrow's release point at bow height", () => {
    const from = { x: 300, y: 200 };
    const toward = { x: 300, y: 700 };
    const { tail } = aimArrow(from, toward);
    const bow = raised(alongAim(from, toward, BOW_REACH));
    expect(dist(bow, tail)).toBeCloseTo(AIM_ARROW.gap);
  });

  it("should point the same way on screen as the shot flies, in every direction", () => {
    const from = { x: 400, y: 400 };
    for (const toward of [
      { x: 800, y: 400 },
      { x: 400, y: 800 },
      { x: 0, y: 400 },
      { x: 120, y: 90 },
    ]) {
      const { tail, tip } = aimArrow(from, toward);
      const a = worldToScreen(from.x, from.y);
      const b = worldToScreen(toward.x, toward.y);
      const want = Math.atan2(b.y - a.y, b.x - a.x);
      expect(Math.atan2(tip.y - tail.y, tip.x - tail.x)).toBeCloseTo(want);
    }
  });

  it("should give the head a base square to the shaft, centred on the neck", () => {
    const { neck, tip, left, right } = aimArrow({ x: 0, y: 0 }, { x: 100, y: 40 });
    expect((left.x + right.x) / 2).toBeCloseTo(neck.x);
    expect((left.y + right.y) / 2).toBeCloseTo(neck.y);
    expect(dist(left, right)).toBeCloseTo(AIM_ARROW.halfWidth * 2);
    const base = { x: right.x - left.x, y: right.y - left.y };
    const axis = { x: tip.x - neck.x, y: tip.y - neck.y };
    expect(base.x * axis.x + base.y * axis.y).toBeCloseTo(0);
  });

  it("should point along +x with the cursor on the archer's own footprint", () => {
    const from = { x: 100, y: 100 };
    const { tail, tip } = aimArrow(from, from);
    const a = worldToScreen(0, 0);
    const b = worldToScreen(1, 0);
    expect(Math.atan2(tip.y - tail.y, tip.x - tail.x)).toBeCloseTo(
      Math.atan2(b.y - a.y, b.x - a.x),
    );
  });
});

describe("AimLine (FS-JTNPR req 11, 15; FS-1J1CB §F R42)", () => {
  it("should redraw one graphics object each frame, not make a new one", () => {
    const g = fakeGraphics();
    const line = new AimLine(g.make);
    line.draw({ x: 0, y: 0 }, { x: 100, y: 0 }, false, true);
    line.draw({ x: 0, y: 0 }, { x: 0, y: 100 }, false, true);
    expect(g.made).toHaveLength(1);
    expect(g.made[0].calls.filter((c) => c.method === "clear")).toHaveLength(2);
    const { tail, neck, tip, left, right } = aimArrow({ x: 0, y: 0 }, { x: 0, y: 100 });
    expect(g.last("lineBetween")).toEqual([tail.x, tail.y, neck.x, neck.y]);
    expect(g.last("fillTriangle")).toEqual([tip.x, tip.y, left.x, left.y, right.x, right.y]);
  });

  it("should leave no arrow behind once cleared, and draw afresh after", () => {
    const g = fakeGraphics();
    const line = new AimLine(g.make);
    line.draw({ x: 0, y: 0 }, { x: 100, y: 0 }, false, true);
    expect(line.drawn).toBe(true);
    line.clear();
    expect(line.drawn).toBe(false);
    expect(g.made[0].destroyed).toBe(true);
    line.clear();
    line.draw({ x: 0, y: 0 }, { x: 100, y: 0 }, false, true);
    expect(g.made).toHaveLength(2);
  });

  it("should forget an arrow the scene already destroyed, without touching it", () => {
    const g = fakeGraphics();
    const line = new AimLine(g.make);
    line.draw({ x: 0, y: 0 }, { x: 100, y: 0 }, false, true);
    line.forget();
    expect(line.drawn).toBe(false);
    expect(g.made[0].destroyed).toBe(false);
  });
});
