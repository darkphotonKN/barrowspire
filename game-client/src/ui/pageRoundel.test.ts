import { afterEach, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import { mix, palette } from "@/utils/canvasPalette";
import { circle } from "./abilityIcons";
import { GREYED_ALPHA } from "./knockout";
import { PAGE_ROUNDEL_SIZE, PageRoundel, type PageIcon } from "./pageRoundel";

// FS-X2CMM §I R45, ADR-0094 (I-X2CMM-9), inked by §Change: Illuminated pages C1 and ADR-0095 (I-X2CMM-24):
// a class book page's state changes only the inks its layers wear, and its textures are built once.


/** A page small enough to read: a disc body with a bar cut across it, a bone dot on it. */
const ICON: PageIcon = {
  pigment: "lapis",
  glyph: {
    body: { silhouette: [circle(0, 0, 10, 16)], cuts: [{ path: [[-8, 0], [8, 0]] }] },
    bone: { silhouette: [circle(-4, -4, 2, 8)], cuts: [] },
    lines: [{ ring: { x: 0, y: 0, r: 10 } }],
  },
};
const BOX = { x: 100, y: 200, width: 44, height: 44 };

/** A stand-in scene that makes textures and images, each recording its tints, alpha and place. */
function stage(makes = true, canvases = false) {
  /** The canvas textures the scene holds, by key, each with the radial stops painted on it. */
  const painted = new Map<string, { width: number; stops: [number, string][] }>();
  const moves: string[] = [];
  const textures: { width: number; tints?: number[]; alpha?: number; x?: number; visible?: boolean; destroyed: boolean }[] = [];
  const images: { tints?: number[]; alpha?: number; x?: number; texture?: string; visible?: boolean; destroyed: boolean }[] = [];
  const graphics = (): unknown => {
    const self: unknown = new Proxy({}, { get: () => () => self });
    return self;
  };
  const renderTexture = (_x: number, _y: number, width: number) => {
    const t: (typeof textures)[number] = { width, destroyed: false };
    textures.push(t);
    const self: Record<string, unknown> = { width, height: width, texture: {} };
    Object.assign(self, {
      setScrollFactor: () => self,
      setDepth: () => self,
      setScale: () => self,
      setPosition: (x: number) => ((t.x = x), self),
      setTint: (...c: number[]) => ((t.tints = c.length === 1 ? [c[0], c[0], c[0], c[0]] : c), self),
      setAlpha: (a: number) => ((t.alpha = a), self),
      setVisible: (v: boolean) => ((t.visible = v), self),
      draw: () => self,
      erase: () => self,
      render: () => self,
      destroy: () => void (t.destroyed = true),
    });
    return self;
  };
  const image = (_x: number, _y: number, key?: unknown) => {
    const i: (typeof images)[number] = { destroyed: false, texture: typeof key === "string" ? key : undefined };
    images.push(i);
    const self: Record<string, unknown> = { kind: "image", i };
    for (const m of ["setScrollFactor", "setDepth", "setScale", "setTintMode", "setDisplaySize"]) self[m] = () => self;
    self.setPosition = (x: number) => ((i.x = x), self);
    self.setAlpha = (a: number) => ((i.alpha = a), self);
    self.setVisible = (v: boolean) => ((i.visible = v), self);
    self.setTexture = (k: string) => ((i.texture = k), self);
    self.setTint = (...c: number[]) => ((i.tints = c), self);
    self.destroy = () => void (i.destroyed = true);
    return self;
  };
  const createCanvas = (key: string, width: number) => {
    const entry = { width, stops: [] as [number, string][] };
    painted.set(key, entry);
    const gradient = { addColorStop: (at: number, css: string) => void entry.stops.push([at, css]) };
    const ctx = new Proxy({} as Record<string, unknown>, { get: (_t, m: string) => (m === "createRadialGradient" ? () => gradient : () => undefined), set: () => true });
    return { getContext: () => ctx, refresh: () => undefined };
  };
  const children = {
    moveBelow: () => {},
    moveAbove: (a: { kind?: string }, b: { width?: number }) => void moves.push(`${a.kind ?? "?"} over ${b.width ?? "?"}`),
  };
  const scene = (
    makes
      ? {
          add: { renderTexture, image },
          make: { graphics },
          children,
          ...(canvases ? { textures: { exists: (k: string) => painted.has(k), createCanvas } } : {}),
        }
      : { add: {} }
  ) as unknown as Phaser.Scene;
  return { scene, textures, images, painted, moves };
}

describe("PageRoundel (FS-X2CMM R45, ADR-0094, ADR-0095: the shared knockout renderer and the ground's light)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it("should change only its inks with its state and the pointer, building nothing again", () => {
    const env = stage();
    const roundel = new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.book });
    roundel.show(BOX, "ready");
    roundel.show(BOX, "ready", true);
    expect(env.textures[1].alpha).toBe(1);
    roundel.show(BOX, "locked", true);
    expect(env.textures).toHaveLength(4);
    expect(env.textures[1]).toMatchObject({ tints: Array(4).fill(palette.hudFaint), alpha: GREYED_ALPHA });
    expect(env.textures[2].tints).toEqual(Array(4).fill(palette.bookPigment.lockedGround));
    roundel.destroy();
    expect(env.textures.every((t) => t.destroyed)).toBe(true);
  });

  it("should build its layers anew on a render-scale change, in the state last shown", () => {
    const env = stage();
    const roundel = new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.book });
    roundel.show(BOX, "locked");
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(8);
    expect(env.textures.slice(0, 4).every((t) => t.destroyed)).toBe(true);
    expect(env.textures[5]).toMatchObject({ width: 176, tints: Array(4).fill(palette.hudFaint), alpha: GREYED_ALPHA });
    roundel.destroy();
  });

  it("should light the ground from its centre top with one shared radial per size and render scale, just over the ground, in the state's ink", () => {
    const env = stage(true, true);
    const [a, b] = [0, 1].map(() => new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.book }));
    a.show(BOX, "ready");
    b.show(BOX, "ready", true);
    expect([...env.painted.keys()]).toHaveLength(1);
    const [{ width, stops }] = [...env.painted.values()];
    expect(width).toBe(88);
    // opaque white at the centre falling to clear at the rim: the tint gives it its colour
    expect(stops[0][0]).toBe(0);
    expect(stops[stops.length - 1]).toEqual([1, "rgba(255, 255, 255, 0)"]);
    const lights = env.images.filter((i) => i.texture);
    expect(lights).toHaveLength(2);
    expect(lights[0]).toMatchObject({ tints: [palette.bookPigment.lapis], alpha: 1, x: 122 });
    expect(lights[1].tints).toEqual([mix(palette.bookPigment.lapis, palette.bookPigment.bone, 0.15)]);
    expect(env.moves).toEqual(["image over 88", "image over 88"]);
    a.show(BOX, "locked");
    expect(lights[0].alpha).toBe(0);
    const before = lights[0].texture;
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.painted.size).toBe(2);
    expect(lights[0].texture).not.toBe(before);
    expect(lights.every((l) => l.texture === lights[0].texture)).toBe(true);
    expect(env.moves.slice(2)).toEqual(["image over 176", "image over 176"]);
    a.destroy();
    b.destroy();
    expect(lights.every((l) => l.destroyed)).toBe(true);
  });

  it("should hide with its textures kept, and stand again on its next show, building nothing (§Change: the open tome C7)", () => {
    const env = stage(true, true);
    const roundel = new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.tomePage });
    const box = { ...BOX, width: 64, height: 64 };
    roundel.show(box, "ready");
    roundel.hide();
    expect([...env.textures, ...env.images].every((o) => o.visible === false && !o.destroyed)).toBe(true);
    // a new render scale while hidden builds nothing until it is shown again
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    expect(env.textures).toHaveLength(4);
    roundel.show(box, "dim");
    expect(env.textures.filter((t) => !t.destroyed)).toHaveLength(4);
    expect(env.textures.filter((t) => !t.destroyed).every((t) => t.visible !== false)).toBe(true);
    expect(env.images.filter((i) => !i.destroyed).every((i) => i.visible !== false)).toBe(true);
    roundel.destroy();
  });

  it("should stand on a flat ground where the scene makes no canvas for the light", () => {
    const env = stage();
    const roundel = new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.book });
    expect(roundel.show(BOX, "ready")).toBe(true);
    expect(env.images).toHaveLength(1);
    roundel.destroy();
  });

  it("should say it cannot stand on a scene that makes no textures, and stay down", () => {
    const env = stage(false);
    const roundel = new PageRoundel({ scene: env.scene, depth: 1000, icon: ICON, size: PAGE_ROUNDEL_SIZE.book });
    expect(roundel.show(BOX, "ready")).toBe(false);
    expect(roundel.show(BOX, "ready")).toBe(false);
  });
});
