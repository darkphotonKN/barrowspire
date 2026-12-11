import { describe, expect, it, vi } from "vitest";
import type { QuestListPayload, QuestRewardedPayload } from "@/assets/types/client";
import type { Notice, World, WorldReport } from "./uiBridge";
import { fixtureDefinitions } from "@/data/questItems.fixture";
import { hearQuestReady } from "./questReadyChime";
import {
  createQuestNoticeChannel,
  isQuestRewarded,
  progressNotice,
  questNoticeLook,
  receivedNotice,
  rewardedNotice,
  sayQuestNotices,
} from "./questNotices";

// FS-VHYYH R57 (stories 5, 16): a notice line when an objective advances, when a quest becomes ready to
// turn in, and for what a turn-in gave; each world's notice look.

const before = (over: Partial<QuestListPayload> = {}): Pick<QuestListPayload, "held"> => ({
  held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }],
  ...over,
});

const rewarded = (over: Partial<QuestRewardedPayload> = {}): QuestRewardedPayload => ({
  quest_id: "thin_the_dead",
  state: "done",
  given: {
    gold: 150,
    experience: 300,
    items: [{ template_id: "aa900000-0000-0000-0000-000000000003", quantity: 1 }],
  },
  ...over,
});

describe("progressNotice (FS-VHYYH R57)", () => {
  it("should show the objective's label and its new progress as n / count", () => {
    const notice = progressNotice(before(), { quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" });
    expect(notice).toEqual({ kind: "progress", text: "Spire monsters put down: 4 / 15" });
  });

  it("should show one ready line carrying the met count, not a second progress line, for the message that meets the last objective", () => {
    const notice = progressNotice(
      before({ held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [14] }] }),
      { quest_id: "thin_the_dead", objective: 0, progress: 15, state: "ready_to_turn_in" },
    );
    // no quest named: the banner is the turn-in's now (owner, 2026-12-11)
    expect(notice).toEqual({
      kind: "ready",
      text: "Spire monsters put down: 15 / 15. Thin the Dead is ready to turn in.",
    });
  });

  it("should say nothing for a quest not held, an objective it lacks, or a quest without a definition", () => {
    const msg = { objective: 0, progress: 4, state: "in_progress" as const };
    expect(progressNotice(before({ held: [] }), { ...msg, quest_id: "thin_the_dead" })).toBeNull();
    expect(progressNotice(before(), { ...msg, quest_id: "thin_the_dead", objective: 1 })).toBeNull();
    expect(
      progressNotice(before({ held: [{ quest_id: "gone_quest", state: "in_progress", progress: [0] }] }), { ...msg, quest_id: "gone_quest" }),
    ).toBeNull();
  });

  it("should say nothing for a count that did not advance", () => {
    expect(progressNotice(before(), { quest_id: "thin_the_dead", objective: 0, progress: 3, state: "in_progress" })).toBeNull();
  });

  it("should say nothing again for a quest that was already ready", () => {
    const ready = before({ held: [{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] }] });
    expect(progressNotice(ready, { quest_id: "thin_the_dead", objective: 0, progress: 15, state: "ready_to_turn_in" })).toBeNull();
  });
});

describe("the quest item notices (FS-JSMBB R23-R26)", () => {
  const list = (held: QuestListPayload["held"]): QuestListPayload => ({ held, available: [], cap: 20 });
  const letter = { quest_id: "fixture_letter", state: "in_progress" as const, progress: [0, 0] };

  it("should say what the player received on the quest list answering their own accept (R23)", () => {
    const answer = receivedNotice({ held: [], accepting: "fixture_letter" }, list([letter]), fixtureDefinitions);
    expect(answer).toEqual({ kind: "progress", text: "Received: Sealed Letter." });
  });

  it("should say nothing of items on a list at a seat or a reconnect, nor for a quest with no delivery item", () => {
    // a seat or reconnect: no accept waited on, whether the store was empty or held it already
    expect(receivedNotice({ held: [], accepting: null }, list([letter]), fixtureDefinitions)).toBeNull();
    expect(receivedNotice({ held: [letter], accepting: "fixture_letter" }, list([letter]), fixtureDefinitions)).toBeNull();
    // the accept waited on is not in this list yet
    expect(receivedNotice({ held: [], accepting: "fixture_letter" }, list([]), fixtureDefinitions)).toBeNull();
    // a collected item starts at none; a quest without items, or void
    const hides = { quest_id: "fixture_hides", state: "in_progress" as const, progress: [0, 0] };
    expect(receivedNotice({ held: [], accepting: "fixture_hides" }, list([hides]), fixtureDefinitions)).toBeNull();
    const bell = { quest_id: "the_bell_at_night", state: "in_progress" as const, progress: [0] };
    expect(receivedNotice({ held: [], accepting: "the_bell_at_night" }, list([bell]), fixtureDefinitions)).toBeNull();
    expect(receivedNotice({ held: [], accepting: "fixture_letter" }, list([letter]))).toBeNull();
  });

  it("should name a collecting objective's advance by its item: \"Boar Hide: 3 / 5\" (R24)", () => {
    const held = { held: [{ quest_id: "fixture_hides", state: "in_progress" as const, progress: [2, 0] }] };
    expect(progressNotice(held, { quest_id: "fixture_hides", objective: 0, progress: 3, state: "in_progress" }, fixtureDefinitions)).toEqual({
      kind: "progress",
      text: "Boar Hide: 3 / 5",
    });
  });

  it("should say the item handed over when its delivering objective is met (R25)", () => {
    const held = { held: [letter] };
    expect(progressNotice(held, { quest_id: "fixture_letter", objective: 0, progress: 1, state: "in_progress" }, fixtureDefinitions)).toEqual({
      kind: "progress",
      text: "Sealed Letter handed over.",
    });
  });

  it("should join the handed-over line with the ready line when the delivery makes the quest ready (R25)", () => {
    const held = { held: [{ quest_id: "fixture_parcel", state: "in_progress" as const, progress: [0] }] };
    expect(progressNotice(held, { quest_id: "fixture_parcel", objective: 0, progress: 1, state: "ready_to_turn_in" }, fixtureDefinitions)).toEqual({
      kind: "ready",
      text: "Herb Parcel handed over. The Herb Parcel is ready to turn in.",
    });
  });

  it("should play no sound for a quest item's line, and the ready cue for the ready line still (R26)", () => {
    const channel = createQuestNoticeChannel();
    const play = vi.fn();
    hearQuestReady({ world: { world: "hub" } as WorldReport, play }, channel);
    const say = (before: { held: QuestListPayload["held"] }, msg: Parameters<typeof progressNotice>[1]) =>
      channel.say(progressNotice(before, msg, fixtureDefinitions));
    channel.say(receivedNotice({ held: [], accepting: "fixture_letter" }, list([letter]), fixtureDefinitions));
    say({ held: [letter] }, { quest_id: "fixture_letter", objective: 0, progress: 1, state: "in_progress" });
    say({ held: [{ quest_id: "fixture_hides", state: "in_progress", progress: [2, 0] }] }, { quest_id: "fixture_hides", objective: 0, progress: 3, state: "in_progress" });
    expect(play).not.toHaveBeenCalled();
    say({ held: [{ quest_id: "fixture_parcel", state: "in_progress", progress: [0] }] }, { quest_id: "fixture_parcel", objective: 0, progress: 1, state: "ready_to_turn_in" });
    expect(play).toHaveBeenCalledTimes(1);
  });
});

describe("rewardedNotice (FS-VHYYH R57, story 16)", () => {
  it("should show a done turn-in's gold, experience and items, named from the golden", () => {
    expect(rewardedNotice(rewarded())).toEqual({
      kind: "rewarded",
      text: "Thin the Dead turned in: 150 gold, 300 experience, Superior Heal Potion.",
    });
  });

  // owner, 2026-12-11, at the browser check: the quest complete banner shows as the reward is taken
  it("should name the quest, the banner's words, for the turn-in itself alone, never for owed rewards paid at a seat", () => {
    expect(rewardedNotice(rewarded({ at_turn_in: true }))?.quest).toBe("Thin the Dead");
    expect(rewardedNotice(rewarded({ at_turn_in: true, state: "paying_out", given: { gold: 0, experience: 0, items: [] } }))?.quest).toBe("Thin the Dead");
    expect(rewardedNotice(rewarded({ at_turn_in: false }))?.quest).toBeUndefined();
    expect(rewardedNotice(rewarded())?.quest).toBeUndefined();
  });

  it("should show an item's quantity past one", () => {
    const given = { gold: 0, experience: 0, items: [{ template_id: "aa900000-0000-0000-0000-000000000003", quantity: 2 }] };
    expect(rewardedNotice(rewarded({ given }))?.text).toBe("Thin the Dead turned in: Superior Heal Potion x2.");
  });

  it("should say the rest is on its way for a turn-in paying out", () => {
    const given = { gold: 0, experience: 0, items: [{ template_id: "aa900000-0000-0000-0000-000000000003", quantity: 1 }] };
    expect(rewardedNotice(rewarded({ state: "paying_out", given }))?.text).toBe(
      "Thin the Dead turned in: Superior Heal Potion. The rest is on its way.",
    );
  });

  it("should say the rewards are on their way for a turn-in paying out that gave nothing yet", () => {
    const given = { gold: 0, experience: 0, items: [] };
    expect(rewardedNotice(rewarded({ state: "paying_out", given }))?.text).toBe("Thin the Dead turned in. Its rewards are on their way.");
  });

  it("should say the gold was sent to the mailbox, after what was given (ADR-0124)", () => {
    const given = { gold: 0, experience: 300, items: [] };
    expect(rewardedNotice(rewarded({ given, mailed: { gold: 150 } }))?.text).toBe(
      "Thin the Dead turned in: 300 experience. 150 gold was sent to your mailbox.",
    );
  });

  it("should say only the mailed gold when nothing else was given", () => {
    const given = { gold: 0, experience: 0, items: [] };
    expect(rewardedNotice(rewarded({ given, mailed: { gold: 50 } }))?.text).toBe(
      "Thin the Dead turned in. 50 gold was sent to your mailbox.",
    );
  });

  it("should say the mailed gold and that the rest is on its way for a turn-in still paying out", () => {
    const given = { gold: 0, experience: 0, items: [] };
    expect(rewardedNotice(rewarded({ state: "paying_out", given, mailed: { gold: 150 } }))?.text).toBe(
      "Thin the Dead turned in. 150 gold was sent to your mailbox. The rest is on its way.",
    );
  });

  it("should say nothing of the mailbox when no gold was mailed", () => {
    expect(rewardedNotice(rewarded({ mailed: { gold: 0 } }))?.text).toBe(
      "Thin the Dead turned in: 150 gold, 300 experience, Superior Heal Potion.",
    );
  });

  it("should leave out an item the golden does not name, and say nothing for a quest without a definition", () => {
    const given = { gold: 150, experience: 0, items: [{ template_id: "not-in-the-golden", quantity: 1 }] };
    expect(rewardedNotice(rewarded({ given }))?.text).toBe("Thin the Dead turned in: 150 gold.");
    expect(rewardedNotice(rewarded({ quest_id: "gone_quest" }))).toBeNull();
  });
});

describe("isQuestRewarded (FS-VHYYH R47)", () => {
  it("should take a well-formed quest_rewarded", () => {
    expect(isQuestRewarded(rewarded())).toBe(true);
    expect(isQuestRewarded(rewarded({ state: "paying_out", given: { gold: 0, experience: 0, items: [] } }))).toBe(true);
    expect(isQuestRewarded(rewarded({ mailed: { gold: 150 } }))).toBe(true);
  });

  it.each([
    ["no quest id", { ...rewarded(), quest_id: 7 }],
    ["a state not done or paying out", { ...rewarded(), state: "ready_to_turn_in" }],
    ["no given", { ...rewarded(), given: null }],
    ["a gold that is not a count", { ...rewarded(), given: { gold: "150", experience: 0, items: [] } }],
    ["items not a list", { ...rewarded(), given: { gold: 0, experience: 0, items: null } }],
    ["an item without a template", { ...rewarded(), given: { gold: 0, experience: 0, items: [{ quantity: 1 }] } }],
    ["a mailed that is not an object", { ...rewarded(), mailed: 150 }],
    ["a mailed gold that is not a count", { ...rewarded(), mailed: { gold: -1 } }],
    ["an at_turn_in that is not a boolean", { ...rewarded(), at_turn_in: "yes" }],
  ])("should drop one with %s", (_why, payload) => {
    expect(isQuestRewarded(payload)).toBe(false);
  });
});

describe("questNoticeLook (FS-VHYYH R57: one look in every world, owner 2026-12-11)", () => {
  it("should be the town's line in the hub and the field's in a field", () => {
    expect(questNoticeLook("hub")).toEqual({ world: "hub" });
    expect(questNoticeLook("field")).toEqual({ world: "field" });
  });

  it("should be the same line in a run, never the run's coloured notification", () => {
    expect(questNoticeLook("run")).toEqual({ world: "run", line: true });
  });
});

describe("sayQuestNotices (FS-VHYYH R57: notices in the hub, a field and a run)", () => {
  const bridgeIn = (world: World | null) => {
    const said: Notice[] = [];
    const bridge = {
      world: world ? ({ world } as WorldReport) : null,
      notice: (n: Notice) => void said.push(n),
    };
    return { bridge, said };
  };

  it.each(["hub", "field", "run"] as const)("should say a quest notice in the %s with that world's look", (world) => {
    const channel = createQuestNoticeChannel();
    const { bridge, said } = bridgeIn(world);
    sayQuestNotices(bridge, channel);

    channel.say({ kind: "ready", text: "Thin the Dead is ready to turn in." });

    expect(said).toEqual([{ text: "Thin the Dead is ready to turn in.", look: questNoticeLook(world) }]);
  });

  it("should say nothing while no world is reported, nor after it is stopped", () => {
    const channel = createQuestNoticeChannel();
    const { bridge, said } = bridgeIn(null);
    const stop = sayQuestNotices(bridge, channel);
    channel.say({ kind: "progress", text: "Spire monsters put down: 4 / 15" });
    expect(said).toEqual([]);

    bridge.world = { world: "hub" } as WorldReport;
    stop();
    channel.say({ kind: "progress", text: "Spire monsters put down: 5 / 15" });
    expect(said).toEqual([]);
  });

  it("should drop a null notice on the channel", () => {
    const channel = createQuestNoticeChannel();
    const heard = vi.fn();
    channel.listen(heard);
    channel.say(null);
    expect(heard).not.toHaveBeenCalled();
  });
});
