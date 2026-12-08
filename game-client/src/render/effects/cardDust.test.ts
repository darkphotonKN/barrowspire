import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { seedPoints, ruleCells, strokeCells, CardDust, CARD_DUST, type CardInk, type InkText } from "./cardDust";
import { fakeArt, fakeScene } from "./fakeScene";
import type { FxArt } from "./runtime";

// FS-PQ2TW §D R24–R36. I-PQ2TW-5: the arrival card leaves as dust off its letters.

/**
 * A text's canvas as a Phaser Text holds it, its ink drawn from `rows` ('#' is ink, '.' is
 * none), at `resolution` canvas px per view px, its display origin at `origin` view px.
 */
function stubText(
  rows: string[],
  { x = 100, y = 50, resolution = 1, origin = { x: 0, y: 0 }, alpha = 255 } = {},
): InkText {
  const width = rows[0].length;
  const height = rows.length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, py) =>
    [...row].forEach((c, px) => {
      if (c === "#") data[(py * width + px) * 4 + 3] = alpha;
    }),
  );
  return {
    canvas: { width, height },
    context: {
      getImageData: (sx: number, sy: number, sw: number, sh: number) => {
        expect([sx, sy, sw, sh]).toEqual([0, 0, width, height]);
        return { data, width, height } as ImageData;
      },
    },
    style: { resolution },
    x,
    y,
    displayOriginX: origin.x,
    displayOriginY: origin.y,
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

/** Whether view point `p` falls inside an inked pixel of `rows` drawn as `stubText` lays it. */
function onInk(rows: string[], p: { x: number; y: number }, left: number, top: number, resolution: number) {
  const px = Math.floor((p.x - left) * resolution);
  const py = Math.floor((p.y - top) * resolution);
  return rows[py]?.[px] === "#";
}

describe("the dust's start points (FS-PQ2TW R25)", () => {
  const GLYPH = [
    "..........",
    ".##....##.",
    ".##....##.",
    ".########.",
    ".##....##.",
    ".##....##.",
    "..........",
  ];

  it.each([1, 2, 1.5])("should start every point on a pixel the text drew, at resolution %s", (resolution) => {
    const text = stubText(GLYPH, { x: 100, y: 50, resolution, origin: { x: 3, y: 2 } });

    const points = seedPoints(strokeCells([text]), 400, seeded());

    expect(points).toHaveLength(400);
    // the canvas' top left sits at the text's position less its display origin, in view px
    for (const p of points) expect(onInk(GLYPH, p, 97, 48, resolution), `${p.x},${p.y}`).toBe(true);
  });

  it("should reach every stroke of the glyph, the bar and both stems", () => {
    const points = seedPoints(strokeCells([stubText(GLYPH)]), 400, seeded());
    const at = (px: number, py: number) => points.some((p) => Math.floor(p.x - 100) === px && Math.floor(p.y - 50) === py);

    expect(at(1, 1)).toBe(true);
    expect(at(8, 5)).toBe(true);
    expect(at(4, 3)).toBe(true);
  });

  it("should take a faint edge of a stroke as no ink", () => {
    expect(strokeCells([stubText(GLYPH, { alpha: 40 })])).toEqual([]);
  });

  it("should lay points along the rule's line and nowhere off it", () => {
    const points = seedPoints(ruleCells({ x1: 310, x2: 490, y: 308 }), 300, seeded());

    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(310);
      expect(p.x).toBeLessThanOrEqual(490);
      expect(Math.abs(p.y - 308)).toBeLessThanOrEqual(0.5);
    }
    expect(Math.min(...points.map((p) => p.x))).toBeLessThan(330);
    expect(Math.max(...points.map((p) => p.x))).toBeGreaterThan(470);
  });

  it("should spread the points over heading, rule and subtitle in proportion to their ink", () => {
    // 40 view px² of ink at resolution 2 (160 canvas px), 40 at resolution 1, and a 40 px rule
    const heading = stubText(Array(10).fill("#".repeat(16)), { x: 0, y: 0, resolution: 2 });
    const subtitle = stubText(Array(4).fill("#".repeat(10)), { x: 0, y: 100 });
    const cells = [...strokeCells([heading, subtitle]), ...ruleCells({ x1: 0, x2: 40, y: 200 })];

    const points = seedPoints(cells, 3000, seeded());
    const share = (from: number, to: number) => points.filter((p) => p.y >= from && p.y < to).length / points.length;

    expect(share(0, 50)).toBeCloseTo(1 / 3, 1);
    expect(share(50, 150)).toBeCloseTo(1 / 3, 1);
    expect(share(150, 250)).toBeCloseTo(1 / 3, 1);
  });

  it("should make no point from no ink", () => {
    expect(seedPoints([], 600, seeded())).toEqual([]);
  });
});

/** A card's ink: one text, the glyph below, and a rule under it. */
function cardInk(text: InkText = stubText(["####", "####"], { x: 400, y: 280 })): CardInk {
  return { texts: [text], rule: { x1: 390, x2: 410, y: 300 } };
}

function dustStage({ art = fakeArt, reduced = false } = {}) {
  const stage = fakeScene();
  const logger = { warn: vi.fn() };
  const dust = new CardDust(stage.scene, () => art, { reducedMotion: () => reduced, logger, random: seeded() });
  const gone = vi.fn();
  const emitters = () => stage.made.filter((m) => m.kind === "particles");
  const config = () => emitters()[0].args[3] as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
  return { ...stage, logger, dust, gone, emitters, config };
}

describe("CardDust (FS-PQ2TW §D)", () => {
  it("should emit every mote from a point the strokes or the rule drew (R25)", () => {
    const { dust, gone, emitters, config } = dustStage();
    dust.play(cardInk(), 951, gone);

    expect(emitters()[0].calls.emitParticle).toHaveLength(1);
    const zone = config().emitZone as { type: string; source: { getRandomPoint(p: { x: number; y: number }): void } };
    expect(zone.type).toBe("random");
    for (let n = 0; n < 50; n++) {
      const p = { x: 0, y: 0 };
      zone.source.getRandomPoint(p);
      const onGlyph = p.x >= 400 && p.x < 404 && p.y >= 280 && p.y < 282;
      const onRule = p.x >= 390 && p.x <= 410 && Math.abs(p.y - 300) <= 0.5;
      expect(onGlyph || onRule, `${p.x},${p.y}`).toBe(true);
    }
  });

  it("should make at most the cap of motes, however much ink there is (R32)", () => {
    const { dust, gone, emitters } = dustStage();
    const big = stubText(Array(40).fill("#".repeat(300)), { x: 250, y: 260 });

    dust.play(cardInk(big), 951, gone);

    const [count] = emitters()[0].calls.emitParticle as [number];
    expect(count).toBeLessThanOrEqual(CARD_DUST.maxParticles);
  });

  it("should slow every mote as it drifts (R26)", () => {
    const { dust, gone, config } = dustStage();
    dust.play(cardInk(), 951, gone);
    const ax = config().accelerationX as { onUpdate: (p: object, k: string, t: number, v: number) => number };
    const ay = config().accelerationY as { onUpdate: (p: object, k: string, t: number, v: number) => number };

    // a mote integrated as Phaser does, 60 steps a second for its whole life
    const mote = { velocityX: 40, velocityY: -30 };
    const speeds: number[] = [];
    for (let i = 0; i < 60; i++) {
      mote.velocityX += ax.onUpdate(mote, "accelerationX", i / 60, 0) / 60;
      mote.velocityY += ay.onUpdate(mote, "accelerationY", i / 60, 0) / 60;
      speeds.push(Math.hypot(mote.velocityX, mote.velocityY));
    }
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeLessThan(speeds[i - 1]);
  });

  describe("each mote's sway (R26)", () => {
    type Op = {
      onEmit?: (p: object, key: string, value?: number) => number;
      onUpdate?: (p: object, key: string, t: number, value: number) => number;
    };
    type Mote = { x: number; y: number; velocityX: number; velocityY: number };

    /**
     * One mote's whole life, stepped as Phaser 4.2.1's `Particle.update` steps it (60 a second).
     * Its path in its own frame: `out` along its starting heading, `side` across it.
     */
    function fly(config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, speed: number) {
      const op = (key: string) => (config as Record<string, unknown>)[key] as Op;
      const zone = config.emitZone as { source: { getRandomPoint(p: { x: number; y: number }): void } };
      const mote: Mote = { x: 0, y: 0, velocityX: 0, velocityY: 0 };
      zone.source.getRandomPoint(mote);
      const start = { x: mote.x, y: mote.y };
      const rad = (op("angle").onEmit!(mote, "angle") * Math.PI) / 180;
      const heading = { x: Math.cos(rad), y: Math.sin(rad) };
      mote.velocityX = heading.x * speed;
      mote.velocityY = heading.y * speed;

      const path: { t: number; out: number; side: number }[] = [];
      const life = config.lifespan as number;
      const delta = 1000 / 60;
      for (let left = life; left > 0; left -= delta) {
        const t = 1 - left / life;
        mote.x = op("x")?.onUpdate?.(mote, "x", t, mote.x) ?? mote.x;
        mote.y = op("y")?.onUpdate?.(mote, "y", t, mote.y) ?? mote.y;
        mote.velocityX += (op("accelerationX").onUpdate!(mote, "accelerationX", t, 0) * delta) / 1000;
        mote.velocityY += (op("accelerationY").onUpdate!(mote, "accelerationY", t, 0) * delta) / 1000;
        mote.x += (mote.velocityX * delta) / 1000;
        mote.y += (mote.velocityY * delta) / 1000;
        const dx = mote.x - start.x;
        const dy = mote.y - start.y;
        path.push({ t, out: dx * heading.x + dy * heading.y, side: -dx * heading.y + dy * heading.x });
      }
      return path;
    }

    it("should bend a mote's path sideways once it has slowed, so it is not a straight line", () => {
      const { dust, gone, config } = dustStage();
      dust.play(cardInk(stubText(Array(6).fill("#".repeat(30)), { x: 380, y: 270 })), 951, gone);
      const speeds = [CARD_DUST.speed.from, 100, CARD_DUST.speed.to];

      for (let n = 0; n < 60; n++) {
        const path = fly(config(), speeds[n % speeds.length]);
        const late = path.filter((s) => s.t >= 0.5).map((s) => s.side);
        const steps = late.slice(1).map((v, i) => v - late[i]);
        const turns = steps.slice(1).filter((d, i) => Math.sign(d) !== Math.sign(steps[i]) && d !== 0).length;
        expect(turns, `mote ${n}`).toBeGreaterThanOrEqual(1);
      }
    });
  });

  it("should be gone at its end, its emitter destroyed, and say so (R27, R36)", () => {
    const { dust, gone, timers, live } = dustStage();
    dust.play(cardInk(), 951, gone);

    const [end] = timers;
    end.fire();

    expect(live()).toEqual([]);
    expect(gone).toHaveBeenCalledOnce();
  });

  it("should take the dust away at once on a stop, and not say it is gone", () => {
    const { dust, gone, timers, live } = dustStage();
    dust.play(cardInk(), 951, gone);

    dust.stop();

    expect(live()).toEqual([]);
    expect(timers[0].removed).toBe(true);
    expect(gone).not.toHaveBeenCalled();
    dust.stop();
  });

  it("should take the old dust away when the next card breaks", () => {
    const { dust, gone, emitters, timers } = dustStage();
    dust.play(cardInk(), 951, gone);
    dust.play(cardInk(), 951, gone);

    expect(emitters().map((e) => e.destroyed)).toEqual([true, false]);
    expect(timers[0].removed).toBe(true);
  });

  it("should let go of the dust without touching the scene once it has ended", () => {
    const { dust, gone, live, timers } = dustStage();
    dust.play(cardInk(), 951, gone);

    dust.forget();
    dust.stop();

    expect(live()).toHaveLength(1);
    expect(timers[0].removed).toBe(false);
  });

  it("should make no mote under reduced motion, and log nothing (R31)", () => {
    const { dust, gone, made, timers, logger } = dustStage({ reduced: true });

    expect(dust.play(cardInk(), 951, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(timers).toEqual([]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("should play nothing without the fx sheet, logged once (FS-KYPQ9 §B.10)", () => {
    const missing: FxArt = { has: () => false, resolve: fakeArt.resolve };
    const { dust, gone, made, logger } = dustStage({ art: missing });

    expect(dust.play(cardInk(), 951, gone)).toBe(false);
    expect(dust.play(cardInk(), 951, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged once, from a read that throws, and never fall back to the bounds (R35)", () => {
    const { dust, gone, made, logger } = dustStage();
    const tainted = stubText(["####"]);
    tainted.context = {
      getImageData: () => {
        throw new Error("The canvas has been tainted by cross-origin data.");
      },
    };

    expect(dust.play(cardInk(tainted), 951, gone)).toBe(false);
    expect(dust.play(cardInk(tainted), 951, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged, from texts that drew no ink, the rule's line alone included (R35)", () => {
    const { dust, gone, made, logger } = dustStage();

    expect(dust.play(cardInk(stubText(["....", "...."])), 951, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});
