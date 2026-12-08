import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { ProgressHud } from "./ProgressHud";
import type { Progress } from "./progress";

// FS-77DVN §A.4, §A.5, §B, §D.16 (I-77DVN-1): the XP bar piece as a scene draws it, on a recording
// stand-in for the Phaser scene.

interface Op {
  m: string;
  args: unknown[];
}
interface FakeGraphics {
  ops: Op[];
}
interface FakeText {
  words: string;
  style: Record<string, unknown>;
  destroyed: boolean;
}
interface FakeTween {
  targets: FakeText;
  onComplete: () => void;
}

function fakeScene() {
  const graphics: FakeGraphics[] = [];
  const texts: FakeText[] = [];
  const tweens: FakeTween[] = [];
  const makeGraphics = () => {
    const g: FakeGraphics = { ops: [] };
    const self: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === "clear") return () => ((g.ops = []), self);
          return (...args: unknown[]) => {
            g.ops.push({ m: String(prop), args });
            return self;
          };
        },
      },
    );
    graphics.push(g);
    return self;
  };
  const makeText = (_x: number, _y: number, words: string, style: Record<string, unknown>) => {
    const t: FakeText = { words, style: { ...style }, destroyed: false };
    const self = {
      setText: (w: string) => ((t.words = w), self),
      setPosition: () => self,
      setOrigin: () => self,
      setDepth: () => self,
      setScrollFactor: () => self,
      setResolution: (r: number) => ((t.style.resolution = r), self),
      destroy: () => {
        t.destroyed = true;
      },
    };
    texts.push(t);
    (self as unknown as { record: FakeText }).record = t;
    return self;
  };
  const scene = {
    add: { graphics: makeGraphics, text: makeText },
    tweens: {
      add: (cfg: Omit<FakeTween, "targets"> & { targets: { record: FakeText } }) => {
        tweens.push({ ...cfg, targets: cfg.targets.record });
      },
    },
  } as unknown as Phaser.Scene;
  return { scene, graphics, texts, tweens };
}

const mid: Progress = {
  level: 7,
  experience: 150,
  level_floor: 100,
  next_level_at: 230,
};
const cap: Progress = { level: 20, experience: 40000, level_floor: 38530 };

const allOps = (graphics: FakeGraphics[]) => graphics.flatMap((g) => g.ops);
const numerals = (texts: FakeText[]) => texts.filter((t) => t.style.fontSize === "12px");

describe("ProgressHud: the numerals (FS-77DVN §B.8–§B.10)", () => {
  it("should keep the bar's length from level 9 to level 10", () => {
    const { scene, graphics } = fakeScene();
    const hud = new ProgressHud(scene);
    const trackWidth = () => allOps(graphics).filter((o) => o.m === "strokeRect").at(-1)?.args[2];
    hud.show({ level: 9, experience: 10, level_floor: 0, next_level_at: 100 });
    const nine = trackWidth();
    hud.show({ level: 10, experience: 110, level_floor: 100, next_level_at: 230 });
    expect(trackWidth()).toBe(nine);
  });

  it("should read the level and Cap at the cap (B.9)", () => {
    const { scene, texts } = fakeScene();
    new ProgressHud(scene).show(cap);
    expect(numerals(texts).map((t) => t.words)).toEqual(["20", "Cap"]);
  });

  it("should draw no N / M count on the HUD (B.10)", () => {
    const { scene, texts } = fakeScene();
    new ProgressHud(scene).show(mid);
    expect(texts.some((t) => t.words.includes("/"))).toBe(false);
  });
});

describe("ProgressHud: the level-up cue (FS-77DVN §D.16)", () => {
  it("should raise no cue for a fresh widget's first state", () => {
    const { scene, tweens } = fakeScene();
    new ProgressHud(scene).show(mid);
    expect(tweens).toHaveLength(0);
  });

  it("should raise a cue on a level-up, and take it down when its fade completes", () => {
    const { scene, tweens, texts } = fakeScene();
    const hud = new ProgressHud(scene);
    hud.show(mid);
    hud.show({ level: 8, experience: 230, level_floor: 230, next_level_at: 400 });

    const cue = texts.find((t) => t.words.startsWith("Risen"));
    expect(cue).toBeDefined();
    expect(tweens).toHaveLength(1);
    expect(tweens[0].targets).toBe(cue);
    tweens[0].onComplete();
    expect(cue?.destroyed).toBe(true);
    // the ends read the new level and the next
    expect(numerals(texts).map((t) => t.words)).toEqual(["8", "9"]);
  });
});
