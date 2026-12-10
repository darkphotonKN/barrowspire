import { describe, expect, it } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import type { QuestCommandRefusal } from "@/stores/questStore";
import {
  NO_QUESTS,
  PAYING_OUT,
  questLogView,
  questPages,
  readyLine,
  rewardLine,
  type QuestLogSource,
} from "./questLogModel";

// FS-VHYYH §G R49, R50 (I-VHYYH-13): what the quest log shows, read from the store and the golden.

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
    expect(entry.description).toContain("Bone Archers hold the Spire's lower halls");
    expect(entry.objectives).toEqual([{ label: "Bone Archers put down", progress: "3 / 10", met: false }]);
    expect(entry.rewards).toBe("Rewards: 150 gold · 300 experience · Superior Heal Potion");
    expect(entry.status).toBeNull();
    expect(entry.abandonable).toBe(true);
  });

  it("should mark a quest ready to turn in and name its turn-in NPC as the town knows him", () => {
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [10] }]));
    expect(view.entries[0].status).toBe(readyLine("the Elder"));
    expect(view.entries[0].status).toBe("Ready to turn in. Return to the Elder.");
    expect(view.entries[0].objectives[0]).toEqual({ label: "Bone Archers put down", progress: "10 / 10", met: true });
    expect(view.entries[0].abandonable).toBe(true);
  });

  it("should say a paying-out quest's rewards are on their way, with no controls", () => {
    const view = questLogView(source([{ quest_id: "come_back_alive", state: "paying_out", progress: [1] }]));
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
      { quest_id: "come_back_alive", state: "paying_out", progress: [1] },
    ]);
    expect(questLogView(held, "thin_the_dead").asking).toBe("thin_the_dead");
    expect(questLogView(held, "come_back_alive").asking).toBeNull();
    expect(questLogView(held, "a_word_with_the_confessor").asking).toBeNull();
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
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [12] }]));
    expect(view.entries[0].objectives[0].progress).toBe("10 / 10");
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

describe("questPages (FS-VHYYH R49, the cap of 20)", () => {
  it("should keep every quest on one page while they fit", () => {
    expect(questPages([100, 100, 100], 400, 10)).toEqual([[0, 1, 2]]);
  });

  it("should start a page where the next quest would not fit", () => {
    expect(questPages([100, 100, 100], 250, 10)).toEqual([[0, 1], [2]]);
  });

  it("should stand a quest taller than the room alone, and give one empty page for none", () => {
    expect(questPages([500, 100], 250, 10)).toEqual([[0], [1]]);
    expect(questPages([], 250, 10)).toEqual([[]]);
  });
});
