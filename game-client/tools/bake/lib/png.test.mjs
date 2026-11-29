import { describe, it, expect } from "vitest";
import { decodePng, encodeIndexedPng, encodePng } from "./png.mjs";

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

  it("reads an indexed image (a quantized head page) back out to RGBA through its palette and its alphas", () => {
    const palette = [[0, 0, 0, 0], [200, 100, 50, 128], [10, 20, 30, 255], [250, 240, 230, 255]];
    const indices = Buffer.from(Array.from({ length: 13 * 9 }, (_, i) => (i * 7) % 4));
    const png = encodeIndexedPng(13, 9, indices, palette);
    // colour type 3: indexed
    expect(png[25]).toBe(3);
    const img = decodePng(png);
    expect([img.width, img.height, img.channels]).toEqual([13, 9, 4]);
    expect([...img.rgba.subarray(4, 8)]).toEqual(palette[indices[1]]);
    for (let p = 0; p < indices.length; p++) expect([...img.rgba.subarray(p * 4, p * 4 + 4)]).toEqual(palette[indices[p]]);
  });
});
