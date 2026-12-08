import { beforeEach, describe, expect, it } from "vitest";
import { fakeArt, fakeLights, fakeScene } from "./fakeScene";
import { EntranceMarker } from "./entrance";
import { EffectsRuntime } from "./runtime";

describe("entrance marker (FS-KYPQ9 §H.1)", () => {
  let fake: ReturnType<typeof fakeScene>;
  let fx: EffectsRuntime;
  const threshold = { x: 640, y: 905 };

  beforeEach(() => {
    fake = fakeScene();
    fx = new EffectsRuntime(fake.scene, fakeArt, fakeLights().lights, {
      warn: () => {},
    });
  });

  it("should take the glow away on hide and bring it back on show", () => {
    const marker = new EntranceMarker(fx, "entrance:b0", threshold);
    marker.setVisible(false);
    expect(fake.live()).toEqual([]);
    expect(fake.tweens[0].stopped).toBe(true);
    marker.setVisible(false);
    expect(fx.playing("entrance:b0")).toBe(0);

    marker.setVisible(true);
    expect(fx.playing("entrance:b0")).toBe(1);
    marker.setVisible(true); // exitBuilding shows every marker: no second glow
    expect(fx.playing("entrance:b0")).toBe(1);
    expect(fake.live().filter((m) => m.kind === "image")).toHaveLength(1);
  });

  it("should go with the runtime's clearAll", () => {
    new EntranceMarker(fx, "entrance:b0", threshold);
    fx.clearAll();
    expect(fake.live()).toEqual([]);
  });
});
