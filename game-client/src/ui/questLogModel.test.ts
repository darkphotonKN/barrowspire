import { describe, expect, it } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import type { QuestCommandRefusal } from "@/stores/questStore";
import { fixtureDefinitions } from "@/data/questItems.fixture";
import { ASH, CAIRN, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import {
  NO_QUESTS,
  PAYING_MARK,
  PAYING_OUT,
  READY_MARK,
  TRACK_FULL,
  listPage,
  questLogView,
  readyLine,
  rewardLine,
  type QuestLogSource,
} from "./questLogModel";

// FS-VHYYH §G R49, R50 (I-VHYYH-13): what the quest log shows, read from the store and the golden; the list
// of titles and the chosen quest beside it (R49, owner 2026-12-11).

const source = (held: HeldQuestPayload[], over: Partial<QuestLogSource> = {}): QuestLogSource => ({
  held,
  available: [],
  cap: 20,
  refusal: null,
  ...over,
});

describe("questLogView (FS-VHYYH R49)", () => {
  it("should show each held quest by name with its description, objectives as n / count, and its rewards with item names", () => {
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }]));
    const [entry] = view.entries;
    expect(entry.name).toBe("Thin the Dead");
    expect(entry.description).toContain("The Spire's halls are thick with the dead");
    expect(entry.objectives).toEqual([{ label: "Spire monsters put down", progress: "3 / 15", met: false }]);
    expect(entry.rewards).toBe("Rewards: 150 gold · Superior Heal Potion");
    expect(entry.status).toBeNull();
    expect(entry.abandonable).toBe(true);
  });

  // owner, 2026-12-11, at the browser check: every stage has words in the log, added as it is reached
  it("should add each met quest step's objective note under the description, in order, as it is met", () => {
    const rope = (progress: number[], state: HeldQuestPayload["state"] = "in_progress") =>
      questLogView(source([{ quest_id: "who_held_the_rope", state, progress }])).entries[0].notes;
    const pilgrim = expect.stringContaining("The Pilgrim saw");
    const confessor = expect.stringContaining("The Confessor's book");
    const floor = expect.stringContaining("No sign of Maren");
    expect(rope([0, 0, 0])).toEqual([]);
    expect(rope([1, 0, 0])).toEqual([pilgrim]);
    expect(rope([1, 1, 5])).toEqual([pilgrim, confessor]);
    expect(rope([1, 1, 8], "ready_to_turn_in")).toEqual([pilgrim, confessor, floor]);
    expect(rope([1, 1, 8], "paying_out")).toEqual([pilgrim, confessor, floor]);
  });

  it("should add a counted objective's note only once its count is met", () => {
    const thin = (progress: number) => questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [progress] }])).entries[0].notes;
    expect(thin(14)).toEqual([]);
    expect(thin(15)).toEqual([expect.stringContaining("Fifteen of them put down")]);
  });

  it("should mark a quest ready to turn in and name its turn-in NPC as the town knows him", () => {
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] }]));
    expect(view.entries[0].status).toBe(readyLine("the Elder"));
    expect(view.entries[0].status).toBe("Ready to turn in. Return to the Elder.");
    expect(view.entries[0].objectives[0]).toEqual({ label: "Spire monsters put down", progress: "15 / 15", met: true });
    expect(view.entries[0].abandonable).toBe(true);
  });

  it("should say a paying-out quest's rewards are on their way, with no controls", () => {
    const view = questLogView(source([{ quest_id: "the_first_stair", state: "paying_out", progress: [1] }]));
    expect(view.entries[0].status).toBe(PAYING_OUT);
    expect(view.entries[0].abandonable).toBe(false);
  });

  it("should show held / cap, a void quest taking no slot (R9)", () => {
    const view = questLogView(
      source([
        { quest_id: "thin_the_dead", state: "in_progress", progress: [0] },
        { quest_id: "gone_from_the_golden", state: "in_progress", progress: [0] },
      ]),
    );
    expect(view.held).toBe("Held 1 / 20");
    expect(view.entries.map((e) => e.id)).toEqual(["thin_the_dead"]);
  });

  it("should say so with no quest held, and show no count before the first quest list", () => {
    expect(questLogView(source([])).empty).toBe(NO_QUESTS);
    expect(questLogView(source([])).held).toBe("Held 0 / 20");
    expect(questLogView(source([], { cap: 0 })).held).toBe("");
    expect(questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [0] }])).empty).toBeNull();
  });

  it("should keep the abandon ask only for a held quest that can be abandoned (R50)", () => {
    const held = source([
      { quest_id: "thin_the_dead", state: "in_progress", progress: [0] },
      { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
    ]);
    expect(questLogView(held, "thin_the_dead").asking).toBe("thin_the_dead");
    expect(questLogView(held, "the_first_stair").asking).toBeNull();
    expect(questLogView(held, "the_bell_at_night").asking).toBeNull();
  });

  it("should show the server's words for a refused abandon, and none for another command's refusal", () => {
    const refusal = (command: QuestCommandRefusal["command"]): QuestCommandRefusal => ({
      command,
      quest_id: "thin_the_dead",
      message: "Its rewards are already on their way.",
      reason: "not_held",
    });
    const held = [{ quest_id: "thin_the_dead", state: "in_progress" as const, progress: [0] }];
    expect(questLogView(source(held, { refusal: refusal("abandon_quest") })).refusal).toBe("Its rewards are already on their way.");
    expect(questLogView(source(held, { refusal: refusal("accept_quest") })).refusal).toBeNull();
  });

  it("should never show more progress than the count", () => {
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [17] }]));
    expect(view.entries[0].objectives[0].progress).toBe("15 / 15");
  });
});

describe("the log's quest items (FS-JSMBB R27)", () => {
  const hides = (progress: number[]) =>
    questLogView(source([{ quest_id: "fixture_hides", state: "in_progress", progress }]), null, null, [], fixtureDefinitions).entries[0].objectives;

  it("should show a collecting objective as its item's name and progress, with its source line under it while it is not met", () => {
    expect(hides([3, 0])[0]).toEqual({ label: "Boar Hide", progress: "3 / 5", met: false, source: "Dropped by boars in the Gentle Meadows." });
  });

  it("should drop the source line once the objective is met, and give none to an objective that collects nothing", () => {
    expect(hides([5, 0])[0]).toEqual({ label: "Boar Hide", progress: "5 / 5", met: true });
    expect(hides([3, 0])[1]).toEqual({ label: "Tell the Herbwife", progress: "0 / 1", met: false });
  });
});

// FS-S7HGK R21: a board quest with a poster shows "Posted by <name>" under its name in the log's pane
describe("the log's Posted by (FS-S7HGK R21)", () => {
  const entry = (questId: string) =>
    questLogView(source([{ quest_id: questId, state: "in_progress", progress: [0] }]), null, null, [], boardDefinitions).entries[0];

  it("should name a board quest's poster by the NPC names table", () => {
    expect(entry(WOLVES.id).postedBy).toBe("Posted by the Cottar");
  });

  it("should name none for a plain notice, nor for a quest the board does not give", () => {
    expect(entry(TALLOW.id).postedBy).toBeNull();
    expect(entry("thin_the_dead").postedBy).toBeNull();
  });
});

// FS-S7HGK §Change X19, X20: a held board quest's time left, in the pane after its "Posted by" line
describe("the log's time left (FS-S7HGK §Change X20)", () => {
  const HOUR = 3_600_000;
  const now = 1_765_400_000_000;
  const rollovers = { daily: now + 3 * HOUR + 12 * 60_000, weekly: now + 76 * HOUR };
  const timeLeft = (questId: string, state: HeldQuestPayload["state"], board_rollovers: QuestLogSource["board_rollovers"] = rollovers) =>
    questLogView(source([{ quest_id: questId, state, progress: [0] }], { board_rollovers }), null, null, [], boardDefinitions, undefined, now)
      .entries[0].timeLeft;

  it("should label a daily and a weekly board quest in progress or ready with its cadence and the time left", () => {
    expect(timeLeft(WOLVES.id, "in_progress")).toBe("Daily · 3h 12m left");
    expect(timeLeft(TALLOW.id, "ready_to_turn_in")).toBe("Daily · 3h 12m left");
    expect(timeLeft(CAIRN.id, "in_progress")).toBe("Weekly · 3d 4h left");
    expect(timeLeft(ASH.id, "ready_to_turn_in")).toBe("Weekly · 3d 4h left");
  });

  it("should give none to a board quest paying out, to a quest the board does not give, or without board_rollovers", () => {
    expect(timeLeft(WOLVES.id, "paying_out")).toBeNull();
    expect(timeLeft("thin_the_dead", "in_progress")).toBeNull();
    expect(timeLeft(CAIRN.id, "in_progress", null)).toBeNull();
    const without = questLogView(source([{ quest_id: CAIRN.id, state: "in_progress", progress: [0] }]), null, null, [], boardDefinitions, undefined, now);
    expect(without.entries[0].timeLeft).toBeNull();
  });
});

describe("rewardLine (FS-VHYYH R49)", () => {
  it("should count an item given more than once, and leave out what the quest does not give", () => {
    expect(rewardLine({ gold: 0, experience: 40, items: [{ template_id: "t", name: "Heal Potion", quantity: 3 }] })).toBe(
      "Rewards: 40 experience · Heal Potion ×3",
    );
  });

  it("should be none for a quest that gives nothing", () => {
    expect(rewardLine({ gold: 0, experience: 0, items: [] })).toBeNull();
  });
});

describe("the list's marks and the chosen quest (FS-VHYYH R49, owner 2026-12-11)", () => {
  const three = source([
    { quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] },
    { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
    { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
  ]);

  it("should give a ready quest and one paying out a short mark for the list, and one in progress none", () => {
    expect(questLogView(three).entries.map((e) => e.mark)).toEqual([READY_MARK, null, PAYING_MARK]);
  });

  it("should keep the chosen quest while it is held, and choose the first held quest otherwise", () => {
    expect(questLogView(three, null, "the_first_stair").selected).toBe("the_first_stair");
    expect(questLogView(three, null, "gone_from_the_log").selected).toBe("thin_the_dead");
    expect(questLogView(three).selected).toBe("thin_the_dead");
    expect(questLogView(source([]), null, "thin_the_dead").selected).toBeNull();
  });
});

describe("the log's Track control (FS-VHYYH, owner 2026-12-11)", () => {
  const held = source([
    { quest_id: "thin_the_dead", state: "in_progress", progress: [0] },
    { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
    { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
  ]);

  it("should say which quests are tracked", () => {
    const view = questLogView(held, null, null, ["the_first_stair"]);
    expect(view.entries.map((e) => e.tracked)).toEqual([false, false, true]);
  });

  it("should hold the Track control of an untracked quest while three are tracked, with its hint, and leave a tracked one free", () => {
    const three = ["thin_the_dead", "the_bell_at_night", "the_first_stair"];
    expect(questLogView(held, null, null, three).trackFull).toBe(TRACK_FULL);
    expect(questLogView(held, null, null, three.slice(0, 2)).trackFull).toBeNull();
    // a tracked quest that left the log takes no place
    expect(questLogView(held, null, null, ["thin_the_dead", "gone_from_the_log", "the_first_stair"]).trackFull).toBeNull();
  });
});

describe("listPage (FS-VHYYH R49, the cap of 20)", () => {
  it("should show every title on one page while they fit", () => {
    expect(listPage(3, 16, 0)).toEqual({ page: 0, pages: 1, first: 0, count: 3 });
  });

  it("should page the titles that overflow, the last page holding what is left", () => {
    expect(listPage(20, 16, 0)).toEqual({ page: 0, pages: 2, first: 0, count: 16 });
    expect(listPage(20, 16, 1)).toEqual({ page: 1, pages: 2, first: 16, count: 4 });
  });

  it("should keep the page to the pages there are, and give one empty page for none", () => {
    expect(listPage(20, 16, 5).page).toBe(1);
    expect(listPage(20, 16, -1).page).toBe(0);
    expect(listPage(0, 16, 0)).toEqual({ page: 0, pages: 1, first: 0, count: 0 });
  });

  it("should name the page a title stands on", () => {
    expect(listPage(20, 16, 0, 17).page).toBe(1);
    expect(listPage(20, 16, 1, 3).page).toBe(0);
  });
});
