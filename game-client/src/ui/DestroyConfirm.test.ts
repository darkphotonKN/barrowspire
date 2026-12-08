import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { ItemState } from "@/types/gameState";
import { DESTROY_BUTTON, KEEP_BUTTON, destroyConfirmLayout } from "./destroyConfirmLayout";
import { showDestroyConfirm } from "./DestroyConfirm";

// FS-DQ0VV §C R16, R18 (I-DQ0VV-4): the confirm drawn on the UI scene: its name cut to its line, its
// buttons answering on their release, and a relayout drawing it afresh.

/** A scene object as the stand-in stage made it. */
interface Made {
  kind: string;
  args: unknown[];
  text?: string;
  destroyed: boolean;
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
      ...(kind === "text" ? { text: String(args[2]) } : {}),
    };
    const proxy: unknown = new Proxy(self, {
      get(target, prop) {
        if (prop === "width") return (target.text ?? "").length * 8;
        if (prop in target) return target[prop as keyof Made];
        if (prop === "then") return undefined;
        if (prop === "destroy") return () => void (target.destroyed = true);
        if (prop === "setText") return (t: string) => ((target.text = t), proxy);
        if (prop === "setColor" || prop === "setDepth" || prop === "setName") return () => proxy;
        if (prop === "setInteractive") return () => proxy;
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
  it("should cut a long name to the line on the canvas, never wrapping it", () => {
    const s = stage();
    showDestroyConfirm(s.scene, spec({ name: "A".repeat(60), quantity: 5 }));
    const name = s.texts()[1];
    expect(name.text).toMatch(/^A+… ×5$/);
    expect((name.text ?? "").length * 8).toBeLessThanOrEqual(destroyConfirmLayout({ x: 0, y: 0 }).innerWidth);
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
  });
});
