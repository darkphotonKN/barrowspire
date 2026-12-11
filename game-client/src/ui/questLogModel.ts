/**
 * What the quest log shows (FS-VHYYH §G R48–R50; game-client CONTEXT "Quest log"), read from the quest
 * store (R58) and the golden's definitions (R59): each held quest by name, with a short mark for one ready
 * to turn in or paying out, for the list; the chosen quest's description, each objective's label and
 * progress as `n / count` (a collecting objective's with its source line while unmet, FS-JSMBB R27), its quest rewards with its items named from the golden, its ready mark naming its
 * turn-in NPC or its paying-out line with no controls, for the pane beside the list (R49, owner 2026-12-11);
 * whether each is tracked, and the Track control's hint while three are (owner 2026-12-11); held / cap, and
 * the words for an empty log. The client never counts: progress is the server's, as the
 * store holds it. A board quest with a poster shows "Posted by <name>" under its name in the pane (FS-S7HGK
 * R21), and a board quest in progress or ready its time left after it, "Daily · 3h 12m left", by the clock it is
 * handed (FS-S7HGK §Change X20). Which quest is chosen is the UI's alone, never the store's. Pure, no Phaser:
 * `QuestLogPanel` draws it.
 */

import { questLog, type QuestDefinitions, type QuestObjectiveView, type QuestStoreState } from "@/stores/questStore";
import { postedBy, questDefinition, type QuestDef, type QuestRewards } from "@/data/quests";
import { npcName } from "@/data/npcNames";
import { ActionType, type QuestState } from "@/assets/types/client";
import { TRACK_CAP } from "@/stores/questTrackStore";
import { timeLeftLabel, timeLeftUrgent } from "./boardTimeLeft";

/** The window's one title (FS-3EBCA R20). Never "journal": that is the archer's page (CONTEXT). */
export const QUEST_LOG_TITLE = "Quest Log";
/** The log with no quest held (R49). */
export const NO_QUESTS = "You hold no quests.";
/** A quest paying out (R49): its rewards are on their way, as the server's words for it say. */
export const PAYING_OUT = "Its rewards are on their way.";
/** The abandon control (R50), and its confirm's question and answers. */
export const ABANDON = "Abandon";
export const ABANDON_ASK = "Abandon this quest? Its progress is lost.";
export const KEEP = "Keep";

/** The Track control (owner 2026-12-11): it keeps the quest in the quest tracker; and its hint while three are tracked. */
export const TRACK = "Track";
export const TRACK_FULL = "Three quests are tracked.";

/** A list row's short marks (R49): a quest ready to turn in, and one paying out. */
export const READY_MARK = "Ready";
export const PAYING_MARK = "Paying out";

/** A ready quest's mark (R49), naming whom to return to. */
export const readyLine = (npc: string) => `Ready to turn in. Return to ${npc}.`;

/** One objective as the log shows it: its label, `n / count`, and whether it is met. */
export interface QuestObjectiveLine {
  label: string;
  progress: string;
  met: boolean;
  /**
   * A collecting objective's source line, where its quest item comes from, shown under it in smaller type
   * while it is not met (FS-JSMBB R27); absent on every other line. Its label is its item's name already.
   */
  source?: string;
}

/** One held quest as the log shows it. */
export interface QuestEntryView {
  id: string;
  name: string;
  /** "Posted by <the poster's name>" under the name, for a board quest with a poster (FS-S7HGK R21); none. */
  postedBy: string | null;
  /** A board quest's time left, after its "Posted by" line (FS-S7HGK §Change X20); none for any other, or paying out. */
  timeLeft: string | null;
  /** Its time left in its last 30 minutes: drawn red (owner, 2026-12-12). */
  timeLeftUrgent: boolean;
  description: string;
  /**
   * The quest's notes: each met objective's note, in the objectives' order, shown under the description; they grow
   * as the quest's stages are reached (R49; owner, 2026-12-11, at the browser check).
   */
  notes: string[];
  state: QuestState;
  /** Its list row's short mark: ready to turn in, or paying out; none while in progress. */
  mark: string | null;
  objectives: QuestObjectiveLine[];
  /** Its quest rewards in one line; none when it gives none. */
  rewards: string | null;
  /** The ready mark naming the turn-in NPC, or the paying-out line; none while in progress. */
  status: string | null;
  /** In progress or ready to turn in: it has the abandon control (R50). Paying out: no controls (R49). */
  abandonable: boolean;
  /** Kept in the quest tracker (owner 2026-12-11). */
  tracked: boolean;
}

/** The whole log. */
export interface QuestLogView {
  /** Held / cap (R49); empty until the first quest list says the cap. */
  held: string;
  entries: QuestEntryView[];
  /** The quest shown beside the list: the one chosen while it is held, else the first; none with none held. */
  selected: string | null;
  /** The Track control's hint while three quests are tracked, an untracked one's control held; none. */
  trackFull: string | null;
  /** The empty log's words, or none while a quest is held. */
  empty: string | null;
  /** The quest whose abandon is being asked (R50); none. */
  asking: string | null;
  /** The server's words for a refused abandon, shown under the quests; none. */
  refusal: string | null;
}

/** What the log reads of the store. */
export type QuestLogSource = Pick<QuestStoreState, "held" | "available" | "cap" | "refusal"> &
  Partial<Pick<QuestStoreState, "board_rollovers">>;

/**
 * A quest's rewards in one line (R49): its gold, its experience and each item by the name the golden
 * carries, more than one with its count; none for a quest that gives nothing.
 */
export function rewardLine(rewards: QuestRewards): string | null {
  const parts: string[] = [];
  if (rewards.gold > 0) parts.push(`${rewards.gold} gold`);
  if (rewards.experience > 0) parts.push(`${rewards.experience} experience`);
  for (const item of rewards.items) parts.push(item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name);
  return parts.length > 0 ? `Rewards: ${parts.join(" · ")}` : null;
}

/**
 * A held quest's objectives as the log's pane shows them (R49), and the notice board's details pane (FS-S7HGK
 * §Change W14): each shown objective's label and `n / count`, whether it is met, and a collecting objective's
 * source line while it is not (FS-JSMBB R27). `objectives` are the shown ones (`HeldQuestView`), so a quest done
 * in order gives its steps up to the current one.
 */
export function objectiveLines(definition: QuestDef, objectives: readonly QuestObjectiveView[]): QuestObjectiveLine[] {
  return objectives.map(({ label, count, progress }, i) => {
    const source = definition.objectives[i].source;
    const met = progress >= count;
    return { label, progress: `${Math.min(progress, count)} / ${count}`, met, ...(source && !met ? { source } : {}) };
  });
}

/**
 * The log for the store's state now (R49, R50), `asking` the quest whose abandon is being asked and
 * `selected` the quest last chosen in the list, at the client's clock `now` (a board quest's time left, FS-S7HGK
 * §Change X19). A void quest, one the golden has no definition for, is not
 * shown and takes no slot (R9).
 */
export function questLogView(
  source: QuestLogSource,
  asking: string | null = null,
  selected: string | null = null,
  tracked: readonly string[] = [],
  definitions: QuestDefinitions = questDefinition,
  named: (npcId: string) => string = npcName,
  now: number = Date.now(),
): QuestLogView {
  const entries = questLog(source, definitions).map(({ definition, state, objectives }): QuestEntryView => ({
    id: definition.id,
    name: definition.name,
    postedBy: postedBy(definition, named),
    timeLeft: timeLeftLabel(definition, state, source.board_rollovers, now),
    timeLeftUrgent: timeLeftUrgent(definition, state, source.board_rollovers, now),
    description: definition.description,
    notes: definition.objectives.filter((o, i) => i < objectives.length && objectives[i].progress >= o.count).map((o) => o.note),
    state,
    mark: state === "ready_to_turn_in" ? READY_MARK : state === "paying_out" ? PAYING_MARK : null,
    objectives: objectiveLines(definition, objectives),
    rewards: rewardLine(definition.rewards),
    status: state === "ready_to_turn_in" ? readyLine(named(definition.turn_in)) : state === "paying_out" ? PAYING_OUT : null,
    abandonable: state !== "paying_out",
    tracked: tracked.includes(definition.id),
  }));
  const refused = source.refusal?.command === ActionType.AbandonQuest ? source.refusal.message : null;
  return {
    held: source.cap > 0 ? `Held ${entries.length} / ${source.cap}` : "",
    entries,
    selected: entries.find((e) => e.id === selected)?.id ?? entries[0]?.id ?? null,
    trackFull: entries.filter((e) => e.tracked).length >= TRACK_CAP ? TRACK_FULL : null,
    empty: entries.length === 0 ? NO_QUESTS : null,
    asking: asking !== null && entries.some((e) => e.id === asking && e.abandonable) ? asking : null,
    refusal: refused || null,
  };
}

/** The log as a key: two views with the same key draw the same. */
export function questLogKey(view: QuestLogView): string {
  return JSON.stringify(view);
}

/** One page of the list: which page it is of how many, and the titles on it from `first`. */
export interface ListPage {
  page: number;
  pages: number;
  first: number;
  count: number;
}

/**
 * The list's page (R49 with the cap of 20, R21): `count` titles, `perPage` to a page, `page` kept to the
 * pages there are; or, given `showing`, the page that title stands on. One empty page for none.
 */
export function listPage(count: number, perPage: number, page: number, showing?: number): ListPage {
  const per = Math.max(1, perPage);
  const pages = Math.max(1, Math.ceil(count / per));
  const wanted = showing !== undefined && showing >= 0 ? Math.floor(showing / per) : page;
  const at = Math.max(0, Math.min(pages - 1, wanted));
  const first = at * per;
  return { page: at, pages, first, count: Math.max(0, Math.min(per, count - first)) };
}
