/**
 * The potion size table (FS-P9G8R §Change: Potion sizes S15): the four health potion templates, by
 * name, with the share of the player's max health each heals. Neither wire carries the template or
 * its heal percent (S7, S14), so the size is read from the name, as the antidote and the draught
 * are known (FS-9JV5K R25). The percents mirror the templates' and are display only: the server
 * alone decides a heal. Vocabulary: **Potion size** (game-client/CONTEXT.md).
 *
 * Phaser-free, so every surface names a size the same way and the words are tested without a
 * canvas.
 */

/** The four sizes, smallest first. Also the key a size's look is chosen by. */
export const POTION_SIZES = ["lesser", "greater", "superior", "grand"] as const;
export type PotionSizeKey = (typeof POTION_SIZES)[number];

export interface PotionSize {
  /** Which size: the key its look is chosen by. */
  size: PotionSizeKey;
  /** The size's word, as its template name opens with it. */
  label: string;
  /** The share of the drinker's max health it heals, 0–100. */
  percent: number;
}

/** Each template's name, as items-service seeds it (S2), to its size. */
const BY_NAME: Readonly<Record<string, PotionSize>> = {
  "Lesser Heal Potion": { size: "lesser", label: "Lesser", percent: 10 },
  "Greater Heal Potion": { size: "greater", label: "Greater", percent: 30 },
  "Superior Heal Potion": { size: "superior", label: "Superior", percent: 50 },
  "Grand Heal Potion": { size: "grand", label: "Grand", percent: 70 },
};

/**
 * An item's potion size, or undefined for any item whose name is not one of the four template
 * names (a name typed differently is no size: FS-P9G8R Edge States).
 */
export function potionSize(item: { name?: string } | undefined): PotionSize | undefined {
  const name = item?.name?.trim() ?? "";
  const size = Object.hasOwn(BY_NAME, name) ? BY_NAME[name] : undefined;
  return size && { ...size };
}

/** A sized potion's heal in the stat list (S17): "Heals 30% of max health". */
export const healStat = (size: PotionSize): { label: string; value: string } => ({
  label: "Heals",
  value: `${size.percent}% of max health`,
});

/** A sized potion's heal in the one-line summary beside its name (S17): "Heals 30%". */
export const healSummary = (size: PotionSize): string => `Heals ${size.percent}%`;
