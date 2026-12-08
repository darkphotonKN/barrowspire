import { afterEach, describe, expect, it, vi } from "vitest";
import { contrastRatio } from "@/render/lighting/lighting";
import { viewport } from "@/render/viewport";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { MINIMAP, minimapPanel } from "./minimap";
import {
  MINIMAP_MODE_HINT,
  MinimapModeIcon,
  minimapModeIconPlace,
  type ModeIconStage,
} from "./minimapModeIcon";
import { topRightCorner } from "./topRightColumn";

// FS-56CKV §Change: Map mode icon (owner 2026-11-12: "右上角地圖左下角多加小icon hover顯示可以切換大小或是
// 模式(M)"): the icon's place in every mode, its glyph, its hit area, its hint and its press.

const viewOf = (width: number) => ({ width, height: 720 });
const NORMAL = { ...MINIMAP, mode: "normal" as const };
const ENLARGED = { ...minimapPanel("enlarged"), mode: "enlarged" as const };
const OVERLAY = { ...MINIMAP, mode: "overlay" as const };

afterEach(() => {
  viewport.set({ width: 800, height: 600, renderScale: 1 });
  vi.restoreAllMocks();
});

describe("the map mode icon's place (FS-56CKV §Change: Map mode icon, D2–D4)", () => {
  it("should stand none where no minimap is (D4)", () => {
    expect(topRightCorner(viewOf(1080), null).modeIcon).toBeNull();
    expect(minimapModeIconPlace(null, null)).toBeNull();
  });

  it.each([NORMAL, ENLARGED])("should keep its hit area inside the map, off its rim (D5, %o)", (minimap) => {
    const { minimap: map, modeIcon } = topRightCorner(viewOf(1080), minimap);
    const rim = minimapPanel(minimap.mode).rim;
    expect(modeIcon!.hit.x).toBeGreaterThanOrEqual(map!.x + rim);
    expect(modeIcon!.hit.y + modeIcon!.hit.height).toBeLessThanOrEqual(map!.y + map!.height - rim);
  });

});

type Drawn = { kind: string; calls: [string, ...unknown[]][]; x: number; y: number; visible: boolean; depth?: number; scroll?: number; destroyed: boolean; width: number; height: number; words?: string; style?: unknown };

/** The scene as the icon asks it: each object made, and every call on it. */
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
        if (key === "destroy") return () => void (d.destroyed = true);
        return (...args: unknown[]) => (d.calls.push([key as string, ...args]), self);
      },
    });
    return self;
  };
  const stage = {
    graphics: () => make("graphics"),
    // as Phaser measures "Map mode (M)" at 12 px in the body face, near enough
    text: (words: string, style: unknown) => make("text", { words, style, width: 74.4, height: 15.2 }),
  } as unknown as ModeIconStage;
  return { stage, made };
}

function icon(blocked = () => false) {
  const { stage, made } = fakeStage();
  const press = vi.fn();
  const subject = new MinimapModeIcon(stage, { press, blocked });
  const [glyph, ground] = made.filter((m) => m.kind === "graphics");
  const hint = made.find((m) => m.kind === "text")!;
  return { icon: subject, press, made, glyph, ground, hint };
}

const placeAt = (minimap: typeof NORMAL | typeof ENLARGED | typeof OVERLAY, width = 1080) => topRightCorner(viewOf(width), minimap).modeIcon;

describe("MinimapModeIcon (FS-56CKV §Change: Map mode icon, D1, D5–D7)", () => {
  it("should keep the ink at 3:1 or better against its ring, normal and hovered (D1)", () => {
    expect(contrastRatio(palette.interactable, palette.markerStroke)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.interactableBright, palette.markerStroke)).toBeGreaterThanOrEqual(3);
  });

  it("should say where its hit area is, and nothing outside it, the rest of the map included (D5)", () => {
    const { icon: i } = icon();
    i.place(placeAt(NORMAL)!);
    // the hit area x 856–869, y 103–116
    expect(i.covers(856, 103)).toBe(true);
    expect(i.covers(868.9, 115.9)).toBe(true);
    expect(i.covers(855, 110)).toBe(false);
    expect(i.covers(869, 110)).toBe(false);
    expect(i.covers(860, 102)).toBe(false);
    expect(i.covers(900, 60)).toBe(false);
  });

  it("should take nothing and show nothing where no minimap is (D4)", () => {
    const { icon: i, glyph, press, hint } = icon();
    i.place(placeAt(NORMAL)!);
    i.place(null);
    expect(glyph.visible).toBe(false);
    expect(i.covers(860, 110)).toBe(false);
    i.pointerMove(860, 110);
    expect(hint.visible).toBe(false);
    expect(i.pointerDown(860, 110)).toBe(false);
    expect(press).not.toHaveBeenCalled();
  });

  it("should step the mode on a primary press in its hit area, and take that press (D6)", () => {
    const { icon: i, press } = icon();
    i.place(placeAt(NORMAL)!);
    expect(i.pointerDown(860, 110)).toBe(true);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("should take a press of another button in its hit area without stepping, and leave one outside it to the game (D5, D6)", () => {
    const { icon: i, press } = icon();
    i.place(placeAt(NORMAL)!);
    expect(i.pointerDown(860, 110, false)).toBe(true);
    expect(i.pointerDown(855, 110)).toBe(false);
    expect(press).not.toHaveBeenCalled();
  });

  it("should take a press while a guard holds and do nothing with it (D6)", () => {
    let guarded = true;
    const { icon: i, press } = icon(() => guarded);
    i.place(placeAt(NORMAL)!);
    expect(i.pointerDown(860, 110)).toBe(true);
    expect(press).not.toHaveBeenCalled();
    guarded = false;
    i.pointerDown(860, 110);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("should show \"Map mode (M)\" on hover in the item tip's look, left of the map and centred on the icon, and brighten its ink (D7)", () => {
    const { icon: i, glyph, ground, hint } = icon();
    i.place(placeAt(NORMAL)!);
    expect(hint.visible).toBe(false);
    expect(ground.visible).toBe(false);
    glyph.calls.length = 0;
    i.pointerMove(860, 110);
    expect(i.hovered).toBe(true);
    expect(hint.words).toBe("Map mode (M)");
    expect(MINIMAP_MODE_HINT.text).toBe("Map mode (M)");
    expect(hint.style).toEqual({ fontFamily: CANVAS_FONT.body, fontSize: "12px", color: toCss(palette.hudText) });
    expect([hint.visible, ground.visible]).toEqual([true, true]);
    expect(glyph.calls.filter(([c]) => c === "fillStyle").map(([, colour]) => colour)).toEqual([palette.markerStroke, palette.interactableBright]);
    // the ground: the text's 75 × 16 in 8 × 3 padding, 91 × 22, its right edge 6 px left of the map (848)
    expect([ground.x, ground.y]).toEqual([848 - 91, Math.round(109.5 - 11)]);
    expect([hint.x, hint.y]).toEqual([848 - 91 + 8, Math.round(109.5 - 11) + 3]);
    expect(ground.calls).toEqual([
      ["clear"],
      ["fillStyle", palette.mapEdge, 0.97],
      ["fillRoundedRect", 0, 0, 91, 22, 6],
      ["lineStyle", 1, palette.frame, 0.5],
      ["strokeRoundedRect", 0, 0, 91, 22, 6],
    ]);
    for (const d of [ground, hint]) {
      expect(d.depth).toBe(MINIMAP.depth + 2);
      expect(d.scroll).toBe(0);
    }
  });

  it("should hide the hint and dim the ink as the pointer leaves the hit area or the canvas (D7)", () => {
    const { icon: i, glyph, hint } = icon();
    i.place(placeAt(NORMAL)!);
    i.pointerMove(860, 110);
    i.pointerMove(880, 110);
    expect([i.hovered, hint.visible]).toEqual([false, false]);
    expect(glyph.calls.filter(([c]) => c === "fillStyle").at(-1)?.[1]).toBe(palette.interactable);
    i.pointerMove(860, 110);
    i.pointerOut();
    expect([i.hovered, hint.visible]).toEqual([false, false]);
  });

  it("should not light up while a guard holds, and drop the hint once one comes to hold (D7)", () => {
    let guarded = true;
    const { icon: i, hint } = icon(() => guarded);
    i.place(placeAt(NORMAL)!);
    i.pointerMove(860, 110);
    expect([i.hovered, hint.visible]).toEqual([false, false]);
    guarded = false;
    i.pointerMove(860, 110);
    expect(hint.visible).toBe(true);
    guarded = true;
    i.pointerMove(861, 110);
    expect(hint.visible).toBe(false);
  });

  it("should move with its place, the hint beside the icon in the overlay, and drop a hover its new place no longer holds (D3, D7)", () => {
    const { icon: i, glyph, ground, hint } = icon();
    i.place(placeAt(NORMAL)!);
    i.pointerMove(860, 110);
    i.place(placeAt(OVERLAY)!);
    expect([glyph.x, glyph.y]).toEqual([1061, 10]);
    expect([i.hovered, hint.visible]).toEqual([false, false]);
    i.pointerMove(1062, 13);
    expect([ground.x + 91, hint.visible]).toEqual([1055, true]);
  });

  it("should rasterise its hint at the render scale of now when it is placed (FS-ZAJMH R5)", () => {
    viewport.set({ width: 1080, height: 720, renderScale: 2 });
    const { icon: i, hint } = icon();
    i.place(placeAt(NORMAL)!);
    expect(hint.calls).toContainEqual(["setResolution", 2]);
  });

  it("should let go of everything it made", () => {
    const { icon: i, made } = icon();
    i.destroy();
    expect(made.every((m) => m.destroyed)).toBe(true);
  });
});
