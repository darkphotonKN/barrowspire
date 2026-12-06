import { describe, expect, it } from "vitest";
import golden from "./ashmarSands.golden.json";
import { MIST_DEPTH } from "@/render/effects/mist";
import { WORLD_DEPTH } from "@/render/iso/shapes";
import { SANDS_DRESSING, UNDERFOOT_DEPTH, planGoldenDressing, type GoldenDressingLook } from "./sandsDressing";

const LOOK: GoldenDressingLook = {
  entries: SANDS_DRESSING,
  sheets: {
    dune: { sheet: "desert_dune", flat: true },
    dune_ripple: { sheet: "desert_dune_ripple", flat: true },
    bones: { sheet: "desert_bones", flat: false },
    scrub: { sheet: "desert_scrub", flat: false },
    reeds: { sheet: "desert_reeds", flat: false },
  },
};

describe("the Sands' golden dressing (FS-RSRDG §A R9, §E R32)", () => {
  it("should read every dressing entry of the golden, at its point, by its look", () => {
    expect(SANDS_DRESSING).toHaveLength(golden.dressing.length);
    expect(SANDS_DRESSING.map(({ at, look }) => ({ x: at.x, y: at.y, look }))).toEqual(golden.dressing);
  });

  it("should plant each entry's sheet at its point, dunes and ripples flat under bodies, the rest standing low", () => {
    const pieces = planGoldenDressing(LOOK, 7);
    expect(pieces).toHaveLength(SANDS_DRESSING.length);
    pieces.forEach((piece, i) => {
      const { at, look } = SANDS_DRESSING[i];
      expect(piece.at).toEqual(at);
      expect(piece.sheet).toBe(LOOK.sheets[look].sheet);
      expect(piece.flat).toBe(look === "dune" || look === "dune_ripple");
      expect(piece.tall).toBe(false);
    });
  });

  it("should lie flat pieces over the ground, under the heat shimmer and everything standing", () => {
    expect(UNDERFOOT_DEPTH).toBeGreaterThan(-1);
    expect(UNDERFOOT_DEPTH).toBeLessThan(MIST_DEPTH);
    expect(UNDERFOOT_DEPTH).toBeLessThan(WORLD_DEPTH);
  });

  it("should plant nothing for a look with no sheet, nor for one the table's object answers to", () => {
    const look: GoldenDressingLook = {
      entries: [
        { at: { x: 10, y: 20 }, look: "dune" },
        { at: { x: 30, y: 40 }, look: "sandstorm" },
        { at: { x: 50, y: 60 }, look: "constructor" },
      ],
      sheets: { dune: LOOK.sheets.dune },
    };
    expect(planGoldenDressing(look, 7).map((p) => p.sheet)).toEqual(["desert_dune"]);
    expect(planGoldenDressing({ entries: [], sheets: LOOK.sheets }, 7)).toEqual([]);
  });

  it("should give two clients the same pieces", () => {
    expect(planGoldenDressing(LOOK, 7)).toEqual(planGoldenDressing(LOOK, 7));
  });
});
