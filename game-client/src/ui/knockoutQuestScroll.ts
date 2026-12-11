/**
 * The corner row's quest log icon (FS-VHYYH §G R52): a half-unrolled parchment, in bronze for the shared
 * knockout renderer (`Knockout`, ADR-0080), with the same picture in lines where the scene cannot make the
 * texture. Its sheet hangs free above one roll at its foot, its top edge curling a little where it was
 * unrolled, three lines of writing cut across it, ragged at the right as a hand writes; no wax seal and no
 * ribbon. Not the "Take a Contract" page icon (`pageIcons.ts`), which holds its sheet between two rolls
 * and seals it in wax with a ribbon below: this one has one roll, and the sheet's top is loose.
 *
 * In local px about the slot's centre, x to the right and y down, inside the row's ~30 px picture box, built
 * to survive render scale 1: no cut under the renderer's 1.6 px, the writing's lines 4.5 px apart so
 * bronze stands between them. Data and line drawing only; `HudCorner` places and inks it. Tweak rounds from
 * the owner's look land here.
 */

import type Phaser from "phaser";
import { GLYPH_LINE_W } from "./MailboxEnvelope";
import { bend, oval, stroke, type KnockoutPicture, type Pt } from "./knockout";

/** The sheet's sides, its top at the left and right (the right curls up a little), and its foot inside the roll. */
const SHEET = { l: -10, r: 9.5, top: -12.5, curl: -14.6, foot: 6 };
/** The roll across the sheet's foot, wider than it: its ends, its top and bottom. */
const ROLL = { l: -13, r: 12.5, t: 4, b: 12 };
/** The writing: each line's height and its right end, ragged; all start at `from`. */
const WRITING = { from: -6.5, lines: [[-8.6, 6] as const, [-4.1, 4.2] as const, [0.4, 1.4] as const] };

const rollR = (ROLL.b - ROLL.t) / 2;
const rollMid = (ROLL.t + ROLL.b) / 2;

/**
 * The sheet's outline from its foot at the left, up its left side, along its top as it curls up at the
 * right, and down its right side into the roll.
 */
const SHEET_OUTLINE: Pt[] = [
  [SHEET.l, SHEET.foot],
  [SHEET.l, SHEET.top + 1.2],
  ...bend([SHEET.l, SHEET.top + 1.2], [SHEET.l, SHEET.top], [SHEET.l + 1.2, SHEET.top], 3),
  // the top edge, rising as it nears the right where the sheet still curls from the roll
  ...bend([SHEET.l + 1.2, SHEET.top], [2, SHEET.top + 0.6], [SHEET.r, SHEET.curl], 8),
  [SHEET.r, SHEET.foot],
];
/** The roll: a capsule across the sheet's foot. */
const ROLL_OUTLINE: Pt[] = [
  ...oval(ROLL.r - rollR, rollMid, rollR, rollR, -0.5 * Math.PI, 0.5 * Math.PI, 8),
  ...oval(ROLL.l + rollR, rollMid, rollR, rollR, 0.5 * Math.PI, 1.5 * Math.PI, 8),
];
/** Where the sheet goes into the roll: the roll's top edge cut across the sheet. */
const SEAM: Pt[] = [
  [SHEET.l - 1, ROLL.t + 0.4],
  [SHEET.r + 1, ROLL.t + 0.4],
];
/** The roll's right end, its face: a curve cut across the roll near its end. */
const END_FACE: Pt[] = [[ROLL.r - rollR - 0.6, ROLL.t + 0.8], ...bend([ROLL.r - rollR - 0.6, ROLL.t + 0.8], [ROLL.r - rollR + 2.2, rollMid], [ROLL.r - rollR - 0.6, ROLL.b - 0.8], 6)];
const LINES: Pt[][] = WRITING.lines.map(([y, to]) => [
  [WRITING.from, y],
  [to, y],
]);

/** The parchment as a knockout: the sheet and the roll solid; the writing, the seam and the roll's end cut. */
export const QUEST_SCROLL: KnockoutPicture = {
  silhouette: [SHEET_OUTLINE, ROLL_OUTLINE],
  cuts: [...LINES.map((path) => ({ path })), { path: SEAM }, { path: END_FACE }],
};

type Pen = Pick<Phaser.GameObjects.Graphics, "lineStyle" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "strokePath">;

/**
 * The fallback (ADR-0080): the parchment in the row's lines, `GLYPH_LINE_W` wide, centred on (cx, cy), in
 * `ink` at `alpha`, nothing filled: the sheet down to the roll, the roll, its end, and the writing.
 */
export function drawQuestScrollLines(g: Pen, cx: number, cy: number, ink: number, alpha: number): void {
  g.lineStyle(GLYPH_LINE_W, ink, alpha);
  stroke(g, [[SHEET.l, ROLL.t], ...SHEET_OUTLINE.slice(1, -1), [SHEET.r, ROLL.t]], cx, cy);
  stroke(g, ROLL_OUTLINE, cx, cy, true);
  stroke(g, END_FACE, cx, cy);
  for (const line of LINES) stroke(g, line, cx, cy);
}
