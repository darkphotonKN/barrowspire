// Ground tiles (FS-2325V §B.4): ground.js, its materials sampled as the bake samples them.

import { describe, it, expect, vi } from "vitest";

// the theme (BARROW) is served to the bake page only: every token a mid grey
vi.mock("./palette.js", () => {
  const rgb = (c) => (typeof c === "string" ? [128, 128, 128] : c);
  return {
    mix: (a, b, t) => rgb(a).map((x, k) => x + (rgb(b)[k] - x) * t),
    shade: (c, v) => rgb(c).map((x) => x * v),
  };
});

const { tombFlagTone } = await import("./ground.js");

// FS-RSRDG §Change: Owner review 2026-12-06 OR11: each course is one flag a tile long, so the
// fixed layout gives a tile two flag tones, the same on every tile; the seed must carry the rest
describe("the tombs' floor flags", () => {
  /** A ground variant's seed, as ground.js `sampler` makes it. */
  const seeds = Array.from({ length: 200 }, (_, v) => 1000 + v * 101);
  const tones = (r) => seeds.map((s) => tombFlagTone(r, 0, s));
  const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;

  it("swings a flag's tone with its tile's seed, so tiles of one floor are a shade apart", () => {
    for (const r of [0, 1]) {
      const t = tones(r);
      expect(Math.max(...t) - Math.min(...t), `row ${r}`).toBeGreaterThan(0.12);
    }
  });

  it("weights the seed over the fixed layout, which sets a flag apart from its course's neighbour by less", () => {
    const swing = Math.max(...tones(0)) - Math.min(...tones(0));
    expect(Math.abs(mean(tones(0)) - mean(tones(1)))).toBeLessThan(swing / 2);
  });

  it("keeps every flag a dressed limestone's tone, never blown out or sunk", () => {
    for (const r of [0, 1]) for (const t of tones(r)) expect(t > 0.7 && t < 0.98, String(t)).toBe(true);
  });
});
