import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { REVEAL_TINT, RevealOutlines, cellOutline, type RevealImage, type RevealSprite, type RevealStage, type RevealStrokes } from "./revealLook";

// FS-0CQS4 §F R35 (I-0CQS4-5): a thin outline in palette.interactable round each outlined thing's drawn
// shape, or round a barrier's cells

/** A stage recording each copy's last settings and the strokes drawn since the last clear. */
function stage() {
  const images: Record<string, unknown>[] = [];
  const lines: unknown[][] = [];
  const ellipses: unknown[][] = [];
  const strokes = { visible: false, destroyed: false };
  const s: RevealStage = {
    image: () => {
      const rec: Record<string, unknown> = { visible: false };
      images.push(rec);
      const img = {} as RevealImage;
      const set = (name: string, pick: (...a: never[]) => unknown) => ((...a: never[]) => ((rec[name] = pick(...a)), img)) as never;
      Object.assign(img, {
        setTexture: set("texture", (key: string, frame?: string) => `${key}/${frame}`),
        setPosition: set("at", (x: number, y: number) => ({ x, y })),
        setOrigin: set("origin", (x: number, y: number) => [x, y]),
        setScale: set("scale", (x: number, y: number) => [x, y]),
        setFlipX: set("flipX", (f: boolean) => f),
        setDepth: set("depth", (d: number) => d),
        setTint: set("tint", (c: number) => c),
        setTintMode: set("tintMode", (m: number) => m),
        setVisible: set("visible", (v: boolean) => v),
        destroy: () => void (rec.destroyed = true),
      });
      return img;
    },
    strokes: () => {
      const g = {} as RevealStrokes;
      Object.assign(g, {
        clear: () => ((lines.length = 0), (ellipses.length = 0), g),
        lineStyle: () => g,
        lineBetween: (...a: unknown[]) => (lines.push(a), g),
        strokeEllipse: (...a: unknown[]) => (ellipses.push(a), g),
        setDepth: () => g,
        setVisible: (v: boolean) => ((strokes.visible = v), g),
        destroy: () => void (strokes.destroyed = true),
      });
      return g;
    },
  };
  return { stage: s, images, lines, ellipses, strokes };
}

const sprite = (fields: Partial<RevealSprite> = {}): RevealSprite => ({
  texture: { key: "chest" },
  frame: { name: "closed" },
  x: 100,
  y: 50,
  originX: 0.5,
  originY: 0.8,
  scaleX: 1,
  scaleY: 1,
  flipX: false,
  depth: 120.5,
  visible: true,
  parentContainer: null,
  ...fields,
});

describe("cellOutline (FS-0CQS4 R35)", () => {
  it("should ring a run of cells by its outer edges only, never the side two cells share", () => {
    const edges = cellOutline([{ x: 1, y: 2 }, { x: 2, y: 2 }], 80);
    expect(edges).toHaveLength(6);
    // the shared side, x = 160 from y 160 to 240, is not among them
    expect(edges).not.toContainEqual([{ x: 160, y: 160 }, { x: 160, y: 240 }]);
    expect(edges).toContainEqual([{ x: 80, y: 160 }, { x: 80, y: 240 }]);
    expect(cellOutline([], 80)).toEqual([]);
  });
});

describe("RevealOutlines (FS-0CQS4 R35)", () => {
  it("should ring a sprite with copies of its own frame, filled interactable amber, nudged about it and just under it", () => {
    const { stage: s, images } = stage();
    new RevealOutlines(s).show([{ sprites: [sprite()] }]);
    expect(REVEAL_TINT).toBe(palette.interactable);
    expect(images).toHaveLength(4);
    for (const img of images) {
      expect(img).toMatchObject({ texture: "chest/closed", tint: palette.interactable, tintMode: 1, origin: [0.5, 0.8], visible: true });
      expect(img.depth as number).toBeLessThan(120.5);
      expect(img.depth as number).toBeGreaterThan(120.49);
    }
    expect(images.map((i) => i.at)).toEqual(
      expect.arrayContaining([{ x: 101, y: 50 }, { x: 99, y: 50 }, { x: 100, y: 51 }, { x: 100, y: 49 }]),
    );
  });

  it("should stroke a barrier's cells and ring a shape with no sprite, leaving a hidden sprite bare", () => {
    const { stage: s, images, lines, ellipses, strokes } = stage();
    new RevealOutlines(s).show([{ cells: [{ x: 0, y: 0 }], cell: 80 }, { ring: { x: 40, y: 40 } }, { sprites: [sprite({ visible: false })] }]);
    expect(lines).toHaveLength(4);
    expect(ellipses).toHaveLength(1);
    expect(strokes.visible).toBe(true);
    expect(images).toHaveLength(0);
  });

  it("should follow each frame's shapes, reusing its copies, and take everything off on hide", () => {
    const { stage: s, images, lines, strokes } = stage();
    const outlines = new RevealOutlines(s);
    outlines.show([{ sprites: [sprite(), sprite({ x: 300 })] }, { cells: [{ x: 0, y: 0 }], cell: 80 }]);
    // the chest emptied: one sprite left, the barrier gone
    outlines.show([{ sprites: [sprite({ frame: { name: "open" } })] }]);
    expect(images).toHaveLength(8);
    expect(images.filter((i) => i.visible)).toHaveLength(4);
    expect(images.filter((i) => i.visible).every((i) => i.texture === "chest/open")).toBe(true);
    expect(lines).toHaveLength(0);
    outlines.hide();
    expect(images.filter((i) => i.visible)).toHaveLength(0);
    expect(strokes.visible).toBe(false);
  });
});
