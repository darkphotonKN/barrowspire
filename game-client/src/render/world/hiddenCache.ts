/**
 * A hidden cache on the canvas (FS-0CQS4 §G R39): a loose stone in a room's wall, drawn once its
 * `containers` entry arrives. It reuses the sack's sprite and its two frames (`closed`, `open`),
 * tinted to the wall's stone and drawn smaller, so it reads as a hollow in the masonry and not as a
 * sack left on the floor; its open frame is the looted hollow, kept for the floor's life (R15). It
 * stands, sorts and is occluded as a sack does, in the run scene's containers, so E's reach, the
 * timed open's bar and the reveal key's outline treat it as one.
 *
 * The look lives here alone so it swaps without touching the logic that places it.
 */

import { palette } from "@/utils/canvasPalette";
import { SACK, sackFrame, type SackFrame } from "./sack";

/** A hidden cache's look for one state: the sack's sheet and frame, its placeholder, under a tint and a scale. */
export interface HiddenCacheLook {
  sheet: string;
  frame: SackFrame;
  /** The scene's placeholder texture while the sack's sheet is not baked. */
  placeholder: string;
  tint: number;
  scale: number;
}

/** The wall's stone a hidden cache is drawn under. */
export const HIDDEN_CACHE_STONE = palette.wall;

/** How much smaller than a sack a hidden cache is drawn. */
export const HIDDEN_CACHE_SCALE = 0.7;

/** The look a hidden cache shows for its server state: shut, or opened into the looted hollow. */
export function hiddenCacheLook(isOpen: boolean): HiddenCacheLook {
  const frame = sackFrame(isOpen);
  return { sheet: SACK.sheet, frame, placeholder: SACK.placeholder[frame], tint: HIDDEN_CACHE_STONE, scale: HIDDEN_CACHE_SCALE };
}
