/**
 * The wild edge (FS-J08ZC §C, §D; ADR-0131): the wilderness past an outdoor world's edge, planned
 * from the world's own edge kit. Client-only scenery with its foot wholly outside the map: no
 * entity, no collision, no keep-out. The server's bounds are the only barrier.
 *
 * One shared planner for the hub and every outdoor field (R10). Every pick is a hash of a lattice
 * cell and the world seed (`tileHash`, never `Math.random`), so two clients and every visit plan
 * the same wilderness (R11). A dense **thicket** lines every edge, then the **wild** thins to a floor
 * out to the camera's reach (R12). Nothing tall stands where it could cover a player at the south
 * and east edges (R13), every edge gate keeps a corridor (R14), keep-clear rects stay empty (R15) and
 * a world never plans more than its cap (R16). Flat pieces lie in the ground (R9); a kit's runs
 * stand along one side (R22).
 *
 * Pure: no Phaser. Drawing is `scene.ts`'s `addWildEdge` and the ground layer's `wild` pieces.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers, and this is pure maths
import {
  WORLD_PX_PER_TILE,
  screenToWorld,
  worldToScreen,
  type Point,
  type Rect,
} from "@/render/iso/projection";
import { multiply } from "@/utils/canvasPalette";
import { TINT_IDENTITY } from "@/utils/theme";
import { pastEdge, tileHash, wildDusk, wildDuskShade } from "./ground";

const T = WORLD_PX_PER_TILE;

/** How deep the thicket runs past the edge, world px (R12): 4 tiles. */
export const THICKET_DEPTH = 160;
/** How far past the south and east edges only `low` pieces stand, world px (R13). */
export const FRONT_SETBACK = 160;
/** How near an edge a gate must lie to open a corridor in the wild edge, world px (R14). */
export const GATE_EDGE = 120;
/**
 * The most a world plans (R16): standing pieces, and flat pieces (each tile of a patch one). A bound
 * on cost, never on reach: every world's kit plans well under it (the Sands, the most, about 3 400
 * standing; the Fen about 2 500 flat), so the wild runs on to the camera's limit. What a frame draws
 * is held by the chunks ({@link WILD_SHOWN_MAX}); a hidden sprite costs a frame next to nothing.
 */
export const WILD_CAP = { standing: 5000, flat: 4000 } as const;
/** The most standing pieces any camera position shows at the logical view (R17). */
export const WILD_SHOWN_MAX = 400;
/**
 * The wild's floor (R12): this many standing pieces per square tile, from `at` world px (18 tiles)
 * out. Reached by 18 tiles, not 24, so no camera position shows more than {@link WILD_SHOWN_MAX}
 * once the wild runs on to the reach.
 */
export const WILD_FLOOR = { density: 0.04, at: 720 } as const;
/**
 * The side of the chunks a wild edge's standing pieces are shown and hidden by, screen px (R17):
 * small enough that the view grown by one chunk never shows more than {@link WILD_SHOWN_MAX}.
 */
export const WILD_CHUNK = 128;

/**
 * A player's drawn box about their foot, screen px (R13): the body as it stands, not its frame's
 * empty margins. What no tall piece's frame on the south or east may overlap.
 */
export const PLAYER_BOX = { left: 28, right: 28, up: 88, down: 8 } as const;

/** The thicket's lattice: one piece per cell, `PITCH` along the edge by `ROW` out from it. */
const THICKET_PITCH = 48;
const THICKET_ROW = 80;
/** How far a thicket piece strays from its cell's centre, either way, world px. */
const THICKET_JITTER = 5;
/** The wild's lattice: one cell a tile, kept by its density. */
const WILD_CELL = T;
const WILD_JITTER = 16;
/** The thicket's density, standing pieces per square tile: one per thicket cell. */
const THICKET_DENSITY = (T * T) / (THICKET_PITCH * THICKET_ROW);
/** Clustered pieces share one species over a cell this wide, world px: a wood of one kind. */
const CLUSTER_CELL = 200;
/** The flat pieces' lattice, and the share of its cells that carry one. */
const FLAT_CELL = 2 * T;
const FLAT_SHARE = 0.35;
const FLAT_JITTER = 24;
/** A patch's radius when its kit entry names none, tiles. */
const PATCH_RADIUS = 1.5;
/** How far a tile's own hash pushes it in or out of a patch, tiles: a ragged rim. */
const PATCH_RAG = 0.4;
/** A corridor's least half-width past a gate's range, and the gate range it takes at the least (R14). */
const CORRIDOR_PAD = 40;
const CORRIDOR_MIN_RANGE = 60;

/** Salts, so the thicket, the wild, the flats and the runs hash apart. */
const SALT = { thicket: 101, wild: 211, flat: 307, run: 401, patch: 503, cluster: 601 } as const;

export type WildBand = "thicket" | "wild";
/** World n = -y, e = +x: the side of the map a piece stands past. */
export type WildSide = "n" | "e" | "s" | "w";

/**
 * The axis a run on each side runs along, as a run sheet baked along both axes names its
 * animations (`wild_cliff`): `x` along world x on the north and south, `y` along world y on the
 * west and east.
 */
export const RUN_AXIS: Readonly<Record<WildSide, "x" | "y">> = { n: "x", s: "x", w: "y", e: "y" };

/** A standing piece of an edge kit (R22). */
export interface EdgePiece {
  sheet: string;
  /** The sheet drawn while `sheet` is not baked or not loaded (R20); a new sheet always names one. */
  standIn?: string;
  /** How often it is picked beside the kit's other pieces. */
  weight: number;
  /** The bands it may stand in. */
  bands: readonly WildBand[];
  /** Drawn no taller than a player's knee (R13): it may stand within the south and east setback. */
  low?: boolean;
  /** Stands in woods of its own kind rather than mixed in (R22). */
  cluster?: boolean;
  /** A multiply over it, mixed from `BARROW_HEX` tokens (R26, ADR-0117); under the dusk. */
  tint?: number;
}

/**
 * A flat piece of an edge kit (R9): painted into the ground, never stood as a sprite. A `decal` is
 * one frame of its sheet; a `patch` lays its sheet, a ground overlay material (the Fen's black pools
 * in its bog water), over every tile within `radius` tiles.
 */
export interface EdgeFlat {
  flat: "decal" | "patch";
  sheet: string;
  weight: number;
  bands: readonly WildBand[];
  /** A patch's radius, tiles; absent, 1.5. */
  radius?: number;
  tint?: number;
}

/**
 * A run (R22): a continuous feature along one whole side, laid every `pitch` world px at `depth`
 * world px past the edge (beyond the thicket), broken only by a gate's corridor: the Barrens'
 * mountain wall.
 */
export interface EdgeRun {
  side: WildSide;
  sheet: string;
  standIn?: string;
  /**
   * The animation of `sheet` the run is drawn as; absent, the sheet's first. A run on a sheet baked
   * along both axes (`wild_cliff`) names its side's, {@link RUN_AXIS}, or it lies across its run on
   * one pair of sides. Never applied to the stand-in.
   */
  animation?: string;
  pitch: number;
  depth: number;
  /**
   * Carries on past both ends of its side by its `depth`, at the same pitch, so a ring of runs
   * meets at its corners rather than leaving each corner a depth square open. Its corner pieces
   * keep every rule a run's others do: the reach, a corridor, the front edges' players (R13, R14).
   */
  corners?: boolean;
  low?: boolean;
  tint?: number;
}

/** One world's table of pieces (R22), in `edgeKits/<world>.ts`. */
export interface EdgeKit {
  pieces: readonly EdgePiece[];
  flats?: readonly EdgeFlat[];
  runs?: readonly EdgeRun[];
}

/** A gate, as the planner reads it: where it stands and its range, world px (R14). */
export interface WildGate {
  at: Point;
  range: number;
}

/** A sheet's frame as drawn at its foot, screen px: its size and where its foot is, 0..1. */
export interface FrameSize {
  width: number;
  height: number;
  anchor: { x: number; y: number };
}

export interface WildEdgeInput {
  width: number;
  height: number;
  /** The camera's reach, screen px: `projectedBounds(width, height, cameraMargin)` (§A R4). */
  reach: Rect;
  kit: EdgeKit;
  /** The world's gates; only those within {@link GATE_EDGE} of an edge open a corridor. */
  gates: readonly WildGate[];
  /** World rects no standing foot falls in (R15): what already stands past the edge. */
  keepClear: readonly Rect[];
  /** The world's seed (`worldSeed`). */
  seed: number;
  /**
   * A sheet's frame as drawn, or undefined when the manifest has no such sheet (R13). A tall piece
   * stands on the south or east only where every frame it may be drawn with (its sheet's, its
   * stand-in's, those known) is clear of the players there, and one at least is known.
   */
  frame: (sheet: string) => FrameSize | undefined;
  /** The caps; absent, {@link WILD_CAP}. */
  caps?: { standing: number; flat: number };
}

/** A standing piece as planned (R10): drawn as its sheet, else its stand-in, at its foot. */
export interface WildStanding {
  sheet: string;
  standIn?: string;
  /**
   * The animation of `sheet` it is drawn as (a run's, {@link EdgeRun.animation}); absent, the
   * sheet's first. The stand-in is always drawn as its own first.
   */
  animation?: string;
  /** The sheet's variant; the art library wraps it. */
  index: number;
  /** The foot, world px, outside the map. */
  at: Point;
  side: WildSide;
  band: WildBand | "run";
  low: boolean;
  /** How far it lies past the edge, world px (`pastEdge`). */
  past: number;
  /** Its `wildDusk` shade, 0..`WILD_DUSK.most` (R18). */
  dusk: number;
  /** The multiply it is drawn under: its kit's tint, then its dusk. */
  tint: number;
}

/** A flat piece as planned (R9): one ground stamp, shaded by its dusk. */
export interface WildFlat {
  sheet: string;
  animation: string;
  index: number;
  at: Point;
  kind: "decal" | "tile";
  past: number;
  /** The multiply it is painted under: its kit's tint, then its dusk. */
  shade: number;
}

export interface WildEdgePlan {
  standing: WildStanding[];
  flat: WildFlat[];
}

/** A gate's corridor (R14): past `side`, within `half` of its centreline at `along`. */
interface Corridor {
  side: WildSide;
  along: number;
  half: number;
}

/** A hash as a share, 0..1. */
const share = (h: number) => h / 0x1_0000_0000;
/** A hash's byte at `shift`, as a share either way, -1..1. */
const sway = (h: number, shift: number) => (((h >>> shift) & 0xff) / 0xff - 0.5) * 2;

/** The side a point outside the map stands past: the one it lies furthest past. */
function sideOf(p: Point, width: number, height: number): WildSide {
  const past: [WildSide, number][] = [
    ["n", -p.y],
    ["e", p.x - width],
    ["s", p.y - height],
    ["w", -p.x],
  ];
  return past.reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/** Whether `p` stands within the south or east setback, where only low pieces may (R13). */
function inFrontSetback(p: Point, width: number, height: number): boolean {
  return (p.y > height && p.y - height <= FRONT_SETBACK) || (p.x > width && p.x - width <= FRONT_SETBACK);
}

/** Every corridor the gates open (R14): one per edge a gate lies within GATE_EDGE of. */
function corridorsOf(gates: readonly WildGate[], width: number, height: number): Corridor[] {
  const out: Corridor[] = [];
  for (const { at, range } of gates) {
    const half = Math.max(range, CORRIDOR_MIN_RANGE) + CORRIDOR_PAD;
    if (at.y <= GATE_EDGE) out.push({ side: "n", along: at.x, half });
    if (height - at.y <= GATE_EDGE) out.push({ side: "s", along: at.x, half });
    if (at.x <= GATE_EDGE) out.push({ side: "w", along: at.y, half });
    if (width - at.x <= GATE_EDGE) out.push({ side: "e", along: at.y, half });
  }
  return out;
}

/** Whether `p` lies in a corridor: past its side, within its half-width of its centreline. */
function inCorridor(p: Point, corridors: readonly Corridor[], width: number, height: number): boolean {
  return corridors.some((c) => {
    switch (c.side) {
      case "n":
        return p.y < 0 && Math.abs(p.x - c.along) <= c.half;
      case "s":
        return p.y > height && Math.abs(p.x - c.along) <= c.half;
      case "w":
        return p.x < 0 && Math.abs(p.y - c.along) <= c.half;
      case "e":
        return p.x > width && Math.abs(p.y - c.along) <= c.half;
    }
  });
}

const within = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** Whether a world point's foot lies inside the camera's reach, screen px. */
function inReach(p: Point, reach: Rect): boolean {
  return within(worldToScreen(p.x, p.y), reach);
}

/**
 * The t in [0, 1] over which a box sliding from `a` to `b` (screen px) overlaps `rect`: a non-empty
 * open interval, or undefined. Each side of the overlap test is linear in t.
 */
function sweptOverlap(rect: Rect, a: Point, b: Point, box: typeof PLAYER_BOX): boolean {
  let lo = 0;
  let hi = 1;
  // value(t) = v0 + t·dv must lie strictly between min and max
  const clamp = (v0: number, dv: number, min: number, max: number) => {
    if (dv === 0) {
      if (v0 <= min || v0 >= max) hi = -1;
      return;
    }
    const t1 = (min - v0) / dv;
    const t2 = (max - v0) / dv;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  };
  // the player's box centre-line x against the frame grown by the box either side; likewise y
  clamp(a.x, b.x - a.x, rect.x - box.right, rect.x + rect.width + box.left);
  clamp(a.y, b.y - a.y, rect.y - box.down, rect.y + rect.height + box.up);
  return lo < hi;
}

/** A frame stood on a world foot, screen px. */
function frameRect(frame: FrameSize, at: Point): Rect {
  const s = worldToScreen(at.x, at.y);
  return {
    x: s.x - frame.anchor.x * frame.width,
    y: s.y - frame.anchor.y * frame.height,
    width: frame.width,
    height: frame.height,
  };
}

/**
 * Whether a frame at `at` overlaps the drawn box of a player standing anywhere on the map's south
 * or east edge (R13).
 */
function coversFrontEdge(frame: FrameSize, at: Point, width: number, height: number): boolean {
  const rect = frameRect(frame, at);
  const south = [worldToScreen(0, height), worldToScreen(width, height)] as const;
  const east = [worldToScreen(width, 0), worldToScreen(width, height)] as const;
  return sweptOverlap(rect, ...south, PLAYER_BOX) || sweptOverlap(rect, ...east, PLAYER_BOX);
}

/** The sheet a piece is drawn with (R20): its own when loaded, else its stand-in's, else none. */
export function wildSheet(
  piece: { sheet: string; standIn?: string },
  has: (sheet: string) => boolean,
): string | undefined {
  if (has(piece.sheet)) return piece.sheet;
  if (piece.standIn !== undefined && has(piece.standIn)) return piece.standIn;
  return undefined;
}

/** The kit's tint, then the dusk at `past`, as one multiply. */
const tinted = (tint: number | undefined, past: number) => multiply(tint ?? TINT_IDENTITY, wildDuskShade(past));

/** Picks one of `list` by weight with the share `roll`, 0..1. */
function byWeight<P extends { weight: number }>(list: readonly P[], roll: number): P | undefined {
  const total = list.reduce((sum, p) => sum + p.weight, 0);
  if (total <= 0) return undefined;
  let left = roll * total;
  for (const p of list) {
    left -= p.weight;
    if (left < 0) return p;
  }
  return list[list.length - 1];
}

/** The world rect the camera's reach box covers: every world point it may show. */
function reachWorld(reach: Rect): Rect {
  const corners = [
    screenToWorld(reach.x, reach.y),
    screenToWorld(reach.x + reach.width, reach.y),
    screenToWorld(reach.x, reach.y + reach.height),
    screenToWorld(reach.x + reach.width, reach.y + reach.height),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The standing density at `past` world px (R12): the thicket's, falling linearly to the floor. */
function wildDensity(past: number): number {
  const t = Math.min(1, Math.max(0, (past - THICKET_DEPTH) / (WILD_FLOOR.at - THICKET_DEPTH)));
  return THICKET_DENSITY + (WILD_FLOOR.density - THICKET_DENSITY) * t;
}

/**
 * The wild edge of one outdoor world (R10–R16, R22): its standing pieces and its flat ones. An empty
 * kit plans nothing.
 */
export function planWildEdge(input: WildEdgeInput): WildEdgePlan {
  const { width, height, reach, kit, keepClear, seed, frame } = input;
  const caps = input.caps ?? WILD_CAP;
  const corridors = corridorsOf(input.gates, width, height);
  const open = (p: Point) =>
    (p.x < 0 || p.y < 0 || p.x > width || p.y > height) && inReach(p, reach) && !inCorridor(p, corridors, width, height);
  const clear = (p: Point) => open(p) && !keepClear.some((r) => within(p, r));

  /** Whether a piece may stand at `p` (R13): low, or tall and clear of every player at the front. */
  const mayStand = (piece: { sheet: string; standIn?: string; low?: boolean }, p: Point) => {
    if (piece.low) return true;
    if (inFrontSetback(p, width, height)) return false;
    if (p.x <= width && p.y <= height) return true;
    // every frame it may be drawn with (a sheet not in the manifest is never drawn), and one at least
    const frames = [piece.sheet, piece.standIn]
      .map((sheet) => (sheet === undefined ? undefined : frame(sheet)))
      .filter((f): f is FrameSize => f !== undefined);
    return frames.length > 0 && frames.every((f) => !coversFrontEdge(f, p, width, height));
  };

  /** A kit piece for the cell hashed `h` at `p` in `band`, or none (R13, R22). */
  const pick = (h: number, p: Point, band: WildBand): EdgePiece | undefined => {
    const eligible = kit.pieces.filter((piece) => piece.bands.includes(band));
    let piece = byWeight(eligible, share(h));
    if (piece?.cluster) {
      // a wood of one kind: the clustered species of this cluster cell
      const cell = tileHash(Math.floor(p.x / CLUSTER_CELL), Math.floor(p.y / CLUSTER_CELL), seed + SALT.cluster);
      piece = byWeight(eligible.filter((e) => e.cluster), share(cell));
    }
    if (piece && mayStand(piece, p)) return piece;
    // too tall here: the low pieces of the band, by the same roll
    return byWeight(eligible.filter((e) => e.low), share(h));
  };

  const standing: WildStanding[] = [];
  type Stood = Pick<EdgePiece, "sheet" | "standIn" | "low" | "tint"> & { animation?: string };
  const stand = (piece: Stood, at: Point, band: WildStanding["band"], h: number) => {
    const past = pastEdge(at, width, height);
    standing.push({
      sheet: piece.sheet,
      ...(piece.standIn !== undefined ? { standIn: piece.standIn } : {}),
      ...(piece.animation !== undefined ? { animation: piece.animation } : {}),
      index: h >>> 8,
      at,
      side: sideOf(at, width, height),
      band,
      low: !!piece.low,
      past,
      dusk: wildDusk(past),
      tint: tinted(piece.tint, past),
    });
  };

  if (kit.pieces.length > 0) {
    // the thicket (R12): rows along each side, one piece a cell, so no stretch of edge goes bare.
    // The north and south rows run on over the corners; the west and east between them.
    const rows = Math.ceil(THICKET_DEPTH / THICKET_ROW);
    const sides: { from: number; to: number; at: (along: number, out: number) => Point }[] = [
      { from: -THICKET_DEPTH, to: width + THICKET_DEPTH, at: (a, o) => ({ x: a, y: -o }) },
      { from: -THICKET_DEPTH, to: width + THICKET_DEPTH, at: (a, o) => ({ x: a, y: height + o }) },
      { from: 0, to: height, at: (a, o) => ({ x: -o, y: a }) },
      { from: 0, to: height, at: (a, o) => ({ x: width + o, y: a }) },
    ];
    sides.forEach(({ from, to, at }, s) => {
      for (let r = 0; r < rows; r++)
        for (let i = 0; from + (i + 0.5) * THICKET_PITCH < to; i++) {
          const h = tileHash(i, r * 4 + s, seed + SALT.thicket);
          const along = from + (i + 0.5) * THICKET_PITCH + sway(h, 8) * THICKET_JITTER;
          const out = Math.min(THICKET_DEPTH, (r + 0.5) * THICKET_ROW + sway(h, 16) * THICKET_JITTER);
          const p = at(along, out);
          if (!clear(p)) continue;
          const piece = pick(h, p, "thicket");
          if (piece) stand(piece, p, "thicket", h);
        }
    });

    // the wild (R12): a tile lattice over the reach, each cell kept by the density where it lies
    const box = reachWorld(reach);
    for (let cx = Math.floor(box.x / WILD_CELL); cx * WILD_CELL < box.x + box.width; cx++)
      for (let cy = Math.floor(box.y / WILD_CELL); cy * WILD_CELL < box.y + box.height; cy++) {
        const h = tileHash(cx, cy, seed + SALT.wild);
        const p = {
          x: (cx + 0.5) * WILD_CELL + sway(h, 8) * WILD_JITTER,
          y: (cy + 0.5) * WILD_CELL + sway(h, 16) * WILD_JITTER,
        };
        const past = pastEdge(p, width, height);
        if (past <= THICKET_DEPTH || !clear(p)) continue;
        const keep = tileHash(cx, cy, seed + SALT.wild + 1);
        if (share(keep) >= wildDensity(past) * ((WILD_CELL * WILD_CELL) / (T * T))) continue;
        const piece = pick(h, p, "wild");
        if (piece) stand(piece, p, "wild", h);
      }
  }

  // the runs (R22): along one whole side at a fixed pitch beyond the thicket, broken by corridors;
  // one with corners on past both ends by its depth, the same lattice run on either way
  for (const [k, run] of (kit.runs ?? []).entries()) {
    const long = run.side === "n" || run.side === "s" ? width : height;
    const past = run.corners ? run.depth : 0;
    for (let i = -Math.ceil(past / run.pitch); (i + 0.5) * run.pitch < long + past; i++) {
      const along = (i + 0.5) * run.pitch;
      const p =
        run.side === "n"
          ? { x: along, y: -run.depth }
          : run.side === "s"
            ? { x: along, y: height + run.depth }
            : run.side === "w"
              ? { x: -run.depth, y: along }
              : { x: width + run.depth, y: along };
      if (!clear(p) || !mayStand(run, p)) continue;
      stand(run, p, "run", tileHash(i, k, seed + SALT.run));
    }
  }

  return {
    standing: thin(standing, caps.standing, (piece) => piece.band !== "wild"),
    flat: thin(planFlats(input, open), caps.flat, () => false),
  };
}

/** Flat pieces (R9): decals and patches over the reach, never in a corridor. */
function planFlats(input: WildEdgeInput, open: (p: Point) => boolean): WildFlat[] {
  const { width, height, reach, kit, seed } = input;
  const flats = kit.flats ?? [];
  if (flats.length === 0) return [];
  const out: WildFlat[] = [];
  const laid = new Set<string>();
  const box = reachWorld(reach);
  for (let cx = Math.floor(box.x / FLAT_CELL); cx * FLAT_CELL < box.x + box.width; cx++)
    for (let cy = Math.floor(box.y / FLAT_CELL); cy * FLAT_CELL < box.y + box.height; cy++) {
      const h = tileHash(cx, cy, seed + SALT.flat);
      if (share(tileHash(cx, cy, seed + SALT.flat + 1)) >= FLAT_SHARE) continue;
      const p = {
        x: (cx + 0.5) * FLAT_CELL + sway(h, 8) * FLAT_JITTER,
        y: (cy + 0.5) * FLAT_CELL + sway(h, 16) * FLAT_JITTER,
      };
      if (!open(p)) continue;
      const band: WildBand = pastEdge(p, width, height) <= THICKET_DEPTH ? "thicket" : "wild";
      const flat = byWeight(flats.filter((f) => f.bands.includes(band)), share(h));
      if (!flat) continue;
      if (flat.flat === "decal") {
        const past = pastEdge(p, width, height);
        out.push({ sheet: flat.sheet, animation: "variants", index: h >>> 4, at: p, kind: "decal", past, shade: tinted(flat.tint, past) });
        continue;
      }
      // a patch: every tile within its radius, the rim ragged by each tile's own hash
      const radius = flat.radius ?? PATCH_RADIUS;
      const [tx0, ty0] = [Math.floor(p.x / T), Math.floor(p.y / T)];
      const reachOf = Math.ceil(radius + PATCH_RAG);
      for (let tx = tx0 - reachOf; tx <= tx0 + reachOf; tx++)
        for (let ty = ty0 - reachOf; ty <= ty0 + reachOf; ty++) {
          const at = { x: (tx + 0.5) * T, y: (ty + 0.5) * T };
          const th = tileHash(tx, ty, seed + SALT.patch);
          if (Math.hypot(at.x - p.x, at.y - p.y) / T > radius + sway(th, 0) * PATCH_RAG) continue;
          const key = `${tx},${ty}`;
          if (laid.has(key) || !open(at)) continue;
          laid.add(key);
          const past = pastEdge(at, width, height);
          out.push({ sheet: flat.sheet, animation: "variants", index: th >>> 4, at, kind: "tile", past, shade: tinted(flat.tint, past) });
        }
    }
  return out;
}

/**
 * Holds a plan to its cap (R16): the farthest pieces go first, never one `kept` marks (the thicket,
 * and a kit's runs: a ridge or a wall thinned by plan order would lose a rank on some sides only).
 * The order of what stays is the plan's own.
 */
function thin<P extends { past: number }>(pieces: P[], cap: number, kept: (piece: P) => boolean): P[] {
  if (pieces.length <= cap) return pieces;
  const thinnable = pieces
    .map((piece, i) => ({ piece, i }))
    .filter(({ piece }) => !kept(piece))
    .sort((a, b) => b.piece.past - a.piece.past || b.i - a.i);
  const gone = new Set(thinnable.slice(0, pieces.length - cap).map(({ i }) => i));
  return pieces.filter((_, i) => !gone.has(i));
}
