import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { EffectsRuntime, type FxArt } from "./runtime";
import { ChimneySmoke } from "./smoke";

type EmitterConfig = Record<string, unknown> & {
  frame: string[];
  emitting: boolean;
};

describe("chimney smoke (FS-KYPQ9 §A.6)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const top = { x: 700, y: 230 };
  const lift = 210;

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  const emitter = () => {
    const made = fake.made.filter((m) => m.kind === "particles");
    expect(made).toHaveLength(1);
    return { made: made[0], config: made[0].args[3] as EmitterConfig };
  };

  it("should stream smoke puffs from the chimney top, and never tween its puffs", () => {
    new ChimneySmoke(fx, "chimney:h0", top, lift);
    const { config } = emitter();
    expect(config.frame.every((f) => f.startsWith("fx_smoke/"))).toBe(true);
    expect(config.emitting).toBe(true);
    expect(config).not.toHaveProperty("yoyo");
    expect(config).not.toHaveProperty("repeat");
    expect(fake.tweens).toEqual([]);
  });

  it("should draw no light for the smoke", () => {
    new ChimneySmoke(fx, "chimney:h0", top, lift);
    expect(lights.added).toEqual([]);
  });

  it("should stop and let its puffs burn out when hidden, then come back when shown", () => {
    const smoke = new ChimneySmoke(fx, "chimney:h0", top, lift);
    smoke.setVisible(false);
    const { made } = emitter();
    expect(fx.playing("chimney:h0")).toBe(0);
    fake.timers.at(-1)!.fire();
    expect(made.destroyed).toBe(true);

    smoke.setVisible(true);
    smoke.setVisible(true);
    expect(fx.playing("chimney:h0")).toBe(1);
  });

  it("should leave no live emitter after the runtime clears (scene SHUTDOWN/DESTROY)", () => {
    new ChimneySmoke(fx, "chimney:h0", top, lift);
    const hidden = new ChimneySmoke(fx, "chimney:h1", top, lift);
    hidden.setVisible(false); // still burning out
    fx.clearAll();
    expect(fake.live()).toEqual([]);
    expect(fx.playing()).toBe(0);
  });

  it("should draw nothing without the fx_smoke sheet", () => {
    const noSmoke: FxArt = { ...fakeArt, has: (name) => name !== "fx_smoke" };
    const warned: string[] = [];
    const bare = new EffectsRuntime(fake.scene, noSmoke, lights.lights, {
      warn: (m: string) => warned.push(m),
    });
    new ChimneySmoke(bare, "chimney:h0", top, lift);
    new ChimneySmoke(bare, "chimney:h1", top, lift);
    expect(fake.made).toEqual([]);
    expect(warned).toHaveLength(1);
  });
});
