/**
 * What the quest tracker shows (FS-VHYYH §G, owner 2026-12-11; game-client CONTEXT "Quest tracker"): the
 * tracked quests, in the log's order, each by name; under it one line per objective, its label and
 * `n / count`, a met one in the safe tone; a quest ready to turn in, one line naming whom to return to; a
 * quest paying out, its paying-out line. A board quest in progress or ready wears its time left under its name,
 * "Daily · 3h 12m left" (FS-S7HGK §Change X20), by the clock it is handed. Its header names it, and folded it
 * shows the header alone. Nothing at all while no held quest is tracked. Read from the quest store (R58) and the tracked quests; the client
 * never counts. Pure, no Phaser: `QuestTracker` draws it.
 */

import {
  questLog,
  type QuestDefinitions,
  type QuestStoreState,
} from "@/stores/questStore";
import { questDefinition } from "@/data/quests";
import { npcName } from "@/data/npcNames";
import { PAYING_OUT } from "./questLogModel";
import { timeLeftLabel, timeLeftUrgent } from "./boardTimeLeft";

/** The tracker's header, and its fold mark: open, and folded. */
export const TRACKER_TITLE = "Quests";
export const TRACKER_FOLD_OPEN = "▾";
export const TRACKER_FOLD_SHUT = "▸";
/** A ready quest's line: whom to return to. */
export const returnLine = (npc: string) => `Return to ${npc}`;

/** One line under a tracked quest's name; `met` in the safe tone. */
export interface TrackerLine {
  text: string;
  met: boolean;
}

export interface TrackedQuestView {
  id: string;
  name: string;
  /** A board quest's time left, under its name (FS-S7HGK §Change X20); none for any other, or paying out. */
  timeLeft: string | null;
  /** Its time left in its last 30 minutes: drawn red (owner, 2026-12-12). */
  timeLeftUrgent: boolean;
  lines: TrackerLine[];
}

export interface QuestTrackerView {
  title: string;
  folded: boolean;
  /** The tracked quests, none while folded. */
  quests: TrackedQuestView[];
}

/**
 * The tracker for the store's quests and the `tracked` ones at the client's clock `now` (a board quest's time
 * left, X19); none while no held quest is tracked.
 */
export function questTrackerView(
  source: Pick<QuestStoreState, "held" | "available"> & Partial<Pick<QuestStoreState, "board_rollovers">>,
  tracked: readonly string[],
  folded: boolean,
  definitions: QuestDefinitions = questDefinition,
  named: (npcId: string) => string = npcName,
  now: number = Date.now(),
): QuestTrackerView | null {
  const shown = questLog(source, definitions).filter((q) =>
    tracked.includes(q.definition.id),
  );
  if (shown.length === 0) return null;
  const quests = shown.map(
    ({ definition, state, objectives }): TrackedQuestView => ({
      id: definition.id,
      name: definition.name,
      timeLeft: timeLeftLabel(definition, state, source.board_rollovers, now),
      timeLeftUrgent: timeLeftUrgent(definition, state, source.board_rollovers, now),
      lines:
        state === "ready_to_turn_in"
          ? [{ text: returnLine(named(definition.turn_in)), met: true }]
          : state === "paying_out"
            ? [{ text: PAYING_OUT, met: false }]
            : // a quest done in order: its current step alone, the last shown (owner, 2026-12-11)
              (definition.in_order ? objectives.slice(-1) : objectives).map(
                ({ label, count, progress }) => ({
                  text: `${label} ${Math.min(progress, count)} / ${count}`,
                  met: progress >= count,
                }),
              ),
    }),
  );
  return { title: TRACKER_TITLE, folded, quests: folded ? [] : quests };
}
