import { describe, expect, it } from "vitest";
import { sheetLayout } from "./pageRoundels";

// FS-X2CMM §I R46 (I-X2CMM-9), §Change: Illuminated pages C2 (I-X2CMM-24): the art gate's contact sheet
// holds all 14 roundels in their five looks.

describe("the Page roundels sheet (FS-X2CMM R46)", () => {
  it("should keep every roundel inside its panel and the sheet, none overlapping another", () => {
    const layout = sheetLayout();
    const boxes = layout.blocks.flatMap((b) =>
      b.rows.flatMap((r) =>
        r.cells.map((c) => {
          expect(c.box.x).toBeGreaterThanOrEqual(b.panel.x);
          expect(c.box.x + c.box.width).toBeLessThanOrEqual(b.panel.x + b.panel.width);
          expect(c.box.y + c.box.height).toBeLessThanOrEqual(b.panel.y + b.panel.height);
          return c.box;
        }),
      ),
    );
    for (const b of layout.blocks) expect(b.panel.x + b.panel.width).toBeLessThanOrEqual(layout.width);
    for (const [i, a] of boxes.entries())
      for (const c of boxes.slice(i + 1))
        expect(a.x + a.width <= c.x || c.x + c.width <= a.x || a.y + a.height <= c.y || c.y + c.height <= a.y).toBe(true);
  });
});
