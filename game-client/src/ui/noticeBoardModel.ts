/**
 * The notice board window's model (FS-S7HGK §Change: The notice board window, W7–W13; game-client CONTEXT
 * "Notice board window", "Notice"): what the window shows from the quest store as it stands, Phaser-free.
 *
 * The board's rows per tab and their order (`boardRows`, R22), the tabs' marks (`boardTabs`, X22, X23) and the
 * empty lines (`BOARD_TAB_EMPTY`) are the pure functions the board's card was built on (slices 9 and 15),
 * moved here unchanged as the card went: the window reuses them, never rewrites them. On them the window's
 * own: each row as a notice with its state (available, taken, ready, done, W11), its rarity (W8), and its
 * tilt and paper fixed by its quest id (W7), so a redraw never reshuffles the board; the countdown to the
 * shown tab's rollover (W9, X21); and the chosen notice (W13). For the chosen notice, its details pane (W14):
 * its words, its objectives as the quest log words them, its rewards with each item's icon and item tip as the
 * client reads them from the item's name; and its action (W15), with the wait on a command sent and a refusal's
 * words.
 */

import { ActionType } from "@/assets/types/client";
import { npcName } from "@/data/npcNames";
import { postedBy, questDefinition, type QuestDef, type QuestItemReward, type QuestRarity } from "@/data/quests";
import { itemView, type ItemView } from "@/items/itemView";
import { potionSize } from "@/items/potionSize";
import { itemIcon, type ItemIconName } from "@/render/art/itemIcons";
import { iconLook, type IconLook } from "@/render/art/potionLooks";
import {
  NOTICE_BOARD,
  questsDoneOnBoard,
  questsInProgressFor,
  questsOffered,
  questsReadyFor,
  type HeldQuestView,
  type QuestDefinitions,
  type QuestListView,
  type QuestCommandRefusal,
  type QuestStoreState,
} from "@/stores/questStore";
import { boardCountdown, boardCountdownUrgent, timeLeftLabel, timeLeftUrgent } from "./boardTimeLeft";
import { objectiveLines } from "./questLogModel";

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

/**
 * A notice's paper (W7): every paper old and worn, in one of three hues of one brightness, so none reads dimmer
 * than another (owner, 2026-12-12): pale, warm, or ashen.
 */
export type NoticePaper = "pale" | "warm" | "ashen";

const PAPERS: readonly NoticePaper[] = ["pale", "warm", "ashen"];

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

/** A notice's tilt and paper, by its quest id (W7): between 0.8 and 3.5 degrees either way, and one of the three papers. */
export function noticeLie(id: string): { tilt: number; paper: NoticePaper } {
  const seed = noticeSeed(id);
  const side = seed & 1 ? 1 : -1;
  const reach = ((seed >>> 1) % 1000) / 999;
  const tilt = side * (TILT_LEAST + reach * (TILT_MOST - TILT_LEAST));
  return { tilt: Math.round(tilt * 100) / 100, paper: PAPERS[(seed >>> 11) % PAPERS.length] };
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
  /** The countdown in its last 30 minutes: drawn red (owner, 2026-12-12). */
  countdownUrgent: boolean;
  /** The shown tab's notices in R22's order (W10). */
  notices: Notice[];
  /** The empty tab's faint line (W12); none while the tab has notices. */
  empty: string | null;
  /** The chosen notice's quest id (W13); none on an empty tab. */
  chosen: string | null;
  /** The chosen notice's details pane (W14, W15); none on an empty tab. */
  details: NoticeDetails | null;
}

/** What the window reads of the quest store: the list, its done quests, its rollover moments and the last refusal. */
export type NoticeBoardSource = BoardRowsView & Partial<Pick<QuestStoreState, "board_rollovers" | "refusal">>;

/** How the pane is drawn beside the store: whether a command of the window's waits, and whose name an NPC id is. */
export interface NoticePaneOptions {
  /** A command sent from the window and not yet answered: the action is held (W15). */
  waiting?: boolean;
  /** An NPC's name by its id, for "Posted by": the NPC names table's. */
  named?: (npcId: string) => string;
}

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
  pane: NoticePaneOptions = {},
): NoticeBoardView {
  const rows = boardRows(source, definitions, tab);
  const notices = rows.map(noticeOf);
  const kept = chosen !== null && notices.some((n) => n.id === chosen) ? chosen : (notices[0]?.id ?? null);
  const row = rows[notices.findIndex((n) => n.id === kept)];
  const moment = source.board_rollovers?.[tab];
  return {
    tab,
    tabs: boardTabs(source, tab, definitions),
    countdown: moment === undefined ? null : boardCountdown(moment, now),
    countdownUrgent: moment !== undefined && boardCountdownUrgent(moment, now),
    notices,
    empty: notices.length > 0 ? null : BOARD_TAB_EMPTY[tab],
    chosen: kept,
    details: row ? noticeDetails(row, source, now, pane) : null,
  };
}

// ---- the details pane (W14) and its action (W15) ----

/** The pane's action words (W15). */
export const ACCEPT = "Accept";
export const TURN_IN = "Turn in";

/** The commands the window sends (W15), the card's: whose refusals it shows and clears. */
export type NoticeCommand = typeof ActionType.AcceptQuest | typeof ActionType.TurnInQuest;
const WINDOW_COMMANDS: readonly string[] = [ActionType.AcceptQuest, ActionType.TurnInQuest];

/** One objective in the pane: its label, its `n / count` while the quest is held, met, and a collecting one's source line. */
export interface NoticeObjective {
  label: string;
  /** `n / count` while held; none on an available or a done notice, whose label carries its count. */
  progress: string | null;
  met: boolean;
  source?: string;
}

/** One reward item (W14): its name and quantity, the bag's icon and look for it, and its item tip where its name tells one. */
export interface NoticeRewardItem {
  name: string;
  quantity: number;
  icon: ItemIconName;
  look: IconLook;
  /** The bag's item tip for a sized potion, over what its name tells (`itemView`); none for any other, whose tip is its name. */
  tip: ItemView | null;
}

/** The pane's action (W15): Accept on an available notice, Turn in on a ready one, held while a command waits. */
export interface NoticeAction {
  command: NoticeCommand;
  label: string;
  waiting: boolean;
}

/** The chosen notice's details pane, top to bottom (W14), and its action (W15). */
export interface NoticeDetails {
  id: string;
  name: string;
  rarity: NoticeRarity;
  /** Its rarity in words, in its colour, so the colour is never alone (W8). */
  rarityWord: string;
  /** "Posted by <name>" for a quest with a poster (R21); none. */
  postedBy: string | null;
  /** "Daily · 3h 12m left" while held in progress or ready, with `board_rollovers` (X20); none. */
  timeLeft: string | null;
  /** Its time left in its last 30 minutes: drawn red (owner, 2026-12-12). */
  timeLeftUrgent: boolean;
  description: string;
  objectives: NoticeObjective[];
  gold: number;
  experience: number;
  items: NoticeRewardItem[];
  /** None while in progress (its progress shows) or done (read only). */
  action: NoticeAction | null;
  /** The server's words refusing the window's command for this quest (W15); none. */
  refusal: string | null;
}

/** The pane for a board row (W14, W15). */
function noticeDetails(row: BoardRow, source: NoticeBoardSource, now: number, pane: NoticePaneOptions): NoticeDetails {
  const held = row.kind === "ready" || row.kind === "progress" ? row.quest : undefined;
  const quest = row.kind === "offer" || row.kind === "done" ? row.quest : row.quest.definition;
  const rarity = quest.rarity || "common";
  const command = row.kind === "offer" ? ActionType.AcceptQuest : row.kind === "ready" ? ActionType.TurnInQuest : null;
  return {
    id: quest.id,
    name: quest.name,
    rarity,
    rarityWord: RARITY_WORD[rarity],
    postedBy: postedBy(quest, pane.named ?? npcName),
    timeLeft: held ? timeLeftLabel(quest, held.state, source.board_rollovers, now) : null,
    timeLeftUrgent: !!held && timeLeftUrgent(quest, held.state, source.board_rollovers, now),
    description: quest.description,
    objectives: held ? objectiveLines(quest, held.objectives) : unheldObjectives(quest, row.kind === "done"),
    gold: quest.rewards.gold,
    experience: quest.rewards.experience,
    items: quest.rewards.items.map(rewardItem),
    action: command && { command, label: command === ActionType.AcceptQuest ? ACCEPT : TURN_IN, waiting: pane.waiting ?? false },
    refusal: windowRefusal(source.refusal) && source.refusal?.quest_id === quest.id ? source.refusal.message : null,
  };
}

/**
 * A quest's objectives not held (W14): each label with its count when more than one. A stepped quest (`in_order`)
 * shows its steps up to the current one: its first while available, every one once done.
 */
function unheldObjectives(quest: QuestDef, done: boolean): NoticeObjective[] {
  const shown = quest.in_order && !done ? quest.objectives.slice(0, 1) : quest.objectives;
  return shown.map((o) => ({ label: o.count > 1 ? `${o.label}: ${o.count}` : o.label, progress: null, met: false }));
}

/**
 * A reward item as the client reads it from its name (W14): the golden carries its template id, name and quantity
 * only, so its icon is the bag's resolver over its name (`itemIcon`; a sized potion's size, FS-P9G8R) and its tip the
 * bag's item tip over what the name tells: a sized potion, a consumable, with its size and heal. Any other item's tip
 * is its name (`buildNameTip`): the window guesses no kind; one it cannot place is drawn `generic` (Edge States).
 */
export function rewardItem(reward: QuestItemReward): NoticeRewardItem {
  const item = { item_id: "", entity_id: "", name: reward.name, quantity: reward.quantity };
  return {
    name: reward.name,
    quantity: reward.quantity,
    icon: itemIcon({ name: reward.name }),
    look: iconLook({ name: reward.name }),
    tip: potionSize(item) ? itemView({ ...item, item_type: "consumable" }) : null,
  };
}

/** Whether a refusal is of the window's commands (W15), the ones it shows and clears; another piece's is left alone. */
export function windowRefusal(refusal: QuestCommandRefusal | null | undefined): refusal is QuestCommandRefusal {
  return !!refusal && WINDOW_COMMANDS.includes(refusal.command);
}

/** A command of the window's sent and not yet answered (W15): the list and the refusal it was sent under. */
export interface NoticeWait {
  command: NoticeCommand;
  questId: string;
  available: readonly string[];
  refusal: QuestCommandRefusal | null;
}

/** The wait on `command` for `questId`, taken from the store as it stands just before the command goes. */
export function noticeWait(command: NoticeCommand, questId: string, state: Pick<QuestStoreState, "available" | "refusal">): NoticeWait {
  return { command, questId, available: state.available, refusal: state.refusal };
}

/**
 * How a wait stands now (W15), as the card judged it: `refused` by a new refusal. A turn-in is answered by a new
 * quest list (every list replaces the available ids, a progress does not). An accept is `taken` by a new list that
 * holds the quest; while the store still waits on it (`accepting`, FS-JSMBB R23) a list without it (a rollover's
 * push landing between the accept and its answer) is no answer, so the button is not armed for a second accept;
 * once the store lets it go it is `answered` by a new list, or `dropped` with none (the socket let it go as it
 * closed, a reconnect, FS-JSMBB Edge States). Else still `waiting`.
 */
export function waitOutcome(
  wait: NoticeWait,
  state: Pick<QuestStoreState, "available" | "refusal" | "held" | "accepting">,
): "waiting" | "refused" | "taken" | "answered" | "dropped" {
  if (state.refusal !== wait.refusal) return "refused";
  const listed = state.available !== wait.available;
  if (wait.command !== ActionType.AcceptQuest) return listed ? "answered" : "waiting";
  if (listed && state.held.some((q) => q.quest_id === wait.questId)) return "taken";
  if (state.accepting === wait.questId) return "waiting";
  return listed ? "answered" : "dropped";
}

/** The other tab: Tab flips to it (W16, X22). */
export function otherTab(tab: BoardTab): BoardTab {
  return tab === "daily" ? "weekly" : "daily";
}

/** What the window draws differs only where this does: a redraw that changes none of it rebuilds nothing. */
export function noticeBoardKey(view: NoticeBoardView): string {
  return JSON.stringify(view);
}
