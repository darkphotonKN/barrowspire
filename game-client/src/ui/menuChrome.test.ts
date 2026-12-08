import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { buttonTextColor } from "./menuChrome";

describe("buttonTextColor", () => {
  it("never returns the game's amber interactable colour", () => {
    for (const tone of ["primary", "secondary", "cancel"] as const) {
      for (const state of ["idle", "hover", "disabled"] as const) {
        expect(buttonTextColor(tone, state)).not.toBe(palette.interactable);
        expect(buttonTextColor(tone, state)).not.toBe(palette.interactableBright);
      }
    }
  });
});
