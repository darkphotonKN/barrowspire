import { describe, expect, it } from "vitest";
import golden from "./ainVeshan.golden.json";
import { AIN_VESHAN_DRESSING, AIN_VESHAN_PATCHES, planGroundPatches, type GroundPatchLooks } from "./ainVeshan";

// FS-R1SG7 §C R15, §G R26: the town's golden, read as the Sands' is, and its ground patches laid
// over the sand as overlay tiles.

const LOOKS: GroundPatchLooks = {
  paving: { sheet: "ground_flagstone", shade: 0xc0a070 },
  tilled: { sheet: "ground_grass", shade: 0x406030 },
};

describe("Ain Veshan's golden (FS-R1SG7 §C R15)", () => {
  it("should read every dressing entry and ground patch the server lays, in the golden's order", () => {
    expect(AIN_VESHAN_DRESSING).toEqual(golden.dressing.map(({ x, y, look }) => ({ at: { x, y }, look })));
    expect(AIN_VESHAN_PATCHES).toEqual(golden.ground.map(({ x, y, w, h, look }) => ({ x, y, width: w, height: h, look })));
    expect(new Set(AIN_VESHAN_PATCHES.map((p) => p.look))).toEqual(new Set(["paving", "tilled"]));
  });
});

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
