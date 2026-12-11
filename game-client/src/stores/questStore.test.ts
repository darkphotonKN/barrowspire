import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import type { QuestDef } from "@/data/quests";
import {
  anyReady,
  createQuestStore,
  heldCount,
  isQuestList,
  isQuestProgress,
  questLog,
  questRefusalOf,
  questsInProgressFor,
  questsOffered,
  questsReadyFor,
  questsToTalkAbout,
} from "./questStore";

// FS-VHYYH R58, R59, R9 (client side): the quest store is the client's copy of the server's quest list,
// moved only by the quest messages; the selectors read it with the golden's definitions.

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }],
  available: ["a_word_with_the_confessor"],
  cap: 20,
  ...over,
});

describe("the quest store (FS-VHYYH R58)", () => {
  it("should hold nothing before the first quest list", () => {
    const { held, available, refusal } = createQuestStore().getState();
    expect({ held, available, refusal }).toEqual({ held: [], available: [], refusal: null });
  });

  it("should let go of the whole list and any refusal on clear, as when the character leaves (R19)", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store.getState().refuse({ command: "accept_quest", quest_id: "thin_the_dead", message: "x", reason: "busy" });
    store.getState().clear();
    const { held, available, cap, refusal } = store.getState();
    expect({ held, available, cap, refusal }).toEqual({ held: [], available: [], cap: 0, refusal: null });
  });

  it("should hold the held quests with state and progress, the available ids and the cap after a quest list", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    const { held, available, cap } = store.getState();
    expect(held).toEqual([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }]);
    expect(available).toEqual(["a_word_with_the_confessor"]);
    expect(cap).toBe(20);
  });

  it("should replace the whole list with the next one", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store.getState().apply(list({ held: [], available: ["come_back_alive"] }));
    expect(store.getState().held).toEqual([]);
    expect(store.getState().available).toEqual(["come_back_alive"]);
  });

  it("should show the new count after a quest list then a progress message", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store.getState().progress({ quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" });
    expect(questLog(store.getState())[0].objectives[0].progress).toBe(4);
  });

  it("should move one objective and the quest's state on a progress message, and nothing else", () => {
    const store = createQuestStore();
    store.getState().apply(
      list({
        held: [
          { quest_id: "a", state: "in_progress", progress: [1, 0] },
          { quest_id: "b", state: "in_progress", progress: [2] },
        ],
      }),
    );
    store.getState().progress({ quest_id: "a", objective: 1, progress: 5, state: "ready_to_turn_in" });
    expect(store.getState().held).toEqual([
      { quest_id: "a", state: "ready_to_turn_in", progress: [1, 5] },
      { quest_id: "b", state: "in_progress", progress: [2] },
    ]);
  });

  it("should leave the store as it is for a progress message about a quest not held, or an objective it lacks", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    const before = store.getState().held;
    store.getState().progress({ quest_id: "come_back_alive", objective: 0, progress: 1, state: "ready_to_turn_in" });
    store.getState().progress({ quest_id: "thin_the_dead", objective: 1, progress: 1, state: "in_progress" });
    expect(store.getState().held).toBe(before);
  });

  it("should not let a progress message change the quest list it was given", () => {
    const sent = list();
    const store = createQuestStore();
    store.getState().apply(sent);
    store.getState().progress({ quest_id: "thin_the_dead", objective: 0, progress: 9, state: "in_progress" });
    expect(sent.held[0].progress).toEqual([3]);
  });

  it("should keep the last refusal until it is cleared", () => {
    const store = createQuestStore();
    const refusal = { command: "accept_quest", quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" } as const;
    store.getState().refuse(refusal);
    expect(store.getState().refusal).toEqual(refusal);
    store.getState().clearRefusal();
    expect(store.getState().refusal).toBeNull();
  });
});

describe("the quest selectors (FS-VHYYH R49, R53, R54, R55; R9 client side)", () => {
  const state = (over: Partial<QuestListPayload> = {}) => {
    const store = createQuestStore();
    store.getState().apply(list(over));
    return store.getState();
  };

  it("should give the log each held quest with its definition, state and each objective's label, count and progress", () => {
    const [quest] = questLog(state());
    expect(quest.definition.name).toBe("Thin the Dead");
    expect(quest.state).toBe("in_progress");
    expect(quest.objectives).toEqual([{ label: "Ghouls put down (the Spire, first floor)", count: 10, progress: 3 }]);
  });

  it("should keep the log in the list's order whatever moves", () => {
    const s = state({
      held: [
        { quest_id: "a_word_with_the_confessor", state: "ready_to_turn_in", progress: [1] },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [0] },
      ],
    });
    expect(questLog(s).map((q) => q.definition.id)).toEqual(["a_word_with_the_confessor", "thin_the_dead"]);
  });

  it("should read an objective the server sent no progress for as 0", () => {
    const [quest] = questLog(state({ held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [] }] }));
    expect(quest.objectives[0].progress).toBe(0);
  });

  it("should give the quests an NPC offers among the available ones", () => {
    const s = state({ available: ["a_word_with_the_confessor", "come_back_alive"] });
    expect(questsOffered(s, "warden").map((q) => q.id)).toEqual(["a_word_with_the_confessor", "come_back_alive"]);
    expect(questsOffered(s, "confessor")).toEqual([]);
  });

  it("should give the held quests ready to turn in to an NPC, and whether any quest is ready", () => {
    const s = state({
      held: [
        { quest_id: "a_word_with_the_confessor", state: "ready_to_turn_in", progress: [1] },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
    });
    expect(questsReadyFor(s, "warden").map((q) => q.definition.id)).toEqual(["a_word_with_the_confessor"]);
    expect(questsReadyFor(s, "confessor")).toEqual([]);
    expect(anyReady(s)).toBe(true);
    expect(anyReady(state())).toBe(false);
  });

  it("should not count a quest paying out as ready", () => {
    const s = state({ held: [{ quest_id: "thin_the_dead", state: "paying_out", progress: [10] }] });
    expect(questsReadyFor(s, "warden")).toEqual([]);
    expect(anyReady(s)).toBe(false);
  });

  it("should give the held quests in progress turned in to an NPC only when they have an in-progress line", () => {
    const s = state({
      held: [
        { quest_id: "come_back_alive", state: "in_progress", progress: [0] },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
    });
    expect(questsInProgressFor(s, "warden").map((q) => q.definition.id)).toEqual(["thin_the_dead"]);
    expect(questsInProgressFor(s, "confessor")).toEqual([]);
  });

  it("should give the held quests in progress that still ask the player to talk to an NPC with words for it (R55)", () => {
    const talking = (progress: number, st: "in_progress" | "ready_to_turn_in" = "in_progress") =>
      state({ held: [{ quest_id: "a_word_with_the_confessor", state: st, progress: [progress] }] });
    expect(questsToTalkAbout(talking(0), "confessor").map((q) => q.definition.id)).toEqual(["a_word_with_the_confessor"]);
    expect(questsToTalkAbout(talking(0), "warden")).toEqual([]);
    expect(questsToTalkAbout(talking(1), "confessor")).toEqual([]);
    expect(questsToTalkAbout(talking(1, "ready_to_turn_in"), "confessor")).toEqual([]);
    expect(questsToTalkAbout(state(), "confessor")).toEqual([]);
  });

  it("should give no talk to a talk objective without a line", () => {
    const def: QuestDef = {
      id: "ask_around",
      name: "Ask Around",
      description: "",
      giver: "warden",
      turn_in: "warden",
      prerequisites: { quests: [], min_level: 0 },
      objectives: [{ label: "Ask the Confessor", count: 1, kind: "npc_talked", filter: { npc: "confessor" } }],
      rewards: { gold: 0, experience: 0, items: [] },
      quest_lines: { offer: ["Go."], turn_in: ["Done."] },
    };
    const s = state({ held: [{ quest_id: def.id, state: "in_progress", progress: [0] }] });
    expect(questsToTalkAbout(s, "confessor", (id) => (id === def.id ? def : undefined))).toEqual([]);
  });

  it("should count the held quests against the cap", () => {
    const s = state();
    expect(heldCount(s)).toBe(1);
    expect(s.cap).toBe(20);
  });

  it("should drop a held or available quest with no definition from every selector (R9)", () => {
    const s = state({
      held: [
        { quest_id: "a_removed_quest", state: "ready_to_turn_in", progress: [1] },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
      available: ["another_removed_quest"],
    });
    expect(questLog(s).map((q) => q.definition.id)).toEqual(["thin_the_dead"]);
    expect(heldCount(s)).toBe(1);
    expect(anyReady(s)).toBe(false);
    expect(questsOffered(s, "warden")).toEqual([]);
    expect(questsReadyFor(s, "warden")).toEqual([]);
    expect(questsInProgressFor(s, "warden").map((q) => q.definition.id)).toEqual(["thin_the_dead"]);
  });

  it("should read the definitions it is given in place of the golden's", () => {
    const def: QuestDef = {
      id: "light_the_beacon",
      name: "Light the Beacon",
      description: "",
      giver: "keeper",
      turn_in: "keeper",
      prerequisites: { quests: [], min_level: 0 },
      objectives: [{ label: "Beacon lit", count: 1, kind: "npc_talked", filter: { npc: "beacon" } }],
      rewards: { gold: 0, experience: 0, items: [] },
      quest_lines: { offer: ["Go."], turn_in: ["Done."] },
    };
    const known = (id: string) => (id === def.id ? def : undefined);
    const s = state({ held: [], available: ["light_the_beacon", "thin_the_dead"] });
    expect(questsOffered(s, "keeper", known)).toEqual([def]);
    expect(questsOffered(s, "warden", known)).toEqual([]);
  });
});

describe("the quest messages' guards (FS-VHYYH R28, R29)", () => {
  it("should take a well-formed quest list and refuse a malformed one", () => {
    expect(isQuestList(list())).toBe(true);
    expect(isQuestList({ held: [], available: [], cap: 20 })).toBe(true);
    expect(isQuestList(null)).toBe(false);
    expect(isQuestList({ ...list(), held: null })).toBe(false);
    expect(isQuestList({ ...list(), available: [7] })).toBe(false);
    expect(isQuestList({ ...list(), cap: "20" })).toBe(false);
    expect(isQuestList({ ...list(), held: [{ quest_id: "thin_the_dead", state: "done", progress: [10] }] })).toBe(false);
    expect(isQuestList({ ...list(), held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: ["3"] }] })).toBe(false);
  });

  it("should take a well-formed progress message and refuse a malformed one", () => {
    const msg = { quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" };
    expect(isQuestProgress(msg)).toBe(true);
    expect(isQuestProgress({ ...msg, objective: -1 })).toBe(false);
    expect(isQuestProgress({ ...msg, objective: 0.5 })).toBe(false);
    expect(isQuestProgress({ ...msg, progress: null })).toBe(false);
    expect(isQuestProgress({ ...msg, state: "done" })).toBe(false);
    expect(isQuestProgress({ ...msg, quest_id: 3 })).toBe(false);
  });

  it("should read a quest command's refusal as its command, quest, words and reason", () => {
    expect(
      questRefusalOf({
        action: "accept_quest",
        error: "Your quest log is full.",
        message: "Your quest log is full.",
        reason: "log_full",
        payload: { quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" },
      }),
    ).toEqual({ command: "accept_quest", quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" });
  });

  it("should keep a refusal's words when its reason is one the client does not know, and fall back to the error", () => {
    expect(questRefusalOf({ action: "abandon_quest", error: "no", reason: "mystery" })).toEqual({
      command: "abandon_quest",
      quest_id: "",
      message: "no",
      reason: null,
    });
  });

  it("should read nothing for an action that is not a quest command", () => {
    expect(questRefusalOf({ action: "leave_run", error: "no" })).toBeNull();
  });
});
