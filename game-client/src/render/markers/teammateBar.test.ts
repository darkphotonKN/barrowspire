import { describe, expect, it } from "vitest";
import { TEAMMATE_BAR, teammateBarTop } from "./teammateBar";
describe("paintTeammateBar", () => {
  it("should stand its top `gap` px over the marker base, on a whole px", () => {
    expect(teammateBarTop(100)).toBe(100 - TEAMMATE_BAR.gap - TEAMMATE_BAR.height);
    expect(teammateBarTop(100.6)).toBe(Math.round(100.6 - TEAMMATE_BAR.gap - TEAMMATE_BAR.height));
  });
});
