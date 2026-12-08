import { describe, expect, it } from "vitest";
import { palette } from "./canvasPalette";
import { BARROW_HEX } from "./theme";

// FS-PQ2TW §Change: fire runs a temperature ramp, hottest first, around `ember`. For fire effects
// only; amber stays the interactable channel (design guideline, "Gameplay accent").

const RAMP = ["fireCore", "fireHot", "ember", "fireDeep"] as const;

// The guideline's rule (Part I, "Fire's ramp is for fire effects only"): fire never marks an
// interactable, which stays amber. Fire effects read the ramp's tokens by name in their own typed
// records (`CARD_ASH.tint`), as every effect reads its tokens; nothing else does.
describe("fire marks no interactable (design guideline, FS-PQ2TW)", () => {
  /** The palette's interactable channel: what the player can do something with, and its markers. */
  const INTERACTABLE = [
    "interactable",
    "interactableBright",
    "switchOn",
    "escapeGlow",
    "stairsNosing",
    "markerFunction",
    "markerGate",
  ] as const;
  /** The ramp's own tokens: `ember` is older and shared, the three others are fire's alone. */
  const FIRE_ONLY = ["fireCore", "fireHot", "fireDeep"] as const;

  /** Every colour the canvas palette holds, by its path. */
  const colours = (node: unknown, path = "palette"): [string, unknown][] =>
    node !== null && typeof node === "object"
      ? Object.entries(node).flatMap(([k, v]) => colours(v, `${path}.${k}`))
      : [[path, node]];

  it("should keep the interactable channel off fire's ramp, on amber", () => {
    for (const key of INTERACTABLE) {
      expect(RAMP.map((r) => BARROW_HEX[r]), key).not.toContain(palette[key]);
      expect([BARROW_HEX.amber, BARROW_HEX.amberBright], key).toContain(palette[key]);
    }
  });

  it("should hold no fire-only colour in the canvas palette every marker draws from", () => {
    const fire: number[] = FIRE_ONLY.map((key) => BARROW_HEX[key]);
    expect(colours(palette).filter(([, v]) => fire.includes(v as number)).map(([path]) => path)).toEqual([]);
  });
});

// FS-8RZ51 §Change: A lit node glows in its own colour (L6; ADR-0089, ADR-0013): a lit tree
// picture wears one of ten hues by what its node gives, none of them amber or one of fire's own.
describe("the passive tree's hues (FS-8RZ51 L6)", () => {
  it("should never be amber, arcane green or one of fire's own tokens", () => {
    const forbidden = (["amber", "amberBright", "arcane", "arcaneDeep", "fireCore", "fireHot", "fireDeep"] as const).map((k) => BARROW_HEX[k]);
    for (const [hue, value] of Object.entries(palette.treeHue)) expect(forbidden, hue).not.toContain(value);
  });

  it("should give each hue a colour of its own", () => {
    const values = Object.values(palette.treeHue);
    expect(new Set(values).size).toBe(values.length);
  });
});
