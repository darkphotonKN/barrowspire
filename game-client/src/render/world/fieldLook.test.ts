import { describe, expect, it } from "vitest";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetAtlases, type ArtRgb } from "@/render/art/manifest";
import { fieldArt, sceneAtlases } from "@/render/art/sceneArt";
import {
  AMBIENT,
  BARRENS_AMBIENT,
  FEN_AMBIENT,
  SANDS_AMBIENT,
  TOMB_AMBIENT,
  TOWER_AMBIENT,
  groundMean,
  litEdgeGround,
  relativeLuminance,
  tinted,
} from "@/render/lighting/lighting";
import { FEN_DRESSING } from "./fenDressing";
import { OUTDOOR_GROUND, planGroundLayer } from "./ground";
import { BARRENS_FURNISHINGS, BARRENS_GRASS, BARRENS_ROADS } from "./barrensRoads";
import { CASTLE_FLOORS, CASTLE_INTERIOR } from "./castleDressing";
import {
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
  fieldLook,
  isInteriorField,
  torchRadius,
} from "./fieldLook";
import { TOMB_DRESSING, TOMB_FIELDS, TOMB_KIT } from "./tombDressing";
import { TOMB_WALLS } from "./walls";
import { SANDS_DRESSING } from "./sandsDressing";
import { WAYFARERS_ROADS } from "./wayfarersRoad";

const channels = (c: number) => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
const channelsRgb = (c: number): ArtRgb => {
  const [r, g, b] = channels(c);
  return { r, g, b };
};
/** The baked grass's measured mean (public/art/manifest.json, ground_grass). */
const GRASS: ArtRgb = { r: 81, g: 83, b: 53 };
/** The baked barrow dirt's measured mean (ground_dirt). */
const DIRT: ArtRgb = { r: 77, g: 64, b: 49 };
const lit = (mean: ArtRgb, look: { tint?: number; lift?: number }, ambient: number) =>
  litEdgeGround(groundMean(mean, look), ambient, 0);

describe("fieldLook (FS-X2F2H §Requirements 54)", () => {
  it("should draw Gentle Meadows with the Meadows look", () => {
    expect(fieldLook("gentle_meadows")).toBe(MEADOWS_LOOK);
    expect(FIELD_LOOKS.gentle_meadows).toBe(MEADOWS_LOOK);
  });

  it("should draw the Forlorn Fen with its own look, and name the dressing golden in no other field's (FS-T1V3G §C R24)", () => {
    expect(fieldLook("forlorn_fen")).toBe(FEN_LOOK);
    expect(FEN_LOOK.fen.dressing).toBe(FEN_DRESSING);
    const others = Object.entries(FIELD_LOOKS).filter(([id]) => id !== "forlorn_fen");
    for (const [, look] of others) expect(look!.fen).toBeUndefined();
    expect(fieldLook("somewhere_new").fen).toBeUndefined();
  });

  it("should fall back to the Meadows look for a field it has no look for, without crashing", () => {
    expect(fieldLook("somewhere_new")).toBe(MEADOWS_LOOK);
    expect(fieldLook(undefined)).toBe(MEADOWS_LOOK);
    // a name the table's object already answers to is still not a field
    expect(fieldLook("constructor")).toBe(MEADOWS_LOOK);
  });
});

describe("the edge tint past a field's map (FS-KSD6K §Requirements 13-15)", () => {
  /** Spread between a colour's strongest and weakest channel, 0..255: how saturated it is. */
  const spread = (c: number) => Math.max(...channels(c)) - Math.min(...channels(c));

  it("should give every field a flat tint beyond its edge, and no horizon", () => {
    for (const look of Object.values(FIELD_LOOKS)) {
      expect(look!.beyond).toBeTypeOf("number");
      expect("horizon" in look!).toBe(false);
    }
  });

  it("should carry the Meadows tint for a field it has no look for", () => {
    expect(fieldLook("somewhere_new").beyond).toBe(MEADOWS_LOOK.beyond);
    expect(fieldLook(undefined).beyond).toBe(MEADOWS_LOOK.beyond);
  });

  it("should sink the Fen into a bog-black: near black, green-led", () => {
    const [r, g, b] = channels(FEN_LOOK.beyond);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    expect(relativeLuminance(FEN_LOOK.beyond)).toBeLessThan(0.03);
  });

  it("should fade the Meadows into a soft muted green-grey: green-led, low saturation, lighter than the Fen's", () => {
    const [r, g, b] = channels(MEADOWS_LOOK.beyond);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    expect(spread(MEADOWS_LOOK.beyond)).toBeLessThan(40);
    expect(relativeLuminance(MEADOWS_LOOK.beyond)).toBeGreaterThan(
      relativeLuminance(FEN_LOOK.beyond),
    );
  });

  it("should sit darker than the field's own lit ground, so the edge reads as the map falling away", () => {
    const meadow = lit(GRASS, MEADOWS_LOOK.ground, MEADOWS_LOOK.ambient);
    const mud = lit(tinted(DIRT, FEN_LOOK.ground.trailShade), FEN_LOOK.ground, FEN_LOOK.ambient);
    // the tint is the camera's background, under the light-map like the ground
    const beyondLit = (look: typeof MEADOWS_LOOK | typeof FEN_LOOK) =>
      relativeLuminance(litEdgeGround(channelsRgb(look.beyond), look.ambient, 0));
    expect(beyondLit(MEADOWS_LOOK)).toBeLessThan(relativeLuminance(meadow));
    expect(beyondLit(FEN_LOOK)).toBeLessThan(relativeLuminance(mud));
  });
});

describe("the Wayfarers' Road look (FS-W7RM2 §F R24, R25, R30)", () => {
  /** Spread between a colour's strongest and weakest channel, 0..255: how saturated it is. */
  const spread = (c: number) => Math.max(...channels(c)) - Math.min(...channels(c));
  const road = lit(GRASS, WAYFARERS_LOOK.ground, WAYFARERS_LOOK.ambient);
  const meadow = lit(GRASS, MEADOWS_LOOK.ground, MEADOWS_LOOK.ambient);

  it("should draw the Road with its own look, its roads from the golden, and name the road golden in no other field's", () => {
    expect(fieldLook("wayfarers_road")).toBe(WAYFARERS_LOOK);
    expect(WAYFARERS_LOOK.roads.plan).toBe(WAYFARERS_ROADS);
    const others = Object.entries(FIELD_LOOKS).filter(([id]) => id !== "wayfarers_road");
    for (const [, look] of others) expect(look!.roads).toBeUndefined();
  });

  it("should lay the Meadows' ground family in a richer, deeper green, under the Meadows' daylight", () => {
    const { tint, lift, ...family } = WAYFARERS_LOOK.ground;
    expect(family).toEqual(OUTDOOR_GROUND);
    expect(WAYFARERS_LOOK.ambient).toBe(MEADOWS_LOOK.ambient);
    expect(lift).toBeGreaterThan(0);
    expect(lift).toBeLessThan(MEADOWS_LOOK.ground.lift);
    const [r, g, b] = channels(tint!);
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
    // richer: more saturated; deeper: darker; still a daylit green, well above the hub's dusk
    const saturation = (c: number) => spread(c) / Math.max(...channels(c));
    expect(saturation(road)).toBeGreaterThan(saturation(meadow));
    expect(relativeLuminance(road)).toBeLessThan(relativeLuminance(meadow));
    expect(relativeLuminance(road)).toBeGreaterThan(2 * relativeLuminance(lit(GRASS, {}, AMBIENT.hub)));
    const [lr, lg, lb] = channels(road);
    expect(lg).toBeGreaterThan(lr);
    expect(lr).toBeGreaterThan(lb);
  });

  it("should stand open country on its keep-outs: oaks and pines over bushes, rocks, the Meadows' water and dens", () => {
    expect("stands" in WAYFARERS_LOOK).toBe(false);
    expect(new Set(WAYFARERS_LOOK.dressing.trees)).toEqual(new Set(["tree_oak", "tree_pine"]));
    expect(WAYFARERS_LOOK.dressing.undergrowth).toContain("bush");
    expect(WAYFARERS_LOOK.dressing.water).toBe(MEADOWS_LOOK.dressing.water);
    expect(WAYFARERS_LOOK.dressing.den).toBe(MEADOWS_LOOK.dressing.den);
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

  it("should fall away past its edge into a deeper green-grey than the Meadows', darker than its own grass", () => {
    const [r, g, b] = channels(WAYFARERS_LOOK.beyond);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    expect(relativeLuminance(WAYFARERS_LOOK.beyond)).toBeLessThan(relativeLuminance(MEADOWS_LOOK.beyond));
    expect(relativeLuminance(WAYFARERS_LOOK.beyond)).toBeGreaterThan(relativeLuminance(FEN_LOOK.beyond));
    const beyondLit = relativeLuminance(litEdgeGround(channelsRgb(WAYFARERS_LOOK.beyond), WAYFARERS_LOOK.ambient, 0));
    expect(beyondLit).toBeLessThan(relativeLuminance(road));
  });
});

describe("the Greywold Barrens look (FS-94CK3 §J R50–R52)", () => {
  /** Spread between a colour's strongest and weakest channel, 0..255: how saturated it is. */
  const spread = (c: number) => Math.max(...channels(c)) - Math.min(...channels(c));
  const saturation = (c: number) => spread(c) / Math.max(...channels(c));
  const ash = lit(tinted(DIRT, BARRENS_LOOK.ground.trailShade), BARRENS_LOOK.ground, BARRENS_LOOK.ambient);
  const grass = lit(GRASS, BARRENS_LOOK.ground, BARRENS_LOOK.ambient);
  const meadow = lit(GRASS, MEADOWS_LOOK.ground, MEADOWS_LOOK.ambient);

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

  it("should lay ash: the outdoor family's trodden dirt greyed, greyer than the Meadows' grass, the grass in it greener", () => {
    const { tint, lift, trodden, trailShade, ...family } = BARRENS_LOOK.ground;
    expect(family).toEqual(OUTDOOR_GROUND);
    expect(trodden).toBe(true);
    expect(tint).toBeDefined();
    expect(trailShade).toBeDefined();
    expect(lift).toBeGreaterThan(0);
    expect(saturation(ash)).toBeLessThan(saturation(meadow));
    expect(relativeLuminance(ash)).toBeLessThan(relativeLuminance(meadow));
    // the muted green patches: greener than the ash round them, never the Meadows' lit green
    const greenness = (c: number) => ((c >> 8) & 0xff) - ((c >> 16) & 0xff);
    expect(greenness(grass)).toBeGreaterThan(greenness(ash));
    expect(saturation(grass)).toBeLessThan(saturation(meadow));
  });

  it("should be lit by a cold grey daylight: blue at or over red, brighter than the Fen's gloom, dimmer than the Meadows' sun", () => {
    expect(BARRENS_LOOK.ambient).toBe(BARRENS_AMBIENT);
    const [r, g, b] = channels(BARRENS_AMBIENT);
    expect(b).toBeGreaterThanOrEqual(r);
    expect(g).toBeGreaterThanOrEqual(r);
    expect(spread(BARRENS_AMBIENT)).toBeLessThan(24);
    expect(relativeLuminance(BARRENS_AMBIENT)).toBeGreaterThan(relativeLuminance(FEN_AMBIENT));
    expect(relativeLuminance(BARRENS_AMBIENT)).toBeLessThan(relativeLuminance(MEADOWS_LOOK.ambient));
  });

  it("should stand dead trees and snags on its groves and rocks on its small keep-outs, and each named kind as its prop", () => {
    expect("stands" in BARRENS_LOOK).toBe(false);
    expect(new Set(BARRENS_LOOK.dressing.trees)).toEqual(new Set(["tree_dead", "tree_dead_snag"]));
    expect(BARRENS_LOOK.dressing.rocks).toEqual(["rock"]);
    expect(BARRENS_LOOK.dressing.ruin.stem).toBe("ruin_wall");
    expect(Object.fromEntries(Object.entries(BARRENS_LOOK.dressing.props).map(([kind, p]) => [kind, p.sheet]))).toEqual({
      watchtower: "watchtower_ruin",
      statue: "statue_toppled",
      cairn: "helm_cairn",
    });
  });

  it("should drift a grey ash mist faster than the Fen's, the wind", () => {
    expect(spread(BARRENS_LOOK.mist.color)).toBeLessThan(24);
    expect(Math.hypot(BARRENS_LOOK.mist.drift.x, BARRENS_LOOK.mist.drift.y)).toBeGreaterThan(
      3 * Math.hypot(FEN_LOOK.mist.drift.x, FEN_LOOK.mist.drift.y),
    );
  });

  it("should fall away past its edge into a cold grey, darker than its own lit ash", () => {
    const [r, , b] = channels(BARRENS_LOOK.beyond);
    expect(b).toBeGreaterThanOrEqual(r);
    expect(spread(BARRENS_LOOK.beyond)).toBeLessThan(24);
    const beyondLit = relativeLuminance(litEdgeGround(channelsRgb(BARRENS_LOOK.beyond), BARRENS_LOOK.ambient, 0));
    expect(beyondLit).toBeLessThan(relativeLuminance(ash));
  });
});

describe("the Ashmar Sands look (FS-RSRDG §E R32)", () => {
  /** Spread between a colour's strongest and weakest channel, 0..255: how saturated it is. */
  const spread = (c: number) => Math.max(...channels(c)) - Math.min(...channels(c));
  const sand = lit(DIRT, SANDS_LOOK.ground, SANDS_LOOK.ambient);
  const meadow = lit(GRASS, MEADOWS_LOOK.ground, MEADOWS_LOOK.ambient);

  it("should draw the Sands with its own look, its golden's dressing, and lay no road through a gate there (§A R3)", () => {
    expect(fieldLook("ashmar_sands")).toBe(SANDS_LOOK);
    expect(SANDS_LOOK.goldenDressing.entries).toBe(SANDS_DRESSING);
    expect(SANDS_LOOK.roadless).toBe(true);
    expect("roads" in SANDS_LOOK).toBe(false);
    for (const [id, look] of Object.entries(FIELD_LOOKS).filter(([id]) => id !== "ashmar_sands")) {
      expect(look!.roadless, id).toBeUndefined();
      expect(look!.goldenDressing, id).toBeUndefined();
    }
  });

  it("should lay the outdoor family's open dirt as sun-pale sand: tinted warm, lifted, brighter than the Meadows' grass, with no trails", () => {
    const { tint, lift, trodden, decals, ...family } = SANDS_LOOK.ground;
    const { decals: _decals, ...outdoor } = OUTDOOR_GROUND;
    expect(family).toEqual(outdoor);
    // the open ground is all one sand: nothing grows on it and no trail is shaded into it
    expect(trodden).toBe(true);
    expect(decals).toBe(false);
    expect("trailShade" in SANDS_LOOK.ground).toBe(false);
    expect(lift).toBe(1);
    const [r, g, b] = channels(tint);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(relativeLuminance(sand)).toBeGreaterThan(relativeLuminance(meadow));
    const [lr, lg, lb] = channels(sand);
    expect(lr).toBeGreaterThan(lg);
    expect(lg).toBeGreaterThan(lb);
  });

  it("should be lit by a hot daylight, warmer and at least as light as the Meadows' sun", () => {
    expect(SANDS_LOOK.ambient).toBe(SANDS_AMBIENT);
    expect(relativeLuminance(SANDS_AMBIENT)).toBeGreaterThanOrEqual(relativeLuminance(MEADOWS_LOOK.ambient));
    const [r, g, b] = channels(SANDS_AMBIENT);
    const [, , mb] = channels(MEADOWS_LOOK.ambient);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    // warmer: less blue in it than the Meadows' at the same full red
    expect(r).toBe(0xff);
    expect(b).toBeLessThan(mb);
  });

  it("should shimmer with heat: the mist layer a pale warm haze, fainter than the Barrens' ash and drifting faster", () => {
    const [r, g, b] = channels(SANDS_LOOK.mist.color);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(relativeLuminance(SANDS_LOOK.mist.color)).toBeGreaterThan(relativeLuminance(BARRENS_LOOK.mist.color));
    expect(SANDS_LOOK.mist.alpha).toBeLessThan(BARRENS_LOOK.mist.alpha);
    expect(Math.hypot(SANDS_LOOK.mist.drift.x, SANDS_LOOK.mist.drift.y)).toBeGreaterThan(
      Math.hypot(BARRENS_LOOK.mist.drift.x, BARRENS_LOOK.mist.drift.y),
    );
  });

  it("should fall away past its edge into a pale, sun-bleached sand haze: warm, muted, the palest edge of any field", () => {
    const [r, g, b] = channels(SANDS_LOOK.beyond);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(spread(SANDS_LOOK.beyond)).toBeLessThan(80);
    for (const [id, look] of Object.entries(FIELD_LOOKS).filter(([id]) => id !== "ashmar_sands"))
      expect(relativeLuminance(SANDS_LOOK.beyond), id).toBeGreaterThan(relativeLuminance(look!.beyond));
  });
});

describe("the Meadows look", () => {
  it("should lay the exterior theme's ground family, recoloured and lifted", () => {
    const { tint, lift, ...family } = MEADOWS_LOOK.ground;
    expect(family).toEqual(OUTDOOR_GROUND);
    expect(tint).toBeDefined();
    expect(lift).toBeGreaterThan(0);
  });

  it("should recolour it toward green: green over red over blue", () => {
    const [r, g, b] = channels(MEADOWS_LOOK.ground.tint!);
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
  });

  it("should be lit by a warm daylight, brighter than the hub's dusk and the old field default", () => {
    const [r, g, b] = channels(MEADOWS_LOOK.ambient);
    expect(r).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThan(b);
    expect(relativeLuminance(MEADOWS_LOOK.ambient)).toBeGreaterThan(
      relativeLuminance(AMBIENT.field),
    );
  });

  it("should light the grass a clearly daylit green: green-led, and well above the hub's dusk", () => {
    const lit = (mean: ArtRgb, look: { tint?: number; lift?: number }, ambient: number) =>
      litEdgeGround(groundMean(mean, look), ambient, 0);
    const meadow = lit(GRASS, MEADOWS_LOOK.ground, MEADOWS_LOOK.ambient);
    const hub = lit(GRASS, {}, AMBIENT.hub);
    const [r, g, b] = channels(meadow);
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
    expect(relativeLuminance(meadow)).toBeGreaterThan(3 * relativeLuminance(hub));
  });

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
    const sheets = new Set(plan().map((p) => p.sheet));
    expect([...sheets].sort()).toEqual(["decal_grass_tuft", "decal_pebbles", "ground_grass"]);
  });

  it("should dress keep-outs with sparse baked trees and rocks", () => {
    expect(MEADOWS_LOOK.dressing.trees.length).toBeGreaterThan(0);
    expect(MEADOWS_LOOK.dressing.rocks.length).toBeGreaterThan(0);
  });
});

describe("the Fen look (FS-T1V3G §C)", () => {
  /** The baked planks' measured mean (ground_planks). */
  const PLANKS: ArtRgb = { r: 72, g: 57, b: 42 };
  const mud = () => lit(tinted(DIRT, FEN_LOOK.ground.trailShade), FEN_LOOK.ground, FEN_LOOK.ambient);

  it("should lay the exterior theme's ground family: trodden dirt, recoloured, lifted and sunk to peat mud (R21)", () => {
    const { tint, lift, trodden, litterShade, trailShade, ...family } = FEN_LOOK.ground;
    expect(family).toEqual(OUTDOOR_GROUND);
    expect(trodden).toBe(true);
    expect(trailShade).toBeDefined();
    expect(litterShade).toBeDefined();
    expect(tint).toBeDefined();
    expect(lift).toBeGreaterThan(0);
  });

  it("should stand dead and drowned trees on its stands, no living canopy, the forest's dead re-tinted wet (R22)", () => {
    const sheets = [...FEN_LOOK.stands.live, ...FEN_LOOK.stands.dead];
    expect(new Set(sheets)).toEqual(new Set(["tree_drowned", "tree_dead", "tree_dead_snag"]));
    expect(Object.keys(FEN_LOOK.stands.tint).sort()).toEqual(["tree_dead", "tree_dead_snag"]);
    expect("dressing" in FEN_LOOK).toBe(false);
  });

  it("should be lit by the Fen's ambient (R19)", () => {
    expect(FEN_LOOK.ambient).toBe(FEN_AMBIENT);
  });

  it("should lay the boardwalks lighter than the mud beside them, so the way through reads (R21)", () => {
    const planks = lit(tinted(PLANKS, FEN_LOOK.fen.boardwalk.shade), FEN_LOOK.ground, FEN_LOOK.ambient);
    expect(relativeLuminance(planks)).toBeGreaterThan(relativeLuminance(mud()));
  });

  it("should strew reeds, toadstools, fallen logs, stumps and bones on its verges, and drift a mist thicker than a light haze (R23, R31)", () => {
    expect(FEN_LOOK.verges.weights.map(([, sheet]) => sheet)).toEqual(["reeds", "toadstools", "fallen_log", "stump", "bone_pile"]);
    expect(FEN_LOOK.mist.alpha).toBeGreaterThan(0.35);
    expect(FEN_LOOK.mist.alpha).toBeLessThanOrEqual(0.6);
  });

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
      expect([look.ambient, look.beyond, "mist" in look]).toEqual([INTERIOR_WORLD_LOOK.ambient, INTERIOR_WORLD_LOOK.beyond, false]);
    }
    expect(fieldLook("varnhold_cellar")).toBe(MEADOWS_LOOK);
    expect("castleFloor" in INTERIOR_WORLD_LOOK).toBe(false);
  });

  it("should lay F1 and F2's halls in flags and F3 and F4's in dressed stone, nothing growing", () => {
    expect(CASTLE_FLOORS.map((floor) => fieldLook(floor).ground.hall)).toEqual(["ground_flags", "ground_flags", "ground_dressed", "ground_dressed"]);
    for (const floor of CASTLE_FLOORS) expect(fieldLook(floor).ground.decals).toBe(false);
  });

  it("should be lit by the tower interior's ambient, darker than a run's (FS-8RBQY §B.6)", () => {
    expect(INTERIOR_WORLD_LOOK.ambient).toBe(TOWER_AMBIENT);
    expect(relativeLuminance(INTERIOR_WORLD_LOOK.ambient)).toBeLessThan(relativeLuminance(AMBIENT.run));
  });

  it("should drift no daylight mist, and fall away to black past its map", () => {
    expect("mist" in INTERIOR_WORLD_LOOK).toBe(false);
    expect(relativeLuminance(INTERIOR_WORLD_LOOK.beyond)).toBeLessThan(relativeLuminance(FEN_LOOK.beyond));
    expect(relativeLuminance(INTERIOR_WORLD_LOOK.beyond)).toBeLessThan(0.01);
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
      expect([look.beyond, "mist" in look, "castleFloor" in look]).toEqual([INTERIOR_WORLD_LOOK.beyond, false, false]);
    }
    expect(fieldLook("tomb_of_nobody")).toBe(MEADOWS_LOOK);
    expect(isInteriorField("ashmar_sands")).toBe(false);
  });

  // §Change: Owner review 2026-12-06 OR9: a little brighter, the tower's dark still the ceiling
  it("should light a tomb at TOMB_AMBIENT, 70-90 % of the tower's dark", () => {
    for (const field of TOMB_FIELDS) expect(fieldLook(field).ambient).toBe(TOMB_AMBIENT);
    expect(relativeLuminance(TOMB_AMBIENT)).toBeGreaterThanOrEqual(0.7 * relativeLuminance(TOWER_AMBIENT));
    expect(relativeLuminance(TOMB_AMBIENT)).toBeLessThanOrEqual(0.9 * relativeLuminance(TOWER_AMBIENT));
  });

  it("should carry the torch at 210 in a tomb and 260 everywhere else (OR9)", () => {
    for (const field of TOMB_FIELDS) expect(torchRadius(fieldLook(field)), field).toBe(210);
    for (const field of ["gentle_meadows", "ashmar_sands", "varnhold_hall", "dev_cellar_1", "forlorn_fen"])
      expect(torchRadius(fieldLook(field)), field).toBe(260);
  });

  it("should cut its walls from the tomb's sandstone sheets, and only a tomb names them", () => {
    for (const field of TOMB_FIELDS) expect(fieldLook(field).walls).toBe(TOMB_WALLS);
    for (const look of Object.values(FIELD_LOOKS).filter((l) => !l.tomb)) expect(look.walls).toBeUndefined();
  });

  // §Change: Owner review 2026-12-06 OR11: its own limestone flags under drifted sand, as baked
  it("should lay the tomb's own limestone floor, untinted, nothing growing, and leave every other interior the tower's flags", () => {
    for (const field of TOMB_FIELDS) {
      const ground = fieldLook(field).ground;
      expect([ground.hall, ground.floor, ground.decals, ground.tint], field).toEqual(["ground_tomb_floor", "ground_tomb_floor", false, undefined]);
    }
    for (const field of ["dev_cellar_1", "varnhold_hall"]) expect(fieldLook(field).ground.hall, field).not.toBe("ground_tomb_floor");
    expect(INTERIOR_WORLD_LOOK.ground.hall).toBe("ground_flags");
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
  const litWater = (look: (typeof WATERS)[number][1]) =>
    channels(lit(manifest.sheets[look.dressing.water.sheet!].mean!, { tint: look.dressing.water.tint }, look.ambient));

  it.each(WATERS)("should lay %s's water as the baked clear water, on a page the field holds", (id, look) => {
    const { sheet } = look.dressing.water;
    expect(sheet).toBe("ground_water");
    const held = new Set(sceneAtlases(manifest, fieldArt(id)));
    for (const atlas of sheetAtlases(manifest.sheets[sheet!])) expect(held.has(atlas), atlas).toBe(true);
  });

  it.each(WATERS)("should keep %s's water a water under its daylight: darker than its lit ground, its blue above the ground's", (_, look) => {
    const ground = channels(lit(look.ground.tint === SANDS_LOOK.ground.tint ? DIRT : GRASS, look.ground, look.ambient));
    const water = litWater(look);
    const luminance = ([r, g, b]: number[]) => relativeLuminance((r << 16) | (g << 8) | b);
    expect(luminance(water)).toBeLessThan(luminance(ground));
    expect(water[2] - water[0]).toBeGreaterThan(ground[2] - ground[0]);
  });

  it("should draw the oasis a little bluer than the Road's stream", () => {
    const [sr, sg, sb] = litWater(SANDS_LOOK);
    const [rr, rg, rb] = litWater(WAYFARERS_LOOK);
    expect(sb / sr).toBeGreaterThan(rb / rr);
    expect(sb / sg).toBeGreaterThan(rb / rg);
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
