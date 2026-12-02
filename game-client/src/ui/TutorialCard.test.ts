import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { PANEL_TITLE_BAND } from "./panelFrame";
import { showTutorialCard, tutorialCardLayout, TUTORIAL_DEPTH } from "./TutorialCard";
import { TUTORIAL_CARDS } from "./tutorialCards";
import { PICTURE_SIZE } from "./tutorialPictures";

// FS-PG5A4 §A R2, R4–R7, §B R13 (I-PG5A4-3): the one piece every card is drawn by. Its parts stack title,
// picture, words, button inside its frame, centred on the view; its dim takes a press and hands nothing on;
// its button answers on the release; it fades out taking no input, then is gone.

describe("the tutorial card's layout (FS-PG5A4 R2, R4)", () => {
  it("should centre the card and stack the title band, the picture, each paragraph, the rule and the button inside it", () => {
    const centre = { x: 540, y: 360 };
    const g = tutorialCardLayout(centre, [60, 40]);
    const { panel, picture, paragraphs, rule, button } = g;
    expect(panel.x + panel.width / 2).toBe(centre.x);
    expect(Math.abs(panel.y + panel.height / 2 - centre.y)).toBeLessThanOrEqual(0.5);
    expect(picture).toMatchObject(PICTURE_SIZE);
    expect(picture.y).toBeGreaterThanOrEqual(panel.y + PANEL_TITLE_BAND);
    expect(picture.x + picture.width / 2).toBe(centre.x);
    expect(paragraphs[0]).toBeGreaterThan(picture.y + picture.height);
    expect(paragraphs[1]).toBeGreaterThan(paragraphs[0] + 60);
    expect(rule.y).toBeGreaterThan(paragraphs[1] + 40);
    expect(button.y).toBeGreaterThan(rule.y);
    expect(button.x + button.width / 2).toBe(centre.x);
    expect(button.y + button.height).toBeLessThan(panel.y + panel.height);
  });

  it("should grow with its words, keeping its centre", () => {
    const short = tutorialCardLayout({ x: 0, y: 0 }, [20]);
    const long = tutorialCardLayout({ x: 0, y: 0 }, [80]);
    expect(long.panel.height - short.panel.height).toBe(60);
    expect(long.panel.width).toBe(short.panel.width);
  });
});

/** A scene object as the stand-in stage made it. */
interface Made {
  kind: string;
  name?: string;
  depth?: number;
  alpha?: number;
  destroyed: boolean;
  interactive: boolean;
  handlers: Record<string, (...args: unknown[]) => void>;
}

/** A stage recording what is made, its tweens run to their end at once; text is 20 px tall. */
function stage() {
  const made: Made[] = [];
  const make = (kind: string) => {
    const self: Made = { kind, destroyed: false, interactive: false, handlers: {} };
    const proxy: unknown = new Proxy(self, {
      get(target, prop) {
        if (prop === "height") return 20;
        if (prop in target) return target[prop as keyof Made];
        if (prop === "then") return undefined;
        if (prop === "destroy") return () => void (target.destroyed = true);
        if (prop === "setDepth") return (d: number) => ((target.depth = d), proxy);
        if (prop === "setAlpha") return (a: number) => ((target.alpha = a), proxy);
        if (prop === "setName") return (n: string) => ((target.name = n), proxy);
        if (prop === "setInteractive") return () => ((target.interactive = true), proxy);
        if (prop === "disableInteractive") return () => ((target.interactive = false), proxy);
        if (prop === "on" || prop === "once")
          return (event: string, fn: (...args: unknown[]) => void) => ((target.handlers[event] = fn), proxy);
        return () => proxy;
      },
    });
    made.push(self);
    return proxy;
  };
  const add = new Proxy({}, { get: (_t, kind) => () => make(String(kind)) });
  const tweens = {
    add: (config: { targets: Made[]; alpha: number; onComplete?: () => void }) => {
      for (const t of config.targets) (t as unknown as { setAlpha(a: number): void }).setAlpha(config.alpha);
      config.onComplete?.();
    },
  };
  const scene = { add, tweens } as unknown as Phaser.Scene;
  const live = () => made.filter((m) => !m.destroyed);
  const named = (name: string) => live().find((m) => m.name === name);
  return { scene, made, live, named };
}

const spec = () => ({ card: TUTORIAL_CARDS.reveal_key, press: vi.fn(), hovered: vi.fn() });

describe("the tutorial card drawn (FS-PG5A4 R4, R5, R13)", () => {
  it("should stand over every UI piece, its dim one under it taking every press and handing none on", () => {
    const s = stage();
    const answers = spec();
    showTutorialCard(s.scene, answers);
    const dim = s.named("tutorial-dim")!;
    expect(dim.interactive).toBe(true);
    expect(dim.depth).toBe(TUTORIAL_DEPTH - 1);
    expect(
      Math.min(
        ...s
          .live()
          .filter((m) => m !== dim)
          .map((m) => m.depth ?? Infinity),
      ),
    ).toBe(TUTORIAL_DEPTH);
    const stopPropagation = vi.fn();
    dim.handlers.pointerdown({}, 0, 0, { stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(answers.press).not.toHaveBeenCalled();
  });

  it("should press its button on the release and say a hover", () => {
    const s = stage();
    const answers = spec();
    showTutorialCard(s.scene, answers);
    const button = s.named("tutorial-button")!;
    button.handlers.pointerover();
    expect(answers.hovered).toHaveBeenCalledTimes(1);
    expect(answers.press).not.toHaveBeenCalled();
    button.handlers.pointerup();
    expect(answers.press).toHaveBeenCalledTimes(1);
  });
});

describe("the tutorial card's fades (FS-PG5A4 R7)", () => {
  it("should fade in from nothing to whole", () => {
    const s = stage();
    showTutorialCard(s.scene, spec());
    expect(
      s
        .live()
        .filter((m) => m.alpha !== undefined)
        .every((m) => m.alpha === 1),
    ).toBe(true);
  });

  it("should take no input as it closes, and be gone once faded out", () => {
    const s = stage();
    const tweens = s.scene.tweens as unknown as { add(config: object): void };
    let finish: (() => void) | undefined;
    const run = tweens.add.bind(tweens);
    const view = showTutorialCard(s.scene, spec());
    tweens.add = (config: { onComplete?: () => void }) => {
      finish = config.onComplete;
      run({ ...config, onComplete: undefined });
    };
    view.close();
    expect(s.live().filter((m) => m.interactive)).toEqual([]);
    expect(s.live().length).toBeGreaterThan(0);
    finish?.();
    expect(s.live()).toEqual([]);
  });

  it("should be gone at once on destroy, and stand again whole on a relayout", () => {
    const s = stage();
    const view = showTutorialCard(s.scene, spec());
    const count = s.live().length;
    view.relayout();
    expect(s.live()).toHaveLength(count);
    view.destroy();
    expect(s.live()).toEqual([]);
  });
});
