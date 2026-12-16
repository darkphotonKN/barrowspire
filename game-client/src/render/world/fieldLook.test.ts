import { describe, expect, it } from "vitest";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetAtlases } from "@/render/art/manifest";
import { fieldArt, sceneAtlases } from "@/render/art/sceneArt";
import {
  AIN_VESHAN_LOOK,
  BARRENS_LOOK,
  CASTLE_FLOOR_LOOKS,
  FIELD_LOOKS,
  FEN_LOOK,
  INTERIOR_WORLD_LOOK,
  MEADOWS_LOOK,
  SANDS_LOOK,
  WAYFARERS_LOOK,
  TOMB_LOOKS,
  doorsInLandmarks,
  fieldGroundEdge,
  fieldLook,
  isInteriorField,
  isOutdoorWorld,
} from "./fieldLook";
import { planGroundLayer } from "./ground";
import { BARRENS_FURNISHINGS, BARRENS_GRASS, BARRENS_ROADS } from "./barrensRoads";
import { CASTLE_FLOORS, CASTLE_INTERIOR } from "./castleDressing";
import { TOMB_DRESSING, TOMB_FIELDS, TOMB_KIT } from "./tombDressing";
import { TOMB_WALLS } from "./walls";
import { SANDS_DRESSING } from "./sandsDressing";
import { AIN_VESHAN_DRESSING, AIN_VESHAN_PATCHES } from "./ainVeshan";
import { WAYFARERS_ROADS } from "./wayfarersRoad";

describe("fieldLook (FS-X2F2H §Requirements 54)", () => {
  it("should fall back to the Meadows look for a field it has no look for, without crashing", () => {
    expect(fieldLook("somewhere_new")).toBe(MEADOWS_LOOK);
    expect(fieldLook(undefined)).toBe(MEADOWS_LOOK);
    // a name the table's object already answers to is still not a field
    expect(fieldLook("constructor")).toBe(MEADOWS_LOOK);
  });

  it("should name the Fen's dressing golden in no other field's look (FS-T1V3G §C R24)", () => {
    expect(fieldLook("forlorn_fen")).toBe(FEN_LOOK);
    const others = Object.entries(FIELD_LOOKS).filter(([id]) => id !== "forlorn_fen");
    for (const [, look] of others) expect(look!.fen).toBeUndefined();
    expect(fieldLook("somewhere_new").fen).toBeUndefined();
  });
});

describe("past a field's map: no tint, no horizon (FS-KSD6K §Requirements 13; FS-J08ZC §B R5, R7)", () => {
  it("should give no field a tint beyond its edge, nor a horizon", () => {
    for (const look of [...Object.values(FIELD_LOOKS), INTERIOR_WORLD_LOOK]) {
      expect("beyond" in look!).toBe(false);
      expect("horizon" in look!).toBe(false);
    }
  });

  it("should run an outdoor field's ground on over the camera's reach, and fade an interior's into pitch", () => {
    const outdoor = ["gentle_meadows", "forlorn_fen", "wayfarers_road", "ashmar_sands", "greywold_barrens", "somewhere_new"];
    for (const id of outdoor) expect(fieldGroundEdge(id, 120), id).toEqual({ runOn: true, margin: 120 });
    for (const id of Object.keys(FIELD_LOOKS).filter(isInteriorField))
      expect(fieldGroundEdge(id, 120), id).toEqual({ fadeEdge: true });
  });

  // FS-J08ZC §A R1: the dev rooms are no outdoor world, lit or not; their dark is their look
  it("should fade the dev rooms' ground into pitch, lit as the Meadows or not, and keep each one's look", () => {
    for (const id of ["dev_test_room", "dev_cellar_1", "dev_cellar_2"]) {
      expect(isOutdoorWorld(id), id).toBe(false);
      expect(fieldGroundEdge(id, 120), id).toEqual({ fadeEdge: true });
    }
    // the test room is still drawn in the Meadows' daylight, and reads as no interior to its gates
    expect(fieldLook("dev_test_room")).toBe(MEADOWS_LOOK);
    expect(isInteriorField("dev_test_room")).toBe(false);
    for (const id of ["hub", "gentle_meadows", "forlorn_fen", "wayfarers_road", "ashmar_sands", "greywold_barrens", "somewhere_new"])
      expect(isOutdoorWorld(id), id).toBe(true);
    for (const id of Object.keys(FIELD_LOOKS).filter(isInteriorField)) expect(isOutdoorWorld(id), id).toBe(false);
  });
});

describe("the Wayfarers' Road look (FS-W7RM2 §F R24, R25, R30)", () => {
  it("should draw the Road with its own look, its roads from the golden, and name the road golden in no other field's", () => {
    expect(fieldLook("wayfarers_road")).toBe(WAYFARERS_LOOK);
    expect(WAYFARERS_LOOK.roads.plan).toBe(WAYFARERS_ROADS);
    const others = Object.entries(FIELD_LOOKS).filter(([id]) => id !== "wayfarers_road");
    for (const [, look] of others) expect(look!.roads).toBeUndefined();
  });

  // the sheets the Road's camps and crossings draw (§F R28, R30): baked, with the animations asked of
  // them, on pages the Road holds, so every camp and every golden crossing draws as itself
  it("should dress its camps and crossings from the road kit and the town's crates, every one on a page the Road holds", () => {
    const manifest = shippedManifest();
    const held = new Set(sceneAtlases(manifest, fieldArt("wayfarers_road")));
    const { camp } = WAYFARERS_LOOK.dressing;
    const wanted: [string, string[]][] = [
      [camp.fire.sheet, []],
      [camp.tent.sheet, [...camp.tent.variants]],
      [camp.bedroll, []],
      ...camp.crates.map((sheet): [string, string[]] => [sheet, []]),
      ...Object.values(WAYFARERS_LOOK.roads.crossings).map((sheet): [string, string[]] => [sheet, ["x", "y"]]),
    ];
    for (const [name, animations] of wanted) {
      const sheet = manifest.sheets[name];
      expect(sheet, name).toBeDefined();
      for (const animation of animations) expect(Object.keys(sheet.animations), name).toContain(animation);
      for (const atlas of sheetAtlases(sheet)) expect(held.has(atlas), `${name} on ${atlas}`).toBe(true);
    }
  });
});

describe("the Greywold Barrens look (FS-94CK3 §J R50–R52)", () => {
  it("should draw the Barrens with its own look, its tables from the golden, and fall back for a field it does not know", () => {
    expect(fieldLook("greywold_barrens")).toBe(BARRENS_LOOK);
    expect(BARRENS_LOOK.barrens.roads).toBe(BARRENS_ROADS);
    expect(BARRENS_LOOK.barrens.grass).toBe(BARRENS_GRASS);
    expect(BARRENS_LOOK.barrens.furnishings).toBe(BARRENS_FURNISHINGS);
    const others = Object.entries(FIELD_LOOKS).filter(([id]) => id !== "greywold_barrens");
    for (const [, look] of others) {
      expect(look!.barrens).toBeUndefined();
      expect(look!.castle).toBeUndefined();
    }
    expect(fieldLook("somewhere_new")).toBe(MEADOWS_LOOK);
  });
});

describe("the Ashmar Sands look (FS-RSRDG §E R32)", () => {
  it("should draw the Sands with its own look, its golden's dressing, and lay no road through a gate there (§A R3)", () => {
    expect(fieldLook("ashmar_sands")).toBe(SANDS_LOOK);
    expect(SANDS_LOOK.goldenDressing.entries).toBe(SANDS_DRESSING);
    expect(SANDS_LOOK.roadless).toBe(true);
    expect("roads" in SANDS_LOOK).toBe(false);
    // Ain Veshan, the Sands' re-tinted kit, is roadless and strews its own golden too (FS-R1SG7 §G R26)
    for (const [id, look] of Object.entries(FIELD_LOOKS).filter(([id]) => id !== "ashmar_sands" && id !== "ain_veshan")) {
      expect(look!.roadless, id).toBeUndefined();
      expect(look!.goldenDressing, id).toBeUndefined();
    }
  });
});

describe("Ain Veshan's look (FS-R1SG7 §G R26)", () => {
  it("should draw the town on the Sands' sand in the Sands' daylight, roadless and still, from its own golden", () => {
    expect(fieldLook("ain_veshan")).toBe(AIN_VESHAN_LOOK);
    expect(AIN_VESHAN_LOOK.ground).toEqual(SANDS_LOOK.ground);
    expect(AIN_VESHAN_LOOK.ambient).toBe(SANDS_LOOK.ambient);
    expect(AIN_VESHAN_LOOK.roadless).toBe(true);
    expect("mist" in AIN_VESHAN_LOOK).toBe(false);
    expect(AIN_VESHAN_LOOK.goldenDressing.entries).toBe(AIN_VESHAN_DRESSING);
    expect(AIN_VESHAN_LOOK.groundPatches.patches).toBe(AIN_VESHAN_PATCHES);
    expect(Object.keys(AIN_VESHAN_LOOK.groundPatches.looks).sort()).toEqual(["paving", "tilled"]);
    for (const [id, look] of Object.entries(FIELD_LOOKS).filter(([id]) => id !== "ain_veshan"))
      expect(look!.groundPatches, id).toBeUndefined();
  });

  it("should draw every sheet it names, and every stand-in, from a page the town holds", () => {
    const manifest = shippedManifest();
    const held = new Set(sceneAtlases(manifest, fieldArt("ain_veshan")));
    const { dressing, goldenDressing, groundPatches } = AIN_VESHAN_LOOK;
    const props = Object.values(dressing.props);
    const sheets = [
      ...dressing.rocks,
      ...dressing.clutter,
      ...dressing.water.reeds,
      dressing.water.sheet,
      ...props.map((p) => p.sheet),
      ...props.flatMap((p) => ("standIn" in p && "sheet" in p.standIn ? [p.standIn.sheet] : [])),
      ...Object.values(goldenDressing.sheets).map((s) => s.sheet),
      ...Object.values(groundPatches.looks).map((l) => l.sheet),
    ];
    // a sheet still waiting on its bake is drawn as its stand-in: only what is in the manifest is held to a page
    for (const sheet of sheets.filter((s) => Object.hasOwn(manifest.sheets, s)))
      for (const atlas of sheetAtlases(manifest.sheets[sheet])) expect(held.has(atlas), `${sheet} on ${atlas}`).toBe(true);
    // every stand-in is baked already: art never blocks the town (charter)
    for (const p of props) if ("standIn" in p && "sheet" in p.standIn) expect(Object.hasOwn(manifest.sheets, p.standIn.sheet), p.standIn.sheet).toBe(true);
  });
});

describe("the Meadows look", () => {
  it("should give two clients the same tiles", () => {
    const plan = () =>
      planGroundLayer({
        width: 2000,
        height: 1000,
        kind: "field",
        houses: [],
        look: MEADOWS_LOOK.ground,
      });
    expect(plan()).toEqual(plan());
  });

  it("should dress keep-outs with sparse baked trees and rocks", () => {
    expect(MEADOWS_LOOK.dressing.trees.length).toBeGreaterThan(0);
    expect(MEADOWS_LOOK.dressing.rocks.length).toBeGreaterThan(0);
  });
});

describe("the Fen look (FS-T1V3G §C)", () => {
  it("should lay out the same ground on every client", () => {
    const plan = () => planGroundLayer({ width: 4000, height: 3200, kind: "field", houses: [], look: FEN_LOOK.ground });
    expect(plan()).toEqual(plan());
  });
});

describe("an interior world's look (FS-JMQ16 §H R34, R37; §E R21)", () => {
  it("should draw the dev cellars as interiors, and keep the Meadows' and the Fen's looks", () => {
    expect(fieldLook("dev_cellar_1")).toBe(INTERIOR_WORLD_LOOK);
    expect(fieldLook("dev_cellar_2")).toBe(INTERIOR_WORLD_LOOK);
    expect(fieldLook("gentle_meadows")).toBe(MEADOWS_LOOK);
    expect(fieldLook("forlorn_fen")).toBe(FEN_LOOK);
    expect(fieldLook("dev_test_room")).toBe(MEADOWS_LOOK);
  });

  it("should know the cellars as interiors, and no outdoor field nor the hub", () => {
    expect(isInteriorField("dev_cellar_1")).toBe(true);
    expect(isInteriorField("dev_cellar_2")).toBe(true);
    for (const outdoors of ["gentle_meadows", "forlorn_fen", "dev_test_room", "hub", "constructor"])
      expect(isInteriorField(outdoors)).toBe(false);
  });

  // FS-94CK3 §J R54: the castle's floors are interiors, so the Barrens' castle door reads as a door
  it("should know Castle Varnhold's four floors as interiors, and the Barrens round it as outdoors", () => {
    for (const floor of ["varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"])
      expect(isInteriorField(floor), floor).toBe(true);
    expect(isInteriorField("greywold_barrens")).toBe(false);
  });

  // FS-94CK3 §J R54: each floor its castle entry, the interior's dark and torch with the castle in it
  it("should draw each of Castle Varnhold's floors with its own castle entry in the interior's dark, and fall back for an unknown id", () => {
    for (const floor of CASTLE_FLOORS) {
      const look = fieldLook(floor);
      expect(look, floor).toBe(CASTLE_FLOOR_LOOKS[floor]);
      expect(look.castleFloor).toEqual({ floor, look: CASTLE_INTERIOR });
    }
    expect(fieldLook("varnhold_cellar")).toBe(MEADOWS_LOOK);
    expect("castleFloor" in INTERIOR_WORLD_LOOK).toBe(false);
  });

  it("should lay stone, nothing growing, and stand no trees on its keep-outs", () => {
    expect(INTERIOR_WORLD_LOOK.ground.hall).toBeDefined();
    expect(INTERIOR_WORLD_LOOK.ground.decals).toBe(false);
    expect("trees" in INTERIOR_WORLD_LOOK.dressing).toBe(false);
    const sheets = [...INTERIOR_WORLD_LOOK.dressing.clutter, ...INTERIOR_WORLD_LOOK.dressing.rocks];
    expect(sheets.some((sheet) => sheet.startsWith("tree") || sheet === "bush")).toBe(false);
  });
});

// FS-RSRDG §E R33, R34, R37, R38 (I-RSRDG-10): the five tomb levels, very dark
describe("the tombs' look (FS-RSRDG §E R33, R34, R38)", () => {
  it("should draw every tomb level with the tomb look, an interior, and fall back for an unknown tomb", () => {
    for (const field of TOMB_FIELDS) {
      const look = fieldLook(field);
      expect(look, field).toBe(TOMB_LOOKS[field]);
      expect(isInteriorField(field), field).toBe(true);
      expect(look.tomb?.dressing.entries, field).toBe(TOMB_DRESSING[field]);
      expect(look.tomb?.kit).toBe(TOMB_KIT);
    }
    expect(fieldLook("tomb_of_nobody")).toBe(MEADOWS_LOOK);
    expect(isInteriorField("ashmar_sands")).toBe(false);
  });

  it("should cut its walls from the tomb's sandstone sheets, and only a tomb names them", () => {
    for (const field of TOMB_FIELDS) expect(fieldLook(field).walls).toBe(TOMB_WALLS);
    for (const look of Object.values(FIELD_LOOKS).filter((l) => !l.tomb)) expect(look.walls).toBeUndefined();
  });

  it("should draw a sack as a burial urn in a tomb, and as itself everywhere else (R38)", () => {
    for (const field of TOMB_FIELDS) expect(fieldLook(field).sack, field).toBe("tomb_urn");
    for (const field of ["gentle_meadows", "forlorn_fen", "ashmar_sands", "varnhold_hall"]) expect(fieldLook(field).sack, field).toBeUndefined();
  });
});

describe("the daylit fields' water (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06)", () => {
  const manifest = shippedManifest();
  const WATERS = [
    ["gentle_meadows", MEADOWS_LOOK],
    ["wayfarers_road", WAYFARERS_LOOK],
    ["ashmar_sands", SANDS_LOOK],
  ] as const;

  it.each(WATERS)("should lay %s's water as the baked clear water, on a page the field holds", (id, look) => {
    const { sheet } = look.dressing.water;
    expect(sheet).toBe("ground_water");
    const held = new Set(sceneAtlases(manifest, fieldArt(id)));
    for (const atlas of sheetAtlases(manifest.sheets[sheet!])) expect(held.has(atlas), atlas).toBe(true);
  });
});

describe("doorsInLandmarks: a door drawn by the landmark it opens into (FS-RSRDG § Change: Owner review 2026-12-06)", () => {
  const baked = (...sheets: string[]) => (sheet: string) => sheets.includes(sheet);

  it("should enter a Sands tomb by its mastaba's dark doorway, no wooden door standing on its gate", () => {
    expect(doorsInLandmarks(SANDS_LOOK, baked(SANDS_LOOK.dressing.props.mastaba.sheet))).toBe("landmark");
  });

  it("should ring a Sands tomb's gate on the ground while the mastaba sheet is not baked, still no door piece (OR7)", () => {
    expect(doorsInLandmarks(SANDS_LOOK, baked())).toBe("ring");
    expect(doorsInLandmarks(SANDS_LOOK, (sheet) => sheet !== SANDS_LOOK.dressing.props.mastaba.sheet)).toBe("ring");
  });

  it("should keep the castle's door its gatehouse's arch (FS-94CK3 §E R23, R24)", () => {
    expect(doorsInLandmarks(BARRENS_LOOK, baked(BARRENS_LOOK.castle.gatehouse))).toBe("landmark");
  });

  it("should mark a castle's gate with the stand-in door until its gatehouse is baked, and every other field's door", () => {
    expect(doorsInLandmarks(BARRENS_LOOK, baked())).toBe("stand-in");
    for (const look of [MEADOWS_LOOK, WAYFARERS_LOOK, FEN_LOOK, INTERIOR_WORLD_LOOK, ...Object.values(TOMB_LOOKS)])
      expect(doorsInLandmarks(look, () => true)).toBe("stand-in");
  });
});
