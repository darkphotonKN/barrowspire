import { describe, expect, it } from "vitest";
import { potionSize } from "./potionSize";

describe("potionSize (FS-P9G8R §Change: Potion sizes S15)", () => {
  it.each([
    ["Lesser Heal Potion", "lesser"],
    ["Greater Heal Potion", "greater"],
    ["Superior Heal Potion", "superior"],
    ["Grand Heal Potion", "grand"],
  ])("should know %s as its size", (name, size) => {
    expect(potionSize({ name })?.size).toBe(size);
  });

  it("should read a template name with stray spaces around it", () => {
    expect(potionSize({ name: " Grand Heal Potion " })?.size).toBe("grand");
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
