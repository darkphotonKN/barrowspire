/**
 * A challenge room's looks on the canvas (FS-9TR4A §F R38): each reuses a sprite the client already
 * draws, told apart by a tint, and lives here alone so a look swaps without touching the logic that
 * places it. The chest renderer reads the locked reliquary's tint, the seal's piece looks
 * (`sealLooks.ts`) the reliquary key's and the winch's, and the seal set (`seal.ts`) the portcullis's.
 */

import { palette } from "@/utils/canvasPalette";
import type { PieceSheet, SealLook } from "./sealLooks";

/** The cold iron cast a locked reliquary is drawn under. */
export const RELIQUARY_IRON = palette.reliquaryIron;

/** The brass cast that makes the stair key's look the reliquary key's. */
export const RELIQUARY_KEY_BRASS = palette.reliquaryKeyBrass;

/**
 * The tint a chest is drawn under: iron while it is a locked reliquary (`locked`, §E R31), and none
 * once it unlocks, as on every other chest: it is then the ordinary chest look.
 */
export function chestTint(container: { locked?: boolean }): number | undefined {
  return container.locked === true ? RELIQUARY_IRON : undefined;
}

/** The reliquary key: the stair key's sheet and frame under the brass. It has no state of its own. */
export const RELIQUARY_KEY: PieceSheet = { sheet: "stair_key", off: "default", on: "default", tint: RELIQUARY_KEY_BRASS };

/** The dark iron cast that makes the seal's lever the winch. */
export const WINCH_IRON = palette.winchIron;

/** The iron cast that makes the stairs gate's look a portcullis. */
export const PORTCULLIS_IRON = palette.portcullisIron;

/** The winch: the lever's sheet under the dark iron, up idle and down while its portcullis stands open (`active`, §E R32). */
export const WINCH: PieceSheet = { sheet: "seal_lever", off: "up", on: "down", tint: WINCH_IRON };

/**
 * One portcullis cell: the gate's look for its axis and state (`gateLook`, shut or open) under the
 * iron. Handed the gate's look rather than building it, so this module needs nothing of
 * `sealLooks.ts` but its types, which read this one's.
 */
export function portcullisLook(gate: SealLook): SealLook {
  return { ...gate, tint: PORTCULLIS_IRON };
}
