import { describe, expect, it } from "vitest";
import { SORT_SIDE } from "./gearOverlayLayout";
import { drawSortLines, SORT_BARS } from "./knockoutSort";

// FS-HRH2J § Change: Sort by type, S3 (ADR-0080): the sort button beside BAG, three bars each shorter
// than the one above as an embossed bronze knockout, and its line glyph where the texture cannot be made

const span = (shape: readonly (readonly [number, number])[]) => {
  const xs = shape.map(([x]) => x);
  const ys = shape.map(([, y]) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), foot: Math.max(...ys) };
};

describe("the sort button's bars (FS-HRH2J § Change: Sort by type, S3)", () => {
  const bars = SORT_BARS.silhouette.map(span);

  it("should be three solid bars with no cuts, inside the button's 20 px box", () => {
    expect(SORT_BARS.silhouette).toHaveLength(3);
    expect(SORT_BARS.cuts).toHaveLength(0);
    for (const b of bars) {
      expect(b.left).toBeGreaterThanOrEqual(-SORT_SIDE / 2 + 2);
      expect(b.right).toBeLessThanOrEqual(SORT_SIDE / 2 - 2);
      expect(b.top).toBeGreaterThanOrEqual(-SORT_SIDE / 2 + 2);
      expect(b.foot).toBeLessThanOrEqual(SORT_SIDE / 2 - 2);
    }
  });

  it("should stand one under the other, left edges in line, each shorter than the one above", () => {
    for (let i = 1; i < bars.length; i++) {
      expect(bars[i].left).toBeCloseTo(bars[0].left, 6);
      expect(bars[i].right).toBeLessThan(bars[i - 1].right - 2);
      // clear world between two bars, so they read as three at render scale 1
      expect(bars[i].top - bars[i - 1].foot).toBeGreaterThanOrEqual(2);
    }
  });

  it("should sit centred in its box, top to foot", () => {
    expect(bars[0].top).toBeCloseTo(-bars[2].foot, 6);
  });
});

describe("the bars' line glyph (ADR-0080 fallback)", () => {
  it("should stroke three lines in the row's 2.25 px line, in the ink handed, each shorter, filling nothing", () => {
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, prop) => (...args: unknown[]) => void calls.push(`${String(prop)} ${args.join(",")}`) });
    drawSortLines(g as never, 100, 50, 0xabcdef, 0.85);
    expect(calls[0]).toBe(`lineStyle 2.25,${0xabcdef},0.85`);
    expect(calls.filter((c) => c.startsWith("strokePath"))).toHaveLength(3);
    expect(calls.some((c) => /^fill/.test(c))).toBe(false);
    const from = calls.filter((c) => c.startsWith("moveTo")).map((c) => c.slice(7).split(",").map(Number));
    const to = calls.filter((c) => c.startsWith("lineTo")).map((c) => c.slice(7).split(",").map(Number));
    expect(from).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      // level lines from one left edge, about the centre handed
      expect(from[i][0]).toBe(from[0][0]);
      expect(from[i][1]).toBe(to[i][1]);
      if (i) {
        expect(to[i][0]).toBeLessThan(to[i - 1][0]);
        expect(from[i][1]).toBeGreaterThan(from[i - 1][1]);
      }
    }
    expect(from[1][1]).toBe(50);
    expect(from[0][0]).toBeLessThan(100);
  });
});
