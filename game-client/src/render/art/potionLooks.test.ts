import { describe, expect, it } from "vitest";
import { iconLook, lookTintCss, wearLook } from "./potionLooks";

// FS-P9G8R §Change: Potion sizes S18: one potion_health icon, multiplied by a tint and scaled per size.

const potion = (name: string) => ({ name, healing_amount: 30 });

describe("iconLook", () => {
  it.each([
    ["Lesser Heal Potion", undefined, 0.8],
    ["Greater Heal Potion", 0xffb0a8, 0.88],
    ["Superior Heal Potion", 0xe0a0ff, 0.95],
    ["Grand Heal Potion", 0xffd870, 1],
  ])("should draw %s in its tint and scale", (name, tint, scale) => {
    expect(iconLook(potion(name))).toEqual(
      tint === undefined ? { scale } : { tint, scale },
    );
  });

  it("should give the DOM a tint as a CSS colour, and none for an untinted look", () => {
    expect(lookTintCss(iconLook(potion("Grand Heal Potion")))).toMatch(
      /^#ffd870$/,
    );
    expect(lookTintCss(iconLook(potion("Lesser Heal Potion")))).toBeUndefined();
  });

  it.each([
    ["a sword", { name: "Rusted Sword", weapon_type: "sword" }],
    ["an unsized healer", { name: "Health Potion", healing_amount: 50 }],
    [
      "a size name that is not a potion icon",
      { name: "Grand Heal Potion", weapon_type: "sword" },
    ],
    ["an antidote", { name: "Antidote" }],
  ])("should draw %s as it always was: untinted, full size", (_, item) => {
    expect(iconLook(item)).toEqual({ scale: 1 });
  });
});

describe("wearLook", () => {
  const sprite = () => {
    const set: { tint?: number; scale?: number } = {};
    return {
      set,
      setTint: (t: number) => (set.tint = t),
      setScale: (s: number) => (set.scale = s),
    };
  };

  it("should multiply a Superior potion by its tint and scale its fit by 0.95", () => {
    const s = sprite();
    wearLook(s, iconLook(potion("Superior Heal Potion")), 2);
    expect(s.set).toEqual({ tint: 0xe0a0ff, scale: 1.9 });
  });

  it("should leave a plain item untinted at its fit", () => {
    const s = sprite();
    wearLook(s, iconLook({ name: "Rusted Sword", weapon_type: "sword" }), 2);
    expect(s.set).toEqual({ scale: 2 });
  });
});
