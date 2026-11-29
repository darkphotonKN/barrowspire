/**
 * The run currencies' icons (FS-T60CR §F R30): gold, diamond and fulgurite, each simple art built
 * in code, never a baked sheet. An icon is a few flat polygons in a unit box, coloured from the
 * canvas palette's `currency` tokens, so a look is swapped here alone without touching logic.
 *
 * Phaser-free: the canvas draws an icon with any pen that fills polygons (a Phaser Graphics is
 * one), and the DOM draws the same polygons as SVG.
 */

import { palette, toCss } from "@/utils/canvasPalette";

export const CURRENCY_KINDS = ["gold", "diamond", "fulgurite"] as const;
export type CurrencyKind = (typeof CURRENCY_KINDS)[number];

/** One flat polygon of an icon: its corners in a unit box, 0–1 on each axis, and its fill. */
interface Facet {
  readonly points: readonly (readonly [number, number])[];
  readonly color: number;
}

const c = palette.currency;

/** A regular polygon of `n` corners round (cx, cy), the first at the top. */
function ring(n: number, r: number, cx = 0.5, cy = 0.5): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** Each icon's polygons, back to front. */
const ICONS: Readonly<Record<CurrencyKind, readonly Facet[]>> = {
  // a coin face-on: a darker rim, the bright face, and a glint on its upper left
  gold: [
    { points: ring(14, 0.44), color: c.goldRim },
    { points: ring(14, 0.34), color: c.goldFace },
    {
      points: [
        [0.33, 0.36],
        [0.42, 0.27],
        [0.47, 0.31],
        [0.38, 0.41],
      ],
      color: c.goldGlint,
    },
  ],
  // a cut stone: the crown across the top, the pavilion's lit and shaded halves to the point
  diamond: [
    {
      points: [
        [0.14, 0.36],
        [0.3, 0.16],
        [0.7, 0.16],
        [0.86, 0.36],
      ],
      color: c.diamondCrown,
    },
    {
      points: [
        [0.14, 0.36],
        [0.5, 0.36],
        [0.5, 0.88],
      ],
      color: c.diamondBody,
    },
    {
      points: [
        [0.5, 0.36],
        [0.86, 0.36],
        [0.5, 0.88],
      ],
      color: c.diamondShade,
    },
    {
      points: [
        [0.3, 0.22],
        [0.38, 0.22],
        [0.32, 0.32],
        [0.25, 0.32],
      ],
      color: c.diamondGlint,
    },
  ],
  // lightning-fused sand: a jagged glass branch, its shaded side, and the bolt still in it
  fulgurite: [
    {
      points: [
        [0.4, 0.08],
        [0.6, 0.12],
        [0.56, 0.34],
        [0.7, 0.46],
        [0.58, 0.62],
        [0.62, 0.92],
        [0.42, 0.88],
        [0.44, 0.64],
        [0.3, 0.5],
        [0.44, 0.34],
      ],
      color: c.fulguriteBody,
    },
    {
      points: [
        [0.52, 0.11],
        [0.6, 0.12],
        [0.56, 0.34],
        [0.7, 0.46],
        [0.58, 0.62],
        [0.62, 0.92],
        [0.54, 0.9],
        [0.5, 0.62],
        [0.6, 0.46],
        [0.5, 0.34],
      ],
      color: c.fulguriteShade,
    },
    {
      points: [
        [0.47, 0.16],
        [0.53, 0.16],
        [0.5, 0.38],
        [0.6, 0.46],
        [0.5, 0.68],
        [0.54, 0.84],
        [0.48, 0.84],
        [0.45, 0.66],
        [0.52, 0.48],
        [0.42, 0.42],
      ],
      color: c.fulguriteSpark,
    },
  ],
};

/** Where an icon is drawn: its top-left corner and its side, in px. */
export interface IconBox {
  x: number;
  y: number;
  size: number;
}

/** The slice of a Phaser Graphics an icon is drawn with. */
export interface IconPen {
  fillStyle(color: number, alpha?: number): unknown;
  fillPoints(points: { x: number; y: number }[], closeShape?: boolean): unknown;
}

/** An icon's polygons placed in `box`, corners rounded to a tenth of a px. */
function placed(kind: CurrencyKind, box: IconBox) {
  const at = (v: number, from: number) =>
    Math.round((from + v * box.size) * 10) / 10;
  return ICONS[kind].map((f) => ({
    color: f.color,
    points: f.points.map(([x, y]) => ({ x: at(x, box.x), y: at(y, box.y) })),
  }));
}

/** Draws a currency's icon into `box` with `pen`, back to front. */
export function drawCurrencyIcon(
  pen: IconPen,
  kind: CurrencyKind,
  box: IconBox,
): void {
  for (const f of placed(kind, box)) {
    pen.fillStyle(f.color, 1);
    pen.fillPoints(f.points, true);
  }
}

/** The same icon for the DOM: each polygon as SVG `points` in a `size` px box, and its CSS fill. */
export function currencySvgFacets(
  kind: CurrencyKind,
  size: number,
): { points: string; fill: string }[] {
  return placed(kind, { x: 0, y: 0, size }).map((f) => ({
    points: f.points.map((p) => `${p.x},${p.y}`).join(" "),
    fill: toCss(f.color),
  }));
}

/** Each gem's glint colour: its icon's own glint or spark, so a glint adds no colour of its own. */
const GLINT: Readonly<Record<Exclude<CurrencyKind, "gold">, number>> = {
  diamond: c.diamondGlint,
  fulgurite: c.fulguriteSpark,
};

/**
 * A gem's glint (FS-T60CR §F R28): a thin four-pointed star of `radius` px round the pen's origin,
 * in the gem's glint colour, for a tween to flash once over its icon. Code-built, no art of its own.
 */
export function drawCurrencyGlint(
  pen: IconPen,
  gem: Exclude<CurrencyKind, "gold">,
  radius: number,
): void {
  const waist = radius * 0.18;
  const points = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * 2 * Math.PI - Math.PI / 2;
    const r = i % 2 === 0 ? radius : waist;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
  pen.fillStyle(GLINT[gem], 1);
  pen.fillPoints(points, true);
}
