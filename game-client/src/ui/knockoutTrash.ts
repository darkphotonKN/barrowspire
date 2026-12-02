/**
 * The trash's picture (FS-DQ0VV R3): a lidded refuse bin from the front, a small handle on its lid, the
 * lid a little wider than the bin's mouth, the body tapering to its foot with three ribs cut down it.
 *
 * A knockout (ADR-0080) for the shared renderer, `TRASH`, and its line glyph for where the texture cannot
 * be made, `drawTrashLines`, as the corner row's pictures are. Local px about the well's centre, x to the
 * right and y down, authored for a 44 px bag cell (`TRASH_CELL`) and scaled to the well it stands in
 * (`trashFitted`), the cut lines keeping the renderer's width. The silhouette is a v1 pick, left to the
 * owner's check.
 */

import type Phaser from "phaser";
import { GLYPH_LINE_W } from "./MailboxEnvelope";
import { oval, stroke, type KnockoutCut, type KnockoutPicture, type Pt } from "./knockout";

/** The bag cell the picture is authored for, in logical px: the cell at 1080 × 720 and 1280 × 720. */
export const TRASH_CELL = 44;

/** A box's outline from its top-left clockwise, every corner rounded by `rad`. */
function roundedBox(l: number, t: number, r: number, b: number, rad: number, steps = 3): Pt[] {
  return [
    ...oval(l + rad, t + rad, rad, rad, Math.PI, 1.5 * Math.PI, steps),
    ...oval(r - rad, t + rad, rad, rad, -0.5 * Math.PI, 0, steps),
    ...oval(r - rad, b - rad, rad, rad, 0, 0.5 * Math.PI, steps),
    ...oval(l + rad, b - rad, rad, rad, 0.5 * Math.PI, Math.PI, steps),
  ];
}

const HANDLE = roundedBox(-3.5, -14, 3.5, -10.5, 1);
const LID = roundedBox(-11, -11, 11, -7.5, 1.2);
/** The body: its mouth under the lid, a clear line of world between them, narrowing to a rounded foot. */
const MOUTH = { y: -6, half: 9 };
const FOOT = { y: 13, half: 7, rad: 2 };
const BODY: Pt[] = [
  [-MOUTH.half, MOUTH.y],
  [MOUTH.half, MOUTH.y],
  [FOOT.half, FOOT.y - FOOT.rad],
  ...oval(FOOT.half - FOOT.rad, FOOT.y - FOOT.rad, FOOT.rad, FOOT.rad, 0, 0.5 * Math.PI, 3),
  ...oval(-FOOT.half + FOOT.rad, FOOT.y - FOOT.rad, FOOT.rad, FOOT.rad, 0.5 * Math.PI, Math.PI, 3),
];
/** The ribs: down the body from under its mouth to above its foot, the outer two leaning in with it. */
const RIBS: Pt[][] = [
  [
    [-4.2, -2.5],
    [-3.4, 9.5],
  ],
  [
    [0, -2.5],
    [0, 9.5],
  ],
  [
    [4.2, -2.5],
    [3.4, 9.5],
  ],
];

/** The bin as a knockout: the handle, the lid and the body solid, the ribs cut out of the body. */
export const TRASH: KnockoutPicture = {
  silhouette: [HANDLE, LID, BODY],
  cuts: RIBS.map((path) => ({ path })),
};

const scalePts = (ps: readonly Pt[], s: number): Pt[] => ps.map(([x, y]) => [x * s, y * s] as Pt);
const scaleCut = (cut: KnockoutCut, s: number): KnockoutCut =>
  "ring" in cut ? { ring: { x: cut.ring.x * s, y: cut.ring.y * s, r: cut.ring.r * s } } : { path: scalePts(cut.path, s), closed: cut.closed };

/** The bin for a well `side` px across: every point scaled from the 44 px cell; the cuts keep the renderer's width. */
export function trashFitted(side: number): KnockoutPicture {
  const s = side / TRASH_CELL;
  if (s === 1) return TRASH;
  return { silhouette: TRASH.silhouette.map((shape) => scalePts(shape, s)), cuts: TRASH.cuts.map((cut) => scaleCut(cut, s)) };
}

type Pen = Pick<Phaser.GameObjects.Graphics, "lineStyle" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "strokePath">;

/**
 * The fallback (ADR-0080): the bin in the row's lines, `GLYPH_LINE_W` wide, centred on (cx, cy) in a well
 * `side` px across, in `ink` at `alpha`, nothing filled: the handle, the lid, the body and its three ribs.
 */
export function drawTrashLines(g: Pen, cx: number, cy: number, side: number, ink: number, alpha: number): void {
  const s = side / TRASH_CELL;
  g.lineStyle(GLYPH_LINE_W, ink, alpha);
  for (const shape of TRASH.silhouette) stroke(g, scalePts(shape, s), cx, cy, true);
  for (const rib of RIBS) stroke(g, scalePts(rib, s), cx, cy);
}
