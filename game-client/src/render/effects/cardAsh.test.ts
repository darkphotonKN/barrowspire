import { describe, expect, it, vi } from "vitest";
import { BARROW_HEX } from "@/utils/theme";
import { CardAsh, type AshInk, type CardAshScene } from "./cardAsh";
import type { InkText } from "./cardDust";

// FS-PQ2TW §Change: Ash, a trial alternate leave: the arrival card can leave as ash, a burn front
// crossing its letters pixel by pixel while flakes of burnt paper rise off the burned strokes.

const rgb = (hex: number) => [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
const INK = rgb(BARROW_HEX.vellum);

/** A text's canvas as a Phaser Text holds it, its ink in vellum from `rows` ('#' is ink). */
function stubText(rows: string[], { x = 380, y = 270, resolution = 1 } = {}): InkText {
  const width = rows[0].length;
  const height = rows.length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, py) =>
    [...row].forEach((c, px) => {
      if (c !== "#") return;
      data.set([...INK, 255], (py * width + px) * 4);
    }),
  );
  return {
    canvas: { width, height },
    context: { getImageData: () => ({ data, width, height }) as ImageData },
    style: { resolution },
    x,
    y,
    displayOriginX: 0,
    displayOriginY: 0,
    scaleX: 1,
    scaleY: 1,
  };
}

/** A seeded run of `Math.random`'s shape, so a test sees many draws but the same ones each run. */
function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface Made {
  kind: "image" | "particles";
  args: unknown[];
  destroyed: boolean;
  /** Every call made on it, by method, in order. */
  calls: Record<string, unknown[][]>;
}

interface Canvas {
  key: string;
  width: number;
  height: number;
  /** Each image put on it, copied as it was put. */
  puts: Uint8ClampedArray[];
  frames: { name: string; x: number; y: number; w: number; h: number }[];
  removed: boolean;
}

/** The slice of a scene the ash uses, recording what it made, put, tweened and timed. */
function ashStage({ reduced = false, canvases: canMake = true } = {}) {
  const made: Made[] = [];
  const canvases: Canvas[] = [];
  const tweens: { config: Record<string, unknown>; stopped: boolean; at(v: number): void; complete(): void }[] = [];
  const timers: { delay: number; removed: boolean; fire(): void }[] = [];
  const anims = new Map<string, { key: string; frames: { key: string; frame: string }[]; frameRate: number; repeat: number }>();
  const obj = (kind: Made["kind"]) => (...args: unknown[]) => {
    const record: Made = { kind, args, destroyed: false, calls: {} };
    made.push(record);
    const proxy: object = new Proxy(
      {},
      {
        get: (_, m) =>
          m === "destroy"
            ? () => void (record.destroyed = true)
            : (...a: unknown[]) => {
                (record.calls[String(m)] ??= []).push(a);
                return proxy;
              },
      },
    );
    return proxy;
  };
  const live = (key: string) => canvases.find((c) => c.key === key && !c.removed);
  const scene = {
    add: { image: obj("image"), particles: obj("particles") },
    tweens: {
      addCounter: (config: Record<string, unknown>) => {
        let value = config.from as number;
        const handle = { stop: () => void (t.stopped = true), getValue: () => value };
        const t = {
          config,
          stopped: false,
          at: (v: number) => {
            value = v;
            (config.onUpdate as (tw: unknown) => void)(handle);
          },
          complete: () => {
            t.at(config.to as number);
            (config.onComplete as ((tw: unknown) => void) | undefined)?.(handle);
          },
        };
        tweens.push(t);
        return handle;
      },
    },
    anims: {
      exists: (key: string) => anims.has(key),
      create: (config: { key: string; frames: { key: string; frame: string }[]; frameRate: number; repeat: number }) => {
        if (anims.has(config.key)) return false;
        anims.set(config.key, config);
        return config;
      },
    },
    time: {
      delayedCall: (delay: number, fire: () => void) => {
        const t = { delay, fire, removed: false };
        timers.push(t);
        return { remove: () => void (t.removed = true) };
      },
    },
    textures: {
      exists: (key: string) => live(key) !== undefined,
      remove: (key: string) => {
        const c = live(key);
        if (c) c.removed = true;
      },
      createCanvas: (key: string, width: number, height: number) => {
        if (!canMake || live(key)) return null;
        const c: Canvas = { key, width, height, puts: [], frames: [], removed: false };
        canvases.push(c);
        return {
          key,
          width,
          height,
          context: {
            createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
            putImageData: (img: ImageData) => void c.puts.push(Uint8ClampedArray.from(img.data)),
          },
          add: (name: string, _source: number, x: number, y: number, w: number, h: number) =>
            void c.frames.push({ name, x, y, w, h }),
          refresh: () => undefined,
        };
      },
    },
  };
  const logger = { warn: vi.fn() };
  const ash = new CardAsh(scene as unknown as CardAshScene, { reducedMotion: () => reduced, logger, random: seeded() });
  const gone = vi.fn();
  const emitters = () => made.filter((m) => m.kind === "particles");
  const images = () => made.filter((m) => m.kind === "image");
  const burn = () => canvases.find((c) => c.key === images()[0].args[2])!;
  const front = () => tweens[0];
  return { made, canvases, tweens, timers, anims, logger, ash, gone, emitters, images, burn, front };
}

/** The card's three pieces as the ash takes them: they can be hidden. */
const letters = () => [0, 1, 2].map(() => ({ setVisible: vi.fn() }));

/** A card's ink: one text, 40 × 6 view px of solid ink at (380, 270), and a 20 px rule under it. */
function cardInk(text: InkText = stubText(Array(6).fill("#".repeat(40)))): AshInk {
  return { texts: [text], rule: { x1: 390, x2: 410, y: 300.5 }, letters: letters() };
}

describe("CardAsh (FS-PQ2TW §Change: Ash)", () => {
  it("should hide the letters and stand one burning image of them over the card (R55)", () => {
    const { ash, gone, images } = ashStage();
    const ink = cardInk();

    expect(ash.play(ink, 961, gone)).toBe(true);

    for (const letter of ink.letters) expect(letter.setVisible).toHaveBeenCalledWith(false);
    expect(images()).toHaveLength(1);
    expect(gone).not.toHaveBeenCalled();
  });

  describe("the burn (R55)", () => {
    /** The burn's image at each front value (0..1), and its ink pixels by state. */
    function at(v: number[]) {
      const stage = ashStage();
      stage.ash.play(cardInk(), 961, stage.gone);
      const start = stage.burn().puts[0];
      const { width } = stage.burn();
      return v.map((value) => {
        stage.front().at(value);
        const data = stage.burn().puts.at(-1)!;
        const ink = Array.from({ length: start.length / 4 }, (_, i) => i).filter((i) => start[i * 4 + 3] > 0);
        const gone = ink.filter((i) => data[i * 4 + 3] === 0);
        const whole = ink.filter((i) => data.subarray(i * 4, i * 4 + 4).every((b, k) => b === start[i * 4 + k]));
        const burning = ink.filter((i) => data[i * 4 + 3] > 0 && !whole.includes(i));
        const meanX = (is: number[]) => is.reduce((s, i) => s + (i % width), 0) / is.length;
        return { data, ink, gone, burning, meanX };
      });
    }

    it("should advance from the left: the burned share only grows, the band moves right, and all is gone at the end", () => {
      const steps = at([0, 0.2, 0.4, 0.6, 0.8, 1]);

      expect(steps[0].gone).toHaveLength(0);
      expect(steps[0].burning).toHaveLength(0);
      for (let n = 1; n < steps.length; n++) expect(steps[n].gone.length).toBeGreaterThanOrEqual(steps[n - 1].gone.length);
      expect(steps[2].meanX(steps[2].burning)).toBeLessThan(steps[4].meanX(steps[4].burning));
      // every pixel gone once the front has crossed
      const end = steps.at(-1)!;
      expect(end.gone).toHaveLength(end.ink.length);
      for (let i = 3; i < end.data.length; i += 4) expect(end.data[i]).toBe(0);
    });

    it("should be ragged, not a straight edge: the front stands at different places in different rows", () => {
      const stage = ashStage();
      stage.ash.play(cardInk(stubText(Array(24).fill("#".repeat(60)))), 961, stage.gone);
      stage.front().at(0.5);
      const data = stage.burn().puts.at(-1)!;
      const { width } = stage.burn();

      // per row of the text, the first pixel the front has not reached
      const standsFrom = Array.from({ length: 24 }, (_, y) => {
        for (let x = 0; x < 60; x++) {
          const i = (y * width + x) * 4;
          if (data[i + 3] === 255 && data[i] === INK[0] && data[i + 1] === INK[1] && data[i + 2] === INK[2]) return x;
        }
        return 60;
      });
      expect(Math.max(...standsFrom) - Math.min(...standsFrom)).toBeGreaterThanOrEqual(3);
    });
  });

  describe("the flakes: burnt paper (R56)", () => {
    it("should let each flake go only from a stroke pixel or the rule, once that pixel has burned out", () => {
      const stage = ashStage();
      stage.ash.play(cardInk(), 961, stage.gone);
      const emitted: { v: number; x: number; y: number; data: Uint8ClampedArray }[] = [];
      let seen = 0;
      for (let v = 0; v <= 1.0001; v += 0.05) {
        stage.front().at(Math.min(v, 1));
        const calls = stage.emitters()[0].calls.emitParticle ?? [];
        for (const [, x, y] of calls.slice(seen) as [number, number, number][])
          emitted.push({ v, x, y, data: stage.burn().puts.at(-1)! });
        seen = calls.length;
      }

      expect(emitted.length).toBeGreaterThan(0);
      for (const { x, y, data } of emitted) {
        const onText = x >= 380 && x < 420 && y >= 270 && y < 276;
        const onRule = x >= 390 && x <= 410 && y >= 300 && y < 301;
        expect(onText || onRule, `${x},${y}`).toBe(true);
        if (onText) {
          const i = Math.floor(y - 270) * 40 + Math.floor(x - 380);
          expect(data[i * 4 + 3], `${x},${y}`).toBe(0);
        }
      }
      // through the whole crossing, not all at once
      expect(new Set(emitted.map((e) => e.v.toFixed(2))).size).toBeGreaterThan(5);
    });
  });

  it("should make the flake sheet and its anims once, and keep them for the next card", () => {
    const stage = ashStage();
    stage.ash.play(cardInk(), 961, stage.gone);
    const anims = stage.anims.size;
    stage.ash.play(cardInk(), 961, stage.gone);

    const sheets = stage.canvases.filter((c) => c.frames.length > 0);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].removed).toBe(false);
    expect(stage.anims.size).toBe(anims);
  });

  it("should put its burned-out image away when the front has crossed, the flakes still rising", () => {
    const { ash, gone, front, images, burn, emitters } = ashStage();
    ash.play(cardInk(), 961, gone);

    front().complete();

    expect(images()[0].destroyed).toBe(true);
    expect(burn().removed).toBe(true);
    expect(emitters()[0].destroyed).toBe(false);
    expect(gone).not.toHaveBeenCalled();
  });

  it("should be gone at its end, everything of it destroyed, and say so (R57)", () => {
    const { ash, gone, timers, made, burn } = ashStage();
    ash.play(cardInk(), 961, gone);

    const [end] = timers;
    end.fire();

    expect(made.every((m) => m.destroyed)).toBe(true);
    expect(burn().removed).toBe(true);
    expect(gone).toHaveBeenCalledOnce();
  });

  it("should take the image, its texture, its flakes and its front away at once on a stop, and not say it is gone (R60)", () => {
    const { ash, gone, timers, made, burn, front } = ashStage();
    ash.play(cardInk(), 961, gone);

    ash.stop();

    expect(made.every((m) => m.destroyed)).toBe(true);
    expect(burn().removed).toBe(true);
    expect(front().stopped).toBe(true);
    expect(timers[0].removed).toBe(true);
    expect(gone).not.toHaveBeenCalled();
    ash.stop();
  });

  it("should take the old ash away when the next card leaves", () => {
    const { ash, gone, images, emitters, timers, canvases } = ashStage();
    ash.play(cardInk(), 961, gone);
    ash.play(cardInk(), 961, gone);

    expect(images().map((i) => i.destroyed)).toEqual([true, false]);
    expect(emitters().map((e) => e.destroyed)).toEqual([true, true, false, false]);
    expect(timers[0].removed).toBe(true);
    const burns = canvases.filter((c) => c.frames.length === 0);
    expect(burns.map((c) => c.removed)).toEqual([true, false]);
  });

  it("should let go of the ash without touching the scene once it has ended, but take its burn texture out of the game's (R60)", () => {
    const { ash, gone, made, timers, front, burn, canvases } = ashStage();
    ash.play(cardInk(), 961, gone);

    ash.forget();
    ash.stop();

    expect(made.some((m) => m.destroyed)).toBe(false);
    expect(timers[0].removed).toBe(false);
    expect(front().stopped).toBe(false);
    expect(burn().removed).toBe(true);
    expect(canvases.filter((c) => c.frames.length > 0).every((c) => !c.removed)).toBe(true);
  });

  it("should not burn and touch no letter under reduced motion, and log nothing (R60)", () => {
    const { ash, gone, made, canvases, timers, tweens, logger } = ashStage({ reduced: true });
    const ink = cardInk();

    expect(ash.play(ink, 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(canvases).toEqual([]);
    expect(timers).toEqual([]);
    expect(tweens).toEqual([]);
    for (const letter of ink.letters) expect(letter.setVisible).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("should play nothing, logged once, where no canvas texture can be made (R60)", () => {
    const { ash, gone, made, logger } = ashStage({ canvases: false });
    const ink = cardInk();

    expect(ash.play(ink, 961, gone)).toBe(false);
    expect(ash.play(cardInk(), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    for (const letter of ink.letters) expect(letter.setVisible).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged once, from a read that throws, and never fall back to the bounds (R60)", () => {
    const { ash, gone, made, canvases, logger } = ashStage();
    const tainted = stubText(["####"]);
    tainted.context = {
      getImageData: () => {
        throw new Error("The canvas has been tainted by cross-origin data.");
      },
    };

    expect(ash.play(cardInk(tainted), 961, gone)).toBe(false);
    expect(ash.play(cardInk(tainted), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(canvases).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should read each text's canvas once a play, for its strokes and its burning image alike", () => {
    const { ash, gone } = ashStage();
    const text = stubText(Array(6).fill("#".repeat(40)));
    const read = vi.spyOn(text.context, "getImageData");

    expect(ash.play(cardInk(text), 961, gone)).toBe(true);

    expect(read).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged, from texts that drew no ink (R60)", () => {
    const { ash, gone, made, logger } = ashStage();

    expect(ash.play(cardInk(stubText(["....", "...."])), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});
