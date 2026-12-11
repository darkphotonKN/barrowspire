import { describe, expect, it } from "vitest";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import { CORNER_ICONS, CORNER_ROW_CLEARANCE, cornerIconFrame, type Rect } from "./hudCornerLayout";
import { QUEST_LOG_MAX_H, QUEST_LOG_W, detailScroll, questLogFrame } from "./questLogLayout";

// FS-VHYYH §G R48, R49 (I-VHYYH-13; owner 2026-12-11): the quest log's frame, at the view's centre above the
// corner row: the list of titles on the left, the chosen quest's pane on the right, a rule between them.

const VIEWS = [
  { width: LOGICAL_MIN_WIDTH, height: LOGICAL_HEIGHT },
  { width: LOGICAL_MAX_WIDTH, height: LOGICAL_HEIGHT },
  { width: 1024, height: 600 },
];

const within = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

describe("questLogFrame (FS-VHYYH R48)", () => {
  it.each(VIEWS)("should stand centred and inside the view, clear of the corner row, at $width x $height", (view) => {
    const { panel, next, previous } = questLogFrame(view);
    expect(panel.x + panel.width / 2).toBeCloseTo(view.width / 2, 0);
    expect(panel.width).toBe(QUEST_LOG_W);
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.height).toBeLessThanOrEqual(QUEST_LOG_MAX_H);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(view.height - CORNER_ROW_CLEARANCE);
    for (const icon of CORNER_ICONS) {
      const plate = cornerIconFrame(icon, view);
      const meets = plate.x < panel.x + panel.width && plate.x + plate.width > panel.x && plate.y < panel.y + panel.height;
      expect(meets, icon).toBe(false);
    }
    expect(previous.x).toBeLessThan(next.x);
    expect(within(previous, panel) && within(next, panel)).toBe(true);
  });

  it.each(VIEWS)("should split the panel into the list and the chosen quest's pane, a rule between them, at $width x $height", (view) => {
    const { panel, list, rows, rule, detail, track } = questLogFrame(view);
    expect(within(list, panel)).toBe(true);
    expect(within(detail, panel)).toBe(true);
    expect(list.x + list.width).toBeLessThan(rule.x);
    expect(rule.x).toBeLessThan(detail.x);
    expect(rule.top).toBeGreaterThanOrEqual(panel.y);
    expect(rule.bottom).toBeLessThanOrEqual(panel.y + panel.height);
    // the pane is the wider: it holds the quest's words
    expect(detail.width).toBeGreaterThan(list.width);
    // the scroll mark stands inside the pane, down its right edge
    expect(within(track, detail)).toBe(true);
    expect(track.height).toBe(detail.height);
    // the rows stack down the list, inside it, none overlapping
    expect(rows.length).toBeGreaterThan(8);
    rows.forEach((row, i) => {
      expect(within(row, list), `row ${i}`).toBe(true);
      if (i > 0) expect(row.y).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].height);
    });
  });

  it("should page the list under the page turn, at the list's foot", () => {
    const { list, previous, next } = questLogFrame({ width: LOGICAL_MIN_WIDTH, height: LOGICAL_HEIGHT });
    expect(previous.y).toBeGreaterThanOrEqual(list.y + list.height);
    expect(next.x + next.width).toBeLessThanOrEqual(list.x + list.width);
  });
});

describe("detailScroll (FS-VHYYH R49, owner 2026-12-11)", () => {
  it("should stay at the top while the quest fits its pane", () => {
    expect(detailScroll(0, 200, 300)).toBe(0);
    expect(detailScroll(48, 200, 300)).toBe(0);
  });

  it("should scroll a taller quest no further than its foot", () => {
    expect(detailScroll(24, 500, 300)).toBe(24);
    expect(detailScroll(240, 500, 300)).toBe(200);
  });

  it("should scroll no higher than its top", () => {
    expect(detailScroll(-24, 500, 300)).toBe(0);
  });
});
