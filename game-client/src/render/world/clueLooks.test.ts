import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { WALL_CLUE_SCALE, WALL_CLUE_VELLUM } from "./clueLooks";
import { pieceLooks } from "./sealLooks";

// FS-0CQS4 §G R42 (I-0CQS4-8): a wall clue is a lore piece that reuses the mural's sprite, drawn
// smaller and under a pale cast, its look kept in one module.

describe("a wall clue's look (FS-0CQS4 R42)", () => {
  it("should draw the mural's sheet and frame at about half its size under the vellum tint, the mural itself plain", () => {
    expect(WALL_CLUE_VELLUM).toBe(palette.wallClueVellum);
    expect(WALL_CLUE_SCALE).toBe(0.5);
    expect(pieceLooks("wall_clue", false)).toEqual([
      { sheet: "mural", frame: "default", occludes: false, tint: WALL_CLUE_VELLUM, scale: WALL_CLUE_SCALE },
    ]);
    expect(pieceLooks("mural", false)).toEqual([{ sheet: "mural", frame: "default", occludes: false }]);
  });
});
