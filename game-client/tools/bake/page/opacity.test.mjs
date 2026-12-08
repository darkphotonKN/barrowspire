import { describe, it, expect } from "vitest";
import { applyOpacity } from "./opacity.js";

/** One straight-RGBA pixel per entry. */
const px = (...pixels) => new Uint8ClampedArray(pixels.flat());

describe("applyOpacity (a translucent creature's baked alpha, FS-3QHQZ §C R29)", () => {
  it("scales a covered pixel's alpha by the opacity pass's value there", () => {
    const out = applyOpacity(px([200, 210, 220, 255]), px([153, 153, 153, 255]), { floor: 0.5 });
    expect([...out]).toEqual([200, 210, 220, 153]);
  });

  it("keeps a fully opaque part (the eyes) at full alpha", () => {
    const out = applyOpacity(px([190, 40, 30, 255]), px([255, 255, 255, 255]), { floor: 0.5 });
    expect(out[3]).toBe(255);
  });

  it("fades a part whose opacity pass is dark to nothing", () => {
    const out = applyOpacity(px([120, 120, 120, 255]), px([0, 0, 0, 255]), { floor: 0.5 });
    expect(out[3]).toBe(0);
  });

  it("gives a pixel no part covers (the ground shadow) the floor opacity", () => {
    const out = applyOpacity(px([0, 0, 0, 100]), px([0, 0, 0, 0]), { floor: 0.5 });
    expect(out[3]).toBe(50);
  });

  it("blends toward the floor at a part's anti-aliased edge", () => {
    const out = applyOpacity(px([90, 90, 90, 200]), px([255, 255, 255, 128]), { floor: 0 });
    expect(out[3]).toBe(Math.round((200 * 128) / 255));
  });

  it("never changes a colour or an empty pixel", () => {
    const full = px([10, 20, 30, 255], [0, 0, 0, 0]);
    const out = applyOpacity(full, px([100, 100, 100, 255], [200, 200, 200, 255]), { floor: 0.5 });
    expect([...out.slice(0, 3)]).toEqual([10, 20, 30]);
    expect([...out.slice(4)]).toEqual([0, 0, 0, 0]);
  });

  it("refuses passes of different sizes", () => {
    expect(() => applyOpacity(px([0, 0, 0, 0]), px([0, 0, 0, 0], [0, 0, 0, 0]))).toThrow();
  });
});
