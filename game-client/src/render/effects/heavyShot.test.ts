import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { projectileFlightOf } from "./flights";
import {
  archerShotFlight,
  HEAVY_SHOT_FLIGHT,
  playArcherShotRelease,
  playHeavyShotImpact,
  playHeavyShotRelease,
  wearsShadow,
} from "./heavyShot";
import { EffectsRuntime } from "./runtime";
import { SHADOW_SHOT_FLIGHT } from "./shadowShot";

describe("Heavy Shot (FS-1J1CB §F R39–R43)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const me = { x: 200, y: 200 };
  const target = { x: 200, y: 420 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, { warn: () => {} });
  });

  describe("which shot (R39, R41, R42)", () => {
    it.each([
      ["shadow_ranger", true],
      ["hunter", false],
      [undefined, false],
      // another class's spec, or one the client does not know, is no Shadow Ranger
      ["pyromancer", false],
      ["nightblade", false],
    ])("should give %s the shadow: %s", (spec, shadow) => {
      expect(wearsShadow(spec)).toBe(shadow);
    });

    it("should fly the Shadow Shot for a Shadow Ranger and the Heavy Shot for any other", () => {
      expect(archerShotFlight(true)).toBe(SHADOW_SHOT_FLIGHT);
      expect(archerShotFlight(false)).toBe(HEAVY_SHOT_FLIGHT);
      expect(projectileFlightOf("shadow_shot")).toBe(HEAVY_SHOT_FLIGHT);
      expect(projectileFlightOf("shadow_shot", { class: "archer", position: me, specialization: "shadow_ranger" })).toBe(
        SHADOW_SHOT_FLIGHT,
      );
      expect(projectileFlightOf("shadow_shot", { class: "archer", position: me, specialization: "hunter" })).toBe(
        HEAVY_SHOT_FLIGHT,
      );
    });

    it.each([
      [true, "shadowShotRelease"],
      [false, "heavyShotRelease"],
    ])("should play the right release at the bow (shadow: %s)", (shadow, entry) => {
      const played: string[] = [];
      playArcherShotRelease({ play: (_o, name) => (played.push(name), null) }, "self", me, target, shadow);
      expect(played).toEqual([entry]);
    });
  });

  describe("release (R40)", () => {
    it("should leave nothing after its release has played out", () => {
      playHeavyShotRelease(fx, "self", me, target);
      for (const t of fake.timers) t.fire();
      expect(fake.live()).toEqual([]);
      expect(lights.added).toEqual([]);
    });
  });

  describe("impact (R40)", () => {
    const at = { x: 260, y: 380 };

    it("should settle with no light and leave nothing once it has played out", () => {
      playHeavyShotImpact(fx, "s1", at);
      expect(lights.added).toEqual([]);
      for (const t of fake.timers) t.fire();
      expect(fake.live()).toEqual([]);
    });
  });
});
