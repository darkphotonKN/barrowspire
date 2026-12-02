import { describe, expect, it } from "vitest";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { MINIMAP, type MinimapMarkHit } from "./minimap";
import { MINIMAP_MODE_HINT } from "./minimapModeIcon";
import { MinimapTip, type MinimapTipStage } from "./minimapTip";

// FS-310T5 §D R24–R25 (I-310T5-7): a hovered map mark's name, in the map mode icon's hint look and place

type Drawn = { kind: string; calls: [string, ...unknown[]][]; x: number; y: number; visible: boolean; depth?: number; scroll?: number; destroyed: boolean; width: number; height: number; words?: string; style?: unknown; interactive?: boolean };

/** Each letter about 6.2 px wide at 12 px in the body face, the line 15.2 tall: near enough Phaser's measure. */
const measure = (words: string) => words.length * 6.2;

/** The scene as the tip asks it: each object made, and every call on it. */
function fakeStage() {
  const made: Drawn[] = [];
  const make = (kind: string, extra: Partial<Drawn> = {}) => {
    const d: Drawn = { kind, calls: [], x: 0, y: 0, visible: true, destroyed: false, width: 0, height: 0, ...extra };
    made.push(d);
    const self: Record<string, unknown> = new Proxy(d as unknown as Record<string, unknown>, {
      get: (t, key) => {
        if (key in t) return t[key as string];
        if (key === "setPosition") return (x: number, y: number) => ((d.x = x), (d.y = y), self);
        if (key === "setVisible") return (v: boolean) => ((d.visible = v), self);
        if (key === "setDepth") return (v: number) => ((d.depth = v), self);
        if (key === "setScrollFactor") return (v: number) => ((d.scroll = v), self);
        if (key === "setInteractive") return () => ((d.interactive = true), self);
        if (key === "setText") return (w: string) => ((d.words = w), (d.width = measure(w)), self);
        if (key === "destroy") return () => void (d.destroyed = true);
        return (...args: unknown[]) => (d.calls.push([key as string, ...args]), self);
      },
    });
    return self;
  };
  const stage = {
    graphics: () => make("graphics"),
    text: (words: string, style: unknown) => make("text", { words, style, width: measure(words), height: 15.2 }),
  } as unknown as MinimapTipStage;
  return { stage, made };
}

function tip() {
  const { stage, made } = fakeStage();
  const subject = new MinimapTip(stage);
  const ground = made.find((m) => m.kind === "graphics")!;
  const words = made.find((m) => m.kind === "text")!;
  return { tip: subject, made, ground, words };
}

const VIEW = { width: 1080, height: 720 };
/** The normal map at the column's top in a 1080 view. */
const MAP = { x: 854, y: 10, width: 216, height: 108 };
const hit = (box: { x: number; y: number }, mark: MinimapMarkHit["mark"] = { kind: "trap", object: "spike_plate" }, map = MAP): MinimapMarkHit => ({
  mark,
  box: { ...box, width: 9, height: 9 },
  map,
});

describe("MinimapTip (FS-310T5 §D R24–R25)", () => {
  it("should show nothing until a mark is hovered", () => {
    const { tip: t, ground, words } = tip();
    expect(t.shown).toBeNull();
    expect([ground.visible, words.visible]).toEqual([false, false]);
  });

  it("should name the hovered mark on the item tip's ground, in the mode hint's type, its right edge 6 px left of the map and its middle at the mark's (R25)", () => {
    const { tip: t, ground, words } = tip();
    t.show(hit({ x: 900, y: 60 }), VIEW);
    expect(words.words).toBe("Spike Plate");
    expect(words.style).toEqual({ fontFamily: CANVAS_FONT.body, fontSize: MINIMAP_MODE_HINT.fontSize, color: toCss(palette.hudText) });
    expect([ground.visible, words.visible]).toEqual([true, true]);
    // 11 letters, 68.2 px wide, in 8 × 3 padding: 85 × 22; the map's left less 6 is 848; the mark's middle 64.5
    const [w, h] = [Math.ceil(measure("Spike Plate")) + 16, Math.ceil(15.2) + 6];
    expect([w, h]).toEqual([85, 22]);
    expect([ground.x, ground.y]).toEqual([848 - w, Math.round(64.5 - h / 2)]);
    expect([words.x, words.y]).toEqual([848 - w + 8, Math.round(64.5 - h / 2) + 3]);
    expect(ground.calls).toEqual([
      ["clear"],
      ["fillStyle", palette.mapEdge, 0.97],
      ["fillRoundedRect", 0, 0, w, h, 6],
      ["lineStyle", 1, palette.frame, 0.5],
      ["strokeRoundedRect", 0, 0, w, h, 6],
    ]);
    expect(t.shown).toEqual({ name: "Spike Plate", box: { x: 848 - w, y: Math.round(64.5 - h / 2), width: w, height: h } });
    // over the HUD with the mode hint, camera-fixed, taking no pointer events
    for (const d of [ground, words]) {
      expect(d.depth).toBe(MINIMAP.depth + 2);
      expect(d.scroll).toBe(0);
      expect(d.interactive).toBeUndefined();
    }
  });

  it("should stand left of the enlarged map, by the map it is given", () => {
    const { tip: t } = tip();
    t.show(hit({ x: 800, y: 150 }, { kind: "switch" }, { x: 746, y: 10, width: 324, height: 162 }), VIEW);
    expect(t.shown!.name).toBe("Escape Switch");
    expect(t.shown!.box.x + t.shown!.box.width).toBe(740);
  });

  it.each([
    ["the top", { x: 900, y: 0 }, VIEW, { y: 0 }],
    ["the bottom", { x: 900, y: 715 }, VIEW, { y: 720 - 22 }],
    ["the left of a view narrower than the tip", { x: 40, y: 60 }, { width: 120, height: 720 }, { x: 0 }],
  ])("should keep itself inside the view at %s (R25)", (_, box, view, expected) => {
    const { tip: t } = tip();
    t.show(hit(box, undefined, { ...MAP, x: Math.max(0, box.x - 40) }), view);
    expect(t.shown!.box).toMatchObject(expected);
  });

  it("should go with no mark under the pointer, and draw again only when the mark or its place changes", () => {
    const { tip: t, ground, words } = tip();
    t.show(hit({ x: 900, y: 60 }), VIEW);
    const clears = () => ground.calls.filter(([c]) => c === "clear").length;
    t.show(hit({ x: 900, y: 60 }), VIEW);
    expect(clears()).toBe(1);
    t.show(hit({ x: 900, y: 80 }, { kind: "font", object: "fountain" }), VIEW);
    expect(clears()).toBe(2);
    expect(words.words).toBe("Healing Fountain");
    t.show(null, VIEW);
    expect(t.shown).toBeNull();
    expect([ground.visible, words.visible]).toEqual([false, false]);
    t.show(hit({ x: 900, y: 80 }, { kind: "font", object: "fountain" }), VIEW);
    expect([ground.visible, words.visible]).toEqual([true, true]);
  });

  it("should take its ground and words away on destroy", () => {
    const { tip: t, ground, words } = tip();
    t.show(hit({ x: 900, y: 60 }), VIEW);
    t.destroy();
    expect([ground.destroyed, words.destroyed]).toEqual([true, true]);
    expect(t.shown).toBeNull();
  });
});
