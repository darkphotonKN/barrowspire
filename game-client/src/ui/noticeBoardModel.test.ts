import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { questDefinition, type QuestDef } from "@/data/quests";
import { ASH, CAIRN, ORE, STRAYS, TALLOW, WOLVES, boardDefinitions as defs } from "@/data/boardQuests.fixture";
import { createQuestStore, questLog, type QuestDefinitions } from "@/stores/questStore";
import {
  BOARD_TAB_EMPTY,
  RARITY_WORD,
  boardRows,
  boardTabs,
  noticeBoardView,
  noticeLie,
  noticeOf,
  noticeWait,
  otherTab,
  rewardItem,
  waitOutcome,
  windowRefusal,
  type BoardRow,
} from "./noticeBoardModel";

// FS-S7HGK R22, §Change X22, X23: the board's rows per tab and the tabs' marks, the pure functions the card was
// built on, moved here unchanged as the window replaced the card (§Change: The notice board window).

const THIN = questDefinition("thin_the_dead")!;

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({ held: [], available: [], cap: 20, ...over });

/** A day at the board: Ore ready, Wolves in progress, Tallow available, Strays done. */
const DAY = list({
  held: [
    { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
    { quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] },
  ],
  available: [TALLOW.id],
  board_done: [STRAYS.id],
});

/** A day and a week at the board: the daily four as DAY, Cairn (weekly) available, Ash (weekly) done. */
const WEEK = list({ ...DAY, available: [TALLOW.id, CAIRN.id], board_done: [STRAYS.id, ASH.id] });

const kinds = (rows: BoardRow[]) => rows.map((r) => [r.kind, "definition" in r.quest ? r.quest.definition.id : r.quest.id]);

describe("the notice board's rows (FS-S7HGK R22)", () => {
  it("should order the board's rows ready, in progress, available, done", () => {
    expect(kinds(boardRows(DAY, defs, "daily"))).toEqual([
      ["ready", ORE.id],
      ["progress", WOLVES.id],
      ["offer", TALLOW.id],
      ["done", STRAYS.id],
    ]);
  });

  it("should give a held board quest outside today's posting its in-progress row", () => {
    // Wolves held from an earlier period, not in today's posting: still in progress at the board
    const view = list({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [2] }], available: [TALLOW.id, ORE.id] });
    expect(boardRows(view, defs, "daily").map((r) => r.kind)).toEqual(["progress", "offer", "offer"]);
    expect(boardRows(view, defs, "daily")[0]).toEqual({ kind: "progress", quest: questLog(view, defs)[0] });
  });

  it("should give no row to a board quest paying out, nor a done row for an id the golden lacks (R9)", () => {
    const view = list({ held: [{ quest_id: ORE.id, state: "paying_out", progress: [4] }], board_done: ["a_removed_notice", STRAYS.id] });
    expect(boardRows(view, defs, "daily")).toEqual([{ kind: "done", quest: STRAYS }]);
  });

  it("should give no row to a quest the board does not give", () => {
    expect(boardRows(list({ available: [THIN.id] }), defs, "daily")).toEqual([]);
  });
});

describe("the notice board's Daily and Weekly tabs (FS-S7HGK §Change X22, owner 2026-12-12)", () => {
  it("should give the Daily tab the daily rows and the Weekly tab the weekly rows, each in R22's order", () => {
    expect(kinds(boardRows(WEEK, defs, "daily"))).toEqual([
      ["ready", ORE.id],
      ["progress", WOLVES.id],
      ["offer", TALLOW.id],
      ["done", STRAYS.id],
    ]);
    expect(kinds(boardRows(WEEK, defs, "weekly"))).toEqual([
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
    expect(kinds(boardRows(view, defs, "weekly"))).toEqual([
      ["ready", CAIRN.id],
      ["progress", ASH.id],
    ]);
    expect(kinds(boardRows(view, defs, "daily"))).toEqual([["offer", WOLVES.id]]);
  });

  it("should read a board quest with no cadence as daily", () => {
    const bare = { ...TALLOW, id: "fixture_bare", cadence: "" as const };
    const withBare: QuestDefinitions = (id) => (id === bare.id ? bare : defs(id));
    expect(boardRows(list({ available: [bare.id] }), withBare, "daily").map((r) => r.kind)).toEqual(["offer"]);
    expect(boardRows(list({ available: [bare.id] }), withBare, "weekly")).toEqual([]);
  });

  it("should mark a tab ? for a ready quest, else ! for an available one, else nothing", () => {
    expect(boardTabs(WEEK, "daily", defs)).toEqual([
      { tab: "daily", label: "Daily", mark: "?", chosen: true },
      { tab: "weekly", label: "Weekly", mark: "!", chosen: false },
    ]);
    const weekReady = list({ held: [{ quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] }], available: [ASH.id], board_done: [STRAYS.id] });
    expect(boardTabs(weekReady, "weekly", defs)).toEqual([
      { tab: "daily", label: "Daily", chosen: false },
      { tab: "weekly", label: "Weekly", mark: "?", chosen: true },
    ]);
    // in progress and done carry no mark
    const quiet = list({ held: [{ quest_id: CAIRN.id, state: "in_progress", progress: [1] }], board_done: [STRAYS.id] });
    expect(boardTabs(quiet, "daily", defs).map((t) => t.mark)).toEqual([undefined, undefined]);
  });

  it("should flip each tab to the other", () => {
    expect(otherTab("daily")).toBe("weekly");
    expect(otherTab("weekly")).toBe("daily");
  });
});

// FS-S7HGK §Change: The notice board window W7–W13: each row a notice with its state, rarity, tilt and paper;
// the shown tab's notices in R22's order; the empty line; the countdown beside the tabs; the chosen notice.
describe("the notice board window's view (FS-S7HGK W7–W13)", () => {
  const MINUTE = 60_000;
  const NOW = Date.UTC(2026, 11, 11, 12, 48, 30);
  const ROLLOVERS = { daily: NOW - 30_000 + 3 * 60 * MINUTE + 12 * MINUTE, weekly: NOW - 30_000 + 76 * 60 * MINUTE };
  const view = (source: QuestListPayload, tab: "daily" | "weekly" = "daily", chosen: string | null = null) =>
    noticeBoardView(source, tab, chosen, NOW, defs);

  it("should give each tab of a mixed daily and weekly view its notices in R22's order with their states", () => {
    expect(view(WEEK, "daily").notices.map((n) => [n.id, n.state])).toEqual([
      [ORE.id, "ready"],
      [WOLVES.id, "taken"],
      [TALLOW.id, "available"],
      [STRAYS.id, "done"],
    ]);
    expect(view(WEEK, "weekly").notices.map((n) => [n.id, n.state])).toEqual([
      [CAIRN.id, "available"],
      [ASH.id, "done"],
    ]);
  });

  it("should carry each notice's name, summary and rarity, a board quest with none drawn common", () => {
    const rare = { ...TALLOW, id: "fixture_rare", rarity: "rare" as const, summary: "Bring tallow." };
    const bare = { ...TALLOW, id: "fixture_no_rarity", rarity: "" as const };
    const withThem: QuestDefinitions = (id) => (id === rare.id ? rare : id === bare.id ? bare : defs(id));
    const notices = noticeBoardView(list({ available: [rare.id, bare.id] }), "daily", null, NOW, withThem).notices;
    expect(notices.map((n) => [n.name, n.summary, n.rarity])).toEqual([
      ["Tallow for the Chapel", "Bring tallow.", "rare"],
      ["Tallow for the Chapel", "A notice of the fixture.", "common"],
    ]);
  });

  it("should give the tabs their marks: ? where a quest is ready, ! where one is available", () => {
    expect(view(WEEK, "weekly").tabs).toEqual([
      { tab: "daily", label: "Daily", mark: "?", chosen: false },
      { tab: "weekly", label: "Weekly", mark: "!", chosen: true },
    ]);
  });

  it("should give an empty tab its faint line, no notices and nothing chosen", () => {
    const weeklyOnly = list({ available: [CAIRN.id] });
    expect(view(weeklyOnly, "daily")).toMatchObject({ notices: [], empty: "No notices today.", chosen: null });
    expect(view(list(), "weekly")).toMatchObject({ notices: [], empty: "No notices this week.", chosen: null });
    expect(view(weeklyOnly, "weekly").empty).toBeNull();
    expect(BOARD_TAB_EMPTY).toEqual({ daily: "No notices today.", weekly: "No notices this week." });
  });

  it("should choose the tab's first notice when none is chosen: the window opening, a tab flipped", () => {
    expect(view(WEEK, "daily").chosen).toBe(ORE.id);
    expect(view(WEEK, "weekly").chosen).toBe(CAIRN.id);
  });

  it("should keep a chosen notice while it stands, and give way to the tab's first once it leaves", () => {
    expect(view(WEEK, "daily", TALLOW.id).chosen).toBe(TALLOW.id);
    // a fresh list at the rollover without Tallow
    expect(view(list({ available: [WOLVES.id] }), "daily", TALLOW.id).chosen).toBe(WOLVES.id);
    // one chosen on the other tab is not this tab's
    expect(view(WEEK, "weekly", TALLOW.id).chosen).toBe(CAIRN.id);
    expect(view(list(), "daily", TALLOW.id).chosen).toBeNull();
  });

  it("should count down to the shown tab's rollover, and stand none without board_rollovers", () => {
    expect(view({ ...WEEK, board_rollovers: ROLLOVERS }, "daily").countdown).toBe("New notices in 3h 11m");
    expect(view({ ...WEEK, board_rollovers: ROLLOVERS }, "weekly").countdown).toBe("New notices in 3d 3h");
    expect(view(WEEK, "daily").countdown).toBeNull();
    // past the moment it reads <1m until the fresh list
    expect(noticeBoardView({ ...WEEK, board_rollovers: ROLLOVERS }, "daily", null, ROLLOVERS.daily + MINUTE, defs).countdown).toBe(
      "New notices in <1m",
    );
  });

  it("should fix a notice's tilt and paper by its quest id, the same across calls and redraws", () => {
    for (const id of [WOLVES.id, TALLOW.id, ORE.id, CAIRN.id]) expect(noticeLie(id)).toEqual(noticeLie(id));
    const first = view(WEEK).notices.map((n) => [n.id, n.tilt, n.paper]);
    const again = view(list({ ...WEEK, available: [...WEEK.available].reverse() })).notices.map((n) => [n.id, n.tilt, n.paper]);
    expect(again.sort()).toEqual(first.sort());
  });

  it("should tilt every notice slightly askew, either way, and lay all three papers over the shipped pool", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `board_quest_${i}`);
    const lies = ids.map(noticeLie);
    for (const { tilt } of lies) {
      expect(Math.abs(tilt)).toBeGreaterThanOrEqual(0.8);
      expect(Math.abs(tilt)).toBeLessThanOrEqual(3.5);
    }
    expect(new Set(lies.map((l) => Math.sign(l.tilt)))).toEqual(new Set([-1, 1]));
    expect(new Set(lies.map((l) => l.paper))).toEqual(new Set(["pale", "warm", "ashen"]));
  });

  it("should name each rarity in words", () => {
    expect(Object.values(RARITY_WORD)).toEqual(["Common", "Uncommon", "Rare", "Epic", "Legendary"]);
    expect(noticeOf({ kind: "offer", quest: { ...TALLOW, rarity: "epic" } }).rarity).toBe("epic");
  });
});

// FS-S7HGK §Change: The notice board window W14, W15 (I-S7HGK-20): the chosen notice's details pane, top to
// bottom, and its action, with the wait on a command sent and a refusal's words.
describe("the notice board window's details pane (FS-S7HGK W14)", () => {
  const MINUTE = 60_000;
  const NOW = Date.UTC(2026, 11, 11, 12, 48, 30);
  const ROLLOVERS = { daily: NOW - 30_000 + 3 * 60 * MINUTE + 12 * MINUTE, weekly: NOW - 30_000 + 76 * 60 * MINUTE };
  /** A stepped board quest: hear the Bellringer, carry his rope, put down ten; it pays gold, potions and a thing unplaced. */
  const BELL: QuestDef = {
    ...WOLVES,
    id: "fixture_bell",
    name: "The Bellringer's Debt",
    poster: "bellringer",
    rarity: "rare",
    description: "The bell has not rung in a week.",
    in_order: true,
    objectives: [
      { label: "Hear the Bellringer out", count: 1, kind: "npc_talked", filter: { npc: "bellringer" }, note: "He owes." },
      { label: "Bell rope", count: 3, kind: "monster_killed", filter: {}, note: "Rope enough.", collects: "rope", source: "From the hanged on floor two." },
      { label: "Dead put down on floor two", count: 10, kind: "monster_killed", filter: {}, note: "The floor is quiet." },
    ],
    rewards: {
      gold: 400,
      experience: 0,
      items: [
        { template_id: "aa900000-0000-0000-0000-000000000003", name: "Superior Heal Potion", quantity: 2 },
        { template_id: "aa900000-0000-0000-0000-000000000009", name: "Something Strange", quantity: 1 },
      ],
    },
  };
  const withBell: QuestDefinitions = (id) => (id === BELL.id ? BELL : defs(id));
  const pane = (source: Parameters<typeof noticeBoardView>[0], chosen: string, options: Parameters<typeof noticeBoardView>[5] = {}, tab: "daily" | "weekly" = "daily") =>
    noticeBoardView(source, tab, chosen, NOW, withBell, { named: (id) => `the ${id}`, ...options }).details;

  it("should give a held stepped quest with progress its lines in order: name, rarity, Posted by, time left, description, steps to the current one", () => {
    const held = list({ held: [{ quest_id: BELL.id, state: "in_progress", progress: [1, 1, 0] }], board_rollovers: ROLLOVERS });
    expect(pane(held, BELL.id)).toEqual({
      id: BELL.id,
      name: "The Bellringer's Debt",
      rarity: "rare",
      rarityWord: "Rare",
      postedBy: "Posted by the bellringer",
      timeLeft: "Daily · 3h 11m left",
      timeLeftUrgent: false,
      description: "The bell has not rung in a week.",
      objectives: [
        { label: "Hear the Bellringer out", progress: "1 / 1", met: true },
        { label: "Bell rope", progress: "1 / 3", met: false, source: "From the hanged on floor two." },
      ],
      gold: 400,
      experience: 0,
      items: [
        expect.objectContaining({ name: "Superior Heal Potion", quantity: 2, icon: "potion_health" }),
        expect.objectContaining({ name: "Something Strange", quantity: 1, icon: "generic", tip: null }),
      ],
      action: null,
      refusal: null,
    });
  });

  it("should give an available quest its objectives with their counts, no progress and no time left, and Accept", () => {
    const offered = pane(list({ available: [WOLVES.id], board_rollovers: ROLLOVERS }), WOLVES.id);
    expect(offered).toMatchObject({
      postedBy: "Posted by the cottar",
      timeLeft: null,
      objectives: [{ label: "Wolves put down: 4", progress: null, met: false }],
      action: { command: "accept_quest", label: "Accept", waiting: false },
    });
  });

  it("should give an available stepped quest its first step alone, a one-count step with no count", () => {
    expect(pane(list({ available: [BELL.id] }), BELL.id)?.objectives).toEqual([{ label: "Hear the Bellringer out", progress: null, met: false }]);
  });

  it("should give a ready quest its met objectives, its time left and Turn in", () => {
    const ready = pane(list({ held: [{ quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] }], board_rollovers: ROLLOVERS }), ORE.id);
    expect(ready).toMatchObject({
      postedBy: "Posted by the smith",
      timeLeft: "Daily · 3h 11m left",
      timeLeftUrgent: false,
      objectives: [{ label: "Wolves put down", progress: "4 / 4", met: true }],
      action: { command: "turn_in_quest", label: "Turn in", waiting: false },
    });
  });

  it("should give a held quest no time left without board_rollovers", () => {
    expect(pane(list({ held: [{ quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] }] }), ORE.id)?.timeLeft).toBeNull();
  });

  it("should give a done quest its every objective with its count, read only: no time left, no action", () => {
    const done = pane(list({ board_done: [BELL.id], board_rollovers: ROLLOVERS }), BELL.id);
    expect(done).toMatchObject({ timeLeft: null, action: null });
    expect(done?.objectives.map((o) => o.label)).toEqual(["Hear the Bellringer out", "Bell rope: 3", "Dead put down on floor two: 10"]);
  });

  it("should give a plain notice no Posted by line", () => {
    expect(pane(list({ available: [TALLOW.id] }), TALLOW.id)?.postedBy).toBeNull();
  });

  it("should stand no pane on an empty tab", () => {
    expect(noticeBoardView(list(), "daily", null, NOW, withBell).details).toBeNull();
  });

  it("should hold the action while a command waits", () => {
    expect(pane(list({ available: [WOLVES.id] }), WOLVES.id, { waiting: true })?.action).toEqual({
      command: "accept_quest",
      label: "Accept",
      waiting: true,
    });
  });

  it("should stand a refusal of the window's commands for the chosen quest in the server's words, and no other", () => {
    const refused = (command: "accept_quest" | "turn_in_quest" | "abandon_quest", quest_id: string, message: string) => ({
      ...list({ available: [WOLVES.id, TALLOW.id] }),
      refusal: { command, quest_id, message, reason: null },
    });
    expect(pane(refused("accept_quest", WOLVES.id, "Your quest log is full."), WOLVES.id)?.refusal).toBe("Your quest log is full.");
    expect(pane(refused("accept_quest", WOLVES.id, "Your quest log is full."), TALLOW.id)?.refusal).toBeNull();
    expect(pane(refused("abandon_quest", WOLVES.id, "Not held."), WOLVES.id)?.refusal).toBeNull();
    const bagFull = { ...list({ held: [{ quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] }] }), refusal: { command: "turn_in_quest" as const, quest_id: ORE.id, message: "Your bag is full.", reason: "bag_full" as const } };
    expect(pane(bagFull, ORE.id)).toMatchObject({ refusal: "Your bag is full.", action: { command: "turn_in_quest" } });
  });
});

// FS-S7HGK W14: a reward item as the client reads it from its name: the bag's icon and its item tip.
describe("a notice's reward item (FS-S7HGK W14)", () => {
  it("should draw a Superior Heal Potion as the potion in its size's look, its tip with its size and heal", () => {
    const potion = rewardItem({ template_id: "t", name: "Superior Heal Potion", quantity: 2 });
    expect(potion).toMatchObject({ name: "Superior Heal Potion", quantity: 2, icon: "potion_health", look: { scale: 0.95 } });
    expect(potion.look.tint).toBeDefined();
    expect(potion.tip).toMatchObject({ name: "Superior Heal Potion", kind: "consumable", rarity: null, stats: [{ label: "Heals", value: "50% of max health" }] });
  });

  it("should draw the Restoring Draught by its icon, its tip its name: no item view knows its kind by name", () => {
    expect(rewardItem({ template_id: "t", name: "Restoring Draught", quantity: 3 })).toMatchObject({ icon: "restoring_draught", tip: null });
  });

  it("should give a gear-like name its icon and the name's tip, never a kind guessed from the icon", () => {
    const sword = rewardItem({ template_id: "t", name: "Old Iron Sword", quantity: 1 });
    expect(sword.icon).toMatch(/^sword_t\d$/);
    expect(sword.tip).toBeNull();
  });

  it("should draw an item the client cannot place as generic, its tip its name alone", () => {
    expect(rewardItem({ template_id: "t", name: "Something Strange", quantity: 1 })).toEqual({
      name: "Something Strange",
      quantity: 1,
      icon: "generic",
      look: { scale: 1 },
      tip: null,
    });
  });
});

// FS-S7HGK W15: a command sent from the window, held until a new list or a new refusal answers it, as the card's.
describe("the notice board window's wait on a command (FS-S7HGK W15)", () => {
  it("should wait on an accept until it is answered, then say how", () => {
    const store = createQuestStore();
    store.getState().apply(list({ available: [WOLVES.id] }));
    const wait = noticeWait("accept_quest", WOLVES.id, store.getState());
    store.getState().sentAccept(WOLVES.id);
    expect(waitOutcome(wait, store.getState())).toBe("waiting");
    store.getState().apply(list({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [0] }] }));
    expect(waitOutcome(wait, store.getState())).toBe("taken");
  });

  it("should keep waiting on an accept through a rollover's list that lacks the quest, so no second accept goes", () => {
    const store = createQuestStore();
    store.getState().apply(list({ available: [WOLVES.id] }));
    const wait = noticeWait("accept_quest", WOLVES.id, store.getState());
    store.getState().sentAccept(WOLVES.id);
    // the rollover's push lands between the accept and its answer (FS-JSMBB R23: the store keeps accepting)
    store.getState().apply(list({ available: [WOLVES.id, ORE.id] }));
    expect(waitOutcome(wait, store.getState())).toBe("waiting");
    store.getState().apply(list({ available: [ORE.id] }));
    expect(waitOutcome(wait, store.getState())).toBe("waiting");
    store.getState().apply(list({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [0] }], available: [ORE.id] }));
    expect(waitOutcome(wait, store.getState())).toBe("taken");
  });

  it("should end a wait on a refusal, though the list stands as it was", () => {
    const store = createQuestStore();
    store.getState().apply(list({ available: [WOLVES.id] }));
    const wait = noticeWait("accept_quest", WOLVES.id, store.getState());
    store.getState().sentAccept(WOLVES.id);
    store.getState().refuse({ command: "accept_quest", quest_id: WOLVES.id, message: "Your quest log is full.", reason: "log_full" });
    expect(waitOutcome(wait, store.getState())).toBe("refused");
  });

  it("should end a wait on an accept the socket let go (a reconnect), the list unanswered", () => {
    const store = createQuestStore();
    store.getState().apply(list({ available: [WOLVES.id] }));
    const wait = noticeWait("accept_quest", WOLVES.id, store.getState());
    store.getState().sentAccept(WOLVES.id);
    store.getState().dropAccept();
    expect(waitOutcome(wait, store.getState())).toBe("dropped");
  });

  it("should end a wait on a turn in at the next list, held or not, and not at a progress", () => {
    const store = createQuestStore();
    store.getState().apply(list({ held: [{ quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] }] }));
    const wait = noticeWait("turn_in_quest", ORE.id, store.getState());
    store.getState().progress({ quest_id: ORE.id, objective: 0, progress: 4, state: "ready_to_turn_in" });
    expect(waitOutcome(wait, store.getState())).toBe("waiting");
    store.getState().apply(list({ board_done: [ORE.id] }));
    expect(waitOutcome(wait, store.getState())).toBe("answered");
  });

  it("should call an accept answered by a list that does not hold the quest answered, not taken", () => {
    const store = createQuestStore();
    store.getState().apply(list({ available: [WOLVES.id] }));
    const wait = noticeWait("accept_quest", WOLVES.id, store.getState());
    // a list that drops the accept's own wait: the store's answer elsewhere, as a rollover's withdrawal
    store.getState().apply(list({ available: [] }));
    expect(waitOutcome(wait, store.getState())).toBe("answered");
  });

  it("should tell the window's commands' refusals from another piece's", () => {
    expect(windowRefusal({ command: "accept_quest", quest_id: "q", message: "m", reason: null })).toBe(true);
    expect(windowRefusal({ command: "turn_in_quest", quest_id: "q", message: "m", reason: null })).toBe(true);
    expect(windowRefusal({ command: "abandon_quest", quest_id: "q", message: "m", reason: null })).toBe(false);
    expect(windowRefusal(null)).toBe(false);
  });
});
