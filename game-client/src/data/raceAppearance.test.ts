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
  toneRgb,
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
  it("offers the four races, each with 3 hairstyles, 4 hair colours and 3 skin shades", () => {
    expect(RACE_IDS).toEqual(["human", "orc", "dusk_elf", "erfanthan"]);
    for (const race of RACE_IDS) {
      const r = RACE_APPEARANCE[race];
      expect(
        [r.hairstyles.length, r.hairColours.length, r.skinShades.length],
        race,
      ).toEqual([3, 4, 3]);
    }
  });

  it("keeps Human's order, the one FS-KHVYR's backfill writes, and its defaults at the backfill's picks", () => {
    const h = RACE_APPEARANCE.human;
    expect(h.hairstyles).toEqual(["cropped", "tied", "long"]);
    expect(h.hairColours.map((c) => c.slug)).toEqual([
      "flax",
      "brown",
      "dark",
      "grey",
    ]);
    expect(h.skinShades.map((s) => s.slug)).toEqual([
      "fair",
      "today",
      "weathered",
    ]);
    expect(h.defaults).toEqual({
      male: { hairstyle: 1, hairColour: 2, skinShade: 1 },
      female: { hairstyle: 2, hairColour: 2, skinShade: 1 },
    });
  });

  it("holds the picked orders and defaults of the other three races (R39, R40)", () => {
    expect(RACE_APPEARANCE.orc.hairstyles).toEqual([
      "scalp_lock",
      "dreads",
      "spiked_crest",
    ]);
    expect(RACE_APPEARANCE.dusk_elf.hairstyles).toEqual([
      "long_straight",
      "braided_crown",
      "half_up",
    ]);
    expect(RACE_APPEARANCE.erfanthan.hairstyles).toEqual([
      "close_shorn",
      "bone_beads",
      "swept_braid",
    ]);
    expect(RACE_APPEARANCE.orc.defaults.female).toEqual({
      hairstyle: 1,
      hairColour: 0,
      skinShade: 1,
    });
    expect(RACE_APPEARANCE.erfanthan.defaults.female).toEqual({
      hairstyle: 1,
      hairColour: 0,
      skinShade: 1,
    });
    expect(RACE_APPEARANCE.dusk_elf.defaults.male).toEqual({
      hairstyle: 0,
      hairColour: 0,
      skinShade: 1,
    });
  });

  it("makes every tone of BARROW tokens, mixed and shaded, and nothing else (ADR-0013)", () => {
    for (const tone of everyTone)
      for (const token of tokensOf(tone))
        expect(Object.keys(BARROW), JSON.stringify(tone)).toContain(token);
  });

  it("keeps Human's shade 1 at today's GEAR.skin and its dark at hairDark for him, raven for her (R41)", () => {
    const h = RACE_APPEARANCE.human;
    expect(toneFor(h.skinShades[1], "male")).toEqual([
      "shade",
      ["mix", "vellum", "oxbloodText", 0.45],
      0.695,
    ]);
    expect(toneFor(h.hairColours[2], "male")).toEqual([
      "mix",
      "barrowDeep",
      "pitch",
      0.35,
    ]);
    expect(toneFor(h.hairColours[2], "female")).toEqual([
      "mix",
      "pitch",
      "slate",
      0.48,
    ]);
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

  it("moves the Erfanthan's Spire-stone pale off the white: 12 L* under it and 8 over the slate-blue (R39a)", () => {
    const [white, slateBlue, , stone] =
      RACE_APPEARANCE.erfanthan.hairColours.map((c) =>
        lightness(toneFor(c, "male")),
      );
    expect(white - stone).toBeGreaterThanOrEqual(12);
    expect(stone - slateBlue).toBeGreaterThanOrEqual(8);
  });

  it("resolves a tone as the bake's palette does: a token's rgb, mixed then shaded", () => {
    expect(toneRgb("pitch")).toEqual([16, 12, 10]);
    expect(toneRgb(["shade", ["mix", "pitch", "slate", 0.5], 2])).toEqual([
      ((16 + 58) / 2) * 2,
      ((12 + 61) / 2) * 2,
      ((10 + 66) / 2) * 2,
    ]);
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
