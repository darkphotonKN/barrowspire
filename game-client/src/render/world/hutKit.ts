/**
 * A field hut's ground and dressing (FS-6J5F3 §C R21, R23), planned from the hut's walls as they
 * arrive, never from a second list of coordinates to drift from the server's:
 *
 * - its **ground**: its footprint under the roof's eave, and the ground before its door gap (the
 *   gap's width and a body either side, `DOOR_GROUND_DEPTH` out, §D R28). The field's keep-out
 *   dressing, tree stands and verges never stand on it.
 * - its **kit**: a cot, a stool, a pot and hanging herbs (the Fen's: a lit hearth, a stool, a
 *   barrel and a shelf, FS-T1V3G R26; Ain Veshan's: a mat, a pot and a stool, FS-R1SG7 R33), laid
 *   relative to the room against its back wall, so the walk in from the door and the room's
 *   middle, where a resident stands, stay clear. A spot the room is
 *   too small for is left out. Furnishing nothing: nothing in it collides (R23). The cot, the pot and
 *   the herbs are the kit's own sheets (bake models/hut.js); until one is baked its spot holds a prop
 *   already baked in its place: a bedroll, a water butt, potted herbs.
 * - its **look**, in a field whose huts name their own (Ain Veshan's adobe, FS-R1SG7 §G R33): the
 *   walls and roof it is built in, in place of the town's timber, once its sheets are baked.
 * - its **stilts**, in a field whose huts stand on them (the Fen's, FS-T1V3G R26): a plank deck
 *   with its posts out from each face its water keep-outs lie against.
 *
 * Pure planning, no Phaser; the field scene draws it.
 */

import type { FieldId } from "@/assets/types/client";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { PLAYER_RADIUS, type Point, type Rect } from "@/render/iso/projection";
import type { WallState } from "@/types/gameState";
import { doorGaps, type DoorGap } from "./buildingLooks";
import { housesFrom, splitBuildings, type House } from "./houses";
import type { IndoorSpot, TownHouseLook } from "./hubInteriors";
import { ROOF_EAVE } from "./roofs";
import { TIMBER_WALLS } from "./walls";

/** How deep the ground before a hut's door runs, out from its door face, in world px (§D R28). */
export const DOOR_GROUND_DEPTH = 120;

/** How far in from the door gap the walk into the room is kept clear of the kit, in world px. */
export const DOOR_LANE_DEPTH = 80;

/** The side of its room a hut's door gap is cut in. */
export type DoorSide = "s" | "e" | "n" | "w";

const EPSILON = 1e-6;

/** The side of `house` the gap stands on. */
export function doorSide(house: House, gap: DoorGap): DoorSide {
  const alongX = gap.width >= gap.height;
  if (alongX) return Math.abs(gap.position.y + gap.height - (house.y + house.height)) <= EPSILON ? "s" : "n";
  return Math.abs(gap.position.x + gap.width - (house.x + house.width)) <= EPSILON ? "e" : "w";
}

/** The ground before a door gap: its width and a body either side, `DOOR_GROUND_DEPTH` out (R28). */
function doorGround(house: House, gap: DoorGap): Rect {
  const r = PLAYER_RADIUS;
  const { x, y } = gap.position;
  switch (doorSide(house, gap)) {
    case "s":
      return { x: x - r, y: house.y + house.height, width: gap.width + 2 * r, height: DOOR_GROUND_DEPTH };
    case "n":
      return { x: x - r, y: house.y - DOOR_GROUND_DEPTH, width: gap.width + 2 * r, height: DOOR_GROUND_DEPTH };
    case "e":
      return { x: house.x + house.width, y: y - r, width: DOOR_GROUND_DEPTH, height: gap.height + 2 * r };
    case "w":
      return { x: house.x - DOOR_GROUND_DEPTH, y: y - r, width: DOOR_GROUND_DEPTH, height: gap.height + 2 * r };
  }
}

/** The ground every hut keeps, from the buildings' walls: each footprint under its eave, and before each door (R21). */
export function hutGround(walls: readonly WallState[]): Rect[] {
  const gaps = doorGaps(walls);
  return housesFrom(walls).flatMap((house) => [
    {
      x: house.x - ROOF_EAVE,
      y: house.y - ROOF_EAVE,
      width: house.width + 2 * ROOF_EAVE,
      height: house.height + 2 * ROOF_EAVE,
    },
    ...gaps.filter((g) => g.houseId === house.id).map((g) => doorGround(house, g)),
  ]);
}

/** Whether `at` stands off every rect of a hut's ground, edges included as on it. */
export function clearOfHuts(at: Point, ground: readonly Rect[]): boolean {
  return !ground.some((r) => at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height);
}

/** What a kit spot draws: its sheet, and how (a frame index, laid flat, cut per axis along its length). */
type KitLook = Pick<IndoorSpot, "sheet" | "index" | "flat"> & { along?: true };

/**
 * One spot of a kit, in the room's own frame: `u` along the back wall from its left, `v` out from it
 * toward the door, `size` as [along u, along v]. A `northWall` spot faces south whatever the door (a
 * shelf, whose sheet faces south only): its back on the north wall's inner face, `u` from the west
 * wall, `size` as [x, y]. A spot with a `standIn` draws it while its own `look` is not baked.
 */
type KitSpot = Omit<IndoorSpot, "at" | "size" | "animation" | "sheet" | "index" | "flat"> & {
  u: number;
  v: number;
  size: [number, number];
  look: KitLook;
  standIn?: KitLook;
  northWall?: true;
};

/** A hut's kit: what stands in its room, laid by {@link planHutKit}. */
export type HutKit = readonly KitSpot[];

/**
 * The hermit's kit, every field hut's unless its field has its own. Laid for a 200 × 200 room (a 240
 * hut inside its walls): the cot down the left wall, the herbs in the far corner, the pot beside
 * them, the stool between the cot and the herbs.
 */
export const HUT_KIT: HutKit = [
  // the cot down the left wall, running out from the back; meanwhile a bedroll laid flat
  { u: 40, v: 63, r: 36, size: [72, 110], look: { sheet: "cot", index: 0, along: true }, standIn: { sheet: "rug", index: 0, flat: true, along: true } },
  // the hanging herbs in the far corner; meanwhile potted herbs
  { u: 176, v: 24, r: 16, size: [32, 32], look: { sheet: "hanging_herbs" }, standIn: { sheet: "potted_plant", index: 1 } },
  // the pot beside them; meanwhile a water butt
  { u: 176, v: 72, r: 16, size: [32, 32], look: { sheet: "pot" }, standIn: { sheet: "barrel" } },
  { u: 130, v: 40, r: 12, size: [24, 24], look: { sheet: "stool", index: 0 } },
];

/**
 * Mother Silt's kit (FS-T1V3G §C R26), for the same 200 × 200 room: a small hearth, a brazier whose
 * flame lights the room while its roof is lifted, against the back wall's middle, the stool by it, a
 * barrel in the near corner, a shelf on the north wall. She stands at the room's middle, by the hearth.
 */
export const FEN_HUT_KIT: HutKit = [
  { u: 100, v: 28, r: 20, size: [40, 40], look: { sheet: "brazier" } },
  { u: 150, v: 52, r: 12, size: [24, 24], look: { sheet: "stool", index: 1 } },
  { u: 176, v: 24, r: 13, size: [26, 26], look: { sheet: "barrel" } },
  { u: 60, v: 0, r: 36, size: [72, 24], look: { sheet: "shelf", index: 0 }, tall: true, northWall: true },
];

/**
 * Ain Veshan's kit (FS-R1SG7 §G R33), for the same 200 × 200 room: a sleeping mat down the left wall,
 * a water pot in the far corner, a stool by it. Its door may stand in any face (the huts face the
 * plaza), and the kit turns with it, so the walk in and the middle stay clear whichever it is.
 */
export const VESHAN_HUT_KIT: HutKit = [
  // a woven mat laid flat down the left wall, running out from the back
  { u: 40, v: 63, r: 36, size: [72, 110], look: { sheet: "rug", index: 0, flat: true, along: true } },
  // the water pot in the far corner; meanwhile a water butt
  { u: 176, v: 24, r: 16, size: [32, 32], look: { sheet: "pot" }, standIn: { sheet: "barrel" } },
  { u: 140, v: 36, r: 12, size: [24, 24], look: { sheet: "stool", index: 0 } },
];

/**
 * The adobe house (FS-R1SG7 §G R33, §J R42): the timber house's pieces re-made in mud plaster, named
 * `adobe_` + each timber piece's name with the same kinds and shares, under a palm-thatch roof set
 * cut as the town's, with no chimney.
 */
export const ADOBE_LOOK: TownHouseLook = {
  sheets: { ...TIMBER_WALLS, prefix: "adobe_" },
  roof: { prefix: "adobe_", chimney: false },
};

/**
 * How a field's huts differ from the hermit's: their own kit, whether they stand on stilts at the
 * water, and their own house look.
 */
interface FieldHuts {
  kit: HutKit;
  /** Raised on a plank platform, its posts showing, at each face its water lies against ({@link planHutStilts}). */
  stilted?: true;
  /** The look its huts are built in; absent, the town's timber house (`townHouseLook`). */
  look?: TownHouseLook;
}

/**
 * Each field whose huts are not the hermit's, by field id: the Fen's Mother Silt's stilt hut
 * (FS-T1V3G §C R26), Ain Veshan's adobe huts (FS-R1SG7 §G R33).
 */
const FIELD_HUTS: Partial<Record<FieldId, FieldHuts>> = {
  forlorn_fen: { kit: FEN_HUT_KIT, stilted: true },
  ain_veshan: { kit: VESHAN_HUT_KIT, look: ADOBE_LOOK },
};

/** The kit a field's huts are dressed in: its own where {@link FIELD_HUTS} names one, else the hermit's. */
export function hutKitOf(field: FieldId): HutKit {
  return FIELD_HUTS[field]?.kit ?? HUT_KIT;
}

/**
 * The look a field's huts are built in, in place of the town's: its own where {@link FIELD_HUTS}
 * names one and the art has baked it (`baked` reports its walls' and its roof's sheets), else none,
 * and they stand in the town's timber look. The whole look stands in, never a piece of it, so a hut
 * is never half adobe and half timber.
 */
export function hutLookOf(field: FieldId, baked: (sheet: string) => boolean): TownHouseLook | undefined {
  const look = FIELD_HUTS[field]?.look;
  if (!look) return undefined;
  // the sheets the wall and roof drawing each read to tell baked art from its placeholder
  const walls = baked(`${look.sheets.prefix}wall_back_plain_x`);
  const roof = baked(`${look.roof.prefix}roof_slope`);
  return walls && roof ? look : undefined;
}

/** How near a face its water must lie for a stilted hut to stand on its platform there, in world px. */
export const STILT_WATER_REACH = 40;

/** How far a stilt platform's deck runs out from a wall face, past the roof's eave, in world px. */
export const STILT_DECK = 36;

/** The most a stilt platform's posts stand apart along its outer edge, in world px. */
export const STILT_POST_SPACING = 64;

/** How far in from its deck's outer edge a post stands, in world px. */
const STILT_POST_INSET = 6;

/**
 * A stilt hut's platform (FS-T1V3G §C R26): the planks of its deck, one strip out from each water
 * face and a square where two meet, and the posts along their outer edges, end to end.
 */
export interface HutStilts {
  house: House;
  /** The faces its water lies against. */
  sides: DoorSide[];
  deck: Rect[];
  posts: Point[];
}

/**
 * Each hut of `field` raised on its platform at the faces its water lies against, planned from the
 * walls as they arrive (the hut's and the `water` keep-outs'), never a second list of coordinates:
 * a face is a water edge when a water keep-out lies within {@link STILT_WATER_REACH} of it. None in
 * a field whose huts stand on the ground, and none for a hut with no water at its faces.
 */
export function planHutStilts(field: FieldId, walls: readonly WallState[]): HutStilts[] {
  if (!FIELD_HUTS[field]?.stilted) return [];
  const { buildings, keepOuts } = splitBuildings(walls);
  const water: Rect[] = keepOuts
    .filter((w) => w.dressing === "water")
    .map((w) => ({ x: w.position.x, y: w.position.y, width: w.width, height: w.height }));
  return housesFrom(buildings).flatMap((house) => {
    const sides = SIDES.filter((side) => water.some((pool) => overlaps(outside(house, side, STILT_WATER_REACH), pool)));
    return sides.length > 0 ? [stiltsOf(house, sides)] : [];
  });
}

const SIDES: readonly DoorSide[] = ["n", "w", "s", "e"];

/** The strip `depth` deep outside `house`'s `side` face, its length the face's. */
function outside(house: House, side: DoorSide, depth: number): Rect {
  const { x, y, width, height } = house;
  switch (side) {
    case "n":
      return { x, y: y - depth, width, height: depth };
    case "s":
      return { x, y: y + height, width, height: depth };
    case "w":
      return { x: x - depth, y, width: depth, height };
    case "e":
      return { x: x + width, y, width: depth, height };
  }
}

/** `house`'s platform on its water `sides`: a deck strip out from each, a corner square where two meet, posts along the outer edges. */
function stiltsOf(house: House, sides: DoorSide[]): HutStilts {
  const d = STILT_DECK;
  const { x, y, width, height } = house;
  const has = (side: DoorSide) => sides.includes(side);
  const deck = sides.map((side) => outside(house, side, d));
  const corners: [DoorSide, DoorSide, Rect][] = [
    ["n", "w", { x: x - d, y: y - d, width: d, height: d }],
    ["n", "e", { x: x + width, y: y - d, width: d, height: d }],
    ["s", "w", { x: x - d, y: y + height, width: d, height: d }],
    ["s", "e", { x: x + width, y: y + height, width: d, height: d }],
  ];
  for (const [a, b, square] of corners) if (has(a) && has(b)) deck.push(square);

  // each side's outer edge, carried over a corner square it meets, posts evenly along it
  const posts = new Map<string, Point>();
  const add = (p: Point) => posts.set(`${p.x},${p.y}`, p);
  const along = (from: number, to: number, at: (t: number) => Point) => {
    const n = Math.max(1, Math.ceil((to - from) / STILT_POST_SPACING));
    for (let i = 0; i <= n; i++) add(at(from + ((to - from) * i) / n));
  };
  // how far an edge runs past the face's end: over the corner square where the next side is water too
  const past = (next: DoorSide) => (has(next) ? d : 0) - STILT_POST_INSET;
  const out = d - STILT_POST_INSET;
  if (has("n")) along(x - past("w"), x + width + past("e"), (u) => ({ x: u, y: y - out }));
  if (has("s")) along(x - past("w"), x + width + past("e"), (u) => ({ x: u, y: y + height + out }));
  if (has("w")) along(y - past("n"), y + height + past("s"), (v) => ({ x: x - out, y: v }));
  if (has("e")) along(y - past("n"), y + height + past("s"), (v) => ({ x: x + width + out, y: v }));
  return { house, sides, deck, posts: [...posts.values()] };
}

/** How {@link planHutKit} dresses a room: which kit, and which sheets the art has baked. */
export interface HutKitOptions {
  /** The kit laid; the hermit's when not given. */
  kit?: HutKit;
  /** Whether the art has `sheet`; a spot whose own sheet it does not report draws its stand-in. */
  baked?: (sheet: string) => boolean;
}

/**
 * The kit laid in `house`'s room, `wall` px thick, its back wall the one across from `door` (the
 * south door's when it has none found). A spot that does not fit in the room, or would stand in
 * the walk in from the door or on the room's middle, is left out. A spot whose own sheet `baked`
 * does not report draws its stand-in.
 */
export function planHutKit(
  house: House,
  door: DoorGap | undefined,
  wall: number,
  { kit = HUT_KIT, baked = () => false }: HutKitOptions = {},
): IndoorSpot[] {
  const room = { x: house.x + wall, y: house.y + wall, width: house.width - 2 * wall, height: house.height - 2 * wall };
  const side = door ? doorSide(house, door) : "s";
  const across = side === "e" || side === "w";
  // the room's frame: the door's wall is u's, the depth from the back wall v's
  const depth = across ? room.width : room.height;
  const toWorld = (u: number, v: number): Point => {
    switch (side) {
      case "s":
        return { x: room.x + u, y: room.y + v };
      case "n":
        return { x: room.x + u, y: room.y + depth - v };
      case "e":
        return { x: room.x + v, y: room.y + u };
      case "w":
        return { x: room.x + depth - v, y: room.y + u };
    }
  };
  const lane = door ? doorLane(door, side) : undefined;
  const middle = { x: room.x + room.width / 2, y: room.y + room.height / 2 };

  return kit.flatMap(({ u, v, size, look, standIn, northWall, ...spot }) => {
    const at = northWall ? { x: room.x + u, y: room.y + size[1] / 2 } : toWorld(u, v);
    const [w, h] = across && !northWall ? [size[1], size[0]] : size;
    const rect = { x: at.x - w / 2, y: at.y - h / 2, width: w, height: h };
    if (!within(rect, room) || (lane && overlaps(rect, lane)) || containsPoint(rect, middle)) return [];
    const { along, ...drawn } = standIn && !baked(look.sheet) ? standIn : look;
    const placed: IndoorSpot = { ...spot, ...drawn, at, size: [w, h] };
    // the cot's (and the bedroll's) sheet is cut per axis: it runs out from the back wall
    if (along) placed.animation = across ? "x" : "y";
    return [placed];
  });
}

/** The walk in from a door gap: the gap carried `DOOR_LANE_DEPTH` into the room. */
function doorLane(gap: DoorGap, side: DoorSide): Rect {
  const { x, y } = gap.position;
  switch (side) {
    case "s":
      return { x, y: y - DOOR_LANE_DEPTH, width: gap.width, height: DOOR_LANE_DEPTH + gap.height };
    case "n":
      return { x, y, width: gap.width, height: DOOR_LANE_DEPTH + gap.height };
    case "e":
      return { x: x - DOOR_LANE_DEPTH, y, width: DOOR_LANE_DEPTH + gap.width, height: gap.height };
    case "w":
      return { x, y, width: DOOR_LANE_DEPTH + gap.width, height: gap.height };
  }
}

const within = (a: Rect, b: Rect) =>
  a.x >= b.x - EPSILON && a.y >= b.y - EPSILON && a.x + a.width <= b.x + b.width + EPSILON && a.y + a.height <= b.y + b.height + EPSILON;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const containsPoint = (r: Rect, p: Point) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
