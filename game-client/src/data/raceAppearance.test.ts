import { describe, expect, it } from "vitest";
import { BARROW } from "@/utils/theme";
import {
  BODY_BASE_SKIN,
  RACE_APPEARANCE,
  RACE_IDS,
  SHADE_STEP,
  type Tone,
  headBaseTones,
  lightness,
  toneFor,
} from "./raceAppearance";

/** Every token name a tone is made of; throws on anything that is not a token, mix or shade. */
function tokensOf(tone: Tone): string[] {
  if (typeof tone === "string") return [tone];
  if (tone[0] === "mix" && tone.length === 4 && typeof tone[3] === "number")
    return [...tokensOf(tone[1]), ...tokensOf(tone[2])];
  if (tone[0] === "shade" && tone.length === 3 && typeof tone[2] === "number")
    return tokensOf(tone[1]);
  throw new Error(`not a tone: ${JSON.stringify(tone)}`);
}

const everyTone = RACE_IDS.flatMap((race) =>
  [
    ...RACE_APPEARANCE[race].skinShades,
    ...RACE_APPEARANCE[race].hairColours,
  ].flatMap((e) => [toneFor(e, "male"), toneFor(e, "female")]),
);

describe("the per-race appearance table (FS-4X983 R16, R39, R40)", () => {
  it("makes every tone of BARROW tokens, mixed and shaded, and nothing else (ADR-0013)", () => {
    for (const tone of everyTone)
      for (const token of tokensOf(tone))
        expect(Object.keys(BARROW), JSON.stringify(tone)).toContain(token);
  });

  it("spreads each race's three skin shades to a visible step: sorted by lightness, neighbours at least 12 L* apart (R39a)", () => {
    for (const race of RACE_IDS) {
      const ls = RACE_APPEARANCE[race].skinShades
        .map((s) => lightness(toneFor(s, "male")))
        .sort((a, b) => a - b);
      expect(ls[1] - ls[0], race).toBeGreaterThanOrEqual(SHADE_STEP);
      expect(ls[2] - ls[1], race).toBeGreaterThanOrEqual(SHADE_STEP);
    }
  });
});

describe("the baked base tones (FS-4X983 R10)", () => {
  it("bakes each race's heads at its lightest skin shade and lightest hair colour", () => {
    for (const race of RACE_IDS)
      for (const gender of ["male", "female"] as const) {
        const { skin, hair } = headBaseTones(race, gender);
        const r = RACE_APPEARANCE[race];
        for (const s of r.skinShades)
          expect(lightness(skin), race).toBeGreaterThanOrEqual(
            lightness(toneFor(s, gender)),
          );
        for (const c of r.hairColours)
          expect(lightness(hair), race).toBeGreaterThanOrEqual(
            lightness(toneFor(c, gender)),
          );
      }
    expect(headBaseTones("human", "male").skin).toBe(
      RACE_APPEARANCE.human.skinShades[0].tone,
    );
    expect(headBaseTones("erfanthan", "female").hair).toBe(
      RACE_APPEARANCE.erfanthan.hairColours[0].tone,
    );
  });

  it("bakes every body sheet's skin at the lightest shade of all four races", () => {
    for (const race of RACE_IDS)
      expect(lightness(BODY_BASE_SKIN)).toBeGreaterThanOrEqual(
        lightness(headBaseTones(race, "male").skin),
      );
    expect(BODY_BASE_SKIN).toBe(RACE_APPEARANCE.dusk_elf.skinShades[0].tone);
  });
});
