import { describe, expect, it } from "vitest";
import { affixLine, itemLines } from "./itemLines";

describe("affixLine", () => {
  it("should read a stat code it does not know in plain words, never failing", () => {
    expect(affixLine({ stat: "bone_ward", value: 2 })).toBe("+2 bone ward");
  });
});

describe("itemLines", () => {
  it("should give an affixed item one line per affix, and no unique effect", () => {
    const lines = itemLines({
      itemLevel: 9,
      requiredLevel: 6,
      affixes: [
        { stat: "strength", tier: 2, value: 3 },
        { stat: "attack_speed", tier: 1, value: 2 },
      ],
    });
    expect(lines.affixes).toHaveLength(2);
    expect(lines.requirement.tooHigh).toBe(false);
    expect(lines.uniqueEffect).toBeUndefined();
  });

  it("should give a unique its effect, its fixed affixes reading like rolled ones", () => {
    const lines = itemLines({
      itemLevel: 12,
      requiredLevel: 10,
      affixes: [{ stat: "max_health", tier: 0, value: 14 }],
      uniqueEffect: "Kills restore 4% of max health.",
    });
    expect(lines.affixes).toHaveLength(1);
    expect(lines.uniqueEffect).toBe("Kills restore 4% of max health.");
  });

  it.each([
    ["above the character's level", 7, 6, true],
    ["at the character's level", 6, 6, false],
    ["with the character's level unknown", 7, undefined, false],
  ])("should mark the requirement too high only when %s", (_c, required, level, tooHigh) => {
    expect(itemLines({ itemLevel: 8, requiredLevel: required, affixes: [] }, level).requirement.tooHigh).toBe(
      tooHigh,
    );
  });

  it("should read an item from before item levels with no affixes, never an error", () => {
    // A legacy listing, or a gateway older than the item-level fields: never an error.
    const lines = itemLines({});
    expect(lines.affixes).toEqual([]);
    expect(lines.uniqueEffect).toBeUndefined();
    expect(itemLines({ affixes: null, uniqueEffect: "  " }).uniqueEffect).toBeUndefined();
  });
});
