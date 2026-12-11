import { describe, expect, it } from "vitest";
import type { ActionEffect } from "@/audio/uiSounds";
import { ARRIVAL_CARD } from "./arrivalCard";
import { QUEST_BANNER, type BannerTimer } from "./questBannerModel";
import { QUEST_NOTICE_HOLD, QuestNoticeHold, holdQuestNotices } from "./questNoticeHold";
import { createQuestNoticeChannel, type QuestNotice } from "./questNotices";
import { GameUiBridge, NO_FACTS, type WorldReport } from "./uiBridge";
import { UiQuestBannerSlot, hearQuestBanners } from "./uiSceneQuestBanner";

// FS-VHYYH R57 (owner, 2026-12-11, at the browser check): quest notices wait for the arrival card. While
// the reported world's arrival card is up, the quest complete banner, its chime and the notice lines wait;
// once it has left they play in order, the banner and its ready line at the same moment. A stuck card
// holds them no longer than the cap. With no card up nothing waits.

// the banner's notice is the turn-in's (owner, 2026-12-11): what the hold carries is the same
const ready = (quest: string): QuestNotice => ({ kind: "rewarded", text: `${quest} turned in: 150 gold.`, received: true, quest });
const progress = (n: number): QuestNotice => ({ kind: "progress", text: `Kills: ${n} / 15` });

function onHold() {
  const bridge = new GameUiBridge();
  const played: ActionEffect[] = [];
  bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
  let clock = 0;
  let card = false;
  const report: WorldReport = {
    world: "run",
    windows: () => ({ letter: false }),
    blockers: () => ({ dialogue: false, arrival: card }),
    facts: () => NO_FACTS,
    answer: () => {},
  };
  bridge.report(report);

  const socket = createQuestNoticeChannel();
  const hold = new QuestNoticeHold(bridge, () => clock);
  const stopHold = holdQuestNotices(hold, socket);

  // what reaches the screen, in order: each line as it is said, and each banner as it shows with its chime
  const events: string[] = [];
  hold.listen((notice) => void events.push(`line ${notice.text}`));
  const later = (_ms: number, run: () => void): BannerTimer => ({ remove: () => void run });
  const banners = new UiQuestBannerSlot(
    bridge,
    (name) => {
      events.push(`banner ${name} (${played.at(-1)})`);
      return { takeDown: () => {}, relayout: () => {} };
    },
    later,
  );
  hearQuestBanners(banners, bridge, hold);

  return {
    socket,
    hold,
    stopHold,
    events,
    cardUp: (up: boolean) => void (card = up),
    pass: (ms: number) => {
      clock += ms;
      hold.frame();
    },
  };
}

describe("the quest notices' wait for the arrival card (FS-VHYYH R57, owner 2026-12-11)", () => {
  it("should play a banner and its line at once while no arrival card is up", () => {
    const { socket, events } = onHold();

    socket.say(ready("Thin the Dead"));

    expect(events).toEqual(["line Thin the Dead turned in: 150 gold.", `banner Thin the Dead (${QUEST_BANNER.sound})`]);
  });

  it("should hold a banner said during the card, then play it and its line together once the card has left", () => {
    const { socket, events, cardUp, pass } = onHold();
    cardUp(true);

    socket.say(ready("The First Stair"));
    pass(2000);
    expect(events).toEqual([]);

    cardUp(false);
    pass(16);
    expect(events).toEqual(["line The First Stair turned in: 150 gold.", `banner The First Stair (${QUEST_BANNER.sound})`]);
  });

  it("should hold progress lines too, and play everything held in the order it was said", () => {
    const { socket, events, cardUp, pass } = onHold();
    cardUp(true);

    socket.say(progress(14));
    socket.say(ready("Thin the Dead"));
    cardUp(false);
    socket.say(progress(3));
    expect(events).toEqual([]);

    pass(16);
    expect(events).toEqual([
      "line Kills: 14 / 15",
      "line Thin the Dead turned in: 150 gold.",
      `banner Thin the Dead (${QUEST_BANNER.sound})`,
      "line Kills: 3 / 15",
    ]);
  });

  it("should let a stuck card hold them no longer than the cap", () => {
    const { socket, events, cardUp, pass } = onHold();
    cardUp(true);
    socket.say(ready("Thin the Dead"));

    pass(QUEST_NOTICE_HOLD.capMs - 1);
    expect(events).toEqual([]);

    pass(1);
    expect(events).toHaveLength(2);
    expect(events[1]).toBe(`banner Thin the Dead (${QUEST_BANNER.sound})`);
  });

  it("should count the cap from the first notice held, and play the next said under the card at once after", () => {
    const { socket, events, cardUp, pass } = onHold();
    cardUp(true);
    socket.say(progress(1));
    pass(QUEST_NOTICE_HOLD.capMs);
    expect(events).toEqual(["line Kills: 1 / 15"]);

    socket.say(progress(2));
    pass(QUEST_NOTICE_HOLD.capMs - 1);
    // a new wait starts with the next notice held
    expect(events).toEqual(["line Kills: 1 / 15"]);
  });

  it("should hear the socket no longer once stopped", () => {
    const { socket, stopHold, events } = onHold();
    stopHold();

    socket.say(progress(1));

    expect(events).toEqual([]);
  });

  it("should cap the wait past a card that plays through: its dark, its rise, its hold and its leave", () => {
    const A = ARRIVAL_CARD;
    expect(QUEST_NOTICE_HOLD.capMs).toBeGreaterThan(A.darkHoldMs + A.cardFadeMs + A.cardHoldMs + A.cardLeaveMs);
  });
});
