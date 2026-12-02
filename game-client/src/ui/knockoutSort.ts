/**
 * The sort button's picture (FS-HRH2J § Change: Sort by type, S3): three bars, one under the other,
 * left edges in line, each shorter than the one above, the common sign of a sorted list.
 *
 * A knockout (ADR-0080) for the shared renderer, `SORT_BARS`, and its line glyph for where the texture
 * cannot be made, `drawSortLines`, as the trash's are (`knockoutTrash.ts`). Local px about the box's
 * centre, x to the right and y down, authored for the button's own 20 px box (`SORT_SIDE`), which never
 * scales (S2). Solid bars with no cuts: at 20 px a cut would not read. The picture is a v1 pick, left to
 * the owner's check.
 */

import type Phaser from "phaser";
import { roundedBox } from "./abilityIcons";
import { GLYPH_LINE_W } from "./MailboxEnvelope";
import { stroke, type KnockoutPicture, type Pt } from "./knockout";

/** The bars' shared left edge, how thick each is, and how far apart their centres stand. */
const LEFT = -7;
const THICK = 3;
const PITCH = 5.5;
/** Each bar's right end, top to bottom: every one shorter than the one above. */
const ENDS = [7, 3, -1] as const;
/** Each bar's centre line, top to bottom, the middle bar on the box's centre. */
const LINES = ENDS.map((right, i) => ({ y: (i - 1) * PITCH, right }));

/** The three bars as a knockout: solid, their ends rounded, nothing cut out of them. */
export const SORT_BARS: KnockoutPicture = {
  silhouette: LINES.map(({ y, right }) => roundedBox(LEFT, y - THICK / 2, right, y + THICK / 2, 1)),
  cuts: [],
};

type Pen = Pick<Phaser.GameObjects.Graphics, "lineStyle" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "strokePath">;

/**
 * The fallback (ADR-0080): the three bars as the row's lines, `GLYPH_LINE_W` wide, about (cx, cy), in
 * `ink` at `alpha`, nothing filled.
 */
export function drawSortLines(g: Pen, cx: number, cy: number, ink: number, alpha: number): void {
  g.lineStyle(GLYPH_LINE_W, ink, alpha);
  for (const { y, right } of LINES) {
    const bar: Pt[] = [
      [LEFT, y],
      [right, y],
    ];
    stroke(g, bar, cx, cy);
  }
}
