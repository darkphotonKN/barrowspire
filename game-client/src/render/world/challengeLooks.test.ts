import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { PORTCULLIS_IRON, RELIQUARY_IRON, RELIQUARY_KEY_BRASS, WINCH_IRON, chestTint, portcullisLook } from "./challengeLooks";
import { gateLook, pieceLooks } from "./sealLooks";

// FS-9TR4A §F R38 (I-9TR4A-5): a challenge room's looks reuse sprites the client already draws, each
// told apart by a tint kept in one module.

describe("the challenge rooms' looks (FS-9TR4A R38)", () => {
  it("should draw a locked reliquary under the iron tint, and the same chest unlocked or any other plain", () => {
    expect(RELIQUARY_IRON).toBe(palette.reliquaryIron);
    expect(chestTint({ locked: true })).toBe(RELIQUARY_IRON);
    expect(chestTint({ locked: false })).toBeUndefined();
    expect(chestTint({})).toBeUndefined();
  });

  it("should draw the reliquary key as the stair key's look under the brass tint, the stair key untinted", () => {
    expect(RELIQUARY_KEY_BRASS).toBe(palette.reliquaryKeyBrass);
    expect(pieceLooks("reliquary_key", false)).toEqual([{ sheet: "stair_key", frame: "default", occludes: false, tint: RELIQUARY_KEY_BRASS }]);
    expect(pieceLooks("stair_key", false)).toEqual([{ sheet: "stair_key", frame: "default", occludes: false }]);
  });

  // I-9TR4A-6
  it("should draw the winch as the lever's look under the dark iron, up idle and down while its portcullis stands open", () => {
    expect(WINCH_IRON).toBe(palette.winchIron);
    expect(pieceLooks("winch", false)).toEqual([{ sheet: "seal_lever", frame: "up", occludes: false, tint: WINCH_IRON }]);
    expect(pieceLooks("winch", true)).toEqual([{ sheet: "seal_lever", frame: "down", occludes: false, tint: WINCH_IRON }]);
  });

  it("should draw a portcullis cell as the gate's look along its axis under the iron tint, shut or open", () => {
    expect(PORTCULLIS_IRON).toBe(palette.portcullisIron);
    expect(portcullisLook(gateLook("x", false))).toEqual({ sheet: "gate_x", frame: "shut", occludes: true, tint: PORTCULLIS_IRON });
    expect(portcullisLook(gateLook("y", true))).toEqual({ sheet: "gate_y", frame: "open", occludes: true, tint: PORTCULLIS_IRON });
  });
});
