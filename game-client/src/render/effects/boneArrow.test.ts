import { beforeEach, describe, expect, it } from "vitest";
import { ARROW_FLIGHT } from "./arrow";
import { BONE_ARROW_FLIGHT } from "./boneArrow";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { FIREBALL_FLIGHT } from "./fireball";
import { projectileFlightOf } from "./flights";
import { ProjectileFlights, type Sighting } from "./projectile";
import { EffectsRuntime } from "./runtime";
import { SHADOW_SHOT_FLIGHT } from "./shadowShot";

const boneArrow = (id: string): Sighting => ({
  entity_id: id,
  projectile_type: "bone_arrow",
  position: { x: 100, y: 100 },
  velocity: { vx: 0, vy: 420 },
});

describe("bone arrow (FS-B4SG9 §D R22)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  let flights: ProjectileFlights;

  const bodies = () =>
    fake.made.filter(
      (m) => m.kind === "image" && m.args[3] === "fx_arrow/idle/0/0",
    );

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
    flights = new ProjectileFlights(fake.scene, fakeArt, fx, projectileFlightOf, {
      warn: () => {},
    });
  });

  describe("its own flight", () => {
    it("should fly a bone_arrow as its own flight: not the fireball fallback, not a player's shot", () => {
      const flight = projectileFlightOf("bone_arrow");
      expect(flight).toBe(BONE_ARROW_FLIGHT);
      expect(flight).not.toBe(FIREBALL_FLIGHT);
      expect(flight).not.toBe(ARROW_FLIGHT);
      expect(flight).not.toBe(SHADOW_SHOT_FLIGHT);
    });

    it("should trail its own stream, never the party arrow's or the Shadow Shot's", () => {
      expect(BONE_ARROW_FLIGHT.trail).toBe("boneArrowTrail");
      expect(BONE_ARROW_FLIGHT.trail).not.toBe(ARROW_FLIGHT.trail);
      expect(BONE_ARROW_FLIGHT.trail).not.toBe(SHADOW_SHOT_FLIGHT.trail);
    });
  });

  describe("the hostile channel", () => {
    it("should leave a party arrow's body in its own baked colours", () => {
      flights.sync([{ ...boneArrow("a1"), projectile_type: "arrow" }]);
      const [body] = bodies();
      expect(body.calls.setTint).toBeUndefined();
    });
  });

  describe("flown where the server puts it", () => {
    it("should light nothing while it flies", () => {
      flights.sync([boneArrow("b1")]);
      expect(lights.added).toEqual([]);
    });

    it("should end where the server removes it, leaving nothing of its own", () => {
      flights.sync([boneArrow("b1")]);
      const [body] = bodies();
      flights.sync([{ ...boneArrow("b1"), position: { x: 100, y: 160 } }]);

      flights.sync([]);
      expect(body.destroyed).toBe(true);
      expect(flights.tracked()).toBe(0);
      expect(lights.added).toEqual([]);
    });
  });
});
