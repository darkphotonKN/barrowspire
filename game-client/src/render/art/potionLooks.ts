/**
 * How each potion size looks (FS-P9G8R §Change: Potion sizes S18): the one baked `potion_health`
 * icon, multiplied by a tint (alpha kept) and scaled per size, so a player tells the sizes apart
 * in the bag. The icon resolver still picks `potion_health`; this is only how it is drawn.
 *
 * The looks are tunable here alone: logic names a size (`potionSize`), never a colour. Phaser-free,
 * so the canvas (`wearLook`) and the DOM (`ItemIcon`, `lookTintCss`) draw a size alike.
 */

import { potionSize, type PotionSizeKey } from "@/items/potionSize";
import { toCss } from "@/utils/canvasPalette";
import { POTION_TINT } from "@/utils/theme";
import { itemIcon, type IconSubject } from "./itemIcons";

/** How an icon is drawn over its baked art: a multiply tint, if any, and a scale of its fit. */
export interface IconLook {
  /** 0xRRGGBB multiplied over the icon; none leaves it as baked. */
  readonly tint?: number;
  /** A share of the icon's fitted size, 0–1. */
  readonly scale: number;
}

/** Every icon that is not a sized potion: as baked, at its fit. */
export const PLAIN_LOOK: IconLook = { scale: 1 };

/** Each size's look, smallest first: each larger than the last, and past Lesser its own tint. */
export const POTION_LOOKS: Readonly<Record<PotionSizeKey, IconLook>> = {
  lesser: { scale: 0.8 },
  greater: { tint: POTION_TINT.greater, scale: 0.88 },
  superior: { tint: POTION_TINT.superior, scale: 0.95 },
  grand: { tint: POTION_TINT.grand, scale: 1 },
};

/** The look an item's icon is drawn in: its size's for a sized potion, else the plain look. */
export function iconLook(item: IconSubject): IconLook {
  const size =
    itemIcon(item) === "potion_health" ? potionSize(item) : undefined;
  return size ? POTION_LOOKS[size.size] : PLAIN_LOOK;
}

/** The side, in whole px, an icon in `look` is drawn at in a well `size` px across. */
export const lookSize = (size: number, look: IconLook): number =>
  Math.round(size * look.scale);

/** A look's tint as a CSS colour, for the DOM's multiply; none for an untinted look. */
export const lookTintCss = (look: IconLook): string | undefined =>
  look.tint === undefined ? undefined : toCss(look.tint);

/** The slice of a Phaser sprite a look is put on. */
export interface LookTarget {
  setTint(tint: number): unknown;
  setScale(scale: number): unknown;
}

/**
 * Puts a look on a fresh icon sprite, `fit` being the scale that fills its well: the tint multiplied
 * in, the scale a share of the fit. Returns the scale set, for a hover to grow from.
 */
export function wearLook(
  sprite: LookTarget,
  look: IconLook,
  fit: number,
): number {
  if (look.tint !== undefined) sprite.setTint(look.tint);
  const scale = fit * look.scale;
  sprite.setScale(scale);
  return scale;
}
