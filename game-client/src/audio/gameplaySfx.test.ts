import { describe, expect, it } from "vitest";
import {
  GAMEPLAY_SFX,
  GAMEPLAY_SFX_MAX_LENGTH,
  renderGameplaySfx,
  renderSfx,
  seededRandom,
} from "./gameplaySfx";
import { GAMEPLAY_EFFECTS } from "./gameplaySounds";

/** The share of a sound's energy below about 250 Hz (a one-pole low-pass): a rough measure of how heavy it is. */
function lowShare(samples: Float32Array, rate: number): number {
  const pole = Math.exp((-2 * Math.PI * 250) / rate);
  let energy = 0;
  let low = 0;
  let held = 0;
  for (const s of samples) {
    held = (1 - pole) * s + pole * held;
    energy += s ** 2;
    low += held ** 2;
  }
  return low / energy;
}

describe("the gameplay effects' generators (FS-AND39 R9–R11)", () => {
  describe.each([44100, 48000])("at %i Hz", (rate) => {
    it.each(GAMEPLAY_EFFECTS)("should render %s short, finite and silent at both ends", (effect) => {
      const samples = renderGameplaySfx(effect, rate);

      expect(samples).toBeInstanceOf(Float32Array);
      expect(samples.length).toBeGreaterThan(0);
      expect(samples.length).toBeLessThanOrEqual(GAMEPLAY_SFX_MAX_LENGTH * rate);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples[0]).toBe(0);
      expect(samples[samples.length - 1]).toBe(0);
    });

    it("should render each effect the same twice, and no two effects alike", () => {
      const rendered = GAMEPLAY_EFFECTS.map((effect) => renderGameplaySfx(effect, rate));

      GAMEPLAY_EFFECTS.forEach((effect, i) => expect(renderGameplaySfx(effect, rate)).toEqual(rendered[i]));
      for (let a = 0; a < rendered.length; a++)
        for (let b = a + 1; b < rendered.length; b++) expect(rendered[a]).not.toEqual(rendered[b]);
    });
  });

  it("should throw for a recipe that renders no sound, so the install can leave it out", () => {
    expect(() => renderSfx({ length: 0.2, seed: 1, trim: 1, layers: [] }, 48000)).toThrow();
  });

  it("should make hit_player heavier and longer than hit_monster, so the two are told apart (R10)", () => {
    const player = renderGameplaySfx("hit_player", 48000);
    const monster = renderGameplaySfx("hit_monster", 48000);

    expect(lowShare(player, 48000)).toBeGreaterThan(lowShare(monster, 48000));
    expect(player.length).toBeGreaterThan(monster.length);
  });

  // FS-T60CR §F R28 (I-T60CR-9): a gem find has its own sound, fulgurite's the stronger
  it("should make fulgurite's find stronger and longer than a diamond's", () => {
    const energy = (samples: Float32Array) => samples.reduce((sum, s) => sum + s ** 2, 0);
    const fulgurite = renderGameplaySfx("fulgurite_find", 48000);
    const diamond = renderGameplaySfx("diamond_find", 48000);

    expect(energy(fulgurite)).toBeGreaterThan(energy(diamond));
    expect(fulgurite.length).toBeGreaterThan(diamond.length);
  });

  it("should give every effect a recipe of its own", () => {
    expect(Object.keys(GAMEPLAY_SFX).sort()).toEqual([...GAMEPLAY_EFFECTS].sort());
    for (const recipe of Object.values(GAMEPLAY_SFX)) expect(recipe.layers.length).toBeGreaterThan(0);
  });
});

describe("seededRandom (FS-AND39 R9)", () => {
  it("should give the same stream for the same seed, a different one for another, all in [0, 1)", () => {
    const draw = (seed: number) => Array.from({ length: 64 }, seededRandom(seed));

    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
    expect(draw(7).every((x) => x >= 0 && x < 1)).toBe(true);
  });
});
