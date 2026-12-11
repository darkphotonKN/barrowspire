import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { questGoldenFaults, type QuestDef } from "@/data/quests";
import { HIDES_QUEST, LETTER_QUEST, QUEST_ITEM_FIXTURES, TWO_ITEMS_QUEST, fixtureDefinitions } from "@/data/questItems.fixture";
import { BOARD_FIXTURES, ORE, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import {
  anyReady,
  carriedQuestItems,
  createQuestStore,
  heldCount,
  isQuestList,
  isQuestProgress,
  questLog,
  questRefusalOf,
  questsDoneOnBoard,
  questsInProgressFor,
  questsOffered,
  questsReadyFor,
  questsToTalkAbout,
} from "./questStore";

// FS-VHYYH R58, R59, R9 (client side): the quest store is the client's copy of the server's quest list,
// moved only by the quest messages; the selectors read it with the golden's definitions.

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }],
  available: ["the_bell_at_night"],
  cap: 20,
  ...over,
});

describe("the quest store (FS-VHYYH R58)", () => {
  it("should hold nothing before the first quest list", () => {
    const { held, available, refusal } = createQuestStore().getState();
    expect({ held, available, refusal }).toEqual({
      held: [],
      available: [],
      refusal: null,
    });
  });

  it("should let go of the whole list and any refusal on clear, as when the character leaves (R19)", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store
      .getState()
      .refuse({
        command: "accept_quest",
        quest_id: "thin_the_dead",
        message: "x",
        reason: "busy",
      });
    store.getState().clear();
    const { held, available, cap, refusal } = store.getState();
    expect({ held, available, cap, refusal }).toEqual({
      held: [],
      available: [],
      cap: 0,
      refusal: null,
    });
  });

  it("should hold the held quests with state and progress, the available ids and the cap after a quest list", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    const { held, available, cap } = store.getState();
    expect(held).toEqual([
      { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
    ]);
    expect(available).toEqual(["the_bell_at_night"]);
    expect(cap).toBe(20);
  });

  it("should keep the board quests done this period from a quest list, and none before one (FS-S7HGK R16)", () => {
    const store = createQuestStore();
    expect(store.getState().board_done).toEqual([]);
    store.getState().apply(list({ board_done: ["wolves_at_the_fold"] }));
    expect(store.getState().board_done).toEqual(["wolves_at_the_fold"]);
    store.getState().apply(list({ board_done: [] }));
    expect(store.getState().board_done).toEqual([]);
  });

  it("should read a quest list without board_done as none done, and let it go on clear (FS-S7HGK R16)", () => {
    const store = createQuestStore();
    store.getState().apply(list({ board_done: ["wolves_at_the_fold"] }));
    store.getState().apply({ held: [], available: [], cap: 20 });
    expect(store.getState().board_done).toEqual([]);
    store.getState().apply(list({ board_done: ["wolves_at_the_fold"] }));
    store.getState().clear();
    expect(store.getState().board_done).toEqual([]);
  });

  it("should keep the next rollover moments from a quest list, and none before one or after clear (FS-S7HGK §Change X16, X19)", () => {
    const store = createQuestStore();
    expect(store.getState().board_rollovers).toBeNull();
    store.getState().apply(list({ board_rollovers: { daily: 1_765_468_800_000, weekly: 1_765_641_600_000 } }));
    expect(store.getState().board_rollovers).toEqual({ daily: 1_765_468_800_000, weekly: 1_765_641_600_000 });
    store.getState().clear();
    expect(store.getState().board_rollovers).toBeNull();
  });

  it("should read a quest list without board_rollovers, or with them malformed, as none, and take the rest of it (X19)", () => {
    const store = createQuestStore();
    const malformed: unknown[] = [
      undefined,
      null,
      "soon",
      { daily: 1_765_468_800_000 },
      { daily: "1765468800000", weekly: 1_765_641_600_000 },
      { daily: 1_765_468_800_000, weekly: Number.NaN },
      { daily: 1.5, weekly: 1_765_641_600_000 },
    ];
    for (const board_rollovers of malformed) {
      store.getState().apply(list({ board_rollovers: { daily: 1, weekly: 2 } }));
      const payload = { ...list({ available: ["the_first_stair"] }), board_rollovers };
      expect(isQuestList(payload)).toBe(true);
      store.getState().apply(payload as QuestListPayload);
      expect(store.getState().board_rollovers).toBeNull();
      expect(store.getState().available).toEqual(["the_first_stair"]);
    }
  });

  it("should replace the whole list with the next one", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store.getState().apply(list({ held: [], available: ["the_first_stair"] }));
    expect(store.getState().held).toEqual([]);
    expect(store.getState().available).toEqual(["the_first_stair"]);
  });

  it("should show the new count after a quest list then a progress message", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store
      .getState()
      .progress({
        quest_id: "thin_the_dead",
        objective: 0,
        progress: 4,
        state: "in_progress",
      });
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
    store
      .getState()
      .progress({
        quest_id: "a",
        objective: 1,
        progress: 5,
        state: "ready_to_turn_in",
      });
    expect(store.getState().held).toEqual([
      { quest_id: "a", state: "ready_to_turn_in", progress: [1, 5] },
      { quest_id: "b", state: "in_progress", progress: [2] },
    ]);
  });

  it("should leave the store as it is for a progress message about a quest not held, or an objective it lacks", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    const before = store.getState().held;
    store
      .getState()
      .progress({
        quest_id: "the_first_stair",
        objective: 0,
        progress: 1,
        state: "ready_to_turn_in",
      });
    store
      .getState()
      .progress({
        quest_id: "thin_the_dead",
        objective: 1,
        progress: 1,
        state: "in_progress",
      });
    expect(store.getState().held).toBe(before);
  });

  it("should not let a progress message change the quest list it was given", () => {
    const sent = list();
    const store = createQuestStore();
    store.getState().apply(sent);
    store
      .getState()
      .progress({
        quest_id: "thin_the_dead",
        objective: 0,
        progress: 9,
        state: "in_progress",
      });
    expect(sent.held[0].progress).toEqual([3]);
  });

  it("should keep the last refusal until it is cleared", () => {
    const store = createQuestStore();
    const refusal = {
      command: "accept_quest",
      quest_id: "thin_the_dead",
      message: "Your quest log is full.",
      reason: "log_full",
    } as const;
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
    expect(quest.objectives).toEqual([
      { label: "Spire monsters put down", count: 15, progress: 3 },
    ]);
  });

  it("should keep the log in the list's order whatever moves", () => {
    const s = state({
      held: [
        {
          quest_id: "the_bell_at_night",
          state: "ready_to_turn_in",
          progress: [1],
        },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [0] },
      ],
    });
    expect(questLog(s).map((q) => q.definition.id)).toEqual([
      "the_bell_at_night",
      "thin_the_dead",
    ]);
  });

  // owner, 2026-12-11, at the browser check: a quest done in order shows its steps up to the current one
  it("should show a quest done in order up to its current step, a later step appearing as the one before is met", () => {
    const rope = (progress: number[]) =>
      questLog(state({ held: [{ quest_id: "who_held_the_rope", state: "in_progress", progress }] }))[0].objectives.map((o) => o.label);
    expect(rope([0, 0, 0])).toEqual(["Ask the Pilgrim what he saw"]);
    expect(rope([1, 0, 0])).toEqual(["Ask the Pilgrim what he saw", "Ask the Confessor about that night"]);
    expect(rope([1, 1, 3])).toEqual(["Ask the Pilgrim what he saw", "Ask the Confessor about that night", "First-floor monsters put down"]);
  });

  it("should send the player to talk to a quest's current step alone, never a later one", () => {
    const rope = (progress: number[]) => state({ held: [{ quest_id: "who_held_the_rope", state: "in_progress", progress }] });
    expect(questsToTalkAbout(rope([0, 0, 0]), "pilgrim").map((q) => q.definition.id)).toEqual(["who_held_the_rope"]);
    expect(questsToTalkAbout(rope([0, 0, 0]), "confessor")).toEqual([]);
    expect(questsToTalkAbout(rope([1, 0, 0]), "confessor").map((q) => q.definition.id)).toEqual(["who_held_the_rope"]);
    expect(questsToTalkAbout(rope([1, 0, 0]), "pilgrim")).toEqual([]);
  });

  it("should read an objective the server sent no progress for as 0", () => {
    const [quest] = questLog(
      state({
        held: [
          { quest_id: "thin_the_dead", state: "in_progress", progress: [] },
        ],
      }),
    );
    expect(quest.objectives[0].progress).toBe(0);
  });

  it("should give the quests an NPC offers among the available ones", () => {
    const s = state({ available: ["the_bell_at_night", "the_first_stair"] });
    expect(questsOffered(s, "gravedigger").map((q) => q.id)).toEqual([
      "the_bell_at_night",
    ]);
    expect(questsOffered(s, "warden").map((q) => q.id)).toEqual([
      "the_first_stair",
    ]);
    expect(questsOffered(s, "confessor")).toEqual([]);
  });

  it("should give the held quests ready to turn in to an NPC, and whether any quest is ready", () => {
    const s = state({
      held: [
        {
          quest_id: "the_bell_at_night",
          state: "ready_to_turn_in",
          progress: [1],
        },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
    });
    expect(
      questsReadyFor(s, "gravedigger").map((q) => q.definition.id),
    ).toEqual(["the_bell_at_night"]);
    expect(questsReadyFor(s, "warden")).toEqual([]);
    expect(questsReadyFor(s, "confessor")).toEqual([]);
    expect(anyReady(s)).toBe(true);
    expect(anyReady(state())).toBe(false);
  });

  it("should not count a quest paying out as ready", () => {
    const s = state({
      held: [
        { quest_id: "thin_the_dead", state: "paying_out", progress: [15] },
      ],
    });
    expect(questsReadyFor(s, "warden")).toEqual([]);
    expect(anyReady(s)).toBe(false);
  });

  it("should give the held quests in progress turned in to an NPC only when they have an in-progress line", () => {
    const s = state({
      held: [
        // the Cottar's quest has no in-progress line; the Warden's has one
        { quest_id: "the_fever_broke", state: "in_progress", progress: [0] },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
    });
    expect(
      questsInProgressFor(s, "warden").map((q) => q.definition.id),
    ).toEqual(["thin_the_dead"]);
    expect(questsInProgressFor(s, "cottar")).toEqual([]);
    expect(questsInProgressFor(s, "confessor")).toEqual([]);
  });

  it("should give the held quests in progress that still ask the player to talk to an NPC with words for it (R55)", () => {
    const talking = (
      progress: number,
      st: "in_progress" | "ready_to_turn_in" = "in_progress",
    ) =>
      state({
        held: [
          { quest_id: "the_bell_at_night", state: st, progress: [progress] },
        ],
      });
    expect(
      questsToTalkAbout(talking(0), "bellringer").map((q) => q.definition.id),
    ).toEqual(["the_bell_at_night"]);
    expect(questsToTalkAbout(talking(0), "warden")).toEqual([]);
    expect(questsToTalkAbout(talking(1), "bellringer")).toEqual([]);
    expect(
      questsToTalkAbout(talking(1, "ready_to_turn_in"), "bellringer"),
    ).toEqual([]);
    expect(questsToTalkAbout(state(), "bellringer")).toEqual([]);
  });

  it("should give no talk to a talk objective without a line", () => {
    const def: QuestDef = {
      id: "ask_around",
      name: "Ask Around",
      description: "",
      giver: "warden",
      turn_in: "warden",
      poster: "",
      cadence: "",
      rarity: "",
      summary: "",
      prerequisites: { quests: [], min_level: 0, max_level: 0 },
      in_order: false,
      objectives: [
        {
          label: "Ask the Confessor",
          count: 1,
          kind: "npc_talked",
          filter: { npc: "confessor" },
          note: "Asked.",
        },
      ],
      rewards: { gold: 0, experience: 0, items: [] },
      quest_items: [],
      quest_lines: { offer: ["Go."], turn_in: ["Done."] },
    };
    const s = state({
      held: [{ quest_id: def.id, state: "in_progress", progress: [0] }],
    });
    expect(
      questsToTalkAbout(s, "confessor", (id) =>
        id === def.id ? def : undefined,
      ),
    ).toEqual([]);
  });

  it("should count the held quests against the cap", () => {
    const s = state();
    expect(heldCount(s)).toBe(1);
    expect(s.cap).toBe(20);
  });

  it("should drop a held or available quest with no definition from every selector (R9)", () => {
    const s = state({
      held: [
        {
          quest_id: "a_removed_quest",
          state: "ready_to_turn_in",
          progress: [1],
        },
        { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      ],
      available: ["another_removed_quest"],
    });
    expect(questLog(s).map((q) => q.definition.id)).toEqual(["thin_the_dead"]);
    expect(heldCount(s)).toBe(1);
    expect(anyReady(s)).toBe(false);
    expect(questsOffered(s, "warden")).toEqual([]);
    expect(questsReadyFor(s, "warden")).toEqual([]);
    expect(
      questsInProgressFor(s, "warden").map((q) => q.definition.id),
    ).toEqual(["thin_the_dead"]);
  });

  it("should read the definitions it is given in place of the golden's", () => {
    const def: QuestDef = {
      id: "light_the_beacon",
      name: "Light the Beacon",
      description: "",
      giver: "keeper",
      turn_in: "keeper",
      poster: "",
      cadence: "",
      rarity: "",
      summary: "",
      prerequisites: { quests: [], min_level: 0, max_level: 0 },
      in_order: false,
      objectives: [
        {
          label: "Beacon lit",
          count: 1,
          kind: "npc_talked",
          filter: { npc: "beacon" },
          note: "Lit.",
        },
      ],
      rewards: { gold: 0, experience: 0, items: [] },
      quest_items: [],
      quest_lines: { offer: ["Go."], turn_in: ["Done."] },
    };
    const known = (id: string) => (id === def.id ? def : undefined);
    const s = state({
      held: [],
      available: ["light_the_beacon", "thin_the_dead"],
    });
    expect(questsOffered(s, "keeper", known)).toEqual([def]);
    expect(questsOffered(s, "warden", known)).toEqual([]);
  });
});

describe("the notice board's done quests (FS-S7HGK R16, R22)", () => {
  it("should hold the board fixtures to the golden's shape", () => {
    expect(questGoldenFaults({ quests: BOARD_FIXTURES })).toEqual([]);
  });

  it("should give each id of board_done with its definition, in the server's order, dropping one the golden lacks (R9)", () => {
    const view = { board_done: [ORE.id, "a_removed_notice", WOLVES.id] };
    expect(questsDoneOnBoard(view, boardDefinitions)).toEqual([ORE, WOLVES]);
    expect(questsDoneOnBoard({ board_done: [] }, boardDefinitions)).toEqual([]);
  });

  it("should read none done from a view without board_done", () => {
    expect(questsDoneOnBoard({}, boardDefinitions)).toEqual([]);
    expect(questsDoneOnBoard({ board_done: [TALLOW.id] }, boardDefinitions)).toEqual([TALLOW]);
  });
});

describe("the carried quest items (FS-JSMBB R7-R9, client reading; ADR-0126)", () => {
  const carried = (held: QuestListPayload["held"]) => carriedQuestItems({ held }, fixtureDefinitions);
  const letter = LETTER_QUEST.quest_items[0];
  const hide = HIDES_QUEST.quest_items[0];

  it("should hold the fixture quests to the golden's shape", () => {
    expect(questGoldenFaults({ quests: QUEST_ITEM_FIXTURES })).toEqual([]);
  });

  it("should carry an accepted quest's delivery item, once, until its delivering objective is met (R8)", () => {
    const delivery = { questId: "fixture_letter", questName: "A Sealed Letter", item: letter, kind: "delivery", count: 1, source: null };
    expect(carried([{ quest_id: "fixture_letter", state: "in_progress", progress: [0, 0] }])).toEqual([delivery]);
    expect(carried([{ quest_id: "fixture_letter", state: "in_progress", progress: [1, 0] }])).toEqual([]);
    expect(carried([{ quest_id: "fixture_letter", state: "ready_to_turn_in", progress: [1, 1] }])).toEqual([]);
  });

  it("should carry a collected item as many times as its objective's progress, from 1, with its source line (R9)", () => {
    expect(carried([{ quest_id: "fixture_hides", state: "in_progress", progress: [0, 0] }])).toEqual([]);
    expect(carried([{ quest_id: "fixture_hides", state: "in_progress", progress: [3, 0] }])).toEqual([
      {
        questId: "fixture_hides",
        questName: "Hides for the Ploughman",
        item: hide,
        kind: "collected",
        count: 3,
        source: "Dropped by boars in the Gentle Meadows.",
      },
    ]);
    // met, and the quest ready: still carried until the turn-in (R7)
    expect(carried([{ quest_id: "fixture_hides", state: "ready_to_turn_in", progress: [5, 1] }]).map((c) => c.count)).toEqual([5]);
  });

  it("should never count a collected item past its objective's count", () => {
    expect(carried([{ quest_id: "fixture_hides", state: "in_progress", progress: [7, 0] }]).map((c) => c.count)).toEqual([5]);
  });

  it("should carry nothing for a quest paying out, or one without a definition (void, R9)", () => {
    expect(carried([{ quest_id: "fixture_hides", state: "paying_out", progress: [5, 1] }])).toEqual([]);
    expect(carried([{ quest_id: "fixture_letter", state: "paying_out", progress: [0, 0] }])).toEqual([]);
    expect(carried([{ quest_id: "a_removed_quest", state: "in_progress", progress: [3] }])).toEqual([]);
    // the golden's definitions alone: the fixture quests are void there
    expect(carriedQuestItems({ held: [{ quest_id: "fixture_letter", state: "in_progress", progress: [0, 0] }] })).toEqual([]);
  });

  it("should list them in the quest log's order of quests and each quest's order of items", () => {
    const held: QuestListPayload["held"] = [
      { quest_id: "fixture_hides", state: "in_progress", progress: [2, 0] },
      { quest_id: "fixture_letter", state: "in_progress", progress: [0, 0] },
      { quest_id: "fixture_two_items", state: "in_progress", progress: [0, 1] },
    ];
    const s = { held, available: [] };
    expect(questLog(s, fixtureDefinitions).map((q) => q.definition.id)).toEqual(["fixture_hides", "fixture_letter", "fixture_two_items"]);
    // the two-item quest's items in its definition's order, not its objectives'
    expect(TWO_ITEMS_QUEST.quest_items.map((i) => i.name)).toEqual(["Wolf Fang", "Old Key"]);
    expect(carriedQuestItems(s, fixtureDefinitions).map((c) => c.item.name)).toEqual(["Boar Hide", "Sealed Letter", "Wolf Fang", "Old Key"]);
  });
});

describe("the quest store's own accept (FS-JSMBB R23)", () => {
  it("should wait for the answer to the accept the player sent, until the list holds it", () => {
    const store = createQuestStore();
    store.getState().apply(list());
    store.getState().sentAccept("the_bell_at_night");
    expect(store.getState().accepting).toBe("the_bell_at_night");
    // a list that does not hold it yet (one at a seat, before the answer) keeps it waiting
    store.getState().apply(list());
    expect(store.getState().accepting).toBe("the_bell_at_night");
    store.getState().apply(list({ held: [...list().held, { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] }] }));
    expect(store.getState().accepting).toBeNull();
  });

  it("should stop waiting on a refused accept, and on clear, but not on another command's refusal", () => {
    const store = createQuestStore();
    store.getState().sentAccept("the_bell_at_night");
    store.getState().refuse({ command: "turn_in_quest", quest_id: "thin_the_dead", message: "x", reason: "not_ready" });
    expect(store.getState().accepting).toBe("the_bell_at_night");
    store.getState().refuse({ command: "accept_quest", quest_id: "the_bell_at_night", message: "x", reason: "log_full" });
    expect(store.getState().accepting).toBeNull();
    store.getState().sentAccept("the_bell_at_night");
    store.getState().clear();
    expect(store.getState().accepting).toBeNull();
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
    expect(isQuestList({ ...list(), board_done: ["wolves_at_the_fold"] })).toBe(true);
    expect(isQuestList({ ...list(), board_done: [7] })).toBe(false);
    expect(isQuestList({ ...list(), board_done: "wolves_at_the_fold" })).toBe(false);
    expect(isQuestList({ ...list(), board_done: null })).toBe(false);
    expect(
      isQuestList({
        ...list(),
        held: [{ quest_id: "thin_the_dead", state: "done", progress: [10] }],
      }),
    ).toBe(false);
    expect(
      isQuestList({
        ...list(),
        held: [
          { quest_id: "thin_the_dead", state: "in_progress", progress: ["3"] },
        ],
      }),
    ).toBe(false);
  });

  it("should take a well-formed progress message and refuse a malformed one", () => {
    const msg = {
      quest_id: "thin_the_dead",
      objective: 0,
      progress: 4,
      state: "in_progress",
    };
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
        payload: {
          quest_id: "thin_the_dead",
          message: "Your quest log is full.",
          reason: "log_full",
        },
      }),
    ).toEqual({
      command: "accept_quest",
      quest_id: "thin_the_dead",
      message: "Your quest log is full.",
      reason: "log_full",
    });
  });

  it("should keep a refusal's words when its reason is one the client does not know, and fall back to the error", () => {
    expect(
      questRefusalOf({
        action: "abandon_quest",
        error: "no",
        reason: "mystery",
      }),
    ).toEqual({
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
