import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { worldDepth } from "@/render/iso";
import { palette } from "@/utils/canvasPalette";
import { LAYER_ROUND_MODE } from "@/render/viewport/layered";
import { ROUND_MODE } from "@/render/viewport/rounding";
import {
  SILHOUETTE_ALPHA,
  SILHOUETTE_DEPTH,
  SILHOUETTE_MASK,
  SILHOUETTE_TINT,
  Silhouette,
  type SilhouetteBody,
  type SilhouetteScene,
} from "./silhouette";

/** The indoor blackout's depth (FS-9PN7X §D): the silhouette stays under it. */
const BLACKOUT_DEPTH = 500;
/** The light-map's depth (`LIGHTMAP_DEPTH`): the silhouette is lit like the player it copies. */
const LIGHTMAP_DEPTH = 135;

/** A frame's width and height in the stub: what an origin is measured along. */
const FRAME = { width: 100, height: 120 };

/** One image the silhouette makes: its calls, and the fields a draw (and `drawAsOne`) reads. */
function stubImage() {
  const calls: Record<string, unknown[][]> = {};
  const destroyed: (() => void)[] = [];
  const img: Record<string, unknown> & {
    x: number;
    y: number;
    visible: boolean;
    vertexRoundMode: string;
  } = {
    x: 0,
    y: 0,
    originX: 0.5,
    originY: 0.5,
    displayOriginX: FRAME.width / 2,
    displayOriginY: FRAME.height / 2,
    scaleX: 1,
    scaleY: 1,
    visible: true,
    vertexRoundMode: ROUND_MODE,
    parentContainer: null,
  };
  const record =
    (name: string, then?: (...a: never[]) => void) =>
    (...a: unknown[]) => {
      (calls[name] ??= []).push(a);
      then?.(...(a as never[]));
      return img;
    };
  for (const m of ["setTexture", "setScale", "setFlipX", "setDepth", "setAlpha", "setTint", "setTintMode"])
    img[m] = record(m);
  img.setPosition = record("setPosition", (x: number, y: number) => ((img.x = x), (img.y = y)));
  img.setOrigin = record("setOrigin", (x: number, y: number) => {
    Object.assign(img, { originX: x, originY: y, displayOriginX: x * FRAME.width, displayOriginY: y * FRAME.height });
  });
  img.setVisible = record("setVisible", (v: boolean) => (img.visible = v));
  img.once = (_e: string, fn: () => void) => (destroyed.push(fn), img);
  img.destroy = record("destroy", () => destroyed.forEach((fn) => fn()));
  return { img, calls };
}

function stubScene() {
  const images: ReturnType<typeof stubImage>[] = [];
  const add = {
    image: vi.fn(() => {
      const made = stubImage();
      images.push(made);
      return made.img;
    }),
    container: vi.fn(),
    renderTexture: vi.fn(),
  };

  // the container both images stand in: what it is masked by, how deep and how dim it draws
  const group = { calls: {} as Record<string, unknown[][]>, children: [] as unknown[] };
  const recordOn =
    (into: { calls: Record<string, unknown[][]> }, self: () => unknown) =>
    (name: string) =>
    (...a: unknown[]) => {
      (into.calls[name] ??= []).push(a);
      return self();
    };
  const filterCamera = { setOrigin: vi.fn(), setAlpha: vi.fn() };
  const c: Record<string, unknown> = {
    scrollFactorX: 1,
    scrollFactorY: 1,
    filtersFocusContext: true,
    filterCamera,
  };
  const onGroup = recordOn(group, () => c);
  for (const m of ["setDepth", "setAlpha", "enableFilters"]) c[m] = onGroup(m);
  // Phaser 4's mask filter (`maskInView`): what the container is masked by
  c.filters = { external: { addMask: (...a: unknown[]) => ((group.calls.addMask ??= []).push(a), {}) } };
  c.destroy = (...a: unknown[]) => {
    (group.calls.destroy ??= []).push(a);
    for (const image of images) (image.img.destroy as () => void)();
  };
  add.container.mockImplementation((_x: number, _y: number, children: unknown[]) => {
    group.children = children;
    for (const child of children) (child as { parentContainer: unknown }).parentContainer = { x: 0, y: 0, parentContainer: null };
    return c;
  });

  // the mask's render texture: what it was cleared to and drawn with, frame by frame
  const mask = { calls: {} as Record<string, unknown[][]> };
  const rt: Record<string, unknown> = {};
  for (const m of ["setOrigin", "setPosition", "setVisible", "clear", "draw", "render", "destroy"])
    rt[m] = (...a: unknown[]) => {
      (mask.calls[m] ??= []).push(a);
      return rt;
    };
  add.renderTexture.mockImplementation(() => rt);

  // the scene's draw: `prerender`, then the draw itself, then `render` (Phaser's order)
  const handlers = new Map<string, Set<() => void>>();
  const events = {
    on: (e: string, fn: () => void) => (handlers.get(e) ?? handlers.set(e, new Set()).get(e)!).add(fn),
    off: (e: string, fn: () => void) => handlers.get(e)?.delete(fn),
  };
  const fire = (e: string) => handlers.get(e)?.forEach((fn) => fn());
  const camera = { originX: 0, originY: 0, x: 0, y: 0, zoomX: 1.37, zoomY: 1.37, scrollX: 0, scrollY: 0 };

  const image = {
    get calls() {
      return images[0].calls;
    },
    get visible() {
      return images[0].img.visible;
    },
  };
  const last = (name: string) => images[0].calls[name]?.at(-1);
  return {
    scene: { add, cameras: { main: camera }, events } as unknown as SilhouetteScene,
    image,
    images,
    group,
    filterCamera,
    last,
    add,
    mask,
    rt,
    camera,
    fire,
    handlers,
  };
}

/** A body sprite in a character's container, as the scenes build them. */
const body = (frame: string, at = { x: 300, y: 200 }): SilhouetteBody => ({
  texture: { key: "art:characters-0" },
  frame: { name: frame },
  x: 0,
  y: -4,
  originX: 0.5,
  originY: 0.9,
  scaleX: 1,
  scaleY: 1,
  flipX: false,
  parentContainer: { x: at.x, y: at.y, parentContainer: null },
});

/** A covering piece as the scenes hand them over: a drawn game object where it stands. */
const piece = (x: number, y: number, visible = true) => ({ x, y, visible });
const ROOF = [piece(280, 120)];

describe("Silhouette (FS-9PN7X §E.3)", () => {
  // checked by `tsc`: a real scene and a real body sprite fit the slices the helper reads
  it("should take a Phaser scene and a body sprite", () => {
    const fits = (scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite) => {
      const s: SilhouetteScene = scene;
      const b: SilhouetteBody = sprite;
      return [s, b];
    };
    expect(fits).toBeTypeOf("function");
  });

  it("should be a dim copy tinted with a canvas token, drawn over the buildings and under the blackout", () => {
    const { scene, last, group, filterCamera } = stubScene();
    new Silhouette(scene);
    expect(SILHOUETTE_TINT).toBe(palette.markerSelf);
    expect(last("setTint")).toEqual([SILHOUETTE_TINT]);
    // Phaser 4's TintModes.FILL: a flat fill of the body's shape
    expect(last("setTintMode")).toEqual([1]);
    expect(SILHOUETTE_ALPHA).toBeGreaterThan(0);
    expect(SILHOUETTE_ALPHA).toBeLessThan(1);
    // dimmed once, the masked whole as it is drawn out: a body and head that meet never darken there
    expect(filterCamera.setAlpha.mock.calls).toEqual([[SILHOUETTE_ALPHA]]);
    expect(last("setAlpha")).toBeUndefined();
    expect(group.calls.setDepth?.at(-1)).toEqual([SILHOUETTE_DEPTH]);
    // over every world piece, however far into the map it sorts
    expect(SILHOUETTE_DEPTH).toBeGreaterThan(worldDepth(100_000, 100_000, 9));
    expect(SILHOUETTE_DEPTH).toBeLessThan(LIGHTMAP_DEPTH);
    expect(SILHOUETTE_DEPTH).toBeLessThan(BLACKOUT_DEPTH);
  });

  it("should start hidden", () => {
    const { scene, image } = stubScene();
    new Silhouette(scene);
    expect(image.visible).toBe(false);
  });

  it("should show while covered, copying the body's current frame on its drawn position", () => {
    const { scene, image, last } = stubScene();
    const s = new Silhouette(scene);
    s.update(body("hero/walk/2/1"), ROOF);
    expect(image.visible).toBe(true);
    expect(last("setTexture")).toEqual(["art:characters-0", "hero/walk/2/1"]);
    expect(last("setPosition")).toEqual([300, 196]);
    expect(last("setOrigin")).toEqual([0.5, 0.9]);
    expect(last("setScale")).toEqual([1, 1]);
    expect(last("setFlipX")).toEqual([false]);
  });

  // FS-4X983 R20, ADR-0057 "share one mask": a layered figure is silhouetted whole and as one, its
  // head over its body in one container under one mask, drawn as the figure itself is (`drawAsOne`)
  it("should copy a layered figure's head over its body, the two under one mask and drawn as one", () => {
    const { scene, add, images, group, fire, camera } = stubScene();
    const s = new Silhouette(scene);
    expect(add.container).toHaveBeenCalledTimes(1);
    expect(group.children).toEqual(images.map((i) => i.img));
    expect(group.calls.addMask).toHaveLength(1);
    for (const { calls } of images) expect(calls.addMask).toBeUndefined();

    const at = { x: 300.4, y: 200.3 };
    s.update(body("hero/walk/2/1", at), ROOF, { ...body("head/walk/2/1", at), texture: { key: "art:characters-1" } });
    const [b, h] = images;
    expect(b.calls.setTexture.at(-1)).toEqual(["art:characters-0", "hero/walk/2/1"]);
    expect(h.calls.setTexture.at(-1)).toEqual(["art:characters-1", "head/walk/2/1"]);
    expect([b.img.visible, h.img.visible]).toEqual([true, true]);

    // for the draw: one nudge for both, unrounded, the frame box's corner on a backing px
    fire("prerender");
    expect([b.img.vertexRoundMode, h.img.vertexRoundMode]).toEqual([LAYER_ROUND_MODE, LAYER_ROUND_MODE]);
    expect([h.img.x, h.img.y]).toEqual([b.img.x, b.img.y]);
    const left = camera.zoomX * (b.img.x - (b.img.displayOriginX as number));
    expect(left).toBeCloseTo(Math.round(left), 9);
    fire("render");
    expect([b.img.x, b.img.y, h.img.x, h.img.y]).toEqual([300.4, 196.3, 300.4, 196.3]);

    s.update(body("hero/walk/2/1"), ROOF);
    expect(h.img.visible).toBe(false);
    s.update(null, []);
    expect(b.img.visible).toBe(false);
  });

  it("should follow the body frame by frame", () => {
    const { scene, last } = stubScene();
    const s = new Silhouette(scene);
    s.update(body("hero/walk/2/1"), ROOF);
    s.update({ ...body("hero/walk/2/2", { x: 310, y: 205 }), flipX: true }, ROOF);
    expect(last("setTexture")).toEqual(["art:characters-0", "hero/walk/2/2"]);
    expect(last("setPosition")).toEqual([310, 201]);
    expect(last("setFlipX")).toEqual([true]);
  });

  it("should hide the instant nothing covers, and with no body at all", () => {
    const { scene, image } = stubScene();
    const s = new Silhouette(scene);
    s.update(body("hero/idle/0/0"), ROOF);
    s.update(body("hero/idle/0/0"), []);
    expect(image.visible).toBe(false);
    s.update(body("hero/idle/0/0"), ROOF);
    s.update(null, ROOF);
    expect(image.visible).toBe(false);
  });

  it("should let go of its images and its mask when destroyed, and stop drawing them", () => {
    const { scene, images, mask, handlers } = stubScene();
    new Silhouette(scene).destroy();
    for (const { calls } of images) expect(calls.destroy).toHaveLength(1);
    expect(mask.calls.destroy).toHaveLength(1);
    expect([...handlers.values()].every((fns) => fns.size === 0)).toBe(true);
  });

  // Seen in I-9PN7X-6's shots: half behind a room, the player's visible head and shoulders went
  // brass too. The silhouette shows only where the covering pieces' own pixels are.
  describe("only the covered part", () => {
    it("should be masked by a hidden texture of the covering pieces, never drawn on its own", () => {
      const { scene, group, mask, add, rt, camera } = stubScene();
      new Silhouette(scene);
      expect(add.renderTexture).toHaveBeenCalledTimes(1);
      // in screen space, as Phaser 3's bitmap mask was: seen through the scene's camera
      expect(group.calls.addMask?.at(-1)).toEqual([rt, false, camera]);
      expect(mask.calls.setVisible?.at(-1)).toEqual([false]);
      expect(mask.calls.setOrigin?.at(-1)).toEqual([0, 0]);
    });

    it("should redraw the mask each frame from the pieces covering the player, where they stand", () => {
      const { scene, mask } = stubScene();
      const s = new Silhouette(scene);
      const wall = piece(320, 230);
      const roof = piece(280, 120);
      s.update(body("hero/walk/2/1"), [wall, roof]);
      // the mask sits around the body's drawn position, its feet SILHOUETTE_MASK.above from the top
      const left = 300 - SILHOUETTE_MASK.width / 2;
      const top = 196 - SILHOUETTE_MASK.above;
      expect(mask.calls.setPosition?.at(-1)).toEqual([left, top]);
      expect(mask.calls.clear).toHaveLength(1);
      // Phaser 4 draws an object offset from where it stands: each lands at its own place less the corner
      expect(mask.calls.draw).toEqual([
        [wall, -left, -top],
        [roof, -left, -top],
      ]);
      expect(mask.calls.render).toHaveLength(1);

      s.update(body("hero/walk/2/1"), [roof]);
      expect(mask.calls.clear).toHaveLength(2);
      expect(mask.calls.draw.at(-1)).toEqual([roof, -left, -top]);
      expect(mask.calls.draw).toHaveLength(3);
      expect(mask.calls.render).toHaveLength(2);
    });

    it("should leave a hidden piece out of the mask", () => {
      const { scene, mask } = stubScene();
      const s = new Silhouette(scene);
      s.update(body("hero/walk/2/1"), [piece(320, 230, false), piece(280, 120)]);
      expect(mask.calls.draw).toHaveLength(1);
    });

    it("should hold the whole body frame, however tall the character stands", () => {
      // the largest character frame baked today: char_wizard_base, 194 × 170, anchor (0.43, 0.75)
      expect(SILHOUETTE_MASK.above).toBeGreaterThanOrEqual(170 * 0.75);
      expect(SILHOUETTE_MASK.height - SILHOUETTE_MASK.above).toBeGreaterThanOrEqual(170 * 0.25);
      expect(SILHOUETTE_MASK.width / 2).toBeGreaterThanOrEqual(194 * (1 - 0.43));
    });
  });
});
