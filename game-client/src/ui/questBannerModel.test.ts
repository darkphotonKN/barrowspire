import { describe, expect, it } from "vitest";
import { NOTICE_BOARD_DEPTH } from "./NoticeBoardPanel";
import { RECORD_DEPTH } from "./SettlementRecord";
import { UI_EFFECTS } from "@/audio/uiSounds";
import { QUEST_BANNER, QuestBannerQueue, questBannerPlate, type BannerTimer, type ShownBanner } from "./questBannerModel";

// FS-VHYYH R57 (owner, 2026-12-11, at the browser check): the quest complete banner's queue and plate,
// Phaser-free: one banner at a time at the top centre, the rest waiting in turn.

function harness() {
  const shown: { name: string; gone: () => void; banner: ShownBanner & { downs: number; relayouts: number } }[] = [];
  const timers: { ms: number; run: () => void; removed: boolean }[] = [];
  const later = (ms: number, run: () => void): BannerTimer => {
    const timer = { ms, run, removed: false };
    timers.push(timer);
    return { remove: () => void (timer.removed = true) };
  };
  const queue = new QuestBannerQueue((name, gone) => {
    const banner = {
      downs: 0,
      relayouts: 0,
      takeDown() {
        this.downs++;
      },
      relayout() {
        this.relayouts++;
      },
    };
    shown.push({ name, gone, banner });
    return banner;
  }, later);
  /** Runs the timers waiting now, as the clock passes them. */
  const tick = () => {
    for (const timer of timers.splice(0)) if (!timer.removed) timer.run();
  };
  return { queue, shown, timers, tick };
}

describe("QuestBannerQueue (FS-VHYYH R57, owner 2026-12-11)", () => {
  it("should show a banner at once when none stands", () => {
    const { queue, shown } = harness();
    queue.say("Thin the Dead");
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead"]);
    expect(queue.current).toBe("Thin the Dead");
  });

  it("should queue banners said in quick succession and show them one after another, a gap between", () => {
    const { queue, shown, timers, tick } = harness();
    queue.say("Thin the Dead");
    queue.say("A Word with the Confessor");
    queue.say("The Gravedigger's Bell");
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead"]);
    expect(queue.queued).toEqual(["A Word with the Confessor", "The Gravedigger's Bell"]);

    shown[0].gone();
    expect(shown).toHaveLength(1);
    expect(timers.map((t) => t.ms)).toEqual([QUEST_BANNER.gapMs]);
    tick();
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead", "A Word with the Confessor"]);

    shown[1].gone();
    tick();
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead", "A Word with the Confessor", "The Gravedigger's Bell"]);
    expect(queue.queued).toEqual([]);
  });

  it("should wait for the gap before a banner said just after one has gone", () => {
    const { queue, shown, tick } = harness();
    queue.say("Thin the Dead");
    queue.say("Come Back Alive");
    shown[0].gone();
    queue.say("The Gravedigger's Bell");
    expect(shown).toHaveLength(1);
    tick();
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead", "Come Back Alive"]);
    expect(queue.queued).toEqual(["The Gravedigger's Bell"]);
  });

  it("should show the next at once when the last has gone and nothing waits", () => {
    const { queue, shown, timers } = harness();
    queue.say("Thin the Dead");
    shown[0].gone();
    expect(timers).toEqual([]);
    queue.say("Come Back Alive");
    expect(shown.map((s) => s.name)).toEqual(["Thin the Dead", "Come Back Alive"]);
  });

  it("should not show the same quest twice while it shows or waits", () => {
    const { queue, shown } = harness();
    queue.say("Thin the Dead");
    queue.say("Thin the Dead");
    queue.say("Come Back Alive");
    queue.say("Come Back Alive");
    expect(shown).toHaveLength(1);
    expect(queue.queued).toEqual(["Come Back Alive"]);
  });

  it("should take the banner down and empty the queue on clear, the gap called off", () => {
    const { queue, shown, timers, tick } = harness();
    queue.say("Thin the Dead");
    queue.say("Come Back Alive");
    queue.clear();
    expect(shown[0].banner.downs).toBe(1);
    expect(queue.current).toBeUndefined();
    expect(queue.queued).toEqual([]);

    queue.say("Thin the Dead");
    queue.say("Come Back Alive");
    shown[1].gone();
    queue.clear();
    expect(timers.every((t) => t.removed)).toBe(true);
    tick();
    expect(shown).toHaveLength(2);
  });

  it("should not hear a banner's late gone after a clear", () => {
    const { queue, shown, tick } = harness();
    queue.say("Thin the Dead");
    queue.clear();
    queue.say("Come Back Alive");
    queue.say("The Gravedigger's Bell");
    shown[0].gone();
    tick();
    expect(queue.current).toBe("Come Back Alive");
    expect(shown).toHaveLength(2);
  });

  it("should lay the standing banner out again with the view", () => {
    const { queue, shown } = harness();
    queue.relayout();
    queue.say("Thin the Dead");
    queue.relayout();
    expect(shown[0].banner.relayouts).toBe(1);
  });
});

describe("questBannerPlate (FS-VHYYH R57, owner 2026-12-11)", () => {
  const VIEW = { width: 1280, height: 720, centerX: 640, centerY: 360 };

  it("should centre the plate across the top of the view, its core wide enough for the words and its ends fading", () => {
    const plate = questBannerPlate(VIEW, 330);
    expect(plate.x).toBe(640);
    expect(plate.top).toBe(QUEST_BANNER.top);
    expect(plate.core).toBe(330 + 2 * QUEST_BANNER.padX);
    expect(plate.width).toBe(plate.core + 2 * QUEST_BANNER.fadeX);
  });

  it("should keep the core at its least for short words", () => {
    expect(questBannerPlate(VIEW, 40).core).toBe(QUEST_BANNER.minCore);
  });

  it("should never run past the view's sides", () => {
    const plate = questBannerPlate({ ...VIEW, width: 800, centerX: 400 }, 900);
    expect(plate.width).toBeLessThanOrEqual(800 - 2 * QUEST_BANNER.margin);
    expect(plate.core).toBeLessThanOrEqual(plate.width - 2 * QUEST_BANNER.fadeX);
  });

  it("should stand below the town's notice line and the run's notification, and clear of the HUD's top-centre pieces", () => {
    // the town and field line stands at 72 (about 17 px each side); the run's notification at 100 (about 22)
    expect(QUEST_BANNER.top).toBeGreaterThanOrEqual(100 + 22 + 8);
  });

  // owner, 2026-12-12: a turn-in made at the notice board shows its banner over the board, not under it
  it("should sit over the quest log and the notice board window, and under the settlement record, the letter and the menu", () => {
    expect(QUEST_BANNER.depth).toBeGreaterThan(NOTICE_BOARD_DEPTH);
    expect(QUEST_BANNER.depth).toBeLessThan(RECORD_DEPTH);
  });

  it("should play an interface effect already loaded, not a new file", () => {
    expect(UI_EFFECTS).toContain(QUEST_BANNER.sound);
  });

  it("should stand about 2.5 s in full before it fades", () => {
    expect(QUEST_BANNER.holdMs).toBe(2500);
    expect(QUEST_BANNER.enterMs).toBeGreaterThanOrEqual(150);
    expect(QUEST_BANNER.enterMs).toBeLessThanOrEqual(250);
  });
});
