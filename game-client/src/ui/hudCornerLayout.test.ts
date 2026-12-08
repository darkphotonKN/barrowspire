import { describe, expect, it } from "vitest";
import { CORNER_ICONS, cornerIconFrame, cornerRowLeft } from "./hudCornerLayout";

// FS-3EBCA §A R1, R2: what stands left of the corner row keeps clear of its leftmost plate, whichever icon that is
describe("cornerRowLeft (FS-3EBCA R1, R2; FS-77DVN §A.2)", () => {
  it.each([1080, 1181, 1280])("should be the leftmost plate's left edge at %i", (width) => {
    const view = { width, height: 720 };
    const plates = CORNER_ICONS.map((icon) => cornerIconFrame(icon, view).x);
    expect(cornerRowLeft(view)).toBe(Math.min(...plates));
  });
});
