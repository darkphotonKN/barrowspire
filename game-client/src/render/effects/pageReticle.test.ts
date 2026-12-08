import { describe, expect, it } from "vitest";
import type { Reticle } from "@/scenes/pageAim";
import { PageReticle, reticleShapes } from "./pageReticle";

// FS-X2CMM §H R41 (I-X2CMM-11): the armed page's reticle, drawn by the run at the pointer or under the
// body it snapped to. The look stands alone so it can be swapped without touching the arming.

function recordingGraphics() {
  const calls: string[] = [];
  const g = {
    calls,
    destroyed: false,
    clear: () => void calls.push("clear"),
    lineStyle: (w: number, c: number, a: number) => void calls.push(`line ${w} ${c} ${a}`),
    fillStyle: (c: number, a: number) => void calls.push(`fill ${c} ${a}`),
    fillPoints: (p: unknown[]) => void calls.push(`fillPoints ${p.length}`),
    strokePoints: (p: unknown[]) => void calls.push(`strokePoints ${p.length}`),
    setDepth: (d: number) => void calls.push(`depth ${d}`),
    destroy: () => void (g.destroyed = true),
  };
  return g;
}

const ground: Reticle = { page: "witchlight", kind: "ground", at: { x: 400, y: 300 }, radius: 240, valid: true };

describe("reticleShapes (FS-X2CMM R41)", () => {
  it("should lay the paw mark for a page whose data shapes it so, rather than a ring (Call the Wolf)", () => {
    const paw = reticleShapes({ ...ground, page: "call_the_hound", radius: 40 });
    // a pad and four toes
    expect(paw).toHaveLength(5);
    expect(reticleShapes({ ...ground, page: "binding_glyph", radius: 40 })).toHaveLength(1);
  });
});

describe("PageReticle (FS-X2CMM R41)", () => {
  it("should redraw in place each time it is drawn, and never make a second graphics object", () => {
    const made: ReturnType<typeof recordingGraphics>[] = [];
    const reticle = new PageReticle(() => {
      const g = recordingGraphics();
      made.push(g);
      return g;
    });

    reticle.draw(ground);
    reticle.draw({ ...ground, valid: false });
    expect(made).toHaveLength(1);
    expect(made[0].calls.filter((c) => c === "clear").length).toBeGreaterThanOrEqual(1);
  });

  it("should leave nothing behind when cleared", () => {
    const made: ReturnType<typeof recordingGraphics>[] = [];
    const reticle = new PageReticle(() => {
      const g = recordingGraphics();
      made.push(g);
      return g;
    });
    reticle.clear();
    reticle.draw(ground);
    reticle.clear();
    expect(made[0].destroyed).toBe(true);
    expect(reticle.drawn).toBe(false);
  });
});
