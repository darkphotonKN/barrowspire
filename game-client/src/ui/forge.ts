/**
 * The forge's words (FS-3R0CV §A, §B): the Smith's offer on his card, and the enchanting panel, the
 * gear overlay's forge mode, its title, the anvil's line, the Enchant action and the line under it,
 * and the overlay's hint while it is open. The one place they live, so the owner changes them here.
 * The barrow-delve voice for the panel, plain words for what the player acts on (game-client/CLAUDE.md
 * Wording).
 *
 * And the anvil's rules (§C, §D): what may be laid on it, what a press leaves on it, and what a load
 * leaves on it. The anvil is client-side only: it holds the laid item's id, the item itself staying
 * in the bag, and nothing here is sent anywhere (R13). Phaser-free, like `./stash`.
 */

import { getItemType, type ItemState } from "@/types/gameState";
import { NOT_FREE_NOTICE, freeToMove, lockedNotice } from "./stash";

/** The first choice on every passage of the Smith's telling (R1). */
export const FORGE_OFFER = "Show me the forge";

/** The left panel's title in forge mode (R4). */
export const FORGE_TITLE = "FORGE";

/** Under the anvil while nothing is laid on it (R6). */
export const ANVIL_EMPTY_LINE = "Lay an item on the anvil.";

/** The Enchant action's label, drawn disabled (R7). */
export const ENCHANT_LABEL = "Enchant";

/** Under the Enchant action, while enchanting is not yet a thing the forge does (R7; the charter's default). */
export const FORGE_COLD_LINE = "The forge is not yet hot.";

/** The overlay's hint in forge mode (R9). */
export const FORGE_HINT =
  "Double-click, right-click or E: lay it on the anvil, or take it back  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close";

/** The words a press on a bag item that is not gear shows; nothing is laid (R12). */
export const NOT_GEAR_NOTICE = "Only gear can go on the anvil.";

/** Whether an item may be laid, and when not, the words that say why (R12). */
export type LayVerdict = { ok: true } | { ok: false; notice: string };

/**
 * Whether a bag item may be laid on the anvil (R10, R12): only gear, a weapon, an armour piece or a
 * ring, and only an `AVAILABLE` one. A consumable, or an item of no known kind, is refused as not
 * gear; one that is not free is refused with its standing's words, as a move of it is. An item
 * above the character's level is laid: laying it is not wearing it.
 */
export function mayLay(item: ItemState): LayVerdict {
  const kind = getItemType(item);
  const gear = kind === "weapon" || kind === "armor" || kind === "ring";
  const notice = !gear
    ? NOT_GEAR_NOTICE
    : (lockedNotice(item) ?? (freeToMove(item) ? undefined : NOT_FREE_NOTICE));
  return notice === undefined ? { ok: true } : { ok: false, notice };
}

/**
 * What the anvil holds after a press on `item`, the laid item's id or nothing: the laid item again
 * takes it back (R15), any other is laid in its place (R14). Whether it may be laid is asked first,
 * by {@link mayLay}.
 */
export function anvilAfterPress(
  laid: string | undefined,
  item: ItemState,
): string | undefined {
  return item.entity_id === laid ? undefined : item.entity_id;
}

/**
 * What the anvil holds once a load has answered (R19): the laid item while the bag still holds it
 * and it may still be laid; otherwise nothing, and nothing is said.
 */
export function keepLaid(
  laid: string | undefined,
  bag: readonly ItemState[],
): string | undefined {
  const item =
    laid === undefined ? undefined : bag.find((i) => i.entity_id === laid);
  return item && mayLay(item).ok ? laid : undefined;
}
