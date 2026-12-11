import { describe, expect, it, vi } from "vitest";
import type { QuestListPayload, QuestRewardedPayload } from "@/assets/types/client";
import type { Notice, World, WorldReport } from "./uiBridge";
import {
  createQuestNoticeChannel,
  isQuestRewarded,
  progressNotice,
  questNoticeLook,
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

describe("rewardedNotice (FS-VHYYH R57, story 16)", () => {
  it("should show a done turn-in's gold, experience and items, named from the golden", () => {
    expect(rewardedNotice(rewarded())).toEqual({
      kind: "rewarded",
      text: "Thin the Dead turned in: 150 gold, 300 experience, Superior Heal Potion.",
      received: true,
    });
  });

  // owner, 2026-12-11, at the browser check: the quest complete banner shows as the reward is taken
  it("should name the quest, the banner's words, for the turn-in itself alone, never for owed rewards paid at a seat", () => {
    expect(rewardedNotice(rewarded({ at_turn_in: true }))?.quest).toBe("Thin the Dead");
    expect(rewardedNotice(rewarded({ at_turn_in: true, state: "paying_out", given: { gold: 0, experience: 0, items: [] } }))?.quest).toBe("Thin the Dead");
    expect(rewardedNotice(rewarded({ at_turn_in: false }))?.quest).toBeUndefined();
    expect(rewardedNotice(rewarded())?.quest).toBeUndefined();
  });

  // owner, 2026-12-11, at the quests browser check: the reward's coins sound only when something came to hand
  it("should say something came to hand only when this step gave gold, experience or a named item", () => {
    const nothing = { gold: 0, experience: 0, items: [] };
    expect(rewardedNotice(rewarded({ given: { ...nothing, gold: 1 } }))?.received).toBe(true);
    expect(rewardedNotice(rewarded({ given: { ...nothing, experience: 1 } }))?.received).toBe(true);
    expect(rewardedNotice(rewarded({ state: "paying_out", given: nothing }))?.received).toBe(false);
    expect(rewardedNotice(rewarded({ given: nothing, mailed: { gold: 50 } }))?.received).toBe(false);
    expect(rewardedNotice(rewarded({ given: { ...nothing, items: [{ template_id: "not-in-the-golden", quantity: 1 }] } }))?.received).toBe(false);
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
