import { describe, it, expect } from "vitest";
import { PALETTE_SIZE, quantize } from "./quantize.mjs";

/** A head-like page: clear ground, a soft edge, and a smooth shaded disc of many tones. */
function page(w, h) {
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - w / 2, y - h / 2) / (w / 2);
      if (r > 1) continue;
      const o = (y * w + x) * 4;
      px[o] = 60 + x * 2;
      px[o + 1] = 40 + y * 2;
      px[o + 2] = 30 + ((x + y) >> 1);
      px[o + 3] = r > 0.9 ? Math.round(255 * (1 - r) * 10) || 1 : 255;
    }
  return px;
}

describe("quantize (a head page to 256 colours)", () => {
  const px = page(64, 64);
  const q = quantize(px);

  it("keeps to 256 entries, the clear pixel first, and reads each pixel out of its entry", () => {
    expect(q.palette.length).toBeLessThanOrEqual(PALETTE_SIZE);
    expect(q.palette[0]).toEqual([0, 0, 0, 0]);
    for (let p = 0; p < q.indices.length; p++) expect([...q.rgba.subarray(p * 4, p * 4 + 4)]).toEqual(q.palette[q.indices[p]]);
  });

  it("is lossy on colour but exact on coverage: clear stays clear, opaque stays opaque, an edge stays see-through", () => {
    const kind = (a) => (a === 0 ? 0 : a === 255 ? 2 : 1);
    for (let o = 0; o < px.length; o += 4) expect(kind(q.rgba[o + 3])).toBe(kind(px[o + 3]));
  });

  it("lands every colour near its own: a small mean error", () => {
    let err = 0;
    let n = 0;
    for (let o = 0; o < px.length; o += 4)
      if (px[o + 3]) {
        n++;
        for (let c = 0; c < 3; c++) err += Math.abs(px[o + c] - q.rgba[o + c]);
      }
    expect(err / n / 3).toBeLessThan(6);
  });

  it("is deterministic, and keeps a page of few colours exactly", () => {
    expect(Buffer.compare(quantize(px).rgba, q.rgba)).toBe(0);
    const few = Buffer.from([0, 0, 0, 0, 10, 20, 30, 255, 40, 50, 60, 120, 10, 20, 30, 255]);
    expect(Buffer.compare(quantize(few).rgba, few)).toBe(0);
  });

  it("keeps a small saturated cluster in its own colour among many dull tones: an Erfanthan's oxblood iris on a page of skin and hair (FS-4X983 P3)", () => {
    // a page of many warm-grey skin and hair tones, far more than 256, and a few px of a muted oxblood
    // at two lit levels, as an iris is on a head page
    const w = 96;
    const h = 96;
    const dull = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        // a seeded spread of warm greys, dark to light, each channel a little off the others
        const hsh = (k) => (((x * 73856093) ^ (y * 19349663) ^ (k * 83492791)) >>> 0) % 25;
        const v = 20 + ((x * 7 + y * 11) % 210);
        dull[o] = v + hsh(1) - 8;
        dull[o + 1] = v + hsh(2) - 12;
        dull[o + 2] = v + hsh(3) - 14;
        dull[o + 3] = 255;
      }
    const iris = [
      [72, 26, 24],
      [88, 32, 30],
    ];
    const at = [];
    for (let k = 0; k < 6; k++) {
      const o = ((10 + k * 13) * w + 40 + k) * 4;
      iris[k % 2].forEach((v, c) => (dull[o + c] = v));
      at.push(o);
    }
    const out = quantize(dull).rgba;
    for (const o of at) {
      const [r, g, b] = out.subarray(o, o + 3);
      // still red: red well over green and blue, and near its own tone
      expect(r - Math.max(g, b), `${r},${g},${b}`).toBeGreaterThan(40);
      expect(Math.abs(r - dull[o]) + Math.abs(g - dull[o + 1]) + Math.abs(b - dull[o + 2])).toBeLessThan(30);
    }
  });
});
