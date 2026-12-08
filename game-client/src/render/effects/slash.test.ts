import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { EffectsRuntime } from "./runtime";
import { playSlash } from "./slash";

describe("warrior slash (FS-KYPQ9 §D.1)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const me = { x: 200, y: 200 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  it("should lay the steel smear on a world plane, and leave nothing once it fades", () => {
    playSlash(fx, "self", me, { x: 200, y: 260 });
    expect(fake.made.find((m) => m.kind === "image")).toBeDefined();
    expect(fake.made.filter((m) => m.kind === "container")).toHaveLength(2);
    expect(fake.tweens).toHaveLength(1);
    (fake.tweens[0].config.onComplete as (() => void) | undefined)?.();
    fake.timers[0].fire();
    expect(fake.live()).toEqual([]);
  });

  it("should light nothing once it ends", () => {
    playSlash(fx, "self", me, { x: 260, y: 200 });
    expect(lights.added).toEqual([]);
    fake.timers[0].fire();
    expect(fake.live()).toEqual([]);
  });
});
