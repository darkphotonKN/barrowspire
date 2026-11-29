/**
 * What the screen says of a currency take (FS-T60CR §F R27, R28, R31): a `currency_plunder`'s HUD
 * notice in the lore voice, written from its fields, and the gem's own sound and glint. The words
 * are the client's. Run gold goes into the pouch, never the purse (the banked gold's word). Pure, so
 * the copy is tested and tuned without a canvas; the run scene shows what these return.
 */

import type { GameplayEffect } from "@/audio/gameplaySounds";
import type { CurrencyPlunder } from "@/types/gameState";

/** The gems a take can hold (CONTEXT.md "Gem"). */
export type Gem = "diamond" | "fulgurite";

/** One take's notice, and the gem it names, if any: that gem's sound plays and its icon glints. */
export interface CurrencyNotice {
  text: string;
  gem?: Gem;
}

/** How a gem find feels: its sound, and its icon's one glint, its peak brightness (0–1) and length. */
export interface GemFind {
  effect: GameplayEffect;
  glint: { peak: number; ms: number };
}

/** Each gem's find (R28): fulgurite's the stronger sound and the brighter, longer glint. Tunable. */
export const GEM_FIND: Readonly<Record<Gem, GemFind>> = {
  diamond: { effect: "diamond_find", glint: { peak: 0.75, ms: 450 } },
  fulgurite: { effect: "fulgurite_find", glint: { peak: 1, ms: 800 } },
};

/** The taker's own gem, and another's, by gem. */
const YOUR_GEM: Readonly<Record<Gem, string>> = {
  diamond: "A diamond glints in the dark. It is yours.",
  fulgurite: "Fulgurite, still crackling. It is yours.",
};
const THEIR_GEM: Readonly<Record<Gem, string>> = {
  diamond: "a diamond",
  fulgurite: "fulgurite",
};

function gemOf(gem: string | undefined): Gem | undefined {
  return gem !== undefined && Object.hasOwn(GEM_FIND, gem) ? (gem as Gem) : undefined;
}

/**
 * A take's notice (R27), or `null` for one that names no gold and no gem (a sharer's empty share): it
 * shows nothing. Gold and a gem in one take are one notice. A gem this client does not know is none.
 */
export function currencyLine(take: CurrencyPlunder): CurrencyNotice | null {
  const gem = gemOf(take.gem);
  const gold = take.gold > 0 ? take.gold : 0;
  if (!gold && !gem) return null;
  const parts: string[] = [];
  if (take.yours) {
    if (gold) parts.push(`You take ${gold} gold into your pouch.`);
    if (gem) parts.push(YOUR_GEM[gem]);
  } else {
    parts.push(gem ? `${take.taker} has found ${THEIR_GEM[gem]}.` : `${take.taker} takes the plunder.`);
    if (gold) parts.push(`Your share: ${gold} gold.`);
  }
  const text = parts.join(" ");
  return gem ? { text, gem } : { text };
}
