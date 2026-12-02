import { describe, expect, it } from "vitest";
import { RUN_MARKS } from "@/ui/minimap";
import { MAP_MARK_CARDS } from "./mapMarks";

// FS-310T5 §E R27 (I-310T5-6): the map-marks card is RUN_MARKS itself, so a new glyph shows up named

describe("the map-marks card", () => {
  it("should show every run glyph once, today's four and the found objects' families, in the run's order, each named", () => {
    expect(MAP_MARK_CARDS.map((c) => c.kind)).toEqual([...RUN_MARKS]);
    for (const c of MAP_MARK_CARDS) expect(c.name.length).toBeGreaterThan(0);
  });
});
