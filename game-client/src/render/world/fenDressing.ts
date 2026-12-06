/**
 * The Forlorn Fen's own dressing (FS-T1V3G §C R20–R25): what a haunted swamp lays beyond the tree
 * stands every forest-like field has. From two sources and no second copy (R24): the server's
 * keep-outs, each dressed by its `dressing` kind (bog water fringed with reeds; a chapel ruin
 * broken into wall pieces and rubble; anything else left to the dead stands), and
 * `fenDressing.golden.json`, the boardwalks, wisps, grave rows and drowned houses `fen_map.go`
 * lays, written by its Go golden test and imported here as data, never hand-edited.
 *
 * Every choice is a hash of a position and a seed, never `Math.random`: every client dresses the
 * same Fen. Pure planning, no Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./fenDressing.golden.json";
import { planWaterFringe, type FieldPiece, type KeepOut } from "./fieldDressing";
import { tileHash, type GroundPiece } from "./ground";

const T = WORLD_PX_PER_TILE;

/** A boardwalk strip: its rect, and the axis its planks run along. */
export interface FenBoardwalk extends Rect {
  axis: "x" | "y";
}

/** What `fen_map.go` lays that is dressing only, never on the wire (R24). */
export interface FenDressing {
  boardwalks: readonly FenBoardwalk[];
  /** Each wisp light's point. */
  wisps: readonly Point[];
  /** Each grave in the Sunken Graves' rows. */
  graves: readonly Point[];
  /** The middle of each of Hollowmere's drowned houses, standing in its water. */
  houses: readonly Point[];
}

/** The golden, its rects in the client's shape. */
export const FEN_DRESSING: FenDressing = {
  boardwalks: golden.boardwalks.map(({ x, y, w, h, axis }) => ({ x, y, width: w, height: h, axis: axis as FenBoardwalk["axis"] })),
  wisps: golden.wisps,
  graves: golden.graves,
  houses: golden.houses,
};

/** How a fen dresses itself: the baked sheets and tints its look names (FS-T1V3G §C). */
export interface FenLook {
  /** The dressing golden it lays from: the Fen's look names it, and no other field's (R24). */
  dressing: FenDressing;
  /** Bog water's ground sheet, and the reeds strewn along its edges (R20). */
  water: { sheet: string; reeds: readonly string[] };
  /**
   * A ruin's broken wall: wall stems (`{stem}_{x|y}`) for its low stubs and its few standing
   * remnants, and the rubble in its breaks (R24).
   */
  ruin: { low: readonly string[]; tall: readonly string[]; rubble: readonly string[] };
  /** A boardwalk's ground sheet and its re-tint (R21). */
  boardwalk: { sheet: string; shade: number };
  /** The wisp's prop sheet, its light declared in the manifest (R23). */
  wisp: string;
  /** The Sunken Graves' pieces (R25). */
  graves: { mound: string; wall: string; flowers: string };
  /** A drowned house: the wall stem of its stumps, and its roof ridge's sheet (R25). */
  drowned: { stumps: string; ridge: string };
  /** The wet-dark multiply over the graves and drowned houses (R25). */
  wet: number;
}

/** A fen prop: a field piece, with its animation and a multiply where it is tinted. */
export interface FenPiece extends FieldPiece {
  animation?: string;
  tint?: number;
}

/** The ground's own seed for the Fen's water and planks. */
const GROUND_SEED = 0x4645_4e31;
/** A bank tile's opacity, so the mud shows through where the water meets it; the hash roughens it. */
const BANK_ALPHA = 0.55;
const BANK_RAG = 0.12;

/** Tile centres covering `r` exactly: as many as it takes along each side at most a tile apart. */
function tilesOver(r: Rect): { at: Point; bank: boolean }[] {
  const cols = Math.max(1, Math.ceil(r.width / T));
  const rows = Math.max(1, Math.ceil(r.height / T));
  const out: { at: Point; bank: boolean }[] = [];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++)
      out.push({
        at: { x: r.x + ((i + 0.5) * r.width) / cols, y: r.y + ((j + 0.5) * r.height) / rows },
        bank: i === 0 || j === 0 || i === cols - 1 || j === rows - 1,
      });
  return out;
}

const hashAt = (at: Point, seed: number) => tileHash(Math.round(at.x), Math.round(at.y), seed);

/**
 * The Fen's ground over its mud (R20, R21): bog water on every `water` keep-out, whole in its
 * middle and soft at its banks; then each golden boardwalk strip in planks, re-tinted, running
 * along its axis (the baked planks run along world x, so a strip along y lays them mirrored).
 */
export function planFenGround(keepOuts: readonly KeepOut[], look: FenLook): GroundPiece[] {
  const pieces: GroundPiece[] = [];
  for (const k of keepOuts) {
    if (k.dressing !== "water") continue;
    for (const { at, bank } of tilesOver(k)) {
      const h = hashAt(at, GROUND_SEED);
      const piece: GroundPiece = { sheet: look.water.sheet, animation: "variants", index: h >>> 4, at };
      if (bank) piece.alpha = BANK_ALPHA + ((h & 0xff) / 0xff - 0.5) * 2 * BANK_RAG;
      pieces.push(piece);
    }
  }
  for (const strip of look.dressing.boardwalks)
    for (const { at } of tilesOver(strip)) {
      const piece: GroundPiece = {
        sheet: look.boardwalk.sheet,
        animation: "variants",
        index: hashAt(at, GROUND_SEED + 1) >>> 4,
        at,
        shade: look.boardwalk.shade,
      };
      if (strip.axis === "y") piece.flip = true;
      pieces.push(piece);
    }
  return pieces;
}

const pick = <T>(list: readonly T[], h: number): T => list[h % list.length];

/** Of a ruin's pieces: this share is rubble in a break, this share a standing remnant, the rest low stubs. */
const RUBBLE_SHARE = 18;
const TALL_SHARE = 45;

/**
 * A chapel ruin's broken wall (R24): a piece a tile along its long side on its centre line, each a
 * low stub, a standing remnant (tall enough to fade over a player behind it) or rubble in a break,
 * by hash; the first always wall, so every ruin shows its chapel. No roof.
 */
function planRuin(rect: Rect, ruin: FenLook["ruin"], seed: number): FenPiece[] {
  const axis = rect.width >= rect.height ? "x" : "y";
  const long = axis === "x" ? rect.width : rect.height;
  const count = Math.max(1, Math.round(long / T));
  const pieces: FenPiece[] = [];
  for (let i = 0; i < count; i++) {
    const along = ((i + 0.5) * long) / count;
    const at = axis === "x" ? { x: rect.x + along, y: rect.y + rect.height / 2 } : { x: rect.x + rect.width / 2, y: rect.y + along };
    const h = hashAt(at, seed + 21);
    const roll = h % 100;
    if (roll < RUBBLE_SHARE && i > 0) pieces.push({ sheet: pick(ruin.rubble, h >>> 8), index: h >>> 12, at, tall: false });
    else if (roll < TALL_SHARE) pieces.push({ sheet: `${pick(ruin.tall, h >>> 8)}_${axis}`, index: h >>> 12, at, tall: true });
    else pieces.push({ sheet: `${pick(ruin.low, h >>> 8)}_${axis}`, index: h >>> 12, at, tall: false });
  }
  return pieces;
}

/**
 * The Fen's keep-outs by kind (R20, R22, R24): water fringed with reeds inside it, never a wall
 * face; a ruin broken into chapel wall pieces; and the rest, with no kind or one the Fen does not
 * dress, handed back as `stands` for the dead and drowned trees.
 */
export function planFenKeepOuts(
  keepOuts: readonly KeepOut[],
  look: FenLook,
  seed: number,
): { pieces: FenPiece[]; stands: KeepOut[] } {
  const pieces: FenPiece[] = [];
  const stands: KeepOut[] = [];
  for (const k of keepOuts) {
    if (k.dressing === "water") pieces.push(...planWaterFringe(k, { reeds: look.water.reeds, rim: [] }, seed));
    else if (k.dressing === "ruin") pieces.push(...planRuin(k, look.ruin, seed));
    else stands.push(k);
  }
  return { pieces, stands };
}

/** How far north of its row a grave row's low wall runs, and past its end graves. */
const GRAVE_WALL_BACK = 34;
const GRAVE_WALL_PAST = 35;
/** A drowned house's footprint about its point: half its width and half its depth. */
const HOUSE_HALF = { x: 50, y: 40 };
/** Roof ridge pieces along a drowned house. */
const RIDGE_PIECES = 3;

/** The golden's graves in rows, a row by its y, west to east. */
function graveRows(graves: readonly Point[]): Point[][] {
  const rows = new Map<number, Point[]>();
  for (const g of graves) rows.set(g.y, [...(rows.get(g.y) ?? []), g]);
  return [...rows.values()].map((row) => [...row].sort((a, b) => a.x - b.x));
}

/**
 * The golden's landmarks (R23, R25): a wisp on every wisp point, for the scene to light and bob;
 * a wet grave mound on every grave, withered flowers on some, a broken low wall behind each row;
 * and each drowned house's wall stumps and roof ridge rising from its water.
 */
export function planFenLandmarks(look: FenLook, seed: number): { wisps: FenPiece[]; pieces: FenPiece[] } {
  const { dressing, graves, drowned, wet } = look;
  const wisps = dressing.wisps.map((at) => ({ sheet: look.wisp, index: 0, at: { x: at.x, y: at.y }, tall: false }));
  const pieces: FenPiece[] = [];
  for (const at of dressing.graves) {
    const h = hashAt(at, seed + 31);
    pieces.push({ sheet: graves.mound, animation: "default", index: h >>> 8, at: { x: at.x, y: at.y }, tall: false, tint: wet });
    if (h % 3 === 0)
      pieces.push({ sheet: graves.flowers, animation: "withered", index: 0, at: { x: at.x + 16, y: at.y + 12 }, tall: false, tint: wet });
  }
  for (const row of graveRows(dressing.graves)) {
    const y = row[0].y - GRAVE_WALL_BACK;
    for (let x = row[0].x - GRAVE_WALL_PAST; x <= row[row.length - 1].x + GRAVE_WALL_PAST; x += T) {
      const h = tileHash(x, y, seed + 32);
      // broken: a stone in four fallen
      if (h % 4 === 0) continue;
      pieces.push({ sheet: graves.wall, animation: "x", index: h >>> 8, at: { x, y }, tall: false, tint: wet });
    }
  }
  for (const c of dressing.houses) {
    const h = hashAt(c, seed + 33);
    const stumps: [string, Point][] = [
      [`${drowned.stumps}_x`, { x: c.x - HOUSE_HALF.x / 2, y: c.y - HOUSE_HALF.y }],
      [`${drowned.stumps}_x`, { x: c.x + HOUSE_HALF.x / 2, y: c.y - HOUSE_HALF.y }],
      [`${drowned.stumps}_y`, { x: c.x - HOUSE_HALF.x, y: c.y }],
      [`${drowned.stumps}_y`, { x: c.x + HOUSE_HALF.x, y: c.y }],
    ];
    // one stump long gone, which by the house's hash
    stumps.forEach(([sheet, at], i) => {
      if (i !== h % stumps.length) pieces.push({ sheet, index: h >>> (8 + i), at, tall: false, tint: wet });
    });
    for (let k = 0; k < RIDGE_PIECES; k++)
      pieces.push({
        sheet: drowned.ridge,
        animation: "x",
        index: 0,
        at: { x: c.x + (k - (RIDGE_PIECES - 1) / 2) * T, y: c.y },
        tall: false,
        tint: wet,
      });
  }
  return { wisps, pieces };
}
