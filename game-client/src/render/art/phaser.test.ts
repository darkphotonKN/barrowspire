import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import type Phaser from "phaser";
import { ART_LANDED, cachedArt, liveArt, onDemandArt, registerArt, preloadArt, MANIFEST_KEY, type ArtScene } from "./phaser";
import { artLoaderStandin } from "./artLoader.standin";
import { PLACEHOLDER_TEXTURE, atlasTextureKey, frameName, maskTextureKey } from "./library";
import { MASK_ENCODING } from "./manifest";
import { RECOLOUR_SUBMITTER } from "./recolour";
import { RESIDENT_ART, SCENE_ART } from "./sceneArt";

const manifest = {
  version: 1,
  tile: { width: 64, height: 32 },
  facings: ["e", "se", "s", "sw", "w", "nw", "n", "ne"],
  atlases: {
    "props-0": {
      image: "props-0.png",
      width: 256,
      height: 128,
      sha256: "d".repeat(64),
    },
    "props-1": {
      image: "props-1.png",
      width: 256,
      height: 128,
      sha256: "e".repeat(64),
    },
  },
  sheets: {
    switch: {
      atlas: "props-0",
      frameWidth: 30,
      frameHeight: 40,
      anchor: { x: 0.5, y: 0.8 },
      directions: 1,
      animations: {
        inactive: { fps: 0, loop: false, frames: [[{ x: 0, y: 0 }]] },
        active: { fps: 0, loop: false, frames: [[{ x: 30, y: 0 }]] },
      },
      source: "procedural",
      licence: "Barrowspire-original",
    },
    brazier: {
      atlas: "props-1",
      frameWidth: 40,
      frameHeight: 60,
      anchor: { x: 0.5, y: 0.8 },
      directions: 1,
      animations: {
        burn: {
          fps: 8,
          loop: true,
          frames: [
            [
              { x: 0, y: 0 },
              { x: 40, y: 0 },
            ],
          ],
        },
      },
      source: "procedural",
      licence: "Barrowspire-original",
    },
  },
};

/** A two-frame looping sheet on `atlas`, for the scene-scoped fixture below. */
const looping = (atlas: string, extra: Record<string, unknown> = {}) => ({
  atlas,
  frameWidth: 40,
  frameHeight: 60,
  anchor: { x: 0.5, y: 0.8 },
  directions: 1,
  animations: {
    idle: { fps: 8, loop: true, frames: [[{ x: 0, y: 0 }, { x: 40, y: 0 }]] },
    ...extra,
  },
  source: "procedural",
  licence: "Barrowspire-original",
});

const page = (image: string) => ({ image, width: 256, height: 128, sha256: "a".repeat(64) });

/**
 * The fixture manifest plus scene-scoped groups (FS-C4JWH §A): folk, wildlife, and the run's
 * creatures and boss on two pages each, the boss's attack spilled onto its second page.
 */
const scoped = {
  ...manifest,
  atlases: {
    ...manifest.atlases,
    "folk-0": page("folk-0.png"),
    "wildlife-0": page("wildlife-0.png"),
    "creatures-0": page("creatures-0.png"),
    "creatures-1": page("creatures-1.png"),
    "boss-0": page("boss-0.png"),
    "boss-1": page("boss-1.png"),
  },
  sheets: {
    ...manifest.sheets,
    folk_resident_skirt: looping("folk-0"),
    creature_boar_base: looping("wildlife-0"),
    creature_ghoul_base: looping("creatures-0"),
    creature_troll_base: looping("creatures-1"),
    creature_demon_base: looping("boss-0", {
      attack: { fps: 8, loop: false, atlas: "boss-1", frames: [[{ x: 0, y: 0 }, { x: 40, y: 0 }]] },
    }),
  },
};

/** A scene double exposing only what registerArt touches. */
function fakeScene(json: unknown, loadedTextures: string[]) {
  const frames: Record<string, string[]> = {};
  const textures = new Set(loadedTextures);
  const anims = new Map<string, unknown>();
  const scene: ArtScene = {
    cache: {
      json: { get: (key: string) => (key === MANIFEST_KEY ? json : undefined) },
    },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => ({
        has: (name: string) => (frames[key] ?? []).includes(name),
        add: (name: string) => {
          (frames[key] ??= []).push(name);
          return null;
        },
      }),
    },
    anims: {
      exists: (key: string) => anims.has(key),
      create: (config: { key: string }) => {
        anims.set(config.key, config);
        return false;
      },
    },
    add: {
      graphics: () => ({
        fillStyle: () => undefined,
        fillRect: () => undefined,
        lineStyle: () => undefined,
        strokeRect: () => undefined,
        generateTexture: (key: string) => {
          textures.add(key);
        },
        destroy: () => undefined,
      }),
    },
  } as unknown as ArtScene;
  return { scene, frames, anims, textures };
}

/**
 * A loader that behaves as Phaser's does: queuing a key its cache already holds is skipped
 * silently (`LoaderPlugin.keyExists`), so no `filecomplete` event ever fires for it.
 */
function loadingScene(opts: { cachedManifest: boolean; textures: string[]; manifest?: unknown }) {
  const json = opts.manifest ?? manifest;
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const images: string[] = [];
  const scene = {
    cache: {
      json: {
        exists: (key: string) => opts.cachedManifest && key === MANIFEST_KEY,
        get: (key: string) => (opts.cachedManifest && key === MANIFEST_KEY ? json : undefined),
      },
    },
    textures: { exists: (key: string) => opts.textures.includes(key) },
    events: { once: () => undefined, off: () => undefined },
    load: {
      on: () => undefined,
      off: () => undefined,
      once: (event: string, fn: (...args: unknown[]) => void) => listeners.set(event, fn),
      json: (key: string) => {
        if (opts.cachedManifest) return; // Phaser: cache conflict, file skipped
        listeners.get(`filecomplete-json-${key}`)?.(key, "json", json);
      },
      image: (key: string) => images.push(key),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, images };
}

describe("preloadArt", () => {
  it("should queue every atlas when the manifest loads with the scene", () => {
    const { scene, images } = loadingScene({ cachedManifest: false, textures: [] });
    preloadArt(scene, RESIDENT_ART);
    expect(images.sort()).toEqual([atlasTextureKey("props-0"), atlasTextureKey("props-1")].sort());
  });

  // A refresh: the server names the hub while the preload scene is still fetching the atlases,
  // so the hub starts with the manifest cached and the atlases not yet in.
  it("should still queue the atlases not yet loaded when another scene already cached the manifest", () => {
    const { scene, images } = loadingScene({ cachedManifest: true, textures: [atlasTextureKey("props-0")] });
    preloadArt(scene, RESIDENT_ART);
    expect(images).toEqual([atlasTextureKey("props-1")]);
  });

  describe("by the scene's own groups (FS-C4JWH §B R6–R7)", () => {
    const pages = (...keys: string[]) => keys.map(atlasTextureKey).sort();

    it.each([
      ["boot (resident only)", RESIDENT_ART, ["props-0", "props-1"]],
      ["the hub", SCENE_ART.HubScene, ["props-0", "props-1", "folk-0"]],
      ["the run", SCENE_ART.BarrowspireScene, ["props-0", "props-1", "creatures-0", "creatures-1", "boss-0", "boss-1"]],
    ])("should queue %s's pages and no other scene-scoped page", (_scene, groups, keys) => {
      const { scene, images } = loadingScene({ cachedManifest: false, textures: [], manifest: scoped });
      preloadArt(scene, groups);
      expect(images.sort()).toEqual(pages(...keys));
    });

    it("should queue only what is not yet a texture, the manifest being cached", () => {
      const { scene, images } = loadingScene({
        cachedManifest: true,
        textures: pages("props-0", "boss-0"),
        manifest: scoped,
      });
      preloadArt(scene, SCENE_ART.BarrowspireScene);
      expect(images.sort()).toEqual(pages("props-1", "creatures-0", "creatures-1", "boss-1"));
    });

    describe("a page's recolour mask twin (FS-4X983 R18)", () => {
      const masked = {
        ...scoped,
        masks: MASK_ENCODING,
        atlases: { ...scoped.atlases, "folk-0": { ...page("folk-0.png"), mask: { image: "folk-0_mask.png", sha256: "c".repeat(64) } } },
      };
      /** A scene on a renderer the recolour draws on (WebGL, its nodes registered), or on Canvas. */
      const on = (webgl: boolean) => {
        const loading = loadingScene({ cachedManifest: false, textures: [], manifest: masked });
        const renderNodes = { hasNode: (name: string) => webgl && name === RECOLOUR_SUBMITTER };
        Object.assign(loading.scene, { sys: { renderer: { renderNodes } } });
        return loading;
      };

      it("should queue a masked page's mask with it, in the same scene's load, where the recolour draws", () => {
        const { scene, images } = on(true);
        preloadArt(scene, SCENE_ART.HubScene);
        expect(images.sort()).toEqual([...pages("props-0", "props-1", "folk-0"), maskTextureKey("folk-0")].sort());
      });

      it("should queue no mask on the Canvas renderer, where figures draw at their baked tones", () => {
        const { scene, images } = on(false);
        preloadArt(scene, SCENE_ART.HubScene);
        expect(images.sort()).toEqual(pages("props-0", "props-1", "folk-0"));
      });
    });

    it("should queue nothing for a scene whose set is loaded", () => {
      const { scene, images } = loadingScene({
        cachedManifest: true,
        textures: pages("props-0", "props-1", "folk-0", "wildlife-0"),
        manifest: scoped,
      });
      preloadArt(scene, SCENE_ART.HubScene);
      expect(images).toEqual([]);
    });
  });
});

describe("cachedArt (FS-4X983 R28)", () => {
  const cache = (json: unknown) => ({ cache: { json: { get: (key: string) => (key === MANIFEST_KEY ? json : undefined) } } });

  it("lists the cached manifest's sheets and their pages, none of them loaded in any scene", () => {
    const art = cachedArt(cache(manifest));
    expect(art.lists("switch")).toBe(true);
    expect(art.pages("switch")).toEqual(["props-0"]);
    expect(art.lists("no_such_sheet")).toBe(false);
  });

  it("is an empty library before the manifest has loaded, or when it is invalid: nothing listed", () => {
    for (const json of [undefined, { version: 1 }]) {
      const art = cachedArt(cache(json));
      expect(art.available).toBe(false);
      expect(art.lists("switch")).toBe(false);
      expect(art.pages("switch")).toEqual([]);
    }
  });
});

// FS-4X983 R33: a party bust is cut in the UI scene from whatever page a world holds, at cut time
describe("liveArt: the art as the game's textures hold it now", () => {
  const page = atlasTextureKey("props-0");
  const first = frameName("switch", "inactive", 0, 0);

  it("serves a sheet once its pages are textures with its frames registered, by whichever scene", () => {
    const { scene, textures, frames } = fakeScene(manifest, []);
    const art = liveArt(scene, { warn: () => {} });
    expect(art.has("switch")).toBe(false);
    textures.add(page);
    // a page landed whose frames its scene has not registered yet: nothing to cut from
    expect(art.has("switch")).toBe(false);
    frames[page] = [first];
    expect(art.has("switch")).toBe(true);
    expect(art.resolve("switch")).toMatchObject({ placeholder: false, texture: page, frame: first });
  });

  it("serves no sheet whose page has been evicted since", () => {
    const { scene, textures, frames } = fakeScene(manifest, [page]);
    frames[page] = [first];
    const art = liveArt(scene, { warn: () => {} });
    expect(art.has("switch")).toBe(true);
    textures.delete(page);
    expect(art.has("switch")).toBe(false);
    expect(art.resolve("switch").placeholder).toBe(true);
  });

  it("asks after a sheet the bake does not have, or one whose page is not in, without a warning", () => {
    const { scene } = fakeScene(manifest, []);
    const warn = vi.fn();
    const art = liveArt(scene, { warn });
    expect(art.has("head_never_baked")).toBe(false);
    expect(art.has("switch")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("registerArt", () => {
  it("tells the game its pages are drawable, once their frames are registered (FS-4X983 R33)", () => {
    const { scene } = fakeScene(manifest, [atlasTextureKey("props-0")]);
    const emit = vi.fn();
    registerArt(Object.assign(scene, { game: { events: { emit } } }), ["props"], { warn: () => {} });
    expect(emit).toHaveBeenCalledWith(ART_LANDED);
  });

  it("registers every frame of every sheet on its atlas texture", () => {
    const { scene, frames } = fakeScene(manifest, [
      "art:props-0",
      "art:props-1",
    ]);
    registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
    expect(frames["art:props-0"]).toEqual([
      "switch/inactive/0/0",
      "switch/active/0/0",
    ]);
    expect(frames["art:props-1"]).toEqual([
      "brazier/burn/0/0",
      "brazier/burn/0/1",
    ]);
  });

  it("creates a Phaser animation for each multi-frame animation", () => {
    const { scene, anims } = fakeScene(manifest, [
      "art:props-0",
      "art:props-1",
    ]);
    registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
    expect(anims.get("brazier/burn/0")).toMatchObject({
      frameRate: 8,
      repeat: -1,
      frames: [
        { key: "art:props-1", frame: "brazier/burn/0/0" },
        { key: "art:props-1", frame: "brazier/burn/0/1" },
      ],
    });
    expect(anims.has("switch/inactive/0")).toBe(false);
  });

  it("always provides the placeholder texture", () => {
    const { scene, textures } = fakeScene(undefined, []);
    registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
    expect(textures.has(PLACEHOLDER_TEXTURE)).toBe(true);
  });

  it("falls back to an empty library and logs when the manifest is missing", () => {
    const log = { warn: vi.fn() };
    const { scene } = fakeScene(undefined, []);
    const lib = registerArt(scene, RESIDENT_ART, log);
    expect(lib.available).toBe(false);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("manifest"),
      expect.anything(),
    );
  });

  it("falls back to an empty library and logs when the manifest is corrupt", () => {
    const log = { warn: vi.fn() };
    const { scene } = fakeScene({ version: 1, sheets: "nope" }, []);
    const lib = registerArt(scene, RESIDENT_ART, log);
    expect(lib.available).toBe(false);
    expect(log.warn).toHaveBeenCalled();
  });

  describe("by the scene's own groups (FS-C4JWH §B R10, §E R19–R20)", () => {
    const textures = (...atlases: string[]) => atlases.map(atlasTextureKey);
    const atlasWarnings = (log: { warn: ReturnType<typeof vi.fn> }) =>
      log.warn.mock.calls.map(([message]) => String(message)).filter((m) => m.includes("atlas"));

    it("should warn once for each atlas the scene expected that is not a texture", () => {
      const log = { warn: vi.fn() };
      const { scene } = fakeScene(scoped, textures("props-0", "props-1", "creatures-0", "boss-0"));
      registerArt(scene, SCENE_ART.BarrowspireScene, log);
      const warned = atlasWarnings(log);
      expect(warned).toHaveLength(2);
      expect(warned.some((m) => m.includes("creatures-1"))).toBe(true);
      expect(warned.some((m) => m.includes("boss-1"))).toBe(true);
    });

    it("should say nothing of an atlas outside the scene's set", () => {
      const log = { warn: vi.fn() };
      const { scene } = fakeScene(scoped, textures("props-0", "props-1", "folk-0"));
      registerArt(scene, SCENE_ART.HubScene, log);
      expect(log.warn).not.toHaveBeenCalled();
    });

    it("should draw a sheet of a group the scene does not hold as the placeholder, naming it once, though its page is a texture", () => {
      const log = { warn: vi.fn() };
      const { scene, frames } = fakeScene(scoped, textures("props-0", "props-1", "folk-0", "wildlife-0"));
      const art = registerArt(scene, SCENE_ART.HubScene, log);
      expect(art.has("folk_resident_skirt")).toBe(true);
      expect(art.has("creature_boar_base")).toBe(false);
      expect(frames["art:wildlife-0"]).toBeUndefined();
      expect(art.resolve("creature_boar_base", { animation: "idle" }).placeholder).toBe(true);
      art.resolve("creature_boar_base", { animation: "idle" });
      expect(log.warn).toHaveBeenCalledTimes(1);
      expect(log.warn.mock.calls[0][0]).toContain("creature_boar_base");
      expect(JSON.stringify(log.warn.mock.calls[0][1])).toContain("wildlife-0");
    });

    it("should register every frame and animation of the scene's own groups", () => {
      const { scene, frames, anims } = fakeScene(
        scoped,
        textures("props-0", "props-1", "creatures-0", "creatures-1", "boss-0", "boss-1"),
      );
      const art = registerArt(scene, SCENE_ART.BarrowspireScene, { warn: vi.fn() });
      expect(art.has("creature_demon_base")).toBe(true);
      expect(frames["art:boss-1"]).toEqual(["creature_demon_base/attack/0/0", "creature_demon_base/attack/0/1"]);
      expect(anims.has("creature_ghoul_base/idle/0")).toBe(true);
      expect(anims.has("creature_demon_base/attack/0")).toBe(true);
    });
  });

  it("falls back per sheet when one atlas failed to load", () => {
    const log = { warn: vi.fn() };
    const { scene } = fakeScene(manifest, ["art:props-0"]);
    const lib = registerArt(scene, RESIDENT_ART, log);
    expect(lib.has("switch")).toBe(true);
    expect(lib.has("brazier")).toBe(false);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("props-1"),
      expect.anything(),
    );
  });

  describe("a sheet spilled over two pages (FS-Q14EV §B.7)", () => {
    const spilled = () => {
      const m = structuredClone(manifest);
      Object.assign(m.sheets.switch.animations.active, {
        atlas: "props-1",
        frames: [[{ x: 100, y: 0 }]],
      });
      return m;
    };

    it("registers each animation's frames on the texture of the page it sits on", () => {
      const { scene, frames } = fakeScene(spilled(), [
        "art:props-0",
        "art:props-1",
      ]);
      registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
      expect(frames["art:props-0"]).toEqual(["switch/inactive/0/0"]);
      expect(frames["art:props-1"]).toContain("switch/active/0/0");
    });

    it("skips the whole sheet when one of its pages did not load", () => {
      const { scene, frames } = fakeScene(spilled(), ["art:props-0"]);
      const lib = registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
      expect(frames["art:props-0"] ?? []).not.toContain("switch/inactive/0/0");
      expect(lib.has("switch")).toBe(false);
    });
  });
});

/**
 * Phaser's own texture frame (4.2.1, ADR-0057), and the size and origin a sprite takes from one,
 * from the module the game runs: a frame and those components are pure JS, no canvas or WebGL,
 * so a trimmed frame is checked against the real thing. Phaser 4 exports only its bundle (no
 * `phaser/src/...` subpaths), and reads the browser as it loads (device detection, a blend-mode
 * probe image), so the browser is stood in by an object that answers anything, as
 * `render/viewport/rounding.phaser.test.ts` does; none of it reaches a frame or a sprite's size.
 */
interface RealFrame {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  realWidth: number;
  realHeight: number;
  cutX: number;
  cutY: number;
  cutWidth: number;
  cutHeight: number;
  trimmed: boolean;
  setTrim(w: number, h: number, x: number, y: number, dw: number, dh: number): RealFrame;
  setCropUVs(crop: Crop, x: number, y: number, w: number, h: number, flipX: boolean, flipY: boolean): Crop;
}
interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  cw: number;
  ch: number;
}
interface RealSprite {
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  displayOriginX: number;
  displayOriginY: number;
  setScale(x: number, y?: number): RealSprite;
  setOrigin(x: number, y: number): RealSprite;
  setSizeToFrame(frame: RealFrame): RealSprite;
}
type PhaserFrameClass = new (
  texture: unknown,
  name: string,
  sourceIndex: number,
  x: number,
  y: number,
  w: number,
  h: number,
) => RealFrame;
type SpriteLikeClass = new (frame: RealFrame) => RealSprite;
let PhaserFrame: PhaserFrameClass;
/** A sprite's sizing as Phaser's `Size` and `Origin` components do it (setFrame → setSizeToFrame). */
let SpriteLike: SpriteLikeClass;

const anything = (): unknown =>
  new Proxy(function () {}, {
    get: (_target, key) =>
      key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : anything(),
    apply: () => anything(),
    construct: () => anything() as object,
    set: () => true,
  });

async function loadPhaser(): Promise<void> {
  vi.stubGlobal("navigator", { userAgent: "node", maxTouchPoints: 0 });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", anything());
  vi.stubGlobal("Image", function () {
    return anything();
  });
  vi.stubGlobal("HTMLCanvasElement", function () {});
  vi.stubGlobal("screen", anything());
  const phaser = await import("phaser");
  expect(phaser.VERSION).toBe("4.2.1");
  PhaserFrame = phaser.Textures.Frame as unknown as PhaserFrameClass;
  // the class factory and the components are in the bundle, though Phaser's types give the
  // components only as interfaces
  const { Class: PhaserClass, GameObjects } = phaser as unknown as {
    Class: new (definition: object) => SpriteLikeClass;
    GameObjects: { Components: { Size: object; Origin: object } };
  };
  SpriteLike = new PhaserClass({
    Mixins: [GameObjects.Components.Size, GameObjects.Components.Origin],
    initialize: function SpriteLike(
      this: RealSprite & { frame: RealFrame; scaleX: number; scaleY: number; input: null },
      frame: RealFrame,
    ) {
      this.frame = frame;
      this.scaleX = 1;
      this.scaleY = 1;
      this.input = null;
      this.setSizeToFrame(frame);
    },
    setScale(this: RealSprite & { scaleX: number; scaleY: number }, x: number, y = x) {
      this.scaleX = x;
      this.scaleY = y;
      return this;
    },
  });
}

describe("a trimmed sheet's frames (FS-HF0WW)", () => {
  beforeAll(loadPhaser);
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const FRAME = { width: 160, height: 140 };
  const ANCHOR = { x: 0.4, y: 0.75 };
  // two idle frames, each cut to its pixels on whole screen px (the sheet is 2x)
  const cuts = [
    { x: 40, y: 18, w: 64, h: 96 },
    { x: 36, y: 20, w: 72, h: 94 },
  ];
  const sheetManifest = (trimmed: boolean) => {
    const frames = [
      trimmed
        ? [
            { x: 2, y: 2, trim: cuts[0] },
            { x: 68, y: 2, trim: cuts[1] },
          ]
        : [
            { x: 2, y: 2 },
            { x: 164, y: 2 },
          ],
    ];
    return {
      ...manifest,
      atlases: {
        "archer-1": { image: "archer-1.png", width: 512, height: 256, sha256: "f".repeat(64) },
      },
      sheets: {
        archer: {
          atlas: "archer-1",
          frameWidth: FRAME.width,
          frameHeight: FRAME.height,
          scale: 2,
          ...(trimmed ? { trimmed: true } : {}),
          anchor: ANCHOR,
          directions: 1,
          // a walk clip too: only a sheet that walks may carry a scale and a trim (ADR-0058)
          animations: { idle: { fps: 5, loop: true, frames }, walk: { fps: 5, loop: true, frames } },
          source: "authored: test",
          licence: "Barrowspire-original",
        },
      },
    };
  };

  /** Registers the sheet on a scene whose textures make Phaser's real frames. */
  function registered(trimmed: boolean): RealFrame[] {
    const made = new Map<string, RealFrame>();
    const texture = { key: "art:archer-1", source: [{ width: 512, height: 256 }] };
    const scene = {
      cache: { json: { get: (key: string) => (key === MANIFEST_KEY ? sheetManifest(trimmed) : undefined) } },
      textures: {
        exists: () => true,
        get: () => ({
          has: (name: string) => made.has(name),
          add: (name: string, source: number, x: number, y: number, w: number, h: number) => {
            const frame = new PhaserFrame(texture, name, source, x, y, w, h);
            made.set(name, frame);
            return frame;
          },
        }),
      },
      anims: { exists: () => false, create: () => undefined },
      add: { graphics: () => new Proxy({}, { get: () => () => undefined }) },
    } as unknown as ArtScene;
    registerArt(scene, RESIDENT_ART, { warn: vi.fn() });
    return ["archer/idle/0/0", "archer/idle/0/1"].map((name) => made.get(name)!);
  }

  it("registers each frame as its cut, put back where it was cut from (Phaser's Frame.setTrim)", () => {
    registered(true).forEach((frame, i) => {
      expect(frame.trimmed).toBe(true);
      expect([frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight]).toEqual([i === 0 ? 2 : 68, 2, cuts[i].w, cuts[i].h]);
      expect([frame.x, frame.y]).toEqual([cuts[i].x, cuts[i].y]);
      expect([frame.realWidth, frame.realHeight]).toEqual([FRAME.width, FRAME.height]);
    });
    for (const frame of registered(false)) expect(frame.trimmed).toBe(false);
  });

  it("gives a sprite the size, display size and origin the whole frame gives it, at the 2x sheet's half scale", () => {
    const [cut, whole] = [registered(true), registered(false)];
    cut.forEach((frame, i) => {
      const a = new SpriteLike(frame).setScale(0.5).setOrigin(ANCHOR.x, ANCHOR.y);
      const b = new SpriteLike(whole[i]).setScale(0.5).setOrigin(ANCHOR.x, ANCHOR.y);
      const look = (s: RealSprite) => [s.width, s.height, s.displayWidth, s.displayHeight, s.displayOriginX, s.displayOriginY];
      expect(look(a)).toEqual(look(b));
      expect(look(a)).toEqual([160, 140, 80, 70, 64, 105]);
      // an arcade body is sized from the frame's real size (Body: `frame.realWidth`)
      expect([frame.realWidth, frame.realHeight]).toEqual([whole[i].realWidth, whole[i].realHeight]);
    });
  });

  it("draws every px of the cut where the whole frame draws it, in local px, before Phaser 4's vertex rounding", () => {
    // the renderer draws a frame's texels from (-displayOriginX + frame.x) (Phaser 4's
    // TransformerImage.run: x = -displayOriginX + uvSource.x, the frame's when uncropped)
    const [cut, whole] = [registered(true), registered(false)];
    cut.forEach((frame, i) => {
      // atlas px cutX + k holds frame px (trim.x, or 0) + k, drawn at local x -dox + frame.x + k
      const drawnAt = (framePx: number, f: RealFrame) => {
        const dox = new SpriteLike(f).setOrigin(ANCHOR.x, ANCHOR.y).displayOriginX;
        return -dox + f.x + (framePx - (f.trimmed ? cuts[i].x : 0));
      };
      for (const px of [cuts[i].x, cuts[i].x + 17, cuts[i].x + cuts[i].w - 1])
        expect(drawnAt(px, frame)).toBe(drawnAt(px, whole[i]));
    });
  });

  it("crops a menu portrait to the same frame px, the part outside the cut being clear", () => {
    const [cut, whole] = [registered(true), registered(false)];
    const window = { x: 30, y: 10, w: 88, h: 112 };
    const crop = (f: RealFrame) => f.setCropUVs({} as Crop, window.x, window.y, window.w, window.h, false, false);
    cut.forEach((frame, i) => {
      const a = crop(frame);
      const b = crop(whole[i]);
      // frame px p is atlas px cx + (p - x) in both: the same px drawn at the same place
      expect(a.cx - frame.cutX + cuts[i].x - a.x).toBe(0);
      expect(b.cx - whole[i].cutX - b.x).toBe(0);
      // the cut's crop lies inside the whole frame's: the rest is the frame's clear margin
      expect(a.x).toBeGreaterThanOrEqual(b.x);
      expect(a.y).toBeGreaterThanOrEqual(b.y);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width);
      expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height);
    });
  });

  it("is cropped by Phaser from the last frame's overlap on a frame change: why MenuFigure sets its window again", () => {
    const [first, second] = registered(true);
    const window = { x: 30, y: 10, w: 88, h: 112 };
    const crop = first.setCropUVs({} as Crop, window.x, window.y, window.w, window.h, false, false);
    expect(crop.x).toBe(cuts[0].x);
    // AnimationState.setCurrentFrame → Frame.updateCropUVs(crop): the window is now the overlap
    second.setCropUVs(crop, crop.x, crop.y, crop.width, crop.height, false, false);
    expect(crop.x).toBe(cuts[0].x);
    const fresh = second.setCropUVs({} as Crop, window.x, window.y, window.w, window.h, false, false);
    expect(fresh.x).toBe(cuts[1].x);
  });
});

// FS-VHGE7 §F R44–47, R50: the on-demand group, fetched on the running scene's loader.
describe("onDemandArt (FS-VHGE7 §F)", () => {
  const withBlood = {
    ...scoped,
    atlases: {
      ...scoped.atlases,
      "blood_demon-0": page("blood_demon-0.png"),
      "blood_demon-1": page("blood_demon-1.png"),
    },
    sheets: {
      ...scoped.sheets,
      creature_blood_demon_base: looping("blood_demon-0", {
        attack: { fps: 8, loop: false, atlas: "blood_demon-1", frames: [[{ x: 0, y: 0 }, { x: 40, y: 0 }]] },
      }),
    },
  };
  const held = ["props-0", "props-1", "creatures-0", "creatures-1", "boss-0", "boss-1"].map(atlasTextureKey);
  const bloodPages = [atlasTextureKey("blood_demon-0"), atlasTextureKey("blood_demon-1")];

  /** A running scene: its art registered and its loader idle, the on-demand load held open. */
  function running(opts: { textures?: string[]; failing?: string[]; manifest?: unknown } = {}) {
    const warn = vi.fn();
    const art = artLoaderStandin({
      manifest: opts.manifest ?? withBlood,
      cachedManifest: true,
      textures: [...held, ...(opts.textures ?? [])],
      failing: opts.failing,
      hold: true,
    });
    const library = registerArt(art.scene as unknown as ArtScene, SCENE_ART.BarrowspireScene, { warn });
    warn.mockClear();
    const demand = onDemandArt(art.scene as unknown as Phaser.Scene, library, { warn });
    return { art, library, demand, warn };
  }

  it("should queue the group's pages once, and only theirs, on the scene's loader (R44)", () => {
    const { art, demand } = running();
    demand.fetch("blood_demon", vi.fn());
    expect(art.queued).toEqual(bloodPages);
    demand.fetch("blood_demon", vi.fn());
    art.finish();
    demand.fetch("blood_demon", vi.fn());
    expect(art.queued).toEqual(bloodPages);
  });

  it("should queue only the pages not yet textures, and fetch from the art's folder (R44)", () => {
    const { art, demand } = running({ textures: [bloodPages[0]] });
    const image = vi.spyOn(art.scene.load, "image");
    demand.fetch("blood_demon", vi.fn());
    expect(art.queued).toEqual([bloodPages[1]]);
    expect(image).toHaveBeenCalledWith(bloodPages[1], "/art/blood_demon-1.png");
  });

  it("should tell the game a group has landed, once its frames are registered, for the UI scene's busts (FS-4X983 R33)", () => {
    const { art, demand } = running();
    const emit = vi.fn();
    Object.assign(art.scene, { game: { events: { emit } } });
    demand.fetch("blood_demon", vi.fn());
    expect(emit).not.toHaveBeenCalled();
    art.finish();
    expect(emit).toHaveBeenCalledWith(ART_LANDED, "blood_demon");
  });

  it("should register frames and animations, then tell the library, then call landed (R47)", () => {
    const { art, library, demand, warn } = running();
    const order: string[] = [];
    demand.fetch("blood_demon", () => {
      order.push("landed");
      expect(library.has("creature_blood_demon_base")).toBe(true);
      expect(art.anims.exists("creature_blood_demon_base/attack/0")).toBe(true);
    });
    expect(library.has("creature_blood_demon_base")).toBe(false);
    expect(art.textures.get(bloodPages[0]).getFrameNames()).toEqual([]);

    art.finish();

    expect(order).toEqual(["landed"]);
    expect(art.textures.get(bloodPages[1]).getFrameNames()).toEqual([
      "creature_blood_demon_base/attack/0/0",
      "creature_blood_demon_base/attack/0/1",
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should land at once when every page is already a texture", () => {
    const { art, library, demand } = running({ textures: bloodPages });
    const landed = vi.fn();
    demand.fetch("blood_demon", landed);
    expect(art.queued).toEqual([]);
    expect(landed).toHaveBeenCalledOnce();
    expect(library.has("creature_blood_demon_base")).toBe(true);
  });

  it("should show no bar and no fade (R45)", () => {
    const { art, demand } = running();
    const before = art.drawn.length; // registerArt's placeholder
    demand.fetch("blood_demon", vi.fn());
    art.finish();
    expect(art.camera.fades).toEqual([]);
    expect(art.drawn.length).toBe(before);
  });

  it("should not land a group with a failed page, warn once, and not retry in this scene (R50)", () => {
    const { art, library, demand, warn } = running({ failing: [bloodPages[1]] });
    const landed = vi.fn();
    demand.fetch("blood_demon", landed);
    art.finish();

    expect(landed).not.toHaveBeenCalled();
    expect(library.has("creature_blood_demon_base")).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("blood_demon");

    demand.fetch("blood_demon", landed);
    expect(art.queued).toEqual(bloodPages);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("should warn once when the manifest has no such group", () => {
    const { demand, warn } = running({ manifest: scoped });
    const landed = vi.fn();
    demand.fetch("blood_demon", landed);
    expect(landed).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
  });

  it("should call its downloads off if the scene stops mid-load (R50)", () => {
    const { art, demand } = running();
    const landed = vi.fn();
    demand.fetch("blood_demon", landed);
    art.decoding(bloodPages[0]); // past aborting: its image is decoding

    art.stop();
    art.landStrays();

    expect(art.textures.exists(bloodPages[0])).toBe(false);
    expect(art.textures.exists(bloodPages[1])).toBe(false);
    expect(art.consoleErrors).toEqual([]);
    expect(landed).not.toHaveBeenCalled();
  });

  it("should fetch afresh on a later scene start, its own record of what it asked (R50)", () => {
    const { art, library, demand } = running();
    demand.fetch("blood_demon", vi.fn());
    art.finish();
    for (const key of bloodPages) art.textures.remove(key);

    onDemandArt(art.scene as unknown as Phaser.Scene, library).fetch("blood_demon", vi.fn());

    expect(art.queued).toEqual([...bloodPages, ...bloodPages]);
  });
});

// FS-4X983 R18, R26: a head group fetched on demand brings its pages' mask twins with them
describe("onDemandArt: a head group's mask twins (FS-4X983 R18, R26)", () => {
  const HEAD = "head_mercenary_base_m_orc-0";
  const withHead = {
    ...scoped,
    masks: MASK_ENCODING,
    atlases: { ...scoped.atlases, [HEAD]: { ...page(`${HEAD}.png`), mask: { image: `${HEAD}_mask.png`, sha256: "c".repeat(64) } } },
    sheets: { ...scoped.sheets, head_on_demand: looping(HEAD) },
  };
  const held = ["props-0", "props-1", "creatures-0", "creatures-1", "boss-0", "boss-1"].map(atlasTextureKey);

  /** A running run on a renderer the recolour draws on (WebGL), or on Canvas. */
  function running(webgl: boolean) {
    const art = artLoaderStandin({ manifest: withHead, cachedManifest: true, textures: held, hold: true });
    const renderNodes = { hasNode: (name: string) => webgl && name === RECOLOUR_SUBMITTER };
    Object.assign(art.scene, { sys: { ...(art.scene as { sys?: object }).sys, renderer: { renderNodes } } });
    const library = registerArt(art.scene as unknown as ArtScene, SCENE_ART.BarrowspireScene, { warn: vi.fn() });
    return { art, library, demand: onDemandArt(art.scene as unknown as Phaser.Scene, library, { warn: vi.fn() }) };
  }

  it("should queue each page's mask with it, in the same load, and land the head once both are in", () => {
    const { art, library, demand } = running(true);
    const landed = vi.fn();
    demand.fetch("head_mercenary_base_m_orc", landed);
    expect(art.queued).toEqual([atlasTextureKey(HEAD), maskTextureKey(HEAD)]);
    art.finish();
    expect(landed).toHaveBeenCalledOnce();
    expect(library.has("head_on_demand")).toBe(true);
    expect(art.textures.exists(maskTextureKey(HEAD))).toBe(true);
  });

  it("should queue no mask on the Canvas renderer: the head draws at its baked tones", () => {
    const { art, demand } = running(false);
    demand.fetch("head_mercenary_base_m_orc", vi.fn());
    expect(art.queued).toEqual([atlasTextureKey(HEAD)]);
  });
});

// FS-C8VM7 §G R42-R43, ADR-0081 Decisions 3-4: a floor's variant groups, fetched as a list,
// called off and evicted while the scene runs.
describe("onDemandArt for a floor's pool (FS-C8VM7 §G R42-R43)", () => {
  const withVariants = {
    ...scoped,
    atlases: {
      ...scoped.atlases,
      "ghast-0": page("ghast-0.png"),
      "shade-0": page("shade-0.png"),
      "ogre-0": page("ogre-0.png"),
    },
    sheets: {
      ...scoped.sheets,
      creature_ghast_base: looping("ghast-0"),
      creature_shade_base: looping("shade-0"),
      creature_ogre_base: looping("ogre-0"),
    },
  };
  const held = ["props-0", "props-1", "creatures-0", "creatures-1", "boss-0", "boss-1"].map(atlasTextureKey);
  const key = atlasTextureKey;

  function running(opts: { textures?: string[]; failing?: string[] } = {}) {
    const warn = vi.fn();
    const art = artLoaderStandin({
      manifest: withVariants,
      cachedManifest: true,
      textures: [...held, ...(opts.textures ?? [])],
      failing: opts.failing,
      hold: true,
    });
    const library = registerArt(art.scene as unknown as ArtScene, SCENE_ART.BarrowspireScene, { warn });
    warn.mockClear();
    const demand = onDemandArt(art.scene as unknown as Phaser.Scene, library, { warn });
    return { art, library, demand, warn };
  }

  it("should queue each named group's pages, and say which group landed", () => {
    const { art, library, demand } = running();
    const landed = vi.fn();
    demand.prefetch(["ghast", "ogre"], landed);
    expect(art.queued).toEqual([key("ghast-0"), key("ogre-0")]);
    art.finish();
    expect(landed.mock.calls).toEqual([["ghast"], ["ogre"]]);
    expect(library.has("creature_ghast_base")).toBe(true);
    expect(demand.holding().sort()).toEqual(["ghast", "ogre"]);
  });

  it("should count a group in flight as held, and not ask for one held or in flight again", () => {
    const { art, demand } = running();
    demand.prefetch(["ghast"], vi.fn());
    expect(demand.holding()).toEqual(["ghast"]);
    demand.prefetch(["ghast"], vi.fn());
    art.finish();
    demand.prefetch(["ghast"], vi.fn());
    expect(art.queued).toEqual([key("ghast-0")]);
  });

  it("should call off a released download: it lands nothing, and may be asked for again", () => {
    const { art, library, demand } = running();
    const landed = vi.fn();
    demand.prefetch(["ghast", "shade"], landed);
    demand.release(["shade"]);
    expect(demand.holding()).toEqual(["ghast"]);

    art.finish();

    expect(landed.mock.calls).toEqual([["ghast"]]);
    expect(art.textures.exists(key("shade-0"))).toBe(false);
    expect(library.has("creature_shade_base")).toBe(false);
    expect(art.anims.exists("creature_shade_base/idle/0")).toBe(false);

    demand.prefetch(["shade"], landed);
    expect(art.queued).toEqual([key("ghast-0"), key("shade-0"), key("shade-0")]);
  });

  it("should land a called-off download asked for again before it arrives", () => {
    const { art, library, demand } = running();
    demand.prefetch(["shade"], vi.fn());
    demand.release(["shade"]);
    const landed = vi.fn();
    demand.fetch("shade", landed);
    art.finish();
    expect(landed).toHaveBeenCalledOnce();
    expect(library.has("creature_shade_base")).toBe(true);
  });

  it("should evict a released held group, animations first, and forget it in the library", () => {
    const { art, library, demand } = running();
    demand.prefetch(["ghast", "shade"], vi.fn());
    art.finish();
    expect(art.anims.exists("creature_shade_base/idle/0")).toBe(true);

    demand.release(["shade"]);

    expect(art.textures.exists(key("shade-0"))).toBe(false);
    expect(art.anims.exists("creature_shade_base/idle/0")).toBe(false);
    expect(library.has("creature_shade_base")).toBe(false);
    expect(library.has("creature_ghast_base")).toBe(true);
    expect(demand.holding()).toEqual(["ghast"]);
  });

  it("should fetch an evicted group afresh, frames and animations registered again", () => {
    const { art, library, demand } = running();
    demand.prefetch(["shade"], vi.fn());
    art.finish();
    demand.release(["shade"]);

    const landed = vi.fn();
    demand.prefetch(["shade"], landed);
    art.finish();

    expect(landed).toHaveBeenCalledWith("shade");
    expect(library.has("creature_shade_base")).toBe(true);
    expect(art.anims.exists("creature_shade_base/idle/0")).toBe(true);
  });

  it("should keep a failed group's stand-in with one warning, and ask again only on a prefetch (Edge States)", () => {
    const { art, demand, warn } = running({ failing: [key("ogre-0")] });
    const landed = vi.fn();
    demand.prefetch(["ogre"], landed);
    art.finish();
    expect(landed).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
    expect(demand.holding()).toEqual([]);

    demand.fetch("ogre", vi.fn());
    expect(art.queued).toEqual([key("ogre-0")]);

    demand.prefetch(["ogre"], landed);
    expect(art.queued).toEqual([key("ogre-0"), key("ogre-0")]);
  });

  it("should leave a group it never asked for alone on release", () => {
    const { art, demand } = running({ textures: [key("ogre-0")] });
    demand.release(["ogre", "nothing"]);
    expect(art.textures.exists(key("ogre-0"))).toBe(true);
  });
});
