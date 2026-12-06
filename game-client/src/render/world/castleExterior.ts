/**
 * A castle's exterior (FS-94CK3 §E R22–R26, §J R57): its modular pieces, placed on the server's own
 * keep-out rects by their dressing kind, never from a table of the client's, so a change to the
 * castle stamp moves the castle with it. A `castle_curtain` rect is lined with curtain segments
 * along its four sides (x along the north and south, y along the west and east, 160 px each) where
 * no tower or gatehouse stands; a `castle_tower` rect takes a round tower, the `castle_gatehouse`
 * rect the gatehouse, each on its middle; and inside the curtain the keep's lower mass stands on its
 * middle and the inner roofs fill the rest, on a dark stone base drawn in code, so no ground shows
 * within the wall. Only what the camera frames is baked (the bake's frame bound, `castle.js`).
 *
 * Every piece is tall: each fades by FS-9PN7X's occlusion rule while it stands over the player
 * (R25). Every choice is a hash of a position and a seed, never `Math.random`. Pure planning, no
 * Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Point, Rect } from "@/render/iso/projection";
import type { FieldPiece, KeepOut } from "./fieldDressing";
import { tileHash } from "./ground";

/** The castle stamp's dressing kinds (§E R22). */
export const CASTLE_KINDS: ReadonlySet<string> = new Set(["castle_curtain", "castle_tower", "castle_gatehouse"]);

/** How a field draws its castle: the baked sheets of each piece (§J R57). */
export interface CastleLook {
  /** A curtain segment along world x and along world y, each with `variants` (plain, slit). */
  curtain: { x: string; y: string };
  tower: string;
  gatehouse: string;
  /** The keep's lower mass, on the curtain's middle. */
  keep: string;
  /** An inner roof cell, and the animations it is picked between: a ridge's axis, or flat. */
  roof: { sheet: string; ridges: readonly string[] };
  /** The dark stone laid on the ground under a curtain rect, drawn in code: no ground shows within the wall. */
  base: number;
}

/** A castle piece: a baked prop, with the animation it shows. */
export interface CastlePiece extends FieldPiece {
  animation?: string;
}

/** A curtain segment's length, world px (§E R24; the bake's `CURTAIN.length`). */
export const CURTAIN_SEGMENT = 160;
/** The curtain wall's thickness, world px: a segment stands this far in from its rect's edge, centred. */
export const CURTAIN_THICK = 40;
/** The keep's footprint side, world px (the bake's `KEEP`), and an inner roof cell's (`ROOF`). */
const KEEP_SIDE = 320;
const ROOF_CELL = 160;

/** The castle's rects among `keepOuts`, by kind, and the rest, each in their order. */
export function splitCastle(keepOuts: readonly KeepOut[]): { castle: KeepOut[]; rest: KeepOut[] } {
  const castle: KeepOut[] = [];
  const rest: KeepOut[] = [];
  for (const k of keepOuts) (k.dressing !== undefined && CASTLE_KINDS.has(k.dressing) ? castle : rest).push(k);
  return { castle, rest };
}

/** Where a castle's dark stone base is laid on the ground: each curtain rect, under the keep and roofs. */
export function castleBase(castle: readonly KeepOut[]): Rect[] {
  return castle.filter((k) => k.dressing === "castle_curtain").map(({ x, y, width, height }) => ({ x, y, width, height }));
}

const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const pick = <T>(list: readonly T[], h: number): T => list[h % list.length];

/** `[a0, a1]` with every interval of `cuts` taken out of it, in order. */
function freeSpans(a0: number, a1: number, cuts: readonly [number, number][]): [number, number][] {
  let spans: [number, number][] = [[a0, a1]];
  for (const [c0, c1] of cuts)
    spans = spans.flatMap(([s0, s1]): [number, number][] =>
      c1 <= s0 || c0 >= s1 ? [[s0, s1]] : ([[s0, c0], [c1, s1]] as [number, number][]).filter(([p, q]) => q - p > 0),
    );
  return spans;
}

/**
 * A curtain rect's segments (R24, R26): along each side, `CURTAIN_THICK / 2` in from its edge, the
 * side's runs free of the other castle rects (the towers at its corners, the gatehouse proud of its
 * south side) each filled with as many segments as it takes at most 160 px apart, so no gap shows.
 */
function planCurtain(rect: KeepOut, others: readonly KeepOut[], look: CastleLook, seed: number): CastlePiece[] {
  const pieces: CastlePiece[] = [];
  const inset = CURTAIN_THICK / 2;
  const sides: { axis: "x" | "y"; line: number }[] = [
    { axis: "x", line: rect.y + inset },
    { axis: "x", line: rect.y + rect.height - inset },
    { axis: "y", line: rect.x + inset },
    { axis: "y", line: rect.x + rect.width - inset },
  ];
  for (const { axis, line } of sides) {
    const [a0, a1] = axis === "x" ? [rect.x, rect.x + rect.width] : [rect.y, rect.y + rect.height];
    // the others standing on this side's line cut it
    const cuts = others
      .filter((o) => (axis === "x" ? line >= o.y - inset && line <= o.y + o.height + inset : line >= o.x - inset && line <= o.x + o.width + inset))
      .map((o): [number, number] => (axis === "x" ? [o.x, o.x + o.width] : [o.y, o.y + o.height]));
    for (const [s0, s1] of freeSpans(a0, a1, cuts)) {
      const count = Math.ceil((s1 - s0) / CURTAIN_SEGMENT);
      for (let i = 0; i < count; i++) {
        const along = s0 + ((i + 0.5) * (s1 - s0)) / count;
        const at = axis === "x" ? { x: along, y: line } : { x: line, y: along };
        const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 81);
        pieces.push({ sheet: look.curtain[axis], animation: "variants", index: h >>> 4, at, tall: true });
      }
    }
  }
  return pieces;
}

/**
 * The inside of a curtain rect (R24): the keep's mass on its middle, and inner roof cells filling
 * the rest within the wall: the four bands round the keep's block (north and south the whole width,
 * west and east beside the keep), each laid with as many cells each way as it takes at most a cell
 * apart, so they cover it and none stands on the keep; each roof's ridge by hash.
 */
function planInside(rect: KeepOut, look: CastleLook, seed: number): CastlePiece[] {
  const keep = middle(rect);
  const pieces: CastlePiece[] = [{ sheet: look.keep, index: 0, at: keep, tall: true }];
  const [x0, y0] = [rect.x + CURTAIN_THICK, rect.y + CURTAIN_THICK];
  const [x1, y1] = [rect.x + rect.width - CURTAIN_THICK, rect.y + rect.height - CURTAIN_THICK];
  const [kx0, ky0] = [Math.max(x0, keep.x - KEEP_SIDE / 2), Math.max(y0, keep.y - KEEP_SIDE / 2)];
  const [kx1, ky1] = [Math.min(x1, keep.x + KEEP_SIDE / 2), Math.min(y1, keep.y + KEEP_SIDE / 2)];
  const bands: Rect[] = [
    { x: x0, y: y0, width: x1 - x0, height: ky0 - y0 },
    { x: x0, y: ky1, width: x1 - x0, height: y1 - ky1 },
    { x: x0, y: ky0, width: kx0 - x0, height: ky1 - ky0 },
    { x: kx1, y: ky0, width: x1 - kx1, height: ky1 - ky0 },
  ];
  for (const band of bands) {
    if (band.width <= 0 || band.height <= 0) continue;
    const cols = Math.ceil(band.width / ROOF_CELL);
    const rows = Math.ceil(band.height / ROOF_CELL);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const at = { x: band.x + ((i + 0.5) * band.width) / cols, y: band.y + ((j + 0.5) * band.height) / rows };
        const hash = tileHash(Math.round(at.x), Math.round(at.y), seed + 82);
        pieces.push({ sheet: look.roof.sheet, animation: pick(look.roof.ridges, hash >>> 4), index: 0, at, tall: true });
      }
  }
  return pieces;
}

/**
 * Every piece of the castle on `castle`'s rects, by kind (R24, R26): its curtain's segments and
 * inside, a round tower on each tower rect and the gatehouse on its rect. A rect of another kind
 * stands nothing here.
 */
export function planCastleExterior(castle: readonly KeepOut[], look: CastleLook, seed: number): CastlePiece[] {
  return castle.flatMap((rect): CastlePiece[] => {
    switch (rect.dressing) {
      case "castle_curtain": {
        const others = castle.filter((o) => o !== rect && o.dressing !== "castle_curtain");
        return [...planCurtain(rect, others, look, seed), ...planInside(rect, look, seed)];
      }
      case "castle_tower":
        return [{ sheet: look.tower, index: 0, at: middle(rect), tall: true }];
      case "castle_gatehouse":
        return [{ sheet: look.gatehouse, index: 0, at: middle(rect), tall: true }];
      default:
        return [];
    }
  });
}
