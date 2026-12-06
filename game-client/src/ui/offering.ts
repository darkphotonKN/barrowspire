/**
 * The pick at the Altar of Transferring Light, as data (FS-544VP §E R28, R29): which bag items it
 * lists, why it does not open, and the run's side of a send. Phaser-free, shared by the run, which
 * owns the pick's open state and hands the UI scene what to draw ({@link ShownPick}), and the UI
 * scene's panel, which draws it and asks back through the UI bridge (ADR-0084–0086), as the wares
 * panel is (`wares.ts`).
 *
 * The client opens the pick itself and sends nothing until Send: then one `interact` on the altar
 * naming the item by its entity id (§B R10). The server checks again and starts the offering, a
 * timed interact; nothing here waits on it.
 */

import type { InteractPayload } from "@/assets/types/client";
import { itemView } from "@/items/itemView";
import type { RarityToken } from "@/marketplace/rarity";
import { iconSheet, itemIcon } from "@/render/art/itemIcons";
import { iconLook, type IconLook } from "@/render/art/potionLooks";
import { getItemType, type ItemState, type PlayerState, type TransferAltarState } from "@/types/gameState";

/** The pick's title: the altar's own name (R29). */
export const PICK_TITLE = "Altar of Transferring Light";
/** The line under the title (R29). */
export const PICK_LINE = "Send one find home. It leaves you now and waits in your stash.";
/** Each row's button. */
export const PICK_SEND = "Send";

/** Why E on the altar opens nothing (R28): one sending a run is spent, or no find to send. Each has its lore line. */
export type PickRefusal = "already_sent" | "nothing_to_send";

/** One row of the pick: the item's entity id, its icon's sheet and look, its name and rarity, and the item for its tip. */
export interface PickRow {
  readonly item: string;
  readonly icon: string;
  /** How the icon is drawn: a sized potion's tint and scale (FS-P9G8R S18), else as baked. */
  readonly look: IconLook;
  readonly name: string;
  /** The name's colour token; none for an item that shows no rarity (a sized potion, an item naming none). */
  readonly rarity: RarityToken | null;
  /** The item as the tip on hover reads it. */
  readonly tip: ItemState;
}

/** World → UI: the pick, whole, as plain data; sent again on any change. */
export interface ShownPick {
  readonly altarId: string;
  readonly rows: readonly PickRow[];
}

/** World → UI: the pick shown (or shown again changed), or taken down. */
export type PickMessage = { readonly kind: "show"; readonly pick: ShownPick } | { readonly kind: "close" };

/** What E on the altar does: the pick shown, or a refusal and nothing open. */
export type PickOpen = { readonly kind: "show"; readonly pick: ShownPick } | { readonly kind: "refused"; readonly reason: PickRefusal };

/** What a broadcast does to the open pick: shows it as it now stands, or closes it. */
export type PickFollow = { readonly kind: "show"; readonly pick: ShownPick } | { readonly kind: "close" };

/** The player as the pick reads them: their one sending, and their bag. */
export type PickPlayer = Pick<PlayerState, "sent_home" | "inventory">;

/**
 * The bag items the server would take, in bag order (§B R8): every unsafe find. Gold, gems and keys
 * are never bag items, and a worn find is not in the bag.
 */
function sendableItems(bag: readonly ItemState[] | undefined): ItemState[] {
  return (bag ?? []).filter((item) => item.unsafe === true);
}

/** The pick's rows for those items (R29). */
export function pickRows(items: readonly ItemState[]): PickRow[] {
  return items.map((item) => ({
    item: item.entity_id,
    icon: iconSheet(itemIcon({ ...item, item_type: getItemType(item) })),
    look: iconLook(item),
    name: item.name,
    rarity: itemView(item).rarity?.token ?? null,
    tip: item,
  }));
}

/**
 * The run's side of the pick: which altar it is open at and what it lists. Closing it changes nothing
 * on the server; a send closes it as it goes.
 */
export class AltarPick {
  private altarId?: string;
  /** The rows as last shown: what Send is judged against. */
  private shown: readonly PickRow[] = [];

  /** The altar whose pick is open; none while it is shut. */
  get openFor(): string | undefined {
    return this.altarId;
  }

  /**
   * E on the altar `altarId` (R28): the pick of what `me` may send, or, opening nothing, why not:
   * their sending spent (`sent_home`), else no unsafe find in the bag.
   */
  open(altarId: string, me: PickPlayer | null | undefined): PickOpen {
    if (me?.sent_home === true) return { kind: "refused", reason: "already_sent" };
    const rows = pickRows(sendableItems(me?.inventory));
    if (rows.length === 0) return { kind: "refused", reason: "nothing_to_send" };
    this.altarId = altarId;
    this.shown = rows;
    return { kind: "show", pick: { altarId, rows } };
  }

  close(): void {
    this.altarId = undefined;
    this.shown = [];
  }

  /**
   * The open pick against a broadcast (R29): shown again with the bag as it now stands; closed, with
   * nothing sent, once its altar is no longer listed (or another is, a new floor's), the player is out
   * of its reach or out of play, their sending is spent, or nothing is left to send. None with the pick
   * shut. A close is the caller's to make ({@link close}), with its own take-down.
   */
  follow(altar: TransferAltarState | undefined, me: PickPlayer | null | undefined, inReach: boolean, inPlay: boolean): PickFollow | null {
    const open = this.altarId;
    if (!open) return null;
    if (!altar || altar.entity_id !== open || !inReach || !inPlay || me?.sent_home === true) return { kind: "close" };
    const rows = pickRows(sendableItems(me?.inventory));
    if (rows.length === 0) return { kind: "close" };
    this.shown = rows;
    return { kind: "show", pick: { altarId: open, rows } };
  }

  /**
   * Send pressed on `item` (R29): the `interact` on the open altar naming it, and the pick closed;
   * none with the pick shut or the item not among its rows.
   */
  send(item: string): InteractPayload | null {
    const altarId = this.altarId;
    if (!altarId || !this.shown.some((row) => row.item === item)) return null;
    this.close();
    return { entity_id: altarId, item_id: item };
  }
}
