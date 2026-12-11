import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArtManifest } from "./manifest";
import {
  ITEM_ICONS,
  gearTier,
  iconCrop,
  iconSheet,
  itemIcon,
} from "./itemIcons";

describe("itemIcon over the two wire shapes", () => {
  // The canvas's ItemState and the items `ItemInstance` are snake_case; the marketplace
  // `ItemSummary` is camelCase. One resolver serves both, with the same answer.
  it.each([
    ["a sword", { weapon_type: "sword" }, { weaponType: "sword" }, "sword_t1"],
    [
      "a crossbow",
      { weapon_type: "Crossbow" },
      { weaponType: "Crossbow" },
      "bow_t1",
    ],
    ["a helm", { armor_slot: "head" }, { armorSlot: "head" }, "helm_t1"],
    [
      "a ring slot",
      { armor_slot: "ring_2" },
      { armorSlot: "ring_2" },
      "ring_t1",
    ],
    // FS-4R9M9 R60: a ring is its own item type, with no slot or ring-like word in its name.
    ["a ring by type", { item_type: "ring" }, { itemType: "Ring" }, "ring_t1"],
    [
      "a health potion",
      { healing_amount: 50 },
      { healingAmount: 50 },
      "potion_health",
    ],
    ["a mana potion", { mana_amount: 50 }, { manaAmount: 50 }, "potion_mana"],
    [
      "a tonic of both",
      { healing_amount: 5, mana_amount: 5 },
      { healingAmount: 5, manaAmount: 5 },
      "vial_tonic",
    ],
    ["an axe", { weapon_type: "axe" }, { weaponType: "axe" }, "axe_t1"],
    ["a mace", { weapon_type: "mace" }, { weaponType: "mace" }, "mace_t1"],
    ["a spear", { weapon_type: "spear" }, { weaponType: "spear" }, "spear_t1"],
    ["boots", { armor_slot: "feet" }, { armorSlot: "feet" }, "boots_t1"],
    [
      "a level 22 sword",
      { weapon_type: "sword", item_level: 22 },
      { weaponType: "sword", itemLevel: 22 },
      "sword_t3",
    ],
    [
      "an unknown weapon type",
      { weapon_type: "trebuchet" },
      { weaponType: "trebuchet" },
      "generic",
    ],
  ])("should map %s the same either way", (_label, snake, camel, icon) => {
    expect(itemIcon({ name: "Thing", ...snake })).toBe(icon);
    expect(itemIcon({ name: "Thing", ...camel })).toBe(icon);
  });

  it.each([
    ["a signet by name", "Signet of the Spire", "ring_t1"],
    ["a skull by name", "Wight Skull", "skull"],
    ["nothing recognisable", "Something Strange", "generic"],
  ])("should fall back to the name for %s", (_label, name, icon) => {
    expect(itemIcon({ name })).toBe(icon);
  });

  // FS-9JV5K §F R25, §G R26: the ANTIDOTE template carries no healing or mana, and its template
  // code is not on the wire, so it is found by its name, "Antidote"
  it.each([
    ["the canvas item state", { name: "Antidote", item_type: "consumable" }],
    ["the marketplace summary", { name: "Antidote", itemType: "Consumable" }],
    ["a ware's display data", { name: "antidote" }],
  ])("should draw an antidote from %s with its own icon", (_label, item) => {
    expect(itemIcon(item)).toBe("antidote");
  });

  it("should keep the antidote among the baked icons, apart from the potions and the tonic", () => {
    expect(ITEM_ICONS).toContain("antidote");
    expect(itemIcon({ name: "Antidote", healing_amount: 50 })).toBe("potion_health");
  });

  // FS-9JV5K §Change: The Restoring Draught D6 (I-9JV5K-7): its template carries no healing or mana
  // either, so it too is found by its name, and its flask is its own icon
  it.each([
    ["the canvas item state", { name: "Restoring Draught", item_type: "consumable" }],
    ["the marketplace summary", { name: "Restoring Draught", itemType: "Consumable" }],
    ["a ware's display data", { name: "restoring draught" }],
  ])("should draw a Restoring Draught from %s with its own icon", (_label, item) => {
    expect(itemIcon(item)).toBe("restoring_draught");
    expect(ITEM_ICONS).toContain("restoring_draught");
  });

  it("should not take a draught of any other name for the Restoring Draught", () => {
    expect(itemIcon({ name: "Bitter Draught" })).toBe("generic");
  });

  // FS-JSMBB §E R28: three plain icons for quest items, one look each, never tiered
  it.each(["hide", "pouch", "key"] as const)(
    "should bake the quest-item icon %s among the plain icons",
    (icon) => {
      expect(ITEM_ICONS).toContain(icon);
      expect(iconSheet(icon)).toBe(`icon_${icon}`);
    },
  );

  it("should not take an item named for a hide, pouch or key off generic", () => {
    // the icons are for quest items, which name their icon; no real item is drawn with them
    expect(itemIcon({ name: "Boar Hide" })).toBe("generic");
    expect(itemIcon({ name: "Leather Pouch" })).toBe("generic");
    expect(itemIcon({ name: "Iron Key" })).toBe("generic");
  });

  // FS-S7HGK §Change W14: a quest's reward item carries only its template's name, so a sized health potion
  // (FS-P9G8R) is known by its name alone, as the antidote and the draught are
  it.each(["Lesser Heal Potion", "Greater Heal Potion", "Superior Heal Potion", "Grand Heal Potion"])(
    "should draw the sized potion %s by its name alone as the health potion",
    (name) => {
      expect(itemIcon({ name })).toBe("potion_health");
    },
  );

  it("should not take a potion of any other name for a sized potion", () => {
    expect(itemIcon({ name: "Heal Potion of Doubt" })).toBe("generic");
  });

  it("should draw an item with no name as generic", () => {
    expect(itemIcon({})).toBe("generic");
  });
});

describe("gearTier", () => {
  // The look follows the item level, never a roll: 1-9, 10-19, 20-24, 25 and up.
  it.each([
    [undefined, 1],
    [1, 1],
    [9, 1],
    [10, 2],
    [19, 2],
    [20, 3],
    [24, 3],
    [25, 4],
    [34, 4],
  ])("should put item level %s in tier %i", (level, tier) => {
    expect(gearTier(level)).toBe(tier);
  });

  it("should draw the same piece in each tier's look by its level", () => {
    const helm = (item_level: number) =>
      itemIcon({ armor_slot: "head", item_level });
    expect([5, 12, 21, 30].map(helm)).toEqual([
      "helm_t1",
      "helm_t2",
      "helm_t3",
      "helm_t4",
    ]);
  });

  it("should not tier an icon that is not gear", () => {
    expect(itemIcon({ healing_amount: 50, item_level: 30 })).toBe(
      "potion_health",
    );
  });
});

describe("iconCrop", () => {
  const manifest = {
    atlases: { "icons-0": { image: "icons-0.png", width: 200, height: 80 } },
    sheets: {
      icon_sword_t1: {
        atlas: "icons-0",
        frameWidth: 64,
        frameHeight: 64,
        animations: { default: { frames: [[{ x: 68, y: 2 }]] } },
      },
      icon_generic: {
        atlas: "icons-0",
        frameWidth: 64,
        frameHeight: 64,
        animations: { default: { frames: [[{ x: 134, y: 2 }]] } },
      },
    },
  } as unknown as ArtManifest;

  it("should crop the generic icon when the item's own is not baked", () => {
    expect(iconCrop(manifest, "helm_t1", 64)?.position).toBe("-134px -2px");
  });

  it("should give nothing when there is no manifest to crop from", () => {
    expect(iconCrop(null, "sword_t1", 64)).toBeNull();
  });

  it("should crop every icon from the baked manifest", () => {
    const baked = JSON.parse(
      readFileSync(
        join(__dirname, "../../../public/art/manifest.json"),
        "utf8",
      ),
    ) as ArtManifest;
    for (const icon of ITEM_ICONS) {
      const sheet = baked.sheets[iconSheet(icon)];
      const frame = sheet.animations.default.frames[0][0];
      expect(iconCrop(baked, icon, 64)).toMatchObject({
        image: `/art/${baked.atlases[sheet.atlas].image}`,
        position: `-${frame.x}px -${frame.y}px`,
      });
    }
  });
});
