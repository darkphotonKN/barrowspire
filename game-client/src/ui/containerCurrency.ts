/**
 * A container's held run currency as the container view shows it (FS-T60CR §B R8, §F R29a): its gold
 * and its one gem, each a slot laid out before the items, taken with its own click. Currency is not an
 * item: it takes no bag slot, so the bag is never asked about a take.
 *
 * Phaser-free: which slots, what each is called and what its take says to the server are tested
 * without a canvas. The icons are `@/render/art/currencyIcons`'s.
 */

import { ActionType, type InteractPayload } from "@/assets/types/client";
import type { CurrencyKind } from "@/render/art/currencyIcons";
import type { ContainerCurrency, CurrencyPart, ItemState } from "@/types/gameState";

/** One part of a container's held currency, as a slot of the container view. */
export interface CurrencySlot {
  /**
   * Its key in the view's pending takes: the container's entity id and the part, so a take pending on
   * one container never holds back another's.
   */
  readonly key: string;
  readonly part: CurrencyPart;
  /** The icon it is drawn with. */
  readonly kind: CurrencyKind;
  /** The gold amount; absent on a gem. */
  readonly gold?: number;
}

/** What the container view lays out: an item, or a part of the held currency. */
export type LootEntry = ItemState | CurrencySlot;

export function isCurrencySlot(entry: LootEntry): entry is CurrencySlot {
  return "part" in entry;
}

/** An entry's key in the view: a currency slot's own, an item's entity id. */
export function entryKey(entry: LootEntry): string {
  return isCurrencySlot(entry) ? entry.key : entry.entity_id;
}

const GEMS: readonly CurrencyKind[] = ["diamond", "fulgurite"];

/**
 * The slots for what the container `entityId` holds, gold first, then its gem: none for a container
 * that holds none, a gold of 0, or a gem this client does not know.
 */
export function currencySlots(currency: ContainerCurrency | undefined, entityId: string): CurrencySlot[] {
  const slots: CurrencySlot[] = [];
  if (currency?.gold && currency.gold > 0)
    slots.push({ key: `${entityId}:gold`, part: "gold", kind: "gold", gold: currency.gold });
  const gem = currency?.gem as CurrencyKind | undefined;
  if (gem && GEMS.includes(gem)) slots.push({ key: `${entityId}:gem`, part: "gem", kind: gem });
  return slots;
}

/** What hovering a slot names it: "14 gold", "A diamond", "Fulgurite". */
export function currencyName(slot: CurrencySlot): string {
  if (slot.kind === "gold") return `${slot.gold ?? 0} gold`;
  return slot.kind === "diamond" ? "A diamond" : "Fulgurite";
}

/** The WS message that takes a part of the container `entityId`'s held currency (FS-T60CR §B R8). */
export function takeCurrencyMessage(
  entityId: string,
  part: CurrencyPart,
): { action: typeof ActionType.Interact; payload: InteractPayload } {
  return { action: ActionType.Interact, payload: { entity_id: entityId, currency: part } };
}
