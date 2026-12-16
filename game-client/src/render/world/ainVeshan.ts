/**
 * Ain Veshan's golden (FS-R1SG7 §C R15, §G R26): the crops, reeds and scrub `ain_veshan_map.go`
 * strews, and the ground patches it lays (the plaza's paving, the irrigated plots), non-blocking
 * and never on the wire. Read from `ainVeshan.golden.json`, written by its Go golden test and
 * imported here as data, never hand-edited, as the Sands' is (`sandsDressing.ts`).
 *
 * A ground patch is laid over the field's own ground as overlay tiles (`GroundOptions.overlay`, the
 * Fen's path), in the sheet and shade its field's look names for it. Every choice is a hash of a
 * position and a seed, never `Math.random`: every client paves the same plaza. Pure planning, no
 * Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { WORLD_PX_PER_TILE, type Rect } from "@/render/iso/projection";
import golden from "./ainVeshan.golden.json";
import { tileHash, type GroundPiece } from "./ground";
import type { GoldenDressing } from "./sandsDressing";

const T = WORLD_PX_PER_TILE;

/** A ground patch as the server's layout lays it: a rect and the look its ground is laid in. */
export interface GroundPatch extends Rect {
  look: string;
}

/** The town's dressing entries, in the golden's order. */
export const AIN_VESHAN_DRESSING: readonly GoldenDressing[] = golden.dressing.map(({ x, y, look }) => ({ at: { x, y }, look }));

/** The town's ground patches, in the golden's order: `paving` and `tilled`. */
export const AIN_VESHAN_PATCHES: readonly GroundPatch[] = golden.ground.map(({ x, y, w, h, look }) => ({ x, y, width: w, height: h, look }));

/** By patch look: the ground sheet it is laid in, and the multiply that recolours it for this field. */
export type GroundPatchLooks = Readonly<Record<string, { sheet: string; shade: number }>>;

/** A rim tile's opacity, so the field's ground drifts over a patch's edge; the hash roughens it. */
const RIM_ALPHA = 0.7;
const RIM_RAG = 0.12;

/**
 * Each patch whose look the field names, as ground tiles covering it edge to edge, at most a tile
 * apart: whole in its middle, soft on its rim, each tile's variant by hash. A look the field does
 * not name lays nothing.
 */
export function planGroundPatches(patches: readonly GroundPatch[], looks: GroundPatchLooks, seed: number): GroundPiece[] {
  const pieces: GroundPiece[] = [];
  for (const patch of patches) {
    if (!Object.hasOwn(looks, patch.look)) continue;
    const { sheet, shade } = looks[patch.look];
    const cols = Math.max(1, Math.ceil(patch.width / T));
    const rows = Math.max(1, Math.ceil(patch.height / T));
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const at = { x: patch.x + ((i + 0.5) * patch.width) / cols, y: patch.y + ((j + 0.5) * patch.height) / rows };
        const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 31);
        const piece: GroundPiece = { sheet, animation: "variants", index: h >>> 4, at, shade };
        const rim = i === 0 || j === 0 || i === cols - 1 || j === rows - 1;
        if (rim) piece.alpha = RIM_ALPHA + ((h & 0xff) / 0xff - 0.5) * 2 * RIM_RAG;
        pieces.push(piece);
      }
  }
  return pieces;
}
