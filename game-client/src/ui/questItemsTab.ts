/**
 * The inventory panel's Quest tab, as a model the panel only draws (FS-JSMBB §C R15–R22; game-client
 * CONTEXT "Quest items tab"). Phaser-free.
 *
 * - {@link InventoryTabs}: which of the bag area's two tabs, **Bag** and **Quest**, is shown. The panel
 *   opens on Bag every time (R16). The tabs show only in the plain inventory; in stash and forge mode the
 *   bag shows alone, and opening either mode turns the panel back to Bag (R17).
 * - {@link questTabCells}: one cell per quest item carried, from the quest store's selector
 *   (`carriedQuestItems`, in the quest log's order, R18): its icon (an unknown key drawn as `generic`), its
 *   stack ("×N" from 2) and its tip's lines (R19).
 * - {@link questItemsFrom}: the quest items as the quest store holds them, and a word as they change, so
 *   the open tab redraws (R22).
 *
 * A quest item is look-only (R20): nothing here takes a gesture, and the panel hands none on.
 */

import type { StoreApi } from "zustand";
import { questDefinition } from "@/data/quests";
import type { ItemIconName } from "@/render/art/itemIcons";
import { carriedQuestItems, type CarriedQuestItem, type QuestDefinitions, type QuestStoreState } from "@/stores/questStore";

/** The bag area's two tabs (R15). */
export type InventoryTab = "bag" | "quest";

/** The tabs, labelled with words, in the order they stand (R15). */
export const INVENTORY_TABS: readonly { tab: InventoryTab; label: string }[] = [
  { tab: "bag", label: "Bag" },
  { tab: "quest", label: "Quest" },
];

/** The empty Quest tab's words, over its grid (R21). */
export const QUEST_TAB_EMPTY = "You carry nothing for a quest.";

/** What the inventory is open as: the plain inventory, or beside the stash chest or the forge (R17). */
export type InventoryMode = "plain" | "stash" | "forge";

/** A tab as the panel draws it: its words, and whether it is the one shown. */
export interface ShownTab {
  tab: InventoryTab;
  label: string;
  active: boolean;
}

/** Which tab the inventory shows (R15–R17). */
export class InventoryTabs {
  private chosen: InventoryTab = "bag";
  private mode: InventoryMode = "plain";

  /** The inventory opened, or a mode opened over it: on Bag every time (R16), and in stash or forge, Bag alone (R17). */
  open(mode: InventoryMode): void {
    this.mode = mode;
    this.chosen = "bag";
  }

  /** The tab shown: the one chosen in the plain inventory, the bag in stash and forge mode (R17). */
  get shown(): InventoryTab {
    return this.mode === "plain" ? this.chosen : "bag";
  }

  /** The tabs to draw: both in the plain inventory, none in stash and forge mode (R17). */
  get tabs(): readonly ShownTab[] {
    if (this.mode !== "plain") return [];
    return INVENTORY_TABS.map(({ tab, label }) => ({ tab, label, active: tab === this.chosen }));
  }

  /** A press on a tab: whether the shown tab changed. None while no tabs show. */
  press(tab: InventoryTab): boolean {
    if (this.mode !== "plain" || tab === this.chosen) return false;
    this.chosen = tab;
    return true;
  }
}

/** The quest-item icon set (FS-JSMBB R29): the server holds every quest item's icon to it. */
export const QUEST_ITEM_ICONS = ["scroll", "gem", "skull", "generic", "hide", "pouch", "key"] as const satisfies readonly ItemIconName[];
export type QuestItemIcon = (typeof QUEST_ITEM_ICONS)[number];

/** A quest item's icon key as drawn: one outside the set (a client older than the server) is `generic` (edge state). */
export function questItemIcon(key: string): QuestItemIcon {
  return QUEST_ITEM_ICONS.find((icon) => icon === key) ?? "generic";
}

/** A collected item's count as the bag's stacks read: "×N" from 2, nothing for 1 (R18, edge state). */
export function questStackLabel(count: number): string {
  return count > 1 ? `×${count}` : "";
}

/** A quest item's tip, top to bottom (R19). */
export interface QuestItemTipLines {
  name: string;
  /** "Quest item · <the quest's name>". */
  quest: string;
  description: string;
  /** A collected item's source line, last; none for a delivery item. */
  source?: string;
}

/** One cell of the Quest tab (R18). */
export interface QuestTabCell {
  /** Its quest and item: two quests' items never share one. */
  key: string;
  icon: QuestItemIcon;
  /** "×N" from 2, else empty. */
  stack: string;
  tip: QuestItemTipLines;
}

/** The Quest tab's cells, one per item carried, in the order given (the quest log's, R18). */
export function questTabCells(items: readonly CarriedQuestItem[]): QuestTabCell[] {
  return items.map((carried) => ({
    key: `${carried.questId}:${carried.item.id}`,
    icon: questItemIcon(carried.item.icon),
    stack: questStackLabel(carried.count),
    tip: {
      name: carried.item.name,
      quest: `Quest item · ${carried.questName}`,
      description: carried.item.description,
      source: carried.source ?? undefined,
    },
  }));
}

/** Whether two lists of cells draw the same: a store change that moves none of them redraws nothing. */
export function sameQuestCells(a: readonly QuestTabCell[], b: readonly QuestTabCell[]): boolean {
  return a.length === b.length && a.every((cell, i) => JSON.stringify(cell) === JSON.stringify(b[i]));
}

/** Where the Quest tab reads the quest items carried, and hears that they may have changed (R22). */
export interface QuestItemsSource {
  read(): readonly CarriedQuestItem[];
  /** Calls `changed` as the held quests change; the returned function stops it. */
  subscribe(changed: () => void): () => void;
}

/** The quest items as `store` holds them, read with `definitions` (the golden's by default). */
export function questItemsFrom(store: StoreApi<QuestStoreState>, definitions: QuestDefinitions = questDefinition): QuestItemsSource {
  return {
    read: () => carriedQuestItems(store.getState(), definitions),
    subscribe: (changed) =>
      store.subscribe((state, prev) => {
        if (state.held !== prev.held) changed();
      }),
  };
}
