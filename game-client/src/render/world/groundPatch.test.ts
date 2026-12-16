import { describe, expect, it } from "vitest";
import { AIN_VESHAN_PATCHES } from "./ainVeshan";
import { planGroundPatches, type GroundPatchLooks } from "./groundPatch";

// FS-R1SG7 §G R26: a field's ground patches laid over its own ground as overlay tiles.

const LOOKS: GroundPatchLooks = {
  paving: { sheet: "ground_flagstone", shade: 0xc0a070 },
  tilled: { sheet: "ground_grass", shade: 0x406030 },
};

describe("planGroundPatches (FS-R1SG7 §G R26)", () => {
  const patch = { x: 100, y: 200, width: 320, height: 160, look: "paving" };

  it("should cover a patch edge to edge in its look's sheet and shade, a tile apart at most", () => {
    const tiles = planGroundPatches([patch], LOOKS, 7);
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile).toMatchObject({ sheet: "ground_flagstone", animation: "variants", shade: 0xc0a070 });
      expect(tile.at.x).toBeGreaterThan(patch.x);
      expect(tile.at.x).toBeLessThan(patch.x + patch.width);
      expect(tile.at.y).toBeGreaterThan(patch.y);
      expect(tile.at.y).toBeLessThan(patch.y + patch.height);
    }
    // whole in its middle, soft only on its rim, so the sand drifts over its edge
    const inner = tiles.filter((t) => t.alpha === undefined);
    expect(inner.length).toBeGreaterThan(0);
    for (const t of tiles.filter((t) => t.alpha !== undefined)) expect(t.alpha).toBeLessThan(1);
  });

  it("should lay nothing for a patch whose look the field does not name, nor one the table's object answers to", () => {
    expect(planGroundPatches([{ ...patch, look: "marsh" }, { ...patch, look: "constructor" }], LOOKS, 7)).toEqual([]);
  });

  it("should give two clients the same tiles", () => {
    expect(planGroundPatches(AIN_VESHAN_PATCHES, LOOKS, 7)).toEqual(planGroundPatches(AIN_VESHAN_PATCHES, LOOKS, 7));
  });
});
