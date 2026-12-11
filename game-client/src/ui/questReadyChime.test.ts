import { describe, expect, it } from "vitest";
import { UI_EFFECTS, type ActionEffect } from "@/audio/uiSounds";
import { createQuestNoticeChannel } from "./questNotices";
import { QUEST_READY_SOUND, hearQuestReady } from "./questReadyChime";
import type { World, WorldReport } from "./uiBridge";

// FS-VHYYH R57 (owner, 2026-12-11, at the quests browser check): a quest made ready to turn in sounds a
// small cue as its line is said; a progress line and a turn-in's line (which has the banner's chime) do not.

function hearing(world: World | null = "run") {
  const played: ActionEffect[] = [];
  const bridge = { world: world ? ({ world } as WorldReport) : null, play: (effect: ActionEffect) => void played.push(effect) };
  const channel = createQuestNoticeChannel();
  const stop = hearQuestReady(bridge, channel);
  return { channel, played, stop };
}

describe("hearQuestReady", () => {
  it("should sound the cue for each quest made ready, as its line is said", () => {
    const { channel, played } = hearing();
    channel.say({ kind: "ready", text: "Spire monsters put down: 15 / 15. Thin the Dead is ready to turn in." });
    channel.say({ kind: "ready", text: "Climb past the first floor: 1 / 1. The First Stair is ready to turn in." });
    expect(played).toEqual([QUEST_READY_SOUND, QUEST_READY_SOUND]);
  });

  it("should sound nothing for a progress line or a turn-in's line", () => {
    const { channel, played } = hearing();
    channel.say({ kind: "progress", text: "Spire monsters put down: 3 / 15" });
    channel.say({ kind: "rewarded", text: "Thin the Dead turned in: 150 gold.", quest: "Thin the Dead" });
    expect(played).toEqual([]);
  });

  it("should sound nothing while no world is reported, nor once stopped", () => {
    const away = hearing(null);
    away.channel.say({ kind: "ready", text: "x" });
    expect(away.played).toEqual([]);
    const here = hearing();
    here.stop();
    here.channel.say({ kind: "ready", text: "x" });
    expect(here.played).toEqual([]);
  });

  it("should be one of the loaded interface effects", () => {
    expect(UI_EFFECTS).toContain(QUEST_READY_SOUND);
  });
});
