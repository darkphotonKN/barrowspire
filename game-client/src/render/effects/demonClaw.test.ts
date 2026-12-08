import { beforeEach, describe, expect, it } from "vitest";
import { worldToScreen } from "@/render/iso/projection";
import { playDemonClaw } from "./demonClaw";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { EffectsRuntime } from "./runtime";
import { EFFECTS } from "./table";

// FS-VHGE7 §D R32 (I-VHGE7-4): a demon's fire claw, a flame swept along the swipe in its facing
// and one brief ember flash.

describe("demon fire claw (FS-VHGE7 §D R32)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let lights: ReturnType<typeof fakeLights>;
  let fx: EffectsRuntime;
  const demon = { x: 300, y: 300 };
  const east = { x: 1, y: 0 };

  beforeEach(() => {
    fake = fakeScene();
    lights = fakeLights();
    fx = new EffectsRuntime(fake.scene, fakeArt, lights.lights, {
      warn: () => {},
    });
  });

  const embers = () => fake.made.find((m) => m.kind === "particles")!;

  it("should fling its embers forward along the facing, not behind it", () => {
    playDemonClaw(fx, "boss", demon, east);
    const config = embers().args[3] as { angle: { min: number; max: number } };
    // on screen, east in the world points down-right: the embers fan about that heading
    const h = worldToScreen(east.x, east.y);
    const forward = (Math.atan2(h.y, h.x) * 180) / Math.PI;
    const mid = (config.angle.min + config.angle.max) / 2;
    expect(((mid - forward) % 360 + 360) % 360).toBeCloseTo(0);
  });

  it("should leave nothing once it ends", () => {
    playDemonClaw(fx, "boss", demon, east);
    expect(fake.timers.map((t) => t.delay)).toEqual([
      EFFECTS.demonClaw.timing.durationMs,
    ]);
    fake.timers[0].fire();
    expect(fake.live()).toEqual([]);
    expect(lights.alive()).toEqual([]);
  });

  it("should be hidden with the demon by the hide rule, light and all", () => {
    playDemonClaw(fx, "boss", demon, east);
    fx.hideWhere(() => true);
    const flame = fake.made.find((m) => m.kind === "image")!;
    expect(flame.calls.setVisible).toEqual([false]);
    expect(lights.added[0].light.hidden).toBe(true);
  });
});
