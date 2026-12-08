import { describe, expect, it } from "vitest";
import { CLASS_LORE } from "@/data/classLore";
import { BASE_MOVE_SPEED, paced } from "@/data/pace";
import {
  CLASS_CARD_COLUMN,
  CLASS_ORDER,
  classCardRects,
  loreStatRows,
} from "./classSelect";

describe("CLASS_ORDER (FS-MAMHR §G.30)", () => {
  it("should offer every class, the Mercenary fourth", () => {
    expect([...CLASS_ORDER].sort()).toEqual(Object.keys(CLASS_LORE).sort());
  });
});

describe("classCardRects (FS-MAMHR §G.30: four cards without overlap)", () => {
  const rects = classCardRects(CLASS_ORDER.length);

  it("should leave a gap between each card and the next", () => {
    for (let i = 1; i < rects.length; i++)
      expect(rects[i].y, `card ${i}`).toBeGreaterThan(
        rects[i - 1].y + rects[i - 1].h,
      );
  });

  it("should keep every card inside its column, under the header and above the name", () => {
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(CLASS_CARD_COLUMN.left);
      expect(r.x + r.w).toBeLessThanOrEqual(CLASS_CARD_COLUMN.right);
      expect(r.y).toBeGreaterThanOrEqual(CLASS_CARD_COLUMN.top);
      expect(r.y + r.h).toBeLessThanOrEqual(CLASS_CARD_COLUMN.bottom);
    }
  });

});

describe("loreStatRows (FS-8AY7S: each class names its own resource; FS-MAMHR §G.30)", () => {
  const labels = (key: keyof typeof CLASS_LORE) =>
    loreStatRows(CLASS_LORE[key].stats).map((r) => r.label);

  it("should name the resource by its kind, second after HP, and never MP", () => {
    expect(labels("warrior")).toEqual([
      "HP",
      "STAMINA",
      "ATK",
      "DEF",
      "RNG",
      "SPD",
    ]);
    expect(labels("archer")[1]).toBe("STAMINA");
    expect(labels("mage")[1]).toBe("MANA");
    expect(labels("mercenary")[1]).toBe("PARRY");
    for (const key of Object.keys(CLASS_LORE) as (keyof typeof CLASS_LORE)[])
      expect(labels(key)).not.toContain("MP");
  });

  it("should show the Mercenary's parry charges as 3 pips, valued 3", () => {
    const parry = loreStatRows(CLASS_LORE.mercenary.stats)[1];
    expect(parry.value).toBe(3);
    expect(parry.pips).toBe(3);
  });

  it("should fill a pooled resource as a bar, with no pips", () => {
    const mana = loreStatRows(CLASS_LORE.mage.stats)[1];
    expect(mana.value).toBe(150);
    expect(mana.pips).toBeUndefined();
    expect(mana.fill).toBeCloseTo(150 / 200);
  });

  it("should fill the SPD bar against the paced full mark, so it reads as before the pace (FS-TAGWA R12)", () => {
    const spd = loreStatRows(CLASS_LORE.warrior.stats).find((r) => r.label === "SPD")!;
    expect(spd.fill).toBeCloseTo(BASE_MOVE_SPEED / paced(250));
    expect(spd.fill).toBeCloseTo(200 / 250);
  });

  it("should clamp every fill to 0..1", () => {
    for (const lore of Object.values(CLASS_LORE))
      for (const r of loreStatRows(lore.stats)) {
        expect(r.fill).toBeGreaterThanOrEqual(0);
        expect(r.fill).toBeLessThanOrEqual(1);
      }
  });
});
