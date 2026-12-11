import { createStore, type StoreApi } from "zustand";
import type { KeyValueStore } from "@/characters/roster";
import {
  LETTER_CRUMBLED,
  TAKE_ENCLOSED_FIRST,
  afterDelete,
  afterRead,
  afterTake,
  deletable,
  deleteOutcome,
  initialLetter,
  isExpired,
  isNewerLetter,
  nextLetter,
  takeOutcome,
  untaken,
  withoutLetter,
  type DeleteOutcome,
  type ClaimedLetter,
  type Letter,
  type MailboxSummary,
} from "@/mailbox/mailbox";
import { useAuthStore } from "@/stores/authStore";
import { apiClient } from "@/utils/api";
import { ApiError } from "@/utils/apiError";

/**
 * The mailbox the town's envelope and letter panel draw from (FS-1GZGD R34–R40; A4, ADR-0045).
 *
 * The summary is fetched on three occasions: entering the town, a `mail_arrived` while in the town
 * (the socket hands it here), and opening the panel. Never on a timer, never outside the town: a
 * `mail_arrived` there is dropped, and the next town entry makes up for it (R44). The summary is
 * the truth; the push is only a hint to look.
 *
 * An expired letter stays in the list and counts nowhere (FS-1GZGD §Change: Delete letters L15–L17):
 * it is judged by the store's clock (`now`, the panel's own) or by a Take that answered
 * `LETTER_EXPIRED`, which the store remembers (`expiredByAnswer`). Opening one lowers no count, and
 * its Take is never sent.
 *
 * Delete takes the open letter out of the mailbox for good (§Change: Delete letters L19–L22): only a
 * letter `deletable` says may go, one delete at a time and never beside a Take; once it is gone the
 * next older letter opens, else the newer, else the empty mailbox.
 *
 * Reading, taking, deleting or a letter crumbling lowers the seal at once (R38, R39, L21), and the
 * server's own count follows once it has answered: any summary already in flight is dropped (it may
 * predate the change) and a fresh one, asked for after the answer, settles the count. So the seal
 * never keeps a count the server does not hold, whether another tab got there first or a request
 * failed (D12).
 *
 * The pulse (R35) compares the newest letter's time with the last one this player saw, kept per
 * player in browser storage. Every storage access is guarded: without storage the value lives
 * for the session only, and the first summary records it without pulsing.
 */

/** What the store needs from the gateway's mailbox routes (API surface). */
export interface MailboxApi {
  summary(): Promise<MailboxSummary>;
  letters(): Promise<Letter[]>;
  markRead(letterId: string): Promise<void>;
  /** Takes every enclosure of the letter at once (R39); refused with a problem `code`. */
  claim(letterId: string): Promise<ClaimedLetter>;
  /** Takes the letter out of the member's mailbox for good (L20); refused with a problem `code`. */
  delete(letterId: string): Promise<void>;
}

export interface MailboxStoreDeps {
  api: MailboxApi;
  /** Read lazily and may throw (a private window, blocked site data); null when there is none. */
  storage: () => KeyValueStore | null;
  /** Whose mailbox this is: the last-seen value is kept per player. */
  memberId: () => string | undefined;
  /** The client's clock, as the letter panel reads it: judges expiry (L15). `Date.now` when absent. */
  now?: () => number;
}

/** Where the letters stand: not read yet, being read, read, or unreadable. */
export type LettersStatus = "idle" | "loading" | "ready" | "unreachable";

export interface MailboxState {
  /** The player stands in the town: only then does a `mail_arrived` fetch anything. */
  inTown: boolean;
  /** The last summary fetched, adjusted at once as letters are read; null before the first. */
  summary: MailboxSummary | null;
  /** Bumped once for each pulse the envelope should play (R35). */
  pulses: number;

  panelOpen: boolean;
  /** The mailbox as the last opening read it, newest first, adjusted as letters are read. */
  letters: Letter[];
  lettersStatus: LettersStatus;
  selectedId: string | null;
  /** A line shown in place of the open letter: the crumbled letter's (R39). */
  notice: string | null;
  /** The letter whose Take is in flight: its button says "Taking…" and nothing else is sent. */
  taking: string | null;
  /** The letter whose Delete is in flight: neither Delete nor Take is sent meanwhile (L19). */
  deleting: string | null;
  /**
   * The open letter's warning line, on the letter it was shown for: the last refused Take's (R39),
   * or a faint, refused or failed Delete's (§Change: Delete letters L19, L22).
   */
  warning: { letterId: string; text: string } | null;
  /**
   * Letters a Take found expired (`LETTER_EXPIRED`), whatever the client's clock says: shown expired
   * from then on, until the town is left (§Change: Delete letters L15, L17).
   */
  expiredByAnswer: readonly string[];
  /**
   * How many letters carrying gold were taken: the hub reads the purse again as it rises
   * (FS-7TGZ3 R9). A letter another tab already took counts too; its gold is in the wallet.
   */
  goldTaken: number;

  /** The town was entered (or entered again, from a delve or a field): fetch the summary. */
  enterTown: () => Promise<void>;
  /** The town was left: the panel closes with it, and `mail_arrived` is dropped from now on. */
  leaveTown: () => void;
  /** A `mail_arrived` from the game server: fetch the summary if the player is in the town. */
  arrived: () => Promise<void>;
  /** Opens the panel: fetches the summary and the letters, and opens the first unread (R38). */
  openPanel: () => Promise<void>;
  closePanel: () => void;
  /** Opens one letter, marking it read (R38). */
  select: (letterId: string) => Promise<void>;
  /** The Take button: claims every enclosure of the letter at once, one claim at a time (R39). */
  take: (letterId: string) => Promise<void>;
  /**
   * The Delete button: deletes the letter at once, no confirm (L20). On a letter that cannot be
   * deleted yet it sends nothing and shows `TAKE_ENCLOSED_FIRST` (L19).
   */
  delete: (letterId: string) => Promise<void>;
}

/** Where the newest letter time this player last saw is kept (R35). */
export function lastSeenKey(memberId: string): string {
  return `barrowspire:mailbox:last-seen:${memberId}`;
}

export function createMailboxStore({
  api,
  storage,
  memberId,
  now = Date.now,
}: MailboxStoreDeps): StoreApi<MailboxState> {
  /** The session's own last-seen values, per player: the fallback when storage is unavailable. */
  const seenInSession = new Map<string, string>();
  /** Only the latest summary request is applied, so an earlier answer arriving late is dropped. */
  let summaryRequest = 0;
  /** Only the latest opening of the panel applies its letters and opens a letter (R38). */
  let opening = 0;

  const readSeen = (key: string): string | null => {
    try {
      return storage()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const writeSeen = (key: string, value: string) => {
    try {
      storage()?.setItem(key, value);
    } catch {
      // the session's own copy carries on
    }
  };

  return createStore<MailboxState>()((set, get) => {
    /** Pulses for a newer letter than the player last saw, and records it either way. */
    const recordNewest = (newest: string | undefined) => {
      const id = memberId();
      if (!newest || !id) return;
      const key = lastSeenKey(id);
      // the later of the two: storage that reads but will not write keeps an older value
      const stored = readSeen(key);
      const session = seenInSession.get(key) ?? null;
      const seen = isNewerLetter(session ?? undefined, stored)
        ? session
        : (stored ?? session);
      if (isNewerLetter(newest, seen)) set({ pulses: get().pulses + 1 });
      if (
        !seen ||
        isNewerLetter(newest, seen) ||
        Number.isNaN(Date.parse(seen))
      ) {
        seenInSession.set(key, newest);
        writeSeen(key, newest);
      }
    };

    const fetchSummary = async () => {
      const request = ++summaryRequest;
      let summary: MailboxSummary;
      try {
        summary = await api.summary();
      } catch (err) {
        console.warn("mailbox summary unavailable", err);
        return;
      }
      if (request !== summaryRequest) return;
      set({ summary });
      recordNewest(summary.newestLetterAt);
    };

    /** A summary in flight may predate a change made here: its answer is dropped. */
    const dropSummaryInFlight = () => {
      summaryRequest++;
    };

    /** The server has answered a change: its count, asked for now, replaces the local one. */
    const confirmCount = async () => {
      if (get().inTown) await fetchSummary();
    };

    /** The letter counts as expired here (L15): by the clock, or by a Take's answer. */
    const expired = (letter: Letter) =>
      isExpired(letter, now(), get().expiredByAnswer);

    /**
     * Mark read answered `LETTER_EXPIRED` (L17): the server no longer shows it, so it leaves the list
     * and the counts, and the panel says so if it was open. One already expired here counted nowhere.
     */
    const crumble = (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter) return;
      dropSummaryInFlight();
      const { summary, selectedId, notice } = get();
      const open = selectedId === letterId;
      set({
        letters: get().letters.filter((l) => l.id !== letterId),
        summary:
          summary &&
          (expired(letter) ? summary : withoutLetter(summary, letter)),
        selectedId: open ? null : selectedId,
        notice: open ? LETTER_CRUMBLED : notice,
      });
    };

    /**
     * Opens one letter, marking it read (R38). With `confirm` the server's count is asked for once
     * the mark read has answered; without it the caller confirms the count itself, once its own
     * changes are made too (a delete, L21).
     */
    const openLetter = async (
      letterId: string,
      { confirm }: { confirm: boolean },
    ) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter) return;
      set({ selectedId: letterId, notice: null, warning: null });
      if (letter.read) return;

      dropSummaryInFlight();
      const summary = get().summary;
      set({
        letters: get().letters.map((l) =>
          l.id === letterId ? { ...l, read: true } : l,
        ),
        summary:
          summary && afterRead(summary, letter, now(), get().expiredByAnswer),
      });
      try {
        await api.markRead(letterId);
      } catch (err) {
        if (err instanceof ApiError && err.code === "LETTER_EXPIRED")
          crumble(letterId);
        else {
          // anything else: the letter is unread again, as the count below will say
          console.warn("marking a letter read failed", err);
          set({
            letters: get().letters.map((l) =>
              l.id === letterId ? { ...l, read: false } : l,
            ),
          });
        }
      }
      if (confirm) void confirmCount();
    };

    const select = (letterId: string) =>
      openLetter(letterId, { confirm: true });

    /** The letter's enclosures are taken: it is read and claimed, and leaves the counts. */
    const taken = (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter) return;
      dropSummaryInFlight();
      const summary = get().summary;
      const gold = letter.enclosures.some((e) => e.kind === "gold");
      set({
        letters: get().letters.map((l) =>
          l.id === letterId
            ? { ...l, read: true, claimState: "claimed" as const }
            : l,
        ),
        summary: summary && afterTake(summary, letter),
        goldTaken: get().goldTaken + (gold ? 1 : 0),
      });
    };

    /**
     * A Take answered `LETTER_EXPIRED` (L17): the letter stays, shown expired from now on, and leaves
     * the counts at once, as the server's summary already has.
     */
    const lapsed = (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter) return;
      dropSummaryInFlight();
      const summary = get().summary;
      set({
        expiredByAnswer: [...get().expiredByAnswer, letterId],
        summary:
          summary &&
          (expired(letter) ? summary : withoutLetter(summary, letter)),
      });
    };

    const take = async (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      // an expired letter's Take is held (L15): nothing is sent
      if (
        !letter ||
        !untaken(letter) ||
        expired(letter) ||
        get().taking ||
        get().deleting
      )
        return;
      set({ taking: letterId, warning: null });
      try {
        await api.claim(letterId);
        taken(letterId);
      } catch (err) {
        const code = err instanceof ApiError ? err.code : undefined;
        const outcome = takeOutcome(code, letter);
        if (outcome.kind === "taken") taken(letterId);
        else if (outcome.kind === "expired") lapsed(letterId);
        else {
          console.warn("taking a letter failed", err);
          set({ warning: { letterId, text: outcome.warning } });
        }
      } finally {
        set({ taking: null });
      }
      // every outcome, a warning too: a claim the gateway gave up on may still have been taken
      void confirmCount();
    };

    /**
     * The letter is gone from the server's mailbox (L21): it leaves the list and the counts, and if
     * it was the open letter the next older opens (else the newer, else the empty mailbox), its
     * mark read answered before this returns. The count is the caller's to confirm.
     */
    const deleted = async (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter) return;
      dropSummaryInFlight();
      const { letters, summary, selectedId, panelOpen } = get();
      const next =
        selectedId === letterId ? nextLetter(letters, letterId) : null;
      set({
        letters: letters.filter((l) => l.id !== letterId),
        summary:
          summary && afterDelete(summary, letter, now(), get().expiredByAnswer),
        selectedId: selectedId === letterId ? null : selectedId,
      });
      if (next && panelOpen) await openLetter(next, { confirm: false });
    };

    const del = async (letterId: string) => {
      const letter = get().letters.find((l) => l.id === letterId);
      if (!letter || get().taking || get().deleting) return;
      if (!deletable(letter, now(), get().expiredByAnswer)) {
        set({ warning: { letterId, text: TAKE_ENCLOSED_FIRST } });
        return;
      }
      set({ deleting: letterId, warning: null });
      let outcome: DeleteOutcome;
      try {
        await api.delete(letterId);
        outcome = { kind: "deleted" };
      } catch (err) {
        outcome = deleteOutcome(err instanceof ApiError ? err.code : undefined);
        if (outcome.kind === "refused")
          console.warn("deleting a letter failed", err);
      } finally {
        set({ deleting: null });
      }
      if (outcome.kind === "refused") {
        set({ warning: { letterId, text: outcome.warning } });
        void confirmCount();
        return;
      }
      // one fetch, after both changes: the delete and the next letter's mark read
      await deleted(letterId);
      void confirmCount();
    };

    /** Reads the letters for opening `mine`; a later opening (or a close) makes its answer moot. */
    const loadLetters = async (mine: number): Promise<boolean> => {
      set({ lettersStatus: "loading" });
      try {
        const letters = await api.letters();
        if (mine !== opening) return false;
        set({ letters, lettersStatus: "ready" });
        return true;
      } catch (err) {
        if (mine !== opening) return false;
        console.warn("letters unavailable", err);
        set({ letters: [], lettersStatus: "unreachable" });
        return false;
      }
    };

    return {
      inTown: false,
      summary: null,
      pulses: 0,
      panelOpen: false,
      letters: [],
      lettersStatus: "idle",
      selectedId: null,
      notice: null,
      taking: null,
      deleting: null,
      warning: null,
      expiredByAnswer: [],
      goldTaken: 0,

      enterTown: async () => {
        set({ inTown: true });
        await fetchSummary();
      },

      // nothing of this mailbox outlives the visit: an answer still in flight is dropped, and the
      // next account to enter the town in this tab never sees this one's count or letters
      leaveTown: () => {
        dropSummaryInFlight();
        opening++;
        set({
          inTown: false,
          summary: null,
          panelOpen: false,
          letters: [],
          lettersStatus: "idle",
          selectedId: null,
          notice: null,
          warning: null,
          expiredByAnswer: [],
        });
      },

      arrived: async () => {
        if (!get().inTown) return;
        await fetchSummary();
      },

      openPanel: async () => {
        const mine = ++opening;
        set({
          panelOpen: true,
          selectedId: null,
          notice: null,
          warning: null,
        });
        // both settle before the first letter is marked read, so the summary it lowers is the
        // one this opening fetched rather than one overwritten by it
        const [, loaded] = await Promise.all([
          fetchSummary(),
          loadLetters(mine),
        ]);
        if (!loaded || mine !== opening || !get().panelOpen) return;
        const first = initialLetter(
          get().letters,
          now(),
          get().expiredByAnswer,
        );
        if (first) await select(first);
      },

      closePanel: () => {
        opening++;
        set({ panelOpen: false });
      },

      select,
      take,
      delete: del,
    };
  });
}

/** The app's mailbox: the real gateway, the browser's storage, the signed-in member. */
export const useMailboxStore = createMailboxStore({
  api: {
    summary: () => apiClient.getMailboxSummary(),
    letters: () => apiClient.listLetters(),
    markRead: (letterId) => apiClient.markLetterRead(letterId),
    claim: (letterId) => apiClient.claimLetter(letterId),
    delete: (letterId) => apiClient.deleteLetter(letterId),
  },
  storage: () => (typeof window === "undefined" ? null : window.localStorage),
  memberId: () => useAuthStore.getState().memberInfo?.id,
});
