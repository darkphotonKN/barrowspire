/**
 * Where the mailbox's pieces sit on the screen (FS-1GZGD R33, R36, R37; D11, D14): the envelope in
 * the corner row's Mailbox slot (§ Change C2), and the letter panel centred, the list left and the open
 * letter right, its Enclosed row under the body. Phaser-free, so the geometry is tested on its
 * own; `MailboxEnvelope` and `LetterPanel` draw into these rects.
 */

import { frameClose } from "./panelFrame";
import {
  CORNER_ICON_H,
  CORNER_ICON_W,
  CORNER_MARGIN,
  cornerIconFrame,
} from "./hudCornerLayout";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Screen {
  width: number;
  height: number;
}

/** The envelope's plate, and its distance from the screen's bottom edge: the corner row's. */
export const ENVELOPE_W = CORNER_ICON_W;
export const ENVELOPE_H = CORNER_ICON_H;
export const ENVELOPE_MARGIN = CORNER_MARGIN;

/** The envelope's plate: the corner row's Mailbox slot, its leftmost (FS-1GZGD § Change C2). */
export function envelopeFrame(screen: Screen): Rect {
  return cornerIconFrame("mail", screen);
}

export const PANEL_W = 840;
export const PANEL_H = 500;
const PAD = 20;
/** The header band: the panel's caption and its ×. */
const HEADER_H = 30;
const LIST_W = 260;
/** The gap between the list and the letter, a faint rule down its middle. */
const GUTTER = 28;
export const ROW_H = 46;
/** The letter's title, sender and dates over its body, then a rule. */
export const DETAIL_HEAD_H = 76;

/** The Enclosed row: its caption, bag-sized slots, and room under each for a gold amount. */
export const SLOT = 46;
const SLOT_GAP = 8;
const CAPTION_H = 18;
const AMOUNT_H = 18;
const ENCLOSED_GAP = 12;
/** The place the Take button takes at the right end of the Enclosed row (R39). */
export const TAKE_W = 112;
export const TAKE_H = 32;
/**
 * The Delete button (§Change: Delete letters L18): Take's height, a little narrower, left of Take
 * with a gap, or alone at the letter's foot where Take would stand.
 */
export const DELETE_W = 96;
const BUTTON_GAP = 8;
/** Room left of a refused Take's warning line for the row's "ENCLOSED" caption. */
const CAPTION_W = 100;
/** The Taken wax stamp's radius: a little under a slot, so it reads as pressed over them. */
const STAMP_R = 22;

export interface EnclosedFrame {
  caption: Rect;
  /** One per enclosure, in the letter's order, wrapping onto another row when they do not fit. */
  slots: Rect[];
  /** The Take button, at the right end of the first slot row (R39). */
  take: Rect;
  /** The Taken wax stamp, centred over the slots (A5). */
  stamp: { x: number; y: number; radius: number };
}

export interface LetterPanelFrame {
  panel: Rect;
  /** The caption band over the list. */
  header: Rect;
  close: Rect;
  list: Rect;
  /** As many list rows as fit, top to bottom. */
  rows: Rect[];
  /** The open letter's whole column; its head sits at the top of it. */
  detail: Rect;
  /** The body under the letter's head, scrolled within this rect. */
  body: Rect;
  /** Null on a letter without enclosures: no Enclosed row is drawn. */
  enclosed: EnclosedFrame | null;
  /**
   * The Delete button (§Change: Delete letters L18): left of Take on the Enclosed row, or at the
   * right end of the letter's foot on a letter without enclosures.
   */
  delete: Rect;
  /**
   * The open letter's warning line, right-aligned (a refused Take's or Delete's, R39, L19, L22):
   * the Enclosed row's caption row, over the buttons; on a letter without enclosures, left of
   * Delete on its row.
   */
  warning: Rect;
}

export function letterPanelFrame(
  screen: Screen,
  enclosures: number,
): LetterPanelFrame {
  const panel: Rect = {
    x: (screen.width - PANEL_W) / 2,
    y: (screen.height - PANEL_H) / 2,
    width: PANEL_W,
    height: PANEL_H,
  };
  const top = panel.y + PAD;
  const header: Rect = {
    x: panel.x + PAD,
    y: top,
    width: PANEL_W - PAD * 2,
    height: HEADER_H,
  };
  // the shared frame's ×, every window's place for it (FS-1GZGD § Change C5; owner 2026-11-12:
  // "mailbox的x關閉按鈕好像位置跟其他的不太一樣")
  const close: Rect = frameClose(panel);
  const contentY = top + HEADER_H + 8;
  const contentH = panel.y + PANEL_H - PAD - contentY;
  const list: Rect = {
    x: panel.x + PAD,
    y: contentY,
    width: LIST_W,
    height: contentH,
  };
  const rows: Rect[] = [];
  for (let y = list.y; y + ROW_H <= list.y + list.height; y += ROW_H)
    rows.push({ x: list.x, y, width: list.width, height: ROW_H });

  const detailX = list.x + LIST_W + GUTTER;
  const detail: Rect = {
    x: detailX,
    y: contentY,
    width: panel.x + PANEL_W - PAD - detailX,
    height: contentH,
  };
  const enclosed = enclosures > 0 ? enclosedFrame(detail, enclosures) : null;
  const { delete: del, warning } = enclosed
    ? {
        delete: {
          x: enclosed.take.x - BUTTON_GAP - DELETE_W,
          y: enclosed.take.y,
          width: DELETE_W,
          height: TAKE_H,
        },
        warning: {
          x: detail.x + CAPTION_W,
          y: enclosed.caption.y,
          width: detail.width - CAPTION_W,
          height: CAPTION_H,
        },
      }
    : footFrame(detail);
  const bodyY = detail.y + DETAIL_HEAD_H;
  const bodyBottom = enclosed
    ? enclosed.caption.y - ENCLOSED_GAP
    : del.y - ENCLOSED_GAP;
  const body: Rect = {
    x: detail.x,
    y: bodyY,
    width: detail.width,
    height: bodyBottom - bodyY,
  };

  return {
    panel,
    header,
    close,
    list,
    rows,
    detail,
    body,
    enclosed,
    delete: del,
    warning,
  };
}

/** A letter without enclosures: Delete at the foot's right end, its warning line left of it. */
function footFrame(detail: Rect): { delete: Rect; warning: Rect } {
  const del: Rect = {
    x: detail.x + detail.width - DELETE_W,
    y: detail.y + detail.height - TAKE_H,
    width: DELETE_W,
    height: TAKE_H,
  };
  const warning: Rect = {
    x: detail.x,
    y: del.y + (TAKE_H - CAPTION_H) / 2,
    width: detail.width - DELETE_W - BUTTON_GAP,
    height: CAPTION_H,
  };
  return { delete: del, warning };
}

/** The Enclosed row at the foot of the letter: slots left, Delete's and Take's places right. */
function enclosedFrame(detail: Rect, count: number): EnclosedFrame {
  const room = detail.width - TAKE_W - BUTTON_GAP - DELETE_W - SLOT_GAP * 2;
  const perRow = Math.max(1, Math.floor((room + SLOT_GAP) / (SLOT + SLOT_GAP)));
  const rowCount = Math.ceil(count / perRow);
  const rowH = SLOT + AMOUNT_H;
  const bottom = detail.y + detail.height;
  const slotsTop = bottom - rowCount * rowH;
  const caption: Rect = {
    x: detail.x,
    y: slotsTop - CAPTION_H,
    width: detail.width,
    height: CAPTION_H,
  };
  const slots: Rect[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % perRow;
    const row = Math.floor(i / perRow);
    slots.push({
      x: detail.x + col * (SLOT + SLOT_GAP),
      y: slotsTop + row * rowH,
      width: SLOT,
      height: SLOT,
    });
  }
  const take: Rect = {
    x: detail.x + detail.width - TAKE_W,
    y: slotsTop + (SLOT - TAKE_H) / 2,
    width: TAKE_W,
    height: TAKE_H,
  };
  const cols = Math.min(count, perRow);
  const stamp = {
    x: detail.x + (cols * (SLOT + SLOT_GAP) - SLOT_GAP) / 2,
    y: slotsTop + ((rowCount - 1) * rowH + SLOT) / 2,
    radius: STAMP_R,
  };
  return { caption, slots, take, stamp };
}

/** Which letters the list shows: `visible` rows from `offset`, kept inside the list. */
export function listWindow(
  letters: number,
  offset: number,
  visible: number,
): { first: number; count: number } {
  const first = Math.min(Math.max(0, offset), Math.max(0, letters - visible));
  return { first, count: Math.min(visible, letters - first) };
}

/** The list's offset after one wheel step (`step` is +1 down, -1 up), never past either end. */
export function scrolledList(
  offset: number,
  step: number,
  letters: number,
  visible: number,
): number {
  return listWindow(letters, offset + step, visible).first;
}

/** The body's scrollbar: its drawn width, the grab margin either side, its shortest thumb, and the
 * gap kept between the wrapped body text and the bar (asked 2026-11-04, after the chat's). */
export const BODY_SCROLL_W = 4;
export const BODY_SCROLL_GRAB = 6;
export const BODY_SCROLL_THUMB_MIN = 16;
export const BODY_SCROLL_GAP = 12;

/** The scrollbar's track, down the body's right edge for the body's full height. */
export function bodyScrollTrack(body: Rect): Rect {
  return {
    x: body.x + body.width - BODY_SCROLL_W,
    y: body.y,
    width: BODY_SCROLL_W,
    height: body.height,
  };
}

/**
 * The thumb for a body `content` px tall seen through a `view` px window scrolled `scroll` px
 * down, or null while it all fits. Its length is the share in view.
 */
export function bodyScrollThumb(
  track: Rect,
  content: number,
  scroll: number,
  view: number,
): Rect | null {
  if (content <= view) return null;
  const height = Math.max(
    BODY_SCROLL_THUMB_MIN,
    (track.height * view) / content,
  );
  const max = content - view;
  const at = Math.min(max, Math.max(0, scroll)) / max;
  return {
    x: track.x,
    y: track.y + (track.height - height) * at,
    width: track.width,
    height,
  };
}

/** The scroll that puts a `thumbHeight` thumb's top at `thumbTop`, clamped to the body's ends. */
export function bodyScrollAt(
  track: Rect,
  content: number,
  view: number,
  thumbHeight: number,
  thumbTop: number,
): number {
  const room = track.height - thumbHeight;
  if (room <= 0 || content <= view) return 0;
  const at = Math.min(1, Math.max(0, (thumbTop - track.y) / room));
  return at * (content - view);
}
