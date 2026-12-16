/**
 * What stands on a field's ground (FS-X2F2H §Requirements 52, 54): a tree cluster or a rock on
 * each of the server's keep-out areas, and the road home with its signpost at the entrance gate.
 * A keep-out that names its dressing kind (`water`, `hedge`, `den`; §Change: A sprawling Meadows
 * R73, R74; a `ruin`, or a kind the look stands a prop on, FS-94CK3 §J R52; a camp's `camp_fire` and
 * `tent`, FS-W7RM2 §F R28) is dressed as that kind first; one with none, or a kind this client or the
 * field's look does not know, by today's size rule.
 *
 * Placed from the server's own state (its keep-out walls and its entrance gate), never from a
 * table of the client's, so a change to the server's map moves the dressing with it. Every
 * choice is a hash of the keep-out's position and a seed, never `Math.random`: every client
 * plants the same trees. Pure planning, no Phaser; `FieldScene` draws it.
 */

import type { ArtLight } from "@/render/art/manifest";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import {
  WORLD_PX_PER_TILE,
  type Point,
  type Rect,
} from "@/render/iso/projection";
import { ROAD_RUN_ON, tileHash, type GroundPiece } from "./ground";

/**
 * The baked sheets a field dresses its keep-outs with, chosen between by hash. A larger keep-out
 * stands either trees, tall enough to fade over a player behind them, or low clutter in their
 * place (an interior world's barrels and crates), which never does.
 */
export type FieldDressingLook = {
  /** Low growth at a cluster's foot. */
  undergrowth: readonly string[];
  /** A small keep-out's stones. */
  rocks: readonly string[];
  /**
   * Still water (a `water` keep-out): the baked water laid over it and the multiply that colours it
   * for this field (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06), the flat surface colour
   * drawn in its place until that sheet is baked, the reeds at its edge, its rim stones.
   */
  water?: { sheet?: string; tint?: number; surface: number; reeds: readonly string[]; rim: readonly string[] };
  /** A hedgerow (a `hedge` keep-out): the dense, low bush and bramble along its run. */
  hedge?: { growth: readonly string[] };
  /**
   * A wolf den (a `den` keep-out): the stones of its overhang, the old bones at its mouth, and the
   * colour of the dark hollow under it.
   */
  den?: { rocks: readonly string[]; bones: readonly string[]; hollow: number };
  /**
   * Keep-outs that stand one prop on their middle, by dressing kind (FS-94CK3 §J R52): a ruined
   * watchtower, a statue, a cairn. The sheet is the field's, so one server kind reads as each field
   * has it (the Barrens' toppled statue, the Sands' half-buried one); `tall` ones fade over a player.
   * A prop may play one of its sheet's animations, looped (`loop`: Ain Veshan's fountain, FS-R1SG7
   * §G R26), and may name what it draws as until its sheet is baked (`standIn`): another sheet, or
   * another kind the look dresses (the fountain as `water`).
   */
  props?: Readonly<Record<string, PropLook>>;
  /**
   * A crumbled wall (a `ruin` keep-out, R52): wall pieces `{stem}_{x|y}` a tile apart along its long
   * side, their variants by hash, and a pier at each end.
   */
  ruin?: { stem: string; pier: readonly string[] };
  /**
   * A camp (FS-W7RM2 §F R28): the campfire on a `camp_fire` keep-out with the light the bake leaves
   * to the client (its flame's halo and pool on the light-map, as a torch's), a tent on a `tent`
   * keep-out in one of its variants (its sheet's animations) by position, and round each fire a
   * bedroll and one to three of `crates`.
   */
  camp?: {
    fire: { sheet: string; light: ArtLight };
    tent: { sheet: string; variants: readonly string[] };
    bedroll: string;
    crates: readonly string[];
  };
} & (
  | {
      /** A cluster's trees; repeat a sheet to weight it. */
      trees: readonly string[];
      clutter?: undefined;
    }
  | {
      /** A cluster's low pieces, standing where trees would; repeat a sheet to weight it. */
      clutter: readonly string[];
      trees?: undefined;
    }
);

/**
 * The prop a keep-out's kind is dressed as (FS-94CK3 §J R52; FS-R1SG7 §G R26): one piece standing
 * on its middle, or, with `run`, a run of lengths laid along its long side.
 */
export interface PropLook {
  sheet: string;
  tall: boolean;
  /**
   * The sheet's animation it plays, looped; shown at its first frame under reduced motion. Ignored
   * on a `run` prop, whose lengths each play the animation named for their axis instead.
   */
  loop?: string;
  /** What it draws as until `sheet` is baked: another sheet, or the keep-out dressed as another kind. */
  standIn?: { sheet: string } | { kind: string };
  /**
   * Laid as a run along the keep-out's long side rather than one on its middle (the Sands' cleft
   * cliffs, FS-R1SG7 §H R35): a length at most every `pitch` world px, each the sheet's animation
   * named for that axis (`x` along world x, `y` along world y), its joining variant by hash.
   */
  run?: { pitch: number };
}

/**
 * A keep-out as the server sends it: its rect and, where it names one, its dressing kind (the
 * wall's optional `dressing`, FS-X2F2H §Change: A sprawling Meadows R73).
 */
export type KeepOut = Rect & { dressing?: string };

/** One baked prop on a world position. */
export interface FieldPiece {
  sheet: string;
  /** Variant within the sheet; the art library wraps it, so a raw hash is fine. */
  index: number;
  at: Point;
  /** Tall enough to stand over a player behind it: joins the occluders. */
  tall: boolean;
  /** The sheet's animation, where it is not the sheet's one (a tent's variant). */
  animation?: string;
  /** Plays `animation` on a loop rather than holding its frame (Ain Veshan's fountain, FS-R1SG7 §G R26). */
  loop?: true;
  /** A light the piece casts that its sheet does not declare (the campfire's flame, FS-W7RM2 §F R28). */
  light?: ArtLight;
}

/** A keep-out narrower than this, either way, is a rock outcrop rather than a grove. */
const ROCK_MAX_SIDE = 100;
/** World px² of keep-out per tree in a grove, and per stone in an outcrop. */
const TREE_AREA = 7000;
const ROCK_AREA = 1600;
/** Sparse: at most this many trees in a grove, stones in an outcrop. */
const MAX_TREES = 4;
const MAX_ROCKS = 3;
/** How far in from a keep-out's edge a piece's foot stands, as a share of the side. */
const INSET = 0.15;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
const pick = <T>(list: readonly T[], h: number): T => list[h % list.length];

/**
 * `count` feet spread through `rect`: one per cell along its longer side, each jittered inside
 * its cell and across the shorter side, all kept `INSET` in from the edge.
 */
function spread(rect: Rect, count: number, seed: number): Point[] {
  const alongX = rect.width >= rect.height;
  const long = alongX ? rect.width : rect.height;
  const short = alongX ? rect.height : rect.width;
  const feet: Point[] = [];
  for (let i = 0; i < count; i++) {
    const h = tileHash(Math.round(rect.x) + i, Math.round(rect.y), seed);
    const cell = long / count;
    const a = (h & 0xff) / 0xff;
    const b = ((h >>> 8) & 0xff) / 0xff;
    const along = i * cell + cell * (INSET + a * (1 - 2 * INSET));
    const across = short * (INSET + b * (1 - 2 * INSET));
    feet.push(
      alongX
        ? { x: rect.x + along, y: rect.y + across }
        : { x: rect.x + across, y: rect.y + along },
    );
  }
  return feet;
}

/** How far in from a water keep-out's edge its surface starts, as a share of the shorter side. */
export const WATER_BANK = 0.08;
/** World px of water edge per reed clump; a share of the slots stand bare. */
const REED_STEP = 44;
const REED_SHARE = 0x9a; // of 0xff
/** Stones on a pond's rim. */
const RIM_STONES = 3;
/** World px of hedgerow per piece of growth: dense, a bush or bramble every step. */
const HEDGE_STEP = 36;

/** A rect's four sides, by the compass: north is its top (least y), west its left (least x). */
export type Side = "north" | "east" | "south" | "west";

/** Which sides of a water keep-out run on into another's: no bank there, the water carries on. */
export type Joined = Readonly<Record<Side, boolean>>;

const OPEN: Joined = { north: false, east: false, south: false, west: false };
/** How far two water keep-outs must touch along a side to run on into each other, world px. */
const JOIN_OVERLAP = 20;

/** The overlap of `[a0, a1]` and `[b0, b1]`, 0 where they miss. */
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * Which sides of each `water` keep-out meet another's edge to edge (FS-W7RM2 §F R26): a stream laid
 * as a chain of rects, each run's rect square under the last, reads as one water across the joins.
 * A lone pond joins nothing; any other kind joins nothing.
 */
export function waterJoins(keepOuts: readonly KeepOut[]): Joined[] {
  const water = keepOuts.filter((k) => k.dressing === "water");
  const meets = (a: number, b: number) => Math.abs(a - b) < 1;
  return keepOuts.map((k) => {
    if (k.dressing !== "water") return OPEN;
    const across = (o: KeepOut) => overlap(k.x, k.x + k.width, o.x, o.x + o.width) >= JOIN_OVERLAP;
    const along = (o: KeepOut) => overlap(k.y, k.y + k.height, o.y, o.y + o.height) >= JOIN_OVERLAP;
    const others = water.filter((o) => o !== k);
    return {
      north: others.some((o) => meets(o.y + o.height, k.y) && across(o)),
      south: others.some((o) => meets(o.y, k.y + k.height) && across(o)),
      west: others.some((o) => meets(o.x + o.width, k.x) && along(o)),
      east: others.some((o) => meets(o.x, k.x + k.width) && along(o)),
    };
  });
}

/**
 * Still water on a keep-out (R86): reed clumps standing in a fringe round its edge, some slots
 * left bare, and a few stones on its rim (none where the look has none), all inside the keep-out,
 * the middle left open water for `planStillWater`'s surface, or a fen's bog water (FS-T1V3G §C R20).
 * A side `joined` to the next rect of a stream has no bank, so nothing stands along it: the reeds
 * and stones line the stream's banks only (FS-W7RM2 §F R26).
 */
export function planWaterFringe(
  rect: Rect,
  water: Pick<NonNullable<FieldDressingLook["water"]>, "reeds" | "rim">,
  seed: number,
  joined: Joined = OPEN,
): FieldPiece[] {
  const pieces: FieldPiece[] = [];
  const inset = Math.min(rect.width, rect.height) * WATER_BANK * 0.5;
  const ring = edgeRing(rect, inset);
  const banked = (t: number) => !joined[ring.side(t)];
  const slots = Math.max(8, Math.round(ring.length / REED_STEP));
  for (let i = 0; i < slots; i++) {
    if (!banked(i / slots)) continue;
    const at = ring.at(i / slots);
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 6);
    if ((h & 0xff) > REED_SHARE) continue;
    pieces.push({ sheet: pick(water.reeds, h >>> 8), index: h >>> 12, at, tall: false });
  }
  for (let i = 0; i < (water.rim.length > 0 ? RIM_STONES : 0); i++) {
    const h = tileHash(Math.round(rect.x) + i, Math.round(rect.y), seed + 7);
    const t = (i + ((h & 0xff) / 0xff) * 0.6) / RIM_STONES;
    if (!banked(t)) continue;
    pieces.push({ sheet: pick(water.rim, h >>> 8), index: h >>> 12, at: ring.at(t), tall: false });
  }
  return pieces;
}

/**
 * A hedgerow run (R86): bush and bramble every `HEDGE_STEP` along its long side, jittered a little
 * along and across, low enough to see over. The breaks between runs are the server's gaps.
 */
function planHedge(rect: Rect, hedge: NonNullable<FieldDressingLook["hedge"]>, seed: number): FieldPiece[] {
  const long = Math.max(rect.width, rect.height);
  const count = Math.max(2, Math.round(long / HEDGE_STEP));
  return spread(rect, count, seed + 8).map((at) => {
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 9);
    return { sheet: pick(hedge.growth, h >>> 4), index: h >>> 10, at, tall: false };
  });
}

/** Stones in a den's overhang, along its back; old bones at its mouth. */
const DEN_ROCKS = 4;
const DEN_BONES = 2;
/** A den's hollow, as a share of its keep-out: its half-width, half-depth, and how far toward the mouth its middle sits. */
const HOLLOW_WIDE = 0.3;
const HOLLOW_DEEP = 0.22;
const HOLLOW_AT = 0.62;

/**
 * A wolf den (R86): a rock overhang of stones along the keep-out's back (north) half, and old bones
 * in front of the hollow at its mouth, on its south edge where the pack lies; the hollow itself is
 * `planDenHollows`'s. All inside the keep-out.
 */
function planDen(rect: Rect, den: NonNullable<FieldDressingLook["den"]>, seed: number): FieldPiece[] {
  const back: Rect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height / 2 };
  const pieces = spread(back, DEN_ROCKS, seed + 10).map((at) => {
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 11);
    return { sheet: pick(den.rocks, h >>> 4), index: h >>> 10, at, tall: false };
  });
  const mouth: Rect = {
    x: rect.x + rect.width * 0.2,
    y: rect.y + rect.height * (1 - INSET),
    width: rect.width * 0.6,
    height: 0,
  };
  for (const at of spread(mouth, DEN_BONES, seed + 12)) {
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 13);
    pieces.push({ sheet: pick(den.bones, h >>> 4), index: h >>> 10, at, tall: false });
  }
  return pieces;
}

/**
 * A keep-out's long side (a tie goes to x): the axis it runs along, its length, and the point `d`
 * world px along it from its start, on the keep-out's centre line.
 */
function alongLongSide(rect: Rect): { axis: "x" | "y"; long: number; along: (d: number) => Point } {
  const axis = rect.width >= rect.height ? "x" : "y";
  const long = axis === "x" ? rect.width : rect.height;
  const along = (d: number): Point =>
    axis === "x" ? { x: rect.x + d, y: rect.y + rect.height / 2 } : { x: rect.x + rect.width / 2, y: rect.y + d };
  return { axis, long, along };
}

/**
 * A crumbled wall (FS-94CK3 §J R52): a wall piece a tile apart along the keep-out's long side on its
 * centre line, each its variant by hash (tall, mid, low, breach), and a pier at each end; all tall
 * enough to fade over a player behind them.
 */
function planCrumbledWall(rect: Rect, ruin: NonNullable<FieldDressingLook["ruin"]>, seed: number): FieldPiece[] {
  const { axis, long, along } = alongLongSide(rect);
  const count = Math.max(1, Math.round(long / T));
  const pieces: FieldPiece[] = [];
  for (let i = 0; i < count; i++) {
    const at = along(((i + 0.5) * long) / count);
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 14);
    pieces.push({ sheet: `${ruin.stem}_${axis}`, index: h >>> 4, at, tall: true });
  }
  for (const d of [0, long]) {
    const at = along(d);
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 15);
    pieces.push({ sheet: pick(ruin.pier, h >>> 4), index: h >>> 10, at, tall: true });
  }
  return pieces;
}

const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** Places round a fire a bedroll or a crate may lie, before the taken ones are dropped. */
const CAMP_SLOTS = 8;
/** How far from the fire's middle they lie, world px: past its ring, inside the camp's 140 px. */
const CAMP_NEAR = 80;
const CAMP_FAR = 112;
/** How far a bedroll or crate keeps from any keep-out's edge, world px: off the fire and the tents. */
const CAMP_CLEAR = 30;

/** Whether `p` lies on `r` or within `margin` of it. */
const near = (p: Point, r: Rect, margin: number) =>
  p.x >= r.x - margin && p.x <= r.x + r.width + margin && p.y >= r.y - margin && p.y <= r.y + r.height + margin;

/**
 * A camp's bedroll and its one to three crates round a fire (FS-W7RM2 §F R28): on a ring of places
 * about the fire's middle, turned and spaced by a hash of the fire's position and the seed alone, the
 * places on or beside a keep-out (the fire, its tents) dropped, the bedroll on the first left by hash,
 * the crates on the next. The walls arrive whole, so every client, and every arrival, lays the same.
 */
function planCampExtras(
  fire: Rect,
  camp: NonNullable<FieldDressingLook["camp"]>,
  keepOuts: readonly KeepOut[],
  seed: number,
): FieldPiece[] {
  const c = middle(fire);
  const [cx, cy] = [Math.round(c.x), Math.round(c.y)];
  const h0 = tileHash(cx, cy, seed + 16);
  const crates = 1 + (h0 % 3);
  const turn = ((h0 >>> 4) & 0xff) / 0xff;
  const places: { at: Point; h: number }[] = [];
  for (let i = 0; i < CAMP_SLOTS; i++) {
    const h = tileHash(cx + i, cy, seed + 17);
    const angle = ((i + turn) / CAMP_SLOTS) * 2 * Math.PI;
    const r = CAMP_NEAR + ((h & 0xff) / 0xff) * (CAMP_FAR - CAMP_NEAR);
    const at = { x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r };
    if (!keepOuts.some((k) => near(at, k, CAMP_CLEAR))) places.push({ at, h });
  }
  places.sort((p, q) => (p.h >>> 8) - (q.h >>> 8));
  return places.slice(0, 1 + crates).map(({ at, h }, i) => ({
    sheet: i === 0 ? camp.bedroll : pick(camp.crates, h >>> 16),
    index: 0,
    at,
    tall: false,
  }));
}

/**
 * A camp's keep-out (FS-W7RM2 §F R28): a fire as the campfire on its middle, casting its light, with
 * its bedroll and crates round it; a tent as a tent on its middle, its variant by its position.
 */
function planCamp(
  rect: KeepOut,
  camp: NonNullable<FieldDressingLook["camp"]>,
  keepOuts: readonly KeepOut[],
  seed: number,
): FieldPiece[] {
  if (rect.dressing === "tent") {
    const h = tileHash(Math.round(rect.x), Math.round(rect.y), seed + 18);
    return [{ sheet: camp.tent.sheet, index: 0, at: middle(rect), tall: false, animation: pick(camp.tent.variants, h >>> 4) }];
  }
  return [
    { sheet: camp.fire.sheet, index: 0, at: middle(rect), tall: false, light: camp.fire.light },
    ...planCampExtras(rect, camp, keepOuts, seed),
  ];
}

/** A dark hollow on the ground: an ellipse, world px, about its middle. */
export interface DenHollow {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
}

/**
 * The dark hollow under each `den` keep-out's overhang (R86): an ellipse at its middle across and
 * toward its mouth, inside it, for the scene to lay on the ground under the stones and bones.
 * Nothing for any other kind.
 */
export function planDenHollows(keepOuts: readonly KeepOut[]): DenHollow[] {
  return keepOuts
    .filter((k) => k.dressing === "den")
    .map((k) => ({
      x: k.x + k.width / 2,
      y: k.y + k.height * HOLLOW_AT,
      radiusX: k.width * HOLLOW_WIDE,
      radiusY: k.height * HOLLOW_DEEP,
    }));
}

/**
 * A rect's edge, `inset` in from it, walked clockwise from its top-left: `at(t)` for t in [0, 1),
 * and the side `side(t)` that point lies on.
 */
function edgeRing(
  rect: Rect,
  inset: number,
): { length: number; at: (t: number) => Point; side: (t: number) => Side } {
  const x0 = rect.x + inset;
  const y0 = rect.y + inset;
  const w = Math.max(0, rect.width - 2 * inset);
  const h = Math.max(0, rect.height - 2 * inset);
  const length = 2 * (w + h);
  const walk = (t: number): [Side, number] => {
    let d = (((t % 1) + 1) % 1) * length;
    if (d < w) return ["north", d];
    d -= w;
    if (d < h) return ["east", d];
    d -= h;
    if (d < w) return ["south", d];
    return ["west", d - w];
  };
  return {
    length,
    side: (t) => walk(t)[0],
    at: (t) => {
      const [side, d] = walk(t);
      if (side === "north") return { x: x0 + d, y: y0 };
      if (side === "east") return { x: x0 + w, y: y0 + d };
      if (side === "south") return { x: x0 + w - d, y: y0 + h };
      return { x: x0, y: y0 + h - d };
    },
  };
}

/**
 * A water surface on the ground, world px: a rect, each corner rounded by its own radius (none where
 * the water runs on past it), and the sides that are banks, where the daylight catches the edge.
 */
export interface WaterSurface extends Rect {
  corners: { tl: number; tr: number; br: number; bl: number };
  banks: readonly Side[];
}

const SIDES: readonly Side[] = ["north", "east", "south", "west"];

/** A surface over `rect` with banks on the sides not `joined`, the corners between two banks rounded. */
export function waterSurface(rect: Rect, joined: Joined): WaterSurface {
  const r = Math.min(rect.width, rect.height) * 0.35;
  const round = (a: Side, b: Side) => (joined[a] || joined[b] ? 0 : r);
  return {
    ...rect,
    corners: { tl: round("north", "west"), tr: round("north", "east"), br: round("south", "east"), bl: round("south", "west") },
    banks: SIDES.filter((side) => !joined[side]),
  };
}

/**
 * The open water of each `water` keep-out (R86): its rect drawn in from the edge by a narrow bank,
 * corners rounded, for the scene to lay on the ground under the reeds. A stream's rects run on into
 * each other (FS-W7RM2 §F R26): no bank and no rounding where one meets the next, so the chain reads
 * as one water, its banks broken only at its gaps. Nothing for any other kind.
 */
export function planStillWater(keepOuts: readonly KeepOut[]): WaterSurface[] {
  const joins = waterJoins(keepOuts);
  return keepOuts.flatMap((k, i) => {
    if (k.dressing !== "water") return [];
    const joined = joins[i];
    const bank = Math.min(k.width, k.height) * WATER_BANK;
    const [n, e, s, w] = SIDES.map((side) => (joined[side] ? 0 : bank));
    const rect = { x: k.x + w, y: k.y + n, width: k.width - w - e, height: k.height - n - s };
    return [waterSurface(rect, joined)];
  });
}

/** A water tile's opacity on one bank, so the ground shows through where the water meets it. */
const WATER_TILE_BANK = 0.7;
/** And at a corner between two banks, softer still, so the water's corner reads rounded. */
const WATER_TILE_CORNER = 0.4;
/** How far a tile's hash pushes its bank opacity either way: a ragged bank, not a ruled one. */
const WATER_TILE_RAG = 0.08;

/**
 * The baked water laid over each surface (FS-W7RM2, FS-RSRDG § Change: Owner review 2026-12-06), as
 * the Fen lays its bog water (FS-T1V3G §C R20): a tile per world tile at most a tile apart, covering
 * the surface edge to edge, its variant by hash; whole in the open water, softened along each bank,
 * softest at a corner between two banks. A side that runs on into the next rect of a stream (or the
 * strip under a crossing) is no bank: its tiles stay whole, so the water carries on across the join.
 */
export function planWaterTiles(surfaces: readonly WaterSurface[], sheet: string, seed: number): GroundPiece[] {
  const pieces: GroundPiece[] = [];
  for (const surface of surfaces) {
    const cols = Math.max(1, Math.ceil(surface.width / T));
    const rows = Math.max(1, Math.ceil(surface.height / T));
    const banked = (side: Side) => surface.banks.includes(side);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const at = { x: surface.x + ((i + 0.5) * surface.width) / cols, y: surface.y + ((j + 0.5) * surface.height) / rows };
        const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 9);
        const piece: GroundPiece = { sheet, animation: "variants", index: h >>> 4, at };
        const across = Number((i === 0 && banked("west")) || (i === cols - 1 && banked("east")));
        const along = Number((j === 0 && banked("north")) || (j === rows - 1 && banked("south")));
        const banks = across + along;
        if (banks > 0) piece.alpha = (banks === 1 ? WATER_TILE_BANK : WATER_TILE_CORNER) + ((h & 0xff) / 0xff - 0.5) * 2 * WATER_TILE_RAG;
        pieces.push(piece);
      }
  }
  return pieces;
}

/** What the art has baked, and whether the player asked for less motion: how a prop is drawn. */
export interface PropArt {
  baked: (sheet: string) => boolean;
  /** Reduced motion: a looping prop holds its first frame. */
  still: boolean;
}

/** The prop the look stands on `kind`, where it names one. */
const propOf = (look: FieldDressingLook, kind: string | undefined): PropLook | undefined =>
  kind !== undefined && look.props && Object.hasOwn(look.props, kind) ? look.props[kind] : undefined;

/**
 * Each keep-out whose kind's prop is not yet baked and stands in as another kind, as that kind:
 * Ain Veshan's fountain as `water` (FS-R1SG7 §G R26), so its still water and its reeds are laid as
 * any pool's. Every other keep-out as it came.
 */
export function standInKinds(keepOuts: readonly KeepOut[], look: FieldDressingLook, baked: (sheet: string) => boolean): KeepOut[] {
  return keepOuts.map((k) => {
    const prop = propOf(look, k.dressing);
    return prop?.standIn && "kind" in prop.standIn && !baked(prop.sheet) ? { ...k, dressing: prop.standIn.kind } : k;
  });
}

/**
 * A kind's prop on `at` (R52): its own sheet once baked, playing its loop unless the player asked
 * for less motion (then at the loop's first frame); until baked, its stand-in sheet where it names
 * one, else its own, which the scene leaves undrawn.
 */
function propPiece(prop: PropLook, at: Point, art: PropArt): FieldPiece {
  if (!art.baked(prop.sheet) && prop.standIn && "sheet" in prop.standIn) return { sheet: prop.standIn.sheet, index: 0, at, tall: prop.tall };
  const piece: FieldPiece = { sheet: prop.sheet, index: 0, at, tall: prop.tall };
  if (prop.loop === undefined) return piece;
  return art.still ? { ...piece, animation: prop.loop } : { ...piece, animation: prop.loop, loop: true };
}

/**
 * A kind's prop laid as a run (R35): lengths spread evenly along the keep-out's long side on its
 * centre line, none further apart than the run's pitch, so the run never breaks; each the animation
 * for that axis and a variant by hash once baked, its stand-in sheet in the same places until then.
 */
function propRun(rect: Rect, prop: PropLook, pitch: number, art: PropArt, seed: number): FieldPiece[] {
  const { axis, long, along } = alongLongSide(rect);
  const count = Math.max(1, Math.ceil(long / pitch));
  const baked = art.baked(prop.sheet);
  const sheet = !baked && prop.standIn && "sheet" in prop.standIn ? prop.standIn.sheet : prop.sheet;
  return Array.from({ length: count }, (_, i) => {
    const at = along(((i + 0.5) * long) / count);
    const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 19);
    const piece: FieldPiece = { sheet, index: h >>> 4, at, tall: prop.tall };
    return baked ? { ...piece, animation: axis } : piece;
  });
}

/**
 * The dressing on each keep-out, by its kind first (R74): still water, a hedgerow, a wolf den, a
 * crumbled wall, a camp's fire or tent (FS-W7RM2 §F R28), or the one prop the look stands on its kind
 * (a watchtower, a statue, a cairn; FS-94CK3 §J R52) or lays along it (the Sands' cliffs, FS-R1SG7 §H
 * R35), where the keep-out names one and the field's look dresses it, drawn as `art` has it baked
 * ({@link propPiece}, {@link propRun}). Otherwise by size: a small one is a rock outcrop of one to three stones; a larger
 * one is a grove of two to four trees (or as many low pieces, which never fade over a player) with a
 * bush at its foot. Every piece's foot lies inside its keep-out, so nothing stands on ground the
 * server lets anyone walk, save a camp's bedroll and crates, which lie low round its fire.
 */
export function planKeepOutDressing(
  keepOuts: readonly KeepOut[],
  look: FieldDressingLook,
  seed: number,
  art: PropArt,
): FieldPiece[] {
  const pieces: FieldPiece[] = [];
  const joins = waterJoins(keepOuts);
  for (const [i, rect] of keepOuts.entries()) {
    if (rect.dressing === "water" && look.water) {
      pieces.push(...planWaterFringe(rect, look.water, seed, joins[i]));
      continue;
    }
    if (rect.dressing === "hedge" && look.hedge) {
      pieces.push(...planHedge(rect, look.hedge, seed));
      continue;
    }
    if (rect.dressing === "den" && look.den) {
      pieces.push(...planDen(rect, look.den, seed));
      continue;
    }
    if (rect.dressing === "ruin" && look.ruin) {
      pieces.push(...planCrumbledWall(rect, look.ruin, seed));
      continue;
    }
    if ((rect.dressing === "camp_fire" || rect.dressing === "tent") && look.camp) {
      pieces.push(...planCamp(rect, look.camp, keepOuts, seed));
      continue;
    }
    const prop = propOf(look, rect.dressing);
    if (prop) {
      pieces.push(...(prop.run ? propRun(rect, prop, prop.run.pitch, art, seed) : [propPiece(prop, middle(rect), art)]));
      continue;
    }
    const area = rect.width * rect.height;
    const rocky = Math.min(rect.width, rect.height) < ROCK_MAX_SIDE;
    if (rocky) {
      const count = clamp(Math.round(area / ROCK_AREA), 1, MAX_ROCKS);
      spread(rect, count, seed + 1).forEach((at, i) => {
        const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 2 + i);
        pieces.push({
          sheet: pick(look.rocks, h),
          index: h >>> 4,
          at,
          tall: false,
        });
      });
      continue;
    }
    const count = clamp(Math.round(area / TREE_AREA), 2, MAX_TREES);
    const [cluster, tall] = look.trees ? [look.trees, true] : [look.clutter, false];
    spread(rect, count, seed + 3).forEach((at, i) => {
      const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 4 + i);
      pieces.push({
        sheet: pick(cluster, h >>> 3),
        index: h >>> 8,
        at,
        tall,
      });
    });
    if (look.undergrowth.length > 0) {
      // one bush toward the grove's near corner, where it reads in front of the trunks
      const h = tileHash(Math.round(rect.x), Math.round(rect.y), seed + 5);
      const at = {
        x: rect.x + rect.width * (1 - INSET - ((h & 0xff) / 0xff) * 0.2),
        y:
          rect.y +
          rect.height * (1 - INSET - (((h >>> 8) & 0xff) / 0xff) * 0.2),
      };
      pieces.push({
        sheet: pick(look.undergrowth, h >>> 16),
        index: h >>> 4,
        at,
        tall: false,
      });
    }
  }
  return pieces;
}

const T = WORLD_PX_PER_TILE;

/** Half the road's width, world px: one tile of dirt, edged by the grass-to-dirt blend. */
export const ROAD_HALF_WIDTH = T / 2;
/**
 * How far the road runs on into the field past the gate, and over the edge out of it: in an outdoor
 * world on into the wild ground as far as it fades there (FS-J08ZC §B R8), and an interior's edge
 * row reads as dirt, never a blend, the ground's fade taking the rest.
 */
const ROAD_IN = 160;
const ROAD_OUT = ROAD_RUN_ON;
/** Where the signpost stands from the gate: further in, and to one side of the road. */
const SIGNPOST_IN = 90;
const SIGNPOST_ASIDE = 60;

/** The map edge a gate stands on: the one nearest it. */
type GateSide = "west" | "east" | "north" | "south";

function sideOf(
  gate: Point,
  size: { width: number; height: number },
): GateSide {
  const away: [GateSide, number][] = [
    ["west", gate.x],
    ["east", size.width - gate.x],
    ["north", gate.y],
    ["south", size.height - gate.y],
  ];
  return away.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

/** The road home at a field's entrance gate (FS-X2F2H §Requirements 51, 54). */
export interface RoadHome {
  /** Trodden ground, laid as dirt: through the gate and over the map's edge. */
  paths: Rect[];
  /** Where the signpost reading the way home stands. */
  signpost: Point;
}

/**
 * The road from the field's entrance gate back toward the hub: dirt from inside the gate, through
 * it, over the edge the gate stands on and on past it, fading into the wild ground there in an
 * outdoor world (FS-J08ZC §B R8). The signpost stands beside the
 * road inside the gate's reach, mirroring the hub's own signpost at the field's gate. Without the
 * field's size the gate is taken to stand on the west edge, as the Meadows' does.
 */
export function planRoadHome(
  gate: Point,
  size: { width: number; height: number } = {
    width: Infinity,
    height: Infinity,
  },
): RoadHome {
  const side = sideOf(gate, size);
  const H = ROAD_HALF_WIDTH;
  switch (side) {
    case "east":
      return {
        paths: [
          {
            x: gate.x - ROAD_IN,
            y: gate.y - H,
            width: size.width - gate.x + ROAD_IN + ROAD_OUT,
            height: 2 * H,
          },
        ],
        signpost: { x: gate.x - SIGNPOST_IN, y: gate.y - SIGNPOST_ASIDE },
      };
    case "north":
      return {
        paths: [
          {
            x: gate.x - H,
            y: -ROAD_OUT,
            width: 2 * H,
            height: ROAD_OUT + gate.y + ROAD_IN,
          },
        ],
        signpost: { x: gate.x - SIGNPOST_ASIDE, y: gate.y + SIGNPOST_IN },
      };
    case "south":
      return {
        paths: [
          {
            x: gate.x - H,
            y: gate.y - ROAD_IN,
            width: 2 * H,
            height: size.height - gate.y + ROAD_IN + ROAD_OUT,
          },
        ],
        signpost: { x: gate.x - SIGNPOST_ASIDE, y: gate.y - SIGNPOST_IN },
      };
    default:
      return {
        paths: [
          {
            x: -ROAD_OUT,
            y: gate.y - H,
            width: ROAD_OUT + gate.x + ROAD_IN,
            height: 2 * H,
          },
        ],
        signpost: { x: gate.x + SIGNPOST_IN, y: gate.y - SIGNPOST_ASIDE },
      };
  }
}
