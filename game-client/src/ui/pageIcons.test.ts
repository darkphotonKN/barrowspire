import { describe, expect, it } from "vitest";
import { PAGE_ICONS, PAGE_IDS } from "./pageIcons";

// FS-X2CMM §I R45 (I-X2CMM-9): the 14 page pictures.

describe("PAGE_ICONS (FS-X2CMM R45)", () => {
  it("should hold one picture for every page id", () => {
    expect(Object.keys(PAGE_ICONS).sort()).toEqual([...PAGE_IDS].sort());
  });

  it.each(PAGE_IDS)("should give %s a body, bone and a line fallback, all inside the 30 px box's round", (id) => {
    const { body, bone, lines } = PAGE_ICONS[id].glyph;
    expect(body.silhouette.length).toBeGreaterThan(0);
    expect(bone.silhouette.length).toBeGreaterThan(0);
    expect(lines.length).toBeGreaterThan(0);
    for (const shape of [...body.silhouette, ...bone.silhouette]) {
      expect(shape.length).toBeGreaterThanOrEqual(3);
      for (const [x, y] of shape) expect(Math.hypot(x, y), `${id} at (${x.toFixed(1)}, ${y.toFixed(1)})`).toBeLessThanOrEqual(15.5);
    }
  });

  it("should give every page a picture of its own", () => {
    const pictures = PAGE_IDS.map((id) => JSON.stringify(PAGE_ICONS[id].glyph.body.silhouette));
    expect(new Set(pictures).size).toBe(PAGE_IDS.length);
  });
});
