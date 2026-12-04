import { describe, expect, it, vi } from "vitest";
import type { MessageError } from "@/utils/class/SocketManager";
import {
  RESET_PASSIVE_TREE,
  RESET_WAIT_MS,
  passiveResetCommands,
  type ResetHeard,
  type ResetSocket,
} from "./passiveResetCommands";

// FS-8RZ51 § Change: A reset at the Confessor, U10, U33–U35 (I-8RZ51-29): the Confessor's reset as
// its own command, as the tree's spend is: one reset id per price card, one send per press, and the
// server's refusal claimed and read for whether a retry is the same reset.

function fakeSocket() {
  const sent: [string, unknown][] = [];
  const refusals = new Map<string, (info: MessageError) => void>();
  const socket: ResetSocket = {
    sendMessage: (action, payload) => void sent.push([action, payload]),
    onError: (action, callback) => void refusals.set(action, callback),
  };
  /** The last reset id sent: what a refusal answers unless the test says another. */
  const lastSent = () => (sent.at(-1)?.[1] as { reset_id?: string } | undefined)?.reset_id ?? "";
  const refuse = (message: string, reason?: string, resetId = lastSent()) =>
    refusals.get(RESET_PASSIVE_TREE)!({
      action: RESET_PASSIVE_TREE,
      error: message,
      message,
      reason,
      payload: { message, reason, reset_id: resetId },
    });
  return { socket, sent, refusals, refuse };
}

/** A clock the test runs by hand: each wait set, and whether it was called off. */
function fakeLater() {
  const waits: { ms: number; fire: () => void; cancelled: boolean }[] = [];
  const later = (ms: number, fire: () => void) => {
    const wait = { ms, fire, cancelled: false };
    waits.push(wait);
    return () => void (wait.cancelled = true);
  };
  return { later, waits };
}

/** The commands over fakes, ids minted in order, every outcome heard. */
function commands() {
  const { socket, sent, refusals, refuse } = fakeSocket();
  const { later, waits } = fakeLater();
  let n = 0;
  const reset = passiveResetCommands(socket, { mint: () => `id-${++n}`, later });
  const heard: ResetHeard[] = [];
  reset.listen((h) => void heard.push(h));
  return { reset, sent, refusals, refuse, waits, heard };
}

const RANKS = { "warrior.r1": 1 };

describe("passiveResetCommands (FS-8RZ51 § Change: A reset at the Confessor)", () => {
  it("should send one reset_passive_tree with the card's reset id and the price it shows (U34)", () => {
    const { reset, sent } = commands();
    reset.offer(0);
    expect(reset.confirm()).toBe(true);
    expect(sent).toEqual([[RESET_PASSIVE_TREE, { reset_id: "id-1", price: 0 }]]);
  });

  it("should send nothing on a second press while the first waits (U34; Edge States: double Yes)", () => {
    const { reset, sent } = commands();
    reset.offer(0);
    reset.confirm();
    expect(reset.canConfirm()).toBe(false);
    expect(reset.confirm()).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("should send nothing with no price card open", () => {
    const { reset, sent } = commands();
    expect(reset.canConfirm()).toBe(false);
    expect(reset.confirm()).toBe(false);
    reset.offer(0);
    reset.withdraw();
    expect(reset.confirm()).toBe(false);
    expect(sent).toEqual([]);
  });

  it("should mint a new reset id each time the price card opens (U10, U33)", () => {
    const { reset, sent } = commands();
    reset.offer(0);
    reset.withdraw();
    reset.offer(0);
    reset.confirm();
    expect(sent).toEqual([[RESET_PASSIVE_TREE, { reset_id: "id-2", price: 0 }]]);
  });

  it("should claim every refusal and hand on the server's words (U35)", () => {
    const { reset, refusals, refuse, heard } = commands();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect([...refusals.keys()]).toEqual([RESET_PASSIVE_TREE]);
    reset.offer(0);
    reset.confirm();
    refuse("Nothing to unlearn.", "nothing_held");
    expect(heard).toEqual([{ kind: "refused", words: "Nothing to unlearn." }]);
    warn.mockRestore();
  });

  it.each(["failed", "purse_unanswered", "queued", "not_in_town"])(
    "should let a %s refusal's retry re-send the same reset id (U17, U34)",
    (reason) => {
      const { reset, sent, refuse } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(5);
      reset.confirm();
      refuse("Could not reset. Try again.", reason);
      expect(reset.canConfirm()).toBe(true);
      expect(reset.confirm()).toBe(true);
      expect(sent).toEqual([
        [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 5 }],
        [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 5 }],
      ]);
      vi.restoreAllMocks();
    },
  );

  it.each(["nothing_held", "price_changed", "not_enough_gold", "refunded", undefined])(
    "should keep [Yes] held after a %s refusal, and a reopened card mint afresh (U34)",
    (reason) => {
      const { reset, sent, refuse } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(0);
      reset.confirm();
      refuse("No.", reason);
      expect(reset.canConfirm()).toBe(false);
      expect(reset.confirm()).toBe(false);
      reset.withdraw();
      reset.offer(0);
      expect(reset.confirm()).toBe(true);
      expect(sent.map(([, p]) => (p as { reset_id: string }).reset_id)).toEqual(["id-1", "id-2"]);
      vi.restoreAllMocks();
    },
  );

  it("should end the wait on a state whose ranks are empty, and on no other (U34)", () => {
    const { reset } = commands();
    reset.offer(0);
    expect(reset.seen({})).toBe(false);
    reset.confirm();
    expect(reset.seen(RANKS)).toBe(false);
    expect(reset.seen(undefined)).toBe(false);
    expect(reset.seen({})).toBe(true);
    // the wait is over: a later empty state is no news
    expect(reset.seen({})).toBe(false);
  });

  it("should call the 10 s wait off when the state answers first", () => {
    const { reset, waits, heard } = commands();
    reset.offer(0);
    reset.confirm();
    expect(waits.map((w) => w.ms)).toEqual([RESET_WAIT_MS]);
    expect(RESET_WAIT_MS).toBe(10_000);
    reset.seen({});
    expect(waits[0].cancelled).toBe(true);
    expect(heard).toEqual([]);
  });

  it("should give the wait up after 10 s with neither, dropping the card's reset id (U34)", () => {
    const { reset, waits, heard, sent } = commands();
    reset.offer(0);
    reset.confirm();
    waits[0].fire();
    expect(heard).toEqual([{ kind: "lapsed" }]);
    expect(reset.offered()).toBeUndefined();
    expect(reset.confirm()).toBe(false);
    expect(reset.seen({})).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("should still hear the answer to a reset sent before its card closed, as an older card's", () => {
    const { reset, refuse, heard } = commands();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    reset.offer(0);
    reset.confirm();
    reset.withdraw();
    expect(reset.offered()).toBeUndefined();
    refuse("Leave the queue to reset.", "queued");
    expect(heard).toEqual([{ kind: "older", words: "Leave the queue to reset." }]);
    vi.restoreAllMocks();
  });

  // Review fix round 1: a refusal is matched to the reset id it answers, never to the card up now.
  describe("a refusal matched to the reset id it answers", () => {
    it.each(["failed", "not_enough_gold"])(
      "should hear an older card's %s refusal as the older card's: the reopened card's [Yes] released, not redrawn",
      (reason) => {
        const { reset, sent, refuse, waits, heard } = commands();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        reset.offer(0);
        reset.confirm();
        // [No], and his price card again: a new id, [Yes] held while id-1 waits
        reset.withdraw();
        reset.offer(0);
        expect(reset.canConfirm()).toBe(false);

        refuse("Old words.", reason, "id-1");

        expect(heard).toEqual([{ kind: "older", words: "Old words." }]);
        expect(waits[0].cancelled).toBe(true);
        expect(reset.offered()).toBe(0);
        expect(reset.canConfirm()).toBe(true);
        expect(reset.confirm()).toBe(true);
        expect(sent.map(([, p]) => (p as { reset_id: string }).reset_id)).toEqual(["id-1", "id-2"]);
        vi.restoreAllMocks();
      },
    );

    it.each([
      ["failed", "not_enough_gold", false],
      ["not_enough_gold", "failed", true],
    ])(
      "should let a late %s refusal of an older card neither enable nor hold a card whose own send was refused %s",
      (oldReason, ownReason, canRetry) => {
        const { reset, sent, refuse, waits, heard } = commands();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        reset.offer(0);
        reset.confirm();
        reset.withdraw();
        reset.offer(0);
        // id-1's 10 s pass unanswered; the reopened card sends its own id
        waits[0].fire();
        reset.confirm();
        refuse("Own words.", ownReason, "id-2");
        expect(reset.canConfirm()).toBe(canRetry);

        refuse("Old words.", oldReason, "id-1");

        expect(reset.canConfirm()).toBe(canRetry);
        expect(heard.at(-1)).toEqual({ kind: "older", words: "Old words." });
        expect(heard.filter((h) => h.kind === "refused")).toEqual([{ kind: "refused", words: "Own words." }]);
        expect(sent.map(([, p]) => (p as { reset_id: string }).reset_id)).toEqual(["id-1", "id-2"]);
        vi.restoreAllMocks();
      },
    );

    it("should never end the open card's wait on an older card's refusal", () => {
      const { reset, refuse, waits, heard } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(0);
      reset.confirm();
      reset.withdraw();
      reset.offer(0);
      waits[0].fire();
      reset.confirm();

      refuse("Old words.", "failed", "id-1");

      expect(waits[1].cancelled).toBe(false);
      expect(reset.canConfirm()).toBe(false);
      expect(heard.at(-1)).toEqual({ kind: "older", words: "Old words." });
      refuse("Own words.", "failed", "id-2");
      expect(heard.at(-1)).toEqual({ kind: "refused", words: "Own words." });
      expect(waits[1].cancelled).toBe(true);
      vi.restoreAllMocks();
    });

    it("should hear a refusal with an empty reset id as nobody's card: the wait stands", () => {
      const { reset, refuse, waits, heard } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(0);
      reset.confirm();

      refuse("Could not reset. Try again.", "failed", "");

      expect(heard).toEqual([{ kind: "older", words: "Could not reset. Try again." }]);
      expect(waits[0].cancelled).toBe(false);
      expect(reset.canConfirm()).toBe(false);
      vi.restoreAllMocks();
    });
  });

  it("should let an older card's 10 s lapse neither close the reopened card nor drop its id (U34)", () => {
    const { reset, sent, waits, heard } = commands();
    reset.offer(0);
    reset.confirm();
    reset.withdraw();
    reset.offer(5);

    waits[0].fire();

    expect(heard).toEqual([{ kind: "older" }]);
    expect(reset.offered()).toBe(5);
    expect(reset.canConfirm()).toBe(true);
    expect(reset.confirm()).toBe(true);
    expect(sent).toEqual([
      [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 0 }],
      [RESET_PASSIVE_TREE, { reset_id: "id-2", price: 5 }],
    ]);
  });

  it("should hold a reopened card's [Yes] while the last card's reset still waits", () => {
    const { reset } = commands();
    reset.offer(0);
    reset.confirm();
    reset.withdraw();
    reset.offer(0);
    expect(reset.canConfirm()).toBe(false);
    expect(reset.seen({})).toBe(true);
    expect(reset.canConfirm()).toBe(true);
  });

  it("should say the open card's price, and nothing once it closes", () => {
    const { reset } = commands();
    expect(reset.offered()).toBeUndefined();
    reset.offer(40);
    expect(reset.offered()).toBe(40);
    reset.withdraw();
    expect(reset.offered()).toBeUndefined();
  });

  // FS-8RZ51 § Change: Reset price by points spent, P14, P15 (I-8RZ51-34): the price is above 0 now, and
  // a card keeps the one it opened at with its reset id.
  describe("at a price above 0 (§ Change: Reset price by points spent, P14, P15)", () => {
    it("should send the price the card opened at with its reset id (P14)", () => {
      const { reset, sent } = commands();
      reset.offer(12);
      expect(reset.confirm()).toBe(true);
      expect(sent).toEqual([[RESET_PASSIVE_TREE, { reset_id: "id-1", price: 12 }]]);
    });

    it("should send a reopened card's own price under its own reset id (P15)", () => {
      const { reset, sent, refuse } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(12);
      reset.confirm();
      refuse("The price has changed.", "price_changed");
      reset.withdraw();
      reset.offer(13);
      expect(reset.confirm()).toBe(true);
      expect(sent).toEqual([
        [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 12 }],
        [RESET_PASSIVE_TREE, { reset_id: "id-2", price: 13 }],
      ]);
      vi.restoreAllMocks();
    });

    it("should re-send the same id and the same price after a failed refusal, whatever states pass meanwhile (P15)", () => {
      const { reset, sent, refuse } = commands();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      reset.offer(12);
      reset.confirm();
      // a point spent under the open card: the state still holds ranks, so the wait stands
      expect(reset.seen({ ...RANKS, "warrior.r2": 1 })).toBe(false);
      refuse("Could not reset. Try again.", "failed");
      expect(reset.offered()).toBe(12);
      expect(reset.confirm()).toBe(true);
      expect(sent).toEqual([
        [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 12 }],
        [RESET_PASSIVE_TREE, { reset_id: "id-1", price: 12 }],
      ]);
      vi.restoreAllMocks();
    });
  });

  it("should forget the card and the wait when the scene is left", () => {
    const { reset, waits } = commands();
    reset.offer(0);
    reset.confirm();
    reset.forget();
    expect(waits[0].cancelled).toBe(true);
    expect(reset.offered()).toBeUndefined();
    expect(reset.seen({})).toBe(false);
  });
});
