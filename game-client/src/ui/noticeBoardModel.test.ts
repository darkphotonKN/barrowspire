import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { questDefinition } from "@/data/quests";
import { ASH, CAIRN, ORE, STRAYS, TALLOW, WOLVES, boardDefinitions as defs } from "@/data/boardQuests.fixture";
import { questLog, type QuestDefinitions } from "@/stores/questStore";
import {
  BOARD_TAB_EMPTY,
  RARITY_WORD,
  boardRows,
  boardTabs,
  noticeBoardView,
  noticeLie,
  noticeOf,
  otherTab,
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

  it("should tilt every notice slightly askew, either way, and lay both papers over the shipped pool", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `board_quest_${i}`);
    const lies = ids.map(noticeLie);
    for (const { tilt } of lies) {
      expect(Math.abs(tilt)).toBeGreaterThanOrEqual(0.8);
      expect(Math.abs(tilt)).toBeLessThanOrEqual(3.5);
    }
    expect(new Set(lies.map((l) => Math.sign(l.tilt)))).toEqual(new Set([-1, 1]));
    expect(new Set(lies.map((l) => l.paper))).toEqual(new Set(["fresh", "yellowed"]));
  });

  it("should name each rarity in words", () => {
    expect(Object.values(RARITY_WORD)).toEqual(["Common", "Uncommon", "Rare", "Epic", "Legendary"]);
    expect(noticeOf({ kind: "offer", quest: { ...TALLOW, rarity: "epic" } }).rarity).toBe("epic");
  });
});
