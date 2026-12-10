/**
 * What the quest log shows (FS-VHYYH §G R48–R50; game-client CONTEXT "Quest log"), read from the quest
 * store (R58) and the golden's definitions (R59): each held quest by name with its description, each
 * objective's label and progress as `n / count`, its quest rewards with its items named from the golden, a
 * quest ready to turn in marked and naming its turn-in NPC, a quest paying out saying its rewards are on
 * their way with no controls, held / cap, and the words for an empty log. The client never counts: progress
 * is the server's, as the store holds it. Pure, no Phaser: `QuestLogPanel` draws it.
 */

import type { RunKeyBinding } from "@/scenes/runActions";
import { questLog, type QuestDefinitions, type QuestStoreState } from "@/stores/questStore";
import { questDefinition, type QuestRewards } from "@/data/quests";
import { npcName } from "@/data/npcNames";
import { ActionType, type QuestState } from "@/assets/types/client";

/**
 * The quest log's key in every world (R48): a tunable, read by whatever binds it (`keydown-${key}`) and
 * whatever shows it (the corner icon's label, the run's controls panel, R52, R60).
 */
export const QUEST_LOG_KEY = { key: "J", label: "J" } as const satisfies RunKeyBinding;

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

/** A ready quest's mark (R49), naming whom to return to. */
export const readyLine = (npc: string) => `Ready to turn in. Return to ${npc}.`;

/** One objective as the log shows it: its label, `n / count`, and whether it is met. */
export interface QuestObjectiveLine {
  label: string;
  progress: string;
  met: boolean;
}

/** One held quest as the log shows it. */
export interface QuestEntryView {
  id: string;
  name: string;
  description: string;
  state: QuestState;
  objectives: QuestObjectiveLine[];
  /** Its quest rewards in one line; none when it gives none. */
  rewards: string | null;
  /** The ready mark naming the turn-in NPC, or the paying-out line; none while in progress. */
  status: string | null;
  /** In progress or ready to turn in: it has the abandon control (R50). Paying out: no controls (R49). */
  abandonable: boolean;
}

/** The whole log. */
export interface QuestLogView {
  /** Held / cap (R49); empty until the first quest list says the cap. */
  held: string;
  entries: QuestEntryView[];
  /** The empty log's words, or none while a quest is held. */
  empty: string | null;
  /** The quest whose abandon is being asked (R50); none. */
  asking: string | null;
  /** The server's words for a refused abandon, shown under the quests; none. */
  refusal: string | null;
}

/** What the log reads of the store. */
export type QuestLogSource = Pick<QuestStoreState, "held" | "available" | "cap" | "refusal">;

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
 * The log for the store's state now (R49, R50), `asking` the quest whose abandon is being asked. A void
 * quest, one the golden has no definition for, is not shown and takes no slot (R9).
 */
export function questLogView(
  source: QuestLogSource,
  asking: string | null = null,
  definitions: QuestDefinitions = questDefinition,
  named: (npcId: string) => string = npcName,
): QuestLogView {
  const entries = questLog(source, definitions).map(({ definition, state, objectives }): QuestEntryView => ({
    id: definition.id,
    name: definition.name,
    description: definition.description,
    state,
    objectives: objectives.map(({ label, count, progress }) => ({
      label,
      progress: `${Math.min(progress, count)} / ${count}`,
      met: progress >= count,
    })),
    rewards: rewardLine(definition.rewards),
    status: state === "ready_to_turn_in" ? readyLine(named(definition.turn_in)) : state === "paying_out" ? PAYING_OUT : null,
    abandonable: state !== "paying_out",
  }));
  const refused = source.refusal?.command === ActionType.AbandonQuest ? source.refusal.message : null;
  return {
    held: source.cap > 0 ? `Held ${entries.length} / ${source.cap}` : "",
    entries,
    empty: entries.length === 0 ? NO_QUESTS : null,
    asking: asking !== null && entries.some((e) => e.id === asking && e.abandonable) ? asking : null,
    refusal: refused || null,
  };
}

/** The log as a key: two views with the same key draw the same. */
export function questLogKey(view: QuestLogView): string {
  return JSON.stringify(view);
}

/**
 * How the log's quests fall into pages (R49 with the cap of 20, R21): each entry `heights[i]` tall, laid
 * top to bottom `gap` apart in `room`; a page takes entries while they fit, and always at least one, so an
 * entry taller than the room stands alone. The indices of each page's entries; one empty page for none.
 */
export function questPages(heights: readonly number[], room: number, gap: number): number[][] {
  const pages: number[][] = [[]];
  let used = 0;
  heights.forEach((h, i) => {
    const page = pages[pages.length - 1];
    const need = page.length === 0 ? h : used + gap + h;
    if (page.length > 0 && need > room) {
      pages.push([i]);
      used = h;
      return;
    }
    page.push(i);
    used = need;
  });
  return pages;
}
