import { describe, expect, it } from "vitest";
import { KEY_KINDS, type KeyKind } from "@/ui/keyCells";
import type { IconPen } from "./currencyIcons";
import { drawKeyIcon, keySvgFacets } from "./keyIcons";

// FS-310T5 §B R10: each carried key its own code-built icon, drawn alike on the canvas and in the DOM.

/** A pen that records each filled polygon in the colour it was filled in. */
function recordingPen() {
  const drawn: { color: number; points: { x: number; y: number }[] }[] = [];
  let color = -1;
  const pen: IconPen = {
    fillStyle: (c) => void (color = c),
    fillPoints: (points) => void drawn.push({ color, points: [...points] }),
  };
  return { pen, drawn };
}

const drawnAt = (kind: KeyKind, size: number) => {
  const { pen, drawn } = recordingPen();
  drawKeyIcon(pen, kind, { x: 100, y: 40, size });
  return drawn;
};

describe("drawKeyIcon", () => {
  it.each(KEY_KINDS)("should draw the %s key inside the box it is given", (kind) => {
    const drawn = drawnAt(kind, 36);
    expect(drawn.length).toBeGreaterThan(2);
    for (const p of drawn.flatMap((f) => f.points)) {
      expect(p.x).toBeGreaterThanOrEqual(100);
      expect(p.x).toBeLessThanOrEqual(136);
      expect(p.y).toBeGreaterThanOrEqual(40);
      expect(p.y).toBeLessThanOrEqual(76);
    }
  });

  it("should give each key its own colours, so the three read apart in a bag cell", () => {
    const colours = (kind: KeyKind) => new Set(drawnAt(kind, 36).map((f) => f.color));
    const [stair, reliquary, cage] = KEY_KINDS.map(colours);
    for (const [a, b] of [
      [stair, reliquary],
      [stair, cage],
      [reliquary, cage],
    ])
      expect([...a].some((c) => b.has(c))).toBe(false);
  });

  it("should draw the reliquary key smaller than the stair key, its heavy kin", () => {
    const span = (kind: KeyKind) => {
      const xs = drawnAt(kind, 36).flatMap((f) => f.points.map((p) => p.x));
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(span("reliquary")).toBeLessThan(span("stair") * 0.85);
  });
});

describe("keySvgFacets", () => {
  it("should give the DOM the canvas's polygons, as SVG points in CSS colours", () => {
    const { pen, drawn } = recordingPen();
    drawKeyIcon(pen, "cage", { x: 0, y: 0, size: 64 });
    const facets = keySvgFacets("cage", 64);
    expect(facets).toHaveLength(drawn.length);
    expect(facets[0].points).toBe(drawn[0].points.map((p) => `${p.x},${p.y}`).join(" "));
    expect(facets[0].fill).toMatch(/^#[0-9a-f]{6}$/);
  });
});
