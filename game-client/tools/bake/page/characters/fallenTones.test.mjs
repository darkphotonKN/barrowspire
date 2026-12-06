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
  it("re-tint the zombie and the ghoul, painting only the tones their builders know", () => {
    expect(FALLEN_TONES.fallen_soldier.model).toBe("zombie");
    expect(FALLEN_TONES.fallen_ghoul.model).toBe("ghoul");
    // forlorn.js's corpse tones; fabrics.js retonedFabrics' bone and rag
    for (const key of Object.keys(soldier)) expect(["rot", "bruise", "moss", "earth", "shroud", "hairDead"]).toContain(key);
    expect(Object.keys(ghoul).sort()).toEqual(["bone", "rag"]);
  });

  it("mix only existing BARROW tokens (ADR-0013)", () => {
    for (const r of [...Object.values(soldier), ...Object.values(ghoul)]) {
      expect(BARROW, r.base).toHaveProperty(r.base);
      for (const [token, t] of r.steps ?? []) {
        expect(BARROW, token).toHaveProperty(token);
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThanOrEqual(1);
      }
      expect(r.shade ?? 1).toBeGreaterThan(0);
      expect(r.shade ?? 1).toBeLessThanOrEqual(1);
    }
  });

  it("give the soldier ash-grey rot and a rust-brown shroud: the rot near grey, the shroud warm", () => {
    expect(saturation(tone(soldier.rot))).toBeLessThan(0.12);
    const [r, , b] = tone(soldier.shroud);
    expect(r).toBeGreaterThan(b * 1.5);
    expect(luma(tone(soldier.shroud))).toBeLessThan(luma(tone(soldier.rot)));
  });

  it("give the ghoul ash-grey bone and rags near black, a rust cast in them", () => {
    expect(saturation(tone(ghoul.bone))).toBeLessThan(0.12);
    // greyer than the ghoul's own old bone, and set apart from it at 1x
    expect(saturation(tone(ghoul.bone))).toBeLessThan(saturation(tone(FAMILY_BASE.ghoul.bone)));
    expect(distance(tone(ghoul.bone), tone(FAMILY_BASE.ghoul.bone))).toBeGreaterThan(25);
    const rag = tone(ghoul.rag);
    expect(luma(rag)).toBeLessThan(luma(tone(FAMILY_BASE.ghoul.rag)));
    expect(rag[0]).toBeGreaterThan(rag[2]);
  });

  it("resolves each to colours, and refuses an unknown one", () => {
    for (const id of Object.keys(FALLEN_TONES)) for (const c of Object.values(fallenTones(toneOf, mix, shade, id))) expect(c).toHaveLength(3);
    expect(() => fallenTones(toneOf, mix, shade, "fallen_king")).toThrow(/no fallen soldier/);
  });
});
