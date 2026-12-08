import { describe, expect, it } from "vitest";
import { shippedManifest } from "@/render/art/artLoader.standin";
import {
  SEALED_SHEETS,
  bridgeLook,
  cracksLook,
  fountainLook,
  gateLook,
  hallowedAltarLook,
  pieceLooks,
  pitLook,
  trapLook,
} from "./sealLooks";

describe("the sealed floor's looks (FS-5FZ4J §J R51, §K R57)", () => {
  it("should name sheets and frames the shipped manifest bakes, on the resident sealed group", () => {
    const manifest = shippedManifest();
    for (const [sheet, frames] of Object.entries(SEALED_SHEETS)) {
      expect(manifest.sheets[sheet]?.atlas, sheet).toMatch(/^sealed-\d+$/);
      for (const frame of frames) expect(manifest.sheets[sheet].animations[frame], `${sheet}/${frame}`).toBeDefined();
    }
  });
});

// the review's fix round 1: the look says whether it fades over a player behind it, not the scene's sniffing
describe("which sealed looks occlude (FS-5FZ4J §J R51)", () => {
  it("should fade a gate piece and the cracks over a full-height back wall piece over a player behind them, as the walls do", () => {
    expect([gateLook("x", false), gateLook("y", true), cracksLook("back", "x"), cracksLook("back", "y")].map((l) => l.occludes)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("should never fade a piece, a pit, a bridge, a trap, the cracks over a cut-away piece, the fountain or the altar", () => {
    const looks = [
      ...pieceLooks("lever", true, "crow"),
      ...pieceLooks("brazier", false),
      ...pieceLooks("plate", true),
      pitLook({ north: true, west: false }),
      bridgeLook("x"),
      trapLook("gas_vent", "puff"),
      cracksLook("front", "x"),
      fountainLook(false),
      hallowedAltarLook(true),
    ];
    expect(looks.map((l) => l.occludes)).toEqual(looks.map(() => false));
  });
});
