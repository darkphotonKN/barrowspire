import { describe, expect, expectTypeOf, it } from "vitest";
import type { Point, Rect } from "@/render/iso";
import { AIN_VESHAN_LOOK, BARRENS_LOOK, INTERIOR_WORLD_LOOK, MEADOWS_LOOK, SANDS_LOOK, WAYFARERS_LOOK } from "./fieldLook";
import {
  ROAD_HALF_WIDTH,
  planDenHollows,
  planKeepOutDressing,
  planRoadHome,
  planStillWater,
  planWaterTiles,
  standInKinds,
  waterJoins,
  type FieldPiece,
  type KeepOut,
  type PropArt,
} from "./fieldDressing";
import { FOREST_GATE, FOREST_SIZE } from "./forest.fixture";
import { planGround } from "./ground";
import { WORLD_PX_PER_TILE } from "@/render/iso/projection";

/**
 * Groves and rocks as the server lays the Meadows' north-west quarter (game-server/game-service/
 * internal/game/meadows_map.go, its StampGroveWide, StampGroveRound, StampGroveSmall, StampRock and
 * StampRockPair placements): a fixture only. The scene reads them from the server's walls, never
 * from a table of its own.
 */
const MEADOWS_KEEP_OUTS: Rect[] = [
  { x: 1150, y: 180, width: 180, height: 120 },
  { x: 250, y: 750, width: 140, height: 140 },
  { x: 1000, y: 620, width: 120, height: 100 },
  { x: 1450, y: 600, width: 180, height: 120 },
  { x: 500, y: 1000, width: 60, height: 50 },
  { x: 1250, y: 450, width: 60, height: 50 },
  { x: 1600, y: 1150, width: 60, height: 50 },
  { x: 1710, y: 1180, width: 50, height: 40 },
];

const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

const SEED = 0x4649_4531;
/** Everything baked, and moving: the art a plan reads its props by, said outright. */
const ALL_BAKED: PropArt = { baked: () => true, still: false };
const plan = () => planKeepOutDressing(MEADOWS_KEEP_OUTS, MEADOWS_LOOK.dressing, SEED, ALL_BAKED);

describe("planKeepOutDressing (FS-X2F2H §Requirements 52, 54)", () => {
  it("should take the art it reads props by from every caller, never a default that skips stand-ins and reduced motion", () => {
    expectTypeOf(planKeepOutDressing).parameter(3).toEqualTypeOf<PropArt>();
  });

  it("should stand a tree cluster or a rock on every keep-out", () => {
    const pieces = plan();
    for (const keepOut of MEADOWS_KEEP_OUTS)
      expect(pieces.some((p) => inside(p.at, keepOut)), JSON.stringify(keepOut)).toBe(true);
  });

  it("should stand nothing on open ground the server lets players walk", () => {
    for (const p of plan())
      expect(MEADOWS_KEEP_OUTS.some((r) => inside(p.at, r)), p.sheet).toBe(true);
  });

  it("should make a big keep-out a cluster of trees, and a small one rocks", () => {
    const pieces = plan();
    const on = (r: Rect) => pieces.filter((p) => inside(p.at, r));
    const trees = new Set(MEADOWS_LOOK.dressing.trees);
    const rocks = new Set(MEADOWS_LOOK.dressing.rocks);

    const grove = on(MEADOWS_KEEP_OUTS[0]);
    expect(grove.filter((p) => trees.has(p.sheet)).length).toBeGreaterThanOrEqual(2);
    expect(grove.filter((p) => trees.has(p.sheet)).every((p) => p.tall)).toBe(true);

    const outcrop = on(MEADOWS_KEEP_OUTS[4]);
    expect(outcrop.length).toBeGreaterThan(0);
    expect(outcrop.every((p) => rocks.has(p.sheet) && !p.tall)).toBe(true);
  });

  it("should stay sparse: a handful of pieces per keep-out", () => {
    const pieces = plan();
    for (const r of MEADOWS_KEEP_OUTS)
      expect(pieces.filter((p) => inside(p.at, r)).length).toBeLessThanOrEqual(5);
  });

  it("should plant the same pieces on every client", () => {
    expect(plan()).toEqual(plan());
  });

  it("should plant a different keep-out differently", () => {
    const [a, b] = [MEADOWS_KEEP_OUTS[0], { ...MEADOWS_KEEP_OUTS[0], x: 1000 }].map((r) =>
      planKeepOutDressing([r], MEADOWS_LOOK.dressing, SEED, ALL_BAKED).map((p) => ({
        x: p.at.x - r.x,
        y: p.at.y,
      })),
    );
    expect(a).not.toEqual(b);
  });

  it("should draw nothing for no keep-outs", () => {
    expect(planKeepOutDressing([], MEADOWS_LOOK.dressing, SEED, ALL_BAKED)).toEqual([]);
  });

  it("should stand low clutter where a grove's trees would go, none of it fading over a player (an interior world)", () => {
    const pieces = planKeepOutDressing(MEADOWS_KEEP_OUTS, INTERIOR_WORLD_LOOK.dressing, SEED, ALL_BAKED);
    const clutter = new Set<string>(INTERIOR_WORLD_LOOK.dressing.clutter);
    expect(pieces.filter((p) => inside(p.at, MEADOWS_KEEP_OUTS[0]) && clutter.has(p.sheet)).length).toBeGreaterThanOrEqual(2);
    expect(pieces.some((p) => p.tall)).toBe(false);
  });
});

describe("planKeepOutDressing by kind (FS-X2F2H §Change: A sprawling Meadows R74, R86)", () => {
  /** The pond, a hedgerow run and a den as the server sends them, with their kinds. */
  const POND: KeepOut = { x: 1700, y: 1800, width: 360, height: 220, dressing: "water" };
  const HEDGE: KeepOut = { x: 1000, y: 900, width: 280, height: 30, dressing: "hedge" };
  /** A den's overhang as the server lays it (StampWolfDen at the first den site), its mouth to the south. */
  const DEN: KeepOut = { x: 620, y: 280, width: 160, height: 90, dressing: "den" };
  const look = MEADOWS_LOOK.dressing;
  const on = (r: Rect, pieces = planKeepOutDressing([r], look, SEED, ALL_BAKED)) =>
    pieces.filter((p) => inside(p.at, r));

  it("should fringe still water with reeds and rim stones, never a tree on it", () => {
    const pieces = on(POND);
    const reeds = pieces.filter((p) => look.water.reeds.includes(p.sheet));
    const rim = pieces.filter((p) => look.water.rim.includes(p.sheet));
    expect(reeds.length).toBeGreaterThanOrEqual(6);
    expect(rim.length).toBeGreaterThanOrEqual(2);
    expect(pieces.every((p) => !look.trees.includes(p.sheet) && !p.tall)).toBe(true);
    // a fringe: every reed toward the edge, the middle left open water
    const mid = { x: POND.x + POND.width / 2, y: POND.y + POND.height / 2 };
    for (const r of reeds) {
      const dx = Math.abs(r.at.x - mid.x) / (POND.width / 2);
      const dy = Math.abs(r.at.y - mid.y) / (POND.height / 2);
      expect(Math.max(dx, dy), JSON.stringify(r.at)).toBeGreaterThan(0.6);
    }
  });

  it("should lay a hedgerow as a dense, low line of growth along its run", () => {
    const pieces = on(HEDGE);
    expect(pieces.length).toBeGreaterThanOrEqual(HEDGE.width / 60);
    expect(pieces.every((p) => look.hedge.growth.includes(p.sheet) && !p.tall)).toBe(true);
    const xs = pieces.map((p) => p.at.x).sort((a, b) => a - b);
    expect(xs[0] - HEDGE.x).toBeLessThan(60);
    expect(HEDGE.x + HEDGE.width - xs[xs.length - 1]).toBeLessThan(60);
  });

  it("should stand a den as a rock overhang at its back with old bones at its mouth, nothing tall", () => {
    const pieces = on(DEN);
    const rocks = pieces.filter((p) => look.den.rocks.includes(p.sheet));
    const bones = pieces.filter((p) => look.den.bones.includes(p.sheet));
    expect(rocks.length).toBeGreaterThanOrEqual(3);
    expect(bones.length).toBeGreaterThanOrEqual(1);
    expect(rocks.length + bones.length).toBe(pieces.length);
    expect(pieces.every((p) => !p.tall)).toBe(true);
    const midY = DEN.y + DEN.height / 2;
    for (const r of rocks) expect(r.at.y, "the overhang stands at the back").toBeLessThan(midY);
    for (const b of bones) expect(b.at.y, "the bones lie at the mouth").toBeGreaterThan(midY);
  });

  it("should stand every kinded piece on its keep-out, never on open ground", () => {
    const pieces = planKeepOutDressing([POND, HEDGE, DEN], look, SEED, ALL_BAKED);
    for (const p of pieces) expect([POND, HEDGE, DEN].some((r) => inside(p.at, r)), p.sheet).toBe(true);
  });

  it("should dress a keep-out of an unknown kind, or one its look has no dressing for, by the size rule", () => {
    const grove = MEADOWS_KEEP_OUTS[0];
    const bySize = planKeepOutDressing([grove], look, SEED, ALL_BAKED);
    expect(planKeepOutDressing([{ ...grove, dressing: "lava" }], look, SEED, ALL_BAKED)).toEqual(bySize);
    const { water: _water, hedge: _hedge, den: _den, ...plain } = look;
    expect(planKeepOutDressing([{ ...grove, dressing: "water" }], plain, SEED, ALL_BAKED)).toEqual(bySize);
    expect(planKeepOutDressing([{ ...grove, dressing: "den" }], plain, SEED, ALL_BAKED)).toEqual(bySize);
    expect(planKeepOutDressing([{ ...grove, dressing: "" }], look, SEED, ALL_BAKED)).toEqual(bySize);
  });

  it("should plant the same kinded dressing on every client", () => {
    expect(planKeepOutDressing([POND, HEDGE, DEN], look, SEED, ALL_BAKED)).toEqual(
      planKeepOutDressing([POND, HEDGE, DEN], look, SEED, ALL_BAKED),
    );
  });

  it("should lay a dark hollow under each den's overhang, at its mouth, inside it, and none elsewhere", () => {
    const hollows = planDenHollows([POND, HEDGE, DEN, MEADOWS_KEEP_OUTS[0]]);
    expect(hollows).toHaveLength(1);
    const [hollow] = hollows;
    expect(hollow.x - hollow.radiusX).toBeGreaterThanOrEqual(DEN.x);
    expect(hollow.x + hollow.radiusX).toBeLessThanOrEqual(DEN.x + DEN.width);
    expect(hollow.y - hollow.radiusY).toBeGreaterThanOrEqual(DEN.y);
    expect(hollow.y + hollow.radiusY).toBeLessThanOrEqual(DEN.y + DEN.height);
    expect(hollow.x).toBe(DEN.x + DEN.width / 2);
    expect(hollow.y, "toward the mouth").toBeGreaterThan(DEN.y + DEN.height / 2);
  });
});

describe("planKeepOutDressing: the Barrens' keep-outs by kind (FS-94CK3 §J R52)", () => {
  /** As `barrens_map.go` lays them (varnhold.golden.json): an L of a ruin, a watchtower, a statue, a cairn. */
  const RUIN_ALONG_Y: KeepOut = { x: 380, y: 1640, width: 30, height: 180, dressing: "ruin" };
  const RUIN_ALONG_X: KeepOut = { x: 490, y: 1640, width: 120, height: 30, dressing: "ruin" };
  const STATUE: KeepOut = { x: 2500, y: 650, width: 60, height: 60, dressing: "statue" };
  const look = BARRENS_LOOK.dressing;
  const on = (r: Rect) => planKeepOutDressing([r], look, SEED, ALL_BAKED).filter((p) => inside(p.at, r));
  const middle = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

  it("should stand a crumbled wall along a ruin's long side, a piece a tile, a pier at each end", () => {
    for (const [ruin, axis, long] of [
      [RUIN_ALONG_Y, "y", RUIN_ALONG_Y.height],
      [RUIN_ALONG_X, "x", RUIN_ALONG_X.width],
    ] as const) {
      const pieces = on(ruin);
      const walls = pieces.filter((p) => p.sheet === `${look.ruin.stem}_${axis}`);
      const piers = pieces.filter((p) => look.ruin.pier.includes(p.sheet));
      expect(walls.length).toBe(Math.max(1, Math.round(long / 40)));
      expect(piers).toHaveLength(2);
      expect(walls.length + piers.length).toBe(pieces.length);
      expect(pieces.every((p) => p.tall)).toBe(true);
      // on the rect's centre line
      for (const p of pieces) expect(axis === "x" ? p.at.y : p.at.x).toBe(axis === "x" ? middle(ruin).y : middle(ruin).x);
    }
  });

  // the coordinator's ruling (2026-12-06): one server `statue` kind, its look the field's
  it("should draw a kind by the field's own look, so the same `statue` reads as each field has it", () => {
    const buried = { ...look, props: { statue: { sheet: "statue_half_buried", tall: false } } };
    expect(planKeepOutDressing([STATUE], buried, SEED, ALL_BAKED).map((p) => p.sheet)).toEqual(["statue_half_buried"]);
    // a look with no prop for the kind dresses it by size, as before
    expect(planKeepOutDressing([STATUE], MEADOWS_LOOK.dressing, SEED, ALL_BAKED)).toEqual(
      planKeepOutDressing([{ ...STATUE, dressing: undefined }], MEADOWS_LOOK.dressing, SEED, ALL_BAKED),
    );
  });

  it("should stand a grove as dead trees and a small keep-out as rocks", () => {
    const grove = planKeepOutDressing([MEADOWS_KEEP_OUTS[0]], look, SEED, ALL_BAKED);
    expect(grove.filter((p) => p.tall).every((p) => ["tree_dead", "tree_dead_snag"].includes(p.sheet))).toBe(true);
    expect(grove.filter((p) => p.tall).length).toBeGreaterThanOrEqual(2);
    expect(planKeepOutDressing([MEADOWS_KEEP_OUTS[4]], look, SEED, ALL_BAKED).every((p) => p.sheet === "rock")).toBe(true);
  });
});

describe("planKeepOutDressing: the Sands' keep-outs by kind (FS-RSRDG §E R32)", () => {
  /** As `ashmar_sands_map.go`'s stamps lay them (field_stamps.go), placed: one of each kind. */
  const OUTCROP: KeepOut = { x: 480, y: 460, width: 80, height: 50, dressing: "outcrop" };
  const OASIS: KeepOut = { x: 2830, y: 2900, width: 340, height: 200, dressing: "water" };
  const look = SANDS_LOOK.dressing;
  const sheets = (r: KeepOut) => planKeepOutDressing([r], look, SEED, ALL_BAKED).map((p) => p.sheet);

  it("should stand an outcrop as a group of sandstone outcrops on its keep-out, low", () => {
    const pieces = planKeepOutDressing([OUTCROP], look, SEED, ALL_BAKED);
    expect(pieces.length).toBeGreaterThanOrEqual(1);
    expect(pieces.every((p) => p.sheet === "desert_outcrop" && !p.tall && inside(p.at, OUTCROP))).toBe(true);
  });

  it("should draw a keep-out with no kind, or one the look does not know, as sandstone outcrops, small or large", () => {
    const large: KeepOut = { x: 1000, y: 1000, width: 300, height: 240 };
    const rects: KeepOut[] = [{ ...OUTCROP, dressing: undefined }, { ...OUTCROP, dressing: "sandstorm" }, large, { ...large, dressing: "constructor" }];
    for (const rect of rects) {
      expect(sheets(rect).length, rect.dressing).toBeGreaterThanOrEqual(1);
      expect(new Set(sheets(rect)), rect.dressing).toEqual(new Set(["desert_outcrop"]));
    }
  });

  it("should lay the oasis as still water with reeds at its edge, nothing standing in it", () => {
    expect(planStillWater([OASIS])).toHaveLength(1);
    const pieces = planKeepOutDressing([OASIS], look, SEED, ALL_BAKED);
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.every((p) => p.sheet === "desert_reeds" && !p.tall)).toBe(true);
  });
});

describe("planKeepOutDressing: the Sands' cleft cliffs (FS-R1SG7 §H R35)", () => {
  /** `StampCleft` laid on the cleft gate (5240, 4140): two flanks running north to south and a back. */
  const WEST_FLANK: KeepOut = { x: 4940, y: 3940, width: 200, height: 360, dressing: "cliff" };
  const EAST_FLANK: KeepOut = { x: 5340, y: 3940, width: 200, height: 360, dressing: "cliff" };
  const BACK: KeepOut = { x: 5140, y: 4240, width: 200, height: 60, dressing: "cliff" };
  const look = SANDS_LOOK.dressing;
  const baked = (sheet: string) => sheet === "wild_cliff";

  it("should lay each cliff as a joining run of wild_cliff along its long side, standing tall, its face by that axis", () => {
    for (const [rect, axis] of [[WEST_FLANK, "y"], [EAST_FLANK, "y"], [BACK, "x"]] as const) {
      const pieces = planKeepOutDressing([rect], look, SEED, { baked, still: false });
      const long = axis === "x" ? rect.width : rect.height;
      // a length every 80 world px at most, so the run never breaks between its pieces
      expect(pieces.length).toBeGreaterThanOrEqual(long / 80);
      expect(pieces.every((p) => p.sheet === "wild_cliff" && p.animation === axis && p.tall && inside(p.at, rect))).toBe(true);
      const along = pieces.map((p) => (axis === "x" ? p.at.x : p.at.y)).sort((a, b) => a - b);
      for (let i = 1; i < along.length; i++) expect(along[i] - along[i - 1]).toBeLessThanOrEqual(80);
      expect(new Set(pieces.map((p) => (axis === "x" ? p.at.y : p.at.x))).size).toBe(1);
    }
  });

  it("should vary the run's lengths among the bake's joining variants, the same on every client", () => {
    const run = () => planKeepOutDressing([WEST_FLANK, EAST_FLANK, BACK], look, SEED, { baked, still: false });
    expect(new Set(run().map((p) => p.index % 3)).size).toBeGreaterThan(1);
    expect(run()).toEqual(run());
  });

  it("should stand desert_outcrop along the run in its place until wild_cliff is baked", () => {
    const pieces = planKeepOutDressing([WEST_FLANK, BACK], look, SEED, { baked: () => false, still: false });
    expect(pieces.length).toBeGreaterThanOrEqual(5 + 3);
    expect(pieces.every((p) => p.sheet === "desert_outcrop" && p.animation === undefined && p.tall)).toBe(true);
  });
});

describe("planKeepOutDressing: Ain Veshan's keep-outs by kind (FS-R1SG7 §G R26)", () => {
  /** One of each of the town's kinds, as `ain_veshan_map.go` lays them: a fixture only. */
  const FOUNTAIN: KeepOut = { x: 1500, y: 1100, width: 200, height: 200, dressing: "fountain" };
  const KINDS: KeepOut[] = [
    FOUNTAIN,
    { x: 1300, y: 950, width: 60, height: 60, dressing: "shrine" },
    { x: 1800, y: 950, width: 60, height: 60, dressing: "shaft" },
    { x: 1900, y: 1300, width: 60, height: 60, dressing: "dovecote" },
    { x: 900, y: 600, width: 40, height: 40, dressing: "palm" },
    { x: 400, y: 400, width: 40, height: 40, dressing: "sandstorm" },
  ];
  const look = AIN_VESHAN_LOOK.dressing;
  const all = () => true;
  const none = () => false;

  it("should stand each kind as its own sheet once baked, the fountain playing its flow, an unknown kind as sandstone", () => {
    const pieces = planKeepOutDressing(standInKinds(KINDS, look, all), look, SEED, { baked: all, still: false });
    expect(pieces.map((p) => p.sheet)).toEqual(["veshan_fountain", "veshan_shrine", "veshan_shaft", "veshan_dovecote", "desert_palm", "desert_outcrop"]);
    expect(pieces[0]).toMatchObject({ animation: "flow", index: 0, loop: true, at: { x: 1600, y: 1200 } });
    expect(pieces.slice(1).every((p) => p.loop === undefined)).toBe(true);
    expect(planStillWater(standInKinds(KINDS, look, all))).toEqual([]);
  });

  it("should draw each in its stand-in until its sheet is baked: the fountain as water filling its rect", () => {
    const kept = standInKinds(KINDS, look, none);
    expect(kept[0]).toEqual({ ...FOUNTAIN, dressing: "water" });
    expect(planStillWater(kept)).toHaveLength(1);
    const pieces = planKeepOutDressing(kept, look, SEED, { baked: none, still: false });
    const standing = pieces.filter((p) => p.sheet !== "desert_reeds");
    expect(standing.map((p) => p.sheet)).toEqual(["desert_stele", "desert_well_stone", "desert_obelisk", "desert_palm", "desert_outcrop"]);
    expect(pieces.every((p) => p.loop === undefined && p.animation === undefined)).toBe(true);
    // the reeds stand at the fountain's water, none of it in the plain kinds' rects
    expect(pieces.filter((p) => p.sheet === "desert_reeds").every((p) => inside(p.at, FOUNTAIN))).toBe(true);
  });

  it("should show the fountain's flow at its first frame, never playing it, under reduced motion", () => {
    const [fountain] = planKeepOutDressing([FOUNTAIN], look, SEED, { baked: all, still: true });
    expect(fountain).toMatchObject({ sheet: "veshan_fountain", animation: "flow", index: 0 });
    expect(fountain.loop).toBeUndefined();
  });

  it("should leave every other field's keep-outs as their kinds, whatever is baked", () => {
    const statue: KeepOut = { x: 0, y: 0, width: 100, height: 100, dressing: "statue" };
    expect(standInKinds([statue], SANDS_LOOK.dressing, none)).toEqual([statue]);
  });
});

describe("planKeepOutDressing: the Road's camps (FS-W7RM2 §F R28, R30)", () => {
  /** A bandit camp as `StampBanditCamp` lays it (field_stamps.go), its fire on `at`: the fire, then its two tents. */
  const camp = (at: Point): KeepOut[] => [
    { x: at.x - 24, y: at.y - 24, width: 48, height: 48, dressing: "camp_fire" },
    { x: at.x + 40, y: at.y - 130, width: 80, height: 60, dressing: "tent" },
    { x: at.x - 150, y: at.y + 30, width: 80, height: 60, dressing: "tent" },
  ];
  const FIRE = { x: 2000, y: 1500 };
  const look = WAYFARERS_LOOK.dressing;
  const middle = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const extras = (pieces: readonly FieldPiece[]) =>
    pieces.filter((p) => p.sheet === "bedroll" || look.camp.crates.includes(p.sheet));

  it("should draw a camp_fire as the campfire on its middle, lit as a torch is, never fading over a player", () => {
    const [fire] = camp(FIRE);
    const piece = planKeepOutDressing([fire], look, SEED, ALL_BAKED).find((p) => p.sheet === "campfire");
    expect(piece).toMatchObject({ at: middle(fire), tall: false });
    expect(piece?.light?.flicker).toBeGreaterThan(0);
  });

  it("should draw a tent as a tent on its middle, its variant (canvas | hide) fixed by its position", () => {
    const variants = new Set<string | undefined>();
    for (let i = 0; i < 12; i++) {
      const tent = camp({ x: 900 + 377 * i, y: 700 + 211 * i })[1];
      const pieces = planKeepOutDressing([tent], look, SEED, ALL_BAKED);
      expect(pieces).toHaveLength(1);
      expect(pieces[0]).toMatchObject({ sheet: "tent", at: middle(tent), tall: false });
      expect(["canvas", "hide"]).toContain(pieces[0].animation);
      expect(planKeepOutDressing([tent], look, SEED, ALL_BAKED)[0].animation).toBe(pieces[0].animation);
      variants.add(pieces[0].animation);
    }
    expect(variants).toEqual(new Set(["canvas", "hide"]));
  });

  it("should lay 1-3 of the town's crates and a bedroll round each fire, off the fire and its tents, low", () => {
    for (let i = 0; i < 12; i++) {
      const at = { x: 1200 + 331 * i, y: 900 + 173 * i };
      const keepOuts = camp(at);
      const round = extras(planKeepOutDressing(keepOuts, look, SEED, ALL_BAKED));
      const crates = round.filter((p) => p.sheet !== "bedroll");
      expect(round.filter((p) => p.sheet === "bedroll")).toHaveLength(1);
      expect(crates.length).toBeGreaterThanOrEqual(1);
      expect(crates.length).toBeLessThanOrEqual(3);
      for (const p of round) {
        expect(p.tall).toBe(false);
        expect(keepOuts.some((k) => inside(p.at, k)), JSON.stringify(p)).toBe(false);
        expect(Math.hypot(p.at.x - at.x, p.at.y - at.y)).toBeLessThanOrEqual(140);
      }
    }
  });

  it("should lay a camp's crates and bedroll the same on every client and every arrival of its walls, and each camp differently", () => {
    const keepOuts = camp(FIRE);
    const first = extras(planKeepOutDressing(keepOuts, look, SEED, ALL_BAKED));
    expect(extras(planKeepOutDressing(keepOuts, look, SEED, ALL_BAKED))).toEqual(first);
    // a second arrival, its walls sent in another order
    expect(extras(planKeepOutDressing([...keepOuts].reverse(), look, SEED, ALL_BAKED))).toEqual(first);
    const shape = (at: Point) =>
      JSON.stringify(extras(planKeepOutDressing(camp(at), look, SEED, ALL_BAKED)).map((p) => [p.sheet, p.at.x - at.x, p.at.y - at.y]));
    const shapes = new Set([0, 1, 2, 3, 4, 5].map((i) => shape({ x: 1000 + 613 * i, y: 800 + 257 * i })));
    expect(shapes.size).toBeGreaterThan(1);
  });
});

describe("planStillWater (FS-X2F2H §Change: A sprawling Meadows R86)", () => {
  it("should lay a water surface on each water keep-out only, inside it", () => {
    const pond: KeepOut = { x: 100, y: 200, width: 360, height: 220, dressing: "water" };
    const surfaces = planStillWater([pond, MEADOWS_KEEP_OUTS[0], { ...pond, x: 900, dressing: "hedge" }]);
    expect(surfaces).toHaveLength(1);
    const [s] = surfaces;
    expect(s.x).toBeGreaterThanOrEqual(pond.x);
    expect(s.y).toBeGreaterThanOrEqual(pond.y);
    expect(s.x + s.width).toBeLessThanOrEqual(pond.x + pond.width);
    expect(s.y + s.height).toBeLessThanOrEqual(pond.y + pond.height);
    expect(s.width * s.height).toBeGreaterThan(0.6 * pond.width * pond.height);
    // a lone pond: banks all round, every corner rounded
    expect(s.banks).toEqual(["north", "east", "south", "west"]);
    for (const r of Object.values(s.corners)) expect(r).toBeGreaterThan(0);
  });

  it("should lay none without water", () => {
    expect(planStillWater(MEADOWS_KEEP_OUTS)).toEqual([]);
  });
});

describe("a stream of water keep-outs (FS-W7RM2 §F R26)", () => {
  /** A stream run as StampStreamRun lays it: 100 wide, 200 long, drifting 20 px east per rect; then a gap. */
  const RUN: KeepOut[] = [0, 1, 2].map((i) => ({ x: 4290 + 20 * i, y: 200 * i, width: 100, height: 200, dressing: "water" }));
  const PAST_GAP: KeepOut = { x: 4330, y: 920, width: 100, height: 200, dressing: "water" };
  const STREAM = [...RUN, PAST_GAP];
  const look = MEADOWS_LOOK.dressing;

  it("should run the water on across every join, with no bank and no rounding where one rect meets the next", () => {
    const [first, middle, last, alone] = planStillWater(STREAM);
    // the joined sides reach their keep-out's edge, so the water carries on into the next
    expect(first.y + first.height).toBe(RUN[0].y + RUN[0].height);
    expect(middle.y).toBe(RUN[1].y);
    expect(middle.y + middle.height).toBe(RUN[1].y + RUN[1].height);
    expect(last.y).toBe(RUN[2].y);
    expect(first.banks).toEqual(["north", "east", "west"]);
    expect(middle.banks).toEqual(["east", "west"]);
    expect(last.banks).toEqual(["east", "south", "west"]);
    expect(middle.corners).toEqual({ tl: 0, tr: 0, br: 0, bl: 0 });
    expect(first.corners.bl).toBe(0);
    expect(first.corners.tl).toBeGreaterThan(0);
    // across a gap the banks break: the rect past it stands alone, banked and rounded all round
    expect(alone.banks).toHaveLength(4);
    expect(alone.y).toBeGreaterThan(PAST_GAP.y);
  });

  it("should line only the stream's banks with reeds and stones, none across a join", () => {
    const pieces = planKeepOutDressing(STREAM, look, SEED, ALL_BAKED);
    const middle = RUN[1];
    const own = pieces.filter((p) => inside(p.at, middle));
    expect(own.length).toBeGreaterThan(0);
    // along its banks (east and west) only, never along its joined north and south
    for (const p of own) {
      const toBank = Math.min(p.at.x - middle.x, middle.x + middle.width - p.at.x);
      expect(toBank, JSON.stringify(p.at)).toBeLessThan(10);
    }
    expect(pieces.every((p) => !p.tall && STREAM.some((r) => inside(p.at, r)))).toBe(true);
  });

  it("should leave a lone pond's fringe as it was", () => {
    const pond: KeepOut = { x: 1700, y: 1800, width: 360, height: 220, dressing: "water" };
    expect(planKeepOutDressing([pond, RUN[0]], look, SEED, ALL_BAKED).filter((p) => inside(p.at, pond))).toEqual(
      planKeepOutDressing([pond], look, SEED, ALL_BAKED),
    );
  });

  it("should join only water rects that meet edge to edge along enough of a side", () => {
    const corner: KeepOut = { x: 4390, y: 200, width: 100, height: 200, dressing: "water" };
    const grove: KeepOut = { x: 4290, y: 200, width: 100, height: 200 };
    const joins = waterJoins([RUN[0], corner, grove]);
    expect(joins[0]).toEqual({ north: false, east: false, south: false, west: false });
    expect(joins[2]).toEqual({ north: false, east: false, south: false, west: false });
  });
});

describe("planWaterTiles (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06)", () => {
  const T = WORLD_PX_PER_TILE;
  const SHEET = "ground_water";
  const pond: KeepOut = { x: 100, y: 200, width: 360, height: 220, dressing: "water" };
  const RUN: KeepOut[] = [0, 1, 2].map((i) => ({ x: 4290 + 20 * i, y: 200 * i, width: 100, height: 200, dressing: "water" }));

  it("should lay the baked water a tile at a time over each surface, edge to edge and no further", () => {
    const [surface] = planStillWater([pond]);
    const tiles = planWaterTiles([surface], SHEET, SEED);
    const cols = Math.ceil(surface.width / T);
    const rows = Math.ceil(surface.height / T);
    expect(tiles).toHaveLength(cols * rows);
    for (const t of tiles) {
      expect(t.sheet).toBe(SHEET);
      expect(t.animation).toBe("variants");
      expect(inside(t.at, surface), JSON.stringify(t.at)).toBe(true);
    }
    // a tile's half either side of each outer centre reaches the surface's edge, never past it
    const xs = tiles.map((t) => t.at.x);
    const ys = tiles.map((t) => t.at.y);
    expect(Math.min(...xs) - surface.width / cols / 2).toBeCloseTo(surface.x);
    expect(Math.max(...xs) + surface.width / cols / 2).toBeCloseTo(surface.x + surface.width);
    expect(Math.min(...ys) - surface.height / rows / 2).toBeCloseTo(surface.y);
    expect(Math.max(...ys) + surface.height / rows / 2).toBeCloseTo(surface.y + surface.height);
    // its variants by hash: not one tile repeated
    expect(new Set(tiles.map((t) => t.index % 3)).size).toBeGreaterThan(1);
  });

  it("should keep the open water whole and soften it on its banks, softest at a corner between two banks", () => {
    const [surface] = planStillWater([pond]);
    const tiles = planWaterTiles([surface], SHEET, SEED);
    const cols = Math.ceil(surface.width / T);
    const rows = Math.ceil(surface.height / T);
    const step = { x: surface.width / cols, y: surface.height / rows };
    const onEdge = (t: { at: Point }) => {
      const i = Math.round((t.at.x - surface.x) / step.x - 0.5);
      const j = Math.round((t.at.y - surface.y) / step.y - 0.5);
      return Number(i === 0 || i === cols - 1) + Number(j === 0 || j === rows - 1);
    };
    const middle = tiles.filter((t) => onEdge(t) === 0);
    const sides = tiles.filter((t) => onEdge(t) === 1);
    const corners = tiles.filter((t) => onEdge(t) === 2);
    expect(middle.length).toBeGreaterThan(0);
    expect(corners).toHaveLength(4);
    for (const t of middle) expect(t.alpha).toBeUndefined();
    for (const t of sides) {
      expect(t.alpha).toBeGreaterThan(0.3);
      expect(t.alpha).toBeLessThan(0.8);
    }
    const softestSide = Math.min(...sides.map((t) => t.alpha!));
    for (const t of corners) expect(t.alpha).toBeLessThan(softestSide);
  });

  it("should run a stream's water on whole across its joins, softening only its banks", () => {
    const middle = planStillWater(RUN)[1];
    const tiles = planWaterTiles([middle], SHEET, SEED);
    const step = middle.width / Math.ceil(middle.width / T);
    for (const t of tiles) {
      const onBank = t.at.x - middle.x < step || middle.x + middle.width - t.at.x < step;
      if (onBank) expect(t.alpha, JSON.stringify(t.at)).toBeLessThan(1);
      else expect(t.alpha, JSON.stringify(t.at)).toBeUndefined();
    }
  });

  it("should lay the same tiles on every client, and none without a surface", () => {
    const surfaces = planStillWater([pond, ...RUN]);
    expect(planWaterTiles(surfaces, SHEET, SEED)).toEqual(planWaterTiles(surfaces, SHEET, SEED));
    expect(planWaterTiles([], SHEET, SEED)).toEqual([]);
  });
});

describe("planRoadHome (FS-X2F2H §Requirements 51, 54)", () => {
  /** The Meadows' entrance gate at the middle of its west edge, as the server broadcasts it (R64). */
  const GATE = { x: 40, y: 1300 };
  const RANGE = 80;
  const road = planRoadHome(GATE);

  it("should run a road through the gate and off the west edge", () => {
    expect(road.paths.some((p) => inside(GATE, p))).toBe(true);
    expect(Math.min(...road.paths.map((p) => p.x))).toBeLessThan(0);
    for (const p of road.paths) expect(p.height).toBe(2 * ROAD_HALF_WIDTH);
  });

  it("should lay the road to the map's edge and nothing past it, the edge fading into the tint (FS-KSD6K §Requirements 16)", () => {
    expect(road).not.toHaveProperty("aprons");
    const tiles = planGround({ width: 400, height: 2600, kind: "field", ...road });
    expect(tiles.every((t) => t.at.x > 0 && t.at.y > 0)).toBe(true);
    // the edge row of the road is still dirt: the ground's own fade ends it, not a gap
    const edge = tiles.find((t) => t.at.x === 20 && t.at.y === GATE.y)!;
    expect(edge.sheet).toBe("ground_dirt");
  });

  it("should stand the signpost beside the road, at the gate, inside the map", () => {
    const { signpost } = road;
    expect(Math.hypot(signpost.x - GATE.x, signpost.y - GATE.y)).toBeLessThanOrEqual(RANGE * 1.5);
    expect(signpost.x).toBeGreaterThan(0);
    expect(road.paths.some((p) => inside(signpost, p))).toBe(false);
  });
});

describe("planRoadHome at a gate on another edge (FS-3QHQZ §Requirements 14: the Forest's mouth is east)", () => {
  /** The Forest's entrance gate, inside the mouth on its east edge, toward the hub. */
  const SIZE = FOREST_SIZE;
  const GATE = FOREST_GATE;
  const road = planRoadHome(GATE, SIZE);

  it("should run the road through the gate and off the east edge, not across the map", () => {
    expect(road.paths.some((p) => inside(GATE, p))).toBe(true);
    for (const p of road.paths) {
      expect(p.x + p.width).toBeGreaterThan(SIZE.width);
      expect(p.x).toBeGreaterThan(SIZE.width / 2);
    }
  });

  it("should lay nothing past the east edge (FS-KSD6K §Requirements 16)", () => {
    expect(road).not.toHaveProperty("aprons");
    const tiles = planGround({ ...SIZE, kind: "field", ...road });
    expect(tiles.every((t) => t.at.x < SIZE.width)).toBe(true);
  });

  it("should stand the signpost beside the road, inside the map, on the gate's inward side", () => {
    expect(road.signpost.x).toBeLessThan(GATE.x);
    expect(Math.hypot(road.signpost.x - GATE.x, road.signpost.y - GATE.y)).toBeLessThanOrEqual(120);
    expect(road.paths.some((p) => inside(road.signpost, p))).toBe(false);
  });

  it("should keep a west-edge gate's road as it was", () => {
    expect(planRoadHome({ x: 40, y: 1300 }, { width: 4000, height: 2600 })).toEqual(
      planRoadHome({ x: 40, y: 1300 }),
    );
  });
});

