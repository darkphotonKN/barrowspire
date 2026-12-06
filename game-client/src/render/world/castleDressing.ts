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
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import type { Furnishing } from "./barrensRoads";
import type { FieldPiece, KeepOut } from "./fieldDressing";
import { tileHash, type GroundPiece } from "./ground";
import { MASONRY_WALLS, type WallSheets } from "./walls";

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

/** The golden's furnishing slots on each floor (§J R55, §K R60): what stands where, never a rect. */
export const CASTLE_FURNISHINGS: Readonly<Record<CastleFloor, readonly Furnishing[]>> = {
  varnhold_hall: furnishingsOf("varnhold_hall"),
  varnhold_galleries: furnishingsOf("varnhold_galleries"),
  varnhold_quarters: furnishingsOf("varnhold_quarters"),
  varnhold_keep: furnishingsOf("varnhold_keep"),
};

/**
 * How a colliding furniture kind is drawn on its rect: its sheet on the rect's middle; `turn` names
 * how it picks its animation (`axis`: `x` or `y` the way the rect runs; `facing`: `n` from the
 * floor's south half, toward the far wall, else `s`); `flat` lies under every body.
 */
export interface FurnitureLook {
  sheet: string;
  tall: boolean;
  turn?: "axis" | "facing";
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

/** A piece the castle plans: a baked prop, flat under every body where it lies on the floor. */
export type InteriorPiece = FieldPiece & { flat?: true };

/**
 * The castle's partitions (§J R54): the tower's masonry, its full-height face leaning to banners and
 * sconces over cobwebs (a kept house, not a ruin); the low face the tower's own.
 */
export const CASTLE_WALLS: WallSheets = {
  ...MASONRY_WALLS,
  back: [
    [35, "plain"],
    [55, "pillar"],
    [73, "sconce"],
    [95, "banner"],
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
  },
  furnishings: {
    banner: { sheet: "castle_wall_banner", tall: false, hang: { north: "s", west: "e" } },
    portrait: { sheet: "castle_portrait", tall: false, hang: { north: "s", west: "e" } },
    keep_window: { sheet: "castle_window", tall: false, hang: { north: "s", west: "e" } },
    wall_plaque: { sheet: "castle_wall_plaque", tall: false, hang: { north: "s", west: "e" } },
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
    const animation =
      furniture.turn === "axis" ? (rect.width >= rect.height ? "x" : "y") : furniture.turn === "facing" ? (at.y > size.height / 2 ? "n" : "s") : undefined;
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

/**
 * Whether the wall nearest `at` runs along world x (a north or south wall) rather than along y: of
 * the floor's partitions and its four bounds.
 */
function nearestRunsAlongX(at: Point, partitions: readonly Rect[], size: { width: number; height: number }): boolean {
  let best = Math.min(at.y, size.height - at.y);
  let alongX = true;
  const west = Math.min(at.x, size.width - at.x);
  if (west < best) [best, alongX] = [west, false];
  for (const wall of partitions) {
    const d = toRect(at, wall);
    if (d < best) [best, alongX] = [d, wall.width >= wall.height];
  }
  return alongX;
}

/**
 * The golden's furnishing slots as drawn (§J R55): each its kind's piece on its own point, never a
 * collider; a wall-hung piece shows the face of the wall nearest it (the bake hangs only a north
 * wall's south face and a west wall's east face, so a south or an east wall takes the same). A slot
 * of a kind the castle does not know is skipped.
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
    const animation = furnishing.hang
      ? nearestRunsAlongX(at, partitions, size)
        ? furnishing.hang.north
        : furnishing.hang.west
      : furnishing.animation;
    return [
      {
        sheet: furnishing.sheet,
        index: tileHash(Math.round(at.x), Math.round(at.y), 53),
        at,
        tall: furnishing.tall,
        ...(animation ? { animation } : {}),
        ...(furnishing.flat ? { flat: true as const } : {}),
      },
    ];
  });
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
