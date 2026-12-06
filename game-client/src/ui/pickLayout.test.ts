import { describe, expect, it } from "vitest";
import { PANEL_TITLE_BAND } from "./panelFrame";
import { PICK_PANEL_WIDTH, pickLayout } from "./pickLayout";

// FS-544VP §E R29 (I-544VP-7)
describe("pickLayout (FS-544VP §E R29)", () => {
  it("should centre the panel, put the line under the title and stack each row under it, Send at the right, its hover clear of Send", () => {
    const { panel, line, rows } = pickLayout({ x: 500, y: 400 }, 2);
    expect(panel.x + panel.width / 2).toBe(500);
    expect(panel.y + panel.height / 2).toBe(400);
    expect(panel.width).toBe(PICK_PANEL_WIDTH);
    expect(line.y).toBeGreaterThan(panel.y + PANEL_TITLE_BAND);
    expect(rows[0].band.y).toBeGreaterThan(line.y);
    expect(rows[1].band.y).toBe(rows[0].band.y + rows[0].band.height);
    expect(rows[1].band.y + rows[1].band.height).toBeLessThan(panel.y + panel.height);
    for (const row of rows) {
      expect(row.send.x + row.send.width).toBeLessThan(panel.x + panel.width);
      expect(row.band.x + row.band.width).toBeLessThan(row.send.x);
    }
  });
});
