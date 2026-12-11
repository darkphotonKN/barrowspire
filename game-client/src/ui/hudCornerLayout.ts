/**
 * The corner row's geometry and words (FS-3EBCA §A R1, R2, R5; §C R13): the panel icons in the
 * bottom-right corner of every world, from the right edge leftward Menu, Inventory, Character,
 * Party, the Mailbox, the passive tree (FS-8RZ51 R32), the class book (FS-X2CMM R36) and the quest log
 * (FS-VHYYH R52), each the envelope's plate, the same places in every world. Phaser-free, so the
 * row is tested on its own; `HudCorner` and `MailboxEnvelope` draw into these rects.
 */

import { anchorAt, type Placement } from "@/render/viewport";
import { QUEST_LOG_KEY } from "./questLogKey";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CornerView {
  width: number;
  height: number;
}

export type CornerIcon = "menu" | "inventory" | "character" | "party" | "mail" | "tree" | "book" | "quests";

/**
 * The row from the right edge leftward (R1; the owner's row of five, 2026-11-12), the passive tree's
 * sixth at its left end (FS-8RZ51 R32), so none of the five moves, and the class book's seventh after
 * it (FS-X2CMM R36), so none of the six moves, and the quest log's eighth after it (FS-VHYYH R52), so none of
 * the seven moves.
 */
export const CORNER_ICONS: readonly CornerIcon[] = [
  "menu",
  "inventory",
  "character",
  "party",
  "mail",
  "tree",
  "book",
  "quests",
];

/**
 * A plate: the icon's press area (R2), 54 wide since FS-QHN87's round 2 drew the row closer (the
 * owner, 2026-11-13: 「icon距離可以稍微靠近一些」): 56 px from one icon's middle to the next.
 */
export const CORNER_ICON_W = 54;
export const CORNER_ICON_H = 46;
/** Between two plates: the plates still never overlap. */
export const CORNER_ICON_GAP = 2;
/** The row's distance from the view's right and bottom edges: the envelope's margin. */
export const CORNER_MARGIN = 16;
/** The gap between the row and what stands above it, the plates' gap before they drew closer. */
const CORNER_ROW_HEADROOM = 8;
/**
 * How far up from the view's bottom what stands above the row ends (R13, R14): the row's margin,
 * its height and the gap it keeps above it.
 */
export const CORNER_ROW_CLEARANCE =
  CORNER_MARGIN + CORNER_ICON_H + CORNER_ROW_HEADROOM;

/**
 * The controls badge's anchor (FS-84N1G R3; FS-Q18Q3 R42): the place and height the ability card stood at
 * above the corner row (FS-3EBCA R13; owner, "村莊以外會顯示右鍵的技能 就放在icon上方的位置"), its bottom-right corner
 * right-aligned with the row, the row's gap above it, 72 px tall. The card is gone (FS-Q18Q3 R34); the
 * badge keeps the rect it had over it, so these stay only as its anchor.
 */
const BADGE_ANCHOR: Placement = {
  anchor: "bottom-right",
  dx: -CORNER_MARGIN,
  dy: -CORNER_ROW_CLEARANCE,
};
const BADGE_ANCHOR_H = 72;

/**
 * The run's controls badge (FS-84N1G R3; the owner, 「幫我做一個徽章 放在 技能上方區塊」): a plate the corner
 * icons' size, where it stood over the ability card, its rect unchanged by the card's going (FS-Q18Q3 R42).
 */
export function controlsBadgeFrame(view: CornerView): Rect {
  const anchor = anchorAt(BADGE_ANCHOR, view);
  const bottom = anchor.y - BADGE_ANCHOR_H - CORNER_ROW_HEADROOM;
  return { x: anchor.x - CORNER_ICON_W, y: bottom - CORNER_ICON_H, width: CORNER_ICON_W, height: CORNER_ICON_H };
}

/** The controls badge's name and key under the pointer, as the corner row names its icons (FS-84N1G R7). */
export const CONTROLS_BADGE_LABEL = "Controls (H)";

/**
 * Every run button's height: the end row's WATCH, LEAVE and SETTLEMENT, the card's two and the spectate row's
 * (FS-TQZ5J § Change: Batch 6, R122, R124). The dead spectator's corner LEAVE, once placed here above the
 * row (R14), folded into the spectate row (FS-QPDKN § Change: The party death flow and the spectate
 * switcher, R158). The one constant.
 */
export const RUN_BUTTON_H = 38;

/** Each icon's name and key under the pointer (R5); the Mailbox has no key. */
export const CORNER_LABEL: Readonly<Record<CornerIcon, string>> = {
  menu: "Menu (Esc)",
  inventory: "Inventory (I)",
  character: "Character (C)",
  party: "Party (T)",
  mail: "Mailbox",
  tree: "Tree (P)",
  book: "Book (K)",
  quests: `Quest log (${QUEST_LOG_KEY.label})`,
};
/** The greyed Mailbox outside the town (R9). */
export const CORNER_LABEL_GREYED_MAIL = "Mailbox · town only";
/** The greyed Book in the town (FS-X2CMM R36, owner review 2026-12-06): its pages lie shut within the walls. */
export const CORNER_LABEL_GREYED_BOOK = "Book · shut in town";

/** The label's bottom stands this far over its plate, and at least this far inside the right edge. */
const LABEL_GAP = 6;
const LABEL_EDGE = 8;

/** Where `icon`'s plate stands in `view` (R2). */
export function cornerIconFrame(icon: CornerIcon, view: CornerView): Rect {
  const slot = CORNER_ICONS.indexOf(icon);
  const right = view.width - CORNER_MARGIN - slot * (CORNER_ICON_W + CORNER_ICON_GAP);
  return {
    x: right - CORNER_ICON_W,
    y: view.height - CORNER_MARGIN - CORNER_ICON_H,
    width: CORNER_ICON_W,
    height: CORNER_ICON_H,
  };
}

/**
 * The row's left edge in `view`: its leftmost plate's, whichever icon stands there, so what keeps
 * clear of the row on its left (FS-77DVN §A.2) never names one icon.
 */
export function cornerRowLeft(view: CornerView): number {
  return Math.min(...CORNER_ICONS.map((icon) => cornerIconFrame(icon, view).x));
}

/**
 * Where a label `width` wide stands over `plate` (R5): its centre x and its bottom, centred on the
 * plate but never nearer the view's right edge than `LABEL_EDGE`, nor starting left of the row's left
 * edge, so what keeps clear of the row on its left keeps clear of its labels too (FS-VHYYH R52: the
 * quest log's label at the row's left end, beside the ability bar at the narrowest width).
 */
export function cornerLabelAt(
  plate: Rect,
  width: number,
  view: CornerView,
): { x: number; bottom: number } {
  const centred = plate.x + plate.width / 2;
  return {
    x: Math.min(Math.max(centred, cornerRowLeft(view) + width / 2), view.width - LABEL_EDGE - width / 2),
    bottom: plate.y - LABEL_GAP,
  };
}
