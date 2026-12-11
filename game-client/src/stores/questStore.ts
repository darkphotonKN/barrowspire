import { createStore, type StoreApi } from "zustand";
import {
  ActionType,
  type BoardRollovers,
  type HeldQuestPayload,
  type QuestListPayload,
  type QuestProgressPayload,
  type QuestRefusalReason,
  type QuestState,
} from "@/assets/types/client";
import { questDefinition, type QuestDef, type QuestItemDef, type QuestObjectiveDef } from "@/data/quests";

/**
 * The quest store (FS-VHYYH R58; game-client CONTEXT "Quest store"): the client's copy of the server's
 * quest list, which the quest log, the quest log icon's mark, the quest markers and the dialogue rows
 * all read (ADR-0085 D2: app state fed by `SocketManager`, which no world's field holds).
 *
 * The server is its only writer: a `quest_list` replaces it (R28), a `quest_progress` moves one
 * objective and the quest's state (R29). The client never counts a fact itself; it shows progress as
 * the server sends it. The client keeps one thing of its own beside it: the accept it sent and is
 * waiting on (`accepting`), so the quest list that answers it can be told from one sent at a seat
 * (FS-JSMBB R23). It lives outside any scene, so a list that arrives while a world's art is still
 * loading is kept here and drawn by whichever piece mounts next (FS-VHYYH Edge States). The client
 * only empties it: when the character leaves for the roster and when one is entered from it (R19),
 * never on a scene's start, as a refresh can seat the character and send its list before the menu
 * stands up.
 *
 * What the player sees comes through the selectors below, which pair each id with its definition from
 * the golden (R59) and drop any quest the golden has no definition for: void, on this side as on the
 * server's (R9).
 */

/** The quest commands, each answered on its own action when refused (R25). */
export const QUEST_COMMANDS = [ActionType.AcceptQuest, ActionType.AbandonQuest, ActionType.TurnInQuest] as const;
export type QuestCommand = (typeof QUEST_COMMANDS)[number];

const QUEST_STATES: readonly QuestState[] = ["in_progress", "ready_to_turn_in", "paying_out"];

const QUEST_REFUSAL_REASONS: readonly QuestRefusalReason[] = [
  "unknown_quest",
  "not_available",
  "not_here",
  "log_full",
  "not_held",
  "not_ready",
  "bag_full",
  "try_again",
  "busy",
];

/**
 * The last quest command the server refused (R25), for the card that sent it: the command, the quest
 * it answers, the server's words to show (R55), and the reason to switch on, null for a reason the
 * client does not know.
 */
export interface QuestCommandRefusal {
  command: QuestCommand;
  quest_id: string;
  message: string;
  reason: QuestRefusalReason | null;
}

export interface QuestStoreState {
  /** The held quests as the server last sent them, in its order (quest id order). */
  held: HeldQuestPayload[];
  /** The ids of the quests available to the character (R20), in the server's order. */
  available: string[];
  /**
   * The ids of the character's board quests done in the current board period (FS-S7HGK R16), in the
   * server's order: the notice board's done rows. The client keeps no period of its own (R23).
   */
  board_done: string[];
  /**
   * The next daily and weekly rollover moments the last quest list carried (FS-S7HGK §Change X16), for the time
   * left alone (X19); null before a list carries them, or when one sent them malformed. Never a period judged.
   */
  board_rollovers: BoardRollovers | null;
  /** The most quests the character may hold (R21); 0 until the first quest list. */
  cap: number;
  /** The last refused quest command, until a reader clears it. */
  refusal: QuestCommandRefusal | null;
  /**
   * The quest the player last sent an accept for, until a quest list holds it or the accept is refused:
   * the list that answers it is the player's own accept (FS-JSMBB R23), never one sent at a seat. Null.
   */
  accepting: string | null;
  /** A `quest_list`: the whole list, replacing what was held (R28). */
  apply: (list: QuestListPayload) => void;
  /**
   * A `quest_progress`: one objective's new count and the quest's state (R29). One for a quest not
   * held, or an objective it does not have, changes nothing.
   */
  progress: (msg: QuestProgressPayload) => void;
  /** A quest command refused (R25); a refused accept is no longer waited on. */
  refuse: (refusal: QuestCommandRefusal) => void;
  /** The player sent an accept for this quest (R21): the quest list that holds it answers it. */
  sentAccept: (questId: string) => void;
  /**
   * The socket closed: an accept still waited on is let go, so the list a reconnect or a handoff
   * seats the character with never says what it gave (FS-JSMBB Edge States). Mirrors the quest
   * card's own wait (questTalk `waiting`), which the card drops on its own terms.
   */
  dropAccept: () => void;
  clearRefusal: () => void;
  /**
   * The character left (for the roster, or another character chosen there): the whole list and any
   * refusal let go, as before the first list, so one character's quests never show for another (R19).
   * The next seat's quest list is the new character's (R28).
   */
  clear: () => void;
}

export function createQuestStore(): StoreApi<QuestStoreState> {
  return createStore<QuestStoreState>()((set) => ({
    held: [],
    available: [],
    board_done: [],
    board_rollovers: null,
    cap: 0,
    refusal: null,
    accepting: null,
    apply: (list) =>
      set((state) => ({
        held: list.held.map((q) => ({ ...q, progress: [...q.progress] })),
        available: [...list.available],
        board_done: [...(list.board_done ?? [])],
        board_rollovers: rolloversOf(list.board_rollovers),
        cap: list.cap,
        // answered once the list holds it; a list without it (a seat's, before the answer) keeps it waiting
        accepting: list.held.some((q) => q.quest_id === state.accepting) ? null : state.accepting,
      })),
    progress: (msg) =>
      set((state) => {
        const at = state.held.findIndex((q) => q.quest_id === msg.quest_id);
        if (at < 0 || msg.objective >= state.held[at].progress.length) return state;
        const held = [...state.held];
        const progress = [...held[at].progress];
        progress[msg.objective] = msg.progress;
        held[at] = { ...held[at], state: msg.state, progress };
        return { held };
      }),
    refuse: (refusal) =>
      set((state) => ({ refusal, accepting: refusal.command === ActionType.AcceptQuest ? null : state.accepting })),
    sentAccept: (questId) => set({ accepting: questId }),
    dropAccept: () => set({ accepting: null }),
    clearRefusal: () => set({ refusal: null }),
    clear: () => set({ held: [], available: [], board_done: [], board_rollovers: null, cap: 0, refusal: null, accepting: null }),
  }));
}

/** The app's quest store. The socket writes it; the quest pieces read it. */
export const useQuestStore = createQuestStore();

// ---- selectors: pure reads of the store with the definitions ----

/** What a selector reads of the store. */
export type QuestListView = Pick<QuestStoreState, "held" | "available">;

/** Where a selector finds a quest's definition: the golden's by default. */
export type QuestDefinitions = (id: string) => QuestDef | undefined;

/** One objective of a held quest as the player sees it: its label, its count and the server's progress. */
export interface QuestObjectiveView {
  label: string;
  count: number;
  progress: number;
}

/**
 * A held quest with its definition: what the log and the dialogue rows draw. Its `objectives` are the ones the
 * player sees, in the definition's order: every one, or for a quest done in order the steps up to the first
 * not yet met, so `objectives[i]` is the definition's `objectives[i]` while it is shown.
 */
export interface HeldQuestView {
  definition: QuestDef;
  state: QuestState;
  objectives: QuestObjectiveView[];
}

/** How many of a quest's objectives the player sees: all, or for one done in order up to its first unmet step. */
function shownSteps(definition: QuestDef, progress: readonly number[]): number {
  if (!definition.in_order) return definition.objectives.length;
  const current = definition.objectives.findIndex((o, i) => (progress[i] ?? 0) < o.count);
  return current < 0 ? definition.objectives.length : current + 1;
}

/** The quest log's rows (R49): every held quest with a definition, in the list's order. */
export function questLog(view: QuestListView, definitions: QuestDefinitions = questDefinition): HeldQuestView[] {
  const rows: HeldQuestView[] = [];
  for (const held of view.held) {
    const definition = definitions(held.quest_id);
    if (!definition) continue;
    rows.push({
      definition,
      state: held.state,
      objectives: definition.objectives
        .slice(0, shownSteps(definition, held.progress))
        .map((o, i) => ({ label: o.label, count: o.count, progress: held.progress[i] ?? 0 })),
    });
  }
  return rows;
}

/** The available quests an NPC gives (R54, R55), in the list's order. */
export function questsOffered(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): QuestDef[] {
  return view.available.map((id) => definitions(id)).filter((d): d is QuestDef => d?.giver === npcId);
}

/** The held quests ready to turn in to an NPC (R54, R55). */
export function questsReadyFor(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): HeldQuestView[] {
  return questLog(view, definitions).filter((q) => q.state === "ready_to_turn_in" && q.definition.turn_in === npcId);
}

/** The held quests in progress turned in to an NPC that has an in-progress line for them (R55). */
export function questsInProgressFor(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): HeldQuestView[] {
  return questLog(view, definitions).filter(
    (q) => q.state === "in_progress" && q.definition.turn_in === npcId && !!q.definition.quest_lines.in_progress,
  );
}

/** Whether an objective is a talk with this NPC that has words for it (R55). */
const talksWith = (o: QuestObjectiveDef, npcId: string) => o.kind === "npc_talked" && o.filter.npc === npcId && !!o.line;

/**
 * The talk objective of a quest that names this NPC and has words for it (R55): what the NPC says when the
 * player raises the quest on its card. None when the quest asks for no talk with them.
 */
export function talkObjective(definition: QuestDef, npcId: string): QuestObjectiveDef | undefined {
  return definition.objectives.find((o) => talksWith(o, npcId));
}

/**
 * The held quests in progress that still ask the player to talk to this NPC (R55): a talk objective naming
 * it, with a line, shown (for a quest done in order, its current step) and whose progress is below its
 * count. Each is a talk row on the NPC's card, and the NPC's question mark (R54).
 */
export function questsToTalkAbout(view: QuestListView, npcId: string, definitions: QuestDefinitions = questDefinition): HeldQuestView[] {
  return questLog(view, definitions).filter(
    (q) =>
      q.state === "in_progress" &&
      q.definition.objectives.some((o, i) => talksWith(o, npcId) && i < q.objectives.length && q.objectives[i].progress < o.count),
  );
}

/** The notice board's NPC id: a board quest's giver and turn-in NPC (FS-S7HGK R2, R4). */
export const NOTICE_BOARD = "notice_board";

/**
 * The board quests done in the current board period (FS-S7HGK R16), each id of `board_done` with its
 * definition, in the server's order: the notice board's done rows (R22). One the golden lacks is void (R9).
 * A view without `board_done` has none.
 */
export function questsDoneOnBoard(
  view: Partial<Pick<QuestStoreState, "board_done">>,
  definitions: QuestDefinitions = questDefinition,
): QuestDef[] {
  return (view.board_done ?? []).map((id) => definitions(id)).filter((d): d is QuestDef => d !== undefined);
}

/** Whether any held quest is ready to turn in: the quest log icon's mark (R53). */
export function anyReady(view: QuestListView, definitions: QuestDefinitions = questDefinition): boolean {
  return questLog(view, definitions).some((q) => q.state === "ready_to_turn_in");
}

/** How many quests the log holds, against the store's `cap` (R49); a void quest takes no slot (R9). */
export function heldCount(view: QuestListView, definitions: QuestDefinitions = questDefinition): number {
  return questLog(view, definitions).length;
}

/** A quest item the character carries (FS-JSMBB R7-R9): drawn from its quest's state and progress, never kept (ADR-0126). */
export interface CarriedQuestItem {
  questId: string;
  /** Its quest's name, as the golden carries it: the tip's "Quest item · <quest>" (R19). */
  questName: string;
  item: QuestItemDef;
  /** Named by a delivering objective (carried once) or a collecting one (carried as its progress) (R2). */
  kind: "delivery" | "collected";
  /** 1 for a delivery item; a collected item's progress, from 1, never past its objective's count. */
  count: number;
  /** A collected item's source line, its collecting objective's (R3); none for a delivery item. */
  source: string | null;
}

/** The held states a quest's items are carried in (R7): not paying out; a done quest is never sent. */
const CARRYING: readonly QuestState[] = ["in_progress", "ready_to_turn_in"];

/**
 * The quest items the character carries (FS-JSMBB R7-R9): for each held quest in progress or ready to turn
 * in that has a definition, in the list's order (the quest log's), its items in the definition's order. A
 * delivery item while the objective that delivers it is not met; a collected item while its objective's
 * progress is at least 1, that many. Nothing for a quest paying out or void (R9), nor an item no objective
 * names. Read from the server's progress alone: the client never counts (R58).
 */
export function carriedQuestItems(view: Pick<QuestListView, "held">, definitions: QuestDefinitions = questDefinition): CarriedQuestItem[] {
  const carried: CarriedQuestItem[] = [];
  for (const held of view.held) {
    if (!CARRYING.includes(held.state)) continue;
    const definition = definitions(held.quest_id);
    if (!definition) continue;
    for (const item of definition.quest_items) {
      const at = definition.objectives.findIndex((o) => o.delivers === item.id || o.collects === item.id);
      if (at < 0) continue;
      const objective = definition.objectives[at];
      const progress = Math.min(held.progress[at] ?? 0, objective.count);
      const delivery = objective.delivers === item.id;
      const count = delivery ? (progress < objective.count ? 1 : 0) : progress;
      if (count < 1) continue;
      carried.push({
        questId: definition.id,
        questName: definition.name,
        item,
        kind: delivery ? "delivery" : "collected",
        count,
        source: delivery ? null : (objective.source ?? null),
      });
    }
  }
  return carried;
}

// ---- the messages' guards ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isQuestState = (v: unknown): v is QuestState => QUEST_STATES.includes(v as QuestState);

function isHeldQuest(v: unknown): v is HeldQuestPayload {
  return isObject(v) && typeof v.quest_id === "string" && isQuestState(v.state) && Array.isArray(v.progress) && v.progress.every(isCount);
}

const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === "string");

/**
 * A quest list's rollover moments as the store keeps them (FS-S7HGK §Change X16, X19): both whole unix ms, or
 * none. Never a reason to drop the list: a server without them, or one sending them malformed, shows no time left.
 */
function rolloversOf(v: unknown): BoardRollovers | null {
  return isObject(v) && Number.isSafeInteger(v.daily) && Number.isSafeInteger(v.weekly)
    ? { daily: v.daily as number, weekly: v.weekly as number }
    : null;
}

/**
 * A `quest_list` the store can take; a malformed one is dropped. One without `board_done` is none done. Its
 * `board_rollovers` is not judged here: absent or malformed, it is none ({@link rolloversOf}).
 */
export function isQuestList(payload: unknown): payload is QuestListPayload {
  return (
    isObject(payload) &&
    Array.isArray(payload.held) &&
    payload.held.every(isHeldQuest) &&
    isIdList(payload.available) &&
    (payload.board_done === undefined || isIdList(payload.board_done)) &&
    isCount(payload.cap)
  );
}

/** A `quest_progress` the store can take; a malformed one is dropped. */
export function isQuestProgress(payload: unknown): payload is QuestProgressPayload {
  return (
    isObject(payload) &&
    typeof payload.quest_id === "string" &&
    isCount(payload.objective) &&
    isCount(payload.progress) &&
    isQuestState(payload.state)
  );
}

/** A refused action as the socket reads it (`MessageError` in SocketManager). */
export interface RefusedAction {
  action: string;
  error: string;
  message?: string;
  reason?: string;
  payload?: Record<string, unknown>;
}

/** A quest command's refusal (R25), or null for an action that is not a quest command. */
export function questRefusalOf(info: RefusedAction): QuestCommandRefusal | null {
  const command = QUEST_COMMANDS.find((c) => c === info.action);
  if (!command) return null;
  const questId = info.payload?.quest_id;
  const reason = QUEST_REFUSAL_REASONS.find((r) => r === info.reason) ?? null;
  return {
    command,
    quest_id: typeof questId === "string" ? questId : "",
    message: info.message ?? info.error,
    reason,
  };
}
