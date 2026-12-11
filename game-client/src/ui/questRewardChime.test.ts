import { describe, expect, it } from "vitest";
import { UI_EFFECTS, type ActionEffect } from "@/audio/uiSounds";
import { createQuestNoticeChannel } from "./questNotices";
import { QUEST_REWARD_SOUND, hearQuestRewards } from "./questRewardChime";
import type { World, WorldReport } from "./uiBridge";

// FS-VHYYH R57 (owner, 2026-12-11, at the quests browser check): a turn-in that puts something in hand
// sounds the reward's coins as its notice is said; one that put nothing in hand (all mailed, or all still
// on its way) and every other notice sound nothing.

function hearing(world: World | null = "hub") {
  const played: ActionEffect[] = [];
  const bridge = { world: world ? ({ world } as WorldReport) : null, play: (effect: ActionEffect) => void played.push(effect) };
  const channel = createQuestNoticeChannel();
  const stop = hearQuestRewards(bridge, channel);
  return { channel, played, stop };
}

describe("hearQuestRewards", () => {
  it("should sound the coins for a turn-in that gave something, once each", () => {
    const { channel, played } = hearing();
    channel.say({ kind: "rewarded", text: "Thin the Dead turned in: 150 gold.", received: true });
    expect(played).toEqual([QUEST_REWARD_SOUND]);
    channel.say({ kind: "rewarded", text: "The Bell at Night turned in: 75 gold.", received: true });
    expect(played).toEqual([QUEST_REWARD_SOUND, QUEST_REWARD_SOUND]);
  });

  it("should sound nothing for a turn-in that put nothing in hand, nor for a progress or ready line", () => {
    const { channel, played } = hearing();
    channel.say({ kind: "rewarded", text: "Thin the Dead turned in. 150 gold was sent to your mailbox.", received: false });
    channel.say({ kind: "progress", text: "Spire monsters put down: 3 / 15" });
    channel.say({ kind: "ready", text: "Thin the Dead is ready to turn in.", quest: "Thin the Dead" });
    expect(played).toEqual([]);
  });

  it("should sound nothing while no world is reported, nor once stopped", () => {
    const away = hearing(null);
    away.channel.say({ kind: "rewarded", text: "x", received: true });
    expect(away.played).toEqual([]);
    const here = hearing();
    here.stop();
    here.channel.say({ kind: "rewarded", text: "x", received: true });
    expect(here.played).toEqual([]);
  });

  it("should be one of the loaded interface effects", () => {
    expect(UI_EFFECTS).toContain(QUEST_REWARD_SOUND);
  });
});
