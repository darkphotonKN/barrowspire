import { describe, expect, it } from "vitest";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { TOMB_DRESSING, TOMB_FIELDS, TOMB_KIT, isTombMasonry, planTombGlints, planTombKeepOuts } from "./tombDressing";

// FS-RSRDG §E R33–R34, §B R17: the tombs' keep-outs by kind and their golden dressing

const rect = (x: number, y: number, width: number, height: number, dressing?: string) => ({ x, y, width, height, dressing });

describe("the tombs' golden dressing (FS-RSRDG §B R17, §E R33)", () => {
  it("should draw every look the golden lays at its point: gold, urns, glyph panels, open sarcophagi", () => {
    const looks = new Set(TOMB_FIELDS.flatMap((field) => TOMB_DRESSING[field].map((d) => d.look)));
    for (const look of looks) expect(Object.hasOwn(TOMB_KIT.dressing, look), look).toBe(true);
  });

  it("should glint each gold heap above the light-map, and nothing else", () => {
    const entries = [
      { at: { x: 10, y: 20 }, look: "gold" },
      { at: { x: 30, y: 40 }, look: "urn" },
      { at: { x: 50, y: 60 }, look: "gold" },
    ];
    expect(planTombGlints(entries, TOMB_KIT)).toEqual([
      { x: 10, y: 20 },
      { x: 50, y: 60 },
    ]);
  });

  it("should name only sheets the shipped manifest has", () => {
    const sheets = shippedManifest().sheets;
    const named = [...Object.values(TOMB_KIT.props), ...Object.values(TOMB_KIT.dressing)];
    for (const { sheet, animation } of named) {
      expect(sheets[sheet], sheet).toBeDefined();
      if (animation) expect(sheets[sheet].animations, sheet).toHaveProperty(animation);
    }
  });
});

describe("a tomb's keep-outs by kind (FS-RSRDG §E R33, R34)", () => {
  it("should cut a `wall` or a keep-out with no kind as masonry, and nothing else", () => {
    expect(isTombMasonry("wall")).toBe(true);
    expect(isTombMasonry(undefined)).toBe(true);
    for (const kind of ["brazier", "sarcophagus", "canopic", "rubble", "outcrop", "constructor"]) expect(isTombMasonry(kind), kind).toBe(false);
  });

  it("should hand back a kind the tomb does not know, for its stand-in, and never throw", () => {
    const odd = [rect(0, 0, 50, 50, "statue"), rect(0, 0, 50, 50, "toString")];
    expect(planTombKeepOuts(odd, TOMB_KIT)).toEqual({ props: [], rest: odd });
  });

  it("should give two clients the same pieces", () => {
    const keepOuts = [rect(0, 0, 140, 140, "rubble"), rect(300, 0, 30, 60, "canopic")];
    expect(planTombKeepOuts(keepOuts, TOMB_KIT)).toEqual(planTombKeepOuts(keepOuts, TOMB_KIT));
  });
});
