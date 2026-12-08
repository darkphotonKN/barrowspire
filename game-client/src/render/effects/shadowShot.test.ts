import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { ProjectileFlights } from "./projectile";
import { EffectsRuntime } from "./runtime";
import { playShadowShotImpact, playShadowShotRelease, SHADOW_SHOT_FLIGHT } from "./shadowShot";

describe("Shadow Shot bolt (FS-JTNPR req 20–23)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const me = { x: 200, y: 200 };
  const target = { x: 200, y: 420 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  describe("flight (req 20)", () => {
    it("should draw a shadow_shot sighting with the bolt body and the shadow trail, then land it and remove the body", () => {
      const flights = new ProjectileFlights(fake.scene, fakeArt, fx, () => SHADOW_SHOT_FLIGHT, { warn: () => {} });
      flights.sync([
        {
          entity_id: "s1",
          projectile_type: "shadow_shot",
          position: { x: 100, y: 100 },
          velocity: { vx: 0, vy: 300 },
        },
      ]);
      const body = fake.made.find((m) => m.kind === "image" && m.args[3] === "fx_arrow/idle/0/0");
      expect(body).toBeDefined();
      expect(fake.made.some((m) => m.kind === "particles")).toBe(true);

      const before = fake.made.length;
      flights.sync([]);
      const landed = fake.made.slice(before);
      expect(landed.map((m) => m.kind)).toContain("particles");
      expect(body!.destroyed).toBe(true);
    });
  });

  describe("release (req 21)", () => {
    it("should play its own release at the bow and leave nothing once it has played out", () => {
      playShadowShotRelease(fx, "self", me, target);
      const made = fake.made.filter((m) => m.kind === "particles");
      expect(made).toHaveLength(1);
      expect(made[0].calls.setPosition).toBeDefined();
      fake.timers[0].fire();
      expect(fake.live()).toEqual([]);
    });

    it("should still play when the aim is the player's own point", () => {
      playShadowShotRelease(fx, "self", me, me);
      expect(fake.made.some((m) => m.kind === "particles")).toBe(true);
    });
  });

  describe("impact (req 21)", () => {
    const at = { x: 260, y: 380 };

    it("should land at bow height, and leave nothing once it has played out", () => {
      playShadowShotImpact(fx, "s1", at);
      const puff = fake.made.find((m) => m.kind === "particles")!;
      expect(puff.calls.setPosition).toBeDefined();
      // the bolt's gloom fades out over the landing
      expect(lights.added).toHaveLength(1);
      fake.timers[0].fire();
      expect(fake.live()).toEqual([]);
      expect(lights.alive()).toEqual([]);
    });
  });
});
