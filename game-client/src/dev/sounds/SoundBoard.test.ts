import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { renderGameplaySfx } from "@/audio/gameplaySfx";
import { GAMEPLAY_EFFECTS, type GameplayEffect } from "@/audio/gameplaySounds";
import { UI_EFFECTS, type UiEffect } from "@/audio/uiSounds";
import { QUEST_BANNER } from "@/ui/questBannerModel";
import SoundBoard, { QUEST_SOUND_ROWS, QuestSoundButtons, SoundBoardButtons } from "./SoundBoard";
import { createSoundBoardPlayer } from "./soundBoardPlayer";
import { standInContext } from "./standInAudio";

// FS-AND39 R15, user story 27: one play button per effect, each named by its effect. A press
// renders that effect from the generators and plays it at SFX_MAX_GAIN; a second press restarts it.

type ButtonProps = { children?: ReactNode; onClick?: () => void; "data-effect"?: string };

/** Every <button> in a rendered tree, walked as React elements, so a press is a call to its onClick. */
function buttonsIn(node: ReactNode): ReactElement<ButtonProps>[] {
  if (Array.isArray(node)) return node.flatMap(buttonsIn);
  if (!isValidElement<ButtonProps>(node)) return [];
  if (node.type === "button") return [node];
  return buttonsIn(node.props.children);
}

function press(effect: GameplayEffect, onPlay: (effect: GameplayEffect) => void) {
  const button = buttonsIn(SoundBoardButtons({ onPlay })).find((b) => b.props["data-effect"] === effect);
  if (!button) throw new Error(`no button for ${effect}`);
  button.props.onClick?.();
}

describe("the dev sound board", () => {
  it("should show one play button per effect, and per quest sound, named by the effect", () => {
    const html = renderToStaticMarkup(createElement(SoundBoard));
    const buttons = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
    const quests = QUEST_SOUND_ROWS.map((row) => row.effect);
    expect(buttons).toHaveLength(GAMEPLAY_EFFECTS.length + quests.length);
    expect([...buttons].sort()).toEqual([...GAMEPLAY_EFFECTS, ...quests].sort());
  });

  // the owner's quests browser check, 2026-12-11 (I-VHYYH-19): the quest flow's sounds, each with when it plays
  describe("the quests section", () => {
    it("should list each quest sound once, an interface effect the game loads, with when the game plays it", () => {
      const effects = QUEST_SOUND_ROWS.map((row) => row.effect);
      expect(new Set(effects).size).toBe(effects.length);
      for (const row of QUEST_SOUND_ROWS) {
        expect(UI_EFFECTS, row.effect).toContain(row.effect);
        expect(row.note.trim(), row.effect).not.toBe("");
      }
    });

    it("should list the ready cue, then the banner's own chime, no longer the party invite's (owner, 2026-12-11)", () => {
      // the ready cue first, then the banner's chime (owner, 2026-12-11)
      const [ready, first] = QUEST_SOUND_ROWS;
      expect(ready.effect).toBe("quest_ready");
      expect(first.effect).toBe(QUEST_BANNER.sound);
      expect(first.effect).toBe("quest_complete");
      expect(first.note).toMatch(/QUEST COMPLETE/);
      expect(first.note).toMatch(/no longer the party invite's/);
    });

    it("should list the quest card's and the quest log's sounds", () => {
      const effects = QUEST_SOUND_ROWS.map((row) => row.effect);
      for (const effect of ["dialog_confirm", "dialog_cancel", "character_open", "character_close", "dialog_confirm_heavy"] as const)
        expect(effects).toContain(effect);
      // the notice board's paper sounds (FS-S7HGK §Change: The notice board window; owner, 2026-12-12)
      for (const effect of ["notice_pick_1", "notice_pick_2", "notice_pick_3", "notice_take"] as const) expect(effects).toContain(effect);
    });

    it("should hand a quest sound's press its effect, to play from its file", () => {
      const pressed: UiEffect[] = [];
      const buttons = buttonsIn(QuestSoundButtons({ onPlay: (effect) => void pressed.push(effect) }));
      buttons.find((b) => b.props["data-effect"] === QUEST_BANNER.sound)?.props.onClick?.();
      expect(pressed).toEqual([QUEST_BANNER.sound]);
    });
  });

  it("should make no audio context as it renders, only on a press", () => {
    const made = vi.fn();
    vi.stubGlobal("AudioContext", made);
    try {
      renderToStaticMarkup(createElement(SoundBoard));
      expect(made).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("should render the pressed effect and start it on the context", () => {
    const stage = standInContext(32000);
    const player = createSoundBoardPlayer(() => stage.context);

    press("hit_monster", player.play);

    const [source] = stage.sources;
    expect(source.started).toBe(1);
    expect(source.buffer?.samples).toEqual(renderGameplaySfx("hit_monster", 32000));
    expect(source.connectedTo).toBe(stage.gains[0]);
  });

  it("should stop the first source when the same effect is pressed again", () => {
    const stage = standInContext();
    const player = createSoundBoardPlayer(() => stage.context);

    press("parry", player.play);
    press("parry", player.play);

    expect(stage.sources[0].stopped).toBe(1);
    expect(stage.sources[1].started).toBe(1);
  });
});
