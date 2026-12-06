/**
 * The ground: decorative, client-side, and the same on every client (FS-2325V §C.1).
 *
 * Every choice is a hash of world tile coordinates and a per-world seed, never `Math.random`,
 * so two players looking at the same place see the same tiles and decals. Pure planning: the
 * result names sheets from the sprite manifest and world positions; drawing is `scene.ts`.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers, and this is pure maths
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import type { House } from "./houses";
import { TINT_IDENTITY } from "@/utils/theme";

/** Which kind of world is being dressed. Mirrors `ClientGameState.world_type`. */
export type WorldKind = "hub" | "run" | "field";

/** One ground tile, decal or floor tile to draw: a manifest sheet and frame, at a world point. */
export interface GroundPiece {
  sheet: string;
  animation: string;
  /** Frame within the animation; the art library wraps it, so a raw hash is fine. */
  index: number;
  /** World position of the tile's centre (or the decal's footprint). */
  at: Point;
  /** 0..1, for ground fading out past the map's edge (an apron); absent, opaque. */
  alpha?: number;
  /** A multiply over this tile alone, 0xRRGGBB: a forest's darker litter. Absent, as baked. */
  shade?: number;
  /**
   * Drawn mirrored left to right, which turns a tile's grain from world x to world y: a fen's
   * planks along a boardwalk that runs along y (FS-T1V3G §C R21). Absent, as baked.
   */
  flip?: boolean;
}

const T = WORLD_PX_PER_TILE;

/** A well-mixed 32-bit hash of a world tile. Deterministic across clients and sessions. */
export function tileHash(tx: number, ty: number, seed: number): number {
  let h =
    Math.imul(tx | 0, 0x27d4eb2d) ^
    Math.imul(ty | 0, 0x165667b1) ^
    Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A multiply colour eased halfway back to none: each channel halfway to full. */
function halfway(shade: number, other = TINT_IDENTITY): number {
  const up = (shift: number) => {
    const v = (shade >> shift) & 0xff;
    const w = (other >> shift) & 0xff;
    return Math.round(v + (w - v) / 2) << shift;
  };
  return up(16) | up(8) | up(0);
}

/** The seed each kind of world scatters its ground with. */
export function worldSeed(kind: WorldKind): number {
  return WORLD_SEEDS[kind];
}

const WORLD_SEEDS: Record<WorldKind, number> = {
  hub: 0x4855_4231,
  run: 0x5255_4e31,
  // a field's own pattern (FS-X2F2H §Requirements 54); each field's colours are its look's
  // (fieldLook.ts)
  field: 0x4649_4531,
};

/** World n = -y, e = +x: the edge a transition tile's second material intrudes from. */
export type Edge = "n" | "e" | "s" | "w" | "ne" | "se" | "sw" | "nw";

/**
 * The edge of a tile that a neighbouring material intrudes from, given which of the eight
 * neighbours carry it. Two adjacent sides make a corner; a lone diagonal makes a corner too.
 * Undefined when no neighbour carries it.
 */
export function transitionEdge(
  other: (dx: number, dy: number) => boolean,
): Edge | undefined {
  const n = other(0, -1);
  const s = other(0, 1);
  const e = other(1, 0);
  const w = other(-1, 0);
  if (n && e) return "ne";
  if (n && w) return "nw";
  if (s && e) return "se";
  if (s && w) return "sw";
  if (n) return "n";
  if (e) return "e";
  if (s) return "s";
  if (w) return "w";
  if (other(1, -1)) return "ne";
  if (other(-1, -1)) return "nw";
  if (other(1, 1)) return "se";
  if (other(-1, 1)) return "sw";
  return undefined;
}

type Material = "grass" | "dirt";

const within = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

const centreOf = (tx: number, ty: number): Point => ({
  x: (tx + 0.5) * T,
  y: (ty + 0.5) * T,
});

/**
 * Ground laid past the map's edge (FS-0XMCP R18), where nobody walks: tiles within a world rect
 * outside the map, fading out over `fade` world px from `from` (where the ground leaves the map,
 * on its edge) into the dark the camera shows there. Paths running through it carry on as dirt.
 */
export interface Apron extends Rect {
  from: Point;
  fade: number;
  /**
   * An apron along a whole straight edge (a field's ground running on past every side, FS-X2F2H
   * §Requirements 54): the fade is measured from the edge line through `from` that runs along this
   * world axis, not from the point. Absent, the fade is radial from `from` (a gate's mouth).
   */
  along?: "x" | "y";
}

export interface GroundOptions {
  width: number;
  height: number;
  kind: WorldKind;
  /** Trodden ground (world rects), laid as dirt. The hub's paths. */
  paths?: readonly Rect[];
  /** Ground past the edge (the hub's gates). */
  aprons?: readonly Apron[];
  /**
   * Open ground is trodden barrow dirt rather than grass: a forest's trails and clearings
   * (FS-3QHQZ §Requirements 25). Paths stay dirt; only `litter` grows.
   */
  trodden?: boolean;
  /**
   * Ground under cover (world rects): a forest's stands, laid as the grass sheet, which the
   * forest's tint turns to dark leaf litter, blended where it meets the trail.
   */
  litter?: readonly Rect[];
  /** A multiply over the litter alone, 0xRRGGBB, so it lies darker than the trail beside it. */
  litterShade?: number;
  /** A multiply over the trodden open ground alone, 0xRRGGBB: a fen's peat-dark mud (FS-T1V3G §C R21). */
  trailShade?: number;
  /**
   * Tiles laid as given over the ground and its decals, under the houses' floors: a fen's bog water
   * and boardwalks (FS-T1V3G §C R20, R21). Absent, none.
   */
  overlay?: readonly GroundPiece[];
}

/** How far a tile's own hash pushes its apron fade, either way: a ragged rim, not a line. */
const APRON_RAG = 0.1;
/** The share of an apron's fade over which its ground is still laid whole. */
const APRON_WHOLE = 0.3;
/** Below this an apron tile is not laid at all. */
const APRON_MIN_ALPHA = 0.06;

/**
 * The outdoor ground over `[0, width] × [0, height]`, one tile per world tile. A run is barrow
 * dirt; the hub is grass with dirt paths, and grass bordering dirt takes the blend tile.
 */
export function planGround({
  width,
  height,
  kind,
  paths = [],
  aprons = [],
  trodden = false,
  litter = [],
  litterShade,
  trailShade,
}: GroundOptions): GroundPiece[] {
  const seed = worldSeed(kind);
  const cols = Math.ceil(width / T);
  const rows = Math.ceil(height / T);
  // a run and a forest's trails are barrow dirt; the hub and an open field are grass
  const base: Material = kind === "run" || trodden ? "dirt" : "grass";
  const material = (tx: number, ty: number): Material => {
    const c = centreOf(tx, ty);
    if (paths.some((p) => within(c, p))) return "dirt";
    // a forest runs on past its edge under its trees: the border's litter meets no trail there
    const offMap = tx < 0 || ty < 0 || tx >= cols || ty >= rows;
    return litter.some((r) => within(c, r)) || (trodden && offMap) ? "grass" : base;
  };

  const tile = (tx: number, ty: number): GroundPiece => {
    const at = centreOf(tx, ty);
    const index = tileHash(tx, ty, seed);
    const m = material(tx, ty);
    const edge =
      m === "grass"
        ? transitionEdge((dx, dy) => material(tx + dx, ty + dy) === "dirt")
        : undefined;
    const piece: GroundPiece = edge
      ? { sheet: "ground_grass_dirt", animation: edge, index: 0, at }
      : { sheet: `ground_${m}`, animation: "variants", index, at };
    // under a forest's trees the grass is litter, shaded down from the trail; where it meets the
    // trail, half shaded, so the blend tile's dirt does not step down from the dirt beside it.
    // A fen's trail is shaded too, its peat mud: the blend tile then halfway between the two
    if (trodden && m === "grass" && (litterShade !== undefined || (edge && trailShade !== undefined)))
      piece.shade = edge ? halfway(litterShade ?? TINT_IDENTITY, trailShade) : litterShade;
    if (trodden && m === "dirt" && trailShade !== undefined) piece.shade = trailShade;
    return piece;
  };

  const tiles: GroundPiece[] = [];
  for (let tx = 0; tx < cols; tx++)
    for (let ty = 0; ty < rows; ty++) tiles.push(tile(tx, ty));

  // aprons past the edge: each tile once, however the aprons overlap
  const laid = new Set<string>();
  for (const apron of aprons)
    for (let tx = Math.floor(apron.x / T); tx * T < apron.x + apron.width; tx++)
      for (let ty = Math.floor(apron.y / T); ty * T < apron.y + apron.height; ty++) {
        if (tx >= 0 && ty >= 0 && tx < cols && ty < rows) continue;
        const key = `${tx},${ty}`;
        if (laid.has(key)) continue;
        const c = centreOf(tx, ty);
        if (!within(c, apron)) continue;
        const away =
          apron.along === "x"
            ? Math.abs(c.y - apron.from.y)
            : apron.along === "y"
              ? Math.abs(c.x - apron.from.x)
              : Math.hypot(c.x - apron.from.x, c.y - apron.from.y);
        if (away >= apron.fade) continue;
        // whole near the edge, then easing out, each tile's hash roughening the rim
        const rag = ((tileHash(tx, ty, seed + 5) & 0xff) / 0xff - 0.5) * 2 * APRON_RAG;
        const t = Math.min(1, Math.max(0, (away / apron.fade - APRON_WHOLE) / (1 - APRON_WHOLE) + rag));
        const alpha = 1 - t * t * (3 - 2 * t);
        if (alpha < APRON_MIN_ALPHA) continue;
        laid.add(key);
        tiles.push({ ...tile(tx, ty), alpha });
      }
  return tiles;
}

/**
 * How deep a field's ground fades into its edge tint, world px: the outermost tile (FS-KSD6K
 * §Requirements 16).
 */
export const EDGE_FADE = T;
/**
 * Steps across the fade: bands, not a shader, so it erases the same on every renderer. Divides
 * `EDGE_FADE` evenly, so the bands meet on whole world px with no gap.
 */
const EDGE_FADE_BANDS = 10;

/** A world rect of painted ground to erase, by this share, 0..1 (1 takes it all). */
export interface FadeBand extends Rect {
  erase: number;
}

/**
 * Where a field's painted ground is erased so it fades into the edge tint the camera shows past
 * the map (FS-KSD6K §Requirements 16): bands along every edge, taking more of the ground the
 * nearer the edge over `EDGE_FADE`, and everything past the edge out to `reach`, so any road or
 * tile overhanging the edge goes with the ground. Where bands overlap (a corner) their erasures
 * compound, so a corner fades at least as much as either edge.
 */
export function planEdgeFade(width: number, height: number, reach: number): FadeBand[] {
  const step = EDGE_FADE / EDGE_FADE_BANDS;
  const bands: FadeBand[] = [];
  for (let k = 0; k < EDGE_FADE_BANDS; k++) {
    // kept: a smoothstep from none at the edge to all at the fade's depth, at the band's middle
    const s = (k + 0.5) / EDGE_FADE_BANDS;
    const erase = 1 - s * s * (3 - 2 * s);
    const d = k * step;
    bands.push(
      { x: 0, y: d, width, height: step, erase },
      { x: 0, y: height - d - step, width, height: step, erase },
      { x: d, y: 0, width: step, height, erase },
      { x: width - d - step, y: 0, width: step, height, erase },
    );
  }
  // past the edge: north and south the full reach wide, west and east between them
  bands.push(
    { x: -reach, y: -reach, width: width + 2 * reach, height: reach, erase: 1 },
    { x: -reach, y: height, width: width + 2 * reach, height: reach, erase: 1 },
    { x: -reach, y: 0, width: reach, height, erase: 1 },
    { x: width, y: 0, width: reach, height, erase: 1 },
  );
  return bands;
}

/** Barrow earth breaking up through a tower's halls: patches of one sheet, edged by another. */
export interface GroundPatches {
  /** The material the patches are, e.g. `ground_dirt`. */
  sheet: string;
  /** The transition laid on a hall tile the patch intrudes on, one animation per edge. */
  edge: string;
  /** How many patches a floor carries. */
  count: number;
}

/** A patch's radius, in tiles: from this… */
const PATCH_MIN = 1.1;
/** …to this much larger, so patches differ in size. */
const PATCH_SPREAD = 1.4;
/** How far a tile's own hash pushes it in or out of a patch, in tiles: ragged rims. */
const PATCH_RAG = 0.45;

/** Whether each world tile lies in one of `patches.count` blobs placed by `seed`. */
function patchTiles(
  cols: number,
  rows: number,
  patches: GroundPatches,
  seed: number,
): (tx: number, ty: number) => boolean {
  const blobs = [...Array(patches.count).keys()].map((k) => {
    const h = tileHash(k, 0x5041, seed);
    return {
      x: ((h & 0x3ff) / 0x3ff) * cols,
      y: (((h >>> 10) & 0x3ff) / 0x3ff) * rows,
      r: PATCH_MIN + (((h >>> 20) & 0xff) / 0xff) * PATCH_SPREAD,
    };
  });
  return (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return false;
    const rag = ((tileHash(tx, ty, seed + 3) & 0xff) / 0xff - 0.5) * 2 * PATCH_RAG;
    return blobs.some(
      (b) => Math.hypot(tx + 0.5 - b.x, ty + 0.5 - b.y) <= b.r + rag,
    );
  };
}

/**
 * One tile of `sheet` per world tile over `[0, width] × [0, height]`: a tower's halls, with
 * patches of another material breaking through when the look has them.
 */
function planHalls(
  width: number,
  height: number,
  sheet: string,
  seed: number,
  patches?: GroundPatches,
): GroundPiece[] {
  const cols = Math.ceil(width / T);
  const rows = Math.ceil(height / T);
  const inPatch = patches
    ? patchTiles(cols, rows, patches, seed)
    : () => false;
  const tiles: GroundPiece[] = [];
  for (let tx = 0; tx < cols; tx++)
    for (let ty = 0; ty < rows; ty++) {
      const at = centreOf(tx, ty);
      const index = tileHash(tx, ty, seed);
      if (patches && inPatch(tx, ty)) {
        tiles.push({ sheet: patches.sheet, animation: "variants", index, at });
        continue;
      }
      const edge = patches
        ? transitionEdge((dx, dy) => inPatch(tx + dx, ty + dy))
        : undefined;
      tiles.push(
        edge && patches
          ? { sheet: patches.edge, animation: edge, index: 0, at }
          : { sheet, animation: "variants", index, at },
      );
    }
  return tiles;
}

/**
 * A floor under each house (flagstone outdoors, planks in a tower room): a tile grid centred on
 * the house, so any part-tile overhang is split evenly and hides under the walls' footprint and
 * baked contact shadow. A house `floorFor` names a floor for (the Inn's planks) has that floor
 * instead, on the same grid.
 */
export function planFloors(
  houses: readonly House[],
  seed: number,
  sheet = "ground_flagstone",
  floorFor?: (house: House) => string | undefined,
): GroundPiece[] {
  const tiles: GroundPiece[] = [];
  for (const h of houses) {
    const floor = floorFor?.(h) ?? sheet;
    const cols = Math.ceil(h.width / T - 1e-6);
    const rows = Math.ceil(h.height / T - 1e-6);
    const x0 = h.x - (cols * T - h.width) / 2;
    const y0 = h.y - (rows * T - h.height) / 2;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const at = { x: x0 + (i + 0.5) * T, y: y0 + (j + 0.5) * T };
        tiles.push({
          sheet: floor,
          animation: "variants",
          index: tileHash(Math.floor(at.x / T), Math.floor(at.y / T), seed + 7),
          at,
        });
      }
  }
  return tiles;
}

/** Share of tiles that carry a decal, in percent. */
const DECAL_DENSITY: Record<WorldKind, number> = { hub: 14, run: 10, field: 14 };
/** Share of those decals that are grass tufts rather than pebbles, in percent. */
const TUFT_SHARE: Record<WorldKind, number> = { hub: 70, run: 15, field: 85 };
/** How far a decal may sit from its tile's centre, in world px. */
const DECAL_JITTER = 14;

export interface DecalOptions {
  width: number;
  height: number;
  kind: WorldKind;
  houses: readonly House[];
}

/** Grass tufts and pebbles scattered on the ground, never inside or against a house. */
export function planDecals({
  width,
  height,
  kind,
  houses,
}: DecalOptions): GroundPiece[] {
  const seed = worldSeed(kind) + 1;
  const keepOut = houses.map((h) => ({
    x: h.x - T,
    y: h.y - T,
    width: h.width + 2 * T,
    height: h.height + 2 * T,
  }));
  const decals: GroundPiece[] = [];
  for (let tx = 0; tx < Math.ceil(width / T); tx++)
    for (let ty = 0; ty < Math.ceil(height / T); ty++) {
      const h = tileHash(tx, ty, seed);
      if (h % 100 >= DECAL_DENSITY[kind]) continue;
      const c = centreOf(tx, ty);
      if (keepOut.some((r) => within(c, r))) continue;
      const jx = (((h >>> 8) & 0xff) / 255 - 0.5) * 2 * DECAL_JITTER;
      const jy = (((h >>> 16) & 0xff) / 255 - 0.5) * 2 * DECAL_JITTER;
      decals.push({
        sheet:
          (h >>> 24) % 100 < TUFT_SHARE[kind]
            ? "decal_grass_tuft"
            : "decal_pebbles",
        animation: "variants",
        index: h >>> 4,
        at: { x: c.x + jx, y: c.y + jy },
      });
    }
  return decals;
}

/** What a world theme lays on the ground (FS-8RBQY §A.1, §B.1). */
export interface GroundLook {
  /** One sheet over the whole map; absent, the world kind's own ground (barrow dirt, or grass and paths). */
  hall?: string;
  /** The floor under each house or room. */
  floor: string;
  /** A house's own floor, where it has one (the Inn's planks); absent or undefined, `floor`. */
  floorFor?: (house: House) => string | undefined;
  /** Whether grass tufts and pebbles are scattered. */
  decals: boolean;
  /** Another material breaking up through the halls (FS-8RBQY §C.2). */
  patches?: GroundPatches;
  /**
   * A multiply over the whole painted ground, 0xRRGGBB: the same sheets recoloured (a field's
   * daylight greens, FS-X2F2H §Requirements 54). Absent, the ground is drawn as baked.
   */
  tint?: number;
  /**
   * A brightening past what the baked sheets carry: the (tinted) ground is added over itself at
   * this share, 0..1, so 0.5 paints it half as bright again with its texture intact (a daylit field,
   * FS-X2F2H §Requirements 54). Absent, none.
   */
  lift?: number;
  /** Open ground is trodden barrow dirt, grass only under cover (a forest, FS-3QHQZ §Requirements 25). */
  trodden?: boolean;
  /** A multiply over that covered grass alone, so the litter lies darker than the trail. */
  litterShade?: number;
  /** A multiply over the trodden open ground alone: a fen's peat-dark mud (FS-T1V3G §C R21). */
  trailShade?: number;
}

/** The outdoor ground, as runs and the hub have always had it. */
export const OUTDOOR_GROUND: GroundLook = {
  floor: "ground_flagstone",
  decals: true,
};

/** The tower interior: worn flags in the halls, old planks in the rooms, nothing growing. */
export const TOWER_GROUND: GroundLook = {
  hall: "ground_flags",
  floor: "ground_planks",
  decals: false,
};

export interface GroundLayerOptions extends GroundOptions {
  houses: readonly House[];
  look: GroundLook;
  /** The floor's seed (FS-8RBQY §C.3); absent, the world kind's. */
  seed?: number;
  /**
   * Where the floor has ground, by a piece's world point: a dungeon floor's walkable cells only
   * (FS-XK2B6 §E), its wall cells and the void painted nothing. Absent, ground everywhere.
   */
  where?: (at: Point) => boolean;
}

/** Everything painted on the ground, in paint order: base, decals, then the floors over it. */
export function planGroundLayer({
  look,
  houses,
  seed: floorSeed,
  where,
  ...world
}: GroundLayerOptions): GroundPiece[] {
  const seed = floorSeed ?? worldSeed(world.kind);
  const pieces = [
    ...(look.hall
      ? planHalls(world.width, world.height, look.hall, seed, look.patches)
      : planGround({ ...world, trodden: look.trodden, litterShade: look.litterShade, trailShade: look.trailShade })),
    ...(look.decals ? planDecals({ ...world, houses }) : []),
    ...(world.overlay ?? []),
    ...planFloors(houses, seed, look.floor, look.floorFor),
  ];
  return where ? pieces.filter((p) => where(p.at)) : pieces;
}
