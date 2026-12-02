/**
 * The destroy confirm's pure half (FS-DQ0VV §C R16, §G R39): its words, its name line and where each
 * part sits. The confirm asks before a bag item dropped on the trash is destroyed: "Destroy this item?",
 * the item's name alone on its line in its rarity's colour, "It is lost for good.", then [Destroy]
 * [Keep]. `DestroyConfirm.ts` draws what these return.
 */

import { itemView } from "@/items/itemView";
import type { ItemState } from "@/types/gameState";
import { palette } from "@/utils/canvasPalette";
import type { Rect } from "./partyPanelLayout";

/** The confirm's words, exactly (R39). */
export const DESTROY_ASK = "Destroy this item?";
export const DESTROY_WARNING = "It is lost for good.";
export const DESTROY_BUTTON = "Destroy";
export const KEEP_BUTTON = "Keep";

/** The panel's width, its padding top and bottom, and one line's height, in logical px. */
const WIDTH = 320;
const PAD = 18;
const LINE = 26;
/** How far in from each side the lines keep: the name is cut to the width between. */
const INSET = 24;
/** The gap over the buttons, and the buttons' size and the gap between them. */
const BUTTON_GAP_ABOVE = 14;
const BUTTON = { width: 96, height: 28 };
const BUTTON_GAP = 16;

const ELLIPSIS = "…";

/** Where each part of the confirm sits, logical px. */
export interface DestroyConfirmLayout {
  panel: Rect;
  /** The centre x of every line. */
  textX: number;
  /** The centre y of "Destroy this item?", the name and "It is lost for good.". */
  rows: readonly [number, number, number];
  /** The width the name line may take. */
  innerWidth: number;
  destroy: Rect;
  keep: Rect;
}

/** The confirm centred on `centre`, the view's centre (R16). */
export function destroyConfirmLayout(centre: { x: number; y: number }): DestroyConfirmLayout {
  const height = PAD + 3 * LINE + BUTTON_GAP_ABOVE + BUTTON.height + PAD;
  const panel = { x: centre.x - WIDTH / 2, y: centre.y - height / 2, width: WIDTH, height };
  const row = (i: number) => panel.y + PAD + LINE * (i + 0.5);
  const buttonsY = panel.y + PAD + 3 * LINE + BUTTON_GAP_ABOVE;
  const buttonsX = centre.x - (2 * BUTTON.width + BUTTON_GAP) / 2;
  return {
    panel,
    textX: centre.x,
    rows: [row(0), row(1), row(2)],
    innerWidth: WIDTH - 2 * INSET,
    destroy: { x: buttonsX, y: buttonsY, ...BUTTON },
    keep: { x: buttonsX + BUTTON.width + BUTTON_GAP, y: buttonsY, ...BUTTON },
  };
}

/** The name line: its words and its colour. */
export interface DestroyNameLine {
  text: string;
  colour: number;
}

/**
 * The item's name line (R16): its name, "Name ×N" for a stack, in its rarity's colour
 * (`palette.rarity[token]`, as the item tip reads it) or the HUD's text colour with none. A name too
 * wide for `room`, as `measure` reads it, is cut with "…" and never wraps; a stack's count stays whole.
 */
export function destroyNameLine(item: ItemState, room: number, measure: (text: string) => number): DestroyNameLine {
  const token = itemView(item).rarity?.token;
  const colour = token ? palette.rarity[token] : palette.hudText;
  const count = item.quantity > 1 ? ` ×${item.quantity}` : "";
  return { text: cutToWidth(item.name, count, room, measure), colour };
}

/** `name` + `tail`, the name shortened a character at a time with "…" until the line fits `room`. */
function cutToWidth(name: string, tail: string, room: number, measure: (text: string) => number): string {
  if (measure(`${name}${tail}`) <= room) return `${name}${tail}`;
  for (let kept = name.length - 1; kept > 1; kept--) {
    const cut = `${name.slice(0, kept).trimEnd()}${ELLIPSIS}${tail}`;
    if (measure(cut) <= room) return cut;
  }
  return `${name.slice(0, 1)}${ELLIPSIS}${tail}`;
}
