import { describe, expect, it } from "vitest";
import { shippedManifest } from "@/render/art/artLoader.standin";
import golden from "./tombs.golden.json";
import { planGoldenDressing } from "./sandsDressing";
import { TOMB_DRESSING, TOMB_FIELDS, TOMB_KIT, isTombMasonry, planTombGlints, planTombKeepOuts } from "./tombDressing";

// FS-RSRDG §E R33–R34, §B R17: the tombs' keep-outs by kind and their golden dressing

const rect = (x: number, y: number, width: number, height: number, dressing?: string) => ({ x, y, width, height, dressing });

describe("the tombs' golden dressing (FS-RSRDG §B R17, §E R33)", () => {
  it("should read each tomb level's dressing from tombs.golden.json, keyed by its field id", () => {
    expect([...TOMB_FIELDS].sort()).toEqual(Object.keys(golden).sort());
    for (const field of TOMB_FIELDS)
      expect(TOMB_DRESSING[field].map(({ at, look }) => ({ x: at.x, y: at.y, look })), field).toEqual(golden[field].dressing);
  });

  it("should draw every look the golden lays at its point: gold, urns, glyph panels, open sarcophagi", () => {
    const looks = new Set(TOMB_FIELDS.flatMap((field) => TOMB_DRESSING[field].map((d) => d.look)));
    for (const look of looks) expect(Object.hasOwn(TOMB_KIT.dressing, look), look).toBe(true);
    const pieces = planGoldenDressing({ entries: TOMB_DRESSING.tomb_veiled_queen, sheets: TOMB_KIT.dressing }, 3);
    expect(pieces).toHaveLength(TOMB_DRESSING.tomb_veiled_queen.length);
    const open = pieces.find((p) => p.sheet === "sarcophagus");
    expect(open?.animation).toBe("open");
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

  it("should stand each prop kind's piece on its rect's middle, the brazier lit as a fixed light (radius 200, amber, flicker 0.6)", () => {
    const { props, rest } = planTombKeepOuts(
      [rect(0, 0, 40, 40, "brazier"), rect(100, 100, 120, 50, "sarcophagus"), rect(300, 0, 30, 60, "canopic"), rect(400, 0, 140, 140, "rubble"), rect(0, 500, 40, 400, "wall")],
      TOMB_KIT,
    );
    expect(rest).toEqual([]);
    expect(props.map((p) => [p.kind, p.sheet, p.at])).toEqual([
      ["brazier", "brazier", { x: 20, y: 20 }],
      ["sarcophagus", "sarcophagus", { x: 160, y: 125 }],
      ["canopic", "tomb_canopic", { x: 315, y: 30 }],
      ["rubble", "tomb_rubble", { x: 470, y: 70 }],
    ]);
    expect(props[0].light).toMatchObject({ radius: 200, color: "amber", flicker: 0.6 });
    expect(props.slice(1).every((p) => p.light === undefined)).toBe(true);
    // a dressing sarcophagus is drawn shut and never moves (§E R35)
    expect(props[1].animation).toBe("shut");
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
