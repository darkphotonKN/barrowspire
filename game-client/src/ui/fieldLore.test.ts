import { describe, expect, it } from "vitest";
import { FIELD_LORE, UNKNOWN_LORE, fieldLoreOf } from "./fieldLore";

// FS-6J5F3 §A R5, §D R31: a field's lore objects, their looks and lines, keyed by the server's key.

/** The Ashmar Sands' ten keys (FS-RSRDG §H.1), as `ashmar_sands_map.go` lays them. */
const SANDS_LORE_KEYS = [
  "sands_gate_stele",
  "sands_statue_north",
  "sands_statue_east",
  "sands_obelisk",
  "sands_bones_skin",
  "sands_bones_caravan",
  "sands_well_stone",
  "sands_stele_queen",
  "sands_stele_scribe",
  "sands_stele_nine",
];

/** The Wayfarers' Road's eleven keys (FS-W7RM2 §E R21), as `wayfarers_road_map.go` lays them. */
const ROAD_LORE_KEYS = [
  "road_crossroads_sign",
  "road_milestone_worn",
  "road_milestone_tally",
  "road_wagon",
  "road_burned_caravan",
  "road_bridge",
  "road_shrine",
  "road_notice",
  "road_cairn",
  "road_stone_north",
  "road_stone_south",
];
/** The Greywold Barrens' nine keys (FS-94CK3 §I R46), as `barrens_map.go` lays them. */
const BARRENS_LORE_KEYS = [
  "barrens_milestone",
  "barrens_oath_stone",
  "barrens_toppled_king",
  "barrens_helm_cairn",
  "barrens_banner",
  "barrens_watchtower",
  "barrens_letter",
  "barrens_chapel_bell",
  "barrens_wildflowers",
];
/** Castle Varnhold's twelve keys (FS-94CK3 §I R46), as `varnhold_floors.go` lays them, three a floor. */
const VARNHOLD_LORE_KEYS = [
  "varnhold_high_table",
  "varnhold_altar",
  "varnhold_muster_roll",
  "varnhold_chronicle",
  "varnhold_portraits",
  "varnhold_bare_racks",
  "varnhold_cradle",
  "varnhold_letters",
  "varnhold_war_map",
  "varnhold_plaque",
  "varnhold_window",
  "varnhold_oath_book",
];
/**
 * The tombs' keys (FS-RSRDG §H.2), as `tombs_map.go` lays them: the Veiled Queen's two, the Scribe-Priest's
 * four, the Nine Kings' four.
 */
const TOMB_LORE_KEYS = [
  "tomb_queen_mural",
  "tomb_queen_jars",
  "tomb_scribe_tablet",
  "tomb_scribe_mural",
  "tomb_scribe_ink",
  "tomb_scribe_warning",
  "tomb_nine_thrones",
  "tomb_nine_collapse",
  "tomb_nine_oath",
  "tomb_nine_dais",
];

/** Ain Veshan's six keys (FS-R1SG7 §E R20, §F R21), as `ain_veshan_map.go` `veshanTown` lays them. */
const VESHAN_LORE_KEYS = [
  "veshan_fountain_inscription",
  "veshan_shrine",
  "veshan_dry_shaft",
  "veshan_births_ledger",
  "veshan_chart",
  "veshan_dovecote",
];

/**
 * Every key the server's field layouts lay, mirrored by hand (R31): a key added to a layout and not
 * here fails this test, as the town's mirror does. game-service `meadows_map.go` `meadowsLoreObjects`,
 * `ashmar_sands_map.go` `ashmarSandsStamps` (FS-RSRDG §H.1),
 * `fen_map.go` `fenLoreObjects`, `wayfarers_road_map.go` `wayfarersRoadLoreObjects` (FS-W7RM2 §E R21),
 * `tombs_map.go` `tombVeiledQueenStamps`, `tombScribePriest1Stamps`, `tombScribePriest2Stamps`,
 * `tombNineKings1Stamps`, `tombNineKings2Stamps` (FS-RSRDG §H.2),
 * `varnhold_floors.go` the floor plans' cells, `barrens_map.go` `barrensLoreSites` (FS-94CK3 §I R46),
 * `ain_veshan_map.go` `veshanTown` (FS-R1SG7 §E R20).
 */
const SERVER_LORE_KEYS = [
  "meadows_toppled_shrine",
  "meadows_shepherd_grave",
  "meadows_boundary_stone_west",
  "meadows_boundary_stone_north",
  "meadows_boundary_stone_east",
  ...SANDS_LORE_KEYS,
  "fen_waymark",
  "fen_ferry_post",
  "fen_grave_cutter",
  "fen_grave_small",
  "fen_grave_empty",
  "fen_cutters_tally",
  "fen_last_cut",
  "fen_kings_barrow",
  "fen_drowned_saint",
  "fen_chapel_lectern",
  "fen_chapel_bell",
  ...ROAD_LORE_KEYS,
  ...TOMB_LORE_KEYS,
  ...VARNHOLD_LORE_KEYS,
  ...BARRENS_LORE_KEYS,
  ...VESHAN_LORE_KEYS,
];

describe("fieldLoreOf (FS-6J5F3 R5)", () => {
  it("should hold a look and a line for every key the server's layouts lay (R31)", () => {
    for (const key of SERVER_LORE_KEYS) {
      expect(Object.hasOwn(FIELD_LORE, key), key).toBe(true);
      expect(fieldLoreOf(key).line.text, key).not.toBe(UNKNOWN_LORE.line.text);
    }
  });

  it("should draw a key it does not know as a plain headstone that reads weathered (R5)", () => {
    for (const key of ["some_new_key", "", undefined, "toString"]) {
      expect(fieldLoreOf(key)).toBe(UNKNOWN_LORE);
    }
    expect(UNKNOWN_LORE.look.sheet).toBe("headstone");
    expect(UNKNOWN_LORE.line).toEqual({ text: "Weathered past reading.", tone: "lore" });
  });
});
