import { describe, expect, it } from "vitest";
import { CLASS_CARD_COLUMN } from "./classSelect";
import { bonusWording, raceCardRects } from "./raceSelect";

const bonus = (strength: number, agility: number, intelligence: number, vitality: number) => ({
  strength,
  agility,
  intelligence,
  vitality,
});

describe("bonusWording (FS-KHVYR R27)", () => {
  it.each([
    ["the orc", bonus(3, 0, 0, 2), "+3 Strength · +2 Vitality"],
    ["the human", bonus(1, 1, 1, 1), "+1 Strength · +1 Agility · +1 Intelligence · +1 Vitality"],
    ["the dusk elf", bonus(0, 2, 3, 0), "+2 Agility · +3 Intelligence"],
    ["a race with no bonus", bonus(0, 0, 0, 0), ""],
  ])("should word %s's bonus, non-zero only, in Str, Agi, Int, Vit order", (_l, b, want) => {
    expect(bonusWording(b)).toBe(want);
  });
});

describe("raceCardRects (FS-KHVYR R27)", () => {
  it.each([4, 5, 8])("should fit %i race cards in the class cards' column, in order", (count) => {
    const rects = raceCardRects(count);

    expect(rects).toHaveLength(count);
    for (const r of rects) {
      expect(r.x).toBe(CLASS_CARD_COLUMN.left);
      expect(r.y).toBeGreaterThanOrEqual(CLASS_CARD_COLUMN.top);
      expect(r.y + r.h).toBeLessThanOrEqual(CLASS_CARD_COLUMN.bottom);
    }
    for (let i = 1; i < count; i++) expect(rects[i].y).toBeGreaterThan(rects[i - 1].y + rects[i - 1].h);
  });
});
