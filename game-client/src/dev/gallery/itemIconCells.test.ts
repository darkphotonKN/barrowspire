import { describe, expect, it } from "vitest";
import type { ArtManifest } from "@/render/art/manifest";
import { ITEM_ICONS } from "@/render/art/itemIcons";
import { currencyIconCells, itemIconCells, keyIconCells } from "./itemIconCells";

// FS-1819Q R9: the item-icon section is ITEM_ICONS itself, so a new name shows up with no
// gallery edit.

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

describe("itemIconCells", () => {
  it("should give one cell per ITEM_ICONS entry, by name and in order, then the four potion sizes", () => {
    expect(itemIconCells(manifest, 64).map((c) => c.name)).toEqual([
      ...ITEM_ICONS,
      "potion_health lesser",
      "potion_health greater",
      "potion_health superior",
      "potion_health grand",
    ]);
  });

  // FS-P9G8R §Change: Potion sizes S18: each size in its look, cropped at its scale of the cell
  it("should draw each potion size in its look, cropped at its share of the cell", () => {
    const cells = itemIconCells(manifest, 64);
    const superior = cells.find((c) => c.name === "potion_health superior");
    expect(superior?.look).toEqual({ tint: 0xe0a0ff, scale: 0.95 });
    expect(superior?.crop?.size).toBe(61);
    expect(cells.find((c) => c.name === "sword_t1")?.look).toEqual({
      scale: 1,
    });
  });

  it("should keep every named cell, each an empty well, when the manifest failed to load", () => {
    const cells = itemIconCells(null, 64);
    expect(cells.map((c) => c.name).slice(0, ITEM_ICONS.length)).toEqual([
      ...ITEM_ICONS,
    ]);
    expect(cells.every((c) => c.crop === null)).toBe(true);
  });

  it("should draw an unbaked icon as the generic one, under its own name", () => {
    const helm = itemIconCells(manifest, 64).find((c) => c.name === "helm_t1");
    expect(helm?.crop?.position).toBe("-134px -2px");
  });
});

// FS-T60CR §F R30: the code-built currency icons have their own cards under item-icons.
describe("currencyIconCells", () => {
  it("should give gold, diamond and fulgurite a card each, drawn as polygons", () => {
    const cells = currencyIconCells(64);
    expect(cells.map((c) => c.name)).toEqual(["gold", "diamond", "fulgurite"]);
    expect(cells.every((c) => c.facets.length > 1)).toBe(true);
  });
});

// FS-310T5 §E R26: the carried keys' code-built icons join the item-icons family, beside the currencies.
describe("keyIconCells", () => {
  it("should give the stair, reliquary and cage keys a card each, drawn as polygons", () => {
    const cells = keyIconCells(64);
    expect(cells.map((c) => c.name)).toEqual(["Stair Key", "Reliquary Key", "Cage Key"]);
    expect(cells.every((c) => c.facets.length > 2)).toBe(true);
  });
});
