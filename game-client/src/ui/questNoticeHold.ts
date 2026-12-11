/**
 * The quest notices' wait for the arrival card (FS-VHYYH R57; owner, 2026-12-11, at the browser check):
 * a quest made ready as a floor or a place is entered would show its banner over that place's card. While
 * the reported world's arrival card is up (`WorldBlockers.arrival`), every quest notice said waits here:
 * the ready line and its banner, the progress lines and a turn-in's line alike. Once the card has left
 * they go on, in the order they were said, the banner and its ready line at the same moment, as they would
 * have; with no card up they go on at once and nothing changes. A card that never leaves holds them no
 * longer than the cap, counted from the first one held.
 *
 * It stands between the socket's channel and the UI scene's two hearers, the notice lines
 * (`sayQuestNotices`) and the banner (`hearQuestBanners`), which hear it as they would the channel. The
 * arrival card knows nothing of it: the worlds report their card, and this reads the report. Phaser-free:
 * the UI scene hands it its clock and calls `frame` each frame.
 */

import { createQuestNoticeChannel, questNotices, type QuestNotice, type QuestNoticeChannel } from "./questNotices";
import type { UiBridge } from "./uiBridge";

/** The wait's cap: past a whole card (its dark, rise, 3 s hold and leave), short of a stuck one's forever. */
export const QUEST_NOTICE_HOLD = { capMs: 6000 } as const;

export class QuestNoticeHold implements Pick<QuestNoticeChannel, "listen"> {
  private readonly out = createQuestNoticeChannel();
  private waiting: QuestNotice[] = [];
  /** When the first notice waiting began to wait. */
  private since = 0;

  constructor(
    private readonly bridge: Pick<UiBridge, "world">,
    private readonly now: () => number,
    private readonly capMs: number = QUEST_NOTICE_HOLD.capMs,
  ) {}

  /** A notice the socket said: on at once, or after those waiting, while the card is up. */
  hear(notice: QuestNotice): void {
    if (this.waiting.length === 0) {
      if (!this.cardUp()) return this.out.say(notice);
      this.since = this.now();
    }
    this.waiting.push(notice);
  }

  /** The UI scene's frame: what waits goes on once the card has left, or once the cap has passed. */
  frame(): void {
    if (this.waiting.length === 0) return;
    if (this.cardUp() && this.now() - this.since < this.capMs) return;
    const waiting = this.waiting;
    this.waiting = [];
    waiting.forEach((notice) => this.out.say(notice));
  }

  /** Hears every notice as it goes on, from now on; the return stops it. */
  listen(listener: (notice: QuestNotice) => void): () => void {
    return this.out.listen(listener);
  }

  private cardUp(): boolean {
    return !!this.bridge.world?.blockers().arrival;
  }
}

/** The hold hearing the notices the socket says from now on. Returns the stop. */
export function holdQuestNotices(hold: QuestNoticeHold, channel: Pick<QuestNoticeChannel, "listen"> = questNotices): () => void {
  return channel.listen((notice) => hold.hear(notice));
}
