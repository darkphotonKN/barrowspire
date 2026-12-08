import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, worldToScreen, type Point } from "@/render/iso/projection";
import { decodePng } from "../../../tools/bake/lib/png.mjs";
import type { WallState } from "@/types/gameState";
import {
  GRAVEYARD_ENCLOSURE,
  GRAVEYARD_GAP,
  HUB_GRAVEYARD,
  HUB_GRAVEYARD_WALL,
  HUB_GRAVEYARD_WALL_RUNS,
  HUB_WAYSIDE_CROSS,
  graveyardWallPieces,
  type GraveyardWallPiece,
} from "./hubGraveyard";
import {
  HUB_CHAPEL_LANE,
  HUB_GRAVEYARD_SPUR,
  HUB_PATHS,
  fenceFootprint,
  keepOutBreaches,
  spotFootprint,
  type Footprint,
  type PropSpot,
} from "./hubKeepOut";
import { townDoorGap, townDoorStrip, townWalls } from "./hubTown.fixture";
import { HUB_TOWN_GOLDEN } from "./hubTownGolden";
import { BAKE } from "./bake";
import { gapDoor } from "./buildingLooks";
import { bulkOf, hiddenBehind, bellTowerBulk } from "./hubCover";
import { townHouseLook } from "./hubInteriors";
import { ROOF_EAVE } from "./roofs";

type Rect4 = readonly [number, number, number, number];

const ART = join(process.cwd(), "public/art");
const manifest = JSON.parse(readFileSync(join(ART, "manifest.json"), "utf8")) as {
  atlases: Record<string, { image: string }>;
  sheets: Record<
    string,
    { atlas: string; frameWidth: number; frameHeight: number; anchor: { x: number; y: number }; animations: Record<string, { frames: Point[][] }> }
  >;
};
/**
 * The screen pixels a sheet's first frame draws standing at the world point `at`, as "x,y", those
 * more opaque than `alpha` (0..255).
 */
function drawnPixels(sheet: string, animation: string, at: Point, alpha = 0): string[] {
  const s = manifest.sheets[sheet];
  const atlas = decodePng(readFileSync(join(ART, manifest.atlases[s.atlas].image)));
  const f = s.animations[animation].frames[0][0];
  const o = worldToScreen(at.x, at.y);
  const [left, top] = [o.x - s.anchor.x * s.frameWidth, o.y - s.anchor.y * s.frameHeight];
  const out: string[] = [];
  for (let y = 0; y < s.frameHeight; y++)
    for (let x = 0; x < s.frameWidth; x++)
      if (atlas.rgba[((f.y + y) * atlas.width + f.x + x) * 4 + 3] > alpha) out.push(`${Math.round(left + x)},${Math.round(top + y)}`);
  return out;
}

/**
 * The town's walls as the golden lays them out, the chapel's and the bell tower's included (as
 * hubKeepOut.test.ts; FS-R4MYX T9).
 */
const TOWN_WALLS: WallState[] = townWalls();
const CHAPEL = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Chapel")!;
const breaches = (fp: Footprint) => keepOutBreaches(fp, TOWN_WALLS, ROOF_EAVE);

/**
 * The dev test room's gate (FS-BDRTJ R4): its range about (120, 900), and the arrival beside it,
 * kept clear as K3 keeps the spawn.
 */
const DEV_GATE = { at: { x: 120, y: 900 }, range: 80 };
const DEV_ARRIVAL = { at: { x: 260, y: 900 }, clearance: 60 };

/** Distance from `p` to the footprint's centre line. */
function distanceTo(p: Point, fp: Footprint): number {
  const dx = fp.to.x - fp.from.x;
  const dy = fp.to.y - fp.from.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - fp.from.x) * dx + (p.y - fp.from.y) * dy) / len2));
  return Math.hypot(p.x - (fp.from.x + t * dx), p.y - (fp.from.y + t * dy));
}

/** The dev test room's gate and arrival the footprint stands on, empty when it clears. */
const onTheDevGate = (fp: Footprint) => [
  ...(distanceTo(DEV_GATE.at, fp) <= DEV_GATE.range + fp.r ? ["gate"] : []),
  ...(distanceTo(DEV_ARRIVAL.at, fp) <= DEV_ARRIVAL.clearance + fp.r ? ["arrival"] : []),
];

/** A footprint's square, as [x, y, w, h]. */
function squareOf(fp: Footprint): Rect4 {
  const x = Math.min(fp.from.x, fp.to.x) - fp.r;
  const y = Math.min(fp.from.y, fp.to.y) - fp.r;
  return [x, y, Math.abs(fp.to.x - fp.from.x) + 2 * fp.r, Math.abs(fp.to.y - fp.from.y) + 2 * fp.r];
}

/** Interiors overlap: rects that only share an edge do not. */
const crosses = (a: Rect4, b: Rect4) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** How near a footprint's square comes to a point: 0 when the point is on it. */
function gapTo(p: Point, fp: Footprint): number {
  const [x, y, w, h] = squareOf(fp);
  return Math.hypot(Math.max(x - p.x, 0, p.x - (x + w)), Math.max(y - p.y, 0, p.y - (y + h)));
}

/** One wall piece as it stands: its tile from the back corner, as far as it keeps. */
function pieceFootprint(p: GraveyardWallPiece): Footprint {
  const reach = p.keep * WORLD_PX_PER_TILE;
  const to = p.animation === "x" ? { x: p.depthAt.x + reach, y: p.depthAt.y } : { x: p.depthAt.x, y: p.depthAt.y + reach };
  return { from: p.depthAt, to, r: p.r };
}

/** The mourners (FS-R4MYX R17), the graveyard's only fixed residents, where the golden stands them. */
const MOURNERS = HUB_TOWN_GOLDEN.fixedResidents.filter((r) => ["Keener", "Widower", "Veteran"].includes(r.name));

/** Within 12 px of a mourner (R27): somewhere a mourner could not stand clear of. */
const MOURNER_CLEARANCE = 12;
const nearAMourner = (fp: Footprint) => MOURNERS.filter((m) => gapTo(m, fp) <= MOURNER_CLEARANCE).map((m) => m.name);

const label = (s: PropSpot) => `${s.sheet}${s.animation ? `/${s.animation}` : ""} at (${s.at.x}, ${s.at.y})`;

const of = (sheet: string, animation?: string) =>
  HUB_GRAVEYARD.filter((s) => s.sheet === sheet && (animation === undefined || s.animation === animation));

const ENCLOSURE: Rect4 = [GRAVEYARD_ENCLOSURE.x, GRAVEYARD_ENCLOSURE.y, GRAVEYARD_ENCLOSURE.width, GRAVEYARD_ENCLOSURE.height];
const insideEnclosure = (fp: Footprint) => {
  const [x, y, w, h] = squareOf(fp);
  const [ex, ey, ew, eh] = ENCLOSURE;
  return x >= ex && y >= ey && x + w <= ex + ew && y + h <= ey + eh;
};

/** The graveyard's own pieces' footprints: its stones, mounds, flowers, crosses and trees, and each wall piece. */
const GRAVEYARD_PIECES: [string, Footprint][] = [
  ...HUB_GRAVEYARD.map((s) => [label(s), spotFootprint(s)] as [string, Footprint]),
  ...HUB_GRAVEYARD_WALL.map((p) => [`${label(p)}, keeping ${p.keep}`, pieceFootprint(p)] as [string, Footprint]),
];
/** Every piece's footprint: the graveyard's, each wall piece's and the wayside cross's. */
const EVERY_PIECE: [string, Footprint][] = [...GRAVEYARD_PIECES, [label(HUB_WAYSIDE_CROSS), spotFootprint(HUB_WAYSIDE_CROSS)]];

describe("the graveyard lies only along the outside of the chapel's south wall (FS-R4MYX T19)", () => {
  const south = CHAPEL.y + CHAPEL.h;
  const [west, east] = [CHAPEL.x, CHAPEL.x + CHAPEL.w];

  it("spans no more than the south wall's x span, wholly south of the wall", () => {
    const [ex, ey, ew] = ENCLOSURE;
    expect(ex).toBeGreaterThanOrEqual(west);
    expect(ex + ew).toBeLessThanOrEqual(east);
    expect(ey).toBeGreaterThan(south);
  });

  it("keeps every graveyard piece south of the south wall, within its x span", () => {
    const outside = GRAVEYARD_PIECES.flatMap(([what, fp]) => {
      const [x, y, w] = squareOf({ ...fp, r: 0 });
      return y > south && x >= west && x + w <= east ? [] : [what];
    });
    expect(outside).toEqual([]);
  });

  it("keeps the walkway itself clear: no piece of the graveyard stands on it", () => {
    const walkway: Rect4 = [west, south, CHAPEL.w, ENCLOSURE[1] - south];
    for (const [what, fp] of GRAVEYARD_PIECES) expect(crosses(squareOf({ ...fp, r: 0 }), walkway), what).toBe(false);
  });

  it("is in front of the chapel and its tower on screen, hidden behind neither (T23)", () => {
    const foot = { x: CHAPEL.x, y: CHAPEL.y, width: CHAPEL.w, height: CHAPEL.h };
    const chapel = bulkOf(foot, townHouseLook({ id: "", ...foot }).roof);
    const { x, y, w, h } = HUB_TOWN_GOLDEN.bellTower;
    const tower = bellTowerBulk({ x, y, width: w, height: h });
    for (const [what, fp] of GRAVEYARD_PIECES)
      for (const p of [fp.from, fp.to]) {
        expect(hiddenBehind(p, chapel), what).toBe(false);
        expect(hiddenBehind(p, tower), what).toBe(false);
      }
  });
});

describe("the low broken wall (FS-R4MYX R29, T20)", () => {
  it("bounds the enclosure with its runs", () => {
    const xs = HUB_GRAVEYARD_WALL_RUNS.flatMap((r) => [r.at.x, r.axis === "x" ? r.at.x + r.length : r.at.x]);
    const ys = HUB_GRAVEYARD_WALL_RUNS.flatMap((r) => [r.at.y, r.axis === "y" ? r.at.y + r.length : r.at.y]);
    expect([Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]).toEqual(
      ENCLOSURE,
    );
  });

  it("cuts a run into one-tile pieces along its axis, the last trimmed, as a fence is cut", () => {
    const pieces = graveyardWallPieces({ at: { x: 220, y: 1270 }, length: 140, axis: "y", r: 8 });
    expect(pieces.map((p) => p.keep)).toEqual([1, 1, 1, 0.5]);
  });

  it("crumbles a piece by a hash of its tile, so every client sees the same wall", () => {
    const run = HUB_GRAVEYARD_WALL_RUNS[4];
    expect(graveyardWallPieces(run)).toEqual(graveyardWallPieces({ ...run }));
    // a tile's look is its own: the same tile cut from a longer run crumbles the same
    const longer = graveyardWallPieces({ ...run, length: run.length + 200 });
    graveyardWallPieces(run)
      .filter((p) => p.keep === 1)
      .forEach((p, i) => expect(longer[i].index).toBe(p.index));
    // whole (0) and crumbled (1) only, the crumbled among the whole
    const states = HUB_GRAVEYARD_WALL.map((p) => p.index);
    expect(new Set(states)).toEqual(new Set([0, 1]));
    expect(states.filter((s) => s === 1).length).toBeLessThan(states.filter((s) => s === 0).length);
  });

  /** The stretches of one side of the enclosure no run covers, as [from, to] along it. */
  function openings(axis: "x" | "y", line: number): [number, number][] {
    const [ex, ey, ew, eh] = ENCLOSURE;
    const [lo, hi] = axis === "x" ? [ex, ex + ew] : [ey, ey + eh];
    const spans = HUB_GRAVEYARD_WALL_RUNS.filter((r) => r.axis === axis && (axis === "x" ? r.at.y : r.at.x) === line)
      .map((r): [number, number] => (axis === "x" ? [r.at.x, r.at.x + r.length] : [r.at.y, r.at.y + r.length]))
      .sort((a, b) => a[0] - b[0]);
    const open: [number, number][] = [];
    let at = lo;
    for (const [from, to] of spans) {
      if (from > at) open.push([at, from]);
      at = Math.max(at, to);
    }
    if (at < hi) open.push([at, hi]);
    return open;
  }

  it("has one gap, in its east side, facing the path: the graveyard spur runs into it from the lane (T22)", () => {
    const [ex, , ew] = ENCLOSURE;
    expect(GRAVEYARD_GAP.x).toBe(ex + ew);
    expect(openings("y", GRAVEYARD_GAP.x)).toEqual([[GRAVEYARD_GAP.from, GRAVEYARD_GAP.to]]);
    // a gap is a way in a player's body passes and a path leads to; a collapsed stretch is neither
    const [sx, sy, sw, sh] = HUB_GRAVEYARD_SPUR;
    expect(sx).toBe(GRAVEYARD_GAP.x);
    expect(sy).toBeGreaterThanOrEqual(GRAVEYARD_GAP.from);
    expect(sy + sh).toBeLessThanOrEqual(GRAVEYARD_GAP.to);
    expect(sx + sw).toBe(HUB_CHAPEL_LANE[0]);
    expect(HUB_PATHS).toContainEqual(HUB_GRAVEYARD_SPUR);
    // no path leads to either collapsed stretch
    for (const [x, y, w, h] of HUB_PATHS) {
      expect(crosses([x, y, w, h], [460, ENCLOSURE[1] - 8, 60, 16]), `[${x}, ${y}, ${w}, ${h}]`).toBe(false);
      expect(crosses([x, y, w, h], [ex - 8, 1960, 16, 40]), `[${x}, ${y}, ${w}, ${h}]`).toBe(false);
    }
    // no wall piece stands in the gap
    const gap: Rect4 = [GRAVEYARD_GAP.x - 8, GRAVEYARD_GAP.from, 16, GRAVEYARD_GAP.to - GRAVEYARD_GAP.from];
    for (const p of HUB_GRAVEYARD_WALL) expect(crosses(squareOf({ ...pieceFootprint(p), r: 0 }), gap), label(p)).toBe(false);
  });
});

describe("the bell frame by the door is gone: the bell hangs in the tower (FS-R4MYX T17)", () => {
  it("lays no belfry sheet among the graveyard's pieces or by the door", () => {
    const sheets = [...HUB_GRAVEYARD, ...HUB_GRAVEYARD_WALL, HUB_WAYSIDE_CROSS].map((s) => s.sheet);
    expect(sheets.filter((sheet) => /belfry/.test(sheet))).toEqual([]);
  });
});

describe("the wayside cross (FS-R4MYX R41, T18)", () => {
  const chapel = CHAPEL;
  const square = squareOf(spotFootprint(HUB_WAYSIDE_CROSS));

  it("stands clear of the chapel's doorway on screen: its door, its head and its jambs", () => {
    const { x, y, w, h } = chapel.doorGap;
    const door = gapDoor({ houseId: "", position: { x, y }, width: w, height: h }, false).at;
    // the door and its head stand on the gap's centre, the jambs' posts half a wall past its ends
    const doorway = new Set([
      ...drawnPixels("door_y", "shut", door),
      ...drawnPixels("chapel_door_head_y", "default", door),
      ...drawnPixels("chapel_post_back", "default", { x: door.x, y: y - w / 2 }),
      ...drawnPixels("chapel_post_back", "default", { x: door.x, y: y + h + w / 2 }),
    ]);
    // the cross's stone, not its baked ground shadow (the bake's catcher at half opacity)
    const stone = drawnPixels(HUB_WAYSIDE_CROSS.sheet, "default", HUB_WAYSIDE_CROSS.at, 255 * BAKE.SHADOW_OPACITY);
    expect(stone.length).toBeGreaterThan(0);
    expect(stone.filter((p) => doorway.has(p))).toEqual([]);
  });

  it("stands on no path and no door threshold", () => {
    for (const path of HUB_PATHS) expect(crosses(square, path), path.join(",")).toBe(false);
    const threshold = townDoorStrip(townDoorGap(chapel), 80, "outside");
    expect(crosses(square, threshold)).toBe(false);
  });

  it("is drawn behind no town building nor the bell tower: east of the chapel's eave, in front of it (R39, T23)", () => {
    const { at, r } = HUB_WAYSIDE_CROSS;
    const corners = [at, ...[-r, r].flatMap((dx) => [-r, r].map((dy) => ({ x: at.x + dx, y: at.y + dy })))];
    const { x, y, w, h } = HUB_TOWN_GOLDEN.bellTower;
    for (const p of corners) expect(hiddenBehind(p, bellTowerBulk({ x, y, width: w, height: h })), `the tower over (${p.x}, ${p.y})`).toBe(false);
    for (const b of HUB_TOWN_GOLDEN.buildings) {
      const foot = { x: b.x, y: b.y, width: b.w, height: b.h };
      const bulk = bulkOf(foot, townHouseLook({ id: "", ...foot }).roof);
      for (const p of corners) expect(hiddenBehind(p, bulk), `${b.name} over (${p.x}, ${p.y})`).toBe(false);
    }
  });
});

describe("every graveyard piece keeps its place (FS-R4MYX R27, T19)", () => {
  it("checks K1 against the bell tower's wall too (T9)", () => {
    const { x, y, w, h } = HUB_TOWN_GOLDEN.bellTower;
    expect(TOWN_WALLS).toContainEqual(expect.objectContaining({ position: { x, y }, width: w, height: h }));
    expect(breaches(spotFootprint({ sheet: "headstone", at: { x: x - 15, y: y + h / 2 }, r: 13 }))).toContain("K1");
  });

  it("keeps every piece clear of the keep-out rules K1–K8, the dev test room's gate and arrival, and 12 px of every mourner", () => {
    const violations = EVERY_PIECE.flatMap(([what, fp]) => {
      const why = [...breaches(fp), ...onTheDevGate(fp), ...nearAMourner(fp).map((m) => `near the ${m}`)];
      return why.length ? [`${what}: ${why.join(", ")}`] : [];
    });
    expect(violations).toEqual([]);
  });

  it("keeps every graveyard stone and mound inside the enclosure", () => {
    expect(HUB_GRAVEYARD.filter((s) => !insideEnclosure(spotFootprint(s))).map(label)).toEqual([]);
  });

  it("checks the wall's runs whole too, not only piece by piece", () => {
    for (const run of HUB_GRAVEYARD_WALL_RUNS) expect(breaches(fenceFootprint(run))).toEqual([]);
  });
});

describe("the mourners at their graves (FS-R4MYX R17, R27)", () => {
  /** A grave's head: its stone, or a mound's west end. */
  const heads = [
    ...of("headstone").map((s) => ({ at: s.at, mound: false })),
    ...of("grave_mound").map((m) => ({ at: { x: m.at.x - 25, y: m.at.y }, mound: true })),
  ];
  /** The grave a mourner faces: the nearest head west of them, in their row. */
  const graveOf = (m: Point) =>
    heads
      .filter((h) => h.at.y === m.y && h.at.x < m.x)
      .sort((a, b) => b.at.x - a.at.x)[0];

  it("stands every mourner inside the enclosure, with a grave's head to the west of them", () => {
    for (const m of MOURNERS) {
      expect(insideEnclosure({ from: m, to: m, r: 0 }), m.name).toBe(true);
      expect(graveOf(m), m.name).toBeDefined();
    }
  });
});

describe("the graveyard's checks catch a bad placement", () => {
  it("flags a stone on the graveyard spur (K2)", () => {
    const [sx, sy, sw, sh] = HUB_GRAVEYARD_SPUR;
    const stone: PropSpot = { sheet: "headstone", at: { x: sx + sw / 2, y: sy + sh / 2 }, r: 13 };
    expect(breaches(spotFootprint(stone))).toContain("K2");
  });
});
