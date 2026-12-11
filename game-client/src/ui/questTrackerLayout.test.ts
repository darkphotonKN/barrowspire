import { describe, expect, it } from "vitest";
import { LOGICAL_HEIGHT, LOGICAL_MAX_WIDTH, LOGICAL_MIN_WIDTH } from "@/render/viewport";
import { abilityBarFrame } from "./abilityBarLayout";
import { CHAT_WINDOW_MARGIN, CHAT_WINDOW_X, chatWindowFrame } from "./chatWindowLayout";
import { CORNER_ICONS, controlsBadgeFrame, cornerIconFrame, type Rect } from "./hudCornerLayout";
import { minimapPanel } from "./minimap";
import { QUEST_TRACKER_W, linesThatFit, questTrackerFrame } from "./questTrackerLayout";
import { topRightCorner } from "./topRightColumn";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): the quest tracker's place, right-aligned under the
// top-right column, wherever the column ends, clear of the rest of the HUD.

const VIEWS = [
  { width: LOGICAL_MIN_WIDTH, height: LOGICAL_HEIGHT },
  { width: LOGICAL_MAX_WIDTH, height: LOGICAL_HEIGHT },
];

const meets = (a: Rect, b: Rect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

describe("questTrackerFrame (FS-VHYYH, owner 2026-12-11)", () => {
  for (const view of VIEWS)
    for (const [mode, minimap] of [
      ["no map", null],
      ["the normal map", { ...minimapPanel("normal"), mode: "normal" as const }],
      ["the enlarged map", { ...minimapPanel("enlarged"), mode: "enlarged" as const }],
      ["the overlay", { mode: "overlay" as const }],
    ] as const) {
      it(`should stand right-aligned under the column with ${mode}, clear of the HUD, at ${view.width} x ${view.height}`, () => {
        const corner = topRightCorner(view, minimap);
        const frame = questTrackerFrame(view, corner.below);
        expect(frame.x + frame.width).toBe(corner.right);
        expect(frame.width).toBe(QUEST_TRACKER_W);
        expect(frame.y).toBeGreaterThan(corner.below);
        if (corner.minimap) expect(frame.y).toBeGreaterThanOrEqual(corner.minimap.y + corner.minimap.height);
        expect(frame.height).toBeGreaterThan(100);
        for (const icon of CORNER_ICONS) expect(meets(frame, cornerIconFrame(icon, view)), icon).toBe(false);
        expect(meets(frame, controlsBadgeFrame(view))).toBe(false);
        expect(meets(frame, chatWindowFrame(CHAT_WINDOW_X, view.height - CHAT_WINDOW_MARGIN).panel)).toBe(false);
        expect(meets(frame, abilityBarFrame(view).row)).toBe(false);
      });
    }

  it("should follow the column down as it grows", () => {
    const view = VIEWS[0];
    expect(questTrackerFrame(view, 300).y).toBeGreaterThan(questTrackerFrame(view, 100).y);
    expect(questTrackerFrame(view, 300).y + questTrackerFrame(view, 300).height).toBe(questTrackerFrame(view, 100).y + questTrackerFrame(view, 100).height);
  });

  it("should leave no room, never a negative one, under a column that reaches its floor", () => {
    expect(questTrackerFrame(VIEWS[0], 700).height).toBe(0);
  });
});

describe("linesThatFit (FS-VHYYH, owner 2026-12-11)", () => {
  it("should keep the lines that fit, top down, and drop the rest", () => {
    expect(linesThatFit([20, 20, 20], 100)).toBe(3);
    expect(linesThatFit([20, 20, 20], 45)).toBe(2);
    expect(linesThatFit([20], 10)).toBe(0);
  });
});
