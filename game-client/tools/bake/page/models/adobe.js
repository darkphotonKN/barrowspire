// The adobe hut kit (FS-R1SG7 §J R42), group `adobe`: Ain Veshan's houses, the town house's own
// pieces re-made over the same geometry in a sun-baked mud plaster under dry palm thatch (ADR-0117:
// a re-tint, not a new model). `ADOBE_SKIN` is a house skin (architecture.js `TIMBER_SKIN`): the
// timber builders (architecture.js `wallPiece`, `post`, `roofSlope`, `roofRidge`; building.js
// `timberExterior`, `timberGable`, `doorHead`) dress their pieces in it, so every `adobe_` piece is
// cut, framed and anchored as its timber twin and the client lays it unchanged.
//
// The plaster is the sand and ochre end of BARROW, the town's mud brick (models/veshan.js) smoothed
// over by hand: the frame it is laid over shows through only as a darker relief; the footing is the
// desert kit's sandstone (models/desert.js), with drifted sand at its foot where the timber has moss.
// Every colour is a BARROW blend through palette.js. The skin adds no light: the lit kinds keep the
// timber pieces' torch and window (their manifest lights are the timber sheets').

import { fbm, smoothstep, vnoise } from "../noise.js";
import { mix, shade } from "../palette.js";
import { materials, pixelTexture, textured } from "../materials.js";
import { SAND, SANDSTONE } from "./desert.js";

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────

/** The town's mud brick (models/veshan.js `MUD`): sand and ochre. */
const MUD = mix(mix("barrowBrown", "vellumDark", 0.55), "pigmentOchre", 0.3);
/** Mud plaster, sun-baked: paler than the brick it covers, and its darker mottle. */
const PLASTER_A = mix(mix("vellumDark", "pigmentOchre", 0.3), "vellum", 0.22);
const PLASTER_B = mix(MUD, "vellumDark", 0.3);
/** The frame under the plaster, plastered over: a shade of the mud, never a dark timber. */
const FRAME = shade(MUD, 0.86);
/** Dry palm: a frond's sun-bleached face, and the darker layer under each course. */
const FROND = mix(mix("vellumDark", "brass", 0.22), "vellum", 0.12);
const FROND_UNDER = mix(mix("barrowBrown", "vellumDark", 0.4), "brass", 0.15);
/** Palm wood: the rafters and the ridge's binding. */
const PALM = mix(mix("barrowBrown", "vellumDark", 0.45), "brass", 0.1);

// ── Materials ────────────────────────────────────────────────────────────────────────

/** Hand-smoothed mud, a tile to the texture: a soft mottle, trowel sweeps and hairline cracks. */
function mudTexture(seed, base, lift = 1) {
  return pixelTexture(128, 128, (x, y) => {
    const m = fbm(x / 16, y / 16, seed, 4, 8);
    const sweep = 0.96 + 0.05 * Math.sin((x + y * 0.6) * 0.16 + fbm(x / 24, y / 24, seed + 1, 2) * 5);
    const crack = Math.abs(vnoise(x / 9, y / 9, seed + 2) - 0.5) < 0.012 ? 0.8 : 1;
    return shade(mix(base, MUD, 0.3 * smoothstep(0.5, 0.8, m)), lift * (0.86 + 0.22 * m) * sweep * crack);
  });
}

/** Palm wood, its fibre running along u. */
function palmTexture(seed) {
  return pixelTexture(128, 128, (x, y) =>
    shade(PALM, 0.72 + 0.16 * Math.sin(y * 0.9 + fbm(x / 30, y / 6, seed, 2) * 4) + 0.26 * fbm(x / 40, y / 3, seed + 1, 2)),
  );
}

/**
 * Dry palm thatch, laid in courses as the town's shingles are (architecture.js), so a slope reads
 * row by row: each course's fronds hang down the slope (v), their tips ragged over the dark layer
 * under the course below.
 */
function thatchTexture(seed) {
  const course = 16;
  return pixelTexture(128, 128, (x, y) => {
    const row = Math.floor(y / course);
    // where this column's fronds end in their course: ragged tips, never one straight line
    const tip = course * (0.78 + 0.2 * vnoise(x / 2.5, row * 3.7, seed));
    const fy = y % course;
    const strand = 0.78 + 0.3 * vnoise(x / 1.3, row * 5.1, seed + 1) + 0.12 * fbm(x / 6, y / 30, seed + 2, 2);
    const tone = 0.9 + 0.18 * fbm(x / 28, y / 28, seed + 3, 3);
    if (fy > tip) return shade(FROND_UNDER, 0.6 * tone);
    // each frond darker toward its root, under the course above
    return shade(mix(FROND, FROND_UNDER, 0.35 * (1 - fy / course)), strand * tone * (0.86 + 0.14 * (fy / course)));
  });
}

let ADOBE = null;

/**
 * The skin's own materials, built once per bake (seeded, so a re-bake paints alike). The shared set
 * (`materials`) first: where two surfaces meet at one depth the renderer breaks the tie by material
 * id, so a bake of `adobe` alone and one of the whole catalogue must make them in one order.
 */
function adobeMaterials() {
  materials();
  if (ADOBE) return ADOBE;
  const thatch = textured(thatchTexture(7411), { rough: 1, bump: 1.1 });
  ADOBE = {
    // the coping and a wall's edges: the plaster rounded over the wall's top
    cap: textured(mudTexture(7401, PLASTER_A, 1.04), { rough: 0.98, bump: 0.7 }),
    beam: textured(palmTexture(7403), { rough: 0.95 }),
    // a corner is the plaster carried round, not a post
    post: textured(mudTexture(7405, PLASTER_A), { rough: 0.98, bump: 0.7 }),
    // the ridge: a bundle of thatch bound along its top with palm
    ridge: thatch,
    ridgeCap: textured(palmTexture(7407), { rough: 0.95 }),
    roof: thatch,
  };
  return ADOBE;
}

/** Ain Veshan's house skin (architecture.js `TIMBER_SKIN` names its keys). */
export const ADOBE_SKIN = {
  plasterA: PLASTER_A,
  plasterB: PLASTER_B,
  plinth: SANDSTONE.mid,
  mortar: SANDSTONE.mortar,
  beam: FRAME,
  beamGrain: mix(FRAME, "barrowDeep", 0.3),
  beamGlint: mix(PLASTER_A, "vellum", 0.4),
  beamWeather: mix(PLASTER_A, "vellum", 0.3),
  // dust washed down the face by the rare rain, and salt bloom where the timber has lichen
  stain: mix(MUD, "barrowBrown", 0.45),
  lichen: mix(SAND, "pigmentBone", 0.4),
  // drifted sand at the foot
  moss: SAND,
  mats: adobeMaterials,
};

/** The thatch a slope is covered with (architecture.js `roofSlope`'s `material`). */
export const adobeThatch = () => adobeMaterials().roof;
