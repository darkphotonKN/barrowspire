/**
 * A notice's words written by hand on its paper (FS-S7HGK §Change: The notice board window, W7, W8; owner,
 * 2026-12-12: 「字體可以符合古代一點 像是寫在紙上的質感 現在就像印在上面的」): where each line of its name and summary
 * stands, in which ink, how it wanders, and the writing of them into the notice's words texture.
 *
 * The name in its rarity's ink with a fine dark edge (W8), in the notice hand at 17 px, stepped down to its least
 * (`NOTICE_HAND_MIN_PX`) to fit the paper, then cut with an ellipsis (a long name, Edge States). The summary under
 * it in brown-black ink, wrapped within the paper a word at a time, each line its own slight tilt, drift and bob
 * and its own strength of ink, never under `INK_LEAST`, all fixed by the quest id so a redraw never changes the
 * hand. Every line's ink bleeds a hair into the paper; `wearInk` (`noticeBoardArt.ts`) then thins it where the
 * paper's grain shows through.
 *
 * Phaser-free: the layout takes a measure (a 2D context's `measureText`), and the writing a 2D context.
 */

import { between, seeded } from "./noticeBoardArt";
import { NOTICE_HAND_MIN_PX } from "@/utils/canvasPalette";

/** The name's size in the notice hand, and where it stands down the paper. */
export const NAME_PX = 17;
const NAME_TOP = 17;
/** The summary's size, its line step and its gap under the name. */
export const SUMMARY_PX = 14;
const SUMMARY_LINE = 16;
const SUMMARY_GAP = 3;
/** How tall a line of the hand stands, as a share of its size: the summary starts under the name's. */
const LINE_HEIGHT = 1.25;
/** Room a name and a summary keep from the paper's sides. */
export const NAME_MARGIN = 12;
export const SUMMARY_MARGIN = 14;
/** How a hand wanders: each line's tilt either way in radians, its drift sideways and off its line in px. */
const HAND_TILT = 0.016;
const HAND_DRIFT = 1.2;
const HAND_BOB = 0.6;
/** The ink's least strength on a line (it thins and pools as a pen runs dry and is dipped): the summary's contrast floor is checked at it. */
export const INK_LEAST = 0.94;
/** The ink's bleed into the paper round each stroke, px. */
export const INK_BLEED = 1.2;
/** The name's dark edge, px. */
export const NAME_EDGE = 1.5;

/** One line written: its words, its middle top (paper-local), its size, its ink and edge, its tilt and strength. */
export interface HandLine {
  words: string;
  x: number;
  y: number;
  px: number;
  ink: number;
  /** A dark edge round its strokes (the name's), or none. */
  edge?: number;
  /** Its tilt, radians. */
  angle: number;
  /** Its ink's strength, 0 to 1. */
  alpha: number;
}

/** How wide `words` stand at `px` in the hand. */
export type HandMeasure = (words: string, px: number) => number;

/** A notice's lines as the hand writes them on a paper `width` wide: the name, then the summary. */
export function handLines(
  notice: { id: string; name: string; summary: string },
  width: number,
  inks: { name: number; edge: number; summary: number },
  measure: HandMeasure,
  seed: number,
): HandLine[] {
  const hand = seeded(seed ^ 1751215716);
  const room = width - 2 * NAME_MARGIN;
  // the name, its hand stepped down to its least, then cut with an ellipsis
  let px = NAME_PX;
  while (px > NOTICE_HAND_MIN_PX && measure(notice.name, px) > room) px--;
  const name = fitWords(notice.name, px, room, measure);
  const lines: HandLine[] = [
    { words: name, x: 0, y: NAME_TOP, px, ink: inks.name, edge: inks.edge, angle: between(hand, -HAND_TILT, HAND_TILT) * 0.6, alpha: 1 },
  ];
  let y = NAME_TOP + px * LINE_HEIGHT + SUMMARY_GAP;
  for (const words of wrapWords(notice.summary, SUMMARY_PX, width - 2 * SUMMARY_MARGIN, measure)) {
    lines.push({
      words,
      x: between(hand, -HAND_DRIFT, HAND_DRIFT),
      y: y + between(hand, -HAND_BOB, HAND_BOB),
      px: SUMMARY_PX,
      ink: inks.summary,
      angle: between(hand, -HAND_TILT, HAND_TILT),
      alpha: between(hand, INK_LEAST, 1),
    });
    y += SUMMARY_LINE;
  }
  return lines;
}

/** `words` cut with an ellipsis until they stand within `room` at `px`; whole if they already do. */
function fitWords(words: string, px: number, room: number, measure: HandMeasure): string {
  if (measure(words, px) <= room) return words;
  let cut = words;
  while (cut.length > 1 && measure(`${cut}…`, px) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** `text` wrapped a word at a time within `room` at `px`; a word longer than the room stands on its own line. */
export function wrapWords(text: string, px: number, room: number, measure: HandMeasure): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, px) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** What of a 2D context the hand writes with. */
export type HandContext = Pick<
  CanvasRenderingContext2D,
  | "save"
  | "restore"
  | "translate"
  | "rotate"
  | "scale"
  | "fillText"
  | "strokeText"
  | "measureText"
  | "font"
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "lineJoin"
  | "textAlign"
  | "textBaseline"
  | "globalAlpha"
  | "shadowColor"
  | "shadowBlur"
>;

/** The hand at `px` in `family`, as a 2D context's font. */
export const handFont = (px: number, family: string) => `${px}px ${family}`;

/**
 * `lines` written into `ctx` on a paper `width` wide, at `scale` px per unit, in `family`: each at its place, tilt and
 * strength, its ink bled a hair into the paper; the name's dark edge under its ink. `css` turns a token into a colour.
 */
export function writeHand(ctx: HandContext, lines: readonly HandLine[], width: number, scale: number, family: string, css: (colour: number) => string): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  for (const line of lines) {
    ctx.save();
    ctx.translate(width / 2 + line.x, line.y);
    ctx.rotate(line.angle);
    ctx.font = handFont(line.px, family);
    ctx.globalAlpha = line.alpha;
    ctx.shadowBlur = INK_BLEED * scale;
    if (line.edge !== undefined) {
      ctx.shadowColor = css(line.edge);
      ctx.strokeStyle = css(line.edge);
      ctx.lineWidth = NAME_EDGE;
      ctx.strokeText(line.words, 0, 0);
      ctx.shadowBlur = 0;
    } else ctx.shadowColor = css(line.ink);
    ctx.fillStyle = css(line.ink);
    ctx.fillText(line.words, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}
