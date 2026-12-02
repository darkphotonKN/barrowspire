/**
 * Sort by type (FS-HRH2J § Change: Sort by type): the order the bag's and the stash's cells show their
 * items in while sorting is on, the shown list worked out from a list, and the per-browser choice.
 *
 * Sorting is a view (S11): {@link shownItems} never reorders the list it is handed, so the bag's and
 * the stash's own order, every id path and every message stay as they are. The choice is a
 * per-browser convenience kept in `localStorage` as `minimapMode.ts` keeps the minimap's mode: every
 * read and write is guarded, and anything but `"type"` reads as off (S12). Phaser-free (S28).
 */

import type { KeyValueStore } from "@/characters/roster";
import { rarityOf, shownRarity } from "@/marketplace/rarity";
import { getItemType, type ArmorSlot, type ItemState, type ItemType } from "@/types/gameState";

/** The types in the order they show (S13.1): what a character wields, wears, then drinks; an unknown type last. */
const TYPE_ORDER: readonly ItemType[] = ["weapon", "armor", "ring", "consumable", "unknown"];
/** An armour piece's slots, head to feet (S13.2); a piece naming none, or one not known, after them. */
const ARMOR_ORDER: readonly ArmorSlot[] = ["head", "chest", "gloves", "legs"];

/** `value`'s place in `order`, or past its end where it is not there. */
const placeIn = <T>(order: readonly T[], value: T): number => {
  const at = order.indexOf(value);
  return at < 0 ? order.length : at;
};

/** One fixed English collation, letter case ignored, so the order is the same in every browser (S13.4). */
const BY_NAME = new Intl.Collator("en", { sensitivity: "accent" });

/** What an item is ordered by, read once per sort. */
interface SortKeys {
  item: ItemState;
  type: number;
  slot: number;
  rank: number;
  name: string;
}

function sortKeys(item: ItemState): SortKeys {
  const type = getItemType(item);
  return {
    item,
    type: placeIn(TYPE_ORDER, type),
    slot: type === "armor" ? placeIn<string | undefined>(ARMOR_ORDER, item.armor_slot?.trim().toLowerCase()) : 0,
    rank: rarityOf(shownRarity(item)).rank,
    name: item.name ?? "",
  };
}

/**
 * The order of S13: type, an armour piece's slot, rarity the higher first, then name. Two items equal
 * on all of them compare 0, and the sort, being stable, keeps them in the list's own order (S13.5).
 */
function byType(a: SortKeys, b: SortKeys): number {
  return a.type - b.type || a.slot - b.slot || b.rank - a.rank || BY_NAME.compare(a.name, b.name);
}

/**
 * The list a grid's cells show (S11): with sorting `on`, a new list in S13's order; off, `items`
 * itself, in the order its source gave. `items` is never reordered.
 */
export function shownItems(items: readonly ItemState[], on: boolean): readonly ItemState[] {
  if (!on) return items;
  // `Array.prototype.sort` is stable (ES2019), which S13.5 rests on
  return items
    .map(sortKeys)
    .sort(byType)
    .map((keys) => keys.item);
}

/** Where this browser keeps the choice (S12). */
export const BAG_SORT_KEY = "barrowspire_bag_sort";
/** What is kept while sorting is on; anything else, or nothing, reads as off. */
const SORT_ON = "type";
/** What is kept while it is off: any value that is not {@link SORT_ON} would do. */
const SORT_OFF = "off";

/** The store, reached lazily: reaching `window.localStorage` may itself throw, and the server render has none. */
export type BagSortStore = () => KeyValueStore | null;

/** Whether this browser kept sorting on; off where it kept nothing, something else, or cannot be read (S12). */
export function readBagSort(store: BagSortStore): boolean {
  try {
    return store()?.getItem(BAG_SORT_KEY) === SORT_ON;
  } catch {
    return false;
  }
}

/** Keeps the choice in this browser; where storage refuses, nothing is kept and nothing throws (S12). */
export function rememberBagSort(store: BagSortStore, on: boolean): void {
  try {
    store()?.setItem(BAG_SORT_KEY, on ? SORT_ON : SORT_OFF);
  } catch {
    // a blocked or full store keeps nothing: the choice lives for this overlay only
  }
}

/** This browser's `localStorage`, or none while Next renders on the server. */
export const browserBagSortStore: BagSortStore = () => (typeof window === "undefined" ? null : window.localStorage);
