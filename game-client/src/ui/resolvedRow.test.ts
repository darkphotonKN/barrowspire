import { describe, expect, it } from "vitest";

import { CHAT_WINDOW_MARGIN, CHAT_WINDOW_W, CHAT_WINDOW_X, chatPickerList, chatWindowFrame } from "./chatWindowLayout";
import { CORNER_ICONS, CORNER_LABEL, CORNER_LABEL_GREYED_MAIL, RUN_BUTTON_H, cornerIconFrame, cornerLabelAt } from "./hudCornerLayout";
import { rectsMeet } from "./partyPanelLayout";
import { xpBarFrame } from "./xpBarLayout";
import {
  buttonWidth,
  resolvedRow,
  resolvedRowY,
  rowLefts,
  rowSpan,
  spectateRowY,
  switcherRect,
  type RowButton,
} from "./resolvedRow";

// FS-QPDKN req 3 (amended) and FS-GV8WN R21, R25: the buttons along the bottom centre of a
// resolved player's screen.

describe("resolvedRow", () => {
  it.each([
    [{ canWatch: false, canLeave: false, hasRecord: false }, []],
    [{ canWatch: true, canLeave: false, hasRecord: false }, ["watch"]],
    [{ canWatch: false, canLeave: false, hasRecord: true }, ["settlement"]],
    [
      { canWatch: true, canLeave: false, hasRecord: true },
      ["watch", "settlement"],
    ],
    // R25: an escaped player's Leave stands beside Watch, and alone with no teammate to watch
    [{ canWatch: true, canLeave: true, hasRecord: false }, ["watch", "leave"]],
    [{ canWatch: false, canLeave: true, hasRecord: false }, ["leave"]],
    [
      { canWatch: false, canLeave: true, hasRecord: true },
      ["leave", "settlement"],
    ],
    [
      { canWatch: true, canLeave: true, hasRecord: true },
      ["watch", "leave", "settlement"],
    ],
  ] as const)("should give %o the buttons %o, in that order", (state, row) => {
    expect(resolvedRow({ ...state, fell: false, watching: false })).toEqual(row);
  });

  // FS-QPDKN § Change: The party death flow and the spectate switcher, R151, R154: a fallen player's record
  // comes first, then their card; no row until they watch
  it.each([
    [{ hasRecord: false, watching: false }, []],
    [{ hasRecord: true, watching: false }, []],
    // the corner LEAVE folds into the spectate row (R158)
    [{ hasRecord: false, watching: true }, ["leave"]],
    [{ hasRecord: true, watching: true }, ["leave", "settlement"]],
  ] as const)("should give a fallen player %o the buttons %o", (state, row) => {
    expect(resolvedRow({ canWatch: false, canLeave: false, fell: true, ...state })).toEqual(row);
  });
});


/** The labels' widths as Phaser measures them in the game's EB Garamond, 13 px bold, letter-spaced 1 (R122). */
const LABEL = { watch: 56, leave: 46, settlement: 96 } as const;
const W = { watch: buttonWidth(LABEL.watch), leave: buttonWidth(LABEL.leave), settlement: buttonWidth(LABEL.settlement) };

/** Each set of buttons the row can hold, in its order, from `resolvedRow`. */
const ROWS: RowButton[][] = [
  ["watch"],
  ["leave"],
  ["settlement"],
  ["watch", "leave"],
  ["leave", "settlement"],
  ["watch", "settlement"],
  ["watch", "leave", "settlement"],
];

/** The row's buttons as x spans, at a logical width (720 tall). */
const spans = (names: RowButton[], width: number) => {
  const widths = names.map((n) => W[n]);
  const lefts = rowLefts(widths, { width });
  return lefts.map((left, i) => [left, left + widths[i]]);
};

describe("rowLefts (FS-TQZ5J § Change: Batch 6, R123: layout B)", () => {
  it("should never meet the open chat window or its open list, nor the XP bar, at any logical width from 1080 to 1280 (R123, R136; FS-77DVN)", () => {
    const bottom = 720 - CHAT_WINDOW_MARGIN;
    const open = chatWindowFrame(CHAT_WINDOW_X, bottom);
    const folded = chatWindowFrame(CHAT_WINDOW_X, bottom, true);
    const chat = [open.panel, chatPickerList(open).box, folded.panel, chatPickerList(folded).box];
    const y = resolvedRowY({ height: 720 });
    for (let width = 1080; width <= 1280; width++) {
      for (const names of ROWS) {
        // and the XP bar along the bottom middle (FS-77DVN §A; merge with main, 2026-11-14)
        const xp = xpBarFrame({ width, height: 720 }).piece;
        for (const [left, right] of spans(names, width)) {
          const button = { x: left, y: y - RUN_BUTTON_H / 2, width: right - left, height: RUN_BUTTON_H };
          for (const piece of [...chat, xp]) expect(rectsMeet(button, piece), `${names} at ${width}`).toBe(false);
          // 12 clear of the window's right edge, whole px
          expect(left).toBeGreaterThanOrEqual(CHAT_WINDOW_X + CHAT_WINDOW_W + 12);
          expect(Number.isInteger(left)).toBe(true);
        }
      }
    }
  });

});


// FS-QPDKN § Change: The party death flow and the spectate switcher, R158, R159, R167: the spectate row, LEAVE
// and SETTLEMENT, their bottom 70 above the view's; the switcher 8 over it, centred on it, never under 418
describe("the spectate row and the switcher (FS-QPDKN § Change: The party death flow and the spectate switcher)", () => {
  const SPECTATE_ROWS: RowButton[][] = [["leave"], ["leave", "settlement"]];
  const row = (names: RowButton[], width: number) => {
    const widths = names.map((n) => W[n]);
    const lefts = rowLefts(widths, { width });
    return { widths, lefts, span: rowSpan(lefts, widths) };
  };
  const view = (width: number) => ({ width, height: 720 });

  it("should meet neither the open chat window nor its list, nor the corner row or its labels, nor the XP bar, at every width 1080–1280", () => {
    const bottom = 720 - CHAT_WINDOW_MARGIN;
    const open = chatWindowFrame(CHAT_WINDOW_X, bottom);
    const folded = chatWindowFrame(CHAT_WINDOW_X, bottom, true);
    const chat = [open.panel, chatPickerList(open).box, folded.panel, chatPickerList(folded).box];
    const y = spectateRowY({ height: 720 }) - RUN_BUTTON_H / 2;
    // each icon's hover label at a generous 8 px a letter, 12 px words with 3 px padding (cornerLabel.ts):
    // "Mailbox · town only" (about 126 measured) reads 158; the passive tree's sixth icon, the row's left end
    // since FS-8RZ51 R32, reads its own "Tree (P)", not the widest label
    const labelW = (icon: (typeof CORNER_ICONS)[number]) => (icon === "mail" ? CORNER_LABEL_GREYED_MAIL : CORNER_LABEL[icon]).length * 8 + 6;
    const LABEL_H = 22;
    for (let width = 1080; width <= 1280; width++) {
      const v = view(width);
      const plates = CORNER_ICONS.map((icon) => cornerIconFrame(icon, v));
      // the quest log's label (FS-VHYYH R52, the row's left end) is left out: below 1172 it stands over the
      // spectate row's right end while the pointer is on its icon, drawn over it by the UI scene; its plate is in
      const labels = CORNER_ICONS.flatMap((icon, i) => {
        if (icon === "quests") return [];
        const w = labelW(icon);
        const at = cornerLabelAt(plates[i], w, v);
        return [{ x: at.x - w / 2, y: at.bottom - LABEL_H, width: w, height: LABEL_H }];
      });
      // and the XP bar along the bottom middle (FS-77DVN §A; merge with main, 2026-11-14)
      const others = [...chat, ...plates, ...labels, xpBarFrame(v).piece];
      for (const names of SPECTATE_ROWS) {
        const r = row(names, width);
        const buttons = r.lefts.map((left, i) => ({ x: left, y, width: r.widths[i], height: RUN_BUTTON_H }));
        for (const labelWidth of [60, 100, 160, 240]) {
          const sw = switcherRect(labelWidth, r.span, v);
          for (const piece of [...buttons, sw]) {
            for (const other of others) expect(rectsMeet(piece, other), `${names} at ${width}`).toBe(false);
            expect(piece.x).toBeGreaterThanOrEqual(CHAT_WINDOW_X + CHAT_WINDOW_W + 12);
            expect(Number.isInteger(piece.x)).toBe(true);
          }
          for (const button of buttons) expect(rectsMeet(sw, button)).toBe(false);
        }
      }
    }
  });
});
