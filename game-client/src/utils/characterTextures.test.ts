import { describe, expect, it, vi } from "vitest";

// The placeholder drawers reach Phaser only through the graphics they are handed.
vi.mock("phaser", () => ({ default: {} }));

const { ensureCharacterTextures, placeholderTexture } = await import("./characterTextures");

type Facing = "up" | "down" | "left" | "right";
const FACINGS: Facing[] = ["down", "up", "left", "right"];

describe("ensureCharacterTextures (FS-MAMHR §G.31)", () => {
  it("should make a placeholder texture for every class and facing, the Mercenary's among them", () => {
    const made: string[] = [];
    const scene = {
      textures: { exists: () => false },
      make: {
        graphics: () => {
          const g = {
            fillStyle: () => g,
            fillRect: () => g,
            generateTexture: (key: string) => made.push(key),
            destroy: () => {},
          };
          return g;
        },
      },
    };
    ensureCharacterTextures(scene as never);
    for (const cls of ["warrior", "mage", "archer", "mercenary"])
      for (const facing of FACINGS)
        expect(made).toContain(`preview_${cls}_${facing}`);
  });
});

describe("placeholderTexture (FS-MAMHR §G.31: a merc never draws as the fallback warrior)", () => {
  it.each([
    ["mercenary", "preview_mercenary_down"],
    ["Mercenary", "preview_mercenary_down"],
    ["archer", "preview_archer_down"],
    ["necromancer", "preview_warrior_down"],
    ["constructor", "preview_warrior_down"],
    [undefined, "preview_warrior_down"],
  ] as const)("should draw class %s as %s", (cls, key) => {
    expect(placeholderTexture(cls, "down")).toBe(key);
  });
});
