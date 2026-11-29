import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { CLASS_LORE, type ClassKey } from "@/data/classLore";
import { characterSheet } from "./animationSelect";
import { ArtLibrary, PLACEHOLDER_TEXTURE } from "./library";
import { MASK_ENCODING, directionIndex, type ArtAnimation, type ArtManifest } from "./manifest";
import {
  MAX_MENU_SCALE,
  MENU_FACING,
  MIN_MENU_SCALE,
  MenuFigure,
  withShownHeads,
} from "./menuFigure";

const quiet = { warn: () => {} };

const clip = (fps: number, loop: boolean, count: number): ArtAnimation => ({
  fps,
  loop,
  frames: Array.from({ length: 8 }, (_, d) =>
    Array.from({ length: count }, (_, i) => ({ x: i * 10, y: d * 10 })),
  ),
});

const sheet = (atlas: string) => ({
  atlas,
  frameWidth: 160,
  frameHeight: 146,
  anchor: { x: 0.45, y: 0.74 },
  directions: 8 as const,
  animations: {
    idle: clip(5, true, 6),
    walk: clip(10, true, 8),
    attack: clip(12, false, 6), // 500 ms
    death: clip(9, false, 7),
  },
  crown: 83,
  source: "authored: test",
  licence: "Barrowspire-original",
});

/** The page the fixture's on-demand head sits on: the human mercenary's head group (FS-4X983 R26). */
const HEAD_PAGE = "head_mercenary_base_m_human-0";

/** The page the fixture's knight preview sits on: his preview group (FS-4X983 R34). */
const PREVIEW_PAGE = "knight_preview-0";

/** A clip drawn in the `se` facing alone, every other facing's frames held out (`empty`), as the preview's attack is. */
const seOnly = (anim: ArtAnimation): ArtAnimation => ({
  ...anim,
  frames: anim.frames.map((frames, d) => (d === directionIndex("se") ? frames : frames.map((f) => ({ ...f, empty: true as const })))),
});

function library({ trimmedArcher = false, mercenaryAt1p5 = false, layered = false, headsOut = false, preview = false, previewOut = false } = {}): ArtLibrary {
  const manifest: ArtManifest = {
    version: 1,
    tile: { width: 64, height: 32 },
    facings: ["e", "se", "s", "sw", "w", "nw", "n", "ne"],
    atlases: {
      "characters-0": {
        image: "c0.png",
        width: 2048,
        height: 2048,
        sha256: "a".repeat(64),
      },
      "characters-1": {
        image: "c1.png",
        width: 2048,
        height: 2048,
        sha256: "b".repeat(64),
      },
    },
    sheets: {
      char_knight_base: sheet("characters-0"),
      char_wizard_base: sheet("characters-1"),
      // the knight's figure baked at 2x (FS-HF0WW): twice the px each way, same anchor
      // fraction, same crown in screen px
      char_archer_base: {
        ...sheet("characters-1"),
        frameWidth: 320,
        frameHeight: 292,
        scale: 2,
        ...(trimmedArcher ? { trimmed: true as const } : {}),
      },
      // the mercenary as the knight's figure baked at 1.5x (ADR-0076): 1.5 times the px each way, the same anchor
      // fraction and crown; 72 x 108 screen px to the anchor, an odd 47 from the window's left
      // and 21 from its top for a 50 x 60 window
      ...(mercenaryAt1p5
        ? {
            char_mercenary_base: {
              ...sheet("characters-1"),
              frameWidth: 240,
              frameHeight: 219,
              scale: 1.5,
              trimmed: true as const,
            },
          }
        : {}),
      // the mercenary's layered base look (FS-4X983), its head's crown over the body's
      ...(layered
        ? {
            char_mercenary_base: sheet("characters-0"),
            char_mercenary_base_m: { ...sheet("characters-1"), layer: "body" as const, masked: true as const, crown: 70 },
            head_mercenary_base_m_human_tied: {
              ...sheet("characters-1"),
              layer: "head" as const,
              body: "char_mercenary_base_m",
              masked: true as const,
              crown: 90,
            },
            // a hairstyle other than Human's default for him: on his head group
            head_mercenary_base_m_human_long: {
              ...sheet(HEAD_PAGE),
              layer: "head" as const,
              body: "char_mercenary_base_m",
              masked: true as const,
              crown: 90,
            },
          }
        : {}),
      // the male knight helmed, and his bareheaded preview (idle and attack, the attack se only) on its own group
      ...(preview
        ? {
            char_knight_base_m: { ...sheet("characters-1"), layer: "body" as const, masked: true as const },
            head_knight_base_m_human: { ...sheet("characters-1"), layer: "head" as const, body: "char_knight_base_m", masked: true as const },
            char_knight_preview_m: (() => {
              const { idle, attack } = sheet(PREVIEW_PAGE).animations;
              return { ...sheet(PREVIEW_PAGE), animations: { idle, attack: seOnly(attack) }, layer: "body" as const, masked: true as const };
            })(),
            head_knight_preview_m_human_cropped: (() => {
              const { idle, attack } = sheet(PREVIEW_PAGE).animations;
              return { ...sheet(PREVIEW_PAGE), animations: { idle, attack: seOnly(attack) }, layer: "head" as const, body: "char_knight_preview_m", masked: true as const };
            })(),
          }
        : {}),
    },
    ...(layered || preview ? { masks: MASK_ENCODING } : {}),
  };
  if (preview) {
    manifest.atlases["characters-1"].mask = { image: "c1_mask.png", sha256: "c".repeat(64) };
    manifest.atlases[PREVIEW_PAGE] = { image: `${PREVIEW_PAGE}.png`, width: 2048, height: 2048, sha256: "f".repeat(64), mask: { image: `${PREVIEW_PAGE}_mask.png`, sha256: "9".repeat(64) } };
  }
  if (layered) {
    manifest.atlases["characters-1"].mask = { image: "c1_mask.png", sha256: "c".repeat(64) };
    manifest.atlases[HEAD_PAGE] = { image: `${HEAD_PAGE}.png`, width: 2048, height: 2048, sha256: "d".repeat(64), mask: { image: `${HEAD_PAGE}_mask.png`, sha256: "e".repeat(64) } };
  }
  // the head group not in: the scene did not preload it
  const out = [...(headsOut ? [HEAD_PAGE] : []), ...(previewOut ? [PREVIEW_PAGE] : [])];
  const loaded = out.length > 0 ? new Set(Object.keys(manifest.atlases).filter((a) => !out.includes(a))) : undefined;
  return new ArtLibrary(manifest, quiet, loaded);
}

/** A scene with just enough surface for a figure: records sprites and update listeners. */
function fakeScene() {
  const sprites: ReturnType<typeof fakeSprite>[] = [];
  const listeners = new Map<string, Set<(...a: unknown[]) => void>>();
  const chain = () =>
    new Proxy({}, { get: (_t, _p, self) => () => self }) as Record<
      string,
      unknown
    >;

  function fakeSprite(texture: string) {
    const destroyers: (() => void)[] = [];
    const s = {
      texture,
      frame: undefined as string | number | undefined,
      scale: 1,
      crop: undefined as number[] | undefined,
      plays: [] as { key: string; startFrame?: number }[],
      anims: {
        currentAnim: null as { key: string; frames: unknown[] } | null,
        currentFrame: null as unknown,
        timeScale: 1,
      },
      x: 0,
      y: 0,
      visible: true,
      setVisible(v: boolean) {
        s.visible = v;
        return s;
      },
      setDepth: () => s,
      setName: () => s,
      setRotation: () => s,
      setFlip: () => s,
      setAlpha: () => s,
      setTint: () => s,
      setTintMode: () => s,
      setTexture(key: string, frame?: string | number) {
        s.texture = key;
        s.frame = frame;
        return s;
      },
      setOrigin: () => s,
      setScale(v: number) {
        s.scale = v;
        return s;
      },
      setPosition(x: number, y: number) {
        s.x = x;
        s.y = y;
        return s;
      },
      setCrop(...r: number[]) {
        s.crop = r.length ? r : undefined;
        return s;
      },
      play(c: { key: string; startFrame?: number }) {
        s.plays.push(c);
        s.anims.currentAnim = { key: c.key, frames: [0, 1, 2, 3, 4, 5] };
        s.anims.currentFrame = 0;
        return s;
      },
      once(event: string, fn: () => void) {
        if (event === "destroy") destroyers.push(fn);
        return s;
      },
      destroy() {
        destroyers.forEach((fn) => fn());
      },
    };
    return s;
  }

  const container = () => {
    const destroyers: (() => void)[] = [];
    const children: { destroy(): void }[] = [];
    const c = {
      add(items: { destroy(): void } | { destroy(): void }[]) {
        children.push(...(Array.isArray(items) ? items : [items]));
        return c;
      },
      addAt(item: { destroy(): void }, index: number) {
        children.splice(index, 0, item);
        return c;
      },
      getIndex: (item: { destroy(): void }) => children.indexOf(item),
      setDepth: () => c,
      setPosition: () => c,
      once(event: string, fn: () => void) {
        if (event === "destroy") destroyers.push(fn);
        return c;
      },
      destroy() {
        children.forEach((ch) => ch.destroy());
        destroyers.forEach((fn) => fn());
      },
    };
    return c;
  };

  const scene = {
    time: { now: 0 },
    textures: { exists: () => true },
    add: {
      container,
      graphics: () => Object.assign(chain(), { destroy() {} }),
      image: () => Object.assign(chain(), { destroy() {} }),
      sprite: (_x: number, _y: number, texture: string) => {
        const s = fakeSprite(texture);
        sprites.push(s);
        return s;
      },
    },
    events: {
      on(event: string, fn: (...a: unknown[]) => void) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(fn);
      },
      once(event: string, fn: (...a: unknown[]) => void) {
        scene.events.on(event, fn);
      },
      off(event: string, fn: (...a: unknown[]) => void) {
        listeners.get(event)?.delete(fn);
      },
    },
    /** Runs one frame at `now`. */
    frame(now: number) {
      scene.time.now = now;
      listeners.get("update")?.forEach((fn) => fn(now, 16));
    },
    listening: (event: string) => listeners.get(event)?.size ?? 0,
    sprites,
  };
  return scene;
}

const asScene = (s: ReturnType<typeof fakeScene>) =>
  s as unknown as Phaser.Scene;

describe("MenuFigure", () => {
  it("faces the viewer: se on the 2:1 iso camera", () => {
    expect(MENU_FACING).toBe("se");
    expect(directionIndex(MENU_FACING)).toBe(1);
  });

  it("draws the class's baked sheet idle, facing the viewer, and never turns", () => {
    const scene = fakeScene();
    new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    const sprite = scene.sprites[0];

    expect(sprite.texture).toBe("art:characters-0");
    for (let now = 0; now <= 30_000; now += 250) scene.frame(now);
    expect(new Set(sprite.plays.map((p) => p.key))).toEqual(
      new Set(["char_knight_base/idle/1"]),
    );
  });

  it("turns to a given facing, idle on that facing's frames, and back", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    const sprite = scene.sprites[0];

    figure.setFacing("n");
    scene.frame(0);
    expect(sprite.plays.at(-1)?.key).toBe(`char_knight_base/idle/${directionIndex("n")}`);
    figure.setFacing(MENU_FACING);
    scene.frame(16);
    expect(sprite.plays.at(-1)?.key).toBe(`char_knight_base/idle/${directionIndex(MENU_FACING)}`);
  });

  it("plays the attack once on selection, facing the viewer, then idles again", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    const sprite = scene.sprites[0];
    scene.frame(0);

    scene.time.now = 100;
    figure.flourish();
    scene.frame(100);
    expect(sprite.plays.at(-1)).toEqual({
      key: "char_knight_base/attack/1",
      startFrame: 0,
    });
    scene.frame(599);
    expect(sprite.plays.at(-1)?.key).toBe("char_knight_base/attack/1");
    scene.frame(600);
    expect(sprite.plays.at(-1)?.key).toBe("char_knight_base/idle/1");
  });

  it("switching class swaps to that class's sheet and plays its attack", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    const sprite = scene.sprites[0];
    scene.frame(0);

    figure.setClass("mage");
    scene.frame(10);
    expect(sprite.texture).toBe("art:characters-1");
    expect(sprite.plays.at(-1)?.key).toBe("char_wizard_base/attack/1");
  });

  it("clamps its scale to the 1x-1.5x the baked frame allows", () => {
    const big = fakeScene();
    new MenuFigure(asScene(big), library(), 0, 0, "warrior", { scale: 3 });
    expect(big.sprites[0].scale).toBe(MAX_MENU_SCALE);

    const small = fakeScene();
    new MenuFigure(asScene(small), library(), 0, 0, "warrior", { scale: 0.4 });
    expect(small.sprites[0].scale).toBe(MIN_MENU_SCALE);
    expect([MIN_MENU_SCALE, MAX_MENU_SCALE]).toEqual([1, 1.5]);
  });

  it("a portrait crops to head and shoulders at 1x, facing the viewer", () => {
    const scene = fakeScene();
    new MenuFigure(asScene(scene), library(), 0, 0, "warrior", {
      portrait: { width: 50, height: 60 },
      scale: 1.5,
    });
    const sprite = scene.sprites[0];
    expect(sprite.scale).toBe(1);
    // anchor at (72, 108) px in the frame; the crown 83 px above it
    expect(sprite.crop).toEqual([47, 21, 50, 60]);
    scene.frame(0);
    scene.frame(10_000);
    expect(new Set(sprite.plays.map((p) => p.key))).toEqual(
      new Set(["char_knight_base/idle/1"]),
    );
  });

  describe("a sheet baked at 2x (FS-HF0WW)", () => {
    it("stands exactly as large as a 1x sheet at every menu scale, swapping class included", () => {
      const scene = fakeScene();
      const figure = new MenuFigure(asScene(scene), library(), 0, 0, "archer", { scale: 1.5 });
      const sprite = scene.sprites[0];
      expect(sprite.scale).toBe(0.75);
      figure.setClass("warrior");
      expect(sprite.scale).toBe(1.5);
      figure.setClass("archer");
      expect(sprite.scale).toBe(0.75);
    });

    it("crops a portrait to the same window and head as the 1x sheet, in the frame's own px", () => {
      const portrait = { width: 50, height: 60 };
      const knight = fakeScene();
      new MenuFigure(asScene(knight), library(), 0, 0, "warrior", { portrait });
      const archer = fakeScene();
      new MenuFigure(asScene(archer), library(), 0, 0, "archer", { portrait });
      const [k] = knight.sprites;
      const [a] = archer.sprites;
      expect(a.scale).toBe(0.5);
      expect(a.crop).toEqual(k.crop!.map((v) => v * 2));
      expect(a.y).toBe(k.y);
    });

    it("sets a trimmed sheet's portrait window again each frame, as Phaser narrows it when a trimmed frame changes", () => {
      const portrait = { width: 50, height: 60 };
      const archer = fakeScene();
      new MenuFigure(asScene(archer), library({ trimmedArcher: true }), 0, 0, "archer", { portrait });
      const [a] = archer.sprites;
      const window = a.crop;
      // what Frame.updateCropUVs leaves after a frame change: the overlap with the last cut
      a.crop = [window![0] + 6, window![1], window![2] - 6, window![3]];
      archer.frame(0);
      expect(a.crop).toEqual(window);

      // a whole-frame sheet's crop is Phaser's own to keep: set once
      const knight = fakeScene();
      new MenuFigure(asScene(knight), library({ trimmedArcher: true }), 0, 0, "warrior", { portrait });
      const [k] = knight.sprites;
      k.crop = [1, 2, 3, 4];
      knight.frame(0);
      expect(k.crop).toEqual([1, 2, 3, 4]);
    });
  });

  describe("a sheet baked at 1.5x (ADR-0076, FS-HF0WW § Change: Class sheets at 1.5x R33)", () => {
    it("stands exactly as large as a 1x sheet at every menu scale", () => {
      for (const scale of [1, 1.3, 1.5]) {
        const scene = fakeScene();
        new MenuFigure(asScene(scene), library({ mercenaryAt1p5: true }), 0, 0, "mercenary", { scale });
        expect(scene.sprites[0].scale * 1.5, String(scale)).toBeCloseTo(scale, 12);
      }
    });

    it("crops a portrait on whole frame px, the window kept and the head never cut", () => {
      const portrait = { width: 50, height: 60 };
      const scene = fakeScene();
      new MenuFigure(asScene(scene), library({ mercenaryAt1p5: true }), 0, 0, "mercenary", { portrait });
      const [m] = scene.sprites;
      const [x, y, w, h] = m.crop!;
      for (const v of [x, y, w, h]) expect(Number.isInteger(v), `crop ${m.crop}`).toBe(true);
      // the window is 50 x 60 screen px
      expect([w / 1.5, h / 1.5]).toEqual([50, 60]);
      // its top is the sprite's rise above the anchor, in screen px, at least the crown and headroom
      expect(y / 1.5).toBe(108 - m.y);
      expect(m.y).toBeGreaterThanOrEqual(83 + 4);
      // and the window stays about the anchor: within a screen px of centred
      expect(Math.abs(x / 1.5 + 25 - 72)).toBeLessThanOrEqual(1);
    });
  });

  it("with no art, stands a neutral placeholder and never throws", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(
      asScene(scene),
      ArtLibrary.empty(quiet),
      0,
      0,
      "archer",
    );
    const sprite = scene.sprites[0];
    expect(sprite.texture).toBe(PLACEHOLDER_TEXTURE);
    expect(figure.baked).toBe(false);

    expect(() => {
      scene.frame(0);
      figure.flourish();
      figure.setClass("mage");
      scene.frame(5000);
    }).not.toThrow();
    expect(sprite.plays).toEqual([]);
  });

  it("stops listening for frames once destroyed, directly or with its parent", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    expect(scene.listening("update")).toBe(1);
    figure.destroy();
    expect(scene.listening("update")).toBe(0);

    const other = new MenuFigure(asScene(scene), library(), 0, 0, "warrior");
    other.container.destroy();
    expect(scene.listening("update")).toBe(0);
  });
});

// FS-4X983 R31, R32: a character's figure in the menus is its layered base look, in its choices
describe("MenuFigure: a character's layered figure", () => {
  it("draws the head over the body on the head's own frame, given the character's choices", () => {
    const scene = fakeScene();
    new MenuFigure(asScene(scene), library({ layered: true }), 0, 0, "mercenary", { figure: {} });
    const [body, head] = scene.sprites;
    expect(body.frame).toBe(`char_mercenary_base_m/idle/${directionIndex(MENU_FACING)}/0`);
    expect([head.frame, head.visible]).toEqual([`head_mercenary_base_m_human_tied/idle/${directionIndex(MENU_FACING)}/0`, true]);
    scene.frame(16);
    expect(head.visible).toBe(true);
  });

  it("cuts a portrait's window from both layers alike, over the higher crown", () => {
    const portrait = { width: 50, height: 60 };
    const layered = fakeScene();
    new MenuFigure(asScene(layered), library({ layered: true }), 0, 0, "mercenary", { portrait, figure: {} });
    const [body, head] = layered.sprites;
    expect(head.crop).toEqual(body.crop);
    expect([head.x, head.y]).toEqual([body.x, body.y]);
    // the knight's crown is 83: the layered figure's window stands 7 px higher, on its head's 90
    const knight = fakeScene();
    new MenuFigure(asScene(knight), library({ layered: true }), 0, 0, "warrior", { portrait });
    expect(body.y - knight.sprites[0].y).toBe(7);
  });

  it("stays the class's whole figure without the choices (no menu passes none since I-4X983-11)", () => {
    const scene = fakeScene();
    new MenuFigure(asScene(scene), library({ layered: true }), 0, 0, "mercenary");
    expect(scene.sprites).toHaveLength(1);
    expect(scene.sprites[0].frame).toBe(`char_mercenary_base/idle/${directionIndex(MENU_FACING)}/0`);
  });

  it("becomes the layered figure when choices first arrive, made without them", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library({ layered: true }), 0, 0, "mercenary");
    figure.setClass("mercenary", false, {});
    const [body, head] = scene.sprites;
    expect(body.frame).toBe(`char_mercenary_base_m/idle/${directionIndex(MENU_FACING)}/0`);
    expect([head?.frame, head?.visible]).toEqual([`head_mercenary_base_m_human_tied/idle/${directionIndex(MENU_FACING)}/0`, true]);
  });

  it("re-dresses in another character's choices: a look without a layered bake hides the head", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library({ layered: true }), 0, 0, "mercenary", { figure: {} });
    figure.setClass("mercenary", false, { gender: "female" });
    const [body, head] = scene.sprites;
    expect(body.frame).toBe(`char_mercenary_base/idle/${directionIndex(MENU_FACING)}/0`);
    expect(head.visible).toBe(false);
  });
});

describe("MenuFigure: the creator's bareheaded preview (FS-4X983 R34)", () => {
  const se = directionIndex("se");

  it("draws the male knight on his preview body, hair on, given bareheaded; helmed without it, as the main menu draws him", () => {
    const bare = fakeScene();
    new MenuFigure(asScene(bare), library({ preview: true }), 0, 0, "warrior", { figure: {}, bareheaded: true, scale: 1.5 });
    expect(bare.sprites.map((s) => s.frame)).toEqual([`char_knight_preview_m/idle/${se}/0`, `head_knight_preview_m_human_cropped/idle/${se}/0`]);

    const helmed = fakeScene();
    new MenuFigure(asScene(helmed), library({ preview: true }), 0, 0, "warrior", { figure: {} });
    expect(helmed.sprites.map((s) => s.frame)).toEqual([`char_knight_base_m/idle/${se}/0`, `head_knight_base_m_human/idle/${se}/0`]);
  });

  it("plays the attack in the facing it is drawn in, and idles through a pick in every other", () => {
    const scene = fakeScene();
    const figure = new MenuFigure(asScene(scene), library({ preview: true }), 0, 0, "warrior", { figure: {}, bareheaded: true });
    const [body] = scene.sprites;
    figure.setFacing("n");
    figure.flourish();
    scene.frame(16);
    expect(body.plays.at(-1)?.key).toBe(`char_knight_preview_m/idle/${directionIndex("n")}`);
    figure.setFacing("se");
    scene.frame(32);
    expect(body.plays.at(-1)?.key).toBe(`char_knight_preview_m/attack/${se}`);
  });

  it("fetches the preview's group when it is not in, helmed until it lands, then re-dresses bareheaded", () => {
    const scene = fakeScene();
    const art = library({ preview: true, previewOut: true });
    const flights: (() => void)[] = [];
    const asked: string[] = [];
    const fetch = { fetch: (group: string, landed: () => void) => void (asked.push(group), flights.push(landed)) };
    new MenuFigure(asScene(scene), art, 0, 0, "warrior", { figure: {}, bareheaded: true, fetch });
    const [body, head] = scene.sprites;
    expect([body.frame, head.frame]).toEqual([`char_knight_base_m/idle/${se}/0`, `head_knight_base_m_human/idle/${se}/0`]);
    expect(asked).toEqual(["knight_preview"]);

    art.admit([PREVIEW_PAGE]);
    flights.forEach((landed) => landed());

    expect([body.frame, head.frame]).toEqual([`char_knight_preview_m/idle/${se}/0`, `head_knight_preview_m_human_cropped/idle/${se}/0`]);
  });
});

describe("MenuFigure: a head on demand (FS-4X983 R26-R28)", () => {
  const long = { race: "human", gender: "male", appearance: { hairstyle: 2 } };
  const facing = directionIndex(MENU_FACING);

  /**
   * The scene's on-demand art, its downloads held until `land`, with `onDemandArt`'s own semantics: a
   * group is fetched once a scene, and a later ask while it downloads is dropped, so only the first
   * asker's `landed` answers it.
   */
  function demand(art: ArtLibrary) {
    const flight = new Map<string, () => void>();
    const asked: string[] = [];
    return {
      asked,
      fetch: (group: string, landed: () => void) => {
        asked.push(group);
        if (!flight.has(group)) flight.set(group, landed);
      },
      land: () => {
        art.admit([HEAD_PAGE]);
        const landing = [...flight.values()];
        flight.clear();
        for (const landed of landing) landed();
      },
    };
  }

  it("draws the race's default head until the head group lands, then re-dresses in the character's own", () => {
    const scene = fakeScene();
    const art = library({ layered: true, headsOut: true });
    const fetch = demand(art);
    new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch });
    const [body, head] = scene.sprites;
    expect(head.frame).toBe(`head_mercenary_base_m_human_tied/idle/${facing}/0`);
    expect(fetch.asked).toEqual(["head_mercenary_base_m_human"]);

    fetch.land();

    expect(scene.sprites).toEqual([body, head]);
    expect(head.frame).toBe(`head_mercenary_base_m_human_long/idle/${facing}/0`);
    expect(body.frame).toBe(`char_mercenary_base_m/idle/${facing}/0`);
  });

  it("fetches nothing for a head that is in, and leaves a figure destroyed before it lands", () => {
    const scene = fakeScene();
    const art = library({ layered: true, headsOut: true });
    const fetch = demand(art);
    new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: {}, fetch });
    expect(fetch.asked).toEqual([]);

    const figure = new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch });
    figure.destroy();
    expect(() => fetch.land()).not.toThrow();
    expect(scene.sprites.at(-1)!.frame).toBe(`head_mercenary_base_m_human_tied/idle/${facing}/0`);
  });

  it("re-dresses every figure waiting on a group, the roster's portrait and the hero both, on one fetch", () => {
    const scene = fakeScene();
    const art = library({ layered: true, headsOut: true });
    const fetch = demand(art);
    new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch, portrait: { width: 50, height: 60 } });
    new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch, scale: 1.5 });
    const [, portraitHead, , heroHead] = scene.sprites;

    fetch.land();

    expect(portraitHead.frame).toBe(`head_mercenary_base_m_human_long/idle/${facing}/0`);
    expect(heroHead.frame).toBe(`head_mercenary_base_m_human_long/idle/${facing}/0`);
  });

  it("re-dresses a card rebuilt while its head downloads, the destroyed one left be", () => {
    const scene = fakeScene();
    const art = library({ layered: true, headsOut: true });
    const fetch = demand(art);
    const before = new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch, portrait: { width: 50, height: 60 } });
    const [, oldHead] = scene.sprites;
    before.destroy();
    new MenuFigure(asScene(scene), art, 0, 0, "mercenary", { figure: long, fetch, portrait: { width: 50, height: 60 } });
    const [, , , rebuiltHead] = scene.sprites;

    fetch.land();

    expect(rebuiltHead.frame).toBe(`head_mercenary_base_m_human_long/idle/${facing}/0`);
    expect(oldHead.frame).toBe(`head_mercenary_base_m_human_tied/idle/${facing}/0`);
  });

  it("adds the head groups of the characters a menu shows to its preload set, each once (R28)", () => {
    const art = library({ layered: true });
    const shown = [
      { className: "mercenary", ...long },
      { className: "Mercenary", ...long },
      { className: "mercenary", race: "human", gender: "male" as const }, // the default head: on his class's group
      { className: "warrior", ...long },
    ];
    expect(withShownHeads([], shown, art)).toEqual(["head_mercenary_base_m_human"]);
    expect(withShownHeads(["folk"], [], art)).toEqual(["folk"]);
  });
});

describe("menus pick exactly the sheet that walks", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../../public/art/manifest.json"), "utf8"),
  ) as ArtManifest;

  it.each(Object.keys(CLASS_LORE) as ClassKey[])(
    "the %s class key names a baked 8-way sheet with idle and attack",
    (key) => {
      const sheet = manifest.sheets[characterSheet(key)];
      expect(sheet).toBeDefined();
      expect(sheet.directions).toBe(8);
      expect(sheet.animations.idle.frames).toHaveLength(8);
      expect(sheet.animations.attack.frames).toHaveLength(8);
    },
  );

  it("each class key has its own sheet, the Mercenary's included", () => {
    // FS-MAMHR §H.42: once approved, the merc draws from its own sheet, not the knight's
    const sheets = (Object.keys(CLASS_LORE) as ClassKey[]).map((cls) => characterSheet(cls));
    expect(new Set(sheets).size).toBe(sheets.length);
    expect(characterSheet("mercenary")).toBe("char_mercenary_base");
  });

  it("the stored class name, in any case, draws the same sheet as its key", () => {
    expect(characterSheet("Mage")).toBe(characterSheet("mage"));
    expect(characterSheet("WARRIOR")).toBe(characterSheet("warrior"));
  });
});
