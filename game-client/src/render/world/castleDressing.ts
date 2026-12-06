/**
 * Castle Varnhold's floors as drawn (FS-94CK3 §J R54–R56, R58; §K R60): the tower's interior
 * (FS-8RBQY, FS-JMQ16 §H R34) with the castle in it. The server's walls arrive by kind (§B R11):
 * every `wall` is a masonry partition, leaning to banners and sconces over cobwebs; a `pillar` a
 * column; each furniture kind its baked castle piece on its rect's middle, turned the way the rect
 * runs. The golden's furnishing slots (`varnhold_floors.go`'s golden test writes them to
 * `varnhold.golden.json`, imported here as data and never hand-edited) each stand their piece on
 * their own point, a wall-hung one on the face of the wall it is by, and never block. A stair gate
 * to the floor above is the grand stair up, one to the floor below the grand stair down; F1's door
 * out to the Barrens is a lit threshold spilling grey daylight. Each floor is rung by the tower's
 * perimeter wall.
 *
 * The partitions stand full height round every cell but the player's, whose two camera-facing walls
 * (south and east) are the low cut-away, so the player sees into the room they are in and only guesses
 * at the rest (§Change: Owner review 2026-12-06). A wall-hung slot shows only while its wall stands
 * full height. The cells come from the golden, as the slots do.
 *
 * The rooms' own floors (planks in the barracks and the bedchamber, dressed stone in the library)
 * are copied from the server's cell table (`varnhold_floors.go`'s `CastleCell`s), which the golden
 * does not carry: a cell that moves there leaves its floor here until it is moved too.
 *
 * Every choice is a hash of a position and a seed, never `Math.random`. Pure planning, no Phaser;
 * `FieldScene` draws it.
 */

import type { FieldId } from "@/assets/types/client";
import type { ArtLight } from "@/render/art/manifest";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { PLAYER_RADIUS, WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import type { Furnishing } from "./barrensRoads";
import type { FieldPiece, KeepOut } from "./fieldDressing";
import { tileHash, type GroundPiece } from "./ground";
import { MASONRY_WALLS, planWalls, type PieceRule, type WallHeight, type WallPiece, type WallPost, type WallSheets } from "./walls";
import type { WallState } from "@/types/gameState";

const T = WORLD_PX_PER_TILE;

/** Castle Varnhold's floors, bottom to top (§A, §F R27): the order a stair climbs. */
export const CASTLE_FLOORS = ["varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"] as const satisfies readonly FieldId[];
export type CastleFloor = (typeof CASTLE_FLOORS)[number];

const floorIndex = (field: string): number => (CASTLE_FLOORS as readonly string[]).indexOf(field);

/** A floor's furnishing slots, as the golden has them. */
function furnishingsOf(floor: CastleFloor): readonly Furnishing[] {
  const world = golden.worlds.find((w) => w.field === floor);
  if (!world) throw new Error(`varnhold.golden.json has no ${floor} world`);
  return world.furnishings.map(({ kind, x, y }) => ({ kind, at: { x, y } }));
}

/** A floor's cells, as the golden has them: the castle kit's rooms, halls, corridors and stair halls. */
function cellsOf(floor: CastleFloor): readonly Rect[] {
  const world = golden.worlds.find((w) => w.field === floor);
  if (!world) throw new Error(`varnhold.golden.json has no ${floor} world`);
  return world.cells.map(({ x, y, w, h }) => ({ x, y, width: w, height: h }));
}

/**
 * Each floor's cells (§B R10, §Change: Owner review 2026-12-06): the rooms a player stands in, by which
 * the partitions stand full height or cut away.
 */
export const CASTLE_CELLS: Readonly<Record<CastleFloor, readonly Rect[]>> = {
  varnhold_hall: cellsOf("varnhold_hall"),
  varnhold_galleries: cellsOf("varnhold_galleries"),
  varnhold_quarters: cellsOf("varnhold_quarters"),
  varnhold_keep: cellsOf("varnhold_keep"),
};

/** The golden's furnishing slots on each floor (§J R55, §K R60): what stands where, never a rect. */
export const CASTLE_FURNISHINGS: Readonly<Record<CastleFloor, readonly Furnishing[]>> = {
  varnhold_hall: furnishingsOf("varnhold_hall"),
  varnhold_galleries: furnishingsOf("varnhold_galleries"),
  varnhold_quarters: furnishingsOf("varnhold_quarters"),
  varnhold_keep: furnishingsOf("varnhold_keep"),
};

/**
 * How a colliding furniture kind is drawn on its rect: its sheet on the rect's middle; `turn` names
 * how it picks its animation (`axis`: the way the rect runs, `x` or `y` unless `axes` names that
 * axis's animation; `facing`: `n` from the floor's south half, toward the far wall, else `s`);
 * `flat` lies under every body.
 */
export interface FurnitureLook {
  sheet: string;
  tall: boolean;
  turn?: "axis" | "facing";
  axes?: { x: string; y: string };
  flat?: true;
}

/**
 * How a furnishing slot's kind is drawn on its point: its sheet, and its animation, fixed or, for a
 * wall-hung piece, by the wall it is by (`hang`: the face it shows on a north wall, on a west wall).
 */
export interface FurnishingLook {
  sheet: string;
  tall: boolean;
  animation?: string;
  hang?: { north: string; west: string };
  flat?: true;
}

/** A floor's own room floors, laid over its halls' (§J R54). */
export interface RoomFloor {
  rect: Rect;
  sheet: string;
}

/** How the castle's floors are drawn (§J R54–R56, R58). */
export interface CastleInteriorLook {
  /** The partitions' masonry. */
  walls: WallSheets;
  /** Each colliding furniture kind (§B R11), by dressing kind. */
  furniture: Readonly<Record<string, FurnitureLook>>;
  /** Each furnishing slot's kind (§J R55). */
  furnishings: Readonly<Record<string, FurnishingLook>>;
  /** Each floor's rooms with a floor of their own. */
  rooms: Readonly<Record<CastleFloor, readonly RoomFloor[]>>;
  /** The grand stairs (§J R56), each on its stair gate. */
  stairs: { up: string; down: string };
  /** The light F1's door out spills: grey daylight through the threshold. */
  daylight: ArtLight;
  /** Each floor's bounds rung by the tower's perimeter wall (§J R58). */
  perimeter: true;
}

/**
 * A piece the castle plans: a baked prop, flat under every body where it lies on the floor. A wall-hung
 * piece by a partition names the point of that partition's line it hangs on (`wall`), so it is shown
 * only while the wall there stands full height, and its slot's kind (`decor`), which the wall's own
 * decor keeps its distance from; one by the floor's bounds always shows.
 */
export type InteriorPiece = FieldPiece & { flat?: true; wall?: Point; decor?: string };

/**
 * The castle's partitions (§J R54): the tower's masonry, its full-height face leaning to banners and
 * sconces over cobwebs (a kept house, not a ruin); the low face the tower's own. Dressed walls are the
 * spice, not the rule: most of a run is bare stone (§Change: Owner review 2026-12-06).
 */
export const CASTLE_WALLS: WallSheets = {
  ...MASONRY_WALLS,
  back: [
    [52, "plain"],
    [72, "pillar"],
    [83, "sconce"],
    [94, "banner"],
    [100, "cobweb"],
  ],
};

const room = (x: number, y: number, width: number, height: number, sheet: string): RoomFloor => ({
  rect: { x, y, width, height },
  sheet,
});

/** The castle's look, shared by its four floors: each floor's own is its rooms and the golden's slots. */
export const CASTLE_INTERIOR: CastleInteriorLook = {
  walls: CASTLE_WALLS,
  furniture: {
    // a column: the tower's full-height partition post, until the castle bakes one of its own
    pillar: { sheet: "tower_post_back", tall: true },
    long_table: { sheet: "castle_long_table", tall: false, turn: "axis" },
    // the great empty chair behind it stands over a player north of the board
    high_table: { sheet: "castle_high_table", tall: true },
    // the chapel altar is the lore object's (FS-94CK3 §I), standing before it: the dais rect lays the
    // chapel's flat stone dais alone, so the altar is drawn once
    altar_dais: { sheet: "dais", tall: false, flat: true },
    bookcase: { sheet: "castle_bookcase", tall: true, turn: "axis" },
    reading_table: { sheet: "castle_reading_table", tall: false },
    throne: { sheet: "castle_throne", tall: true, turn: "facing" },
    // a plain room's few pieces, reused from the baked dressing (§Change: Owner review 2026-12-06, OR8):
    // a rack stands bare, as every rack but the armoury's one
    bench: { sheet: "castle_bench", tall: false, turn: "axis" },
    weapon_rack: { sheet: "castle_weapon_rack", tall: false, turn: "axis", axes: { x: "x_bare", y: "y_bare" } },
    armour_stand: { sheet: "castle_armour_stand", tall: true },
    bed: { sheet: "castle_bed", tall: false },
    cradle: { sheet: "castle_cradle", tall: false },
    map_table: { sheet: "castle_map_table", tall: false },
  },
  furnishings: {
    banner: { sheet: "castle_wall_banner", tall: false, hang: { north: "s", west: "e" } },
    portrait: { sheet: "castle_portrait", tall: false, hang: { north: "s", west: "e" } },
    keep_window: { sheet: "castle_window", tall: false, hang: { north: "s", west: "e" } },
    wall_plaque: { sheet: "castle_wall_plaque", tall: false, hang: { north: "s", west: "e" } },
    // the Inn's hall pieces, until the castle bakes its own: a framed painting (three canvases) and a
    // lit wall lantern, the little torches between the sconces
    painting: { sheet: "painting", tall: false, hang: { north: "s", west: "e" } },
    lantern: { sheet: "lantern", tall: false, hang: { north: "wall_s", west: "wall_e" } },
    weapon_rack: { sheet: "castle_weapon_rack", tall: false, hang: { north: "x_full", west: "y_full" } },
    armour_stand: { sheet: "castle_armour_stand", tall: false },
    // the Inn's rug and the hall's candelabrum, its own amber on it, until the castle bakes its own
    rug: { sheet: "rug", tall: false, animation: "y", flat: true },
    candle_stand: { sheet: "candelabra", tall: false },
    bench: { sheet: "castle_bench", tall: false, animation: "x" },
    lectern: { sheet: "castle_lectern", tall: false },
    bed: { sheet: "castle_bed", tall: false },
    cradle: { sheet: "castle_cradle", tall: false },
    map_table: { sheet: "castle_map_table", tall: false },
  },
  // the server's cells (varnhold_floors.go), tuned onto the 40 px grid (§F R33)
  rooms: {
    // F1 flags, planks in barracks A and B
    varnhold_hall: [room(0, 760, 600, 520, "ground_planks"), room(0, 1280, 600, 520, "ground_planks")],
    // F2 flags, dressed stone in the library
    varnhold_galleries: [room(400, 320, 1120, 1160, "ground_dressed")],
    // F3 dressed stone, planks in the royal bedchamber
    varnhold_quarters: [room(400, 240, 1000, 520, "ground_planks")],
    // F4 dressed stone throughout
    varnhold_keep: [],
  },
  stairs: { up: "stairs_grand_up", down: "stairs_grand_down" },
  // a cold grey daylight, steady, spilling in through the open door from the Barrens
  daylight: { offset: { x: 0, y: -24 }, radius: 260, color: "silver", flicker: 0.04 },
  perimeter: true,
};

/** Each floor's halls' ground (§J R54): F1 and F2 flags, F3 and F4 dressed stone. */
export const CASTLE_HALLS: Readonly<Record<CastleFloor, string>> = {
  varnhold_hall: "ground_flags",
  varnhold_galleries: "ground_flags",
  varnhold_quarters: "ground_dressed",
  varnhold_keep: "ground_dressed",
};

const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/**
 * A castle floor's keep-outs by kind (§B R11, §J R55): the `wall`s apart, for the partitions; each
 * furniture kind's piece on its rect; and the rest (no kind, or one the castle does not know) handed
 * back for the interior's own dressing, so nothing that blocks goes undrawn.
 */
export function planCastleKeepOuts(
  keepOuts: readonly KeepOut[],
  look: CastleInteriorLook,
  size: { width: number; height: number },
): { partitions: KeepOut[]; pieces: InteriorPiece[]; rest: KeepOut[] } {
  const partitions: KeepOut[] = [];
  const pieces: InteriorPiece[] = [];
  const rest: KeepOut[] = [];
  for (const rect of keepOuts) {
    if (rect.dressing === "wall") {
      partitions.push(rect);
      continue;
    }
    const furniture = rect.dressing !== undefined && Object.hasOwn(look.furniture, rect.dressing) ? look.furniture[rect.dressing] : undefined;
    if (!furniture) {
      rest.push(rect);
      continue;
    }
    const at = middle(rect);
    const axes = furniture.axes ?? { x: "x", y: "y" };
    const animation =
      furniture.turn === "axis" ? (rect.width >= rect.height ? axes.x : axes.y) : furniture.turn === "facing" ? (at.y > size.height / 2 ? "n" : "s") : undefined;
    pieces.push({
      sheet: furniture.sheet,
      index: 0,
      at,
      tall: furniture.tall,
      ...(animation ? { animation } : {}),
      ...(furniture.flat ? { flat: true as const } : {}),
    });
  }
  return { partitions, pieces, rest };
}

/** The distance from `p` to the nearest point of `r`. */
const toRect = (p: Point, r: Rect): number =>
  Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.width)), Math.max(r.y - p.y, 0, p.y - (r.y + r.height)));

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/**
 * The wall nearest `at`, of the floor's partitions and its four bounds: whether it runs along world x
 * (a north or south wall) rather than along y, and, for a partition, the point of its line nearest
 * `at` (none for a bound).
 */
function nearestWall(at: Point, partitions: readonly Rect[], size: { width: number; height: number }): { alongX: boolean; wall?: Point } {
  let best = Math.min(at.y, size.height - at.y);
  let nearest: { alongX: boolean; wall?: Point } = { alongX: true };
  const west = Math.min(at.x, size.width - at.x);
  if (west < best) [best, nearest] = [west, { alongX: false }];
  for (const r of partitions) {
    const d = toRect(at, r);
    if (d >= best) continue;
    const alongX = r.width >= r.height;
    best = d;
    nearest = {
      alongX,
      wall: alongX
        ? { x: clamp(at.x, r.x, r.x + r.width), y: r.y + r.height / 2 }
        : { x: r.x + r.width / 2, y: clamp(at.y, r.y, r.y + r.height) },
    };
  }
  return nearest;
}

/**
 * The golden's furnishing slots as drawn (§J R55): each its kind's piece on its own point, never a
 * collider; a wall-hung piece shows the face of the wall nearest it (the bake hangs only a north
 * wall's south face and a west wall's east face, so a south or an east wall takes the same) and, when
 * that wall is a partition, names the point of it it hangs on. A slot of a kind the castle does not
 * know is skipped.
 */
export function planCastleFurnishings(
  slots: readonly Furnishing[],
  look: CastleInteriorLook,
  partitions: readonly Rect[],
  size: { width: number; height: number },
): InteriorPiece[] {
  return slots.flatMap(({ kind, at }) => {
    const furnishing = Object.hasOwn(look.furnishings, kind) ? look.furnishings[kind] : undefined;
    if (!furnishing) return [];
    const by = furnishing.hang && nearestWall(at, partitions, size);
    const animation = furnishing.hang && by ? (by.alongX ? furnishing.hang.north : furnishing.hang.west) : furnishing.animation;
    return [
      {
        sheet: furnishing.sheet,
        index: tileHash(Math.round(at.x), Math.round(at.y), 53),
        at,
        tall: furnishing.tall,
        ...(animation ? { animation } : {}),
        ...(furnishing.flat ? { flat: true as const } : {}),
        ...(by && by.wall ? { wall: by.wall, decor: kind } : {}),
      },
    ];
  });
}

/** How far inside a cell a body stands before it is in that cell: one in a doorway keeps the cell it came from. */
const CELL_MARGIN = PLAYER_RADIUS;

const within = (r: Rect, p: Point, margin: number): boolean =>
  p.x > r.x + margin && p.x < r.x + r.width - margin && p.y > r.y + margin && p.y < r.y + r.height - margin;

/**
 * The cell a body at `at` stands in (§Change: Owner review 2026-12-06): the one it was in (`current`)
 * while it is still inside it, else the one it has stepped a body's half-width into; still the one it
 * was in while it stands in a doorway, between two. Undefined before it is in any.
 */
export function castleCellAt(cells: readonly Rect[], at: Point, current?: Rect): Rect | undefined {
  if (current && within(current, at, 0)) return current;
  return cells.find((c) => within(c, at, CELL_MARGIN)) ?? current;
}

/**
 * How a castle floor's partitions stand round the player's cell (§Change: Owner review 2026-12-06):
 * its south and east walls, the two between it and the camera, are the low cut-away, so the player sees
 * into their own room; every other wall stands full height, so the rooms beyond are walled and only
 * guessed at from the minimap. A piece or post on one of those two lines and along the cell (its
 * corners too) is low. With no cell, every wall stands full height. Any full-height piece may carry
 * its sconce.
 */
export function castleWallRule(cell: Rect | undefined): PieceRule {
  return {
    height: (at) => {
      if (!cell) return "back";
      const [east, south] = [cell.x + cell.width, cell.y + cell.height];
      const onSouth = Math.abs(at.y - south) < 1 && at.x >= cell.x && at.x <= east;
      const onEast = Math.abs(at.x - east) < 1 && at.y >= cell.y && at.y <= south;
      return onSouth || onEast ? "front" : "back";
    },
    lit: () => true,
  };
}

/** The full-height kinds that are bare stone, not decor (§Change: Owner review 2026-12-06, OR5). */
export const CASTLE_BARE_KINDS: readonly string[] = ["plain", "pillar"];

/** Kinds that read alike on a wall: a sconce and a lantern are both a light, a portrait a painting. */
const LIKE: Readonly<Record<string, string>> = { sconce: "light", lantern: "light", portrait: "painting" };

/** What a decor kind reads as on a wall, for "never two alike side by side" (OR5). */
export const decorLike = (kind: string): string => LIKE[kind] ?? kind;

/** At most one decor piece in any this many consecutive wall pieces of a run (OR5). */
const DECOR_SPACING = 3;

/** A wall run shorter than this many pieces is bare stone throughout, but for a hung slot on it (OR5). */
const BARE_RUN_BELOW = 6;

/** The share of the longer wall runs, in percent, left bare stone throughout too, hashed from the run (OR5). */
const BARE_RUN_SHARE = 25;

/** One place a partition's piece or post stands, as each height draws it. */
export interface CastleWallSlot<T extends WallPiece | WallPost> {
  at: Point;
  back: T;
  front: T;
}

/**
 * A castle floor's partitions at both heights (§Change: Owner review 2026-12-06, OR1, OR3): each piece
 * and post once, as it stands full height and as it is cut away, so a wall rises or lowers piece by
 * piece as the player's cell changes. `hung` is the floor's wall-hung slots by partitions: each hangs
 * on the piece its wall point lies on (`hungOn`, -1 when none does), that piece's own face bare stone
 * and named by the slot's kind (`hung`).
 *
 * The full-height decor is sparse (OR5): along each wall run, at most one decor piece (the sheet's
 * sconces, banners and cobwebs, and the hung slots) in any {@link DECOR_SPACING} consecutive pieces,
 * and never two that read alike ({@link decorLike}) one after the other; a hashed piece breaking either
 * is bare stone instead. Some runs carry none of the sheet's decor at all: every short one
 * ({@link BARE_RUN_BELOW}) and a share of the rest ({@link BARE_RUN_SHARE}). The hung slots are placed
 * first and always stand. Deterministic from the walls and the seed, as every piece is.
 */
export function planCastleWalls(
  walls: readonly WallState[],
  seed: number,
  sheets: WallSheets,
  hung: readonly Pick<InteriorPiece, "wall" | "decor">[],
): {
  pieces: (CastleWallSlot<WallPiece> & { hung?: string })[];
  posts: CastleWallSlot<WallPost>[];
  hungOn: number[];
} {
  const at = (height: WallHeight) => planWalls(walls, seed, sheets, { rule: { height: () => height, lit: () => true } });
  const [back, front] = [at("back"), at("front")];
  const pieces: (CastleWallSlot<WallPiece> & { hung?: string })[] = back.pieces.map((p, i) => ({ at: p.at, back: p, front: front.pieces[i] }));
  const posts = back.posts.map((p, i) => ({ at: p.at, back: p, front: front.posts[i] }));

  const hungOn = hung.map(({ wall, decor }) => {
    if (!wall) return -1;
    let best = -1;
    let near = WORLD_PX_PER_TILE / 2 + 1e-6;
    pieces.forEach((p, i) => {
      const d = Math.hypot(p.at.x - wall.x, p.at.y - wall.y);
      if (d <= near) [best, near] = [i, d];
    });
    if (best >= 0 && decor) pieces[best].hung = decor;
    return best;
  });

  const stem = `${sheets.prefix}wall_back_`;
  const plain = sheets.back[0][1];
  const kindOf = (p: WallPiece) => p.sheet.slice(stem.length, -`_${p.axis}`.length);
  const runs = new Map<string, (CastleWallSlot<WallPiece> & { hung?: string })[]>();
  for (const p of pieces) runs.set(p.back.wallId, [...(runs.get(p.back.wallId) ?? []), p]);
  for (const run of runs.values()) {
    const fixed = run.flatMap((p, i) => (p.hung ? [{ i, like: decorLike(p.hung) }] : []));
    const first = run[0].at;
    const bare = run.length < BARE_RUN_BELOW || tileHash(Math.round(first.x), Math.round(first.y), seed ^ 0x6261_7265) % 100 < BARE_RUN_SHARE;
    let last: { i: number; like: string } | undefined;
    run.forEach((p, i) => {
      if (p.hung) {
        p.back = { ...p.back, sheet: `${stem}${plain}_${p.back.axis}` };
        last = { i, like: decorLike(p.hung) };
        return;
      }
      const kind = kindOf(p.back);
      if (CASTLE_BARE_KINDS.includes(kind)) return;
      const like = decorLike(kind);
      const next = fixed.find((f) => f.i > i);
      const clear =
        !bare &&
        (!last || (i - last.i >= DECOR_SPACING && last.like !== like)) &&
        !fixed.some((f) => Math.abs(f.i - i) < DECOR_SPACING) &&
        (!next || next.like !== like);
      if (clear) last = { i, like };
      else p.back = { ...p.back, sheet: `${stem}${plain}_${p.back.axis}` };
    });
  }
  return { pieces, posts, hungOn };
}

/**
 * The grand stair a stair gate on castle floor `here` is drawn as (§J R56): the stair up to a floor
 * above, the stair down to a floor below; none for a gate off the castle's floors (F1's door out).
 */
export function castlePassage(here: string, destination: string, look: CastleInteriorLook): string | undefined {
  const [from, to] = [floorIndex(here), floorIndex(destination)];
  if (from < 0 || to < 0 || from === to) return undefined;
  return to > from ? look.stairs.up : look.stairs.down;
}

/** Each room's own floor (§J R54): one tile of its sheet per world tile of its rect, its variant hashed. */
export function planRoomFloors(rooms: readonly RoomFloor[], seed: number): GroundPiece[] {
  return rooms.flatMap(({ rect, sheet }) => {
    const tiles: GroundPiece[] = [];
    for (let x = rect.x; x < rect.x + rect.width; x += T)
      for (let y = rect.y; y < rect.y + rect.height; y += T) {
        const at = { x: x + T / 2, y: y + T / 2 };
        tiles.push({ sheet, animation: "variants", index: tileHash(Math.floor(at.x / T), Math.floor(at.y / T), seed + 61), at });
      }
    return tiles;
  });
}
