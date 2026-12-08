import { describe, expect, it } from "vitest";
import { waresLayout } from "./waresLayout";

const inside = (inner: { x: number; y: number; width: number; height: number }, outer: typeof inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

// FS-9JV5K §F R22 (I-9JV5K-5)
describe("waresLayout: where the wares panel's pieces stand (FS-9JV5K §F R22)", () => {
  it("should keep every row's icon and Buy and the purse band inside the panel", () => {
    const { panel, rows, purse } = waresLayout({ x: 640, y: 360 }, 3);
    for (const row of rows) {
      expect(inside(row.icon, panel)).toBe(true);
      expect(inside(row.buy, panel)).toBe(true);
    }
    expect(inside(purse, panel)).toBe(true);
  });
});
