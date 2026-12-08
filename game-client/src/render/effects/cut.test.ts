import { describe, expect, it } from "vitest";
import { type Point } from "@/render/iso/projection";
import {
  CUT_SHAPE,
  CutFx,
  swordArc,
  type CutGraphics,
  type CutScene,
} from "./cut";

const DEG = Math.PI / 180;
const me = { x: 300, y: 200 };

/** Heading of `p` seen from `from`, relative to `aim`, in (-π, π]. */
function offAim(from: Point, p: Point, aim: number): number {
  const a = Math.atan2(p.y - from.y, p.x - from.x) - aim;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

describe("swordArc (FS-MAMHR §G.32)", () => {
  it.each([
    ["east", { x: 400, y: 200 }],
    ["south-west, far past the reach", { x: -100, y: 900 }],
    ["north, inside the reach", { x: 300, y: 180 }],
  ])(
    "should lie inside the cone aimed %s: within the reach and the arc of the aim",
    (_, toward) => {
      const aim = Math.atan2(toward.y - me.y, toward.x - me.x);
      const band = swordArc(me, toward, CUT_SHAPE);
      expect(band.length).toBeGreaterThan(8);
      for (const p of band) {
        expect(Math.hypot(p.x - me.x, p.y - me.y)).toBeLessThanOrEqual(
          CUT_SHAPE.reach + 1e-9,
        );
        expect(Math.abs(offAim(me, p, aim))).toBeLessThanOrEqual(
          CUT_SHAPE.arc / 2 + 1e-9,
        );
      }
    },
  );

  it("should be a band, not a wedge: it never reaches back to the player", () => {
    for (const p of swordArc(me, { x: 400, y: 200 }, CUT_SHAPE))
      expect(Math.hypot(p.x - me.x, p.y - me.y)).toBeGreaterThan(
        CUT_SHAPE.reach / 2,
      );
  });

  it("should take its shape from the arc it is given (a wider one reads wider)", () => {
    const wide = swordArc(
      me,
      { x: 400, y: 200 },
      { arc: 240 * DEG, reach: 90 },
    );
    const angles = wide.map((p) => offAim(me, p, 0));
    expect(Math.max(...angles)).toBeCloseTo(120 * DEG);
    expect(
      Math.max(...wide.map((p) => Math.hypot(p.x - me.x, p.y - me.y))),
    ).toBeCloseTo(90);
  });

  it("should stay smooth along a wide arc: no step of the outer edge spans more than 10°", () => {
    const wide = swordArc(
      me,
      { x: 400, y: 200 },
      { arc: 240 * DEG, reach: 90 },
    );
    const outer = wide.slice(0, wide.length / 2);
    for (let i = 1; i < outer.length; i++) {
      const step = offAim(me, outer[i], 0) - offAim(me, outer[i - 1], 0);
      expect(Math.abs(step)).toBeLessThanOrEqual(10 * DEG + 1e-9);
    }
  });
});

describe("CutFx (FS-MAMHR §G.32)", () => {
  function fake() {
    const calls: { method: string; args: unknown[] }[] = [];
    const tweens: Record<string, unknown>[] = [];
    let destroyed = 0;
    const g: CutGraphics = {
      fillStyle: (...args) => (calls.push({ method: "fillStyle", args }), g),
      fillPoints: (...args) => (calls.push({ method: "fillPoints", args }), g),
      lineStyle: (...args) => (calls.push({ method: "lineStyle", args }), g),
      strokePoints: (...args) => (
        calls.push({ method: "strokePoints", args }),
        g
      ),
      setDepth: (...args) => (calls.push({ method: "setDepth", args }), g),
      destroy: () => {
        destroyed++;
      },
    };
    const scene: CutScene = {
      add: {
        graphics: () => g,
      },
      tweens: {
        add: (config) => tweens.push(config as Record<string, unknown>),
      },
    };
    return {
      scene,
      tweens,
      fx: new CutFx(scene),
      destroyed: () => destroyed > 0,
      destroys: () => destroyed,
    };
  }

  it("should go once its fade completes, and not before", () => {
    const f = fake();
    f.fx.play(me, { x: 400, y: 200 });
    expect(f.tweens).toHaveLength(1);
    expect(f.destroyed()).toBe(false);
    (f.tweens[0].onComplete as () => void)();
    expect(f.destroyed()).toBe(true);
  });

  it("should take a cut still fading down with the run, and leave it down when its fade completes after", () => {
    const f = fake();
    f.fx.play(me, { x: 400, y: 200 });
    f.fx.forget();
    expect(f.destroys()).toBe(1);
    (f.tweens[0].onComplete as () => void)();
    expect(f.destroys()).toBe(1);
  });
});
