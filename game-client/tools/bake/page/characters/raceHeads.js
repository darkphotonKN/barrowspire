// A player's head in its race (FS-4X983 §A R2, §H R38-R41, Appendix A.2 and A.3): the shared
// `head()` with the race's jaw, ears and tusks, the face (the shared drawing, or the Erfanthan's
// with its muted oxblood iris), and the picked hairstyle (hairstyles.js), in the tones the head
// layer is baked in. The class builders (cast.js) build it inside `dress().headLayer` when they
// bake a layered player figure; no whole-figure sheet calls it.
//
// The appearance itself (each race's shades, colours and hairstyle slugs, their order and the
// base tones) is the client's table, src/data/raceAppearance.ts, which the bake page is served as
// /data/raceAppearance.js (lib/server.mjs): one source, so the bake's tones and the recolour's
// cannot drift (R16). What is here is only how a race's head is built.

import { RACE_APPEARANCE } from "/data/raceAppearance.js";
import { mix } from "../palette.js";
import { face, head } from "./anatomy.js";
import { faceMaterial, browMaterial } from "./face.js";
import { hairMaterial, tuskMaterial } from "./fabrics.js";
import { hairstyle } from "./hairstyles.js";

/**
 * How each race's head is built (Appendix A.2). `jaw` per gender where the race has its own (the
 * rest keep the class build's); `ears` the head's `o.ears` (none: today's round ones); `tusks`
 * the head's `o.tusks` with their ivory `tone`; `iris` the face's iris (P3, A.3); `hair` the
 * hair's finish per gender (fabrics.js `hairMaterial`).
 */
export const RACE_HEADS = {
  human: { hair: { male: "coarse", female: "sleek" } },
  orc: {
    jaw: { male: 1.18, female: 1 },
    ears: { pointed: { point: 1.2, back: 1.15, out: 0.6, thin: 0.6 } },
    tusks: { len: 0.021, r: 0.0052, x: 0.012, splay: 0.3, tilt: 0.1, tone: () => mix("vellum", "vellumDark", 0.4) },
    hair: { male: "coarse", female: "sleek" },
  },
  dusk_elf: {
    ears: { leaf: { length: 0.085, width: 0.026, thick: 0.007, peak: 0.28, pinch: 1.35, curl: 0.012, pitch: -1, splay: 0.16, turn: 0.3 } },
    hair: { male: "fine", female: "fine" },
  },
  erfanthan: {
    ears: { leaf: { length: 0.046, width: 0.022, thick: 0.0068, peak: 0.36, pinch: 1.7, curl: 0.004, pitch: -1.05, splay: 0.14, turn: 0.3 } },
    // a muted oxblood (A.3's v1 tone), lit and never emissive: darker and duller than a hostile's
    // ember glow at game scale (R38)
    iris: () => mix("oxblood", "barrowDeep", 0.4),
    hair: { male: "fine", female: "fine" },
  },
};

/**
 * Checks a player head's spec against the table and the builds: the race, its hairstyle slug and
 * the gender all known. Returns the race's head build values.
 */
function headOf({ race, style, gender }) {
  const build = RACE_HEADS[race];
  const table = RACE_APPEARANCE[race];
  if (!build || !table) throw new Error(`raceHeads: no race "${race}" (one of ${Object.keys(RACE_HEADS).join(", ")})`);
  if (!table.hairstyles.includes(style)) throw new Error(`raceHeads: ${race} has no hairstyle "${style}" (one of ${table.hairstyles.join(", ")})`);
  if (gender !== "male" && gender !== "female") throw new Error(`raceHeads: no gender "${gender}" (male or female)`);
  return build;
}

/**
 * Builds a player's head on `rig` (call it inside `d.headLayer`): `spec` is `{ race, style,
 * gender, hair }`, `hair` the rgb the hair is baked in; the skin is `d.F.skin`, already the
 * layer's skin tone (cast.js). `jaw` is the class build's own, which every race but the orc
 * keeps. The hairstyle is built only while `d` builds hair (dress `playerHair`: off under head
 * gear, R4). Returns the recolour regions the head's materials mark (layers.js `rig.regions`).
 */
export function playerHead(rig, d, spec, { jaw = 1 } = {}) {
  const R = headOf(spec);
  const { F, M } = d.kit;
  const hairM = hairMaterial(spec.hair, R.hair[spec.gender]);
  const brow = browMaterial(spec.hair);
  head(rig, F.skin, {
    markSkull: true,
    jaw: R.jaw?.[spec.gender] ?? jaw,
    ...(R.ears ? { ears: R.ears } : {}),
    ...(R.tusks ? { tusks: { ...R.tusks, mat: tuskMaterial(R.tusks.tone()) } } : {}),
  });
  face(rig, R.iris ? faceMaterial({ iris: R.iris() }) : F.face, brow);
  d.playerHair(() => hairstyle(rig, spec, hairM, { F, M }));
  return { skin: [F.skin], hair: [hairM], hairBrows: [brow] };
}
