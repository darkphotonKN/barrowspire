"use client";

import { useEffect, useState } from "react";
import { GAMEPLAY_EFFECTS, type GameplayEffect } from "@/audio/gameplaySounds";
import type { UiEffect } from "@/audio/uiSounds";
import { QUEST_BANNER } from "@/ui/questBannerModel";
import { QUEST_READY_SOUND } from "@/ui/questReadyChime";
import { createSoundBoardPlayer } from "./soundBoardPlayer";

type Kind = "Combat" | "Abilities" | "Coffers" | "Gear";

const KINDS: readonly Kind[] = ["Combat", "Abilities", "Coffers", "Gear"];

// Keyed by effect, so an effect added to GAMEPLAY_EFFECTS with no row here fails the typecheck.
// Each note is when the game plays it (FS-AND39 R1).
const ROWS: Record<GameplayEffect, { kind: Kind; note: string }> = {
  hit_monster: { kind: "Combat", note: "A monster in view loses health, by any hand." },
  hit_player: { kind: "Combat", note: "Your own player loses health." },
  dash: { kind: "Abilities", note: "The warrior casts Dash." },
  triple_fireball: { kind: "Abilities", note: "The mage casts Triple Fireball." },
  shadow_shot: { kind: "Abilities", note: "The archer releases Shadow Shot." },
  parry: { kind: "Abilities", note: "The mercenary raises the parry." },
  chest_open: { kind: "Coffers", note: "A chest's coffer view opens." },
  loot_open: { kind: "Coffers", note: "A sack's or a drop pile's coffer view opens." },
  stash_open: { kind: "Coffers", note: "E opens the town's stash." },
  item_pickup: { kind: "Gear", note: "An item is taken from a coffer into the bag." },
  item_swap: { kind: "Gear", note: "Gear is equipped, unequipped or swapped, or moved between stash and bag." },
  diamond_find: { kind: "Coffers", note: "A run notice names a diamond found, yours or a teammate's." },
  fulgurite_find: { kind: "Coffers", note: "A run notice names fulgurite found, yours or a teammate's." },
};

/**
 * The interface sounds the quest flow plays (FS-VHYYH; the owner's quests browser check, 2026-12-11),
 * the banner's chime first: loaded files (FS-WDM0X), played from them. Its notice lines play none.
 */
const QUEST_SOUNDS = [
  QUEST_READY_SOUND,
  QUEST_BANNER.sound,
  "dialog_confirm",
  "dialog_cancel",
  "menu_click",
  "menu_hover",
  "menu_error",
  "character_open",
  "character_close",
  "dialog_open",
  "dialog_confirm_heavy",
  "notify",
  "notice_pick_1",
  "notice_pick_2",
  "notice_pick_3",
  "notice_take",
] as const satisfies readonly UiEffect[];

type QuestSound = (typeof QUEST_SOUNDS)[number];

// Keyed by sound, so a quest sound with no note fails the typecheck: the banner's chime is the banner's
// own `QUEST_BANNER.sound`, so a new chime needs its row. Each note is when the game plays it.
const QUEST_NOTES: Record<QuestSound, string> = {
  quest_complete:
    "A quest is turned in: the QUEST COMPLETE banner enters with it, a queued banner at its own turn (FS-VHYYH R57). " +
    "Its own chime: a plucked D-major arpeggio landing on a soft bell (owner, 2026-12-11), no longer the party invite's.",
  quest_ready:
    "A quest's objectives are met: its ready line is said with this small cue, the turn-in chime's own voice; a line held behind the arrival card sounds as it is let go (owner, 2026-12-11).",
  dialog_confirm: "Accept on a quest's offer card; Turn in on its turn-in card.",
  dialog_cancel: "Not now on a quest's card; Farewell on its talk or in-progress card; Esc on the card; Keep in the quest log's abandon confirm.",
  menu_click:
    "A quest's row on an NPC's card; Go on through a quest line's pages; in the quest log, a title chosen, the list paged, Track ticked or let go; a tracked quest's name pressed with the log open.",
  menu_hover: "The pointer comes onto a live answer on a quest's card, or a live control in the quest log.",
  menu_error: "Accept or Turn in pressed while the last one's answer is awaited.",
  character_open: "J, the quest log icon or a tracked quest's name opens the quest log (the panel sounds the tree uses, R51).",
  character_close: "J, Esc or its close closes the quest log.",
  dialog_open: "Abandon pressed in the quest log: its confirm opens.",
  dialog_confirm_heavy: "Abandon confirmed: the quest is given up.",
  notify: "The town's envelope glows for a newer letter: the letter holding a turn-in's owed gold among them (ADR-0124).",
  notice_pick_1:
    "A notice chosen on the notice board: one of three soft paper rustles, picked at random, never the same twice running; " +
    "none on hover or as the window opens (owner, 2026-12-12: 「點選佈告欄的懸賞令可以有一些紙的聲音」).",
  notice_pick_2: "A notice chosen on the notice board: the second of its three paper rustles.",
  notice_pick_3: "A notice chosen on the notice board: the third of its three paper rustles.",
  notice_take: "A notice pulled from its pin: Accept on the notice board, firmer than a rustle (played once I-S7HGK-20 lands).",
};

export const QUEST_SOUND_ROWS: readonly { effect: QuestSound; note: string }[] = QUEST_SOUNDS.map((effect) => ({
  effect,
  note: QUEST_NOTES[effect],
}));

const button =
  "min-w-[10rem] rounded-[6px] border border-brass/30 px-3 py-1.5 text-left text-sm text-vellum hover:bg-card-2";

/** The board's buttons, grouped by kind. A press hands its effect to `onPlay`. */
export function SoundBoardButtons({ onPlay }: { onPlay: (effect: GameplayEffect) => void }) {
  return (
    <>
      {KINDS.map((kind) => (
        <section key={kind} className="mb-8">
          <h2 className="mb-3 text-sm uppercase tracking-[0.12em] text-vellum-dim">{kind}</h2>
          <ul className="flex flex-col gap-2">
            {GAMEPLAY_EFFECTS.filter((effect) => ROWS[effect].kind === kind).map((effect) => (
              <li key={effect} className="flex items-baseline gap-3">
                <button type="button" className={button} data-effect={effect} onClick={() => onPlay(effect)}>
                  {effect}
                </button>
                <span className="text-sm text-vellum-muted">{ROWS[effect].note}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The quest sounds' buttons, each with when the game plays it. A press hands its effect to `onPlay`. */
export function QuestSoundButtons({ onPlay }: { onPlay: (effect: UiEffect) => void }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm uppercase tracking-[0.12em] text-vellum-dim">Quests</h2>
      <p className="mb-3 text-sm text-vellum-muted">
        The interface sounds the quest flow plays, from their files. A quest&apos;s notice lines (an objective
        advanced, a quest ready, a turn-in) play none.
      </p>
      <ul className="flex flex-col gap-2">
        {QUEST_SOUND_ROWS.map(({ effect, note }) => (
          <li key={effect} className="flex items-baseline gap-3">
            <button type="button" className={button} data-effect={effect} onClick={() => onPlay(effect)}>
              {effect}
            </button>
            <span className="text-sm text-vellum-muted">{note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The dev sound board (FS-AND39 R15): a play button per gameplay effect, rendered from the game's
 * own generators; and the quest flow's interface sounds, from their files (the owner's quests browser
 * check, 2026-12-11). The audio context is made on the first press and closed as the page goes.
 */
export default function SoundBoard() {
  const [player] = useState(() => createSoundBoardPlayer());
  useEffect(() => () => player.close(), [player]);

  return (
    <main className="min-h-screen bg-bg-dark p-6 text-vellum">
      <h1 className="mb-2 text-xl uppercase tracking-[0.15em] text-vellum-dim">Dev sound board</h1>
      <p className="mb-6 text-sm text-vellum-muted">
        Each effect at the loudest the game plays it. Press again to restart it.
      </p>
      <SoundBoardButtons onPlay={player.play} />
      <QuestSoundButtons onPlay={(effect) => void player.playFile(effect)} />
    </main>
  );
}
