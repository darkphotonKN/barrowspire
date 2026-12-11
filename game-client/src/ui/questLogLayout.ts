/**
 * Where the quest log stands (FS-VHYYH §G R48, R49): a window at the view's centre, above the corner row,
 * no taller than the view leaves it. Its title band across the top; under it, two panes with a rule between
 * them (owner, 2026-12-11): on the left the held / cap line and the list of quest titles, a row each, paged
 * at its foot; on the right the chosen quest's pane, scrolled by the wheel when the quest runs longer than
 * it, its scroll mark down its right edge; and the foot under that pane, where a refused abandon's words
 * stand. Phaser-free, so the frame is tested on its own; `QuestLogPanel` draws into it.
 */

import { CORNER_ROW_CLEARANCE, type CornerView, type Rect } from "./hudCornerLayout";
import { BODY_SCROLL_GAP, BODY_SCROLL_W, bodyScrollTrack } from "./letterPanelLayout";
import { PANEL_TITLE_BAND } from "./panelFrame";

/** Wide enough for the list and a readable pane beside it; inside the narrowest logical view (1080). */
export const QUEST_LOG_W = 720;
/** The tallest the log stands, where the view has room. */
export const QUEST_LOG_MAX_H = 560;
/** The least margin it keeps from the view's top. */
const TOP_MARGIN = 16;
/** Its inner padding at the sides. */
export const QUEST_LOG_PAD = 20;
/** The list pane's width, and the gap either side of the rule between the panes. */
export const QUEST_LIST_W = 220;
const RULE_GAP = 14;
/** One title's row in the list. */
export const QUEST_ROW_H = 26;
/** The held / cap line under the title band, and the gap under it before the titles. */
const HELD_H = 18;
const BODY_GAP = 8;
/** The pane's top under the title band. */
const DETAIL_GAP = 6;
/** The foot: the page turn and a refused abandon's words. */
const FOOT_H = 34;
/** Px the pane moves a wheel notch, as the letter panel's body and the settlement record. */
export const DETAIL_STEP = 24;
/** The width the pane's words wrap at: short of its scroll mark. */
export const detailWrap = (detail: Rect) => detail.width - BODY_SCROLL_W - BODY_SCROLL_GAP;

/** The page turn's two marks and the page count between them, in the list's foot, right. */
const TURN_W = 24;
const TURN_H = 22;
const PAGE_W = 48;

export interface QuestLogFrame {
  panel: Rect;
  /** The held / cap line: its right end and its middle. */
  held: { x: number; y: number };
  /** The list pane, and each title's row down it. */
  list: Rect;
  rows: Rect[];
  /** The rule between the panes. */
  rule: { x: number; top: number; bottom: number };
  /** The chosen quest's pane: what scrolls within it is clipped to it. */
  detail: Rect;
  /** Its scroll mark's track, down the pane's right edge. */
  track: Rect;
  /** The foot's words, under the pane. */
  foot: { x: number; y: number; width: number };
  /** The list's page turn. */
  previous: Rect;
  page: { x: number; y: number };
  next: Rect;
}

/** The log's frame in `view` (logical units). */
export function questLogFrame(view: CornerView): QuestLogFrame {
  const room = view.height - TOP_MARGIN - CORNER_ROW_CLEARANCE;
  const height = Math.max(240, Math.min(QUEST_LOG_MAX_H, room));
  const x = Math.round(view.width / 2 - QUEST_LOG_W / 2);
  const y = Math.round(Math.max(TOP_MARGIN, TOP_MARGIN + (room - height) / 2));
  const panel = { x, y, width: QUEST_LOG_W, height };
  const bandBottom = y + PANEL_TITLE_BAND;
  const listTop = bandBottom + HELD_H + BODY_GAP;
  const footTop = y + height - FOOT_H;
  const footMid = footTop + FOOT_H / 2 - 4;
  const listX = x + QUEST_LOG_PAD;
  const listRight = listX + QUEST_LIST_W;
  const ruleX = listRight + RULE_GAP;
  const detailX = ruleX + RULE_GAP;
  const detailTop = bandBottom + DETAIL_GAP;
  const list = { x: listX, y: listTop, width: QUEST_LIST_W, height: footTop - listTop };
  const detail = { x: detailX, y: detailTop, width: x + QUEST_LOG_W - QUEST_LOG_PAD - detailX, height: footTop - detailTop };
  const rows = Array.from({ length: Math.floor(list.height / QUEST_ROW_H) }, (_, i) => ({
    x: listX,
    y: listTop + i * QUEST_ROW_H,
    width: QUEST_LIST_W,
    height: QUEST_ROW_H,
  }));
  return {
    panel,
    held: { x: listRight, y: bandBottom + HELD_H / 2 },
    list,
    rows,
    rule: { x: ruleX, top: bandBottom + DETAIL_GAP, bottom: y + height - 12 },
    detail,
    track: bodyScrollTrack(detail),
    foot: { x: detailX, y: footMid, width: detail.width },
    next: { x: listRight - TURN_W, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
    page: { x: listRight - TURN_W - PAGE_W / 2, y: footMid },
    previous: { x: listRight - TURN_W - PAGE_W - TURN_W, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
  };
}

/** The pane's scroll: `offset` px down a quest `content` px tall seen through a `view` px pane, kept to its ends. */
export function detailScroll(offset: number, content: number, view: number): number {
  return Math.min(Math.max(0, content - view), Math.max(0, offset));
}
