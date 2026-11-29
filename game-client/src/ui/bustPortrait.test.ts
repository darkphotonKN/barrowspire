import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BustStage } from "./bustPortrait";

/** A 2d context whose every pixel is opaque: the figure fills the frame. */
function opaqueCanvas() {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
    }),
  };
  return canvas;
}

/** A stage whose texture manager has the frame only once `loaded` says so. */
function stage(loaded: () => boolean) {
  const frame = { realWidth: 40, realHeight: 60, cutX: 0, cutY: 0, cutWidth: 40, cutHeight: 60, x: 0, y: 0, source: { image: {} } };
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return {
    add: { image: vi.fn(() => chain) },
    textures: { getFrame: () => (loaded() ? frame : null) },
  } as unknown as BustStage;
}

describe("a bust cut from a frame that was not loaded yet (FS-C4JWH Edge States: a failed folk download)", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => opaqueCanvas() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should draw the bust once the frame is there, though an earlier ask found none", async () => {
    const { maskedBust } = await import("./bustPortrait");
    let loaded = false;
    const scene = stage(() => loaded);

    expect(maskedBust(scene, { texture: "art:folk-0", frame: "folk_quartermaster/idle/4/0" }, 0, 0, 20)).toBeUndefined();
    loaded = true;

    expect(maskedBust(scene, { texture: "art:folk-0", frame: "folk_quartermaster/idle/4/0" }, 0, 0, 20)).toBeDefined();
  });
});

// FS-4X983 R33 (ADR-0059 Decision 5): a player's bust is drawn from its layers into its own texture
describe("a figure's bust, cut from its layers into its own texture", () => {
  const drawn: unknown[][] = [];
  beforeEach(() => {
    drawn.length = 0;
    vi.stubGlobal("document", {
      createElement: () => {
        const canvas = opaqueCanvas();
        const ctx = canvas.getContext();
        return { ...canvas, getContext: () => ({ ...ctx, drawImage: (...a: unknown[]) => void drawn.push(a) }) };
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A stage over two atlas pages, a body's frame and a head's cut at its trim offset; it records textures added and removed. */
  function figureStage() {
    const body = { realWidth: 40, realHeight: 60, cutX: 100, cutY: 0, cutWidth: 40, cutHeight: 60, x: 0, y: 0, source: { image: "body-page" } };
    const head = { realWidth: 40, realHeight: 60, cutX: 300, cutY: 20, cutWidth: 12, cutHeight: 10, x: 14, y: 4, source: { image: "head-page" } };
    const owned = new Map<string, { realWidth: number; realHeight: number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; x: number; y: number; source: { image: unknown } }>();
    const images: string[] = [];
    /** A world's scene-scoped head pages, while it holds them. */
    const pages = new Set(["art:head_mercenary_base_m_human-0"]);
    const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
    const scene = {
      add: { image: vi.fn((_x: number, _y: number, texture: string) => (images.push(texture), chain)) },
      textures: {
        getFrame: (texture: string, frame: string) =>
          owned.get(texture) ??
          (texture === "art:mercenary-1" ? (frame.startsWith("head_") ? head : body) : null) ??
          (pages.has(texture) ? head : null),
        addCanvas: vi.fn((key: string, canvas: { width: number; height: number }) => {
          owned.set(key, { realWidth: canvas.width, realHeight: canvas.height, cutX: 0, cutY: 0, cutWidth: canvas.width, cutHeight: canvas.height, x: 0, y: 0, source: { image: canvas } });
        }),
        remove: vi.fn((key: string) => owned.delete(key)),
      },
    };
    return { scene: scene as unknown as BustStage, owned, images, pages };
  }
  const layers = [
    { texture: "art:mercenary-1", frame: "char_mercenary_base_m/idle/1/0" },
    { texture: "art:mercenary-1", frame: "head_mercenary_base_m_human_tied/idle/1/0" },
  ];

  it("should draw the body, then the head at its cut's offset, into a texture of its own, holding no atlas frame", async () => {
    const { figureBust } = await import("./bustPortrait");
    const { scene, owned, images } = figureStage();
    const bust = figureBust(scene, layers, 0, 0, 20);
    expect(bust?.texture).toMatch(/^bust:figure:/);
    expect([...owned.keys()]).toEqual([bust!.texture]);
    expect(drawn.slice(0, 2)).toEqual([
      ["body-page", 100, 0, 40, 60, 0, 0, 40, 60],
      ["head-page", 300, 20, 12, 10, 14, 4, 12, 10],
    ]);
    // the medallion's image is the bust's texture, never an atlas page
    expect(images).toEqual([bust!.texture]);
  });

  // ADR-0059 Decision 5: the UI scene outlives the world whose head group a bust was cut from
  it("should keep its own texture, and draw from it alone, once the head page it was cut from is evicted (FS-4X983 R33)", async () => {
    const { figureBust } = await import("./bustPortrait");
    const { scene, owned, images, pages } = figureStage();
    const bust = figureBust(scene, [layers[0], { texture: "art:head_mercenary_base_m_human-0", frame: "head_mercenary_base_m_human_long/idle/1/0" }], 0, 0, 20);
    pages.clear();
    expect([...owned.keys()]).toEqual([bust!.texture]);
    expect(images).toEqual([bust!.texture]);
  });

  it("should let its own texture go with it, and make none when a layer is not loaded", async () => {
    const { figureBust, freeBust } = await import("./bustPortrait");
    const { scene, owned } = figureStage();
    freeBust(scene, figureBust(scene, layers, 0, 0, 20)!);
    expect(owned.size).toBe(0);
    expect(figureBust(scene, [...layers, { texture: "art:head_group-0", frame: "x" }], 0, 0, 20)).toBeUndefined();
    expect(owned.size).toBe(0);
  });
});
