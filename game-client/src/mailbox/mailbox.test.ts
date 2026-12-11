import { describe, expect, it } from "vitest";
import { itemView } from "@/items/itemView";
import {
  afterRead,
  daysLeft,
  EXPIRED_LABEL,
  expiryLine,
  initialLetter,
  isExpired,
  isNewerLetter,
  letterDetail,
  letterRow,
  relativeTime,
  sealState,
  sentDate,
  SEAL_WOULD_NOT_BREAK,
  TAKE_LABEL,
  TAKING_LABEL,
  afterTake,
  takeOutcome,
  takeView,
  withoutLetter,
  type ItemSnapshot,
  type Letter,
  type MailboxSummary,
} from "./mailbox";

// FS-1GZGD §Requirements R35–R38, R40; D12, D14; S8. I-1GZGD-6: the mailbox presenter, apart from
// any canvas.

const NOW = Date.parse("2026-11-04T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(ms).toISOString();

const summary = (over: Partial<MailboxSummary> = {}): MailboxSummary => ({
  unreadCount: 0,
  unclaimedCount: 0,
  waitingCount: 0,
  ...over,
});

const sword: ItemSnapshot = {
  templateId: "t-sword",
  name: "Barrow Blade",
  itemType: "weapon",
  weaponType: "sword",
  rarity: "normal",
  attackPower: 12,
  itemLevel: 10,
  requiredLevel: 8,
  affixes: [],
};

const unique: ItemSnapshot = {
  templateId: "t-ring",
  name: "Signet of the Drowned King",
  itemType: "ring",
  rarity: "fabled",
  itemLevel: 40,
  requiredLevel: 30,
  affixes: [
    { stat: "strength", tier: 0, value: 7 },
    { stat: "max_health", tier: 0, value: 25 },
  ],
  uniqueEffectText: "Water parts before you.",
};

const letter = (over: Partial<Letter> = {}): Letter => ({
  id: "l-1",
  title: "A word from the Wardens",
  body: "Rest well.",
  sender: "official",
  sentAt: at(NOW - HOUR),
  expiresAt: at(NOW + 20 * DAY),
  read: false,
  claimState: "none",
  enclosures: [],
  ...over,
});

describe("sealState (R35, D12)", () => {
  it.each([
    ["nothing waiting", summary(), { lit: false, count: 0 }],
    [
      "two waiting",
      summary({ waitingCount: 2, unreadCount: 1, unclaimedCount: 1 }),
      { lit: true, count: 2 },
    ],
  ])("%s", (_name, given, want) => {
    expect(sealState(given)).toEqual(want);
  });
});

describe("isNewerLetter: the pulse rule (R35)", () => {
  const seen = at(NOW - DAY);
  it.each([
    ["a newer letter pulses", at(NOW), seen, true],
    ["the same letter does not", seen, seen, false],
    ["nothing seen before records without pulsing", at(NOW), null, false],
    [
      "an unreadable last-seen value records without pulsing",
      at(NOW),
      "not a time",
      false,
    ],
  ])("%s", (_name, newest, lastSeen, want) => {
    expect(isNewerLetter(newest, lastSeen)).toBe(want);
  });

  it("compares instants, not strings", () => {
    expect(
      isNewerLetter("2026-11-04T12:00:00.5Z", "2026-11-04T12:00:00Z"),
    ).toBe(true);
    expect(
      isNewerLetter("2026-11-04T13:00:00+01:00", "2026-11-04T12:00:00Z"),
    ).toBe(false);
  });
});

describe("initialLetter (R38)", () => {
  it("selects the first unread letter", () => {
    const letters = [
      letter({ id: "newest", read: true }),
      letter({ id: "unread", read: false }),
      letter({ id: "older-unread", read: false }),
    ];
    expect(initialLetter(letters, NOW)).toBe("unread");
  });

  it("selects the newest when all are read", () => {
    expect(
      initialLetter(
        [letter({ id: "a", read: true }), letter({ id: "b", read: true })],
        NOW,
      ),
    ).toBe("a");
  });
});

describe("afterRead: the seal lowers at once (R38)", () => {
  it("drops the unread and waiting counts for a letter with nothing to take", () => {
    const before = summary({ unreadCount: 2, waitingCount: 2 });
    expect(afterRead(before, letter(), NOW)).toEqual(
      summary({ unreadCount: 1, waitingCount: 1 }),
    );
  });

  it("keeps a letter with untaken enclosures waiting", () => {
    const before = summary({
      unreadCount: 1,
      unclaimedCount: 1,
      waitingCount: 1,
    });
    const held = letter({
      claimState: "unclaimed",
      enclosures: [{ kind: "gold", gold: 50 }],
    });
    expect(afterRead(before, held, NOW)).toEqual(
      summary({ unreadCount: 0, unclaimedCount: 1, waitingCount: 1 }),
    );
  });
});

describe("withoutLetter: a letter that crumbled leaves the counts", () => {
  it("drops every count the letter was in", () => {
    const before = summary({
      unreadCount: 1,
      unclaimedCount: 1,
      waitingCount: 1,
    });
    const gone = letter({
      read: false,
      claimState: "claiming",
      enclosures: [{ kind: "gold", gold: 5 }],
    });
    expect(withoutLetter(before, gone)).toEqual(summary());
  });
});

describe("the copy (R36, R40)", () => {
  it.each([
    [NOW - 20 * 1000, "just now"],
    [NOW - 3 * HOUR, "3h ago"],
    [NOW + 60 * 1000, "just now"],
  ])("relative time of %s", (sent, want) => {
    expect(relativeTime(at(sent), NOW)).toBe(want);
  });

  it.each([
    [20 * DAY, 20, "20 days left", false],
    [3 * DAY, 3, "3 days left", true],
    [HOUR, 1, "1 day left", true],
  ])("days until expiry for %s ms", (left, days, text, warning) => {
    expect(daysLeft(at(NOW + left), NOW)).toBe(days);
    expect(expiryLine(days)).toEqual({ text, warning });
  });
});

describe("letterRow (R36)", () => {
  it("draws an unread letter bright with its seal dot, and its glyph lit while untaken", () => {
    const row = letterRow(
      letter({
        claimState: "unclaimed",
        enclosures: [{ kind: "gold", gold: 10 }],
      }),
      NOW,
    );
    expect(row).toMatchObject({
      id: "l-1",
      title: "A word from the Wardens",
      time: "1h ago",
      unread: true,
      glyph: "lit",
    });
  });

  it("draws a read letter dim, its glyph dim once taken and absent without enclosures", () => {
    const taken = letterRow(
      letter({
        read: true,
        claimState: "claimed",
        enclosures: [{ kind: "gold", gold: 10 }],
      }),
      NOW,
    );
    expect(taken).toMatchObject({ unread: false, glyph: "dim" });
    expect(letterRow(letter({ read: true }), NOW).glyph).toBe("none");
  });
});

describe("letterDetail (R36, R37, S8)", () => {
  it("shows the title, sender, sent date, days left and body", () => {
    const detail = letterDetail(
      letter({ sender: "system", expiresAt: at(NOW + 2 * DAY) }),
      NOW,
    );
    expect(detail.title).toBe("A word from the Wardens");
    expect(detail.sender).toBe("The Spire");
    expect(detail.sent).toBe(sentDate(at(NOW - HOUR)));
    expect(detail.expiry).toEqual({ text: "2 days left", warning: true });
    expect(detail.body).toBe("Rest well.");
  });

  it("builds the item tip from the snapshot, a copied unique's affixes and effect included", () => {
    const [ring] = letterDetail(
      letter({
        claimState: "unclaimed",
        enclosures: [{ kind: "item", quantity: 1, item: unique }],
      }),
      NOW,
    ).enclosed;
    if (ring.kind !== "item") throw new Error("not an item");
    const view = itemView(ring.item);
    expect(view.name).toBe("Signet of the Drowned King");
    expect(view.rarity?.label).toMatch(/fabled/i);
    expect(view.lines.affixes).toHaveLength(2);
    expect(view.lines.uniqueEffect).toBe("Water parts before you.");
    expect(view.lines.itemLevel).toMatch(/40/);
  });

  it("marks whether the enclosures are still to be taken, the seam the Take button reads", () => {
    const held = { kind: "gold" as const, gold: 1 };
    expect(
      letterDetail(letter({ claimState: "unclaimed", enclosures: [held] }), NOW)
        .untaken,
    ).toBe(true);
    expect(
      letterDetail(letter({ claimState: "claiming", enclosures: [held] }), NOW)
        .untaken,
    ).toBe(true);
    expect(
      letterDetail(letter({ claimState: "claimed", enclosures: [held] }), NOW)
        .untaken,
    ).toBe(false);
    expect(letterDetail(letter(), NOW).untaken).toBe(false);
  });
});

describe("takeOutcome: what a refused Take shows (R39)", () => {
  const stacked = letter({
    claimState: "unclaimed",
    enclosures: [
      { kind: "item", quantity: 1, item: sword },
      { kind: "item", quantity: 3, item: unique },
      { kind: "gold", gold: 40 },
    ],
  });

  it("a full stash asks for the letter's slot count, the sum of its item quantities, and keeps the button", () => {
    expect(takeOutcome("STASH_FULL", stacked)).toEqual({
      kind: "refused",
      warning: "Your stash needs 4 free slots",
    });
  });

  it("shows a letter already taken as taken, and an expired one expired, not crumbled (L17)", () => {
    expect(takeOutcome("LETTER_ALREADY_CLAIMED", stacked)).toEqual({
      kind: "taken",
    });
    expect(takeOutcome("LETTER_EXPIRED", stacked)).toEqual({
      kind: "expired",
    });
  });

  it.each(["LETTER_CLAIM_IN_PROGRESS", undefined])(
    "any other failure (%s) says the seal would not break and keeps the button",
    (code) => {
      expect(takeOutcome(code, stacked)).toEqual({
        kind: "refused",
        warning: SEAL_WOULD_NOT_BREAK,
      });
    },
  );
});

describe("afterTake: the seal lowers at once (R39)", () => {
  it("drops the unread count too for a letter taken before it was read: taking reads it", () => {
    const before = summary({
      unreadCount: 1,
      unclaimedCount: 1,
      waitingCount: 1,
    });
    const held = letter({
      read: false,
      claimState: "claiming",
      enclosures: [{ kind: "gold", gold: 5 }],
    });
    expect(afterTake(before, held)).toEqual(summary());
  });
});

describe("takeView: the Take button and the Taken stamp (R39, A5)", () => {
  const detail = (claimState: Letter["claimState"], enclosed = true) =>
    letterDetail(
      letter({
        claimState,
        enclosures: enclosed ? [{ kind: "gold", gold: 5 }] : [],
      }),
      NOW,
    );

  it("offers Take on untaken enclosures, a claim in progress included", () => {
    for (const state of ["unclaimed", "claiming"] as const)
      expect(takeView(detail(state), null, null)).toEqual({
        button: { label: TAKE_LABEL, enabled: true },
        stamp: false,
        warning: null,
      });
  });

  it("says Taking… and cannot be pressed while the take is in flight", () => {
    const open = detail("unclaimed");
    expect(takeView(open, open.id, null)).toEqual({
      button: { label: TAKING_LABEL, enabled: false },
      stamp: false,
      warning: null,
    });
  });

  it("says Take but cannot be pressed while another letter's take is in flight (one take per panel)", () => {
    expect(takeView(detail("unclaimed"), "another-letter", null)).toEqual({
      button: { label: TAKE_LABEL, enabled: false },
      stamp: false,
      warning: null,
    });
  });

  it("stamps a taken letter and shows no button", () => {
    expect(takeView(detail("claimed"), null, null)).toEqual({
      button: null,
      stamp: true,
      warning: null,
    });
  });
});

// FS-1GZGD §Change: Delete letters L15–L17. I-1GZGD-15: an expired letter stays in the list, grey,
// "Expired", its Take held; it counts nowhere.
describe("expired letters (§Change: Delete letters L15–L17)", () => {
  const gold = [{ kind: "gold" as const, gold: 5 }];
  const lapsed = (over: Partial<Letter> = {}) =>
    letter({ expiresAt: at(NOW - HOUR), ...over });

  describe("isExpired: one rule, the client's now or a Take's answer (L15)", () => {
    it.each([
      ["expires later", at(NOW + 1), false],
      ["expires at now", at(NOW), true],
      ["expired before now", at(NOW - 1), true],
      ["an unreadable time is left to the server", "not a time", false],
    ])("%s", (_name, expiresAt, want) => {
      expect(isExpired(letter({ expiresAt }), NOW)).toBe(want);
    });

    it("counts a letter whose Take answered LETTER_EXPIRED expired, whatever the clock says", () => {
      const live = letter({ id: "l-9" });
      expect(isExpired(live, NOW, ["l-9"])).toBe(true);
      expect(isExpired(live, NOW, ["another"])).toBe(false);
    });
  });

  it("draws an expired row grey with Expired in place of its time, no seal dot, its glyph dim", () => {
    expect(
      letterRow(lapsed({ claimState: "unclaimed", enclosures: gold }), NOW),
    ).toMatchObject({
      time: EXPIRED_LABEL,
      unread: false,
      expired: true,
      glyph: "dim",
    });
    expect(letterRow(lapsed(), NOW)).toMatchObject({
      expired: true,
      glyph: "none",
    });
    expect(letterRow(letter(), NOW).expired).toBe(false);
  });

  it("draws a row expired by a Take's answer the same way", () => {
    expect(
      letterRow(
        letter({ read: true, claimState: "unclaimed", enclosures: gold }),
        NOW,
        ["l-1"],
      ),
    ).toMatchObject({ time: EXPIRED_LABEL, expired: true, glyph: "dim" });
  });

  it("the open letter's days-left line reads Expired, out of the warning tone", () => {
    expect(expiryLine(0, true)).toEqual({
      text: EXPIRED_LABEL,
      warning: false,
    });
    const detail = letterDetail(lapsed(), NOW);
    expect(detail.expired).toBe(true);
    expect(detail.expiry).toEqual({ text: "Expired", warning: false });
    expect(letterDetail(letter(), NOW, ["l-1"]).expiry.text).toBe(
      EXPIRED_LABEL,
    );
    expect(letterDetail(letter(), NOW).expired).toBe(false);
  });

  it("still lists every enclosure of an expired letter, untaken", () => {
    const detail = letterDetail(
      lapsed({ claimState: "unclaimed", enclosures: gold }),
      NOW,
    );
    expect(detail.enclosed).toHaveLength(1);
    expect(detail.untaken).toBe(true);
  });

  it("holds Take on an expired letter with untaken enclosures: drawn, not pressable", () => {
    for (const claimState of ["unclaimed", "claiming"] as const)
      expect(
        takeView(
          letterDetail(lapsed({ claimState, enclosures: gold }), NOW),
          null,
          null,
        ),
      ).toEqual({
        button: { label: TAKE_LABEL, enabled: false },
        stamp: false,
        warning: null,
      });
  });

  it("keeps the Taken stamp and no Take on an expired letter already taken", () => {
    expect(
      takeView(
        letterDetail(lapsed({ claimState: "claimed", enclosures: gold }), NOW),
        null,
        null,
      ),
    ).toEqual({ button: null, stamp: true, warning: null });
  });

  it("opening the panel skips expired letters for the first unread, else opens the newest (L16)", () => {
    expect(
      initialLetter(
        [
          letter({ id: "newest", read: true }),
          lapsed({ id: "expired-unread" }),
          letter({ id: "unread" }),
        ],
        NOW,
      ),
    ).toBe("unread");
    expect(
      initialLetter(
        [letter({ id: "newest", read: true }), letter({ id: "answered" })],
        NOW,
        ["answered"],
      ),
    ).toBe("newest");
    expect(
      initialLetter([lapsed({ id: "only" }), lapsed({ id: "older" })], NOW),
    ).toBe("only");
  });

  it("reading an expired unread letter lowers no count: it counted nowhere (L16)", () => {
    const before = summary({ unreadCount: 1, waitingCount: 1 });
    expect(afterRead(before, lapsed(), NOW)).toBe(before);
    expect(afterRead(before, letter(), NOW, ["l-1"])).toBe(before);
  });
});
