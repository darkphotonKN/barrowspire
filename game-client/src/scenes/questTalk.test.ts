import { describe, expect, it, vi } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { questDefinition, type QuestDef } from "@/data/quests";
import { ASH, CAIRN, ORE, STRAYS, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import {
  createQuestStore,
  questLog as logOf,
  type QuestDefinitions,
} from "@/stores/questStore";
import type { ShownDialogue } from "@/ui/uiBridge";
import { questsPort } from "./questPort";
import {
  BOARD_TAB_EMPTY,
  QuestTalk,
  boardTabs,
  offerPages,
  progressPages,
  questRows as rowsOf,
  rewardsLine,
  talkPages,
  turnInPages,
} from "./questTalk";
import { DialogueCard, telling, type Dialogue } from "./telling";

// FS-VHYYH §G R55 (available, ready, talk and in-progress rows), R56: an NPC's card gains its quest rows after
// its own, an available quest is offered and accepted on it, a ready one turned in, a refusal's words stand
// under the line with the card left up, and a quest's talk line read to its last page, not the card opening, reports the talk.
// A quest line of pages (R2) is shown a page at a time, Go on alone, the details and choices on its last page.

const THIN = questDefinition("thin_the_dead")!;
/**
 * Two quests these tests were written on, kept here as fixtures since the shipped samples were cut to four
 * (owner, 2026-12-11, at the browser check): a talk sample whose line is one page, and a quest with no
 * in-progress line. The shipped golden still serves the rest.
 */
const WORD: QuestDef = {
  id: "a_word_with_the_confessor",
  name: "A Word with the Confessor",
  description:
    "Before you go up, the Elder wants you to see\nthe Confessor in the chapel.",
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
      label: "Speak with the Confessor",
      count: 1,
      kind: "npc_talked",
      filter: { npc: "confessor" },
      line: [
        "The Elder sent you. Then give me your name.\n...\nThere. It's written. Go back to him.",
      ],
      note: "The Confessor has your name.",
    },
  ],
  rewards: { gold: 50, experience: 0, items: [] },
  quest_items: [],
  quest_lines: {
    offer: [
      "Before you go near that door, see the Confessor in the chapel.\nHe keeps the names of those who went up. Let him have yours.",
    ],
    turn_in: [
      "He has your name, then. Good.\nIf you don't come back, someone will know to ask.",
    ],
    in_progress: ["The chapel first. He's waiting on your name."],
  },
};
const COME: QuestDef = {
  id: "come_back_alive",
  name: "Come Back Alive",
  description:
    "Killing them is half of it. Go up into the Spire\nand walk back out of it alive.",
  giver: "warden",
  turn_in: "warden",
  poster: "",
  cadence: "",
  rarity: "",
  summary: "",
  prerequisites: { quests: ["thin_the_dead"], min_level: 0, max_level: 0 },
  in_order: false,
  objectives: [
    {
      label: "Escape the Spire",
      count: 1,
      kind: "run_escaped",
      filter: {},
      note: "You walked back out.",
    },
  ],
  rewards: { gold: 200, experience: 0, items: [] },
  quest_items: [],
  quest_lines: {
    offer: [
      "Few walk back out of that door. Go up,\nand come back down to me alive. That is the whole of it.",
    ],
    turn_in: [
      "You came back. Most don't.\nThe town needs to see that it can be done.",
    ],
  },
};
const FIXTURES: Record<string, QuestDef> = { [WORD.id]: WORD, [COME.id]: COME };
/** The golden, with the fixtures and the board's (FS-S7HGK). */
const defs: QuestDefinitions = (id) => FIXTURES[id] ?? boardDefinitions(id);
const questRows = (
  view: QuestListPayload,
  npcId: string,
  definitions: QuestDefinitions = defs,
  tab?: "daily" | "weekly",
) => rowsOf(view, npcId, definitions, tab);
const questLog = (view: Pick<QuestListPayload, "held" | "available">) => logOf(view, defs);
const BELL = questDefinition("the_bell_at_night")!;
/** The Confessor's words on A Word with the Confessor: one page. */
const WORD_TALK = WORD.objectives[0];
/** The Bellringer's words on The Bell at Night: three pages. */
const BELL_TALK = BELL.objectives[0];

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [],
  available: [],
  cap: 20,
  ...over,
});

/** The NPC's own card: a line and Farewell. */
const own: Dialogue = {
  role: "Speaker for the town",
  line: "Well met.",
  choices: [{ id: "farewell", label: "Farewell", register: "cancel" }],
};

/**
 * A clock the board's countdown reads and its timers, moved by hand: `advance` runs each timer whose time has
 * come, as the browser's would (FS-S7HGK §Change X21).
 */
function handClock(at: number) {
  const timers: { at: number; run: () => void; live: boolean }[] = [];
  const clock = {
    at,
    now: () => clock.at,
    after: (ms: number, run: () => void) => {
      const timer = { at: clock.at + ms, run, live: true };
      timers.push(timer);
      return () => void (timer.live = false);
    },
    armed: () => timers.filter((t) => t.live),
    advance: (ms: number) => {
      clock.at += ms;
      for (let due = timers.find((t) => t.live && t.at <= clock.at); due; due = timers.find((t) => t.live && t.at <= clock.at)) {
        due.live = false;
        due.run();
      }
    },
  };
  return clock;
}

function talking(start: QuestListPayload = list(), clock = handClock(0)) {
  const store = createQuestStore();
  store.getState().apply(start);
  const send = vi.fn();
  const shown: (ShownDialogue | null)[] = [];
  const ui = {
    showDialogue: (d: ShownDialogue) => void shown.push(d),
    closeDialogue: () => void shown.push(null),
    play: vi.fn(),
  };
  let quests!: QuestTalk<object, undefined>;
  const card = new DialogueCard<object, undefined>(
    {},
    {
      ui: () => ui,
      bodyOf: () => undefined,
      pending: () => undefined,
      closed: () => quests.closed(),
    },
  );
  quests = new QuestTalk(card, questsPort({ sendMessage: send }, store), defs, clock);
  const last = () => shown.at(-1) ?? null;
  const ids = () => last()?.options.map((o) => o.id);
  const option = (id: string) => last()?.options.find((o) => o.id === id);
  const refuse = (message: string, questId = THIN.id) =>
    store
      .getState()
      .refuse({
        command: "accept_quest",
        quest_id: questId,
        message,
        reason: "log_full",
      });
  /** Goes on through a quest card's pages to its last, counting the pages turned. */
  const readOn = () => {
    let turned = 0;
    for (; ids()?.length === 1 && ids()![0] === "on"; turned++) card.pick("on");
    return turned;
  };
  return {
    store,
    send,
    shown,
    card,
    clock,
    quests,
    last,
    ids,
    option,
    refuse,
    readOn,
  };
}

describe("questRows (FS-VHYYH R55)", () => {
  it("should end with a row for the one quest the NPC gives that is available", () => {
    expect(questRows(list({ available: [THIN.id] }), "warden")).toEqual([
      { kind: "offer", quest: THIN },
    ]);
  });

  it("should have none for an NPC that gives nothing available", () => {
    expect(questRows(list({ available: [THIN.id] }), "quartermaster")).toEqual(
      [],
    );
    expect(questRows(list(), "warden")).toEqual([]);
  });

  it("should give an in-progress quest a row only when its definition has an in-progress line", () => {
    const view = list({
      held: [
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: COME.id, state: "in_progress", progress: [0] },
      ],
    });
    expect(COME.quest_lines.in_progress).toBeUndefined();
    expect(questRows(view, "warden")).toEqual([
      { kind: "progress", quest: questLog(view)[0] },
    ]);
    expect(questRows(view, "warden")[0].quest).toMatchObject({
      definition: THIN,
    });
  });

  it("should put the offers before the in-progress rows", () => {
    const view = list({
      available: [WORD.id],
      held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }],
    });
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual([
      "offer",
      "progress",
    ]);
  });

  it("should give a held quest ready to turn in a row at its turn-in NPC only, between the offers and the in-progress rows", () => {
    const view = list({
      available: [COME.id],
      held: [
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] },
      ],
    });
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual([
      "offer",
      "ready",
      "progress",
    ]);
    expect(questRows(view, "warden")[1]).toEqual({
      kind: "ready",
      quest: questLog(view)[1],
    });
    expect(questRows(view, "quartermaster")).toEqual([]);
  });

  it("should give a held quest in progress a talk row at the NPC its talk objective names, by its name", () => {
    const view = list({
      held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }],
    });
    expect(questRows(view, "confessor")).toEqual([
      { kind: "talk", quest: questLog(view)[0] },
    ]);
    expect(questRows(view, "warden").map((r) => r.kind)).toEqual(["progress"]);
  });

  it("should give no talk row once the talk is had", () => {
    expect(
      questRows(
        list({
          held: [
            { quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] },
          ],
        }),
        "confessor",
      ),
    ).toEqual([]);
  });

  it("should order the rows offer, ready, talk, in progress", () => {
    const ask = {
      ...WORD,
      id: "ask_the_elder",
      objectives: [{ ...WORD_TALK, filter: { npc: "warden" } }],
      quest_lines: {
        offer: WORD.quest_lines.offer,
        turn_in: WORD.quest_lines.turn_in,
      },
    };
    const known = (id: string) => (id === ask.id ? ask : defs(id));
    const view = list({
      available: [COME.id],
      held: [
        { quest_id: ask.id, state: "in_progress", progress: [0] },
        { quest_id: THIN.id, state: "in_progress", progress: [3] },
        { quest_id: WORD.id, state: "ready_to_turn_in", progress: [1] },
      ],
    });
    expect(questRows(view, "warden", known).map((r) => r.kind)).toEqual([
      "offer",
      "ready",
      "talk",
      "progress",
    ]);
  });

  it("should give no ready row to a quest paying out", () => {
    expect(
      questRows(
        list({
          held: [{ quest_id: WORD.id, state: "paying_out", progress: [1] }],
        }),
        "warden",
      ),
    ).toEqual([]);
  });
});

describe("the quest cards' pages (FS-VHYYH R2, R55, R59)", () => {
  it("should give a line of one page one page: the line, then the name, the objectives and the quest rewards", () => {
    expect(offerPages(WORD)).toEqual([
      `${WORD.quest_lines.offer[0]}\n\n${WORD.name}\nSpeak with the Confessor\n\nRewards: 50 gold`,
    ]);
  });

  it("should give an offer line of pages a page each, the name, objectives and rewards only under the last", () => {
    const pages = offerPages(THIN);
    expect(THIN.quest_lines.offer).toHaveLength(2);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toBe(THIN.quest_lines.offer[0]);
    const last = pages[1];
    expect(last.startsWith(`${THIN.quest_lines.offer[1]}\n\n`)).toBe(true);
    const at = (s: string) => last.indexOf(s);
    expect(at(THIN.name)).toBeGreaterThan(at(THIN.quest_lines.offer[1]));
    expect(at("Spire monsters put down: 15")).toBeGreaterThan(at(THIN.name));
    expect(at("Rewards: 150 gold, Superior Heal Potion")).toBeGreaterThan(
      at("Spire monsters put down: 15"),
    );
  });

  it("should put a refusal's words right under the last page's passage", () => {
    expect(
      offerPages(WORD, "Your quest log is full.")[0].startsWith(
        `${WORD.quest_lines.offer[0]}\nYour quest log is full.\n`,
      ),
    ).toBe(true);
    const [first, last] = offerPages(THIN, "Your quest log is full.");
    expect(first).toBe(THIN.quest_lines.offer[0]);
    expect(
      last.startsWith(
        `${THIN.quest_lines.offer[1]}\nYour quest log is full.\n`,
      ),
    ).toBe(true);
  });

  it("should name an objective of one without a count, an item of more with its quantity, and leave out rewards there are none of", () => {
    expect(offerPages(WORD)[0]).toContain("\nSpeak with the Confessor");
    expect(offerPages(WORD)[0]).not.toContain("Speak with the Confessor:");
    expect(
      rewardsLine({
        gold: 0,
        experience: 5,
        items: [{ template_id: "t", name: "Torch", quantity: 2 }],
      }),
    ).toBe("Rewards: 5 experience, Torch x2");
    expect(rewardsLine({ gold: 0, experience: 0, items: [] })).toBeUndefined();
    expect(
      offerPages({
        ...WORD,
        rewards: { gold: 0, experience: 0, items: [] },
      })[0],
    ).not.toContain("Rewards");
  });

  it("should say the turn-in line, a refusal's words right under it, then the name and the quest rewards", () => {
    const [line] = turnInPages(THIN);
    expect(turnInPages(THIN)).toHaveLength(1);
    expect(line.startsWith(THIN.quest_lines.turn_in[0])).toBe(true);
    const at = (s: string) => line.indexOf(s);
    expect(at(THIN.name)).toBeGreaterThan(at(THIN.quest_lines.turn_in[0]));
    expect(at("Rewards: 150 gold, Superior Heal Potion")).toBeGreaterThan(
      at(THIN.name),
    );
    expect(line).not.toContain("Bone Archers");
    expect(
      turnInPages(THIN, "Your bag is full.")[0].startsWith(
        `${THIN.quest_lines.turn_in[0]}\nYour bag is full.\n`,
      ),
    ).toBe(true);
    expect(
      turnInPages({
        ...WORD,
        rewards: { gold: 0, experience: 0, items: [] },
      })[0],
    ).not.toContain("Rewards");
  });

  it("should give a turn-in line of pages a page each, the name and rewards only under the last", () => {
    expect(turnInPages(BELL)).toEqual([
      BELL.quest_lines.turn_in[0],
      `${BELL.quest_lines.turn_in[1]}\n\n${BELL.name}\n\nRewards: 75 gold`,
    ]);
  });

  it("should say the talk objective's line page by page, then the quest's name under the last", () => {
    expect(talkPages(WORD, WORD_TALK)).toEqual([
      `${WORD_TALK.line![0]}\n\n${WORD.name}`,
    ]);
    const line = BELL_TALK.line!;
    expect(talkPages(BELL, BELL_TALK)).toEqual([
      line[0],
      line[1],
      `${line[2]}\n\n${BELL.name}`,
    ]);
  });

  it("should say the in-progress line and each objective's progress as n / count", () => {
    const [held] = questLog(
      list({
        held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }],
      }),
    );
    const [line] = progressPages(held);
    expect(line.startsWith(THIN.quest_lines.in_progress![0])).toBe(true);
    expect(line).toContain("Spire monsters put down: 3 / 15");
  });
});

describe("QuestTalk (FS-VHYYH R55, R56)", () => {
  it("should report no talk as the card opens", () => {
    const { quests, send, last } = talking(
      list({
        held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }],
      }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(send).not.toHaveBeenCalled();
    expect(last()?.text).toBe("Well met.");
  });

  it("should report nothing and add nothing for a speaker with no NPC id", () => {
    const { quests, send, ids } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Someone" }, "", own);
    expect(send).not.toHaveBeenCalled();
    expect(ids()).toEqual(["farewell"]);
  });

  it("should show the NPC's own card as today when it has no quest for the player", () => {
    const { quests, last } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(last()).toMatchObject({
      text: "Well met.",
      options: [{ id: "farewell", label: "Farewell", register: "cancel" }],
    });
  });

  it("should add a row per available quest after the NPC's own, each by its name", () => {
    const { quests, last } = talking(list({ available: [WORD.id, THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    expect(last()?.options).toEqual([
      { id: "farewell", label: "Farewell", register: "cancel", enabled: true },
      {
        id: `quest-${WORD.id}`,
        label: WORD.name,
        register: "actionable",
        enabled: true,
      },
      {
        id: `quest-${THIN.id}`,
        label: THIN.name,
        register: "actionable",
        enabled: true,
      },
    ]);
  });

  // FS-S7HGK §E R19: the board's card has its line, then its rows, then "Leave"
  it("should stand an own choice marked to come after the rows after them, and the rest before", () => {
    const { quests, ids } = talking(list({ available: [WORD.id, THIN.id] }));
    const board: Dialogue = {
      line: "New notices are pinned at dawn.",
      choices: [
        { id: "leave", label: "Leave", register: "cancel", afterRows: true },
        { id: "first", label: "First", register: "actionable" },
      ],
    };
    quests.talk({ name: "Notice Board" }, "warden", board);
    expect(ids()).toEqual(["first", `quest-${WORD.id}`, `quest-${THIN.id}`, "leave"]);
  });

  it("should carry the rows onto every page of a telling", () => {
    const { quests, card, ids } = talking(list({ available: [THIN.id] }));
    quests.talk(
      { name: "Elder" },
      "warden",
      telling({ passages: ["one", "two"] }),
    );
    expect(ids()).toEqual(["on", "farewell", `quest-${THIN.id}`]);
    card.pick("on");
    expect(ids()).toEqual(["farewell", `quest-${THIN.id}`]);
  });

  it("should open an available quest's card of one page: offer line, name, objectives, rewards, with accept and not now", () => {
    const { quests, card, last } = talking(list({ available: [WORD.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${WORD.id}`);
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: offerPages(WORD)[0],
      options: [
        {
          id: "accept",
          label: "Accept",
          register: "actionable",
          enabled: true,
          sound: "confirm",
        },
        { id: "not_now", label: "Not now", register: "cancel", enabled: true },
      ],
    });
  });

  it("should page an offer line of pages with Go on alone, the details and Accept or Not now only on the last page", () => {
    const { quests, card, send, last, ids } = talking(
      list({ available: [THIN.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: THIN.quest_lines.offer[0],
      options: [
        { id: "on", label: "Go on", register: "actionable", enabled: true },
      ],
    });
    expect(last()?.text).not.toContain(THIN.name);

    card.pick("on");
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: offerPages(THIN)[1],
    });
    expect(ids()).toEqual(["accept", "not_now"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("should close an offer card on any page as it is dismissed, the quest offered still", () => {
    const { quests, card, send, ids } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.dismiss();
    expect(card.open).toBeUndefined();
    expect(send).not.toHaveBeenCalled();

    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    expect(ids()).toEqual(["on"]);
  });

  it("should keep the page as the quest list changes under a card of pages", () => {
    const { quests, card, store, last } = talking(
      list({ available: [THIN.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    store.getState().apply(list({ available: [THIN.id, WORD.id] }));
    expect(last()?.text).toBe(THIN.quest_lines.offer[0]);
    card.pick("on");
    store.getState().apply(list({ available: [THIN.id] }));
    expect(last()?.text).toBe(offerPages(THIN)[1]);
  });

  it("should send the accept, hold Accept while it is unanswered, and close the conversation on the returned list", () => {
    const { quests, card, send, store, option, readOn, shown } = talking(
      list({ available: [THIN.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    readOn();
    send.mockClear();

    card.pick("accept");
    expect(send.mock.calls).toEqual([["accept_quest", { quest_id: THIN.id }]]);
    expect(card.open).toBeDefined();
    expect(option("accept")?.enabled).toBe(false);
    card.pick("accept");
    expect(send).toHaveBeenCalledTimes(1);

    store
      .getState()
      .apply(
        list({
          held: [{ quest_id: THIN.id, state: "in_progress", progress: [0] }],
        }),
      );
    // accepted: the conversation ends, as a turn-in's does (owner, 2026-12-11, at the browser check)
    expect(card.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
    expect(questLog(store.getState()).map((q) => q.definition.id)).toEqual([
      THIN.id,
    ]);
  });

  it("should show a refusal's words under the offer line, keep the card up and let Accept be pressed again", () => {
    const { quests, card, refuse, last, option, readOn } = talking(
      list({ available: [THIN.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    readOn();
    card.pick("accept");

    refuse("Your quest log is full.");
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(offerPages(THIN, "Your quest log is full.")[1]);
    expect(
      last()?.text.startsWith(
        `${THIN.quest_lines.offer[1]}\nYour quest log is full.`,
      ),
    ).toBe(true);
    expect(option("accept")?.enabled).toBe(true);
  });

  it("should not show a refusal meant for another quest or command", () => {
    const { quests, card, refuse, store, last, readOn } = talking(
      list({ available: [THIN.id, WORD.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    readOn();
    refuse("That quest is not open to you.", WORD.id);
    store
      .getState()
      .refuse({
        command: "abandon_quest",
        quest_id: THIN.id,
        message: "You do not hold that quest.",
        reason: "not_held",
      });
    expect(last()?.text).toBe(offerPages(THIN)[1]);
  });

  it("should close on Not now, the refusal cleared, and offer the quest still on the next talk", () => {
    const { quests, card, refuse, store, last, ids, readOn } = talking(
      list({ available: [THIN.id] }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    readOn();
    card.pick("accept");
    refuse("One thing at a time.");

    card.pick("not_now");
    expect(last()).toBeNull();
    expect(card.open).toBeUndefined();
    expect(store.getState().refusal).toBeNull();

    quests.talk({ name: "Elder" }, "warden", own);
    expect(ids()).toContain(`quest-${THIN.id}`);
    card.pick(`quest-${THIN.id}`);
    expect(readOn()).toBe(1);
    expect(last()?.text).toBe(offerPages(THIN)[1]);
    expect(last()?.options.find((o) => o.id === "accept")?.enabled).toBe(true);
  });

  it("should leave another piece's refusal alone as the card closes", () => {
    const { quests, card, store } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Elder" }, "warden", own);
    store
      .getState()
      .refuse({
        command: "abandon_quest",
        quest_id: THIN.id,
        message: "x",
        reason: "not_held",
      });
    card.close();
    expect(store.getState().refusal?.command).toBe("abandon_quest");
  });

  it("should open an in-progress quest's card with its line and progress, and close it", () => {
    const { quests, card, last } = talking(
      list({
        held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }],
      }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    const [held] = questLog(
      list({
        held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }],
      }),
    );
    expect(last()).toMatchObject({
      text: progressPages(held)[0],
      options: [{ id: "farewell", register: "cancel" }],
    });
    card.pick("farewell");
    expect(card.open).toBeUndefined();
  });

  it("should redraw the progress card as progress comes, and turn back to the NPC's card once it is no longer in progress", () => {
    const { quests, card, store, last } = talking(
      list({
        held: [{ quest_id: THIN.id, state: "in_progress", progress: [3] }],
      }),
    );
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    store
      .getState()
      .progress({
        quest_id: THIN.id,
        objective: 0,
        progress: 4,
        state: "in_progress",
      });
    expect(last()?.text).toContain("Spire monsters put down: 4 / 15");
    store
      .getState()
      .progress({
        quest_id: THIN.id,
        objective: 0,
        progress: 15,
        state: "ready_to_turn_in",
      });
    expect(last()?.text).toBe("Well met.");
  });

  it("should redraw the rows when the quest list changes while the NPC's card is open", () => {
    const { quests, store, ids } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(ids()).toEqual(["farewell"]);
    store.getState().apply(list({ available: [THIN.id] }));
    expect(ids()).toEqual(["farewell", `quest-${THIN.id}`]);
    store.getState().apply(list());
    expect(ids()).toEqual(["farewell"]);
  });

  it("should keep the bust cut as the card opened when it redraws", () => {
    const { quests, store, card } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    const speaker = card.open!.speaker;
    store.getState().apply(list({ available: [THIN.id] }));
    expect(card.open!.speaker).toBe(speaker);
  });

  const ASKED = list({
    held: [{ quest_id: WORD.id, state: "in_progress", progress: [0] }],
  });

  it("should add a talk row by the quest's name at the NPC the quest asks for", () => {
    const { quests, option } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(option(`quest-${WORD.id}`)).toEqual({
      id: `quest-${WORD.id}`,
      label: WORD.name,
      register: "actionable",
      enabled: true,
    });
  });

  it("should report the talk once as the talk row is pressed, and open a card with the NPC's line and Farewell", () => {
    const { quests, card, send, last } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    expect(send.mock.calls).toEqual([["talk_to_npc", { npc_id: "confessor" }]]);
    expect(last()).toMatchObject({
      speaker: { name: "Confessor", role: "Speaker for the town" },
      text: talkPages(WORD, WORD_TALK)[0],
      options: [
        {
          id: "farewell",
          label: "Farewell",
          register: "cancel",
          enabled: true,
        },
      ],
    });
  });

  it("should keep the talk card up as the talk's progress lands, sending nothing more, and drop the row after", () => {
    const { quests, card, send, store, last, ids, option } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);

    store
      .getState()
      .progress({
        quest_id: WORD.id,
        objective: 0,
        progress: 1,
        state: "ready_to_turn_in",
      });
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(talkPages(WORD, WORD_TALK)[0]);
    expect(send).toHaveBeenCalledTimes(1);

    card.pick("farewell");
    expect(card.open).toBeUndefined();
    quests.talk({ name: "Confessor" }, "confessor", own);
    expect(ids()).toEqual(["farewell"]);
    card.close();
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${WORD.id}`)?.label).toBe(
      `${WORD.name} (ready to turn in)`,
    );
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should report the talk again on each press of the row while it stands", () => {
    const { quests, card, send } = talking(ASKED);
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    card.pick("farewell");
    quests.talk({ name: "Confessor" }, "confessor", own);
    card.pick(`quest-${WORD.id}`);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should give the turn-in NPC words for the talk quest while it is in progress", () => {
    const { quests, card, last, option } = talking(ASKED);
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${WORD.id}`)?.label).toBe(
      `${WORD.name} (in progress)`,
    );
    card.pick(`quest-${WORD.id}`);
    expect(last()?.text).toBe(progressPages(questLog(ASKED)[0])[0]);
    expect(last()?.text.startsWith(WORD.quest_lines.in_progress![0])).toBe(
      true,
    );
  });

  const READY = list({
    held: [{ quest_id: THIN.id, state: "ready_to_turn_in", progress: [15] }],
  });
  const bagFull = {
    command: "turn_in_quest",
    quest_id: THIN.id,
    message: "Your bag is full.",
    reason: "bag_full",
  } as const;

  it("should add a row for a quest ready to turn in, marked so, and open its card: turn-in line, rewards, turn in and not now", () => {
    const { quests, card, last, option } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    expect(option(`quest-${THIN.id}`)).toEqual({
      id: `quest-${THIN.id}`,
      label: `${THIN.name} (ready to turn in)`,
      register: "actionable",
      enabled: true,
    });
    card.pick(`quest-${THIN.id}`);
    expect(last()).toMatchObject({
      speaker: { name: "Elder", role: "Speaker for the town" },
      text: turnInPages(THIN)[0],
      options: [
        {
          id: "turn_in",
          label: "Turn in",
          register: "actionable",
          enabled: true,
          sound: "confirm",
        },
        { id: "not_now", label: "Not now", register: "cancel", enabled: true },
      ],
    });
  });

  it("should send the turn in, hold Turn in while it is unanswered, and close the conversation on the returned list", () => {
    const { quests, card, send, store, option, shown } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    send.mockClear();

    card.pick("turn_in");
    expect(send.mock.calls).toEqual([["turn_in_quest", { quest_id: THIN.id }]]);
    expect(card.open).toBeDefined();
    expect(option("turn_in")?.enabled).toBe(false);
    card.pick("turn_in");
    expect(send).toHaveBeenCalledTimes(1);

    // a quest_progress is not the answer: still held
    store
      .getState()
      .progress({
        quest_id: THIN.id,
        objective: 0,
        progress: 15,
        state: "ready_to_turn_in",
      });
    expect(option("turn_in")?.enabled).toBe(false);

    // done: the quest leaves the list, and the conversation ends (owner, 2026-12-11, at the browser check)
    store.getState().apply(list());
    expect(card.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
  });

  it("should close the conversation when the turn in leaves the quest paying out", () => {
    const { quests, card, store, shown } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store
      .getState()
      .apply(
        list({
          held: [{ quest_id: THIN.id, state: "paying_out", progress: [15] }],
        }),
      );
    expect(card.open).toBeUndefined();
    expect(shown.at(-1)).toBeNull();
  });

  it("should keep the turn-in card up when a list lands that still holds the quest ready", () => {
    const { quests, card, store } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store
      .getState()
      .apply(
        list({
          held: [
            { quest_id: THIN.id, state: "ready_to_turn_in", progress: [15] },
          ],
        }),
      );
    expect(card.open).toBeDefined();
  });

  it("should show a full bag's words under the turn-in line, keep the card up with the quest ready, and let Turn in be pressed again", () => {
    const { quests, card, store, send, last, option } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");

    store.getState().refuse(bagFull);
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(turnInPages(THIN, "Your bag is full.")[0]);
    expect(option("turn_in")?.enabled).toBe(true);
    expect(questLog(store.getState())[0].state).toBe("ready_to_turn_in");

    send.mockClear();
    card.pick("turn_in");
    expect(send.mock.calls).toEqual([["turn_in_quest", { quest_id: THIN.id }]]);
  });

  it("should keep an accept's refusal off the turn-in card and a turn-in's off the offer card", () => {
    const view = list({
      available: [WORD.id],
      held: [{ quest_id: THIN.id, state: "ready_to_turn_in", progress: [15] }],
    });
    const { quests, card, store, last } = talking(view);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    store
      .getState()
      .refuse({
        command: "accept_quest",
        quest_id: THIN.id,
        message: "That quest is not open to you.",
        reason: "not_available",
      });
    expect(last()?.text).toBe(turnInPages(THIN)[0]);

    card.pick("not_now");
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${WORD.id}`);
    store.getState().refuse({ ...bagFull, quest_id: WORD.id });
    expect(last()?.text).toBe(offerPages(WORD)[0]);
  });

  it("should close on Not now with the turn-in's refusal cleared", () => {
    const { quests, card, store } = talking(READY);
    quests.talk({ name: "Elder" }, "warden", own);
    card.pick(`quest-${THIN.id}`);
    card.pick("turn_in");
    store.getState().refuse(bagFull);
    card.pick("not_now");
    expect(card.open).toBeUndefined();
    expect(store.getState().refusal).toBeNull();
  });

  const ASKING_BELL = list({
    held: [{ quest_id: BELL.id, state: "in_progress", progress: [0] }],
  });

  it("should page a talk line of pages with Go on alone, reporting nothing until its last page", () => {
    const { quests, card, send, last, ids } = talking(ASKING_BELL);
    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    expect(send).not.toHaveBeenCalled();
    expect(last()).toMatchObject({
      text: BELL_TALK.line![0],
      options: [
        { id: "on", label: "Go on", register: "actionable", enabled: true },
      ],
    });

    card.pick("on");
    expect(last()?.text).toBe(BELL_TALK.line![1]);
    expect(ids()).toEqual(["on"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("should report the talk once as its last page is reached, and show the quest's name and Farewell there", () => {
    const { quests, card, send, last, readOn } = talking(ASKING_BELL);
    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    expect(readOn()).toBe(2);
    expect(send.mock.calls).toEqual([
      ["talk_to_npc", { npc_id: "bellringer" }],
    ]);
    expect(last()).toMatchObject({
      text: talkPages(BELL, BELL_TALK)[2],
      options: [
        {
          id: "farewell",
          label: "Farewell",
          register: "cancel",
          enabled: true,
        },
      ],
    });
    expect(last()?.text.endsWith(`\n\n${BELL.name}`)).toBe(true);
  });

  it("should keep the talk's last page up as its progress lands, sending nothing more", () => {
    const { quests, card, send, store, last, readOn } = talking(ASKING_BELL);
    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    readOn();

    store
      .getState()
      .progress({
        quest_id: BELL.id,
        objective: 0,
        progress: 1,
        state: "ready_to_turn_in",
      });
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(talkPages(BELL, BELL_TALK)[2]);
    store
      .getState()
      .apply(
        list({
          held: [
            { quest_id: BELL.id, state: "ready_to_turn_in", progress: [1] },
          ],
        }),
      );
    expect(last()?.text).toBe(talkPages(BELL, BELL_TALK)[2]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should keep a talk's page as the quest list changes before its last, still reporting nothing", () => {
    const { quests, card, send, store, last } = talking(ASKING_BELL);
    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    card.pick("on");
    store
      .getState()
      .apply(
        list({
          held: [{ quest_id: BELL.id, state: "in_progress", progress: [0] }],
          available: [THIN.id],
        }),
      );
    expect(last()?.text).toBe(BELL_TALK.line![1]);
    expect(send).not.toHaveBeenCalled();
  });

  it("should report no talk when the card is closed before the talk's last page, and start it again from the first", () => {
    const { quests, card, send, last, readOn } = talking(ASKING_BELL);
    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    card.pick("on");
    card.dismiss();
    expect(card.open).toBeUndefined();
    expect(send).not.toHaveBeenCalled();

    quests.talk({ name: "Bellringer" }, "bellringer", own);
    card.pick(`quest-${BELL.id}`);
    expect(last()?.text).toBe(BELL_TALK.line![0]);
    readOn();
    expect(send).toHaveBeenCalledTimes(1);
  });

  const BELL_READY = list({
    held: [{ quest_id: BELL.id, state: "ready_to_turn_in", progress: [1] }],
  });

  it("should page a turn-in line of pages, Turn in or Not now only on the last, and close the conversation on its success", () => {
    const { quests, card, send, store, last, ids } = talking(BELL_READY);
    quests.talk({ name: "Gravedigger" }, "gravedigger", own);
    card.pick(`quest-${BELL.id}`);
    expect(last()?.text).toBe(BELL.quest_lines.turn_in[0]);
    expect(ids()).toEqual(["on"]);

    card.pick("on");
    expect(last()?.text).toBe(turnInPages(BELL)[1]);
    expect(ids()).toEqual(["turn_in", "not_now"]);
    card.pick("turn_in");
    expect(send.mock.calls).toEqual([["turn_in_quest", { quest_id: BELL.id }]]);

    store.getState().apply(list());
    expect(card.open).toBeUndefined();
  });

  it("should show a turn-in refusal under the last page's passage, the card up", () => {
    const { quests, card, store, last, readOn } = talking(BELL_READY);
    quests.talk({ name: "Gravedigger" }, "gravedigger", own);
    card.pick(`quest-${BELL.id}`);
    readOn();
    card.pick("turn_in");
    store.getState().refuse({ ...bagFull, quest_id: BELL.id });
    expect(card.open).toBeDefined();
    expect(last()?.text).toBe(turnInPages(BELL, "Your bag is full.")[1]);
    expect(
      last()?.text.startsWith(
        `${BELL.quest_lines.turn_in[1]}\nYour bag is full.`,
      ),
    ).toBe(true);
  });

  it("should leave a card it did not draw alone, and stop listening once the card is closed", () => {
    const { quests, store, card, shown } = talking();
    quests.talk({ name: "Elder" }, "warden", own);
    card.show(
      { name: "The Spire's door", door: true },
      { line: "door", choices: [] },
    );
    const before = shown.length;
    store.getState().apply(list({ available: [THIN.id] }));
    expect(shown).toHaveLength(before);

    card.close();
    const after = shown.length;
    store.getState().apply(list());
    expect(shown).toHaveLength(after);
  });
});

// FS-S7HGK §E R19, R21, R22: the notice board's card lists every one of the player's board quests for the
// day with its state, ready, in progress, available, then done (faint, no press, nothing sent), then Leave;
// an offer card names a board quest's poster under its name.

/** The board's own card (HubScene's NPC_DIALOGUE.notice_board): its line, then its rows, then Leave. */
const BOARD: Dialogue = {
  line: "New notices are pinned at dawn.",
  choices: [{ id: "leave", label: "Leave", register: "cancel", afterRows: true }],
};

/** A day at the board: Ore ready, Wolves in progress, Tallow available, Strays done. */
const DAY = list({
  held: [
    { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
    { quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] },
  ],
  available: [TALLOW.id],
  board_done: [STRAYS.id],
});

describe("the notice board's rows (FS-S7HGK R22)", () => {
  it("should order the board's rows ready, in progress, available, done", () => {
    expect(questRows(DAY, "notice_board").map((r) => [r.kind, "definition" in r.quest ? r.quest.definition.id : r.quest.id])).toEqual([
      ["ready", ORE.id],
      ["progress", WOLVES.id],
      ["offer", TALLOW.id],
      ["done", STRAYS.id],
    ]);
  });

  it("should give a held board quest outside today's posting its in-progress row", () => {
    // Wolves held from an earlier period, not in today's posting: still in progress at the board
    const view = list({
      held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [2] }],
      available: [TALLOW.id, ORE.id],
    });
    expect(questRows(view, "notice_board").map((r) => r.kind)).toEqual(["progress", "offer", "offer"]);
    expect(questRows(view, "notice_board")[0]).toEqual({ kind: "progress", quest: questLog(view)[0] });
  });

  it("should give no row to a board quest paying out, nor a done row for an id the golden lacks (R9)", () => {
    const view = list({
      held: [{ quest_id: ORE.id, state: "paying_out", progress: [4] }],
      board_done: ["a_removed_notice", STRAYS.id],
    });
    expect(questRows(view, "notice_board")).toEqual([{ kind: "done", quest: STRAYS }]);
  });

  it("should give no other NPC a done row", () => {
    expect(questRows(list({ board_done: [STRAYS.id] }), "warden")).toEqual([]);
    expect(questRows(list({ available: [THIN.id], board_done: [STRAYS.id] }), "warden").map((r) => r.kind)).toEqual(["offer"]);
  });
});

describe("Posted by on the offer card (FS-S7HGK R21)", () => {
  it("should name the poster under the quest's name on the offer card", () => {
    expect(offerPages(WOLVES)).toEqual([
      ["Wolves at the fold again.", "", "Wolves at the Fold", "Posted by the Cottar", "Wolves put down: 4", "", "Rewards: 60 gold"].join("\n"),
    ]);
  });

  it("should name no poster for a plain notice, nor for a quest the board does not give", () => {
    expect(offerPages(TALLOW)[0]).not.toContain("Posted by");
    expect(offerPages(THIN).join("\n")).not.toContain("Posted by");
  });

  it("should keep Posted by off the turn-in and in-progress cards", () => {
    expect(turnInPages(WOLVES).join("\n")).not.toContain("Posted by");
    const [held] = questLog(list({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [1] }] }));
    expect(progressPages(held).join("\n")).not.toContain("Posted by");
  });
});

describe("QuestTalk at the notice board (FS-S7HGK R19, R22)", () => {
  it("should list the day's board quests with their states, the done one faint, before Leave", () => {
    const { quests, last } = talking(DAY);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.options.map((o) => [o.label, o.register, o.enabled])).toEqual([
      ["Ore from the Deep (ready to turn in)", "actionable", true],
      ["Wolves at the Fold (in progress)", "actionable", true],
      ["Tallow for the Chapel", "actionable", true],
      ["Strays on the Moor (done)", "faint", false],
      ["Leave", "cancel", true],
    ]);
  });

  it("should do nothing and send nothing when a done row is pressed", () => {
    const { quests, card, send, shown, last } = talking(DAY);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    const before = shown.length;
    const done = last()!.options.find((o) => o.label === "Strays on the Moor (done)")!;

    card.pick(done.id);

    expect(send).not.toHaveBeenCalled();
    expect(shown).toHaveLength(before);
    expect(card.open?.dialogue.line).toBe("New notices are pinned at dawn.");
  });

  it("should open the turn-in, in-progress and offer cards from their rows, the offer naming its poster", () => {
    const { quests, card, last } = talking(DAY);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick(`quest-${ORE.id}`);
    expect(last()?.text).toBe(turnInPages(ORE)[0]);
    card.pick("not_now");

    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick(`quest-${WOLVES.id}`);
    expect(last()?.text).toBe(progressPages(questLog(DAY)[0])[0]);
    expect(last()?.text).toContain("Wolves put down: 1 / 4");
    card.pick("farewell");

    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick(`quest-${TALLOW.id}`);
    expect(last()?.text).toBe(offerPages(TALLOW)[0]);
  });

  it("should redraw the open board's rows as a fresh list lands at the rollover (R23)", () => {
    const { quests, store, last } = talking(list({ available: [WOLVES.id, TALLOW.id] }));
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.options.map((o) => o.label)).toEqual(["Wolves at the Fold", "Tallow for the Chapel", "Leave"]);

    store.getState().apply(list({ available: [ORE.id], board_done: [WOLVES.id] }));

    expect(last()?.options.map((o) => o.label)).toEqual(["Ore from the Deep", "Wolves at the Fold (done)", "Leave"]);
  });

  it("should close the conversation when an accept at the board succeeds", () => {
    const { quests, card, store } = talking(list({ available: [WOLVES.id] }));
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick(`quest-${WOLVES.id}`);
    card.pick("accept");
    store.getState().apply(list({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [0] }] }));
    expect(card.open).toBeUndefined();
  });
});

// FS-S7HGK §Change X22, X23, as the owner amended it (2026-12-12): Daily and Weekly are two tabs on the board's
// card, not two sections. Each tab's rows keep R22's order; the card opens on Daily; a tab with a quest ready
// or available wears "?" or "!" by its label; an empty tab shows a faint line; a fresh list keeps the tab.

/** A day and a week at the board: the daily four as DAY, Cairn (weekly) available, Ash (weekly) done. */
const WEEK = list({
  held: [
    { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
    { quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] },
  ],
  available: [TALLOW.id, CAIRN.id],
  board_done: [STRAYS.id, ASH.id],
});

const kinds = (rows: ReturnType<typeof questRows>) =>
  rows.map((r) => [r.kind, "definition" in r.quest ? r.quest.definition.id : r.quest.id]);

describe("the notice board's Daily and Weekly tabs (FS-S7HGK §Change X22, owner 2026-12-12)", () => {
  it("should give the Daily tab the daily rows and the Weekly tab the weekly rows, each in R22's order", () => {
    expect(kinds(questRows(WEEK, "notice_board", defs, "daily"))).toEqual([
      ["ready", ORE.id],
      ["progress", WOLVES.id],
      ["offer", TALLOW.id],
      ["done", STRAYS.id],
    ]);
    expect(kinds(questRows(WEEK, "notice_board", defs, "weekly"))).toEqual([
      ["offer", CAIRN.id],
      ["done", ASH.id],
    ]);
  });

  it("should order the weekly rows ready, in progress, available, done", () => {
    const view = list({
      held: [
        { quest_id: ASH.id, state: "in_progress", progress: [0] },
        { quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] },
      ],
      available: [WOLVES.id],
    });
    expect(kinds(questRows(view, "notice_board", defs, "weekly"))).toEqual([
      ["ready", CAIRN.id],
      ["progress", ASH.id],
    ]);
    expect(kinds(questRows(view, "notice_board", defs, "daily"))).toEqual([["offer", WOLVES.id]]);
  });

  it("should give a tab with no quests no rows", () => {
    const weeklyOnly = list({ available: [CAIRN.id] });
    expect(questRows(weeklyOnly, "notice_board", defs, "daily")).toEqual([]);
    expect(questRows(list(), "notice_board", defs, "weekly")).toEqual([]);
  });

  it("should read a board quest with no cadence as daily", () => {
    const bare = { ...TALLOW, id: "fixture_bare", cadence: "" as const };
    const withBare: QuestDefinitions = (id) => (id === bare.id ? bare : defs(id));
    expect(questRows(list({ available: [bare.id] }), "notice_board", withBare, "daily").map((r) => r.kind)).toEqual(["offer"]);
    expect(questRows(list({ available: [bare.id] }), "notice_board", withBare, "weekly")).toEqual([]);
  });

  it("should mark a tab ? for a ready quest, else ! for an available one, else nothing", () => {
    expect(boardTabs(WEEK, "daily", defs)).toEqual([
      { tab: "daily", label: "Daily", mark: "?", chosen: true },
      { tab: "weekly", label: "Weekly", mark: "!", chosen: false },
    ]);
    const weekReady = list({
      held: [{ quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] }],
      available: [ASH.id],
      board_done: [STRAYS.id],
    });
    expect(boardTabs(weekReady, "weekly", defs)).toEqual([
      { tab: "daily", label: "Daily", chosen: false },
      { tab: "weekly", label: "Weekly", mark: "?", chosen: true },
    ]);
    // in progress and done carry no mark
    const quiet = list({ held: [{ quest_id: CAIRN.id, state: "in_progress", progress: [1] }], board_done: [STRAYS.id] });
    expect(boardTabs(quiet, "daily", defs).map((t) => t.mark)).toEqual([undefined, undefined]);
  });
});

describe("QuestTalk at the notice board's tabs (FS-S7HGK §Change X22, owner 2026-12-12)", () => {
  const tabsOf = (shown: ShownDialogue | null) => shown?.tabs?.map((t) => [t.id, t.label, t.mark, t.chosen]);

  it("should open on Daily, the tabs above the daily rows, then Leave", () => {
    const { quests, last } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.text).toBe("New notices are pinned at dawn.");
    expect(tabsOf(last())).toEqual([
      ["tab-daily", "Daily", "?", true],
      ["tab-weekly", "Weekly", "!", false],
    ]);
    expect(last()?.options.map((o) => o.label)).toEqual([
      "Ore from the Deep (ready to turn in)",
      "Wolves at the Fold (in progress)",
      "Tallow for the Chapel",
      "Strays on the Moor (done)",
      "Leave",
    ]);
  });

  it("should show the weekly rows when the Weekly tab is picked, sending nothing", () => {
    const { quests, card, send, last } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);

    card.pick("tab-weekly");

    expect(send).not.toHaveBeenCalled();
    expect(tabsOf(last())).toEqual([
      ["tab-daily", "Daily", "?", false],
      ["tab-weekly", "Weekly", "!", true],
    ]);
    expect(last()?.options.map((o) => [o.label, o.register])).toEqual([
      ["Fifty at the Cairn", "actionable"],
      ["Ash for the Chapel (done)", "faint"],
      ["Leave", "cancel"],
    ]);
    // the weekly offer opens its card as any row's does
    card.pick(`quest-${CAIRN.id}`);
    expect(last()?.text).toBe(offerPages(CAIRN)[0]);
    expect(last()?.tabs).toBeUndefined();
  });

  it("should do nothing when the tab shown is picked again", () => {
    const { quests, card, shown } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    const before = shown.length;
    card.pick("tab-daily");
    expect(shown).toHaveLength(before);
  });

  it("should keep the chosen tab when a fresh list lands, its marks redrawn", () => {
    const { quests, card, store, last } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick("tab-weekly");

    store.getState().apply(list({ held: [{ quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] }], available: [WOLVES.id] }));

    expect(tabsOf(last())).toEqual([
      ["tab-daily", "Daily", "!", false],
      ["tab-weekly", "Weekly", "?", true],
    ]);
    expect(last()?.options.map((o) => o.label)).toEqual(["Fifty at the Cairn (ready to turn in)", "Leave"]);
  });

  it("should keep the chosen tab when a quest card turns back to the board's page", () => {
    const { quests, card, store, last } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick("tab-weekly");
    card.pick(`quest-${CAIRN.id}`);

    // the posting left under the open offer card (the rollover): the card turns back to the board's page
    store.getState().apply(list({ available: [ASH.id] }));

    expect(tabsOf(last())?.map((t) => t[3])).toEqual([false, true]);
    expect(last()?.options.map((o) => o.label)).toEqual(["Ash for the Chapel", "Leave"]);
  });

  it("should open on Daily again the next time the board is spoken to", () => {
    const { quests, card, last } = talking(WEEK);
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick("tab-weekly");
    card.pick("leave");

    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);

    expect(tabsOf(last())?.map((t) => t[3])).toEqual([true, false]);
  });

  it("should show an empty tab's faint line in place of rows, taking no press", () => {
    const { quests, card, send, shown, last } = talking(list({ available: [WOLVES.id] }));
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick("tab-weekly");
    expect(last()?.options.map((o) => [o.label, o.register, o.enabled])).toEqual([
      [BOARD_TAB_EMPTY.weekly, "faint", false],
      ["Leave", "cancel", true],
    ]);
    expect(BOARD_TAB_EMPTY).toEqual({ daily: "No notices today.", weekly: "No notices this week." });

    const before = shown.length;
    card.pick(last()!.options[0].id);
    expect(send).not.toHaveBeenCalled();
    expect(shown).toHaveLength(before);

  });

  it("should open on an empty Daily tab with its faint line while only weekly quests stand", () => {
    const { quests, last } = talking(list({ available: [CAIRN.id] }));
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.options.map((o) => [o.label, o.register])).toEqual([
      [BOARD_TAB_EMPTY.daily, "faint"],
      ["Leave", "cancel"],
    ]);
    expect(last()?.tabs?.map((t) => t.mark)).toEqual([undefined, "!"]);
  });

  it("should give every other NPC's card no tabs", () => {
    const { quests, last } = talking(list({ available: [THIN.id] }));
    quests.talk({ name: "Warden" }, "warden", own);
    expect(last()?.tabs).toBeUndefined();
  });
});

// FS-S7HGK §Change X21 (the owner's tabs of 2026-12-12): the board's card counts down to the shown tab's next
// rollover under its opening line, redrawn with its rows and as the clock passes each whole minute while the
// board's own page is up; none without board_rollovers. The client judges no period by it (X19).
describe("the notice board's countdown (FS-S7HGK §Change X21)", () => {
  const MINUTE = 60_000;
  /** Friday 2026-12-11 20:48 UTC+8, a whole minute. */
  const NOW = Date.UTC(2026, 11, 11, 12, 48);
  const ROLLOVERS = { daily: NOW + 3 * 60 * MINUTE + 12 * MINUTE, weekly: NOW + 76 * 60 * MINUTE };
  const counting = (over: Partial<QuestListPayload> = {}) => talking({ ...WEEK, board_rollovers: ROLLOVERS, ...over }, handClock(NOW + 30_000));

  it("should stand the countdown under the opening line, to the daily rollover on the Daily tab", () => {
    const { quests, last } = counting();
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 3h 11m");
  });

  it("should count to the weekly rollover on the Weekly tab, and back to the daily one on Daily", () => {
    const { quests, card, last } = counting();
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick("tab-weekly");
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 3d 3h");
    card.pick("tab-daily");
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 3h 11m");
  });

  it("should stand the opening line alone without board_rollovers, and arm no timer", () => {
    const { quests, clock, last } = talking(WEEK, handClock(NOW));
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(last()?.text).toBe("New notices are pinned at dawn.");
    expect(clock.armed()).toEqual([]);
  });

  it("should redraw the countdown just past each whole minute while the board's page is up, with one timer at a time", () => {
    const { quests, clock, shown, last } = counting();
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(clock.armed()).toHaveLength(1);
    const before = shown.length;
    clock.advance(30_000); // the whole minute: still 3h 11m
    expect(shown).toHaveLength(before);
    clock.advance(1);
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 3h 10m");
    expect(last()?.options.map((o) => o.label).at(-1)).toBe("Leave");
    expect(clock.armed()).toHaveLength(1);
    clock.advance(MINUTE);
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 3h 9m");
  });

  it("should read <1m once the rollover has passed, and stop counting until the fresh list lands", () => {
    const { quests, clock, store, last } = counting();
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    clock.advance(3 * 60 * MINUTE + 12 * MINUTE);
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in <1m");
    expect(clock.armed()).toEqual([]);

    // the rollover's fresh list: the next day's moment, counted again
    store.getState().apply({ ...WEEK, board_rollovers: { ...ROLLOVERS, daily: ROLLOVERS.daily + 24 * 60 * MINUTE } });
    expect(last()?.text).toBe("New notices are pinned at dawn.\nNew notices in 23h 59m");
    expect(clock.armed()).toHaveLength(1);
  });

  it("should stop counting as the card closes, and on a quest's card from the board", () => {
    const { quests, card, clock, last } = counting();
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    card.pick(`quest-${TALLOW.id}`);
    expect(last()?.text).toBe(offerPages(TALLOW)[0]);
    expect(clock.armed()).toEqual([]);
    card.pick("not_now");
    quests.talk({ name: "Notice Board" }, "notice_board", BOARD);
    expect(clock.armed()).toHaveLength(1);
    card.dismiss();
    expect(clock.armed()).toEqual([]);
  });

  it("should give no other NPC's card a countdown", () => {
    const { quests, clock, last } = counting({ available: [THIN.id] });
    quests.talk({ name: "Warden" }, "warden", own);
    expect(last()?.text).toBe("Well met.");
    expect(clock.armed()).toEqual([]);
  });
});
