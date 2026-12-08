import { describe, expect, it } from "vitest";
import { abilityBarFrame } from "./abilityBarLayout";
import { CHAT_WINDOW_MARGIN, CHAT_WINDOW_X, chatWindowFrame } from "./chatWindowLayout";
import { bookLayout, rowAt } from "./classBookLayout";
import { cornerRowLeft, cornerIconFrame } from "./hudCornerLayout";
import { MINIMAP } from "./minimap";
import { TOP_RIGHT_LINE, topRightCorner } from "./topRightColumn";

// FS-X2CMM §G R36, R39 and §Change: Illuminated pages and the open tome C3–C5, Edge States (I-X2CMM-25):
// where the open tome stands and what is on its two pages. At the view's right side, clear of the
// player in the middle, the ability bar, the chat, the corner row and the top-right column.

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("the open tome's place (C3, Edge States: small viewports)", () => {
  it.each([1080, 1280])("should stand at the right side of a view %i wide, clear of everything the run keeps on screen", (width) => {
    const view = { width, height: 720 };
    const { panel } = bookLayout(view, 5);
    // to one side: the player in the view's middle stays clear of it
    expect(panel.x).toBeGreaterThan(view.width / 2 + 40);
    expect(panel.x + panel.width).toBeLessThanOrEqual(view.width - 10);
    expect(overlaps(panel, abilityBarFrame(view).row)).toBe(false);
    expect(overlaps(panel, chatWindowFrame(CHAT_WINDOW_X, view.height - CHAT_WINDOW_MARGIN).panel)).toBe(false);
    // over the corner row, with room for its hover label (about 20 px over a plate)
    const corner = cornerIconFrame("menu", view);
    expect(panel.y + panel.height).toBeLessThan(corner.y - 24);
    expect(panel.x + panel.width).toBeGreaterThan(cornerRowLeft(view));
    // under the top-right column: the minimap, the floor line and the escaped count
    const column = topRightCorner(view, { ...MINIMAP, mode: "normal" });
    const line = 12 + 2 * TOP_RIGHT_LINE.padding.y;
    expect(panel.y).toBeGreaterThanOrEqual(column.below + 2 * line + TOP_RIGHT_LINE.gap);
  });
});

describe("the open tome's pages (C4, C5)", () => {
  const VIEW = { width: 1080, height: 720 };

  it("should lay one row per page under the rule in book order, a 28 px roundel, the name after it, the mark right-aligned", () => {
    const { rows, rule, left } = bookLayout(VIEW, 5);
    expect(rows).toHaveLength(5);
    rows.forEach((row, i) => {
      expect(row.box.y).toBeGreaterThan(rule.y);
      if (i > 0) expect(row.box.y).toBe(rows[i - 1].box.y + rows[i - 1].box.height);
      expect(row.name.x).toBeGreaterThan(row.roundel.x + row.roundel.width);
      expect(row.box.y + row.box.height).toBeLessThanOrEqual(left.y + left.height);
      expect(row.box.x + row.box.width).toBeLessThanOrEqual(left.x + left.width);
    });
  });

  it("should find the row under a point, and none off every row", () => {
    const layout = bookLayout(VIEW, 3);
    const { box } = layout.rows[1];
    expect(rowAt(layout, box.x + 4, box.y + box.height / 2)).toBe(1);
    expect(rowAt(layout, layout.right.x + 20, box.y + 4)).toBe(-1);
    expect(rowAt(layout, layout.panel.x + 2, layout.panel.y + 2)).toBe(-1);
  });
});
