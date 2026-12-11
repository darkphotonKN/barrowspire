/**
 * Where the quest tracker stands (FS-VHYYH §G, owner 2026-12-11): right-aligned on the top-right column's
 * right edge, a gap under the column's last part, wherever the world says that is (the minimap normal or
 * enlarged, the overlay's icon row, the run's floor and escaped lines), and no lower than the controls
 * badge over the corner row, so it never meets the corner row, the badge, the chat window or the ability
 * bar. Its width is held, so a long name is cut and an objective's line wraps inside it. What does not fit
 * the room left is dropped, a whole line at a time. Phaser-free, so the place is tested on its own;
 * `QuestTracker` draws into it.
 */

import { anchorAt } from "@/render/viewport/anchor";
import { controlsBadgeFrame, type CornerView, type Rect } from "./hudCornerLayout";
import { TOP_RIGHT_EDGE } from "./topRightColumn";

/** The tracker's width: room for a quest's name and an objective's line, clear of the centre. */
export const QUEST_TRACKER_W = 240;
/** Under the column's last part. */
const UNDER_COLUMN = 10;
/** Above the controls badge. */
const ABOVE_BADGE = 10;

/**
 * The tracker's room in `view` (logical units) under a column ending at `columnBottom`: its right edge the
 * column's, its top under the column, its foot over the controls badge; no height where none is left.
 */
export function questTrackerFrame(view: CornerView, columnBottom: number): Rect {
  const right = Math.round(anchorAt(TOP_RIGHT_EDGE, view).x);
  const y = Math.round(columnBottom + UNDER_COLUMN);
  const floor = controlsBadgeFrame(view).y - ABOVE_BADGE;
  return { x: right - QUEST_TRACKER_W, y, width: QUEST_TRACKER_W, height: Math.max(0, floor - y) };
}

/** How many of the lines, each `heights[i]` tall and laid top down, fit in `room`. */
export function linesThatFit(heights: readonly number[], room: number): number {
  let used = 0;
  let count = 0;
  for (const h of heights) {
    if (used + h > room) break;
    used += h;
    count++;
  }
  return count;
}
