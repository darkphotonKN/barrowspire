/**
 * The stash's rules (FS-VPD8Y R35–36, R39): how many items it holds, when it is full, how its
 * count reads, what a refused move says and which items may move at all. Phaser-free and free of
 * geometry, like `./bag`. The stash is the account's town storage, shown in the overlay's left
 * panel at the hub's stash chest; never the container view (game-client/CONTEXT.md).
 */

import type { ItemState } from "@/types/gameState";
import { statusStanding, type LockedKind } from "@/items/itemView";

/** The most items a stash holds: items-service's stash cap (FS-VPD8Y R35). */
export const STASH_CAPACITY = 60;

/** Where an unworn item is kept: carried in the bag or stored in the stash (items-service's *item location*). */
export type ItemLocation = "bag" | "stash";

/** The words a refused move into a full stash shows (R39, R42). */
export const STASH_FULL_NOTICE = "Your stash is full.";

/** The words a refused move of an item that is listed, settling or gone shows (R39, R42). */
export const NOT_FREE_NOTICE = "That item is not free to move.";

/** Whether a stash holding `count` items has no room for one more (R39). */
export function stashFull(count: number): boolean {
  return count >= STASH_CAPACITY;
}

/** The stash's count, `N / 60` (R35); over capacity it reads e.g. `64 / 60` (R36). */
export function stashCountLabel(count: number): string {
  return `${count} / ${STASH_CAPACITY}`;
}

/**
 * Whether an item may move between bag and stash: only an `AVAILABLE` one (R39). An item with no
 * status (a run's item, or an older gateway) is taken as free; the server stays the authority.
 */
export function freeToMove(item: ItemState): boolean {
  return item.status === undefined || item.status === "AVAILABLE";
}

/** The words a change of an item still in a delve shows; nothing is sent (FS-18Z5F R38). */
export const IN_RUN_NOTICE = "That item is still in a delve.";
/** The words a change of an item listed on the Bazaar shows; nothing is sent (FS-GTNP8 R10). */
export const LISTED_NOTICE = "Listed on the Bazaar: withdraw it to use it.";
/** The words a change of an item whose sale is settling shows; nothing is sent (FS-GTNP8 R10). */
export const SETTLING_NOTICE = "That item's sale is settling.";

/** What a change of a locked item says, by its standing (FS-18Z5F R38, FS-GTNP8 R10). */
const LOCKED_NOTICE: Readonly<Record<LockedKind, string>> = {
  inRun: IN_RUN_NOTICE,
  listed: LISTED_NOTICE,
  settling: SETTLING_NOTICE,
};

/**
 * The words a change of an item locked by its status shows, by its standing: still in a delve,
 * listed or settling; none for an item its status does not lock.
 */
export function lockedNotice(item: ItemState): string | undefined {
  const locked = statusStanding(item);
  return locked && LOCKED_NOTICE[locked.kind];
}

/** The words a destroy of an item on the Bazaar, listed or its sale settling, shows; nothing opens (FS-DQ0VV R11, R39). */
export const LISTED_DESTROY_NOTICE = "A listed item cannot be destroyed.";

/**
 * Why a bag item dropped on the trash may not be destroyed, by its standing (FS-DQ0VV R11): listed or
 * settling, the listed line; still in a delve (only the town's items carry it), the delve's line; none
 * for a free item. The server stays the authority (R26).
 */
export function destroyRefusal(item: ItemState): string | undefined {
  const locked = statusStanding(item);
  if (!locked) return undefined;
  return locked.kind === "inRun" ? IN_RUN_NOTICE : LISTED_DESTROY_NOTICE;
}
