/**
 * The Greywold Barrens' ground (FS-94CK3 §C R16, R17; §J R50–R52; §K R60): what the server never
 * sends. Its roads are ground paint, held by the server only as clearance; its castle footprint,
 * grass patch and battlefield furnishings are dressing. `barrens_map.go`'s golden test writes them to
 * `varnhold.golden.json`, imported here as data and never hand-edited; the tables below are its typed
 * mirror, held to it by vitest.
 *
 * From them: each road's broken paving, the tower's flags laid in patches with ash between
 * (`planBrokenPaving`), over the road's dirt (`planRoadPaths`, the Road's); a dirt ring round the
 * castle (`planCastleRing`); the muted grass, the golden's hopeful patch and a sparse scatter of
 * others (`planGrassPatches`), with what grows on them (`planPatchGrowth`); and the old battlefield's
 * banners and bones (`planBattlefield`). Every choice is a hash of a position and a seed, never
 * `Math.random`: every client draws the same Barrens. Pure planning, no Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import type { FieldPiece, KeepOut } from "./fieldDressing";
import { tileHash, type GroundPiece } from "./ground";
import { planRoadPaths, type RoadPlan } from "./wayfarersRoad";

const T = WORLD_PX_PER_TILE;

const world = golden.worlds.find((w) => w.field === "greywold_barrens");
if (!world) throw new Error("varnhold.golden.json has no greywold_barrens world");

const rect = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): Rect => ({ x, y, width: w, height: h });

/** The Barrens' roads, from the golden (§C R16): the south, west and east roads to the castle. No crossings. */
export const BARRENS_ROADS: RoadPlan = {
  size: { width: world.mapSize.w, height: world.mapSize.h },
  roads: world.roads,
  crossings: [],
};

/** The castle stamp's six rects, each with its dressing kind (§E R22), as the golden has them. */
export const BARRENS_CASTLE: readonly KeepOut[] = world.castleFootprint.map((r) => ({ ...rect(r), dressing: r.kind }));

/** The golden's grass-and-wildflower patch south-east of the castle (§C R17): the zone's hope. */
export const BARRENS_GRASS: readonly Rect[] = world.grassPatches.map(rect);

/** A furnishing slot outdoors: what stands there, and where (§C R17's banners and bone piles). */
export interface Furnishing {
  kind: string;
  at: Point;
}

/** The golden's outdoor furnishings: the old battlefield north of the castle. */
export const BARRENS_FURNISHINGS: readonly Furnishing[] = world.furnishings.map(({ kind, x, y }) => ({ kind, at: { x, y } }));

/** How the Barrens lays its own ground and dressing (§J R50–R52): the tables it lays from and the sheets it lays. */
export interface BarrensLook {
  /** The road golden its paving follows. */
  roads: RoadPlan;
  /** The tower's flags, laid in patches along the roads. */
  paving: string;
  /** The golden's hopeful grass patches. */
  grass: readonly Rect[];
  /** What grows on the grass: wildflowers on the hopeful patches, ash tufts on every patch. */
  growth: { flowers: string; tufts: string };
  /** The golden's battlefield furnishings, and each kind's prop. */
  furnishings: readonly Furnishing[];
  battlefield: Readonly<Record<string, string>>;
}

/** Half the paving's width, world px: narrower than the road's 160 px dirt, so ash shows at its edges. */
export const PAVE_HALF = 60;
/** The paving breaks away in blocks of this many tiles a side: patches, never single missing stones. */
const PATCH_TILES = 3;
/** Of 0xff: a patch at or under this is broken away whole, ash in its place. */
const PATCH_BROKEN = 0x55;
/** Of a laid patch, the share of stones lost at the road's middle, and how many more are lost at its edge. */
const STONE_LOSS = 0.08;
const EDGE_LOSS = 0.5;

/** The distance from `p` to the segment `a`–`b`. */
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Each road's broken paving (R51): the tower's flags on every ground tile within {@link PAVE_HALF}
 * of the road's line, inside the map, but where its block of tiles has broken away whole, or its own
 * stone is lost (more of them toward the road's edge), so the road reads as old paving in patches
 * with ash between. Laid over the ground, under everything standing.
 */
export function planBrokenPaving(plan: RoadPlan, sheet: string, seed: number): GroundPiece[] {
  const cols = Math.ceil(plan.size.width / T);
  const rows = Math.ceil(plan.size.height / T);
  const laid = new Set<number>();
  const pieces: GroundPiece[] = [];
  for (const { points } of plan.roads)
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const tx0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - PAVE_HALF) / T));
      const tx1 = Math.min(cols - 1, Math.floor((Math.max(a.x, b.x) + PAVE_HALF) / T));
      const ty0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - PAVE_HALF) / T));
      const ty1 = Math.min(rows - 1, Math.floor((Math.max(a.y, b.y) + PAVE_HALF) / T));
      for (let tx = tx0; tx <= tx1; tx++)
        for (let ty = ty0; ty <= ty1; ty++) {
          const key = ty * cols + tx;
          if (laid.has(key)) continue;
          const at = { x: (tx + 0.5) * T, y: (ty + 0.5) * T };
          const d = toSegment(at, a, b);
          if (d > PAVE_HALF) continue;
          laid.add(key);
          if ((tileHash(Math.floor(tx / PATCH_TILES), Math.floor(ty / PATCH_TILES), seed + 41) & 0xff) <= PATCH_BROKEN) continue;
          const own = tileHash(tx, ty, seed + 42);
          if ((own & 0xff) / 0xff < STONE_LOSS + EDGE_LOSS * (d / PAVE_HALF) ** 2) continue;
          pieces.push({ sheet, animation: "variants", index: own >>> 8, at });
        }
    }
  return pieces;
}

/** The clear ring round the castle footprint (§C R16, §E R22), world px. */
const RING = 240;

/**
 * The dirt ring round the castle (R51): one rect, the footprint's bounds grown by the ring's width
 * all round, laid as dirt. The footprint inside it is under the castle's mass; none without a castle.
 */
export function planCastleRing(castle: readonly Rect[]): Rect[] {
  if (castle.length === 0) return [];
  const x0 = Math.min(...castle.map((r) => r.x)) - RING;
  const y0 = Math.min(...castle.map((r) => r.y)) - RING;
  const x1 = Math.max(...castle.map((r) => r.x + r.width)) + RING;
  const y1 = Math.max(...castle.map((r) => r.y + r.height)) + RING;
  return [{ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }];
}

/** The scattered grass's grid, world px: at most one patch to a cell, and this share of cells grow one (of 0xff). */
const GRASS_CELL = 560;
const GRASS_SHARE = 0x30;
/** A scattered patch's least and most extent, world px. */
const GRASS_MIN = { width: 120, height: 80 };
const GRASS_MAX = { width: 280, height: 180 };

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The Barrens' muted grass (R50): the golden's patches first, then a sparse scatter, at most one in
 * a grid cell and in few of them, each sized and placed by hash inside its cell and the map, none
 * over `clear` (the roads' dirt and the castle's ring). The ground lays them as grass in its ash.
 */
export function planGrassPatches(
  size: { width: number; height: number },
  patches: readonly Rect[],
  clear: readonly Rect[],
  seed: number,
): Rect[] {
  const out = [...patches];
  for (let cx = 0; cx * GRASS_CELL < size.width; cx++)
    for (let cy = 0; cy * GRASS_CELL < size.height; cy++) {
      const h = tileHash(cx, cy, seed + 51);
      if ((h & 0xff) > GRASS_SHARE) continue;
      const width = GRASS_MIN.width + (((h >>> 8) & 0xff) / 0xff) * (GRASS_MAX.width - GRASS_MIN.width);
      const height = GRASS_MIN.height + (((h >>> 16) & 0xff) / 0xff) * (GRASS_MAX.height - GRASS_MIN.height);
      const room = { x: GRASS_CELL - width, y: GRASS_CELL - height };
      const g = tileHash(cx, cy, seed + 52);
      const patch = {
        x: Math.round(cx * GRASS_CELL + ((g & 0xff) / 0xff) * room.x),
        y: Math.round(cy * GRASS_CELL + (((g >>> 8) & 0xff) / 0xff) * room.y),
        width: Math.round(width),
        height: Math.round(height),
      };
      if (patch.x + patch.width > size.width || patch.y + patch.height > size.height) continue;
      if (clear.some((c) => overlaps(patch, c)) || patches.some((p) => overlaps(patch, p))) continue;
      out.push(patch);
    }
  return out;
}

/**
 * The Barrens' ground beyond its ash (R50, R51): its roads' dirt and the castle's dirt ring round the
 * wire's castle rects, laid as paths, and its grass, the golden's patches and the scatter, clear of
 * them; the same on every call, so the ground and the growth on it agree.
 */
export function planBarrensGround(
  look: BarrensLook,
  castle: readonly Rect[],
  size: { width: number; height: number },
  seed: number,
): { paths: Rect[]; grass: Rect[] } {
  const paths = [...planRoadPaths(look.roads), ...planCastleRing(castle)];
  return { paths, grass: planGrassPatches(size, look.grass, paths, seed) };
}

/** World px² of hopeful patch per wildflower clump; per ash tuft on any patch. */
const FLOWER_AREA = 9000;
const TUFT_AREA = 7000;

/** `count` points inside `r`, by hash, kept a little in from its edge. */
function within(r: Rect, count: number, seed: number): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const h = tileHash(Math.round(r.x) + i, Math.round(r.y), seed);
    return {
      x: r.x + r.width * (0.1 + 0.8 * ((h & 0xff) / 0xff)),
      y: r.y + r.height * (0.1 + 0.8 * (((h >>> 8) & 0xff) / 0xff)),
    };
  });
}

/**
 * What grows on the grass (R17, R52): wildflowers through each hopeful patch, the one bright thing
 * in the Barrens, with a few ash tufts among them; ash tufts alone on the scattered patches. All
 * knee-high, never fading over a player.
 */
export function planPatchGrowth(
  hopeful: readonly Rect[],
  scattered: readonly Rect[],
  sheets: { flowers: string; tufts: string },
  seed: number,
): FieldPiece[] {
  const pieces: FieldPiece[] = [];
  const strew = (r: Rect, sheet: string, area: number, salt: number) =>
    within(r, Math.max(1, Math.round((r.width * r.height) / area)), seed + salt).forEach((at) => {
      const h = tileHash(Math.round(at.x), Math.round(at.y), seed + salt + 1);
      pieces.push({ sheet, index: h >>> 4, at, tall: false });
    });
  for (const r of hopeful) {
    strew(r, sheets.flowers, FLOWER_AREA, 61);
    strew(r, sheets.tufts, TUFT_AREA * 3, 63);
  }
  for (const r of scattered) strew(r, sheets.tufts, TUFT_AREA, 65);
  return pieces;
}

/** Of the battlefield's props, those tall enough to stand over a player: the banner on its pole. */
const TALL_FURNISHINGS: ReadonlySet<string> = new Set(["banner"]);

/**
 * The old battlefield (R17, R52): each golden furnishing as its prop on its own point, a banner on
 * a broken pole (tall, fading over a player behind it), the bone piles low; a kind with no prop in
 * `sheets` stands nothing.
 */
export function planBattlefield(
  furnishings: readonly Furnishing[],
  sheets: Readonly<Record<string, string>>,
  seed: number,
): FieldPiece[] {
  return furnishings.flatMap(({ kind, at }) => {
    if (!Object.hasOwn(sheets, kind)) return [];
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 71);
    return [{ sheet: sheets[kind], index: h >>> 4, at: { x: at.x, y: at.y }, tall: TALL_FURNISHINGS.has(kind) }];
  });
}
