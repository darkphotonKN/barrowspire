import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/utils/apiError";
import type { KeyValueStore } from "@/characters/roster";
import type { ItemSnapshot, Letter, MailboxSummary } from "@/mailbox/mailbox";
import {
  DELETE_FAILED,
  LETTER_CRUMBLED,
  SEAL_WOULD_NOT_BREAK,
  TAKE_ENCLOSED_FIRST,
  type ClaimedLetter,
} from "@/mailbox/mailbox";
import {
  createMailboxStore,
  lastSeenKey,
  type MailboxApi,
} from "./mailboxStore";

// FS-1GZGD §Requirements R34, R35, R38, R39, R40, R44; A4 (no timer), A5. I-1GZGD-6 and -7: what fetches the
// summary, when the envelope pulses, and reading letters, against a faked gateway.

const ME = "member-1";
const T1 = "2026-11-04T10:00:00Z";
const T2 = "2026-11-04T11:00:00Z";
/** The store's clock in every test: the letters below expire a month after it. */
const NOW = Date.parse("2026-11-04T12:00:00Z");
/** A time already past at NOW: a letter that expires then is expired (§Change: Delete letters L15). */
const PAST = "2026-11-04T11:30:00Z";

const summary = (over: Partial<MailboxSummary> = {}): MailboxSummary => ({
  unreadCount: 0,
  unclaimedCount: 0,
  waitingCount: 0,
  ...over,
});

const snapshot = (templateId: string, name: string): ItemSnapshot => ({
  templateId,
  name,
  itemType: "consumable",
  rarity: "normal",
  itemLevel: 1,
  requiredLevel: 1,
  affixes: [],
});

const letter = (over: Partial<Letter> = {}): Letter => ({
  id: "l-1",
  title: "A word",
  body: "Rest well.",
  sender: "official",
  sentAt: T2,
  expiresAt: "2026-12-04T11:00:00Z",
  read: false,
  claimState: "none",
  enclosures: [],
  ...over,
});

function memoryStorage(
  initial: Record<string, string> = {},
): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

const brokenStorage: KeyValueStore = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

/** What a summary counts (S6), as the server counts its letters. */
function counted(letters: readonly Letter[]): MailboxSummary {
  const untaken = (l: Letter) =>
    l.claimState === "unclaimed" || l.claimState === "claiming";
  return {
    unreadCount: letters.filter((l) => !l.read).length,
    unclaimedCount: letters.filter(untaken).length,
    waitingCount: letters.filter((l) => !l.read || untaken(l)).length,
  };
}

/**
 * A faked gateway over a faked mailbox: reading and taking change the server's letters, and the
 * summary counts them, unless a test pins the summary itself (`start`).
 */
function fakeApi(start?: MailboxSummary, letters: Letter[] = []) {
  const state: { summary?: MailboxSummary; letters: Letter[] } = {
    summary: start,
    letters: letters.map((l) => ({ ...l })),
  };
  const server = (id: string) => state.letters.find((l) => l.id === id);
  const api = {
    summary: vi.fn(async () => state.summary ?? counted(state.letters)),
    letters: vi.fn(async () => state.letters.map((l) => ({ ...l }))),
    markRead: vi.fn(async (id: string) => {
      const l = server(id);
      if (l) l.read = true;
    }),
    claim: vi.fn(async (letterId: string): Promise<ClaimedLetter> => {
      const l = server(letterId);
      if (l) Object.assign(l, { read: true, claimState: "claimed" });
      return { letterId, claimState: "claimed", itemIds: [], gold: 0 };
    }),
    delete: vi.fn(async (letterId: string) => {
      if (!server(letterId))
        throw new ApiError({
          code: "NOT_FOUND",
          status: 404,
          detail: "letter not found",
          errors: [],
        });
      state.letters = state.letters.filter((l) => l.id !== letterId);
    }),
  } satisfies MailboxApi;
  return { api, state };
}

function setup(
  opts: {
    start?: MailboxSummary;
    letters?: Letter[];
    storage?: KeyValueStore | null;
  } = {},
) {
  const { api, state } = fakeApi(opts.start, opts.letters);
  const storage = opts.storage === undefined ? memoryStorage() : opts.storage;
  const store = createMailboxStore({
    api,
    storage: () => storage,
    memberId: () => ME,
    now: () => NOW,
  });
  return { store, api, state, storage };
}

/** Lets every pending promise in the store settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("mailbox store: fetching the summary (R34, A4)", () => {
  it("fetches the summary once on town entry", async () => {
    const { store, api } = setup({ start: summary({ waitingCount: 1 }) });
    await store.getState().enterTown();
    expect(api.summary).toHaveBeenCalledTimes(1);
    expect(store.getState().summary).toEqual(summary({ waitingCount: 1 }));
  });

  it("fetches nothing on a mail_arrived outside the town: before entering, or after leaving", async () => {
    const { store, api } = setup();
    await store.getState().arrived();
    expect(api.summary).not.toHaveBeenCalled();

    await store.getState().enterTown();
    store.getState().leaveTown();
    api.summary.mockClear();
    await store.getState().arrived();
    expect(api.summary).not.toHaveBeenCalled();
  });

  describe("no timer", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("never fetches again on its own, however long the player stands in the town", async () => {
      const { store, api } = setup();
      await store.getState().enterTown();
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      expect(api.summary).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps the last summary when a fetch fails", async () => {
    const { store, api } = setup({ start: summary({ waitingCount: 2 }) });
    await store.getState().enterTown();
    api.summary.mockRejectedValueOnce(new Error("down"));
    await store.getState().arrived();
    expect(store.getState().summary?.waitingCount).toBe(2);
  });

  it("applies only the latest of two overlapping fetches", async () => {
    const { store, api } = setup();
    let answerFirst!: (s: MailboxSummary) => void;
    api.summary
      .mockImplementationOnce(
        () => new Promise((resolve) => (answerFirst = resolve)),
      )
      .mockImplementationOnce(async () => summary({ waitingCount: 3 }));
    const first = store.getState().enterTown();
    await store.getState().arrived();
    answerFirst(summary({ waitingCount: 1 }));
    await first;
    expect(store.getState().summary?.waitingCount).toBe(3);
  });
});

describe("mailbox store: the pulse (R35)", () => {
  it("pulses when the newest letter is newer than the one this player last saw", async () => {
    const storage = memoryStorage({ [lastSeenKey(ME)]: T1 });
    const { store } = setup({
      start: summary({ waitingCount: 1, newestLetterAt: T2 }),
      storage,
    });
    await store.getState().enterTown();
    expect(store.getState().pulses).toBe(1);
    expect(storage.getItem(lastSeenKey(ME))).toBe(T2);
  });

  it("records the first summary it ever sees without pulsing, then pulses for a newer one", async () => {
    const storage = memoryStorage();
    const { store, state } = setup({
      start: summary({ newestLetterAt: T1 }),
      storage,
    });
    await store.getState().enterTown();
    expect(store.getState().pulses).toBe(0);
    expect(storage.getItem(lastSeenKey(ME))).toBe(T1);

    state.summary = summary({ waitingCount: 1, newestLetterAt: T2 });
    await store.getState().arrived();
    expect(store.getState().pulses).toBe(1);
  });

  it("works on in a session whose storage throws: the first summary records, a newer one pulses", async () => {
    const { store, state } = setup({
      start: summary({ newestLetterAt: T1 }),
      storage: brokenStorage,
    });
    await expect(store.getState().enterTown()).resolves.toBeUndefined();
    expect(store.getState().pulses).toBe(0);

    state.summary = summary({ newestLetterAt: T2 });
    await store.getState().arrived();
    expect(store.getState().pulses).toBe(1);
  });

  it("does not pulse for an empty mailbox", async () => {
    const storage = memoryStorage({ [lastSeenKey(ME)]: T1 });
    const { store } = setup({ start: summary(), storage });
    await store.getState().enterTown();
    expect(store.getState().pulses).toBe(0);
    expect(storage.getItem(lastSeenKey(ME))).toBe(T1);
  });
});

describe("mailbox store: the letter panel (R36, R38, R40)", () => {
  const read = letter({ id: "newest", read: true, sentAt: T2 });
  const unread = letter({ id: "unread", read: false, sentAt: T1 });

  it("opening fetches the summary and the letters, and selects the first unread letter", async () => {
    const { store, api } = setup({ letters: [read, unread] });
    await store.getState().enterTown();
    api.summary.mockClear();
    const opening = store.getState().openPanel();
    expect(api.summary).toHaveBeenCalledTimes(1);
    await opening;

    expect(api.letters).toHaveBeenCalledTimes(1);
    expect(store.getState().panelOpen).toBe(true);
    expect(store.getState().lettersStatus).toBe("ready");
    expect(store.getState().selectedId).toBe("unread");
  });

  it("marks the selected letter read: its row dims and the seal lowers at once, before the server answers", async () => {
    const { store, api, state } = setup({ letters: [read, unread] });
    await store.getState().enterTown();
    let answer!: () => void;
    api.markRead.mockImplementationOnce(
      (id) =>
        new Promise<undefined>(
          (resolve) =>
            (answer = () => {
              state.letters.find((l) => l.id === id)!.read = true;
              resolve(undefined);
            }),
        ),
    );
    const opening = store.getState().openPanel();
    await vi.waitFor(() => expect(api.markRead).toHaveBeenCalledWith("unread"));

    expect(store.getState().letters.find((l) => l.id === "unread")?.read).toBe(
      true,
    );
    expect(store.getState().summary).toEqual(summary());
    answer();
    await opening;
    await settle();
    expect(store.getState().summary).toEqual(summary());
  });

  it("says when the letters could not be read", async () => {
    const { store, api } = setup();
    api.letters.mockRejectedValueOnce(new Error("down"));
    await store.getState().openPanel();
    expect(store.getState().lettersStatus).toBe("unreachable");
  });

  it("selecting another letter marks it read", async () => {
    const other = letter({ id: "other", read: false, sentAt: T1 });
    const { store, api } = setup({
      letters: [letter({ id: "first" }), other],
    });
    await store.getState().openPanel();
    await store.getState().select("other");
    expect(api.markRead).toHaveBeenLastCalledWith("other");
    expect(store.getState().selectedId).toBe("other");
    expect(store.getState().summary).toEqual(summary());
  });

  it("the next opening clears the last notice", async () => {
    const { store, api } = setup({ letters: [letter({ id: "dust" })] });
    api.markRead.mockRejectedValueOnce(
      new ApiError({
        code: "LETTER_EXPIRED",
        status: 400,
        detail: "expired",
        errors: [],
      }),
    );
    await store.getState().openPanel();
    await settle();
    store.getState().closePanel();
    await store.getState().openPanel();
    expect(store.getState().notice).toBeNull();
  });
});

describe("mailbox store: Take (R39, A5)", () => {
  const refusal = (code: string, status = 400) =>
    new ApiError({ code, status, detail: code, errors: [] });

  const held = letter({
    id: "held",
    read: false,
    claimState: "unclaimed",
    enclosures: [
      { kind: "item", quantity: 1, item: snapshot("t", "Blade") },
      { kind: "item", quantity: 3, item: snapshot("p", "Draught") },
      { kind: "gold", gold: 50 },
    ],
  });

  async function opened() {
    const ctx = setup({ letters: [held] });
    await ctx.store.getState().openPanel();
    return ctx;
  }

  it("claims the letter: Taking… while in flight, then taken, read and out of the counts", async () => {
    const { store, api } = await opened();
    let answer!: (v: ClaimedLetter) => void;
    api.claim.mockImplementationOnce(
      () => new Promise<ClaimedLetter>((resolve) => (answer = resolve)),
    );

    const taking = store.getState().take("held");
    expect(store.getState().taking).toBe("held");
    answer({
      letterId: "held",
      claimState: "claimed",
      itemIds: ["i"],
      gold: 50,
    });
    await taking;

    expect(api.claim).toHaveBeenCalledTimes(1);
    expect(api.claim).toHaveBeenCalledWith("held");
    expect(store.getState().taking).toBeNull();
    expect(store.getState().letters[0]).toMatchObject({
      read: true,
      claimState: "claimed",
    });
    expect(store.getState().summary).toEqual(summary());
    expect(store.getState().warning).toBeNull();
  });

  it("never sends twice from one panel: a second press while in flight does nothing", async () => {
    const { store, api } = await opened();
    const first = store.getState().take("held");
    await store.getState().take("held");
    await first;
    expect(api.claim).toHaveBeenCalledTimes(1);
  });

  it("does not claim a letter with nothing left to take", async () => {
    const { store, api } = setup({
      letters: [letter({ id: "plain", read: true })],
    });
    await store.getState().openPanel();
    await store.getState().take("plain");
    expect(api.claim).not.toHaveBeenCalled();
  });

  it("a full stash warns with the letter's slot count and keeps the letter untaken", async () => {
    const { store, api } = await opened();
    api.claim.mockRejectedValueOnce(refusal("STASH_FULL"));
    await store.getState().take("held");

    expect(store.getState().warning).toEqual({
      letterId: "held",
      text: expect.stringContaining("4"),
    });
    expect(store.getState().letters[0].claimState).toBe("unclaimed");
    expect(store.getState().taking).toBeNull();
    expect(store.getState().summary).toEqual(
      summary({ unclaimedCount: 1, waitingCount: 1 }),
    );
  });

  it("a letter that expired stays in the list, marked expired, with no crumbled line nor warning (LETTER_EXPIRED, L17)", async () => {
    const { store, api, state } = setup({ letters: [held] });
    await store.getState().enterTown();
    await store.getState().openPanel();
    // the server's clock has passed its expiry, the client's has not: it now counts nowhere
    state.letters[0].expiresAt = PAST;
    state.summary = summary();
    expect(store.getState().summary?.waitingCount).toBe(1);
    api.claim.mockRejectedValueOnce(refusal("LETTER_EXPIRED"));
    api.summary.mockClear();
    await store.getState().take("held");
    await settle();

    expect(store.getState().letters.map((l) => l.id)).toEqual(["held"]);
    expect(store.getState().letters[0].claimState).toBe("unclaimed");
    expect(store.getState().expiredByAnswer).toEqual(["held"]);
    expect(store.getState().selectedId).toBe("held");
    expect(store.getState().notice).toBeNull();
    expect(store.getState().warning).toBeNull();
    expect(store.getState().taking).toBeNull();
    expect(api.summary).toHaveBeenCalledTimes(1);
    expect(store.getState().summary).toEqual(summary());
  });

  it("sends nothing for an expired letter's held Take, by the clock or by an answer (L15)", async () => {
    const { store, api } = setup({
      letters: [{ ...held, id: "lapsed", expiresAt: PAST }, held],
    });
    await store.getState().openPanel();
    await store.getState().take("lapsed");
    expect(api.claim).not.toHaveBeenCalled();

    api.claim.mockRejectedValueOnce(refusal("LETTER_EXPIRED"));
    await store.getState().take("held");
    await store.getState().take("held");
    expect(api.claim).toHaveBeenCalledTimes(1);
  });

  it("a letter already taken elsewhere is shown taken (LETTER_ALREADY_CLAIMED)", async () => {
    const { store, api, state } = await opened();
    Object.assign(state.letters[0], { read: true, claimState: "claimed" });
    api.claim.mockRejectedValueOnce(refusal("LETTER_ALREADY_CLAIMED"));
    await store.getState().take("held");

    expect(store.getState().letters[0].claimState).toBe("claimed");
    expect(store.getState().summary).toEqual(summary());
    expect(store.getState().warning).toBeNull();
  });

  it("any other failure, here the network, says the seal would not break and keeps the button", async () => {
    const { store, api } = await opened();
    api.claim.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.getState().take("held");

    expect(store.getState().warning).toEqual({
      letterId: "held",
      text: SEAL_WOULD_NOT_BREAK,
    });
    expect(store.getState().letters[0].claimState).toBe("unclaimed");
    expect(store.getState().taking).toBeNull();
  });
});

describe("mailbox store: expired letters (§Change: Delete letters L15–L17)", () => {
  const refusal = (code: string) =>
    new ApiError({ code, status: 400, detail: code, errors: [] });

  it("opening the panel skips an expired unread letter for the first unread (L16)", async () => {
    const { store } = setup({
      letters: [
        letter({ id: "newest", read: true, sentAt: T2 }),
        letter({ id: "lapsed", sentAt: T2, expiresAt: PAST }),
        letter({ id: "unread", sentAt: T1 }),
      ],
    });
    await store.getState().openPanel();
    expect(store.getState().selectedId).toBe("unread");
  });

  it("opening an expired unread letter marks it read but lowers no count; the summary is confirmed after (L16)", async () => {
    const lapsed = letter({ id: "lapsed", expiresAt: PAST });
    // the server's summary already leaves the expired letter out; the other letter still waits
    const { store, api, state } = setup({
      start: summary({ unreadCount: 1, waitingCount: 1 }),
      letters: [letter({ id: "live", read: true }), lapsed],
    });
    await store.getState().enterTown();
    await store.getState().openPanel();
    expect(store.getState().selectedId).toBe("live");

    let answer!: () => void;
    api.markRead.mockImplementationOnce(
      (id) =>
        new Promise<undefined>(
          (resolve) =>
            (answer = () => {
              state.letters.find((l) => l.id === id)!.read = true;
              resolve(undefined);
            }),
        ),
    );
    api.summary.mockClear();
    const selecting = store.getState().select("lapsed");
    expect(api.markRead).toHaveBeenCalledWith("lapsed");
    expect(store.getState().letters[1].read).toBe(true);
    expect(store.getState().summary).toEqual(
      summary({ unreadCount: 1, waitingCount: 1 }),
    );
    answer();
    await selecting;
    await settle();
    expect(api.summary).toHaveBeenCalledTimes(1);
  });

  it("opening the panel on nothing but expired letters opens the newest (L16)", async () => {
    const { store } = setup({
      letters: [
        letter({ id: "newest", expiresAt: PAST, sentAt: T2 }),
        letter({ id: "older", expiresAt: PAST, sentAt: T1 }),
      ],
    });
    await store.getState().openPanel();
    expect(store.getState().selectedId).toBe("newest");
  });

  it("a mark read answered LETTER_EXPIRED still crumbles the letter out of the list (L17)", async () => {
    const { store, api, state } = setup({ letters: [letter({ id: "dust" })] });
    await store.getState().enterTown();
    // an unread broadcast with no state row, expired by the server's clock: it leaves the mailbox
    api.markRead.mockImplementationOnce(async () => {
      state.letters = [];
      throw refusal("LETTER_EXPIRED");
    });
    await store.getState().openPanel();
    await settle();

    expect(store.getState().letters).toEqual([]);
    expect(store.getState().selectedId).toBeNull();
    expect(store.getState().notice).toBe(LETTER_CRUMBLED);
    expect(store.getState().summary).toEqual(summary());
  });

  it("a mark read answered LETTER_EXPIRED for a letter already expired here moves no count: it counted nowhere", async () => {
    const { store, api } = setup({
      start: summary({ unreadCount: 1, waitingCount: 1 }),
      letters: [
        letter({ id: "live", read: true }),
        letter({ id: "dust", expiresAt: PAST }),
      ],
    });
    await store.getState().openPanel();
    let refuse!: () => void;
    api.markRead.mockImplementationOnce(
      () =>
        new Promise<undefined>(
          (_resolve, reject) =>
            (refuse = () => reject(refusal("LETTER_EXPIRED"))),
        ),
    );
    const selecting = store.getState().select("dust");
    refuse();
    await selecting;

    expect(store.getState().letters.map((l) => l.id)).toEqual(["live"]);
    expect(store.getState().notice).toBe(LETTER_CRUMBLED);
    expect(store.getState().summary).toEqual(
      summary({ unreadCount: 1, waitingCount: 1 }),
    );
  });

  it("leaving the town forgets which letters a Take found expired", async () => {
    const { store } = setup();
    store.setState({ expiredByAnswer: ["a"] });
    store.getState().leaveTown();
    expect(store.getState().expiredByAnswer).toEqual([]);
  });
});

describe("mailbox store: the seal and the list converge on the server (D12)", () => {
  const refusal = (code: string) =>
    new ApiError({ code, status: 400, detail: code, errors: [] });
  const gold = (over: Partial<Letter> = {}) =>
    letter({
      read: true,
      claimState: "unclaimed",
      enclosures: [{ kind: "gold", gold: 5 }],
      ...over,
    });

  /** The next summary fetch waits until the test answers it, with what the server held then. */
  function holdNextSummary(
    api: ReturnType<typeof fakeApi>["api"],
    state: ReturnType<typeof fakeApi>["state"],
  ) {
    let answer!: (s: MailboxSummary) => void;
    api.summary.mockImplementationOnce(
      () => new Promise<MailboxSummary>((resolve) => (answer = resolve)),
    );
    const then = counted(state.letters);
    return () => answer(then);
  }

  it("a summary already in flight when a letter is read does not undo the read", async () => {
    const { store, api, state } = setup({
      letters: [
        letter({ id: "a", sentAt: T2 }),
        letter({ id: "b", sentAt: T1 }),
      ],
    });
    await store.getState().enterTown();
    await store.getState().openPanel();
    await settle();

    const late = holdNextSummary(api, state);
    const arrival = store.getState().arrived();
    await store.getState().select("b");
    late();
    await arrival;
    await settle();

    expect(store.getState().summary).toEqual(counted(state.letters));
    expect(store.getState().summary?.waitingCount).toBe(0);
  });

  it("a summary already in flight when a letter crumbles does not count it again", async () => {
    const { store, api, state } = setup({
      letters: [
        letter({ id: "a", sentAt: T2 }),
        letter({ id: "dust", sentAt: T1 }),
      ],
    });
    await store.getState().enterTown();
    await store.getState().openPanel();
    await settle();

    const late = holdNextSummary(api, state);
    const arrival = store.getState().arrived();
    state.letters = state.letters.filter((l) => l.id !== "dust");
    api.markRead.mockRejectedValueOnce(refusal("LETTER_EXPIRED"));
    await store.getState().select("dust");
    late();
    await arrival;
    await settle();

    expect(store.getState().letters.map((l) => l.id)).toEqual(["a"]);
    expect(store.getState().summary).toEqual(counted(state.letters));
  });

  it("taking a letter another tab already took leaves the seal lit for the letter still waiting", async () => {
    const { store, state } = setup({
      letters: [
        gold({ id: "held", sentAt: T2 }),
        gold({ id: "other", sentAt: T1 }),
      ],
    });
    await store.getState().enterTown();
    await store.getState().openPanel();
    // the other tab takes it, and this tab's next summary already counts that
    Object.assign(state.letters[0], { claimState: "claimed" });
    await store.getState().arrived();
    expect(store.getState().summary?.waitingCount).toBe(1);

    await store.getState().take("held");
    await settle();

    expect(store.getState().letters[0].claimState).toBe("claimed");
    expect(store.getState().summary).toEqual(counted(state.letters));
    expect(store.getState().summary?.waitingCount).toBe(1);
  });

  it("a read the server refused leaves the letter unread in the list, as the seal counts it", async () => {
    const { store, api, state } = setup({ letters: [letter({ id: "a" })] });
    api.markRead.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.getState().enterTown();
    await store.getState().openPanel();
    await settle();

    expect(store.getState().selectedId).toBe("a");
    expect(store.getState().letters[0].read).toBe(false);
    expect(store.getState().summary?.unreadCount).toBe(1);

    // opening it again tries the read again, and this time it holds
    await store.getState().select("a");
    await settle();
    expect(api.markRead).toHaveBeenCalledTimes(2);
    expect(store.getState().letters[0].read).toBe(true);
    expect(store.getState().summary).toEqual(counted(state.letters));
  });

  it("a Take that timed out after the server took the letter settles the seal on the server's count", async () => {
    const { store, api, state } = setup({ letters: [gold({ id: "held" })] });
    await store.getState().enterTown();
    await store.getState().openPanel();
    expect(store.getState().summary?.waitingCount).toBe(1);

    // the gateway's deadline answers 503 just after notification committed the claim
    api.claim.mockImplementationOnce(async () => {
      Object.assign(state.letters[0], { claimState: "claimed" });
      throw new ApiError({
        code: "SERVICE_UNAVAILABLE",
        status: 503,
        detail: "deadline exceeded",
        errors: [],
      });
    });
    await store.getState().take("held");
    await settle();

    expect(store.getState().warning).toEqual({
      letterId: "held",
      text: SEAL_WOULD_NOT_BREAK,
    });
    expect(store.getState().summary).toEqual(counted(state.letters));
    expect(store.getState().summary?.waitingCount).toBe(0);
  });

  it("an opening the player closed applies nothing once its letters arrive", async () => {
    const { store, api, state } = setup({ letters: [letter({ id: "a" })] });
    let answer!: () => void;
    api.letters.mockImplementationOnce(() => {
      const listed = state.letters.map((l) => ({ ...l }));
      return new Promise<Letter[]>(
        (resolve) => (answer = () => resolve(listed)),
      );
    });
    const opening = store.getState().openPanel();
    store.getState().closePanel();
    answer();
    await opening;

    expect(store.getState().letters).toEqual([]);
    expect(api.markRead).not.toHaveBeenCalled();
  });

  it("says a letter crumbled only when it is the one open", async () => {
    const { store, api, state } = setup({
      letters: [
        letter({ id: "first", read: true, sentAt: T2 }),
        letter({ id: "dust", sentAt: T1 }),
        letter({ id: "other", read: true, sentAt: T1 }),
      ],
    });
    // the first unread is "dust": hold its read until another letter is open
    let refuse!: () => void;
    api.markRead.mockImplementationOnce(
      () =>
        new Promise<undefined>(
          (_resolve, reject) =>
            (refuse = () => reject(refusal("LETTER_EXPIRED"))),
        ),
    );
    const opening = store.getState().openPanel();
    await vi.waitFor(() => expect(api.markRead).toHaveBeenCalledWith("dust"));
    await store.getState().select("other");
    state.letters = state.letters.filter((l) => l.id !== "dust");
    refuse();
    await opening;

    expect(store.getState().letters.map((l) => l.id)).toEqual([
      "first",
      "other",
    ]);
    expect(store.getState().selectedId).toBe("other");
    expect(store.getState().notice).toBeNull();
  });
});

describe("mailbox store: leaving the town forgets the mailbox (R44)", () => {
  it("drops a summary still in flight: it neither records last-seen nor shows", async () => {
    const storage = memoryStorage({ [lastSeenKey(ME)]: T1 });
    const { store, api } = setup({
      start: summary({ waitingCount: 1, newestLetterAt: T2 }),
      storage,
    });
    let answer!: (s: MailboxSummary) => void;
    api.summary.mockImplementationOnce(
      () => new Promise<MailboxSummary>((resolve) => (answer = resolve)),
    );
    const entry = store.getState().enterTown();
    store.getState().leaveTown();
    answer(summary({ waitingCount: 1, newestLetterAt: T2 }));
    await entry;

    expect(store.getState().summary).toBeNull();
    expect(storage.getItem(lastSeenKey(ME))).toBe(T1);
    expect(store.getState().pulses).toBe(0);

    // the next entry still pulses for the letter
    await store.getState().enterTown();
    expect(store.getState().pulses).toBe(1);
  });

  it("forgets the summary and the letters, so the next account never sees this one's", async () => {
    const { store } = setup({ letters: [letter({ id: "a" })] });
    await store.getState().enterTown();
    await store.getState().openPanel();
    expect(store.getState().summary).not.toBeNull();

    store.getState().leaveTown();
    expect(store.getState().summary).toBeNull();
    expect(store.getState().letters).toEqual([]);
    expect(store.getState().selectedId).toBeNull();
  });
});

describe("mailbox store: a Take that carries gold (FS-7TGZ3 §C R9)", () => {
  const goldLetter = letter({
    id: "gift",
    claimState: "unclaimed",
    enclosures: [{ kind: "gold", gold: 100 }],
  });
  const refusal = (code: string) =>
    new ApiError({ code, status: 400, detail: code, errors: [] });

  async function opened(letters: Letter[]) {
    const ctx = setup({ letters });
    await ctx.store.getState().openPanel();
    return ctx;
  }

  it("should count a taken letter with a gold enclosure", async () => {
    const { store } = await opened([goldLetter]);
    await store.getState().take("gift");
    expect(store.getState().goldTaken).toBe(1);
  });

  it("should count a gold letter another tab already took: its gold is in the wallet too", async () => {
    const { store, api } = await opened([goldLetter]);
    api.claim.mockRejectedValueOnce(refusal("LETTER_ALREADY_CLAIMED"));
    await store.getState().take("gift");
    expect(store.getState().goldTaken).toBe(1);
  });

  it("should not count a refused Take", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, api } = await opened([goldLetter]);
    api.claim.mockRejectedValueOnce(refusal("STASH_FULL"));
    await store.getState().take("gift");
    expect(store.getState().goldTaken).toBe(0);
  });
});

// FS-1GZGD §Change: Delete letters L19–L22. I-1GZGD-16: the open letter's Delete, against a faked
// gateway whose delete takes the letter out of the server's mailbox.
describe("mailbox store: Delete (§Change: Delete letters L19–L22)", () => {
  const refusal = (code: string, status = 400) =>
    new ApiError({ code, status, detail: code, errors: [] });
  const gold = [{ kind: "gold" as const, gold: 50 }];
  /** Three read letters, newest first: the panel opens on "a". */
  const three = () => [
    letter({ id: "a", read: true }),
    letter({ id: "b", read: true, sentAt: T1 }),
    letter({ id: "c", read: true, sentAt: T1 }),
  ];

  async function opened(letters: Letter[], selected?: string) {
    const ctx = setup({ letters });
    await ctx.store.getState().enterTown();
    await ctx.store.getState().openPanel();
    if (selected) await ctx.store.getState().select(selected);
    ctx.api.summary.mockClear();
    return ctx;
  }

  it("deletes the open letter at once, then opens the next older and confirms the count once", async () => {
    const { store, api } = await opened(three(), "b");
    await store.getState().delete("b");
    await settle();

    expect(api.delete).toHaveBeenCalledTimes(1);
    expect(api.delete).toHaveBeenCalledWith("b");
    expect(store.getState().letters.map((l) => l.id)).toEqual(["a", "c"]);
    expect(store.getState().selectedId).toBe("c");
    expect(store.getState().deleting).toBeNull();
    expect(store.getState().warning).toBeNull();
    expect(api.summary).toHaveBeenCalledTimes(1);
  });

  it("opens the one before it when the oldest is deleted", async () => {
    const { store } = await opened(three(), "c");
    await store.getState().delete("c");
    expect(store.getState().selectedId).toBe("b");
  });

  it("leaves the empty mailbox once the last letter is deleted", async () => {
    const { store } = await opened([letter({ id: "a", read: true })]);
    await store.getState().delete("a");
    await settle();
    expect(store.getState().letters).toEqual([]);
    expect(store.getState().selectedId).toBeNull();
    expect(store.getState().lettersStatus).toBe("ready");
    expect(store.getState().notice).toBeNull();
  });

  it("opening the next letter marks it read, and that read's fetch is the one confirmation", async () => {
    const { store, api, state } = await opened([
      letter({ id: "a", read: true }),
      letter({ id: "b", sentAt: T1 }),
    ]);
    // "b" is unread, so the panel opened on it: go back to "a" without reading "b"
    store.setState({ selectedId: "a" });
    store.setState({
      letters: store
        .getState()
        .letters.map((l) => (l.id === "b" ? { ...l, read: false } : l)),
    });
    state.letters[1].read = false;
    await store.getState().delete("a");
    await settle();

    expect(store.getState().selectedId).toBe("b");
    expect(api.markRead).toHaveBeenLastCalledWith("b");
    expect(store.getState().letters[0].read).toBe(true);
    expect(api.summary).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["succeeds", () => undefined],
    ["fails", () => new Error("down")],
    ["answers LETTER_EXPIRED", () => refusal("LETTER_EXPIRED")],
  ])(
    "the one confirmation is asked for after the next letter's mark read answers, when it %s",
    async (_name, failure) => {
      const { store, api } = await opened([
        letter({ id: "a", read: true }),
        letter({ id: "b", read: true, sentAt: T1 }),
      ]);
      store.setState({
        letters: store
          .getState()
          .letters.map((l) => (l.id === "b" ? { ...l, read: false } : l)),
      });
      let answer!: () => void;
      api.markRead.mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            answer = () => {
              const err = failure();
              if (err) reject(err);
              else resolve();
            };
          }),
      );
      const deleting = store.getState().delete("a");
      await settle();

      expect(api.markRead).toHaveBeenLastCalledWith("b");
      expect(api.summary).not.toHaveBeenCalled();
      answer();
      await deleting;
      await settle();
      expect(api.summary).toHaveBeenCalledTimes(1);
    },
  );

  it("a letter already gone (404) is handled as deleted (L21)", async () => {
    const { store, api, state } = await opened(three(), "a");
    state.letters = state.letters.filter((l) => l.id !== "a");
    await store.getState().delete("a");
    await settle();

    expect(api.delete).toHaveBeenCalledWith("a");
    expect(store.getState().letters.map((l) => l.id)).toEqual(["b", "c"]);
    expect(store.getState().selectedId).toBe("b");
    expect(store.getState().warning).toBeNull();
    expect(api.summary).toHaveBeenCalledTimes(1);
  });

  it("drops the seal at once by what the deleted letter still counted, then takes the server's", async () => {
    const { store, api } = await opened([letter({ id: "a", read: true })]);
    // the server still counts "a" unread (another tab), the local copy says so too
    store.setState({
      letters: [letter({ id: "a" })],
      summary: summary({ unreadCount: 1, waitingCount: 1 }),
    });
    let answer!: () => void;
    api.delete.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const deleting = store.getState().delete("a");
    expect(store.getState().summary).toEqual(
      summary({ unreadCount: 1, waitingCount: 1 }),
    );
    answer();
    await deleting;
    expect(store.getState().summary).toEqual(summary());
  });

  it("a faint Delete (enclosures wait) sends nothing and hints to take them first", async () => {
    const { store, api } = await opened([
      letter({
        id: "held",
        read: true,
        claimState: "unclaimed",
        enclosures: gold,
      }),
    ]);
    await store.getState().delete("held");

    expect(api.delete).not.toHaveBeenCalled();
    expect(store.getState().warning).toEqual({
      letterId: "held",
      text: TAKE_ENCLOSED_FIRST,
    });
    expect(store.getState().letters).toHaveLength(1);
    expect(api.summary).not.toHaveBeenCalled();
  });

  it("deletes a taken letter, and an expired one with its enclosures untaken", async () => {
    const { store, api } = await opened([
      letter({
        id: "taken",
        read: true,
        claimState: "claimed",
        enclosures: gold,
      }),
      letter({
        id: "lapsed",
        read: true,
        claimState: "unclaimed",
        enclosures: gold,
        expiresAt: PAST,
      }),
    ]);
    await store.getState().delete("taken");
    await store.getState().delete("lapsed");
    expect(api.delete).toHaveBeenCalledTimes(2);
    expect(store.getState().letters).toEqual([]);
  });

  it.each([
    [
      "LETTER_HAS_ENCLOSURES: the server's clock judged it not expired",
      refusal("LETTER_HAS_ENCLOSURES"),
      TAKE_ENCLOSED_FIRST,
    ],
    [
      "LETTER_CLAIM_IN_PROGRESS",
      refusal("LETTER_CLAIM_IN_PROGRESS"),
      DELETE_FAILED,
    ],
    ["503", refusal("SERVICE_UNAVAILABLE", 503), DELETE_FAILED],
    ["the network", new TypeError("Failed to fetch"), DELETE_FAILED],
  ])(
    "%s keeps the letter open with its warning, and confirms the count",
    async (_name, err, text) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { store, api } = await opened(three(), "b");
      api.delete.mockRejectedValueOnce(err);
      await store.getState().delete("b");
      await settle();

      expect(store.getState().letters.map((l) => l.id)).toEqual([
        "a",
        "b",
        "c",
      ]);
      expect(store.getState().selectedId).toBe("b");
      expect(store.getState().warning).toEqual({ letterId: "b", text });
      expect(store.getState().deleting).toBeNull();
      expect(api.summary).toHaveBeenCalledTimes(1);
    },
  );

  it("runs one delete at a time, and holds Take while it is in flight", async () => {
    const held = letter({
      id: "held",
      read: true,
      claimState: "unclaimed",
      enclosures: gold,
      sentAt: T1,
    });
    const { store, api } = await opened(
      [letter({ id: "a", read: true }), held],
      "a",
    );
    let answer!: () => void;
    api.delete.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const first = store.getState().delete("a");
    expect(store.getState().deleting).toBe("a");
    await store.getState().delete("a");
    await store.getState().take("held");
    expect(api.delete).toHaveBeenCalledTimes(1);
    expect(api.claim).not.toHaveBeenCalled();

    answer();
    await first;
    expect(store.getState().deleting).toBeNull();
  });

  it("sends no delete while a Take is in flight", async () => {
    const held = letter({
      id: "held",
      read: true,
      claimState: "unclaimed",
      enclosures: gold,
    });
    const { store, api } = await opened([
      held,
      letter({ id: "b", read: true, sentAt: T1 }),
    ]);
    let answer!: (v: ClaimedLetter) => void;
    api.claim.mockImplementationOnce(
      () => new Promise<ClaimedLetter>((resolve) => (answer = resolve)),
    );
    const taking = store.getState().take("held");
    await store.getState().delete("b");
    expect(api.delete).not.toHaveBeenCalled();
    answer({ letterId: "held", claimState: "claimed", itemIds: [], gold: 50 });
    await taking;
  });

  it("a letter deleted while another is open leaves the list and the open one stays", async () => {
    const { store, api } = await opened(three(), "a");
    let answer!: () => void;
    api.delete.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const deleting = store.getState().delete("a");
    await store.getState().select("c");
    answer();
    await deleting;
    expect(store.getState().letters.map((l) => l.id)).toEqual(["b", "c"]);
    expect(store.getState().selectedId).toBe("c");
  });

  it("a delete answered after the panel closed opens no letter and reads none", async () => {
    const { store, api } = await opened(three(), "a");
    let answer!: () => void;
    api.delete.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const deleting = store.getState().delete("a");
    store.getState().closePanel();
    api.markRead.mockClear();
    answer();
    await deleting;
    expect(store.getState().letters.map((l) => l.id)).toEqual(["b", "c"]);
    expect(api.markRead).not.toHaveBeenCalled();
  });

  it("selecting another letter clears a delete's warning", async () => {
    const { store } = await opened([
      letter({
        id: "held",
        read: true,
        claimState: "unclaimed",
        enclosures: gold,
      }),
      letter({ id: "b", read: true, sentAt: T1 }),
    ]);
    await store.getState().delete("held");
    expect(store.getState().warning).not.toBeNull();
    await store.getState().select("b");
    expect(store.getState().warning).toBeNull();
  });
});
