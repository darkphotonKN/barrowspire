/**
 * The notice board window's model (FS-S7HGK §Change: The notice board window, W7–W13; game-client CONTEXT
 * "Notice board window", "Notice"): what the window shows from the quest store as it stands, Phaser-free.
 *
 * The board's rows per tab and their order (`boardRows`, R22), the tabs' marks (`boardTabs`, X22, X23) and the
 * empty lines (`BOARD_TAB_EMPTY`) are the pure functions the board's card was built on (slices 9 and 15),
 * moved here unchanged as the card went: the window reuses them, never rewrites them. On them the window's
 * own: each row as a notice with its state (available, taken, ready, done, W11), its rarity (W8), and its
 * tilt and paper fixed by its quest id (W7), so a redraw never reshuffles the board; the countdown to the
 * shown tab's rollover (W9, X21); and the chosen notice (W13).
 */

import { questDefinition, type QuestDef, type QuestRarity } from "@/data/quests";
import {
  NOTICE_BOARD,
  questsDoneOnBoard,
  questsInProgressFor,
  questsOffered,
  questsReadyFor,
  type HeldQuestView,
  type QuestDefinitions,
  type QuestListView,
  type QuestStoreState,
} from "@/stores/questStore";
import { boardCountdown } from "./boardTimeLeft";

// ---- the board's rows and tabs (FS-S7HGK R22, §Change X22, X23), moved from the card's questTalk.ts ----

/** One of the board's rows under a tab, in R22's order, with its state: a quest ready, held in progress, available, or done. */
export type BoardRow =
  | { kind: "offer"; quest: QuestDef }
  | { kind: "ready" | "progress"; quest: HeldQuestView }
  | { kind: "done"; quest: QuestDef };

/** What the board's rows read of the quest list: its done quests too (FS-S7HGK R16). */
export type BoardRowsView = QuestListView & Partial<Pick<QuestStoreState, "board_done">>;

/** The notice board's two tabs (FS-S7HGK §Change X22, owner 2026-12-12), one per cadence, in the order they stand. */
export type BoardTab = "daily" | "weekly";

const BOARD_TAB_ORDER: readonly BoardTab[] = ["daily", "weekly"];

const BOARD_TAB_LABEL: Readonly<Record<BoardTab, string>> = { daily: "Daily", weekly: "Weekly" };

/** An empty tab's faint line, in place of its notices (owner, 2026-12-12; W12). */
export const BOARD_TAB_EMPTY: Readonly<Record<BoardTab, string>> = { daily: "No notices today.", weekly: "No notices this week." };

/** The tab a board quest stands under: its cadence, and one with none is daily (X1). */
export function boardTabOf(quest: QuestDef): BoardTab {
  return quest.cadence === "weekly" ? "weekly" : "daily";
}

/** A tab as the window draws it: its words, the mark beside them, and whether its notices are shown. */
export interface BoardTabView {
  tab: BoardTab;
  label: string;
  mark?: "?" | "!";
  chosen: boolean;
}

/**
 * The board's tabs, `chosen` shown (owner, 2026-12-12): each wears "?" while one of its quests is ready to
 * turn in, else "!" while one is available, else nothing: the board's overhead mark's rule (X23) over that
 * tab's quests alone, so a player on Daily sees that Weekly has something.
 */
export function boardTabs(view: BoardRowsView, chosen: BoardTab, definitions: QuestDefinitions = questDefinition): BoardTabView[] {
  return BOARD_TAB_ORDER.map((tab) => {
    const rows = boardRows(view, definitions, tab);
    const mark = rows.some((r) => r.kind === "ready") ? "?" : rows.some((r) => r.kind === "offer") ? "!" : undefined;
    return { tab, label: BOARD_TAB_LABEL[tab], ...(mark ? { mark } : {}), chosen: tab === chosen };
  });
}

/**
 * The notice board's rows under one tab (FS-S7HGK R22, §Change X22), the player's postings of that cadence
 * with their state: each board quest ready to turn in, then each held in progress (every board quest has an
 * in-progress line, R8, so a held one from an earlier period, out of the posting, has its row too), then each
 * available posting, then each done in the current board period. Talk objectives never name the board (R8).
 */
export function boardRows(view: BoardRowsView, definitions: QuestDefinitions, tab: BoardTab): BoardRow[] {
  const under = (quest: QuestDef) => boardTabOf(quest) === tab;
  return [
    ...questsReadyFor(view, NOTICE_BOARD, definitions)
      .filter((q) => under(q.definition))
      .map((quest): BoardRow => ({ kind: "ready", quest })),
    ...questsInProgressFor(view, NOTICE_BOARD, definitions)
      .filter((q) => under(q.definition))
      .map((quest): BoardRow => ({ kind: "progress", quest })),
    ...questsOffered(view, NOTICE_BOARD, definitions)
      .filter(under)
      .map((quest): BoardRow => ({ kind: "offer", quest })),
    ...questsDoneOnBoard(view, definitions)
      .filter(under)
      .map((quest): BoardRow => ({ kind: "done", quest })),
  ];
}

// ---- the window's notices (W7–W13) ----

/** A notice's state (W11): available as W7 has it, taken (held in progress), ready to turn in, or done this period. */
export type NoticeState = "available" | "taken" | "ready" | "done";

/** A notice's rarity (W1, W8): one of the five; a board quest that carries none is drawn common. */
export type NoticeRarity = Exclude<QuestRarity, "">;

/** A notice's paper (W7): fresh, or yellowed. */
export type NoticePaper = "fresh" | "yellowed";

/** The five rarities in words, lowest first: the details pane names a notice's rarity so its colour is never alone (W8). */
export const RARITY_WORD: Readonly<Record<NoticeRarity, string>> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

/** One board quest as a notice pinned on the board (W7, W8, W11). */
export interface Notice {
  /** Its quest's id. */
  id: string;
  name: string;
  summary: string;
  rarity: NoticeRarity;
  state: NoticeState;
  /** Its tilt in degrees, slightly askew either way, fixed by its quest id. */
  tilt: number;
  paper: NoticePaper;
}

/** What a row's kind is as a notice's state (W11). */
const STATE_OF: Readonly<Record<BoardRow["kind"], NoticeState>> = {
  offer: "available",
  progress: "taken",
  ready: "ready",
  done: "done",
};

/** A notice tilts at least this far and at most this far, either way, in degrees. */
const TILT_LEAST = 0.8;
const TILT_MOST = 3.5;

/** FNV-1a over a quest id: a whole number fixed by the id alone, so the same id always lies the same way. */
export function noticeSeed(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A notice's tilt and paper, by its quest id (W7): between 0.8 and 3.5 degrees either way, fresh or yellowed. */
export function noticeLie(id: string): { tilt: number; paper: NoticePaper } {
  const seed = noticeSeed(id);
  const side = seed & 1 ? 1 : -1;
  const reach = ((seed >>> 1) % 1000) / 999;
  const tilt = side * (TILT_LEAST + reach * (TILT_MOST - TILT_LEAST));
  return { tilt: Math.round(tilt * 100) / 100, paper: (seed >>> 11) & 1 ? "yellowed" : "fresh" };
}

/** A board row as its notice (W7, W8, W11). */
export function noticeOf(row: BoardRow): Notice {
  const quest = row.kind === "offer" || row.kind === "done" ? row.quest : row.quest.definition;
  return {
    id: quest.id,
    name: quest.name,
    summary: quest.summary,
    rarity: quest.rarity || "common",
    state: STATE_OF[row.kind],
    ...noticeLie(quest.id),
  };
}

/** The window as it stands: the tabs, the countdown, the shown tab's notices or its empty line, and the chosen notice. */
export interface NoticeBoardView {
  /** The tab shown. */
  tab: BoardTab;
  tabs: BoardTabView[];
  /** "New notices in 3h 12m" to the shown tab's rollover (W9, X21); none without `board_rollovers`. */
  countdown: string | null;
  /** The shown tab's notices in R22's order (W10). */
  notices: Notice[];
  /** The empty tab's faint line (W12); none while the tab has notices. */
  empty: string | null;
  /** The chosen notice's quest id (W13); none on an empty tab. */
  chosen: string | null;
}

/** What the window reads of the quest store: the list, its done quests and its rollover moments. */
export type NoticeBoardSource = BoardRowsView & Partial<Pick<QuestStoreState, "board_rollovers">>;

/**
 * The window from the quest store now (W9–W13), `tab` shown and `chosen` the notice chosen before: kept while
 * it still stands on the tab, else the tab's first (the window opening, a tab flipped and a chosen notice
 * that left all hand it none or one gone), none on an empty tab. The countdown reads `now`, the client's
 * clock, for display only (X19).
 */
export function noticeBoardView(
  source: NoticeBoardSource,
  tab: BoardTab,
  chosen: string | null,
  now: number,
  definitions: QuestDefinitions = questDefinition,
): NoticeBoardView {
  const notices = boardRows(source, definitions, tab).map(noticeOf);
  const kept = chosen !== null && notices.some((n) => n.id === chosen) ? chosen : (notices[0]?.id ?? null);
  const moment = source.board_rollovers?.[tab];
  return {
    tab,
    tabs: boardTabs(source, tab, definitions),
    countdown: moment === undefined ? null : boardCountdown(moment, now),
    notices,
    empty: notices.length > 0 ? null : BOARD_TAB_EMPTY[tab],
    chosen: kept,
  };
}

/** The other tab: Tab flips to it (W16, X22). */
export function otherTab(tab: BoardTab): BoardTab {
  return tab === "daily" ? "weekly" : "daily";
}

/** What the window draws differs only where this does: a redraw that changes none of it rebuilds nothing. */
export function noticeBoardKey(view: NoticeBoardView): string {
  return JSON.stringify(view);
}
