/**
 * A wall clue's look on the canvas (FS-0CQS4 §G R42): a lore piece of its own kind that reuses the
 * mural's sprite, drawn at about half its size under a pale vellum cast, so it reads as a scratch on
 * the wall and not as the mural. It lives here alone so the look swaps without touching the seal set
 * that places it (`seal.ts`) or the piece table that names it (`sealLooks.ts`).
 */

import { palette } from "@/utils/canvasPalette";
import type { PieceSheet } from "./sealLooks";

/** The pale cast a wall clue is drawn under. */
export const WALL_CLUE_VELLUM = palette.wallClueVellum;

/** How much smaller than the mural a wall clue is drawn. */
export const WALL_CLUE_SCALE = 0.5;

/** The wall clue: the mural's sheet and frame under the vellum, smaller. It has no state of its own. */
export const WALL_CLUE: PieceSheet = { sheet: "mural", off: "default", on: "default", tint: WALL_CLUE_VELLUM, scale: WALL_CLUE_SCALE };
