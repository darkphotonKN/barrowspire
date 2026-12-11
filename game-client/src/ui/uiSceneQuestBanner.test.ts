import { describe, expect, it } from "vitest";
import type { ActionEffect } from "@/audio/uiSounds";
import { QUEST_BANNER, type BannerTimer } from "./questBannerModel";
import { createQuestNoticeChannel, type QuestNotice } from "./questNotices";
import { GameUiBridge, NO_FACTS, type World, type WorldReport } from "./uiBridge";
import { UiQuestBannerSlot, hearQuestBanners } from "./uiSceneQuestBanner";

// FS-VHYYH R57 (owner, 2026-12-11, at the browser check): the quest complete banner on the UI scene, in
// every world, said as the ready notice is said and never for a progress or a turn-in's notice, its chime
// as each enters, one at a time, gone with its world.

// the banner shows on the turn-in itself (owner, 2026-12-11, at the browser check), not as a quest becomes ready
const ready = (quest: string): QuestNotice => ({ kind: "rewarded", text: `${quest} turned in: 150 gold.`, received: true, quest });

function onBanners() {
  const bridge = new GameUiBridge();
  const played: ActionEffect[] = [];
  bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
  const events: string[] = [];
  const goners = new Map<string, () => void>();
  const timers: (() => void)[] = [];
  const later = (_ms: number, run: () => void): BannerTimer => {
    timers.push(run);
    return { remove: () => void timers.splice(timers.indexOf(run), 1) };
  };
  const slot = new UiQuestBannerSlot(
    bridge,
    (name, gone) => {
      events.push(`show ${name}`);
      goners.set(name, gone);
      return { takeDown: () => void events.push(`down ${name}`), relayout: () => void events.push(`relayout ${name}`) };
    },
    later,
  );
  const channel = createQuestNoticeChannel();
  const stop = hearQuestBanners(slot, bridge, channel);
  const report = (world: World): WorldReport => {
    const r: WorldReport = {
      world,
      windows: () => ({ letter: false }),
      blockers: () => ({ dialogue: false }),
      facts: () => NO_FACTS,
      answer: () => {},
    };
    bridge.report(r);
    return r;
  };
  const tick = () => timers.splice(0).forEach((run) => run());
  return { bridge, slot, channel, stop, report, events, played, goners, tick };
}

describe("the UI scene's quest complete banner (FS-VHYYH R57, owner 2026-12-11)", () => {
  it.each(["hub", "field", "run"] as const)("should show the banner and play its chime as a quest is turned in in the %s", (world) => {
    const { channel, report, events, played } = onBanners();
    report(world);

    channel.say(ready("Thin the Dead"));

    expect(events).toEqual(["show Thin the Dead"]);
    expect(played).toEqual([QUEST_BANNER.sound]);
  });

  it("should show nothing for an objective's progress or a turn-in's rewards", () => {
    const { channel, report, events, played } = onBanners();
    report("field");

    channel.say({ kind: "progress", text: "Spire monsters put down: 4 / 15" });
    channel.say({ kind: "rewarded", text: "Thin the Dead turned in: 150 gold." });
    channel.say({ kind: "rewarded", text: "owed rewards paid at a seat, naming no quest", received: true });
    channel.say({ kind: "ready", text: "Thin the Dead is ready to turn in." });

    expect(events).toEqual([]);
    expect(played).toEqual([]);
  });

  it("should show nothing while no world is reported", () => {
    const { channel, events, played } = onBanners();
    channel.say(ready("Thin the Dead"));
    expect(events).toEqual([]);
    expect(played).toEqual([]);
  });

  it("should queue quests turned in in quick succession, each chiming as it enters, not as it is queued", () => {
    const { channel, report, events, played, goners, tick } = onBanners();
    report("run");

    channel.say(ready("Thin the Dead"));
    channel.say(ready("Come Back Alive"));
    expect(events).toEqual(["show Thin the Dead"]);
    expect(played).toEqual([QUEST_BANNER.sound]);

    goners.get("Thin the Dead")!();
    tick();
    expect(events).toEqual(["show Thin the Dead", "show Come Back Alive"]);
    expect(played).toEqual([QUEST_BANNER.sound, QUEST_BANNER.sound]);
  });

  it("should take the banner down and drop the queue as its world leaves or another reports", () => {
    const { bridge, channel, report, events, tick } = onBanners();
    report("field");
    channel.say(ready("Thin the Dead"));
    channel.say(ready("Come Back Alive"));

    report("hub");
    expect(events).toEqual(["show Thin the Dead", "down Thin the Dead"]);
    tick();

    channel.say(ready("The Gravedigger's Bell"));
    bridge.left("hub");
    expect(events.slice(2)).toEqual(["show The Gravedigger's Bell", "down The Gravedigger's Bell"]);
  });

  it("should keep the banner as the same world reports again", () => {
    const { bridge, channel, report, events } = onBanners();
    report("hub");
    channel.say(ready("Thin the Dead"));
    bridge.changed();
    expect(events).toEqual(["show Thin the Dead"]);
  });

  it("should lay the banner out with the view, and take it down and hear nothing once stopped", () => {
    const { slot, stop, channel, report, events, played } = onBanners();
    report("hub");
    channel.say(ready("Thin the Dead"));
    slot.relayout();
    stop();
    slot.destroy();
    channel.say(ready("Come Back Alive"));

    expect(events).toEqual(["show Thin the Dead", "relayout Thin the Dead", "down Thin the Dead"]);
    expect(played).toEqual([QUEST_BANNER.sound]);
  });
});
