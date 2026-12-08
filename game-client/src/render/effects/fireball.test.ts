import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { playFireballCast, playFireballImpact } from "./fireball";
import { EffectsRuntime } from "./runtime";

describe("sorcerer fireball (FS-KYPQ9 §E)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const me = { x: 200, y: 200 };
  const target = { x: 400, y: 200 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  describe("cast (§E.1)", () => {
    it("should take the caster's light away with its timers, leaving nothing behind", () => {
      playFireballCast(fx, "self", me, target);
      expect(lights.added).toHaveLength(1);
      for (const t of fake.timers) t.fire();
      expect(lights.alive()).toEqual([]);
      expect(fake.live()).toEqual([]);
    });
  });

  describe("impact (§E.3)", () => {
    const at = { x: 330, y: 260 };

    it("should leave nothing once the scorch has faded", () => {
      playFireballImpact(fx, "f1", at);
      for (const t of fake.timers) t.fire();
      expect(fake.live()).toEqual([]);
      expect(lights.alive()).toEqual([]);
    });

    it("should take the decay light away when its own timer fires", () => {
      playFireballImpact(fx, "f1", at);
      const [decay] = lights.added;
      fake.timers.find((t) => t.delay === 500)!.fire();
      expect(decay.removed).toBe(true);
    });
  });
});
