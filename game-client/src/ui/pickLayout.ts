/**
 * Where the pick's pieces stand (FS-544VP §E R29): centred on the view, the windows' title band at its
 * top, the line under it, then a row per item (icon, name, Send at the right), as the wares panel's rows
 * stand (`waresLayout.ts`). Pure, so the layout is tested without a canvas.
 */

import { PANEL_TITLE_BAND, type FrameRect } from "./panelFrame";

export const PICK_PANEL_WIDTH = 400;
/** The line's band under the title, a row's pitch, the icon's side, Send's size, the side margin and the foot. */
const LINE_H = 26;
const ROW_H = 44;
const ICON = 30;
const SEND_W = 86;
const SEND_H = 26;
const SIDE = 20;
const FOOT = 12;

/** One item's row: its band (the tip's hover, left of Send), its icon's square, where its name starts, its Send. */
export interface PickRowLayout {
  band: FrameRect;
  icon: FrameRect;
  textX: number;
  send: FrameRect;
}

export interface PickLayout {
  panel: FrameRect;
  /** The line's centre, under the title. */
  line: { x: number; y: number };
  rows: PickRowLayout[];
}

/** The pick about `centre` for `count` items. */
export function pickLayout(centre: { x: number; y: number }, count: number): PickLayout {
  const height = PANEL_TITLE_BAND + LINE_H + count * ROW_H + FOOT;
  const panel = { x: centre.x - PICK_PANEL_WIDTH / 2, y: centre.y - height / 2, width: PICK_PANEL_WIDTH, height };
  const top = panel.y + PANEL_TITLE_BAND + LINE_H;
  const rows = Array.from({ length: count }, (_, i) => {
    const y = top + i * ROW_H;
    const send = { x: panel.x + panel.width - SIDE - SEND_W, y: y + (ROW_H - SEND_H) / 2, width: SEND_W, height: SEND_H };
    return {
      band: { x: panel.x + SIDE, y, width: send.x - 8 - (panel.x + SIDE), height: ROW_H },
      icon: { x: panel.x + SIDE, y: y + (ROW_H - ICON) / 2, width: ICON, height: ICON },
      textX: panel.x + SIDE + ICON + 12,
      send,
    };
  });
  return { panel, line: { x: centre.x, y: panel.y + PANEL_TITLE_BAND + LINE_H / 2 }, rows };
}
