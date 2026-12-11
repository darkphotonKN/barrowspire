import { describe, expect, it } from "vitest";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import { CORNER_ICONS, CORNER_ROW_CLEARANCE, cornerIconFrame, type Rect } from "./hudCornerLayout";
import { NOTICES_PER_PAGE, NOTICE_BOARD_MAX_H, NOTICE_BOARD_W, noticeBoardFrame, paperIn } from "./noticeBoardLayout";

// FS-S7HGK §Change: The notice board window W6, W7, W9, W10: the window in the middle of the screen, the tabs and
// countdown at its top, the wooden board with six notices and a page turn at its foot, the details pane on its right.

const VIEWS = [
  { width: LOGICAL_MIN_WIDTH, height: LOGICAL_HEIGHT },
  { width: LOGICAL_MAX_WIDTH, height: LOGICAL_HEIGHT },
  { width: 1024, height: 600 },
];

const within = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const meets = (a: Rect, b: Rect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

describe("noticeBoardFrame (FS-S7HGK W6, W9, W10)", () => {
  it.each(VIEWS)("should stand centred and inside the view, clear of the corner row, at $width x $height", (view) => {
    const { panel } = noticeBoardFrame(view);
    expect(panel.x + panel.width / 2).toBeCloseTo(view.width / 2, 0);
    expect(panel.width).toBe(NOTICE_BOARD_W);
    expect(panel.height).toBeLessThanOrEqual(NOTICE_BOARD_MAX_H);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    if (view.height === LOGICAL_HEIGHT) {
      expect(panel.x).toBeGreaterThanOrEqual(0);
      expect(panel.y + panel.height).toBeLessThanOrEqual(view.height - CORNER_ROW_CLEARANCE);
      for (const icon of CORNER_ICONS) expect(meets(cornerIconFrame(icon, view), panel), icon).toBe(false);
    }
  });

  it.each(VIEWS)("should hold six notice cells on the board, none meeting another, at $width x $height", (view) => {
    const { panel, board, cells, pane } = noticeBoardFrame(view);
    expect(cells).toHaveLength(NOTICES_PER_PAGE);
    expect(NOTICES_PER_PAGE).toBeGreaterThanOrEqual(6);
    expect(within(board, panel)).toBe(true);
    for (const cell of cells) expect(within(cell, board)).toBe(true);
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) expect(meets(cells[i], cells[j])).toBe(false);
    // page order: left to right, then down
    expect(cells[0].x).toBeLessThan(cells[1].x);
    expect(cells[3].y).toBeGreaterThan(cells[0].y);
    expect(within(pane, panel)).toBe(true);
    expect(pane.x).toBeGreaterThan(board.x + board.width);
  });

  it.each(VIEWS)("should stand the tabs and countdown over the board, and the page turn at its foot under the notices, at $width x $height", (view) => {
    const { board, tabs, countdown, cells, previous, next, page } = noticeBoardFrame(view);
    expect(tabs.y + tabs.height).toBeLessThanOrEqual(board.y);
    expect(countdown.y).toBeLessThan(board.y);
    expect(countdown.x).toBeGreaterThan(tabs.x);
    expect(within(previous, board) && within(next, board)).toBe(true);
    expect(previous.x).toBeLessThan(page.x);
    expect(next.x).toBeGreaterThan(page.x);
    for (const cell of cells) expect(previous.y).toBeGreaterThanOrEqual(cell.y + cell.height);
  });
});

describe("the details pane's parts (FS-S7HGK W14, W15)", () => {
  it.each(VIEWS)("should stand the scrolled details over the action and the refusal's words, all in the pane, at $width x $height", (view) => {
    const { pane, details, track, action, refusal } = noticeBoardFrame(view);
    expect(within(details, pane)).toBe(true);
    expect(within(action, pane)).toBe(true);
    expect(within(track, details)).toBe(true);
    expect(track.x + track.width).toBe(details.x + details.width);
    // the action under the details, the refusal's words under the action, inside the pane
    expect(action.y).toBeGreaterThanOrEqual(details.y + details.height);
    expect(refusal.y).toBeGreaterThanOrEqual(action.y + action.height);
    expect(refusal.y + 28).toBeLessThanOrEqual(pane.y + pane.height);
    expect(refusal.width).toBeLessThanOrEqual(pane.width);
    expect(details.height).toBeGreaterThan(260);
  });
});

describe("paperIn (FS-S7HGK W7)", () => {
  it("should centre a paper in its cell, inside it with room for its tilt", () => {
    const { cells } = noticeBoardFrame({ width: LOGICAL_MIN_WIDTH, height: LOGICAL_HEIGHT });
    for (const cell of cells) {
      const paper = paperIn(cell);
      expect(within(paper, cell)).toBe(true);
      expect(paper.x + paper.width / 2).toBeCloseTo(cell.x + cell.width / 2, 5);
      expect(paper.width).toBeGreaterThan(120);
      expect(paper.height).toBeGreaterThan(140);
    }
  });
});
