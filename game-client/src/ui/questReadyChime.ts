/**
 * The ready cue (FS-VHYYH R57; owner, 2026-12-11, at the quests browser check): a quest made ready to turn
 * in sounds a small two-note pluck as its line is said, the turn-in chime's own voice, so the moment is
 * heard without the banner, which waits for the turn-in. It sounds as the line is said, so a line held
 * behind the arrival card sounds as it is let go. Progress lines and a turn-in's line stay silent here
 * (the turn-in has the banner's chime); every other notice plays no sound (FS-WDM0X).
 */

import type { UiEffect } from "@/audio/uiSounds";
import { questNotices, type QuestNoticeChannel } from "./questNotices";
import type { UiBridge } from "./uiBridge";

/** The ready cue's sound, one of the loaded interface effects. */
export const QUEST_READY_SOUND = "quest_ready" satisfies UiEffect;

/** Sounds the cue for each ready notice said from now on. Returns the stop. */
export function hearQuestReady(
  bridge: Pick<UiBridge, "world" | "play">,
  channel: Pick<QuestNoticeChannel, "listen"> = questNotices,
): () => void {
  return channel.listen((notice) => {
    if (notice.kind === "ready" && bridge.world) bridge.play(QUEST_READY_SOUND);
  });
}
