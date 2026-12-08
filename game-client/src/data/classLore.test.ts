import { describe, expect, it } from "vitest";
import { CLASS_LORE } from "./classLore";
import { BASE_MOVE_SPEED, paced } from "./pace";

describe("CLASS_LORE: each class's resource (FS-8AY7S req 3, no shared mana pool)", () => {
  it("should carry no MP on any class", () => {
    for (const lore of Object.values(CLASS_LORE))
      expect("mp" in lore.stats, lore.key).toBe(false);
  });
});

describe("CLASS_LORE: no old second names (FS-E1ZDG §K.38)", () => {
  it("should carry no title on any class: a title is the specialization's", () => {
    for (const lore of Object.values(CLASS_LORE))
      expect("title" in lore, lore.key).toBe(false);
  });
});

describe("CLASS_LORE: no gender in class copy (FS-KHVYR R32-R33)", () => {
  it("should carry no names on any class: names are the race's and gender's", () => {
    for (const lore of Object.values(CLASS_LORE))
      expect("randomNames" in lore, lore.key).toBe(false);
  });

  it("should have no gendered pronoun in any class's copy", () => {
    for (const lore of Object.values(CLASS_LORE))
      expect(Object.values(lore).filter((v) => typeof v === "string").join(" "), lore.key).not.toMatch(
        /\b(he|she|his|her|hers|him|himself|herself)\b/i,
      );
  });
});

/** FS-TAGWA R12: the card's Speed is what the class walks at, the server's paced walk. */
describe("CLASS_LORE speeds (FS-TAGWA R12)", () => {
  it("should be the paced walk for every class, the archer's its full-pace 220 at the pace", () => {
    for (const key of ["warrior", "mage", "mercenary"] as const)
      expect(CLASS_LORE[key].stats.speed).toBe(Math.round(BASE_MOVE_SPEED));
    expect(CLASS_LORE.archer.stats.speed).toBe(Math.round(paced(220)));
  });
});
