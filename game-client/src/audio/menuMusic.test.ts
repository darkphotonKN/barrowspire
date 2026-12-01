import { describe, expect, it } from "vitest";
import { MENU_SCENES, MENU_TRACK, menuMusic, playMenuMusic, type MenuMusicScene } from "./menuMusic";
import { MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, type MusicSound } from "./worldMusic";
import { MUSIC_DEFAULT_LEVEL, MUSIC_SETTING_KEY, musicGain } from "./musicSetting";
import type { EndingScene, SceneEnd } from "@/scenes/sceneEnd";

/** Phaser 4.2.1's scene statuses (`scene/const.js`). */
const LOADING = 3;
const RUNNING = 5;
const SHUTDOWN = 8;

/** A sound as the music plays it: its last volume, and each play, stop and destroy in order. */
class Sound implements MusicSound {
  volume = 0;
  calls: string[] = [];
  play() {
    this.calls.push("play");
    return true;
  }
  stop() {
    this.calls.push("stop");
    return true;
  }
  destroy() {
    this.calls.push("destroy");
  }
}

type FakeScene = MenuMusicScene & EndingScene & { end(how: SceneEnd): void };

/**
 * One game as the menu's music sees it: its audio cache, every sound it added, one step every fade
 * rides on, advanced by hand, and its two menu scenes, each with a status and its end listeners.
 */
function game(opts: { loaded?: boolean; held?: string } = {}) {
  const cache = new Set(opts.loaded === false ? [] : [MENU_TRACK.key]);
  const sounds: Sound[] = [];
  const steps = new Set<(time: number, delta: number) => void>();
  const kept = new Map<string, string>(opts.held === undefined ? [] : [[MUSIC_SETTING_KEY, opts.held]]);
  const store = () => ({
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  const scenes = new Map<string, FakeScene>();
  const shared = {
    events: {
      on: (_event: "step", fn: (time: number, delta: number) => void) => void steps.add(fn),
      off: (_event: "step", fn: (time: number, delta: number) => void) => void steps.delete(fn),
    },
    scene: { getScene: (key: string) => scenes.get(key) ?? null },
  };
  const scene = (key: string): FakeScene => {
    const ends = new Map<SceneEnd, Set<() => void>>([["shutdown", new Set()], ["destroy", new Set()]]);
    const s: FakeScene = {
      cache: { audio: { exists: (k) => cache.has(k), remove: (k) => void cache.delete(k) } },
      sound: {
        add: () => {
          const sound = new Sound();
          sounds.push(sound);
          return sound;
        },
        locked: false,
        context: { state: "running" },
      },
      game: shared,
      sys: { settings: { status: 0 } },
      events: {
        once: (event, fn) => void ends.get(event)?.add(fn),
        off: (event, fn) => void ends.get(event)?.delete(fn),
      },
      end(how) {
        s.sys.settings.status = SHUTDOWN;
        for (const fn of [...(ends.get(how) ?? [])]) fn();
      },
    };
    scenes.set(key, s);
    return s;
  };
  const [menu, creation] = MENU_SCENES.map(scene);
  /** A menu scene starts: it loads, then its create plays the menu's music. */
  const start = (s: FakeScene, loading?: () => void) => {
    s.sys.settings.status = LOADING;
    loading?.();
    s.sys.settings.status = RUNNING;
    playMenuMusic(s, store);
  };
  const step = (ms: number) => {
    for (let left = ms; left > 0; left -= 16) for (const tick of [...steps]) tick(0, Math.min(16, left));
  };
  return { menu, creation, start, step, sounds, cache, shared, scene, store };
}

const FULL = musicGain(MUSIC_DEFAULT_LEVEL);

describe("menuMusic (FS-28DDG § Change: The menu's music)", () => {
  it("should play the menu's own track, from the main menu and character creation", () => {
    expect(MENU_TRACK.urls).toEqual(["/audio/music/menu.m4a"]);
    expect(MENU_SCENES).toEqual(["MainMenuScene", "CharacterCreationScene"]);
  });

  it("should keep one music per game, whichever menu scene asks", () => {
    const one = game();
    const other = game();

    expect(menuMusic(one.menu, one.store)).toBe(menuMusic(one.creation, one.store));
    expect(menuMusic(one.menu, one.store)).not.toBe(menuMusic(other.menu, other.store));
  });

  it("should rise to the level's gain as the main menu is entered", () => {
    const { menu, start, step, sounds } = game();

    start(menu);
    step(MUSIC_FADE_IN_MS);

    expect(sounds).toHaveLength(1);
    expect(sounds[0].calls).toEqual(["play"]);
    expect(sounds[0].volume).toBeCloseTo(FULL, 12);
  });

  it("should play on, not start again, from the main menu into character creation and back", () => {
    const { menu, creation, start, step, sounds } = game();
    start(menu);
    step(MUSIC_FADE_IN_MS);

    menu.end("shutdown");
    start(creation);
    step(MUSIC_FADE_IN_MS);
    creation.end("shutdown");
    start(menu);
    step(MUSIC_FADE_IN_MS);

    expect(sounds).toHaveLength(1);
    expect(sounds[0].calls).toEqual(["play"]);
    expect(sounds[0].volume).toBeCloseTo(FULL, 12);
  });

  it("should keep the track through a load longer than the fade-out, and start it from the top", () => {
    const { menu, creation, start, step, sounds, cache } = game();
    start(menu);
    step(MUSIC_FADE_IN_MS);

    menu.end("shutdown");
    start(creation, () => step(MUSIC_FADE_OUT_MS));

    expect(cache.has(MENU_TRACK.key)).toBe(true);
    step(MUSIC_FADE_IN_MS);
    expect(sounds).toHaveLength(1);
    expect(sounds[0].calls).toEqual(["play", "stop", "play"]);
    expect(sounds[0].volume).toBeCloseTo(FULL, 12);
  });

  it("should fall away and free the track as a world is entered from the menu", () => {
    const { menu, start, step, sounds, cache } = game();
    start(menu);
    step(MUSIC_FADE_IN_MS);

    menu.end("shutdown");
    step(MUSIC_FADE_OUT_MS / 2);
    expect(sounds[0].volume).toBeGreaterThan(0);
    step(MUSIC_FADE_OUT_MS);

    expect(sounds[0].calls).toEqual(["play", "stop", "destroy"]);
    expect(cache.has(MENU_TRACK.key)).toBe(false);
  });

  it("should play again on coming back to the menu, the track loaded anew", () => {
    const { menu, start, step, sounds, cache } = game();
    start(menu);
    step(MUSIC_FADE_IN_MS);
    menu.end("shutdown");
    step(MUSIC_FADE_OUT_MS);

    start(menu, () => cache.add(MENU_TRACK.key));
    step(MUSIC_FADE_IN_MS);

    expect(sounds).toHaveLength(2);
    expect(sounds[1].calls).toEqual(["play"]);
    expect(sounds[1].volume).toBeCloseTo(FULL, 12);
  });

  it("should ask no sound anything when the game is destroyed", () => {
    const { creation, start, step, sounds, cache } = game();
    start(creation);
    step(MUSIC_FADE_IN_MS);

    creation.end("destroy");
    step(MUSIC_FADE_OUT_MS);

    expect(sounds[0].calls).toEqual(["play"]);
    expect(cache.has(MENU_TRACK.key)).toBe(true);
  });

  it("should start nothing at level 0", () => {
    const { menu, start, step, sounds } = game({ held: "0" });

    start(menu);
    step(MUSIC_FADE_IN_MS);

    expect(sounds.flatMap((s) => s.calls)).toEqual([]);
  });

  it("should leave the menu silent when the track failed to load", () => {
    const { menu, creation, start, step, sounds } = game({ loaded: false });

    start(menu);
    step(MUSIC_FADE_IN_MS);
    menu.end("shutdown");
    start(creation);
    step(MUSIC_FADE_IN_MS);

    expect(sounds).toEqual([]);
  });
});
