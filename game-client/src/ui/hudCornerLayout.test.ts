import { describe, expect, it } from "vitest";
import { CORNER_ICONS, CORNER_LABEL, cornerIconFrame, cornerLabelAt, cornerRowLeft } from "./hudCornerLayout";

// FS-3EBCA §A R1, R2: what stands left of the corner row keeps clear of its leftmost plate, whichever icon that is
describe("cornerRowLeft (FS-3EBCA R1, R2; FS-77DVN §A.2)", () => {
  it.each([1080, 1181, 1280])("should be the leftmost plate's left edge at %i", (width) => {
    const view = { width, height: 720 };
    const plates = CORNER_ICONS.map((icon) => cornerIconFrame(icon, view).x);
    expect(cornerRowLeft(view)).toBe(Math.min(...plates));
  });
});

// FS-VHYYH §G R52 (I-VHYYH-14): the quest log icon at the row's left end, the other icons in their places
describe("the quest log icon's place (FS-VHYYH R52)", () => {
  it("should stand last, at the row's left end, labelled with its key", () => {
    const view = { width: 1280, height: 720 };
    expect(CORNER_ICONS.at(-1)).toBe("quests");
    expect(cornerIconFrame("quests", view).x).toBe(cornerRowLeft(view));
    expect(CORNER_LABEL.quests).toBe("Quest log (J)");
  });

  it("should leave every other icon where it stood", () => {
    const view = { width: 1280, height: 720 };
    const before = ["menu", "inventory", "character", "party", "mail", "tree", "book"] as const;
    before.forEach((icon, slot) => expect(cornerIconFrame(icon, view).x, icon).toBe(1280 - 16 - slot * 56 - 54));
  });
});

// FS-VHYYH §G R52 (I-VHYYH-14): with the quest log at the row's left end, a label never runs left of the row,
// so the leftmost icon's label keeps clear of the ability bar at the narrowest width as the plates do
describe("cornerLabelAt at the row's left end (FS-3EBCA R5; FS-VHYYH R52)", () => {
  it.each([1080, 1181, 1280])("should start no label left of the row's left edge at %i, and keep every narrower label centred", (width) => {
    const view = { width, height: 720 };
    for (const icon of CORNER_ICONS) {
      const plate = cornerIconFrame(icon, view);
      for (const w of [40, 110, 160]) {
        const at = cornerLabelAt(plate, w, view);
        expect(at.x - w / 2, `${icon} ${w}`).toBeGreaterThanOrEqual(cornerRowLeft(view));
      }
      const narrow = cornerLabelAt(plate, plate.width, view);
      if (plate.x + plate.width <= width - 8) expect(narrow.x).toBe(plate.x + plate.width / 2);
    }
  });
});
