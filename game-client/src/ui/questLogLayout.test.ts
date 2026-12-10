import { describe, expect, it } from "vitest";
import { CORNER_ICONS, CORNER_ROW_CLEARANCE, cornerIconFrame } from "./hudCornerLayout";
import { QUEST_LOG_MAX_H, QUEST_LOG_W, questLogFrame } from "./questLogLayout";

// FS-VHYYH §G R48 (I-VHYYH-13): the quest log's frame, at the view's centre above the corner row.

const VIEWS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 600 },
];

describe("questLogFrame (FS-VHYYH R48)", () => {
  it.each(VIEWS)("should stand centred and inside the view, clear of the corner row, at $width x $height", (view) => {
    const { panel, body, next, previous } = questLogFrame(view);
    expect(panel.x + panel.width / 2).toBeCloseTo(view.width / 2, 0);
    expect(panel.width).toBe(QUEST_LOG_W);
    expect(panel.height).toBeLessThanOrEqual(QUEST_LOG_MAX_H);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(view.height - CORNER_ROW_CLEARANCE);
    for (const icon of CORNER_ICONS) {
      const plate = cornerIconFrame(icon, view);
      const meets = plate.x < panel.x + panel.width && plate.x + plate.width > panel.x && plate.y < panel.y + panel.height;
      expect(meets, icon).toBe(false);
    }
    // the body and the page turn inside the panel
    expect(body.y + body.height).toBeLessThanOrEqual(panel.y + panel.height);
    expect(previous.x).toBeLessThan(next.x);
    expect(next.x + next.width).toBeLessThanOrEqual(panel.x + panel.width);
  });
});
