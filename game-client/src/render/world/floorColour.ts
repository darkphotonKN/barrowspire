/**
 * Each tower floor's colour (FS-8RBQY §Change: A colour per floor, P1–P6): a near-neutral tint
 * multiplied over its stone and the ambient its light-map is filled with. The floor's band sets
 * the mood (the depths cool and damp, plain masonry, the castle warm and pale) and each floor
 * leans slightly within it, by a hash of its number alone: the same floor is the same colour for
 * every viewer, and nothing comes from the layout, the map seed or the server.
 *
 * {@link FLOOR_COLOURS} is the one table: a look is tuned by editing it, never the scene. Every
 * value is mixed from `BARROW_HEX` tokens (ADR-0013); a tint is lifted to full value, so it only
 * leans the baked stone. Every ambient stays between {@link TOWER_AMBIENT} and
 * `FOG_FLOOR_AMBIENT` in brightness (P6), where the marker readability floor is proven.
 */

import { TOWER_AMBIENT } from "@/render/lighting/lighting";
import { atValue, mix } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { tileHash } from "./ground";
import type { FloorBand } from "./worldTheme";

/** A floor's colour: the multiply over its stone, and its light-map's ambient. */
export interface FloorColour {
  tint: number;
  ambient: number;
}

/** A colour a band leans toward, and by what share at its centre. */
interface Lean {
  toward: number;
  share: number;
}

/** One band's colour, before its floor's nudge. */
interface BandColour {
  /** The stone's lean, from {@link STONE}. */
  tint: Lean;
  /** The ambient's lean, from {@link TOWER_AMBIENT}. */
  ambient: Lean;
  /** How far a floor's nudge moves both shares, as a fraction of them either way. */
  nudge: number;
}

/**
 * The neutral the tints lean from: cold slate warmed by vellum until its channels meet, so at
 * full value it is all but no multiply at all.
 */
const STONE = mix(BARROW_HEX.slate, BARROW_HEX.vellum, 0.14);

/**
 * The bands' colours (P1), tuned by eye. `lower` sinks toward damp moss-grey stone under a cold,
 * damp light; `middle` is plain masonry, barely cooler than the tower's own; `upper` rises to pale
 * warm dressed stone under a paler, warmer light.
 */
export const FLOOR_COLOURS: Record<FloorBand, BandColour> = {
  lower: {
    tint: {
      toward: mix(BARROW_HEX.arcaneDeep, BARROW_HEX.necrotic, 0.5),
      share: 0.25,
    },
    ambient: { toward: BARROW_HEX.necrotic, share: 0.14 },
    nudge: 0.25,
  },
  middle: {
    tint: { toward: BARROW_HEX.slateLight, share: 0.25 },
    ambient: { toward: BARROW_HEX.slateLight, share: 0.1 },
    nudge: 0.5,
  },
  upper: {
    tint: { toward: BARROW_HEX.vellum, share: 0.3 },
    ambient: { toward: BARROW_HEX.vellumDark, share: 0.22 },
    nudge: 0.25,
  },
};

/** Salts the nudge's hash, so it never follows the floor's seed or any other hash on it. */
const NUDGE_SALT = 0x434f_4c52;

/** The floor's nudge, in -1..1, from its number alone (P3). */
function nudgeOf(floor: number): number {
  return (tileHash(floor, NUDGE_SALT, 0) / 0xffff_ffff) * 2 - 1;
}

/** Floor `floor`'s colour, in its band `band` (`floorBand(floor)`). */
export function floorColour(band: FloorBand, floor: number): FloorColour {
  const { tint, ambient, nudge } = FLOOR_COLOURS[band];
  const lean = 1 + nudge * nudgeOf(floor);
  return {
    tint: atValue(mix(STONE, tint.toward, tint.share * lean), 1),
    ambient: mix(TOWER_AMBIENT, ambient.toward, ambient.share * lean),
  };
}
