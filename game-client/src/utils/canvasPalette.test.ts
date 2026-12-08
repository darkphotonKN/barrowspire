import { describe, expect, it } from "vitest";
import { palette } from "./canvasPalette";
import { BARROW_HEX } from "./theme";

/**
 * General game art (the run currencies, the carried keys' icons, the challenge rooms' casts, the way
 * out's look, a wall clue's cast) never wears a passive tree hue, a refund gold or a book pigment, which
 * only the tree pictures and the page roundels read (design-guideline "Palette", ADR-0098).
 */
describe("general game art colours", () => {
  it("should share no colour with a tree hue or a book pigment", () => {
    // health and fire are shared channels, not the tree's
    const treeOnly = ["copper", "steelBlue", "teal", "frost", "verdigris", "amethyst", "silver"] as const;
    const reserved = new Set<number>([
      ...treeOnly.map((t) => BARROW_HEX[t]),
      palette.treeHue.refund,
      ...Object.entries(BARROW_HEX)
        .filter(([name]) => name.startsWith("pigment"))
        .map(([, c]) => c),
    ]);
    const general = [
      ...Object.values(palette.currency),
      ...Object.values(palette.keyIcon),
      palette.reliquaryIron,
      palette.reliquaryKeyBrass,
      palette.portcullisIron,
      palette.winchIron,
      palette.wayOutTint,
      palette.wayOutLight,
      palette.wallClueVellum,
    ];
    expect(general.filter((c) => reserved.has(c))).toEqual([]);
  });
});
