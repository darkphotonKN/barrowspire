/**
 * The Confessor's reset as its own command, as `passiveTreeCommands` is the tree's spend (FS-8RZ51
 * § Change: A reset at the Confessor, U10, U33–U35): what [Yes] on his price card sends, and what
 * answers it.
 *
 * Each opening of the price card is one offer with its own reset id, minted here (U10, U33), and the
 * one price it opened at: the state's price may move under an open card (a point spent), the offer's
 * never does, so a re-send finds its debit taken at the price it carried (§ Change: Reset price by
 * points spent, P15). [Yes]
 * sends `reset_passive_tree` with that id and the price the card shows, once, and waits (U34). The
 * wait ends on the first of: a state whose own ranks are empty (`seen`), a refusal, or 10 s. A
 * refusal for `failed` or `purse_unanswered` lets [Yes] re-send the same id, so a reset whose answer
 * was lost is finished, never paid twice (U17). So does `queued` or `not_in_town`: both are refused
 * before any debit, so the same id is still unspent once the player leaves the queue. Any other
 * reason holds [Yes] until a new card. The
 * card closing drops its id; a send already made is still answered, and its refusal still claimed.
 *
 * Every refusal names the reset id it answers, and the 10 s wait is the sent id's own, so an answer is
 * only ever the card's whose id it carries. A refusal or lapse of an older card's send (the player
 * pressed [No] and opened the card again, minting a new id) never redraws, enables or holds the card
 * up now: it only releases that card's [Yes], held while the older send waited.
 *
 * A refusal nobody claims reaches the session's global handler, which treats it as fatal (U35), so
 * the town claims it as it listens for its other replies.
 */

import { ActionType, type ActionMap, type ResetPassiveTreeRefusal } from "@/assets/types/client";
import type { MessageError } from "@/utils/class/SocketManager";

export const RESET_PASSIVE_TREE = ActionType.ResetPassiveTree;

/** How long [Yes] waits for the state or a refusal before the card gives up (U34): past U27's 6 s + 3 s. */
export const RESET_WAIT_MS = 10_000;

/**
 * The refusals whose retry is the same reset (U25, U34): the outcome may have landed (`failed`,
 * `purse_unanswered`), or nothing was taken yet and the player can clear the bar without closing the
 * card, the queue panel's Leave being outside it (`queued`, `not_in_town`).
 */
const SAME_RESET_AGAIN: ReadonlySet<string> = new Set(["failed", "purse_unanswered", "queued", "not_in_town"]);

/** The part of the socket the reset uses: it sends the reset and hears it refused. */
export interface ResetSocket {
  sendMessage<T extends keyof ActionMap>(action: T, payload: ActionMap[T]): void;
  onError(action: string, callback: (info: MessageError) => void): void;
}

export interface ResetDeps {
  /** A fresh UUID for each price card. */
  mint: () => string;
  /** Calls `fire` after `ms`, on the scene's clock; the answer calls it off. */
  later: (ms: number, fire: () => void) => () => void;
}

/**
 * How a wait ended other than by the state: the open card's send refused in the server's words, or
 * given up; or an older card's send answered (refused with its words, lapsed without), which only
 * releases the open card's [Yes].
 */
export type ResetHeard =
  | { kind: "refused"; words: string }
  | { kind: "lapsed" }
  | { kind: "older"; words?: string };

export interface PassiveResetCommands {
  /**
   * His price card opened at `price` (U33): a new reset id, [Yes] pressable unless a reset still waits.
   * The price stays the card's until it closes (§ Change: Reset price by points spent, P15).
   */
  offer(price: number): void;
  /** The open card's price, or nothing while no price card is open. */
  offered(): number | undefined;
  /** The price card closed: its reset id goes with it. A reset already sent is still answered. */
  withdraw(): void;
  /** Whether [Yes] can be pressed now. */
  canConfirm(): boolean;
  /** [Yes]: sends the card's reset id and price once (U34); whether it was sent. */
  confirm(): boolean;
  /** The own ranks of a state: whether they end a waiting reset, done (empty ranks). */
  seen(ranks: Record<string, number> | undefined): boolean;
  /** Claims the reset's refusals and hears every wait that ends without the state (U34, U35). */
  listen(heard: (heard: ResetHeard) => void): void;
  /** The scene is left: no card, no wait. */
  forget(): void;
}

export function passiveResetCommands(socket: ResetSocket, { mint, later }: ResetDeps): PassiveResetCommands {
  /** The open price card's offer; `again` is whether [Yes] may send it (again), `sent` whether it has. */
  let offer: { resetId: string; price: number; again: boolean; sent: boolean } | undefined;
  /** The sent reset not answered yet: its id, and how to call its 10 s off. */
  let waiting: { resetId: string; cancel: () => void } | undefined;
  let heard: (h: ResetHeard) => void = () => {};

  /** Whether `resetId` is the open card's, sent: an answer to it is this card's to show. */
  const thisCard = (resetId: string) => !!offer?.sent && offer.resetId === resetId;
  /** The wait on `resetId` is over, answered; another id's wait stands. */
  const answered = (resetId: string) => {
    if (waiting?.resetId !== resetId) return;
    waiting.cancel();
    waiting = undefined;
  };
  const canConfirm = () => !!offer?.again && !waiting;
  /** `resetId`'s 10 s passed with no answer: its card closes, or an older card's releases this one. */
  const lapse = (resetId: string) => {
    if (waiting?.resetId !== resetId) return;
    waiting = undefined;
    if (!thisCard(resetId)) return heard({ kind: "older" });
    // heard while the card's offer stands, so the town knows the card to close
    heard({ kind: "lapsed" });
    offer = undefined;
  };

  return {
    offer: (price) => {
      offer = { resetId: mint(), price, again: true, sent: false };
    },
    offered: () => offer?.price,
    withdraw: () => {
      offer = undefined;
    },
    canConfirm,
    confirm: () => {
      if (!offer || !canConfirm()) return false;
      const { resetId, price } = offer;
      socket.sendMessage(RESET_PASSIVE_TREE, { reset_id: resetId, price });
      offer.sent = true;
      waiting = { resetId, cancel: later(RESET_WAIT_MS, () => lapse(resetId)) };
      return true;
    },
    seen: (ranks) => {
      if (!waiting || !ranks || Object.keys(ranks).length > 0) return false;
      answered(waiting.resetId);
      return true;
    },
    listen: (hear) => {
      heard = hear;
      socket.onError(RESET_PASSIVE_TREE, (info) => {
        console.warn("passive reset refused:", info.reason, info.message ?? info.error);
        const resetId = answers(info);
        const words = info.message ?? info.error;
        answered(resetId);
        if (!offer || !thisCard(resetId)) return heard({ kind: "older", words });
        offer.again = SAME_RESET_AGAIN.has(info.reason ?? "");
        heard({ kind: "refused", words });
      });
    },
    forget: () => {
      if (waiting) answered(waiting.resetId);
      offer = undefined;
    },
  };
}

/** The reset id a refusal answers; empty when it names none (a request too broken to read one from). */
function answers(info: MessageError): string {
  const resetId = (info.payload as Partial<ResetPassiveTreeRefusal> | undefined)?.reset_id;
  return typeof resetId === "string" ? resetId : "";
}
