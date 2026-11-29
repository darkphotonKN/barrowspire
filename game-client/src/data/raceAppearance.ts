/**
 * The appearance each race offers (FS-4X983 §H R39, R40; §C R16): its skin shades, hair colours
 * and hairstyles, in the index order the wire carries (FS-KHVYR's `appearance`), and its defaults
 * per gender. One source, read by the client (the recolour's targets, the creator's pickers) and
 * by the bake (`tools/bake/page/characters/raceHeads.js`: the hairstyle builds and the tones each
 * layer is baked in, served by `tools/bake/lib/server.mjs`), so the two cannot drift.
 *
 * Every tone is a `BARROW` token or a blend of tokens (ADR-0013): a token's name, `["mix", a, b,
 * t]` or `["shade", c, v]`, the bake's own `mix` and `shade` (tools/bake/page/palette.js), so
 * {@link toneRgb} resolves a tone to exactly the triple the bake paints with.
 *
 * The order of every list is fixed once FS-KHVYR's backfill writes it: Human's is the backfill's
 * (hairstyle 1 tied for the mercenary, 2 long for the mage; colour 2 dark; shade 1 today's tone),
 * and Human's shade 1 is today's `GEAR.skin` (R41). The skin shades are spread to a visible step
 * at the bake (R39a: sorted by lightness, neighbours at least {@link SHADE_STEP} L* apart; the
 * picked starting values are FS-4X983 Appendix A.2's).
 */

import { BARROW } from "@/utils/theme";
import type { Gender } from "./classDefaults";

export type ToneToken = keyof typeof BARROW;
export type Tone =
  | ToneToken
  | readonly ["mix", Tone, Tone, number]
  | readonly ["shade", Tone, number];

/** A skin shade or hair colour: a stable slug and its tone (one per gender for Human's dark). */
export interface AppearanceTone {
  slug: string;
  tone: Tone | Readonly<Record<Gender, Tone>>;
}

export interface RaceAppearance {
  /** Hairstyle slugs, by index; each has a male and a female form (a male form may carry a beard). */
  hairstyles: readonly string[];
  hairColours: readonly AppearanceTone[];
  skinShades: readonly AppearanceTone[];
  /** The race's default appearance per gender (R40): the stand-in head and the fallback pick. */
  defaults: Readonly<
    Record<Gender, { hairstyle: number; hairColour: number; skinShade: number }>
  >;
}

export type RaceId = "human" | "orc" | "dusk_elf" | "erfanthan";

/** Neighbouring skin shades of a race are at least this many CIE L* apart (R39a). */
export const SHADE_STEP = 12;

const mix = (a: Tone, b: Tone, t: number): Tone => ["mix", a, b, t];
const shade = (c: Tone, v: number): Tone => ["shade", c, v];

/** The Spire's own masonry (the bake's models/tower.js stone): the Erfanthan's tones start there. */
const SPIRE_STONE_HI = mix("slateLight", "vellumFaint", 0.32);

export const RACE_APPEARANCE: Readonly<Record<RaceId, RaceAppearance>> = {
  // human-b "hard-wintered", with human-a's brown (Appendix A.2)
  human: {
    hairstyles: ["cropped", "tied", "long"],
    hairColours: [
      {
        slug: "flax",
        tone: mix(mix("vellum", "brass", 0.25), "slateLight", 0.2),
      },
      // GEAR.hairBrown
      { slug: "brown", tone: mix("barrowBrown", "barrowDeep", 0.3) },
      // GEAR.hairDark on a man, GEAR.raven on a woman: both of today's figures exactly (R41)
      {
        slug: "dark",
        tone: {
          male: mix("barrowDeep", "pitch", 0.35),
          female: mix("pitch", "slate", 0.48),
        },
      },
      { slug: "grey", tone: mix("slateLight", "vellum", 0.3) },
    ],
    skinShades: [
      // widened upward from shade 0.88 (R39a)
      { slug: "fair", tone: shade(mix("vellum", "oxbloodText", 0.3), 0.92) },
      // GEAR.skin, fixed (R41)
      { slug: "today", tone: shade(mix("vellum", "oxbloodText", 0.45), 0.695) },
      // widened downward from shade 0.62 (R39a)
      {
        slug: "weathered",
        tone: shade(mix("vellum", "oxbloodText", 0.66), 0.55),
      },
    ],
    defaults: {
      male: { hairstyle: 1, hairColour: 2, skinShade: 1 },
      female: { hairstyle: 2, hairColour: 2, skinShade: 1 },
    },
  },
  // orc-b "grey-hide brutes"
  orc: {
    hairstyles: ["scalp_lock", "dreads", "spiked_crest"],
    hairColours: [
      { slug: "black", tone: mix("pitch", "slate", 0.25) },
      { slug: "iron_grey", tone: mix("slateLight", "vellumDark", 0.3) },
      { slug: "dark_rust", tone: mix("ember", "barrowDeep", 0.55) },
      { slug: "bone_white", tone: mix("vellum", "slateLight", 0.2) },
    ],
    skinShades: [
      // lifted from shade 0.95 (R39a)
      {
        slug: "ash_olive",
        tone: shade(
          mix(mix("slateLight", "arcane", 0.4), "vellumDark", 0.3),
          1,
        ),
      },
      {
        slug: "grey_moss",
        tone: mix(mix("slate", "arcaneDeep", 0.45), "vellumDark", 0.15),
      },
      {
        slug: "slate_dark",
        tone: mix(mix("slate", "arcaneDeep", 0.4), "pitch", 0.3),
      },
    ],
    defaults: {
      male: { hairstyle: 0, hairColour: 0, skinShade: 1 },
      female: { hairstyle: 1, hairColour: 0, skinShade: 1 },
    },
  },
  // dusk_elf_A "twilight court"
  dusk_elf: {
    hairstyles: ["long_straight", "braided_crown", "half_up"],
    hairColours: [
      { slug: "silver_white", tone: mix("vellum", "slateLight", 0.3) },
      { slug: "pale_gold", tone: mix("vellum", "brassBright", 0.45) },
      { slug: "ash", tone: mix("slateLight", "vellumDark", 0.45) },
      {
        slug: "midnight",
        tone: mix(mix("pitch", "slate", 0.55), "necrotic", 0.12),
      },
    ],
    skinShades: [
      // spread from shades 0.9, 0.84 and 0.86, within 5 L* of each other as picked (R39a):
      // porcelain the palest, ivory between, pale rose the deepest
      {
        slug: "porcelain",
        tone: shade(
          mix(mix("vellum", "oxbloodText", 0.24), "slateLight", 0.14),
          1.12,
        ),
      },
      {
        slug: "pale_rose",
        tone: shade(mix("vellum", "oxbloodText", 0.36), 0.7),
      },
      { slug: "ivory", tone: shade(mix("vellum", "oxbloodText", 0.2), 0.84) },
    ],
    defaults: {
      male: { hairstyle: 0, hairColour: 0, skinShade: 1 },
      female: { hairstyle: 0, hairColour: 0, skinShade: 1 },
    },
  },
  // erfanthan_A "cut from the Spire"
  erfanthan: {
    hairstyles: ["close_shorn", "bone_beads", "swept_braid"],
    hairColours: [
      { slug: "white", tone: shade(mix("vellum", "slateLight", 0.28), 1.08) },
      {
        slug: "slate_blue",
        tone: shade(mix("slateLight", "necrotic", 0.3), 1.05),
      },
      { slug: "black", tone: mix("pitch", "slate", 0.32) },
      // moved off the white (R39a): the stone warmed toward barrowBrown and darkened, as picked
      // shade(SPIRE_STONE_HI, 1.45), within 12 L* of the white
      {
        slug: "spire_stone",
        tone: shade(mix(SPIRE_STONE_HI, "barrowBrown", 0.3), 1.45),
      },
    ],
    skinShades: [
      // spread from shades 1.2, 1.3 and 1.38, within 4 to 9 L* as picked (R39a)
      {
        slug: "ash_grey",
        tone: shade(mix(SPIRE_STONE_HI, "slateLight", 0.3), 1.5),
      },
      {
        slug: "slate_blue",
        tone: shade(
          mix("slateLight", mix("slate", "barrowBrown", 0.32), 0.25),
          1.34,
        ),
      },
      {
        slug: "storm_grey",
        tone: shade(mix("slate", mix("slate", "barrowDeep", 0.4), 0.3), 1.25),
      },
    ],
    defaults: {
      male: { hairstyle: 0, hairColour: 0, skinShade: 1 },
      female: { hairstyle: 1, hairColour: 0, skinShade: 1 },
    },
  },
};

export const RACE_IDS = Object.keys(RACE_APPEARANCE) as RaceId[];

type Rgb = [number, number, number];

/** A BARROW token as [r, g, b] in 0..255 sRGB. */
function tokenRgb(token: ToneToken): Rgb {
  const hex: string = BARROW[token];
  if (typeof hex !== "string")
    throw new Error(`raceAppearance: unknown BARROW token "${String(token)}"`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * A tone as [r, g, b] in 0..255 sRGB, unclamped: the bake's palette.js `mix` and `shade`
 * exactly, so the bake and the client compute one triple. Clamp on use.
 */
export function toneRgb(tone: Tone): Rgb {
  if (typeof tone === "string") return tokenRgb(tone as ToneToken);
  if (tone[0] === "mix") {
    const [, a, b, t] = tone;
    const x = toneRgb(a);
    const y = toneRgb(b);
    return [
      x[0] + (y[0] - x[0]) * t,
      x[1] + (y[1] - x[1]) * t,
      x[2] + (y[2] - x[2]) * t,
    ];
  }
  if (tone[0] === "shade") {
    const [, c, v] = tone;
    const x = toneRgb(c);
    return [x[0] * v, x[1] * v, x[2] * v];
  }
  throw new Error(`raceAppearance: not a tone ${JSON.stringify(tone)}`);
}

/** A tone's CIE L* (0..100), from its clamped sRGB triple: how light it reads. */
export function lightness(tone: Tone): number {
  const lin = (c: number) => {
    const v = Math.min(255, Math.max(0, c)) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = toneRgb(tone).map(lin);
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

/** An appearance tone's tone for `gender` (Human's dark has one per gender). */
export function toneFor(entry: AppearanceTone, gender: Gender): Tone {
  const t = entry.tone;
  return typeof t === "string" || Array.isArray(t)
    ? (t as Tone)
    : (t as Record<Gender, Tone>)[gender];
}

/** The lightest of `tones`. */
function lightest(tones: readonly Tone[]): Tone {
  return tones.reduce((a, b) => (lightness(b) > lightness(a) ? b : a));
}

/**
 * The tones a race's head layers are baked in for `gender` (R10): the lightest of its skin
 * shades and of its hair colours, by CIE L*. The recolour is a ratio of target to baked tone per
 * channel, so a pick lighter in one channel than the base raises that channel: the Dusk Elf's
 * silver-white hair has blue 135 over its pale-gold base's 120 (× 1.13). The lightest base keeps
 * every such ratio small, not ≤ 1, so what holds the highlights is headroom: the brightest baked
 * channel of each head and body (the Dusk Elf's hair, blue 198, lands at 224) stays under 255 for
 * every pick, which the bake test measures on the committed atlases
 * (tools/bake/lib/layers.test.mjs, "without clipping").
 */
export function headBaseTones(
  race: RaceId,
  gender: Gender,
): { skin: Tone; hair: Tone } {
  const r = RACE_APPEARANCE[race];
  return {
    skin: lightest(r.skinShades.map((s) => toneFor(s, gender))),
    hair: lightest(r.hairColours.map((c) => toneFor(c, gender))),
  };
}

/**
 * The skin tone every body sheet is baked in (R10 reading): the lightest skin shade of all four
 * races, since one body serves every race.
 */
export const BODY_BASE_SKIN: Tone = lightest(
  RACE_IDS.flatMap((race) =>
    RACE_APPEARANCE[race].skinShades.map((s) => toneFor(s, "male")),
  ),
);
