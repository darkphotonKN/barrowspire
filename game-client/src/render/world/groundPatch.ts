/**
 * Ground patches (FS-R1SG7 §G R26): rects a field's server layout lays in another ground (a town's
 * paving, its irrigated plots), laid over the field's own ground as overlay tiles
 * (`GroundOptions.overlay`, the Fen's path), in the sheet and shade its field's look names for it.
 *
 * Every choice is a hash of a position and a seed, never `Math.random`: every client paves the
 * same plaza. Pure planning, no Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Rect } from "@/render/iso/projection";
import { raggedAlpha, tileHash, tilesOver, type GroundPiece } from "./ground";

/** A ground patch as the server's layout lays it: a rect and the look its ground is laid in. */
export interface GroundPatch extends Rect {
  look: string;
}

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
    for (const { at, rim } of tilesOver(patch)) {
      const h = tileHash(Math.round(at.x), Math.round(at.y), seed + 31);
      const piece: GroundPiece = { sheet, animation: "variants", index: h >>> 4, at, shade };
      if (rim) piece.alpha = raggedAlpha(RIM_ALPHA, RIM_RAG, h);
      pieces.push(piece);
    }
  }
  return pieces;
}
