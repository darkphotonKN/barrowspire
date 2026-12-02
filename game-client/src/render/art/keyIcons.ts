/**
 * The party's carried keys' bag icons (FS-310T5 §B R10): the stair key, the reliquary key and the cage
 * key, each simple art built in code (ADR-0021), the currency icons' way: a few flat polygons in a unit
 * box, coloured from the canvas palette's `keyIcon` tokens. The stair key is iron and heavy, laid
 * corner to corner; the reliquary key is its kin (FS-9TR4A R38), small and brass; the cage key is a
 * rough, rust-bitten key hung on an iron ring. Shape, size and colour each set them apart in a bag cell.
 *
 * Phaser-free: the canvas draws an icon with any pen that fills polygons (a Phaser Graphics is one),
 * and the DOM draws the same polygons as SVG (the gallery's item-icons card, FS-310T5 §E R26).
 */

import type { KeyKind } from "@/ui/keyCells";
import { palette, toCss } from "@/utils/canvasPalette";
import type { IconBox, IconPen } from "./currencyIcons";

type Point = readonly [number, number];

/** One flat polygon of an icon, and its fill. */
interface Facet {
  readonly points: readonly Point[];
  readonly color: number;
}

const k = palette.keyIcon;

/** An axis-aligned box's corners. */
function rect(x0: number, y0: number, x1: number, y1: number): Point[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/**
 * A ring of `n` corners between two radii round (cx, cy), the first corner at the top, going clockwise:
 * the arc `from` to `to` as one polygon (outer edge out, inner edge back), the whole ring as two halves,
 * so the well shows through its hole and no seam shows between pieces.
 */
function band(cx: number, cy: number, outer: number, inner: number, n: number, from = 0, to = n): Point[][] {
  const at = (r: number, i: number): Point => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const arc = (a: number, b: number): Point[] => {
    const steps = Array.from({ length: b - a + 1 }, (_, i) => a + i);
    return [...steps.map((i) => at(outer, i)), ...steps.reverse().map((i) => at(inner, i))];
  };
  if (from === 0 && to === n) {
    const half = Math.floor(n / 2);
    return [arc(0, half), arc(half, n)];
  }
  return [arc(from, to)];
}

/** `points` turned by `degrees` (clockwise, y down) about the origin, then moved to (x, y). */
function turned(points: readonly Point[], degrees: number, x = 0, y = 0): Point[] {
  const a = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return points.map(([px, py]) => [x + px * cos - py * sin, y + px * sin + py * cos]);
}

/** Facets of one colour. */
const fill = (color: number, polys: readonly (readonly Point[])[]): Facet[] => polys.map((points) => ({ points, color }));

/**
 * A heavy warded key laid flat, its bow's centre at the origin and its bit to the right: a thick ring,
 * a collar, a shaft lit along its top and shaded along its foot, and a two-toothed bit.
 */
function wardedKey(body: number, shade: number, lit: number, teeth: 1 | 2): Facet[] {
  const bit =
    teeth === 2
      ? [rect(0.42, 0.045, 0.48, 0.2), rect(0.54, 0.045, 0.66, 0.24)]
      : [rect(0.5, 0.045, 0.66, 0.22)];
  return [
    ...fill(body, band(0, 0, 0.16, 0.075, 14)),
    // the bow's upper-left arc catches the light
    ...fill(lit, band(0, 0, 0.16, 0.125, 14, 10, 14)),
    ...fill(body, [rect(0.15, -0.09, 0.21, 0.09), rect(0.21, -0.045, 0.66, 0.045), ...bit]),
    ...fill(shade, [rect(0.21, 0.015, 0.66, 0.045), rect(0.62, 0.045, 0.66, teeth === 2 ? 0.24 : 0.22)]),
    ...fill(lit, [rect(0.21, -0.045, 0.66, -0.025)]),
  ];
}

/** A facet list turned by `degrees` about the origin and moved to (x, y). */
const placedAt = (facets: readonly Facet[], degrees: number, x: number, y: number): Facet[] =>
  facets.map((f) => ({ ...f, points: turned(f.points, degrees, x, y) }));

/** The cage key: a rough iron key, its edges uneven and rust through it, its bow at the origin. */
function roughKey(): Facet[] {
  const shaft: Point[] = [
    [0.08, -0.035],
    [0.19, -0.028],
    [0.29, -0.042],
    [0.37, -0.03],
    [0.37, 0.036],
    [0.25, 0.044],
    [0.14, 0.03],
    [0.08, 0.036],
  ];
  const bit: Point[] = [
    [0.26, 0.036],
    [0.37, 0.036],
    [0.37, 0.13],
    [0.32, 0.14],
    [0.31, 0.09],
    [0.27, 0.1],
  ];
  const rust: Point[][] = [
    [
      [0.15, -0.026],
      [0.2, -0.02],
      [0.19, 0.03],
      [0.14, 0.028],
    ],
    [
      [0.31, 0.04],
      [0.36, 0.05],
      [0.35, 0.1],
    ],
  ];
  return [
    // an eight-sided bow: a hammered loop, not a turned one
    ...fill(k.cageIron, band(0, 0, 0.1, 0.05, 8)),
    ...fill(k.cageRust, band(0, 0, 0.1, 0.05, 8, 3, 5)),
    ...fill(k.cageIron, [shaft, bit]),
    ...fill(k.cageRust, rust),
  ];
}

/** Each icon's polygons, back to front, before they are fitted to the box, and the share of it they fill. */
const ICONS: Readonly<Record<KeyKind, { facets: Facet[]; span: number }>> = {
  // iron and heavy, corner to corner, bow low on the left
  stair: { facets: placedAt(wardedKey(k.stairIron, k.stairShade, k.stairLit, 2), -40, 0, 0), span: 0.88 },
  // the stair key's brass kin, small: a single tooth
  reliquary: {
    facets: placedAt(wardedKey(k.reliquaryBrass, k.reliquaryShade, k.reliquaryLit, 1), -40, 0, 0),
    span: 0.6,
  },
  // a rough key hung from an iron ring by its bow
  cage: {
    facets: [...fill(k.cageRing, band(0, 0, 0.25, 0.18, 18)), ...placedAt(roughKey(), 45, 0.17, 0.17)],
    span: 0.86,
  },
};

/** An icon's polygons fitted into the unit box: centred, its longer side `span` of the box. */
function fitted(kind: KeyKind): Facet[] {
  const { facets, span } = ICONS[kind];
  const all = facets.flatMap((f) => f.points);
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = span / Math.max(x1 - x0, y1 - y0);
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return facets.map((f) => ({
    color: f.color,
    points: f.points.map(([x, y]): Point => [0.5 + (x - mx) * s, 0.5 + (y - my) * s]),
  }));
}

/** Each icon fitted once: the box only scales and moves it. */
const FITTED: Readonly<Record<KeyKind, Facet[]>> = {
  stair: fitted("stair"),
  reliquary: fitted("reliquary"),
  cage: fitted("cage"),
};

/** An icon's polygons placed in `box`, corners rounded to a tenth of a px. */
function placed(kind: KeyKind, box: IconBox) {
  const at = (v: number, from: number) => Math.round((from + v * box.size) * 10) / 10;
  return FITTED[kind].map((f) => ({
    color: f.color,
    points: f.points.map(([x, y]) => ({ x: at(x, box.x), y: at(y, box.y) })),
  }));
}

/** Draws a carried key's icon into `box` with `pen`, back to front. */
export function drawKeyIcon(pen: IconPen, kind: KeyKind, box: IconBox): void {
  for (const f of placed(kind, box)) {
    pen.fillStyle(f.color, 1);
    pen.fillPoints(f.points, true);
  }
}

/** The same icon for the DOM: each polygon as SVG `points` in a `size` px box, and its CSS fill. */
export function keySvgFacets(kind: KeyKind, size: number): { points: string; fill: string }[] {
  return placed(kind, { x: 0, y: 0, size }).map((f) => ({
    points: f.points.map((p) => `${p.x},${p.y}`).join(" "),
    fill: toCss(f.color),
  }));
}
