/**
 * Where the quest log stands (FS-VHYYH §G R48, R49): a window at the view's centre, above the corner row,
 * no taller than the view leaves it: its title band and held / cap line at the top, its quests flowed
 * down the body a page at a time, and its foot with the page turn and a refused abandon's words.
 * Phaser-free, so the frame is tested on its own; `QuestLogPanel` draws into it.
 */

import { CORNER_ROW_CLEARANCE, type CornerView, type Rect } from "./hudCornerLayout";
import { PANEL_TITLE_BAND } from "./panelFrame";

export const QUEST_LOG_W = 460;
/** The tallest the log stands, where the view has room. */
export const QUEST_LOG_MAX_H = 560;
/** The least margin it keeps from the view's top. */
const TOP_MARGIN = 16;
/** Its inner padding at the sides. */
export const QUEST_LOG_PAD = 20;
/** The held / cap line under the title band, and the gap under it before the quests. */
const HELD_H = 18;
const BODY_GAP = 8;
/** The foot: the page turn and a refused abandon's words. */
const FOOT_H = 34;
/** Between two quests: the rule between them stands in the middle of it. */
export const QUEST_GAP = 14;

/** The page turn's two marks and the page count between them, in the foot's right. */
const TURN_W = 24;
const TURN_H = 22;
const PAGE_W = 48;

export interface QuestLogFrame {
  panel: Rect;
  /** The held / cap line: its right end and its middle. */
  held: { x: number; y: number };
  /** Where the quests are flowed: its top, its left and width, and how tall a page may be. */
  body: Rect;
  /** The foot's words, left; and the page turn, right. */
  foot: { x: number; y: number; width: number };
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
  const bodyTop = y + PANEL_TITLE_BAND + HELD_H + BODY_GAP;
  const footTop = y + height - FOOT_H;
  const footMid = footTop + FOOT_H / 2 - 4;
  const right = x + QUEST_LOG_W - QUEST_LOG_PAD;
  return {
    panel,
    held: { x: right, y: y + PANEL_TITLE_BAND + HELD_H / 2 },
    body: { x: x + QUEST_LOG_PAD, y: bodyTop, width: QUEST_LOG_W - 2 * QUEST_LOG_PAD, height: footTop - bodyTop },
    foot: { x: x + QUEST_LOG_PAD, y: footMid, width: QUEST_LOG_W - 2 * QUEST_LOG_PAD - 2 * TURN_W - PAGE_W - 8 },
    next: { x: right - TURN_W, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
    page: { x: right - TURN_W - PAGE_W / 2, y: footMid },
    previous: { x: right - TURN_W - PAGE_W - TURN_W, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
  };
}
