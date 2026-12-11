/**
 * The quest notices (FS-VHYYH R57; stories 5, 16): a passing line when an objective advances, when a
 * quest becomes ready to turn in, and for what a turn-in gave. The words are the client's, written from
 * the quest messages with the golden's names and labels (R59); the client never counts (R58).
 *
 * The socket hears the messages, which outlive any world, and says each line on `questNotices`. The UI
 * scene, shared by every world, says it through the UI bridge in the reported world's notice look
 * (`sayQuestNotices`), so the hub, a field and a run each draw it as their own notices are drawn. Only a
 * live `quest_progress` gives a progress or ready line: the `quest_list` sent at a seat gives none.
 * Phaser-free.
 */

import type {
  HeldQuestPayload,
  QuestProgressPayload,
  QuestRewardedItem,
  QuestRewardedPayload,
} from "@/assets/types/client";
import { questDefinition, type QuestDef } from "@/data/quests";
import type { NoticeLook, UiBridge, World } from "./uiBridge";

/** What a quest notice says: an objective's count, a quest ready to turn in, or a turn-in's rewards. */
export type QuestNoticeKind = "progress" | "ready" | "rewarded";

export interface QuestNotice {
  kind: QuestNoticeKind;
  text: string;
  /**
   * A turn-in's quest, by its golden name: the quest complete banner's words, said on the turn-in itself,
   * never on owed rewards paid at a later seat nor as the quest becomes ready (R57; owner, 2026-12-11, at
   * the browser check: the banner shows as the reward is taken, not as the objectives are met).
   */
  quest?: string;
  /**
   * A rewarded notice's: whether this step put anything in hand (gold, experience or a named item), so
   * the reward's coins sound; false when it all went to the mailbox or is still on its way (R57, owner
   * 2026-12-11, at the quests browser check).
   */
  received?: boolean;
}

/** Where a notice finds a quest's definition: the golden's by default. */
type Definitions = (id: string) => QuestDef | undefined;

/**
 * The line for a live `quest_progress`, read against the held quests as they stood before it: the ready
 * line when it moves the quest to ready to turn in (one line carrying the objective's new count too, R57), else the objective's
 * label and new `n / count` when its count went up. Nothing for a quest not held, an objective it lacks,
 * a quest without a definition (void, R9), or a count that did not move.
 */
export function progressNotice(
  before: { held: readonly HeldQuestPayload[] },
  msg: QuestProgressPayload,
  definitions: Definitions = questDefinition,
): QuestNotice | null {
  const held = before.held.find((q) => q.quest_id === msg.quest_id);
  const definition = definitions(msg.quest_id);
  const objective = definition?.objectives[msg.objective];
  if (!held || !definition || !objective || msg.objective >= held.progress.length) return null;
  if (msg.state === "ready_to_turn_in" && held.state !== "ready_to_turn_in") {
    return {
      kind: "ready",
      text: `${objective.label}: ${msg.progress} / ${objective.count}. ${definition.name} is ready to turn in.`,
    };
  }
  if (msg.progress <= (held.progress[msg.objective] ?? 0)) return null;
  return { kind: "progress", text: `${objective.label}: ${msg.progress} / ${objective.count}` };
}

/**
 * The line for a `quest_rewarded` (R47): the gold, experience and items this step gave, items named from
 * the quest's golden rewards (one the golden does not name is left out); the gold sent to the mailbox
 * instead (ADR-0124); for a quest still paying out, that the rest is on its way. Nothing for a quest
 * without a definition.
 */
export function rewardedNotice(msg: QuestRewardedPayload, definitions: Definitions = questDefinition): QuestNotice | null {
  const definition = definitions(msg.quest_id);
  if (!definition) return null;
  const parts: string[] = [];
  if (msg.given.gold > 0) parts.push(`${msg.given.gold} gold`);
  if (msg.given.experience > 0) parts.push(`${msg.given.experience} experience`);
  for (const item of msg.given.items) {
    const name = definition.rewards.items.find((r) => r.template_id === item.template_id)?.name;
    if (name && item.quantity > 0) parts.push(item.quantity > 1 ? `${name} x${item.quantity}` : name);
  }
  const turnedIn = `${definition.name} turned in`;
  const received = parts.length > 0;
  // the banner's words, on the turn-in itself alone
  const quest = msg.at_turn_in ? { quest: definition.name } : {};
  const mailedGold = msg.mailed?.gold ?? 0;
  if (mailedGold > 0) {
    const lines = [received ? `${turnedIn}: ${parts.join(", ")}.` : `${turnedIn}.`, `${mailedGold} gold was sent to your mailbox.`];
    if (msg.state === "paying_out") lines.push("The rest is on its way.");
    return { kind: "rewarded", text: lines.join(" "), received, ...quest };
  }
  if (msg.state === "paying_out") {
    return {
      kind: "rewarded",
      text: received ? `${turnedIn}: ${parts.join(", ")}. The rest is on its way.` : `${turnedIn}. Its rewards are on their way.`,
      received,
      ...quest,
    };
  }
  return { kind: "rewarded", text: received ? `${turnedIn}: ${parts.join(", ")}.` : `${turnedIn}.`, received, ...quest };
}

/**
 * A quest notice's look: the town's line in every world, a run's included, whatever the notice says
 * (FS-VHYYH R57; owner, 2026-12-11, at the quests browser check: quest notices look the same
 * everywhere, never the run's coloured notification).
 */
export function questNoticeLook(world: World): NoticeLook {
  return world === "run" ? { world, line: true } : { world };
}

/** Where quest notices are said and heard: the socket says, the UI scene listens. */
export interface QuestNoticeChannel {
  /** A notice to show; null (a message that gives none) is dropped. */
  say(notice: QuestNotice | null): void;
  /** Hears every notice said from now on; the return stops it. */
  listen(listener: (notice: QuestNotice) => void): () => void;
}

export function createQuestNoticeChannel(): QuestNoticeChannel {
  const listeners = new Set<(notice: QuestNotice) => void>();
  return {
    say(notice) {
      if (!notice) return;
      for (const listener of [...listeners]) listener(notice);
    },
    listen(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The app's quest notices. */
export const questNotices = createQuestNoticeChannel();

/**
 * The UI scene's quest notices: each said through the bridge in the reported world's look, nothing while
 * no world is reported. The return stops it.
 */
export function sayQuestNotices(
  bridge: Pick<UiBridge, "world" | "notice">,
  channel: Pick<QuestNoticeChannel, "listen"> = questNotices,
): () => void {
  return channel.listen((notice) => {
    const world = bridge.world?.world;
    if (world) bridge.notice({ text: notice.text, look: questNoticeLook(world) });
  });
}

// ---- the message's guard ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function isRewardedItem(v: unknown): v is QuestRewardedItem {
  return isObject(v) && typeof v.template_id === "string" && isCount(v.quantity);
}

/** A `quest_rewarded` the client can word; a malformed one is dropped. */
export function isQuestRewarded(payload: unknown): payload is QuestRewardedPayload {
  if (!isObject(payload) || typeof payload.quest_id !== "string") return false;
  if (payload.state !== "done" && payload.state !== "paying_out") return false;
  const given = payload.given;
  const mailed = payload.mailed;
  return (
    isObject(given) &&
    isCount(given.gold) &&
    isCount(given.experience) &&
    Array.isArray(given.items) &&
    given.items.every(isRewardedItem) &&
    (mailed === undefined || (isObject(mailed) && isCount(mailed.gold))) &&
    (payload.at_turn_in === undefined || typeof payload.at_turn_in === "boolean")
  );
}
