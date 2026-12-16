import { describe, expect, it } from "vitest";
import { EDGE_KITS, edgeKitOf } from "./index";
import { HUB_EDGE_KIT } from "./hub";
import { MEADOWS_EDGE_KIT } from "./meadows";
import { FEN_EDGE_KIT } from "./fen";
import { ROAD_EDGE_KIT } from "./road";
import { SANDS_EDGE_KIT } from "./sands";
import { BARRENS_EDGE_KIT } from "./barrens";

describe("the edge kits' registry (FS-J08ZC §D R22, R23)", () => {
  it("should map the hub and each outdoor field to the kit in its own file", () => {
    expect(EDGE_KITS).toEqual({
      hub: HUB_EDGE_KIT,
      gentle_meadows: MEADOWS_EDGE_KIT,
      forlorn_fen: FEN_EDGE_KIT,
      wayfarers_road: ROAD_EDGE_KIT,
      ashmar_sands: SANDS_EDGE_KIT,
      greywold_barrens: BARRENS_EDGE_KIT,
    });
    for (const world of Object.keys(EDGE_KITS)) expect(edgeKitOf(world), world).toBe(EDGE_KITS[world as keyof typeof EDGE_KITS]);
  });

  it("should give a world with no entry no kit: the ground runs on, nothing stands", () => {
    expect(edgeKitOf("somewhere_new")).toBeUndefined();
    expect(edgeKitOf("constructor")).toBeUndefined();
  });

  it("should give an interior world and a dev room no kit, whatever the registry holds", () => {
    for (const world of ["tomb_veiled_queen", "varnhold_hall", "dev_test_room", "dev_cellar_1", "dev_cellar_2"])
      expect(edgeKitOf(world), world).toBeUndefined();
  });
});
