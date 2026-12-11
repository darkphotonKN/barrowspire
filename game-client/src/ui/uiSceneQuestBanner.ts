/**
 * The UI scene's quest complete banner (FS-VHYYH R57; owner, 2026-12-11, at the browser check): the
 * banner of each quest the socket finds made ready (the ready notice's `quest`, said on `questNotices` as
 * its notice line is), drawn on the UI scene, shared by every world, so the hub, a field and a run all
 * show it, over the HUD, the quest log and the notice board window, under the record, the letter and the menu. Its chime plays as each banner enters; quests made ready
 * in quick succession wait their turn (`QuestBannerQueue`). A progress or a turn-in's notice shows none,
 * nor does the `quest_list` sent at a seat, which says no notice at all. Nothing shows while no world is
 * reported, and a world's banner and queue go as it leaves, as its notices do (FS-TQZ5J A2 R34).
 *
 * Phaser-free: the UI scene hands it the drawing (`drawQuestBanner` on itself) and its clock.
 */

import { QUEST_BANNER, QuestBannerQueue, type BannerTimer, type ShownBanner } from "./questBannerModel";
import { questNotices, type QuestNotice, type QuestNoticeChannel } from "./questNotices";
import type { UiBridge, WorldReport } from "./uiBridge";

export class UiQuestBannerSlot {
  private readonly queue: QuestBannerQueue;
  /** The world the banners standing and waiting were said in. */
  private saidIn: WorldReport | null = null;

  constructor(
    private readonly bridge: Pick<UiBridge, "world" | "play">,
    draw: (name: string, gone: () => void) => ShownBanner,
    later: (ms: number, run: () => void) => BannerTimer,
  ) {
    this.queue = new QuestBannerQueue((name, gone) => {
      // the chime as the banner enters, a queued one's at its own turn
      this.bridge.play(QUEST_BANNER.sound);
      return draw(name, gone);
    }, later);
  }

  /**
   * A quest notice: a turn-in's, naming its quest, shows that quest's banner, now or in turn; any other,
   * nothing (owner, 2026-12-11, at the browser check: the banner shows as the reward is taken).
   */
  hear(notice: QuestNotice): void {
    if (notice.kind !== "rewarded" || !notice.quest) return;
    const report = this.bridge.world;
    if (!report) return;
    if (report !== this.saidIn) this.queue.clear();
    this.saidIn = report;
    this.queue.say(notice.quest);
  }

  /** The world's report heard again, or none as it leaves: another world's banners go. */
  sync(): void {
    if (this.bridge.world !== this.saidIn) this.clear();
  }

  /** The logical view changed: the banner stands at the new top centre. */
  relayout(): void {
    this.queue.relayout();
  }

  /** Every banner down and the queue empty: the UI scene's end. */
  destroy(): void {
    this.clear();
  }

  private clear(): void {
    this.queue.clear();
    this.saidIn = null;
  }
}

/**
 * The slot hearing the quest notices said from now on and the worlds' reports. Returns the stop.
 */
export function hearQuestBanners(
  slot: UiQuestBannerSlot,
  bridge: Pick<UiBridge, "onWorld">,
  channel: Pick<QuestNoticeChannel, "listen"> = questNotices,
): () => void {
  const stopNotices = channel.listen((notice) => slot.hear(notice));
  const stopWorld = bridge.onWorld(() => slot.sync());
  return () => {
    stopNotices();
    stopWorld();
  };
}
