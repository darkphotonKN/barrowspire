/**
 * Where the notice board window stands (FS-S7HGK §Change: The notice board window, W6, W7, W9, W10, W13): a
 * window at the view's centre, above the corner row, no taller than the view leaves it. Its title band
 * across the top; under it the Daily and Weekly tabs with the countdown beside them (W9); under them, on the
 * left, the wooden board with six notices on it, three across and two down, and the page turn at its foot
 * (W10); on the right, the details pane (W13, W14): its details, scrolled under the wheel past its height, with
 * their scroll mark down its right edge, and under them, fixed, the action and a refusal's words (W15). Phaser-free, so the frame is tested on its own;
 * `NoticeBoardPanel` draws into it.
 */

import { CORNER_ROW_CLEARANCE, type CornerView, type Rect } from "./hudCornerLayout";
import { bodyScrollTrack } from "./letterPanelLayout";
import { PANEL_TITLE_BAND } from "./panelFrame";

/** Wide enough for three notices across and a readable pane beside them; inside the narrowest logical view (1080). */
export const NOTICE_BOARD_W = 940;
/** The tallest the window stands, where the view has room. */
export const NOTICE_BOARD_MAX_H = 600;
/** The least it stands, in a short view. */
const MIN_H = 420;
/** The least margin it keeps from the view's top. */
const TOP_MARGIN = 16;
/** Its inner padding at the sides and the foot. */
const PAD = 20;
const FOOT_PAD = 16;
/** The tabs' band under the title band, and the gap under it before the board. */
export const NOTICE_TAB_H = 26;
const TAB_GAP = 6;
/** The wooden board's width; the pane takes what is left. */
export const NOTICE_BOARD_WOOD_W = 580;
/** Between the board and the pane. */
const PANE_GAP = 18;
/** The notices on one page: three across, two down (W10: at least six on the board at once). */
export const NOTICE_COLUMNS = 3;
export const NOTICE_ROWS = 2;
export const NOTICES_PER_PAGE = NOTICE_COLUMNS * NOTICE_ROWS;
/** The board's inset round its notices, and the gap between two cells. */
const BOARD_INSET = 16;
const CELL_GAP = 14;
/** The board's foot, where the page turn stands. */
const FOOT_H = 30;
/** The page turn's two marks and the page count between them. */
const TURN_W = 24;
const TURN_H = 22;
const PAGE_W = 48;
/** The most a paper stands in its cell, and the room it keeps from the cell's edges for its tilt. */
const PAPER_MAX = { width: 168, height: 180 };
const PAPER_MARGIN = { x: 10, y: 12 };
/** The pane's foot under its details: the action, and room for two lines of a refusal's words under it. */
const PANE_FOOT_H = 70;
const ACTION_W = 96;
const ACTION_H = 24;
const ACTION_GAP = 10;
const REFUSAL_GAP = 6;

export interface NoticeBoardFrame {
  panel: Rect;
  /** The tabs' row: its left, its top and its height. */
  tabs: { x: number; y: number; height: number };
  /** The countdown beside the tabs: its right end and its middle. */
  countdown: { x: number; y: number };
  /** The wooden board. */
  board: Rect;
  /** A notice's cell on the board, page order: left to right, then down. */
  cells: Rect[];
  /** The empty tab's faint line: the middle of the board's notices. */
  empty: { x: number; y: number };
  /** The page turn at the board's foot. */
  previous: Rect;
  page: { x: number; y: number };
  next: Rect;
  /** The details pane, right of the board. */
  pane: Rect;
  /** The pane's details, scrolled under the wheel past their height (W14), and their scroll mark's track down its right edge. */
  details: Rect;
  track: Rect;
  /** Accept or Turn in, under the details (W15). */
  action: Rect;
  /** A refusal's words under the action: their left, top and the width they wrap at (W15). */
  refusal: { x: number; y: number; width: number };
}

/** The window's frame in `view` (logical units). */
export function noticeBoardFrame(view: CornerView): NoticeBoardFrame {
  const room = view.height - TOP_MARGIN - CORNER_ROW_CLEARANCE;
  const height = Math.max(MIN_H, Math.min(NOTICE_BOARD_MAX_H, room));
  const x = Math.round(view.width / 2 - NOTICE_BOARD_W / 2);
  const y = Math.round(Math.max(TOP_MARGIN, TOP_MARGIN + (room - height) / 2));
  const panel = { x, y, width: NOTICE_BOARD_W, height };
  const tabTop = y + PANEL_TITLE_BAND;
  const boardTop = tabTop + NOTICE_TAB_H + TAB_GAP;
  const bottom = y + height - FOOT_PAD;
  const board = { x: x + PAD, y: boardTop, width: NOTICE_BOARD_WOOD_W, height: bottom - boardTop };
  const area = {
    x: board.x + BOARD_INSET,
    y: board.y + BOARD_INSET,
    width: board.width - 2 * BOARD_INSET,
    height: board.height - BOARD_INSET - FOOT_H,
  };
  const cellW = (area.width - (NOTICE_COLUMNS - 1) * CELL_GAP) / NOTICE_COLUMNS;
  const cellH = (area.height - (NOTICE_ROWS - 1) * CELL_GAP) / NOTICE_ROWS;
  const cells = Array.from({ length: NOTICES_PER_PAGE }, (_, i) => ({
    x: Math.round(area.x + (i % NOTICE_COLUMNS) * (cellW + CELL_GAP)),
    y: Math.round(area.y + Math.floor(i / NOTICE_COLUMNS) * (cellH + CELL_GAP)),
    width: Math.floor(cellW),
    height: Math.floor(cellH),
  }));
  const footMid = board.y + board.height - FOOT_H / 2;
  const middle = board.x + board.width / 2;
  const paneX = board.x + board.width + PANE_GAP;
  const pane = { x: paneX, y: tabTop, width: x + NOTICE_BOARD_W - PAD - paneX, height: bottom - tabTop };
  const details = { ...pane, height: pane.height - PANE_FOOT_H };
  const action = { x: pane.x, y: details.y + details.height + ACTION_GAP, width: ACTION_W, height: ACTION_H };
  return {
    panel,
    tabs: { x: board.x, y: tabTop, height: NOTICE_TAB_H },
    countdown: { x: board.x + board.width, y: tabTop + NOTICE_TAB_H / 2 },
    board,
    cells,
    empty: { x: middle, y: area.y + area.height / 2 },
    previous: { x: middle - PAGE_W / 2 - TURN_W, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
    page: { x: middle, y: footMid },
    next: { x: middle + PAGE_W / 2, y: footMid - TURN_H / 2, width: TURN_W, height: TURN_H },
    pane,
    details,
    track: bodyScrollTrack(details),
    action,
    refusal: { x: pane.x, y: action.y + action.height + REFUSAL_GAP, width: pane.width },
  };
}

/** A notice's paper in its cell: as large as the cell allows short of its margins, at most the paper's own size, centred. */
export function paperIn(cell: Rect): Rect {
  const width = Math.min(PAPER_MAX.width, cell.width - 2 * PAPER_MARGIN.x);
  const height = Math.min(PAPER_MAX.height, cell.height - 2 * PAPER_MARGIN.y);
  return { x: cell.x + (cell.width - width) / 2, y: cell.y + (cell.height - height) / 2, width, height };
}
