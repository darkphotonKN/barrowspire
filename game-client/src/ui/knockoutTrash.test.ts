import { describe, expect, it } from "vitest";
import { CUT_W } from "./knockout";
import { drawTrashLines, TRASH, TRASH_CELL, trashFitted } from "./knockoutTrash";

// FS-DQ0VV R3 (ADR-0080): the trash beside the bag, a lidded refuse bin as an embossed bronze knockout,
// and its line glyph where the texture cannot be made

describe("the trash's bin (FS-DQ0VV R3)", () => {
  const points = TRASH.silhouette.flat();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);

  it("should be the handle, the lid and the body, solid, with the body's three ribs cut, inside a bag cell's well", () => {
    expect(TRASH.silhouette).toHaveLength(3);
    expect(TRASH.cuts).toHaveLength(3);
    for (const [x, y] of points) {
      expect(Math.abs(x)).toBeLessThan(TRASH_CELL / 2 - 6);
      expect(Math.abs(y)).toBeLessThan(TRASH_CELL / 2 - 4);
    }
  });

  it("should stand taller than it is wide, the lid wider than the body's foot, as a bin upright", () => {
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(Math.max(...xs) - Math.min(...xs));
    const [, lid, body] = TRASH.silhouette;
    const width = (shape: readonly (readonly [number, number])[]) =>
      Math.max(...shape.map(([x]) => x)) - Math.min(...shape.map(([x]) => x));
    const foot = Math.max(...body.map(([, y]) => y));
    const footXs = body.filter(([, y]) => y === foot).map(([x]) => x);
    expect(width(lid)).toBeGreaterThan(Math.max(...footXs) - Math.min(...footXs));
  });

  it("should keep the ribs apart by more than a cut, so they read as three at render scale 1", () => {
    const at = TRASH.cuts.map((c) => ("path" in c ? c.path[0][0] : NaN)).sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1] - CUT_W).toBeGreaterThanOrEqual(2);
  });

  it("should scale to the well it stands in, a 44 px cell as authored", () => {
    expect(trashFitted(TRASH_CELL)).toEqual(TRASH);
    const half = trashFitted(TRASH_CELL / 2);
    expect(half.silhouette[0][0]).toEqual([TRASH.silhouette[0][0][0] / 2, TRASH.silhouette[0][0][1] / 2]);
    expect(half.cuts).toHaveLength(3);
  });
});

describe("the bin's line glyph (ADR-0080 fallback)", () => {
  it("should stroke the bin in the row's 2.25 px line, in the ink handed, scaled to the well, filling nothing", () => {
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, prop) => (...args: unknown[]) => void calls.push(prop === "lineStyle" ? `lineStyle ${args.join(",")}` : String(prop)) });
    drawTrashLines(g as never, 100, 50, TRASH_CELL, 0xabcdef, 0.85);
    expect(calls[0]).toBe(`lineStyle 2.25,${0xabcdef},0.85`);
    expect(calls.filter((c) => c === "strokePath")).toHaveLength(6);
    expect(calls.some((c) => /^fill/.test(c))).toBe(false);
  });
});
