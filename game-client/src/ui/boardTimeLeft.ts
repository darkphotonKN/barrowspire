/**
 * A board quest's time left (FS-S7HGK §Change X19–X21; game-client CONTEXT "Time left"): the time to the
 * rollover moment of its cadence that the quest list carries (`board_rollovers`), by the client's own clock,
 * for display only. The client judges no period by it: what is held, posted and done is only what the
 * server's list says, so a label at or past its moment reads "<1m" until the fresh list lands (Edge States:
 * the client's clock is off). Pure, no Phaser: the quest tracker, the quest log and the notice board's card
 * read it. A label is drawn red in its last 30 minutes, "<1m" included (`urgentTimeLeft`, owner 2026-12-12); that
 * boundary is a whole minute too, so the same minute's redraw turns it.
 *
 * Every rollover falls on a whole minute of unix time and the time left is rounded down, so a time left reads
 * differently only as the clock passes a whole minute: a shown label is redrawn as it does
 * ({@link timeLeftSpan}).
 */

import type { BoardRollovers, QuestState } from "@/assets/types/client";
import type { QuestDef } from "@/data/quests";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The time left, rounded down (X20): a day or more "<d>d <h>h", an hour or more "<h>h <m>m", a minute or
 * more "<m>m", and below a minute, or once the moment has passed, "<1m". Never negative.
 */
export function timeLeft(ms: number): string {
  if (ms < MINUTE) return "<1m";
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

const CADENCE_LABEL = { daily: "Daily", weekly: "Weekly" } as const;

/** The held states that wear a time left (X20): in progress and ready to turn in, never paying out. */
const LABELLED: readonly QuestState[] = ["in_progress", "ready_to_turn_in"];

/**
 * A held quest's time left label (X20), "Daily · 3h 12m left" or "Weekly · 3d 4h left": its cadence and the
 * time from `now` to that cadence's rollover. None for a quest paying out, one the board does not give (no
 * cadence), or a list without `board_rollovers` (X19).
 */
export function timeLeftLabel(
  quest: Pick<QuestDef, "cadence">,
  state: QuestState,
  rollovers: BoardRollovers | null | undefined,
  now: number,
): string | null {
  if (!rollovers || !quest.cadence || !LABELLED.includes(state)) return null;
  return `${CADENCE_LABEL[quest.cadence]} · ${timeLeft(rollovers[quest.cadence] - now)} left`;
}

/** A time left turns red in its last 30 minutes, the moment itself and past it ("<1m") included (owner, 2026-12-12). */
export const URGENT_TIME_LEFT_MS = 30 * MINUTE;

/** Whether a time left of `ms` is in its last 30 minutes (owner, 2026-12-12): 30m00s is, 30m01s is not. */
export function urgentTimeLeft(ms: number): boolean {
  return ms <= URGENT_TIME_LEFT_MS;
}

/** Whether a held quest's time left label (`timeLeftLabel`) is drawn red: it wears one, in its last 30 minutes. */
export function timeLeftUrgent(
  quest: Pick<QuestDef, "cadence">,
  state: QuestState,
  rollovers: BoardRollovers | null | undefined,
  now: number,
): boolean {
  if (!rollovers || !quest.cadence || !LABELLED.includes(state)) return false;
  return urgentTimeLeft(rollovers[quest.cadence] - now);
}

/** Whether the notice board's countdown to `moment` is drawn red: in its last 30 minutes. */
export function boardCountdownUrgent(moment: number, now: number): boolean {
  return urgentTimeLeft(moment - now);
}

/** The notice board's countdown line (X21): "New notices in <time>", to `moment` from `now`. */
export function boardCountdown(moment: number, now: number): string {
  return `New notices in ${timeLeft(moment - now)}`;
}

/**
 * Which span of the clock `now` is in, over which every time left reads the same: each runs from just past one
 * whole minute to the next whole minute, inclusive, as a rounded-down time to a whole minute does.
 */
export function timeLeftSpan(now: number): number {
  return Math.ceil(now / MINUTE);
}
