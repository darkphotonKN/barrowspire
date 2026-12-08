import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { InkText } from "./cardDust";
import { CARD_SMOKE, CardSmoke, type SmokeInk } from "./cardSmoke";
import { fakeArt, fakeScene } from "./fakeScene";
import type { FxArt } from "./runtime";

// FS-PQ2TW §Change: Smoke, a trial alternate leave, R41–R51: the arrival card can leave as smoke,
// soft puffs rising and swelling off its strokes while its letters drift up and fade.

/** A text's canvas as a Phaser Text holds it, its ink drawn from `rows` ('#' is ink, '.' is none). */
function stubText(rows: string[], { x = 100, y = 50 } = {}): InkText {
  const width = rows[0].length;
  const height = rows.length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, py) =>
    [...row].forEach((c, px) => {
      if (c === "#") data[(py * width + px) * 4 + 3] = 255;
    }),
  );
  return {
    canvas: { width, height },
    context: { getImageData: () => ({ data, width, height }) as ImageData },
    style: { resolution: 1 },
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

/** The card's three pieces as the smoke takes them: plain objects with a place and an alpha. */
const letters = () => [{ y: 270, alpha: 1 }, { y: 300, alpha: 1 }, { y: 320, alpha: 1 }];

/** A card's ink: one text, a small glyph, and a rule under it. */
function cardInk(text: InkText = stubText(["####", "####"], { x: 400, y: 280 })): SmokeInk {
  return { texts: [text], rule: { x1: 390, x2: 410, y: 300 }, letters: letters() };
}

function smokeStage({ art = fakeArt, reduced = false } = {}) {
  const stage = fakeScene();
  const logger = { warn: vi.fn() };
  const smoke = new CardSmoke(stage.scene, () => art, { reducedMotion: () => reduced, logger, random: seeded() });
  const gone = vi.fn();
  const emitters = () => stage.made.filter((m) => m.kind === "particles");
  const config = () => emitters()[0].args[3] as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
  return { ...stage, logger, smoke, gone, emitters, config };
}

type Op = {
  onEmit?: (p: object, key: string, value?: number) => number;
  onUpdate?: (p: object, key: string, t: number, value: number) => number;
};
type Puff = { x: number; y: number; velocityX: number; velocityY: number; angle: number };

/**
 * One puff's whole life, stepped as Phaser 4.2.1's `Particle.update` steps it (60 a second): its
 * x and y ops, its velocity (no acceleration: a steady speed), its turn. Where it is at each step.
 */
function rise(config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, speed: number) {
  const op = (key: string) => (config as Record<string, unknown>)[key] as Op | undefined;
  const zone = config.emitZone as { source: { getRandomPoint(p: { x: number; y: number }): void } };
  const puff: Puff = { x: 0, y: 0, velocityX: 0, velocityY: 0, angle: 0 };
  zone.source.getRandomPoint(puff);
  const start = { x: puff.x, y: puff.y };
  puff.angle = op("rotate")!.onEmit!(puff, "rotate");
  const rad = (op("angle")!.onEmit!(puff, "angle") * Math.PI) / 180;
  const heading = { x: Math.cos(rad), y: Math.sin(rad) };
  puff.velocityX = heading.x * speed;
  puff.velocityY = heading.y * speed;

  const path: { t: number; y: number }[] = [];
  const life = config.lifespan as number;
  const delta = 1000 / 60;
  for (let left = life; left > 0; left -= delta) {
    const t = 1 - left / life;
    puff.x = op("x")?.onUpdate?.(puff, "x", t, puff.x) ?? puff.x;
    puff.y = op("y")?.onUpdate?.(puff, "y", t, puff.y) ?? puff.y;
    puff.x += (puff.velocityX * delta) / 1000;
    puff.y += (puff.velocityY * delta) / 1000;
    path.push({ t, y: puff.y - start.y });
  }
  return path;
}

/** Many puffs off a card's worth of ink, at the slowest, a middling and the fastest speed. */
function risings() {
  const { smoke, gone, config } = smokeStage();
  smoke.play(cardInk(stubText(Array(6).fill("#".repeat(30)), { x: 380, y: 270 })), 961, gone);
  const speeds = [CARD_SMOKE.speed.from, 20, CARD_SMOKE.speed.to];
  return Array.from({ length: 60 }, (_, n) => rise(config(), speeds[n % speeds.length]));
}

describe("CardSmoke (FS-PQ2TW §Change: Smoke)", () => {
  it("should emit every puff from a point the strokes or the rule drew, not a box (R42)", () => {
    const { smoke, gone, emitters, config } = smokeStage();
    // a ring of ink with an empty middle: a box around it would put puffs in the hole
    const ring = stubText(["######", "#....#", "#....#", "######"], { x: 400, y: 280 });
    smoke.play(cardInk(ring), 961, gone);

    expect(emitters()[0].calls.emitParticle).toHaveLength(1);
    const zone = config().emitZone as { type: string; source: { getRandomPoint(p: { x: number; y: number }): void } };
    expect(zone.type).toBe("random");
    for (let n = 0; n < 200; n++) {
      const p = { x: 0, y: 0 };
      zone.source.getRandomPoint(p);
      const inRing = p.x >= 400 && p.x < 406 && p.y >= 280 && p.y < 284;
      const inHole = p.x >= 401 && p.x < 405 && p.y >= 281 && p.y < 283;
      const onRule = p.x >= 390 && p.x <= 410 && Math.abs(p.y - 300) <= 0.5;
      expect((inRing && !inHole) || onRule, `${p.x},${p.y}`).toBe(true);
    }
  });

  it.each([
    ["a little ink", ["####", "####"]],
    ["far more than the cap", Array(60).fill("#".repeat(400))],
  ])("should stay within its caps from %s: count, speed, life, size (R44, R45, R47–R49)", (_, rows) => {
    const { smoke, gone, emitters, config } = smokeStage();

    smoke.play(cardInk(stubText(rows, { x: 200, y: 100 })), 961, gone);

    const [emitted] = emitters()[0].calls.emitParticle as [number];
    expect(emitted).toBeLessThanOrEqual(CARD_SMOKE.maxParticles);
    expect(config().maxParticles).toBeLessThanOrEqual(CARD_SMOKE.maxParticles);
    expect((config().speed as { min: number; max: number }).max).toBeLessThanOrEqual(CARD_SMOKE.speed.to);
    expect(config().lifespan).toBeLessThanOrEqual(CARD_SMOKE.durationMs);
  });

  describe("each puff's rise (R44)", () => {
    it("should rise: every puff ends higher than it started, and the smoke rises on average", () => {
      const paths = risings();
      for (const path of paths) expect(path.at(-1)!.y).toBeLessThan(0);
      const mean = paths.reduce((sum, p) => sum + p.at(-1)!.y, 0) / paths.length;
      expect(mean).toBeLessThan(0);
    });

    it("should rise at a steady speed, never fast then slow", () => {
      for (const path of risings()) {
        const early = -path[30].y / path[30].t;
        const late = -(path.at(-1)!.y - path[90].y) / (path.at(-1)!.t - path[90].t);
        expect(Math.abs(late - early) / early).toBeLessThan(0.35);
      }
    });
  });

  it("should take the puffs and the letters' tweens away at once on a stop, and not say it is gone (R50)", () => {
    const { smoke, gone, timers, tweens, live } = smokeStage();
    smoke.play(cardInk(), 961, gone);

    smoke.stop();

    expect(live()).toEqual([]);
    expect(timers[0].removed).toBe(true);
    expect(tweens.every((t) => t.stopped)).toBe(true);
    expect(gone).not.toHaveBeenCalled();
    smoke.stop();
  });

  it("should be gone at its end, its emitter destroyed, and say so (R48, R50)", () => {
    const { smoke, gone, timers, live } = smokeStage();
    smoke.play(cardInk(), 961, gone);

    const [end] = timers;
    end.fire();

    expect(live()).toEqual([]);
    expect(gone).toHaveBeenCalledOnce();
  });

  it("should take the old smoke away when the next card leaves", () => {
    const { smoke, gone, emitters, timers } = smokeStage();
    smoke.play(cardInk(), 961, gone);
    smoke.play(cardInk(), 961, gone);

    expect(emitters().map((e) => e.destroyed)).toEqual([true, false]);
    expect(timers[0].removed).toBe(true);
  });

  it("should let go of the smoke without touching the scene once it has ended", () => {
    const { smoke, gone, live, timers, tweens } = smokeStage();
    smoke.play(cardInk(), 961, gone);

    smoke.forget();
    smoke.stop();

    expect(live()).toHaveLength(1);
    expect(timers[0].removed).toBe(false);
    expect(tweens.every((t) => !t.stopped)).toBe(true);
  });

  it("should make no puff and touch no letter under reduced motion, and log nothing (R50)", () => {
    const { smoke, gone, made, timers, tweens, logger } = smokeStage({ reduced: true });

    expect(smoke.play(cardInk(), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(timers).toEqual([]);
    expect(tweens).toEqual([]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("should play nothing without the fx_smoke sheet, logged once (R50)", () => {
    const missing: FxArt = { has: (name) => name !== "fx_smoke", resolve: fakeArt.resolve };
    const { smoke, gone, made, tweens, logger } = smokeStage({ art: missing });

    expect(smoke.play(cardInk(), 961, gone)).toBe(false);
    expect(smoke.play(cardInk(), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(tweens).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged once, from a read that throws, and never fall back to the bounds (R50)", () => {
    const { smoke, gone, made, logger } = smokeStage();
    const tainted = stubText(["####"]);
    tainted.context = {
      getImageData: () => {
        throw new Error("The canvas has been tainted by cross-origin data.");
      },
    };

    expect(smoke.play(cardInk(tainted), 961, gone)).toBe(false);
    expect(smoke.play(cardInk(tainted), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("should play nothing, logged, from texts that drew no ink (R50)", () => {
    const { smoke, gone, made, logger } = smokeStage();

    expect(smoke.play(cardInk(stubText(["....", "...."])), 961, gone)).toBe(false);

    expect(made).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});
