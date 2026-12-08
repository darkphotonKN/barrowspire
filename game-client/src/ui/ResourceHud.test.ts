import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { drawHudPips, ResourceHud } from "./ResourceHud";
import type { HudBar } from "./resources";
import type { BarGraphics } from "./ResourceHud";

const X = 10;
const TOP = 16;

function fakeScene() {
  const texts: { y: () => number; destroyed: boolean }[] = [];
  const chain = (): Record<string, unknown> =>
    new Proxy(
      {},
      {
        get: (_t, prop) => (prop === "destroy" ? () => undefined : () => chain()),
      },
    );
  const text = (_x: number, startY: number) => {
    let at = startY;
    const self: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === "setPosition")
            return (_px: number, py: number) => {
              at = py;
              return self;
            };
          if (prop === "destroy")
            return () => {
              record.destroyed = true;
            };
          return () => self;
        },
      },
    );
    const record = { y: () => at, destroyed: false };
    texts.push(record);
    return self;
  };
  const scene = { add: { graphics: chain, text } } as unknown as Phaser.Scene;
  return { scene, texts };
}

const health: HudBar = { channel: "health", label: "Health:", fill: 1 };
const mana: HudBar = { channel: "mana", label: "Mana:", fill: 0.5 };

describe("ResourceHud (top anchored)", () => {
  it("should stack its labels top to bottom, all below its top edge", () => {
    const { scene, texts } = fakeScene();
    new ResourceHud(scene, X, TOP).show([health, mana]);
    const [first, second] = texts;
    expect(first.y()).toBeGreaterThan(TOP);
    expect(second.y()).toBeGreaterThan(first.y());
  });
});

// FS-E1ZDG §L R44: a Sellsword's five pips share the bar's width with the gaps, as a merc's three do
describe("drawHudPips", () => {
  const drawn = (count: number, w: number) => {
    const rects: number[][] = [];
    const g = {
      fillStyle: () => g,
      fillRect: (...args: number[]) => {
        rects.push(args);
        return g;
      },
      lineStyle: () => g,
      strokeRect: () => g,
    };
    drawHudPips(g as unknown as BarGraphics, 0, 0, w, 8, Array.from({ length: count }, (_, i) => i < 2));
    return rects;
  };

  it.each([
    [3, 98],
    [5, 98],
    [5, 128],
  ])("should fit %i pips inside a %i px bar, each the same width", (count, w) => {
    const rects = drawn(count, w);
    expect(rects).toHaveLength(count);
    const widths = new Set(rects.map(([, , pw]) => pw));
    expect(widths.size).toBe(1);
    expect([...widths][0]).toBeGreaterThan(0);
    const [x, , pw] = rects[count - 1];
    expect(x + pw).toBeLessThanOrEqual(w);
  });
});
