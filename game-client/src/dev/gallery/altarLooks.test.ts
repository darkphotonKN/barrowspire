import { describe, expect, it } from "vitest";
import type { ArtManifest } from "@/render/art/manifest";
import { ALTAR_LOOKS, altarLookCells } from "./altarLooks";

/** Two altar frames on one atlas, 1000 × 500: the transferring look's, and the hallowed altar's dormant. */
const manifest = {
  atlases: { "sealed-2": { image: "sealed-2.png", width: 1000, height: 500 } },
  sheets: {
    transfer_altar: {
      atlas: "sealed-2",
      frameWidth: 70,
      frameHeight: 56,
      animations: { lit: { fps: 0, loop: false, frames: [[{ x: 100, y: 40 }]] } },
    },
  },
} as unknown as ArtManifest;

describe("the altar looks card (FS-544VP §F R36)", () => {
  it("should leave a look unbaked, or with no manifest yet, as an empty cell, never a wrong frame", () => {
    expect(altarLookCells(manifest, 1).filter((c) => c.crop === null)).toHaveLength(ALTAR_LOOKS.length - 1);
    expect(altarLookCells(null, 1).every((c) => c.crop === null)).toBe(true);
  });
});
