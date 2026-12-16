import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projectedBounds, worldToScreen, type Point } from "@/render/iso/projection";
import type { WallState } from "@/types/gameState";
import {
  HUB_APPROACHES,
  HUB_APRONS,
  HUB_BEYOND_EDGE,
  HUB_BEYOND_EDGE_FENCES,
  HUB_CAMERA_MARGIN,
  HUB_CARTS,
  HUB_CHAPEL_LANE,
  HUB_CRATES,
  HUB_DOOR_SPURS,
  HUB_DRESSING,
  HUB_FENCES,
  HUB_GATE_DRESSING,
  HUB_GRAVEYARD_SPUR,
  HUB_KEEP_OUT,
  HUB_MEADOWS_DAYLIGHT,
  HUB_PATHS,
  HUB_SIZE,
  HUB_SPIRE_FACADE,
  HUB_SPIRE_FACADE_FRAME,
  HUB_STALLS,
  HUB_WASHING_LINE,
  HUB_WELL,
  HUB_WILD_KEEP_CLEAR,
  beyondEdgeTint,
  fenceFootprint,
  fenceSegments,
  keepOutBreaches,
  spotFootprint,
  type FenceRun,
  type Footprint,
  type PropSpot,
} from "./hubKeepOut";
import { HUB_TRIAL_GATE } from "./hubCover";
import { GRAVEYARD_GAP, HUB_GRAVEYARD, HUB_GRAVEYARD_WALL, HUB_WAYSIDE_CROSS } from "./hubGraveyard";
import { townDoorGap, townDoorStrip, townWalls, type TownDoorGap } from "./hubTown.fixture";
import { HUB_TOWN_GOLDEN } from "./hubTownGolden";
import { ROOF_EAVE } from "./roofs";
import { WILD_DUSK, pastEdge, wildDuskShade } from "./ground";

/**
 * The town's buildings, from the golden of game-server/game-service/internal/game/hub_map.go
 * (hubBuildings): the Inn, the Quartermaster's store, the smithy and the chapel (FS-B0H2D R1–R3,
 * FS-R4MYX R2), walled 20 thick as addHubBuilding does, the wall on each door face cut in two
 * around the door gap the golden records (R9; FS-R4MYX R6; hubTown.fixture.ts, the Inn's off
 * centre by ADR-0073, the chapel's in its east wall), and the bell tower's one wall (FS-R4MYX T9), so K1 keeps
 * dressing off it. Furnishings are not used here: they stand indoors, and this checks the
 * outdoor dressing. The scene takes its walls from the server; the golden lets the keep-out rule
 * be checked at review against the town hub_map.go actually lays out.
 */
const HUB_BUILDINGS = HUB_TOWN_GOLDEN.buildings.map(({ x, y, w, h }): Rect4 => [x, y, w, h]);
const CHAPEL = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Chapel")!;
/**
 * Each building's door gap as the server cuts it (the golden's), as the span along its door
 * face's line and its sill.
 */
const DOOR_GAPS = HUB_TOWN_GOLDEN.buildings.map(townDoorGap);
const HUB_WALLS: WallState[] = townWalls();
/**
 * blocked() clears what a building looks like, eave included: HubScene's ROOF_EAVE, the same
 * overhang the roofs are laid with.
 */
const EAVE = ROOF_EAVE;

const breaches = (fp: Footprint) => keepOutBreaches(fp, HUB_WALLS, EAVE);

/** A footprint's square, as [x, y, w, h]. */
function squareOf(fp: Footprint): Rect4 {
  const x = Math.min(fp.from.x, fp.to.x) - fp.r;
  const y = Math.min(fp.from.y, fp.to.y) - fp.r;
  return [x, y, Math.abs(fp.to.x - fp.from.x) + 2 * fp.r, Math.abs(fp.to.y - fp.from.y) + 2 * fp.r];
}

/** Rects that meet, edges included. */
const touches = (a: Rect4, b: Rect4) =>
  a[0] <= b[0] + b[2] && b[0] <= a[0] + a[2] && a[1] <= b[1] + b[3] && b[1] <= a[1] + a[3];

/** Interiors overlap: rects that only share an edge do not. */
const crosses = (a: Rect4, b: Rect4) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/**
 * Indoors, or under a roof's eave: K1 tests the walls, and a town building can now be walked
 * into, so a spot clear of every wall can still stand on a room's floor (FS-B0H2D R24).
 */
const indoors = (fp: Footprint) =>
  HUB_BUILDINGS.some(([x, y, w, h]) => crosses(squareOf(fp), [x - EAVE, y - EAVE, w + 2 * EAVE, h + 2 * EAVE]));

/**
 * The ground in front of a door gap a player walks out onto: the gap's width, 80 deep beyond the
 * sill, on the door's face (R5; FS-R4MYX R10).
 */
const THRESHOLD = 80;
const thresholds: Rect4[] = DOOR_GAPS.map((g) => townDoorStrip(g, THRESHOLD, "outside"));

const label = (s: PropSpot) => `${s.sheet} at (${s.at.x}, ${s.at.y})`;

type Rect4 = readonly [number, number, number, number];

/** A footprint whose whole square lies outside the map: dressing drawn beyond the edge. */
function beyondTheEdge(fp: Footprint): boolean {
  const x0 = Math.min(fp.from.x, fp.to.x) - fp.r;
  const x1 = Math.max(fp.from.x, fp.to.x) + fp.r;
  const y0 = Math.min(fp.from.y, fp.to.y) - fp.r;
  const y1 = Math.max(fp.from.y, fp.to.y) + fp.r;
  return x1 < 0 || y1 < 0 || x0 > HUB_SIZE.width || y0 > HUB_SIZE.height;
}

describe("the hub keep-out constants (FS-KYPQ9 §A.3)", () => {
  it("is the smallest multiple of 100 deep that holds the town, its tower, its graveyard and its paths, and no more than 2200 (FS-R4MYX R1, T4 as amended, A5)", () => {
    const tower = HUB_TOWN_GOLDEN.bellTower;
    const bottoms = [
      ...HUB_TOWN_GOLDEN.buildings.map((b) => b.y + b.h),
      tower.y + tower.h,
      ...HUB_TOWN_GOLDEN.fixedResidents.map((r) => r.y),
      ...HUB_KEEP_OUT.wander.map((q) => q.y + q.height),
      ...HUB_PATHS.map(([, y, , h]) => y + h),
      ...[...HUB_GRAVEYARD, ...HUB_GRAVEYARD_WALL, HUB_WAYSIDE_CROSS].map((s) => s.at.y + s.r),
    ];
    const deepest = Math.max(...bottoms);
    expect(deepest).toBeLessThanOrEqual(HUB_SIZE.height);
    expect(deepest).toBeGreaterThan(HUB_SIZE.height - 100);
  });
});

describe("residents keep clear of function NPCs (FS-MRZH7 §Requirements 9)", () => {
  // a function NPC's talk range plus a margin, so nobody wanders onto who a player came to see
  const CLEARANCE = HUB_KEEP_OUT.npcs.clearance + 40;

  it("keeps every resident's quarter out of every function NPC's talk range", () => {
    const close = HUB_KEEP_OUT.wander.flatMap((q) =>
      HUB_KEEP_OUT.npcs.at.flatMap((at) => {
        const dx = Math.max(q.x - at.x, 0, at.x - (q.x + q.width));
        const dy = Math.max(q.y - at.y, 0, at.y - (q.y + q.height));
        return Math.hypot(dx, dy) < CLEARANCE ? [`${q.name} near (${at.x}, ${at.y})`] : [];
      }),
    );
    expect(close).toEqual([]);
  });
});

describe("every hub prop clears K1–K8 (FS-KYPQ9 §A.4, §A.5; FS-0XMCP R20)", () => {
  const spots: PropSpot[] = [
    HUB_WELL,
    ...HUB_STALLS,
    ...HUB_CARTS,
    ...HUB_CRATES,
    ...HUB_DRESSING,
    ...HUB_WASHING_LINE.posts,
    ...HUB_GATE_DRESSING,
  ];

  it("keeps every prop and fence clear of K1–K8", () => {
    const breached = [
      ...spots.map((s) => [label(s), breaches(spotFootprint(s))] as const),
      ...HUB_FENCES.map((f) => [`fence run from (${f.at.x}, ${f.at.y})`, breaches(fenceFootprint(f))] as const),
    ].flatMap(([what, b]) => (b.length ? [`${what}: ${b.join(", ")}`] : []));
    expect(breached).toEqual([]);
  });

  const outdoor: [string, Footprint][] = [
    ...spots.map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
    ...HUB_FENCES.map((f) => [`fence run from (${f.at.x}, ${f.at.y})`, fenceFootprint(f)] as [string, Footprint]),
  ];

  it("keeps every outdoor prop and fence off every room's floor (FS-B0H2D R24)", () => {
    expect(outdoor.filter(([, fp]) => indoors(fp)).map(([what]) => what)).toEqual([]);
  });

  it("keeps every outdoor prop and fence clear of every door gap's threshold (FS-B0H2D R5, R24)", () => {
    expect(outdoor.filter(([, fp]) => thresholds.some((t) => crosses(squareOf(fp), t))).map(([what]) => what)).toEqual([]);
  });
});

describe("the keep-out check catches a bad placement", () => {
  it("flags a fence run whose start clears but whose span crosses a path (K2)", () => {
    // starts west of the main path's west edge (x 940), runs east across it
    const run: FenceRun = { at: { x: 880, y: 560 }, length: 120, axis: "x", r: 20 };
    expect(breaches(spotFootprint({ sheet: "fence_post", at: run.at, r: run.r }))).toEqual([]);
    expect(breaches(fenceFootprint(run))).toContain("K2");
  });

  it.each([
    ["K1 inside a building's eave", { x: 700, y: 500 }, 10, "K1"],
    ["K7 off the map", { x: 1990, y: 500 }, 20, "K7"],
    ["K8 in the Spire gate's range", { x: 1060, y: 110 }, 10, "K8"],
  ] as const)("flags %s", (_, at, r, rule) => {
    expect(breaches(spotFootprint({ sheet: "crate", at, r }))).toContain(rule);
  });

  it("holds K7 at the grown south edge: the new ground is in, past y 2200 is out (FS-R4MYX R22, T4 as amended, A5)", () => {
    expect(breaches(spotFootprint({ sheet: "crate", at: { x: 1850, y: 2150 }, r: 10 }))).not.toContain("K7");
    expect(breaches(spotFootprint({ sheet: "crate", at: { x: 1850, y: 2195 }, r: 10 }))).toContain("K7");
  });

  it("measures K3–K5 from the nearest point of a fence run, not its start", () => {
    const run: FenceRun = { at: { x: 800, y: 760 }, length: 400, axis: "x", r: 10 };
    expect(breaches(fenceFootprint(run))).toContain("K3");
  });
});

describe("the gates' approaches and dressing (FS-0XMCP R18–R20)", () => {
  const holds = (r: Rect4, p: { x: number; y: number }) =>
    p.x >= r[0] && p.x <= r[0] + r[2] && p.y >= r[1] && p.y <= r[1] + r[3];
  /** The hearth's paths from before the gates: the spawn's lane and its two arms. */
  const HEARTH_PATHS = HUB_PATHS.slice(0, 3);
  /** Where each gate's trodden ground leaves the map: the edge it stands on. */
  const EXIT = {
    spire: { x: 1000, y: 0 },
    fen: { x: 0, y: 580 },
    meadows: { x: HUB_SIZE.width, y: 360 },
  } as const;

  it("lays every approach as trodden ground in HUB_PATHS", () => {
    for (const rects of Object.values(HUB_APPROACHES))
      for (const r of rects) expect(HUB_PATHS).toContainEqual(r);
  });

  it("joins every gate, at the map's edge, to the hearth's paths", () => {
    const unjoined = HUB_KEEP_OUT.gates.at
      .filter((gate) => {
        const rects = HUB_APPROACHES[gate.destination];
        // the first rect carries the trodden ground through the gate to the edge
        if (!holds(rects[0], gate) || !holds(rects[0], EXIT[gate.destination])) return true;
        // each rect touches the one before, and the last meets a hearth path
        const chained = rects.slice(1).every((r, i) => touches(r, rects[i]));
        return !chained || !HEARTH_PATHS.some((p) => touches(p, rects[rects.length - 1]));
      })
      .map((g) => g.destination);
    expect(unjoined).toEqual([]);
  });

  it("keeps every beyond-the-edge spot wholly past the map's edge, breaching only K7", () => {
    const off = HUB_BEYOND_EDGE.filter(
      (s) => !beyondTheEdge(spotFootprint(s)) || breaches(spotFootprint(s)).join() !== "K7",
    ).map(label);
    expect(off).toEqual([]);
  });

  it("keeps every beyond-the-edge fence wholly past the map's edge, breaching only K7", () => {
    const off = HUB_BEYOND_EDGE_FENCES.filter((run) => !beyondTheEdge(fenceFootprint(run)) || breaches(fenceFootprint(run)).join() !== "K7").map(
      (run) => `fence run from (${run.at.x}, ${run.at.y})`,
    );
    expect(off).toEqual([]);
  });

  it("lays ground past the edge only outside the map, running on from each gate", () => {
    const reach = projectedBounds(HUB_SIZE.width, HUB_SIZE.height, HUB_CAMERA_MARGIN);
    expect(HUB_APRONS).toHaveLength(HUB_KEEP_OUT.gates.at.length);
    for (const a of HUB_APRONS) {
      const fp: Footprint = {
        from: { x: a.x + 1, y: a.y + 1 },
        to: { x: a.x + a.width - 1, y: a.y + a.height - 1 },
        r: 0,
      };
      expect(beyondTheEdge(fp)).toBe(true);
      // it fades out from a point on the map's edge, inside a gate's range
      const { x, y } = a.from;
      expect(x === 0 || y === 0 || x === HUB_SIZE.width || y === HUB_SIZE.height).toBe(true);
      expect(
        HUB_KEEP_OUT.gates.at.some((g) => Math.hypot(g.x - x, g.y - y) <= HUB_KEEP_OUT.gates.range),
      ).toBe(true);
      // and that point is where the camera can see it
      const s = worldToScreen(x, y);
      expect(s.x).toBeGreaterThan(reach.x);
      expect(s.x).toBeLessThan(reach.x + reach.width);
      expect(s.y).toBeGreaterThan(reach.y);
    }
  });
});

describe("the town buildings' doors and the trodden ground (FS-B0H2D R24; FS-R4MYX R10, R31)", () => {
  /** How far a rect runs out from a door's sill: south of a south door, east of an east one. */
  const depthOf = (g: TownDoorGap, [, , w, h]: Rect4) => (g.face === "east" ? w : h);
  /** The door's spur: the strip as wide as its gap, from its sill outward, as deep as the rect. */
  const spurFor = (g: TownDoorGap, rect: Rect4) => townDoorStrip(g, depthOf(g, rect), "outside");
  /** The rect of trodden ground that starts at a door gap's sill and spans it, on its face. */
  const spurOf = (g: TownDoorGap) => HUB_PATHS.find((p) => p.join() === spurFor(g, p).join());

  /** The square's own path, south from the hearth to the spawn: what the chapel lane carries on from. */
  const SQUARE_PATH: Rect4 = [940, 500, 130, 320];
  /** R31's chapel way as it shipped, and the old door's spur: nothing leads to the old site now (T5, T22). */
  const OLD_WAY: Rect4[] = [
    [1380, 660, 390, 70],
    [1700, 730, 70, 875],
    [490, 1555, 1280, 50],
    [500, 1520, 70, 35],
    [1580, 1280, 120, 80],
  ];
  /** The chapel's old footprint, and the ground in front of its old door (T5). */
  const OLD_SITE: Rect4 = [960, 1100, 620, 440];
  const OLD_DOOR_FRONT: Rect4 = [1580, 1280, 80, 80];

  it("lays one spur per door, as wide as its gap, from its sill outward on its face (FS-MMA2H R14; FS-R4MYX R10)", () => {
    // the spurs are kept by hand, the gaps and faces are the server's: a gap moved, widened or
    // turned in hub_map.go goes red here until the spur follows
    expect(HUB_DOOR_SPURS).toHaveLength(DOOR_GAPS.length);
    HUB_DOOR_SPURS.forEach((spur, i) => expect(spur).toEqual(spurFor(DOOR_GAPS[i], spur)));
    for (const spur of HUB_DOOR_SPURS) expect(HUB_PATHS).toContain(spur);
  });

  it("lays a short spur from every door to another path or approach", () => {
    const dead = DOOR_GAPS.flatMap((gap, i) => {
      const spur = spurOf(gap);
      const ok =
        !!spur && depthOf(gap, spur) <= 120 && HUB_PATHS.some((p) => p !== spur && touches(p, spur));
      return ok ? [] : [`building ${i}'s ${gap.face} door`];
    });
    expect(dead).toEqual([]);
  });

  it("lays the chapel's door spur east from its sill to the chapel lane (FS-R4MYX R31, T22)", () => {
    expect(CHAPEL.doorFace).toBe("east");
    const spur = spurOf(townDoorGap(CHAPEL));
    expect(spur).toBeDefined();
    expect(spur![0] + spur![2]).toBe(HUB_CHAPEL_LANE[0]);
    expect(touches(spur!, HUB_CHAPEL_LANE)).toBe(true);
  });

  it("lays the chapel lane south from the foot of the square's own path, to the graveyard spur, east of the chapel's eave (T22)", () => {
    const [lx, ly, , lh] = HUB_CHAPEL_LANE;
    expect(HUB_PATHS).toContainEqual(HUB_CHAPEL_LANE);
    expect(HUB_PATHS).toContainEqual(HUB_GRAVEYARD_SPUR);
    // the lane joins the existing paths: it starts where the square's own path ends, within its width
    expect(HUB_PATHS).toContainEqual(SQUARE_PATH);
    expect(ly).toBe(SQUARE_PATH[1] + SQUARE_PATH[3]);
    expect(lx).toBeGreaterThanOrEqual(SQUARE_PATH[0]);
    expect(lx + HUB_CHAPEL_LANE[2]).toBeLessThanOrEqual(SQUARE_PATH[0] + SQUARE_PATH[2]);
    // the graveyard spur leaves its west side for the gap in the strip's east side, and the lane
    // ends with the spur, not beyond it
    expect(touches(HUB_GRAVEYARD_SPUR, HUB_CHAPEL_LANE)).toBe(true);
    expect(HUB_GRAVEYARD_SPUR[0]).toBe(GRAVEYARD_GAP.x);
    expect(HUB_GRAVEYARD_SPUR[1]).toBeGreaterThanOrEqual(GRAVEYARD_GAP.from);
    expect(HUB_GRAVEYARD_SPUR[1] + HUB_GRAVEYARD_SPUR[3]).toBeLessThanOrEqual(GRAVEYARD_GAP.to);
    expect(ly + lh).toBeGreaterThanOrEqual(HUB_GRAVEYARD_SPUR[1] + HUB_GRAVEYARD_SPUR[3]);
    expect(ly + lh).toBeLessThanOrEqual(HUB_SIZE.height);
    // east of the chapel and its eave, clear of the strip
    expect(lx).toBeGreaterThanOrEqual(CHAPEL.x + CHAPEL.w + EAVE);
  });

  it("leads nothing to the chapel's old site: R31's rects and the old door's spur are gone, and the lane is the only path across the old footprint (T5, T22)", () => {
    for (const old of OLD_WAY) expect(HUB_PATHS, `[${old.join(", ")}]`).not.toContainEqual(old);
    for (const path of HUB_PATHS) expect(crosses(path, OLD_DOOR_FRONT), `[${path.join(", ")}]`).toBe(false);
    expect(HUB_PATHS.filter((path) => crosses(path, OLD_SITE))).toEqual([HUB_CHAPEL_LANE]);
  });

  it("leaves the old site plain ground: no dressing, graveyard piece or cross on it, by its old door or on its old paths (T5)", () => {
    const pieces: [string, Footprint][] = [
      ...[...HUB_GRAVEYARD, HUB_WAYSIDE_CROSS].map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
      ...HUB_GRAVEYARD_WALL.map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
    ];
    const onOld = pieces.filter(([, fp]) => [OLD_SITE, OLD_DOOR_FRONT, ...OLD_WAY].some((g) => touches(squareOf(fp), g))).map(([what]) => what);
    expect(onOld).toEqual([]);
    // the dressing that was there before the chapel keeps its places, and nothing new joined it
    const onTheOldSite = [HUB_WELL, ...HUB_STALLS, ...HUB_CARTS, ...HUB_CRATES, ...HUB_DRESSING, ...HUB_GATE_DRESSING].filter((s) =>
      touches(squareOf(spotFootprint(s)), OLD_SITE),
    );
    expect(onTheOldSite).toEqual([]);
  });

  it("keeps the Woodcutter's and the Bellringer's quarters, in the east field, off the chapel's way (FS-R4MYX R5, T2)", () => {
    for (const q of HUB_KEEP_OUT.wander.filter((w) => w.name === "Woodcutter" || w.name === "Bellringer"))
      for (const r of [HUB_CHAPEL_LANE, HUB_GRAVEYARD_SPUR, ...HUB_DOOR_SPURS])
        expect(crosses([q.x, q.y, q.width, q.height], r), `${q.name} on [${r.join(", ")}]`).toBe(false);
  });

  it("lays every trodden ground rect outdoors, never across a building", () => {
    const across = HUB_PATHS.filter((path) => HUB_BUILDINGS.some((b) => crosses(path, b)));
    expect(across).toEqual([]);
  });

  it("runs the Fen trail along the Inn's front, clear of its eave, and no further south than the hearth's west arm", () => {
    const inn = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Inn")!;
    const westArm = HUB_PATHS[1];
    for (const [, y, , h] of HUB_APPROACHES.fen) {
      expect(y).toBeGreaterThan(inn.y + inn.h + EAVE);
      expect(y + h).toBeLessThanOrEqual(westArm[1]);
    }
  });
});

describe("the room trial's gate: a returning player lands and walks clear of every prop (FS-JKGJF §A R2)", () => {
  const { at, range, arrival, walkHalf } = HUB_TRIAL_GATE;
  /** A body's square on the ground: the point ± PlayerRadius. */
  const body = (p: Point): Rect4 => [p.x - walkHalf, p.y - walkHalf, 2 * walkHalf, 2 * walkHalf];
  /** The walk from the arrival to the gate's point, a body every 5 px. */
  const walk = (from: Point = arrival, to: Point = at): Point[] => {
    const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5);
    return Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }));
  };
  const props: [string, Footprint][] = [
    ...[HUB_WELL, ...HUB_STALLS, ...HUB_CARTS, ...HUB_CRATES, ...HUB_DRESSING, ...HUB_WASHING_LINE.posts, ...HUB_GATE_DRESSING]
      .map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
    ...[...HUB_GRAVEYARD, ...HUB_GRAVEYARD_WALL, HUB_WAYSIDE_CROSS].map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
    ...HUB_FENCES.map((f) => [`fence run from (${f.at.x}, ${f.at.y})`, fenceFootprint(f)] as [string, Footprint]),
  ];
  /** What a body anywhere on the walk stands on: a prop's square, or a keep-out a player keeps off. */
  const struck = (from: Point = arrival, to: Point = at) =>
    walk(from, to).flatMap((p) => {
      const onProp = props.filter(([, fp]) => crosses(body(p), squareOf(fp))).map(([what]) => what);
      // trodden ground (K2) and the gates' approaches are walked on; a gate's range is checked below
      const keepOut = keepOutBreaches({ from: p, to: p, r: walkHalf }, HUB_WALLS, 0).filter((k) => k !== "K2" && k !== "K8");
      return [...onProp, ...keepOut].map((what) => `(${p.x}, ${p.y}): ${what}`);
    });

  it("lands the arrival, and every step of the walk to the gate, off every prop, fence and keep-out shape", () => {
    expect(struck()).toEqual([]);
  });

  it("keeps the arrival outside the trial gate's range and the walk outside every fixed gate's", () => {
    expect(Math.hypot(arrival.x - at.x, arrival.y - at.y)).toBeGreaterThan(range);
    for (const g of HUB_KEEP_OUT.gates.at)
      for (const p of walk()) expect(Math.hypot(p.x - g.x, p.y - g.y), g.destination).toBeGreaterThan(HUB_KEEP_OUT.gates.range);
  });

  it("reports round 2's arrival, (400, 860), on the hay cart and its walk across the yard's fence: the check can fail", () => {
    const hits = struck({ x: 400, y: 860 }, at);
    expect(hits.some((h) => h.includes("hay_cart at (400, 880)"))).toBe(true);
    expect(hits.some((h) => h.includes("fence run from (300, 760)"))).toBe(true);
  });
});

describe("fenceSegments", () => {
  it("cuts a run into one-tile segments, trimming the last, with a post at each end", () => {
    const { segments, posts } = fenceSegments({ at: { x: 300, y: 760 }, length: 100, axis: "x", r: 20 });
    expect(segments.map((s) => s.keep)).toEqual([1, 1, 0.5]);
    expect(posts).toEqual([
      { x: 300, y: 760 },
      { x: 400, y: 760 },
    ]);
  });
});

describe("what the hub's wild edge keeps clear of (FS-J08ZC §C R15, R31)", () => {
  const inAny = (p: Point) =>
    HUB_WILD_KEEP_CLEAR.some((r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height);
  /** Every world point on a 10 px grid over a rect, edges included. */
  const grid = (x: number, y: number, w: number, h: number): Point[] => {
    const out: Point[] = [];
    for (let px = x; px <= x + w; px += 10) for (let py = y; py <= y + h; py += 10) out.push({ x: px, y: py });
    return out;
  };
  const uncovered = (points: Point[]) => points.filter((p) => !inAny(p)).map((p) => `(${p.x}, ${p.y})`);

  it("covers each gate's apron", () => {
    for (const a of HUB_APRONS) expect(uncovered(grid(a.x, a.y, a.width, a.height)), `apron at ${a.x},${a.y}`).toEqual([]);
  });

  it("covers the east road's fences past the edge", () => {
    for (const run of HUB_BEYOND_EDGE_FENCES) {
      const [x, y, w, h] = squareOf(fenceFootprint(run));
      expect(uncovered(grid(x, y, w, h)), `fence from ${run.at.x},${run.at.y}`).toEqual([]);
    }
  });

  it("covers the daylight pool's bright core on the road east", () => {
    const { at } = HUB_MEADOWS_DAYLIGHT;
    // within half the light's radius, screen px, of its centre
    const c = worldToScreen(at.x, at.y);
    const core = grid(at.x - 300, at.y - 300, 600, 600).filter((p) => {
      const s = worldToScreen(p.x, p.y);
      return Math.hypot(s.x - c.x, s.y - c.y) <= HUB_MEADOWS_DAYLIGHT.radius / 2;
    });
    expect(core.length).toBeGreaterThan(100);
    expect(uncovered(core)).toEqual([]);
  });

  it("covers a tree's crown round each old tree past the west edge", () => {
    for (const spot of HUB_BEYOND_EDGE)
      expect(uncovered(grid(spot.at.x - 50, spot.at.y - 50, 100, 100)), label(spot)).toEqual([]);
  });

  it("covers every point past the edge whose foot would stand in the Spire facade's drawn frame", () => {
    const f = HUB_SPIRE_FACADE_FRAME;
    const foot = worldToScreen(HUB_SPIRE_FACADE.at.x, HUB_SPIRE_FACADE.at.y);
    const frame = { x: foot.x - f.anchor.x * f.width, y: foot.y - f.anchor.y * f.height };
    const inFrame = grid(-400, -1200, 2000, 1200).filter((p) => {
      const s = worldToScreen(p.x, p.y);
      return p.y < 0 && s.x >= frame.x && s.x <= frame.x + f.width && s.y >= frame.y && s.y <= frame.y + f.height;
    });
    expect(inFrame).toContainEqual(HUB_SPIRE_FACADE.at);
    expect(uncovered(inFrame)).toEqual([]);
  });

  it("keeps the facade's top off screen: its frame rises past the camera's reach (FS-0XMCP R16)", () => {
    const f = HUB_SPIRE_FACADE_FRAME;
    const foot = worldToScreen(HUB_SPIRE_FACADE.at.x, HUB_SPIRE_FACADE.at.y);
    const reach = projectedBounds(HUB_SIZE.width, HUB_SIZE.height, HUB_CAMERA_MARGIN);
    expect(foot.y - f.anchor.y * f.height).toBeLessThan(reach.y);
  });

  it("holds the facade's frame to the baked sheet's", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"));
    const sheet = manifest.sheets[HUB_SPIRE_FACADE.sheet];
    const k = sheet.scale ?? 1;
    expect(HUB_SPIRE_FACADE_FRAME).toEqual({ width: sheet.frameWidth / k, height: sheet.frameHeight / k, anchor: sheet.anchor });
  });

  it("darkens the old trees past the edge on the wild edge's own curve, wildDusk (R31)", () => {
    for (const spot of HUB_BEYOND_EDGE)
      expect(beyondEdgeTint(spot.at), label(spot)).toBe(wildDuskShade(pastEdge(spot.at, HUB_SIZE.width, HUB_SIZE.height)));
    // the deeper the darker, and never past the wild edge's most
    expect(beyondEdgeTint({ x: -250, y: 410 }) & 0xff).toBeLessThan(beyondEdgeTint({ x: -40, y: 330 }) & 0xff);
    expect(beyondEdgeTint({ x: -5000, y: 410 })).toBe(wildDuskShade(WILD_DUSK.over));
  });
});
