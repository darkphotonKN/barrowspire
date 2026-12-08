import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { playCharge } from "./charge";
import { EffectsRuntime } from "./runtime";

type EmitterConfig = {
  lifespan: number;
  emitting: boolean;
};

describe("warrior charge (FS-KYPQ9 §D.2)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const start = { x: 200, y: 200 };
  const target = { x: 360, y: 200 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  const emitters = () => fake.made.filter((m) => m.kind === "particles");
  const configOf = (e: { args: unknown[] }) => e.args[3] as EmitterConfig;
  const drag = () => emitters().find((e) => configOf(e).emitting)!;

  it("should follow the drawn position, not predict where the charge lands", () => {
    const charge = playCharge(fx, "self", start, target);
    const source = drag().calls.startFollow?.[0] as { x: number; y: number };
    const s0 = { x: source.x, y: source.y };

    const mid = { x: 260, y: 200 };
    charge.follow(mid);

    expect(s0).not.toEqual({ x: source.x, y: source.y });
  });

  it("should stop kicking dust once the charge is over and let the motes settle", () => {
    const charge = playCharge(fx, "self", start, target);
    charge.end();
    const d = drag() as unknown as { destroyed: boolean };
    expect(fx.playing("self")).toBe(1); // the burst at the start still settling
    expect(d.destroyed).toBe(false); // the dust already kicked lives out its life
    for (const t of fake.timers) t.fire();
    expect(fake.live()).toEqual([]);
    expect(fx.playing()).toBe(0);
  });

  it("should be harmless to follow or end after a reset cut it", () => {
    const charge = playCharge(fx, "self", start, target);
    fx.clearAll();
    expect(() => {
      charge.follow({ x: 300, y: 200 });
      charge.end();
    }).not.toThrow();
    expect(fake.live()).toEqual([]);
  });
});
