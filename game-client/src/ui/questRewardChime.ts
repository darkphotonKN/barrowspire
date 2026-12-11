/**
 * The reward's coins (FS-VHYYH R57; owner, 2026-12-11, at the quests browser check): a turn-in that puts
 * something in hand, gold, experience or an item, sounds a handful of coins as its notice is said, once
 * the server has given it, never at the Turn in press (which keeps its own confirm). A turn-in that put
 * nothing in hand, its gold all mailed or all still on its way, sounds nothing: the town's envelope has
 * its own sound for the letter. Every other notice stays silent (FS-WDM0X: notices play no sound).
 */

import type { UiEffect } from "@/audio/uiSounds";
import { questNotices, type QuestNoticeChannel } from "./questNotices";
import type { UiBridge } from "./uiBridge";

/** The coins' sound, one of the loaded interface effects. */
export const QUEST_REWARD_SOUND = "quest_reward" satisfies UiEffect;

/** Sounds the coins for each rewarded notice said from now on that put something in hand. Returns the stop. */
export function hearQuestRewards(
  bridge: Pick<UiBridge, "world" | "play">,
  channel: Pick<QuestNoticeChannel, "listen"> = questNotices,
): () => void {
  return channel.listen((notice) => {
    if (notice.kind === "rewarded" && notice.received && bridge.world) bridge.play(QUEST_REWARD_SOUND);
  });
}
