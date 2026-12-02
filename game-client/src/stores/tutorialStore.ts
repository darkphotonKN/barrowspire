import { createStore, type StoreApi } from "zustand";
import { useAuthStore } from "@/stores/authStore";
import type { TutorialCardId } from "@/ui/tutorialCards";
import { apiClient } from "@/utils/api";

/**
 * The account's seen tutorial cards (FS-PG5A4 §C R16–R17, §D R21–R24; ADR-0111): read once per load after
 * sign-in and kept for the load, which judges whether a card is due and marks it on its button.
 *
 * - **Never on a guess** (R17): until the read answers, no card is due. A trigger asks again while its
 *   condition holds (the town on each of its states, a run on its frames), so a trigger that fired before
 *   the answer is judged on its first ask after it, if it still holds.
 * - **Once per load** (R16): a card claimed this load is never due again this load, whether or not its
 *   mark landed.
 * - **Marked on the press** (R22): the id joins the seen set at once and the mark is sent. Showing a card
 *   never marks it. A mark that fails is logged and not retried; the next load shows the card again (R23).
 * - **A failed read** (R24): nothing is due this load; logged, never shown, read again next load.
 *
 * Dropped on sign-out: the next sign-in in this tab reads again. Ids the read answers that the client
 * does not know (a retired card) sit in the set and are never asked for.
 */

/** What the store needs from the gateway's member tutorial routes (§API surface). */
export interface TutorialApi {
  list(): Promise<string[]>;
  mark(id: TutorialCardId): Promise<void>;
}

export interface TutorialStoreDeps {
  api: TutorialApi;
}

/** Where this load's read stands: not sent, out, answered, or failed (nothing due this load). */
export type SeenRead = "unread" | "reading" | "answered" | "failed";

export interface TutorialState {
  read: SeenRead;
  /** The account's seen card ids, as read and as pressed since. */
  seen: ReadonlySet<string>;
  /** The cards claimed this load: never due again until the next (R16). */
  shown: ReadonlySet<TutorialCardId>;

  /** Reads the account's seen cards, once per load; a call after the first does nothing. */
  load: () => void;
  /**
   * Whether `id` is due now (R16, R17): read answered, unseen and not shown this load. A card found due
   * counts as shown from now on, so the caller queues it.
   */
  claim: (id: TutorialCardId) => boolean;
  /** The card's button pressed (R22): seen at once, and the mark sent. */
  pressed: (id: TutorialCardId) => void;
  /** The account signed out: the set and what was shown dropped, any read in flight dropped with them. */
  signedOut: () => void;
}

export function createTutorialStore({ api }: TutorialStoreDeps): StoreApi<TutorialState> {
  /** Only the read of the current sign-in applies its answer. */
  let reading = 0;

  return createStore<TutorialState>()((set, get) => ({
    read: "unread",
    seen: new Set(),
    shown: new Set(),

    load: () => {
      if (get().read !== "unread") return;
      const mine = ++reading;
      set({ read: "reading" });
      api.list().then(
        (seen) => {
          if (mine === reading) set({ read: "answered", seen: new Set(seen) });
        },
        (err: unknown) => {
          if (mine !== reading) return;
          console.warn("tutorial cards seen unavailable: none shown this load", err);
          set({ read: "failed" });
        },
      );
    },

    claim: (id) => {
      const { read, seen, shown } = get();
      if (read !== "answered" || seen.has(id) || shown.has(id)) return false;
      set({ shown: new Set([...shown, id]) });
      return true;
    },

    pressed: (id) => {
      set({ seen: new Set([...get().seen, id]) });
      api.mark(id).catch((err: unknown) => {
        console.warn(`marking tutorial card ${id} seen failed: due again next load`, err);
      });
    },

    signedOut: () => {
      reading++;
      set({ read: "unread", seen: new Set(), shown: new Set() });
    },
  }));
}

/** The app's seen cards: the real gateway, dropped as the signed-in member signs out or changes. */
export const useTutorialStore = createTutorialStore({
  api: {
    list: () => apiClient.listSeenTutorialCards(),
    mark: (id) => apiClient.markTutorialCardSeen(id),
  },
});

useAuthStore.subscribe((state, prev) => {
  const was = prev.memberInfo?.id;
  if (was && state.memberInfo?.id !== was) useTutorialStore.getState().signedOut();
});
