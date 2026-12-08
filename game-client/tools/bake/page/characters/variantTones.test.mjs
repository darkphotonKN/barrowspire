import { describe, it, expect } from "vitest";
import { BARROW } from "../../../../src/utils/theme";
import { FAMILY_BASE, RETONES, VARIANT_TONES, toneOf, variantTones } from "./variantTones.js";

// palette.js's mix and shade, over BARROW, without the browser-only "/theme.js" import
const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const shade = (c, v) => rgb(c).map((x) => x * v);

/** WCAG relative luminance, 0..1. */
function luminance(c) {
  const [r, g, b] = rgb(c).map((v) => {
    const x = Math.min(255, Math.max(0, v)) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** HSL saturation, 0..1. */
function saturation(c) {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

/** An archetype's body tone: its family's first key, as the variant or the step-0 look paints it. */
const bodyOf = (id) => {
  const family = VARIANT_TONES[id]?.family ?? id;
  const key = Object.keys(FAMILY_BASE[family])[0];
  return toneOf(mix, shade, (VARIANT_TONES[id]?.tones ?? FAMILY_BASE[id])[key]);
};

const VARIANTS = Object.keys(VARIANT_TONES);
const recipes = [
  ...Object.values(FAMILY_BASE).flatMap((f) => Object.values(f)),
  ...Object.values(VARIANT_TONES).flatMap((v) => Object.values(v.tones)),
  ...Object.values(RETONES).flatMap((v) => Object.values(v.tones)),
];

describe("the old families' recolours (FS-C8VM7 §H R45)", () => {
  it("resolves every variant's tones to colours, and refuses an unknown one", () => {
    for (const id of VARIANTS) for (const c of Object.values(variantTones(mix, shade, id))) expect(c).toHaveLength(3);
    expect(() => variantTones(mix, shade, "goblin_king")).toThrow(/no variant/);
  });
});

/** A re-tone's body tone, or its source's: the family's first key. */
const retoneBody = (id) => {
  const family = RETONES[id]?.family ?? id;
  const key = Object.keys(FAMILY_BASE[family])[0];
  return toneOf(mix, shade, (RETONES[id]?.tones ?? FAMILY_BASE[id])[key]);
};

describe("the Ashmar Sands' and the tombs' re-tones (FS-RSRDG §F R41, R42; ADR-0117)", () => {
  const RETONED = Object.keys(RETONES);

  // the variant rule, against its source (FS-RSRDG Acceptance Criteria (art))
  it("resolves each re-tone's tones through variantTones, as a variant's", () => {
    for (const id of RETONED) for (const c of Object.values(variantTones(mix, shade, id))) expect(c).toHaveLength(3);
  });
});
