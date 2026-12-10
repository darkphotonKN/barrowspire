import { describe, expect, it } from "vitest";

const { RUN_ACTIONS } = await import("@/scenes/runActions");
const { controlRows, drawControlsPanel } = await import("./controlsPanel");
const { QUEST_LOG_KEY } = await import("./questLogModel");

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

  // FS-X2CMM R36 (I-X2CMM-10): the class book's key, after the party's
  it("should list K for the class book, after T", () => {
    const keys = controlRows("mage").map(([key]) => key);
    expect(new Map(controlRows("mage")).get("K")).toBe("Class book");
    expect(keys.indexOf("K")).toBe(keys.indexOf("T") + 1);
  });

  // FS-VHYYH R60 (I-VHYYH-13): the quest log's key, read from its tunable, after the class book's
  it("should list J for the quest log, after K", () => {
    const keys = controlRows("mage").map(([key]) => key);
    expect(new Map(controlRows("mage")).get(QUEST_LOG_KEY.label)).toBe("Quest log");
    expect(keys.indexOf("J")).toBe(keys.indexOf("K") + 1);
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

});
