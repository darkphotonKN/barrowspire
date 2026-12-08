import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { playEscape } from "./escape";
import { EffectsRuntime } from "./runtime";

describe("escape (FS-KYPQ9 §G.3)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const at = { x: 300, y: 420 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  it("should light a short-lived pool, removed when its fade ends", () => {
    playEscape(fx, "p2", at);
    expect(lights.added).toHaveLength(1);
    expect(fake.timers.map((t) => t.delay)).toHaveLength(1);

    fake.timers[0].fire();
    expect(lights.alive()).toEqual([]);
    expect(fake.live()).toEqual([]);
    expect(fx.playing()).toBe(0);
  });

  it("should end with its owner when the owner is released", () => {
    playEscape(fx, "p2", at);
    fx.release("p2");
    expect(lights.alive()).toEqual([]);
    expect(fake.live()).toEqual([]);
  });
});
