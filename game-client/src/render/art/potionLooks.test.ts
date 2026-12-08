import { describe, expect, it } from "vitest";
import { iconLook, wearLook } from "./potionLooks";

// FS-P9G8R §Change: Potion sizes S18: one potion_health icon, multiplied by a tint and scaled per size.

describe("iconLook", () => {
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

  it("should leave a plain item untinted at its fit", () => {
    const s = sprite();
    wearLook(s, iconLook({ name: "Rusted Sword", weapon_type: "sword" }), 2);
    expect(s.set).toEqual({ scale: 2 });
  });
});
