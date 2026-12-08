import { describe, expect, it, vi } from "vitest";
import { palette } from "@/utils/canvasPalette";
import { fakeArt, fakeScene } from "./fakeScene";
import { LoreDust, type LoreDustScene } from "./loreDust";

// FS-XWHZP §A R6-R7, §B R9. I-XWHZP-1: the fine dust off a lore line, and a dread line's embers.

type Config = Record<string, unknown>;

const AREA = { x: 100, y: 200, width: 300, height: 30 };
const TINT = { from: palette.loreText, to: palette.loreFade };
const EMBERS = { from: palette.loreEmber, to: palette.loreEmberDeep };

function stage(options: { reducedMotion?: boolean; art?: typeof fakeArt | undefined } = {}) {
  const fake = fakeScene();
  const logger = { warn: vi.fn() };
  const art = "art" in options ? options.art : fakeArt;
  const dust = new LoreDust(fake.scene as unknown as LoreDustScene, () => art, {
    reducedMotion: () => options.reducedMotion ?? false,
    logger,
    random: () => 0.5,
  });
  const config = (i = 0) => fake.made.filter((m) => m.kind === "particles")[i]?.args[3] as Config;
  return { ...fake, dust, logger, config };
}

type Box = { x: number; y: number; width: number; height: number };
/** Seed one mote from the emitter's zone and return where it lands. */
const seedOf = (config: Config) => {
  const p = { x: 0, y: 0 };
  (config.emitZone as { source: { getRandomPoint(p: object): void } }).source.getRandomPoint(p);
  return p;
};
const within = (p: { x: number; y: number }, box: Box) =>
  p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;

describe("LoreDust (FS-XWHZP R6, R7, R9)", () => {
  it("should seed its motes inside the line's box", () => {
    const { dust, config } = stage();
    dust.start(AREA, TINT, 1990);
    expect(within(seedOf(config()), AREA)).toBe(true);
  });

  it("should seed new motes at the line's new place once moved, and ignore a move with no trail", () => {
    const { dust, config } = stage();
    dust.move(AREA);
    dust.start(AREA, TINT, 1990);
    const moved = { x: 400, y: 100, width: 300, height: 30 };
    dust.move(moved);
    expect(within(seedOf(config()), moved)).toBe(true);
  });

  it("should stop emitting on stop, and go once the last mote has lived its life", () => {
    const { dust, made, timers } = stage();
    dust.start(AREA, TINT, 1990);
    dust.stop();

    expect(made[0].calls.stop).toEqual([]);
    expect(made[0].destroyed).toBe(false);
    timers.at(-1)?.fire();
    expect(made[0].destroyed).toBe(true);
  });

  it("should emit embers once from the line's foot, never as an explode", () => {
    const { dust, made, config, timers } = stage();
    expect(dust.burst(AREA, EMBERS, 1990)).toBe(true);

    expect(config().emitting).toBe(false);
    expect(made[0].calls.emitParticle).toHaveLength(1);
    expect(seedOf(config()).y).toBe(AREA.y + AREA.height);
    timers.at(-1)?.fire();
    expect(made[0].destroyed).toBe(true);
  });

  it("should play nothing under reduced motion (R7)", () => {
    const { dust, made } = stage({ reducedMotion: true });
    expect(dust.start(AREA, TINT, 1990)).toBe(false);
    expect(dust.burst(AREA, EMBERS, 1990)).toBe(false);
    expect(made).toHaveLength(0);
  });

  it("should play nothing without the dust sheet, saying so once (R7)", () => {
    const { dust, made, logger } = stage({ art: undefined });
    expect(dust.start(AREA, TINT, 1990)).toBe(false);
    expect(dust.start(AREA, TINT, 1990)).toBe(false);
    expect(made).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("should take every mote away at once on clear", () => {
    const { dust, made } = stage();
    dust.start(AREA, TINT, 1990);
    dust.burst(AREA, EMBERS, 1990);
    dust.clear();
    expect(made.every((m) => m.destroyed)).toBe(true);
  });

  it("should touch nothing on forget: the scene took it", () => {
    const { dust, made } = stage();
    dust.start(AREA, TINT, 1990);
    dust.forget();
    dust.clear();
    expect(made.some((m) => m.destroyed)).toBe(false);
  });
});
