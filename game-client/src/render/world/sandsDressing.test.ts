import { describe, expect, it } from "vitest";
import { planGoldenDressing, type GoldenDressingLook } from "./sandsDressing";

const LOOK: GoldenDressingLook = {
  entries: [],
  sheets: {
    dune: { sheet: "desert_dune", flat: true },
    dune_ripple: { sheet: "desert_dune_ripple", flat: true },
    bones: { sheet: "desert_bones", flat: false },
    scrub: { sheet: "desert_scrub", flat: false },
    reeds: { sheet: "desert_reeds", flat: false },
  },
};

describe("the Sands' golden dressing (FS-RSRDG §A R9, §E R32)", () => {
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
    const look: GoldenDressingLook = {
      ...LOOK,
      entries: [
        { at: { x: 10, y: 20 }, look: "dune" },
        { at: { x: 30, y: 40 }, look: "bones" },
      ],
    };
    expect(planGoldenDressing(look, 7)).toEqual(planGoldenDressing(look, 7));
  });
});
