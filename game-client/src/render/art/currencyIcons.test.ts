import { describe, expect, it } from "vitest";
import {
  CURRENCY_KINDS,
  currencySvgFacets,
  drawCurrencyIcon,
  type CurrencyKind,
  type IconPen,
} from "./currencyIcons";

// FS-T60CR §F R30: gold, diamond and fulgurite, each its own code-built icon, drawn alike on the
// canvas and in the DOM.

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

describe("drawCurrencyIcon", () => {
  it.each(CURRENCY_KINDS)(
    "should draw the %s icon inside the box it is given",
    (kind) => {
      const { pen, drawn } = recordingPen();
      drawCurrencyIcon(pen, kind, { x: 100, y: 40, size: 18 });
      expect(drawn.length).toBeGreaterThan(1);
      for (const p of drawn.flatMap((f) => f.points)) {
        expect(p.x).toBeGreaterThanOrEqual(100);
        expect(p.x).toBeLessThanOrEqual(118);
        expect(p.y).toBeGreaterThanOrEqual(40);
        expect(p.y).toBeLessThanOrEqual(58);
      }
    },
  );

  it("should give each currency its own colours", () => {
    const colours = (kind: CurrencyKind) => {
      const { pen, drawn } = recordingPen();
      drawCurrencyIcon(pen, kind, { x: 0, y: 0, size: 18 });
      return new Set(drawn.map((f) => f.color));
    };
    const [gold, diamond, fulgurite] = CURRENCY_KINDS.map(colours);
    for (const [a, b] of [
      [gold, diamond],
      [gold, fulgurite],
      [diamond, fulgurite],
    ])
      expect([...a].some((c) => b.has(c))).toBe(false);
  });
});

describe("currencySvgFacets", () => {
  it("should give the DOM the canvas's polygons, as SVG points in CSS colours", () => {
    const { pen, drawn } = recordingPen();
    drawCurrencyIcon(pen, "diamond", { x: 0, y: 0, size: 64 });
    const facets = currencySvgFacets("diamond", 64);
    expect(facets).toHaveLength(drawn.length);
    expect(facets[0].points).toBe(
      drawn[0].points.map((p) => `${p.x},${p.y}`).join(" "),
    );
    expect(facets[0].fill).toMatch(/^#[0-9a-f]{6}$/);
  });
});
