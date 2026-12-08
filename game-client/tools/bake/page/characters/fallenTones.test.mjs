import { describe, it, expect } from "vitest";
import { BARROW } from "../../../../src/utils/theme";
import { FALLEN_TONES, fallenTones } from "./fallenTones.js";
import { FAMILY_BASE, toneOf } from "./variantTones.js";

// palette.js's mix and shade, over BARROW, without the browser-only "/theme.js" import
const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const shade = (c, v) => rgb(c).map((x) => x * v);
const tone = (recipe) => toneOf(mix, shade, recipe);

/** HSL saturation, 0..1. */
function saturation(c) {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}
const luma = (c) => rgb(c).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

const soldier = FALLEN_TONES.fallen_soldier.tones;
const ghoul = FALLEN_TONES.fallen_ghoul.tones;

describe("the Barrens' fallen re-tints (FS-94CK3 §D R21, D4)", () => {
  it("resolves each to colours, and refuses an unknown one", () => {
    for (const id of Object.keys(FALLEN_TONES)) for (const c of Object.values(fallenTones(toneOf, mix, shade, id))) expect(c).toHaveLength(3);
    expect(() => fallenTones(toneOf, mix, shade, "fallen_king")).toThrow(/no fallen soldier/);
  });
});
