import { describe, expect, it } from "vitest";
import { pickLayout } from "./pickLayout";

// FS-544VP §E R29 (I-544VP-7)
describe("pickLayout (FS-544VP §E R29)", () => {
  it("should keep every row inside the panel, and each row's hover clear of its Send", () => {
    const { panel, rows } = pickLayout({ x: 500, y: 400 }, 2);
    for (const row of rows) {
      expect(row.send.x + row.send.width).toBeLessThan(panel.x + panel.width);
      expect(row.band.x + row.band.width).toBeLessThan(row.send.x);
    }
    expect(rows[1].band.y + rows[1].band.height).toBeLessThan(panel.y + panel.height);
  });
});
