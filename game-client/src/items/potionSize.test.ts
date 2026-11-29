import { describe, expect, it } from "vitest";
import { potionSize } from "./potionSize";

describe("potionSize (FS-P9G8R §Change: Potion sizes S15)", () => {
  it.each([
    ["Lesser Heal Potion", "lesser", "Lesser", 10],
    ["Greater Heal Potion", "greater", "Greater", 30],
    ["Superior Heal Potion", "superior", "Superior", 50],
    ["Grand Heal Potion", "grand", "Grand", 70],
  ])("should know %s as its size", (name, size, label, percent) => {
    expect(potionSize({ name })).toEqual({ size, label, percent });
  });

  it("should read a template name with stray spaces around it", () => {
    expect(potionSize({ name: " Grand Heal Potion " })?.percent).toBe(70);
  });

  it.each([
    ["a name typed differently", "Grand heal potion"],
    ["an old rarity-named potion", "Rare Greater Heal Potion"],
    ["an unsized healer", "Health Potion"],
    ["the antidote", "Antidote"],
    ["a weapon", "Iron Sword"],
    ["no name", undefined],
  ])("should give %s no size", (_label, name) => {
    expect(potionSize({ name })).toBeUndefined();
  });
});
