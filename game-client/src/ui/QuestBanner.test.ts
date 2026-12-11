import { describe, expect, it } from "vitest";
import { CANVAS_FONT, palette, toCss } from "@/utils/canvasPalette";
import { QUEST_BANNER } from "./questBannerModel";
import { drawQuestBanner, type QuestBannerStage } from "./QuestBanner";

// FS-VHYYH R57 (owner, 2026-12-11, at the browser check): the quest complete banner drawn on a recording
// stand-in for the UI scene: its words in the HUD's type and tokens, over the HUD and under the windows,
// fixed to the screen, taking no input, settling in, standing 2.5 s and fading.

interface Made {
  kind: "container" | "text" | "graphics";
  words?: string;
  style?: Record<string, unknown>;
  calls: string[];
  x?: number;
  y?: number;
  depth?: number;
  scrollFactor?: number;
  destroyed: boolean;
}

const VIEW = { width: 1280, height: 720, centerX: 640, centerY: 360 };

function stage() {
  const made: Made[] = [];
  const tweens: { config: Record<string, unknown>; removed: boolean }[] = [];
  const timers: { delay: number; run: () => void; removed: boolean }[] = [];
  const object = (rec: Made, extra: Record<string, unknown> = {}) => {
    made.push(rec);
    const self: Record<string, unknown> = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          rec.calls.push(prop);
          if (prop === "setDepth") rec.depth = args[0] as number;
          if (prop === "setScrollFactor") rec.scrollFactor = args[0] as number;
          if (prop === "setPosition") [rec.x, rec.y] = args as [number, number];
          if (prop === "setX") rec.x = args[0] as number;
          if (prop === "setY") rec.y = args[0] as number;
          if (prop === "destroy") rec.destroyed = true;
          return self;
        };
      },
    });
    return self;
  };
  const scene: QuestBannerStage = {
    add: {
      container: ((x: number, y: number) => object({ kind: "container", x, y, calls: [], destroyed: false })) as never,
      text: ((x: number, y: number, words: string, style: Record<string, unknown>) =>
        object({ kind: "text", words, style, x, y, calls: [], destroyed: false }, { width: words.length * 12, height: 24 })) as never,
      graphics: (() => object({ kind: "graphics", calls: [], destroyed: false })) as never,
    },
    tweens: {
      add: ((config: Record<string, unknown>) => {
        const tween = { config, removed: false };
        tweens.push(tween);
        return { remove: () => void (tween.removed = true) };
      }) as never,
    },
    time: {
      delayedCall: ((delay: number, run: () => void) => {
        const timer = { delay, run, removed: false };
        timers.push(timer);
        return { remove: () => void (timer.removed = true) };
      }) as never,
    },
  };
  const texts = () => made.filter((m) => m.kind === "text");
  const container = () => made.find((m) => m.kind === "container")!;
  return { scene, made, texts, container, tweens, timers };
}

function shown(reduced = false) {
  const s = stage();
  const gone: string[] = [];
  const banner = drawQuestBanner(s.scene, "Thin the Dead", () => void gone.push("gone"), {
    view: VIEW,
    reducedMotion: () => reduced,
  });
  return { ...s, banner, gone };
}

describe("the quest complete banner, drawn (FS-VHYYH R57, owner 2026-12-11)", () => {
  it("should say QUEST COMPLETE in bright brass over the quest's name in vellum, both in the body serif", () => {
    const { texts } = shown();
    const [title, name] = texts();
    expect(title.words).toBe(QUEST_BANNER.title);
    expect(title.style).toMatchObject({
      fontFamily: CANVAS_FONT.body,
      fontSize: `${QUEST_BANNER.titlePx}px`,
      color: toCss(palette.frameBright),
      letterSpacing: QUEST_BANNER.titleSpacing,
    });
    expect(name.words).toBe("Thin the Dead");
    expect(name.style).toMatchObject({ fontFamily: CANVAS_FONT.body, fontSize: `${QUEST_BANNER.namePx}px`, color: toCss(palette.hudText) });
  });

  it("should stand at the top centre, fixed to the screen, over the HUD and under the windows", () => {
    const { container } = shown();
    expect(container().x).toBe(VIEW.centerX);
    expect(container().depth).toBe(QUEST_BANNER.depth);
    expect(container().scrollFactor).toBe(0);
  });

  it("should take no input", () => {
    const { made } = shown();
    expect(made.flatMap((m) => m.calls)).not.toContain("setInteractive");
  });

  it("should settle in from just above, faded and a touch small, over its entrance", () => {
    const { tweens, container } = shown();
    expect(container().y).toBe(QUEST_BANNER.top - QUEST_BANNER.enterDrop);
    expect(container().calls).toContain("setScale");
    expect(tweens[0].config).toMatchObject({ alpha: 1, scale: 1, y: QUEST_BANNER.top, duration: QUEST_BANNER.enterMs });
  });

  it("should only fade in for a player who asked for less motion", () => {
    const { tweens, container } = shown(true);
    expect(container().y).toBe(QUEST_BANNER.top);
    expect(tweens[0].config).toMatchObject({ alpha: 1, duration: QUEST_BANNER.enterMs });
    expect(tweens[0].config).not.toHaveProperty("scale");
    expect(tweens[0].config).not.toHaveProperty("y");
  });

  it("should stand 2.5 s once in, then fade, then go and say so", () => {
    const { timers, tweens, container, gone } = shown();
    expect(timers.map((t) => t.delay)).toEqual([QUEST_BANNER.enterMs + QUEST_BANNER.holdMs]);
    timers[0].run();
    const leave = tweens[tweens.length - 1].config;
    expect(leave).toMatchObject({ alpha: 0, duration: QUEST_BANNER.leaveMs });
    expect(gone).toEqual([]);
    (leave.onComplete as () => void)();
    expect(container().destroyed).toBe(true);
    expect(gone).toEqual(["gone"]);
  });

  it("should be taken down early, its timer and tweens with it, saying nothing", () => {
    const { banner, timers, tweens, container, gone } = shown();
    timers[0].run();
    banner.takeDown();
    expect(container().destroyed).toBe(true);
    expect(timers.every((t) => t.removed)).toBe(true);
    expect(tweens.every((t) => t.removed)).toBe(true);
    expect(gone).toEqual([]);
  });

  it("should stand at the new top centre as the view changes", () => {
    const s = stage();
    const view = { ...VIEW };
    const banner = drawQuestBanner(s.scene, "Thin the Dead", () => {}, { view, reducedMotion: () => false });
    Object.assign(view, { width: 960, centerX: 480 });
    banner.relayout();
    expect(s.container().x).toBe(480);
  });
});
