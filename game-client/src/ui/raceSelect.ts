/**
 * The creator's race step, its pure parts (FS-KHVYR R27): where the race cards stand and how a
 * race's bonus is worded. Phaser-free, as `classSelect.ts` is for the class step;
 * `CharacterCreationScene` draws what this returns. Every race fact comes from the catalogue.
 */

import type { components } from "@/api/generated/schema";
import { CLASS_CARD_COLUMN, classCardRects, type CardRect } from "./classSelect";

export type Race = components["schemas"]["Race"];
type Attributes = components["schemas"]["Attributes"];

const ATTRIBUTE_WORDS: readonly [keyof Attributes, string][] = [
  ["strength", "Strength"],
  ["agility", "Agility"],
  ["intelligence", "Intelligence"],
  ["vitality", "Vitality"],
];

/** "+3 Strength · +2 Vitality": the non-zero bonuses, Str, Agi, Int, Vit; "" for none. */
export function bonusWording(bonus: Attributes): string {
  return ATTRIBUTE_WORDS.filter(([key]) => bonus[key] !== 0)
    .map(([key, word]) => `${bonus[key] > 0 ? "+" : ""}${bonus[key]} ${word}`)
    .join(" · ");
}

const CARD_GAP = 12;

/**
 * One card per race down the class cards' column. Four stand exactly as the class cards do; a
 * catalogue that grows past them gets shorter cards, so every one still fits the column.
 */
export function raceCardRects(count: number): CardRect[] {
  const rects = classCardRects(count);
  if (count === 0) return rects;
  const top = rects[0].y;
  const fit = Math.floor((CLASS_CARD_COLUMN.bottom - top - CARD_GAP * (count - 1)) / count);
  const h = Math.min(rects[0].h, fit);
  return rects.map((r, i) => ({ ...r, y: top + i * (h + CARD_GAP), h }));
}
