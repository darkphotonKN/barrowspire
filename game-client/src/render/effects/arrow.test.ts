import { beforeEach, describe, expect, it } from "vitest";
import { ARROW_FLIGHT, playArrowImpact, playArrowRelease } from "./arrow";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { EffectsRuntime } from "./runtime";

describe("archer arrow (FS-KYPQ9 §F)", () => {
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

  describe("release (§F.1)", () => {
    it("should light nothing and leave nothing after its shimmer", () => {
      playArrowRelease(fx, "self", me, target);
      expect(lights.added).toEqual([]);
      fake.timers[0].fire();
      expect(fake.live()).toEqual([]);
    });

    it("should still play when the aim is the player's own point", () => {
      playArrowRelease(fx, "self", me, me);
      expect(fake.made.some((m) => m.kind === "image")).toBe(true);
    });
  });

  describe("flight (§F.2)", () => {
    it("should stamp no light while its trail streams", () => {
      const played = fx.play("a1", ARROW_FLIGHT.trail, me, {
        direction: { x: 0, y: 1 },
      });
      played?.moveTo({ x: 200, y: 260 });
      expect(lights.added).toEqual([]);
    });
  });

  describe("impact (§F.3)", () => {
    const at = { x: 260, y: 380 };

    it("should light nothing, draw no sprite and leave nothing after its puff", () => {
      playArrowImpact(fx, "a1", at);
      expect(lights.added).toEqual([]);
      expect(fake.made.map((m) => m.kind)).toEqual(["particles"]);
      fake.timers[0].fire();
      expect(fake.live()).toEqual([]);
    });
  });
});
