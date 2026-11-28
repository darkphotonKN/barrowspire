import { describe, it, expect } from "vitest";
import { decodePng, encodePng } from "./png.mjs";

/** A small RGBA image with every row different, so each PNG filter gets used. */
function sample(width, height) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 37 + Math.floor(i / 7) * 11) & 0xff;
  return rgba;
}

describe("decodePng", () => {
  it.each([false, true])("reads back exactly what encodePng wrote (fast: %s)", (fast) => {
    const rgba = sample(13, 9);
    const img = decodePng(encodePng(13, 9, rgba, { fast }));
    expect(img.width).toBe(13);
    expect(img.height).toBe(9);
    expect(Buffer.compare(img.rgba, rgba)).toBe(0);
  });

  it("refuses a file that is not a PNG", () => {
    expect(() => decodePng(Buffer.from("not a png at all"))).toThrow();
  });

  it.each([false, true])("reads back a one-channel image (8-bit greyscale) exactly, as one byte a pixel (fast: %s)", (fast) => {
    const grey = sample(13, 9).subarray(0, 13 * 9);
    const png = encodePng(13, 9, grey, { fast, channels: 1 });
    // colour type 0: greyscale, one channel
    expect(png[25]).toBe(0);
    const img = decodePng(png);
    expect([img.width, img.height, img.channels]).toEqual([13, 9, 1]);
    expect(Buffer.compare(img.rgba, grey)).toBe(0);
  });
});
