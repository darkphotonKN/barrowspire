import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { ItemState } from "@/types/gameState";
import { palette, toCss } from "@/utils/canvasPalette";
import { viewport } from "@/render/viewport";
import { DESTROY_ASK, DESTROY_BUTTON, DESTROY_WARNING, KEEP_BUTTON, destroyConfirmLayout } from "./destroyConfirmLayout";
import { MENU_BLOCKER_DEPTH, MENU_DEPTH } from "./menuPanel";
import { drawPanelFrame } from "./panelFrame";
import { showDestroyConfirm } from "./DestroyConfirm";

// FS-DQ0VV §C R16, R18 (I-DQ0VV-4): the confirm drawn on the UI scene: the party panel's frame with no ×,
// its four rows, a blocker over the whole view under it, its buttons answering on their release.

vi.mock("./panelFrame", async (importOriginal) => {
  const real = await importOriginal<typeof import("./panelFrame")>();
  return { ...real, drawPanelFrame: vi.fn(() => undefined) };
});

/** A scene object as the stand-in stage made it. */
interface Made {
  kind: string;
  args: unknown[];
  name?: string;
  text?: string;
  color?: string;
  depth?: number;
  destroyed: boolean;
  interactive?: boolean;
  handlers: Record<string, (...args: unknown[]) => void>;
}

/** A stage recording what is made: text is 8 logical px a character wide, as the canvas would measure it. */
function stage() {
  const made: Made[] = [];
  const make = (kind: string, args: unknown[]) => {
    const self: Made = {
      kind,
      args,
      destroyed: false,
      handlers: {},
      ...(kind === "text" ? { text: String(args[2]), color: (args[3] as { color?: string } | undefined)?.color } : {}),
    };
    const proxy: unknown = new Proxy(self, {
      get(target, prop) {
        if (prop === "width") return (target.text ?? "").length * 8;
        if (prop in target) return target[prop as keyof Made];
        if (prop === "then") return undefined;
        if (prop === "destroy") return () => void (target.destroyed = true);
        if (prop === "setText") return (t: string) => ((target.text = t), proxy);
        if (prop === "setColor") return (c: string) => ((target.color = c), proxy);
        if (prop === "setDepth") return (d: number) => ((target.depth = d), proxy);
        if (prop === "setName") return (n: string) => ((target.name = n), proxy);
        if (prop === "setInteractive") return () => ((target.interactive = true), proxy);
        if (prop === "on" || prop === "once")
          return (event: string, fn: (...args: unknown[]) => void) => ((target.handlers[event] = fn), proxy);
        return () => proxy;
      },
    });
    made.push(self);
    return proxy;
  };
  const add = new Proxy({}, { get: (_t, kind) => (...args: unknown[]) => make(String(kind), args) });
  const scene = { add } as unknown as Phaser.Scene;
  const live = () => made.filter((m) => !m.destroyed);
  const texts = () => live().filter((m) => m.kind === "text");
  const label = (words: string) => texts().find((m) => m.text === words);
  return { scene, made, live, texts, label };
}

const spec = (item: Partial<ItemState> = {}) => ({
  item: { entity_id: "i-1", name: "Rusty Sword", quantity: 1, rarity: "rare", ...item } as ItemState,
  destroy: vi.fn(),
  keep: vi.fn(),
  hovered: vi.fn(),
});

describe("the destroy confirm drawn (FS-DQ0VV R16)", () => {
  it("should draw the four rows centred, the name alone in its rarity's colour, in the popup band", () => {
    const s = stage();
    showDestroyConfirm(s.scene, spec());
    expect(s.texts().map((t) => t.text)).toEqual([DESTROY_ASK, "Rusty Sword", DESTROY_WARNING, DESTROY_BUTTON, KEEP_BUTTON]);
    expect(s.label("Rusty Sword")?.color).toBe(toCss(palette.rarity.rare));
    const g = destroyConfirmLayout({ x: viewport.centerX, y: viewport.centerY });
    expect(s.label(DESTROY_ASK)?.args.slice(0, 2)).toEqual([g.textX, g.rows[0]]);
    for (const t of s.texts()) expect(t.depth).toBeGreaterThan(MENU_DEPTH);
  });

  it("should cut a long name to the line on the canvas, never wrapping it", () => {
    const s = stage();
    showDestroyConfirm(s.scene, spec({ name: "A".repeat(60), quantity: 5 }));
    const name = s.texts()[1];
    expect(name.text).toMatch(/^A+… ×5$/);
    expect((name.text ?? "").length * 8).toBeLessThanOrEqual(destroyConfirmLayout({ x: 0, y: 0 }).innerWidth);
  });

  it("should wear the party panel's frame with no ×", () => {
    const s = stage();
    showDestroyConfirm(s.scene, spec());
    expect(vi.mocked(drawPanelFrame).mock.calls.at(-1)?.[3]).toEqual({ close: false });
  });

  it("should stand a blocker over the whole view under it", () => {
    const s = stage();
    showDestroyConfirm(s.scene, spec());
    const blocker = s.live().find((m) => m.name === "destroy-confirm-blocker");
    expect(blocker?.interactive).toBe(true);
    expect(blocker?.depth).toBe(MENU_BLOCKER_DEPTH);
  });
});

describe("the destroy confirm's buttons (FS-DQ0VV R21, R22)", () => {
  it("should answer Destroy and Keep on their release, and say a hover", () => {
    const s = stage();
    const answers = spec();
    showDestroyConfirm(s.scene, answers);
    s.label(DESTROY_BUTTON)?.handlers.pointerup();
    expect(answers.destroy).toHaveBeenCalledTimes(1);
    s.label(KEEP_BUTTON)?.handlers.pointerup();
    expect(answers.keep).toHaveBeenCalledTimes(1);
    s.label(KEEP_BUTTON)?.handlers.pointerover();
    expect(answers.hovered).toHaveBeenCalledTimes(1);
  });
});

describe("the destroy confirm taken down and moved (FS-DQ0VV R16)", () => {
  it("should take every part down, the blocker with it", () => {
    const s = stage();
    const view = showDestroyConfirm(s.scene, spec());
    view.destroy();
    expect(s.live()).toEqual([]);
  });

  it("should draw it once again on a relayout, the old parts gone", () => {
    const s = stage();
    const view = showDestroyConfirm(s.scene, spec());
    const before = s.live().length;
    view.relayout();
    expect(s.live()).toHaveLength(before);
    expect(s.texts().filter((t) => t.text === DESTROY_ASK)).toHaveLength(1);
  });
});
