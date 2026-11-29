import { describe, expect, it, vi } from "vitest";

// The shared title drawing, watched: the controls panel titles itself through it (FS-3EBCA R20, R22).
vi.mock("./panelFrame", async (importOriginal) => {
  const real = await importOriginal<typeof import("./panelFrame")>();
  return {
    ...real,
    drawPanelTitle: vi.fn(() => ({ destroy: () => {} })),
    // every window's frame, watched the same way (FS-84N1G R13): its × box and glyph handed back
    drawPanelFrame: vi.fn((_scene: unknown, _g: unknown, panel: { x: number; y: number; width: number }) => ({
      close: real.frameClose(panel),
      glyph: { glyph: true },
    })),
  };
});

const { drawPanelFrame, drawPanelTitle, frameClose } = await import("./panelFrame");
const { RUN_ACTIONS } = await import("@/scenes/runActions");
const { CONTROLS_PANEL_DEPTH, controlRows, controlsPanelRect, drawControlsPanel } = await import("./controlsPanel");

// The run's controls panel (H), drawn as the run drew it, now by the UI scene (FS-TQZ5J § Change: Phase 3,
// R50, R59; the note on ADR-0086 2.3). Moved here from BarrowspireScene.test.ts with the panel.

/** A stage that records the words drawn and the container made, every other call accepted. */
function stage() {
  const words: string[] = [];
  const containers: { x: number; y: number; depth?: number; scrollFactor?: number }[] = [];
  const any = (): unknown => {
    const self: unknown = new Proxy(() => self, { get: (_t, prop) => (prop === "then" ? undefined : () => self) });
    return self;
  };
  const scene = {
    add: {
      graphics: any,
      text: (_x: number, _y: number, content: string) => (words.push(content), any()),
      container: (x: number, y: number) => {
        const c: (typeof containers)[number] = { x, y };
        containers.push(c);
        const self = {
          setDepth: (d: number) => ((c.depth = d), self),
          setScrollFactor: (f: number) => ((c.scrollFactor = f), self),
        };
        return self;
      },
    },
  };
  return { scene: scene as never, words, containers };
}

describe("the run's controls panel (FS-TQZ5J § Change: Phase 3, R50)", () => {
  // The owner, 2026-11-12: "每個ui視窗的標題都不同位置 都統一放在中間的樣式好了 大小顏色也一樣", "全大寫也統一"
  // (FS-3EBCA R20, R22). I-3EBCA-9.
  it("should title the controls panel CONTROLS with the shared title drawing, across its top", () => {
    const title = vi.mocked(drawPanelTitle);
    title.mockClear();
    drawControlsPanel(stage().scene, { x: 400, y: 300 }, "warrior");
    expect(title).toHaveBeenCalledTimes(1);
    const [, panel, words] = title.mock.calls[0];
    expect(words).toBe("CONTROLS");
    expect(panel.width).toBe(260);
    expect(panel.x).toBe(-130);
  });

  // FS-84N1G R13 (the owner: 「樣式也調成跟其他面板一樣外匡」): the frame every window wears, the shared one
  it("should wear every window's frame about its rect, its × among its parts, and hand back the × box and glyph", () => {
    const frame = vi.mocked(drawPanelFrame);
    frame.mockClear();
    const drawn = drawControlsPanel(stage().scene, { x: 400, y: 300 }, "warrior");
    const h = 44 + controlRows("warrior").length * 20 + 32;
    expect(frame).toHaveBeenCalledTimes(1);
    expect(frame.mock.calls[0][2]).toEqual({ x: -130, y: -h / 2, width: 260, height: h });
    expect(drawn.close).toEqual(frameClose({ x: -130, y: -h / 2, width: 260 }));
    expect(drawn.glyph).toEqual({ glyph: true });
  });

  // ESC opens the menu and never leaves the run (reported 2026-10-29; FS-QPDKN req 13)
  it("should list ESC as the menu, not as a way to the main menu", () => {
    const { scene, words } = stage();
    drawControlsPanel(scene, { x: 400, y: 300 }, "warrior");
    expect(words).toContain("ESC");
    expect(words).toContain("Menu");
    expect(words).not.toContain("Main Menu");
  });

  it("should list the drink, its key read from the mapping (FS-P9G8R R26)", () => {
    const { scene, words } = stage();
    drawControlsPanel(scene, { x: 400, y: 300 }, "warrior");
    expect(words).toContain(RUN_ACTIONS.drinkPotion.label);
    expect(words).toContain("Drink potion");
  });

  // FS-7P736 R17 (I-7P736-2): the roll and its key, read from the mapping, after Move
  it("should list the roll with its key, Space, after Move", () => {
    const { scene, words } = stage();
    drawControlsPanel(scene, { x: 400, y: 300 }, "warrior");
    expect(words).toEqual(expect.arrayContaining([RUN_ACTIONS.roll.label, "Roll"]));
    const keys = controlRows("warrior").map(([key]) => key);
    expect(new Map(controlRows("warrior")).get("Space")).toBe("Roll");
    expect(keys.indexOf("Space")).toBe(keys.indexOf("WASD") + 1);
  });

  // FS-0CQS4 R38 (I-0CQS4-5): the reveal key, read from the mapping, after E
  it("should list Hold Left Alt as showing what you can use, after Interact", () => {
    const rows = controlRows("warrior");
    const keys = rows.map(([key]) => key);
    expect(new Map(rows).get(`Hold ${RUN_ACTIONS.reveal.label}`)).toBe("Show what you can use");
    expect(keys.indexOf("Hold Left Alt")).toBe(keys.indexOf("E") + 1);
  });

  it("should list I / B for the inventory and C for the character panel (FS-HRH2J R11; § Change C15)", () => {
    const { scene, words } = stage();
    drawControlsPanel(scene, { x: 400, y: 300 }, "warrior");
    expect(words).toEqual(expect.arrayContaining(["I / B", "Inventory", "C", "Character"]));
    expect(words).not.toContain("Gear and bag");
    expect(words).not.toContain("I");
  });

  // FS-X2CMM R36 (I-X2CMM-10): the class book's key, after the party's
  it("should list K for the class book, after T", () => {
    const keys = controlRows("mage").map(([key]) => key);
    expect(new Map(controlRows("mage")).get("K")).toBe("Class book");
    expect(keys.indexOf("K")).toBe(keys.indexOf("T") + 1);
  });

  it("should name the class's own ability on RIGHT CLICK, and the class ability for a class with none (FS-8AY7S req 30)", () => {
    const rows = new Map(controlRows("warrior"));
    expect(rows.get("RIGHT CLICK")).not.toBe("Class ability");
    expect(new Map(controlRows("no-such-class")).get("RIGHT CLICK")).toBe("Class ability");
  });

  it("should name the archer's shot by the specialization: Heavy Shot but for a Shadow Ranger (FS-E1ZDG §L.43)", () => {
    const shot = (specialization?: string) => new Map(controlRows("archer", specialization)).get("RIGHT CLICK");
    expect(shot()).toBe("Heavy Shot");
    expect(shot("hunter")).toBe("Heavy Shot");
    expect(shot("shadow_ranger")).toBe("Shadow Shot");
  });

  it("should stand at the centre it is given, at 1200, held against the screen, its ground's rect about it", () => {
    const { scene, containers } = stage();
    drawControlsPanel(scene, { x: 400, y: 300 }, "warrior");
    expect(containers.at(-1)).toEqual({ x: 400, y: 300, depth: CONTROLS_PANEL_DEPTH, scrollFactor: 0 });
    expect(CONTROLS_PANEL_DEPTH).toBe(1200);
    const h = 44 + controlRows("warrior").length * 20 + 32;
    expect(controlsPanelRect({ x: 400, y: 300 }, controlRows("warrior").length)).toEqual({ x: 270, y: 300 - h / 2, width: 260, height: h });
  });
});
