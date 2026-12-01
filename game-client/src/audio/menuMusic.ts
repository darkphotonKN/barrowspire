/**
 * The menu's music (FS-28DDG § Change: The menu's music): one track under the main menu, its roster
 * and character creation, played on as the player moves between them and falling away as a world
 * is entered. Both menu scenes enter and leave the same {@link WorldMusic}, kept once per game:
 * a switch from one to the other is a leave at once taken back up by an entry, so the music turns
 * round where it stands instead of starting again (R4, N2).
 */

import { onSceneEnd, type EndingScene } from "@/scenes/sceneEnd";
import { browserMusicStore, MUSIC_MAX_GAIN, type MusicSettingStore } from "./musicSetting";
import { sceneBusy, sceneMusicStage, WorldMusic, type MusicScene, type MusicStage, type MusicTrack } from "./worldMusic";

/**
 * The menu's: a viol drone, a dark harp, a far recorder and hummed voices, D minor clouded by E
 * flat, composed in code (`tools/music/compose.mjs`). m4a alone, as the chapel's (M5). Mastered to
 * about -16 dBFS RMS, softer than the village's -13 under the same cap: low key (N3).
 */
export const MENU_TRACK: MusicTrack = {
  key: "music:menu",
  urls: ["/audio/music/menu.m4a"],
  maxGain: MUSIC_MAX_GAIN,
};

/** The scenes the menu's music plays under (N1). */
export const MENU_SCENES = ["MainMenuScene", "CharacterCreationScene"] as const;

/** A menu scene, as far as the menu's music reaches: its game's other scenes as well as its own. */
export interface MenuMusicScene extends MusicScene {
  game: MusicScene["game"] & {
    scene: { getScene(key: string): { sys: { settings: { status: number } } } | null };
  };
}

/**
 * The menu track's stage on a menu scene: the game's sound and cache, as every world's, but kept
 * while either menu scene runs or loads, so the switch between them frees nothing (N2).
 */
export function menuMusicStage(scene: MenuMusicScene): MusicStage {
  return {
    ...sceneMusicStage(scene, MENU_TRACK),
    worldBusy: () =>
      MENU_SCENES.some((key) => {
        const status = scene.game.scene.getScene(key)?.sys.settings.status;
        return status !== undefined && sceneBusy(status);
      }),
  };
}

const held = new WeakMap<object, WorldMusic>();

/** The game's one menu music, made by the first menu scene to ask; it goes with the game (N2, R21). */
export function menuMusic(scene: MenuMusicScene, store: MusicSettingStore = browserMusicStore): WorldMusic {
  let music = held.get(scene.game);
  if (!music) {
    music = new WorldMusic(menuMusicStage(scene), store);
    held.set(scene.game, music);
  }
  return music;
}

/**
 * A menu scene's create: the menu's music rises, or is taken back up from the other menu scene's
 * leave, and falls away at this visit's end, or is let go of with a destroyed game (N1, N2; R3, R21).
 */
export function playMenuMusic(scene: MenuMusicScene & EndingScene, store?: MusicSettingStore): void {
  const music = menuMusic(scene, store);
  music.enter();
  onSceneEnd(scene, (end) => music.leave(end));
}
