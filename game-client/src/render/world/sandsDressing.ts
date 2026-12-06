/**
 * The Ashmar Sands' golden dressing (FS-RSRDG §A R9, §E R32): the dunes, ripples, bones, scrub and
 * reeds `ashmar_sands_map.go` lays, non-blocking and never on the wire. Read from
 * `ashmarSands.golden.json`, written by its Go golden test and imported here as data, never
 * hand-edited, and drawn at each entry's point by its look. A look the field's table has no sheet
 * for draws nothing.
 *
 * Every choice is a hash of a position and a seed, never `Math.random`: every client strews the same
 * sand. Pure planning, no Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Point } from "@/render/iso/projection";
import golden from "./ashmarSands.golden.json";
import type { FieldPiece } from "./fieldDressing";
import { tileHash } from "./ground";

/** One dressing entry as the server's layout lays it: a point and the look drawn there. */
export interface GoldenDressing {
  at: Point;
  look: string;
}

/** The Sands' dressing entries, in the golden's order. */
export const SANDS_DRESSING: readonly GoldenDressing[] = golden.dressing.map(({ x, y, look }) => ({ at: { x, y }, look }));

/** How a field draws a golden's dressing: its entries, and the baked sheet each look is drawn as. */
export interface GoldenDressingLook {
  entries: readonly GoldenDressing[];
  /**
   * By look: the sheet, whether it lies flat on the ground (walked over, under every body), and the
   * animation of it to show where it is not the sheet's first (a tomb's open sarcophagus).
   */
  sheets: Readonly<Record<string, { sheet: string; flat: boolean; animation?: string }>>;
}

/** A dressing piece: a field piece, flat on the ground or standing. */
export interface StrewnPiece extends FieldPiece {
  flat: boolean;
}

/**
 * The depth a flat piece lies at: over the ground (-1), under the heat shimmer's mist (-0.5) and
 * the world band every standing thing sorts in, so a dune is walked over, never stood behind.
 */
export const UNDERFOOT_DEPTH = -0.7;

/** Each entry whose look has a sheet, at its point, its variant by hash; never tall. */
export function planGoldenDressing(look: GoldenDressingLook, seed: number): StrewnPiece[] {
  return look.entries.flatMap(({ at, look: name }) => {
    if (!Object.hasOwn(look.sheets, name)) return [];
    const { sheet, flat, animation } = look.sheets[name];
    const index = tileHash(Math.round(at.x), Math.round(at.y), seed + 21) >>> 4;
    return [{ sheet, index, at, tall: false, flat, ...(animation ? { animation } : {}) }];
  });
}
