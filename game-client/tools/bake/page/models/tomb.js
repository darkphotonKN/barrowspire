// The tombs' kit (FS-RSRDG §F R40): wall pieces cut as the tower's masonry pieces are (tower.js
// `partitionWall`, `partitionPost`) but faced as the Sands' people built (§Change: Owner review
// 2026-12-06 OR10): a dressed limestone dado, lime plaster, and painted bands; a glyph-panel wall piece,
// the sarcophagus with its opening clip, the canopic jars, the burial urn, the gold heap, a carved
// glyph slab, and the rubble (the tower's `rubble` under a sand tint). Braziers reuse props.js
// `brazier` as baked; the stele is the desert kit's (models/desert.js).
//
// Same camera, key light and scale as every world sheet: one unit is one tile edge, +x is world x,
// +z is world y, +y is up, origins at the footprint's centre. Every colour a BARROW blend; nothing
// here casts a light, and nothing is amber (none of it is interactable but the urn, whose amber is
// the client's highlight, never baked). The gold heap's glint is the client's (FS-RSRDG §E R34).

import * as THREE from "three";
import { fbm, rng, smoothstep, vnoise } from "../noise.js";
import { cssRgb, mix, shade } from "../palette.js";
import { canvasTexture, materials, mkCanvas, pixelTexture, plain, textured } from "../materials.js";
import { part, scaled } from "./util.js";
import { MASONRY_TONES, PX, partitionPost, partitionWall, roughBox, rubble, stoneMat } from "./tower.js";
import { SANDSTONE, carveGlyphs, retinted } from "./desert.js";

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────

const PAINT_TEAL = mix(mix("necrotic", "slate", 0.35), "vellumDark", 0.15);
const PAINT_OCHRE = mix("brass", "vellumDark", 0.35);
const PAINT_RED = mix(mix("oxblood", "barrowBrown", 0.55), "vellumDark", 0.12);
const PAINT_BLACK = mix("charcoal", "barrowDeep", 0.4);
const ALABASTER = mix("vellum", "vellumFaint", 0.25);
const CLAY = mix(mix("barrowBrown", "brass", 0.32), "ember", 0.12);
const HOLLOW = mix("pitch", "barrowDeep", 0.35);

/** The tower's masonry stone (tower.js), which the sandstone re-tint of its rubble shifts from. */
const TOWER_STONE = mix(MASONRY_TONES.mid, MASONRY_TONES.hi, 0.4);

/** Dressed limestone (the dado, the copings, the ends) and its shadowed tone, and its fine joint. */
const LIMESTONE = mix(mix("vellumDark", "vellum", 0.3), "slateLight", 0.06);
const LIMESTONE_LO = mix(mix("vellumFaint", "barrowBrown", 0.2), "slate", 0.1);
const LIME_JOINT = mix(mix("barrowBrown", "barrowDeep", 0.4), "vellumFaint", 0.25);
/** Lime plaster, a pale aged buff, and the coarse render a flake of it shows underneath. */
const PLASTER = mix(mix("vellum", "vellumDark", 0.4), "brass", 0.06);
const RENDER = mix(mix("vellumFaint", "vellumDark", 0.5), "barrowBrown", 0.22);
/** The dust that settles at a wall's foot, and the soot of old lamps under its coping. */
const DUST = mix(mix("barrowBrown", "vellumDark", 0.3), "barrowDeep", 0.2);
const SOOT = mix("charcoal", "barrowDeep", 0.5);

// ── Materials ────────────────────────────────────────────────────────────────────

let TOMB = null;

/**
 * The tomb's stone set, keyed as tower.js `towerMaterials` is for the keys a partition piece reads
 * (`block`, `blockLight`, `pier`, `cap`, `core`, `rust`), so the tower's cutting draws a tomb's walls
 * with no second cutter: dressed limestone for the ends, base course, copings and a pillar's base
 * and capital, a plastered pier (§Change: Owner review 2026-12-06 OR10). The furniture's carved
 * and painted sandstone besides.
 */
export function tombMaterials() {
  if (TOMB) return TOMB;
  const T = SANDSTONE;
  TOMB = {
    // a plastered pier, a faded red and blue-green line down each edge (OR10)
    pier: textured(pixelTexture(64, 512, (x, y) => plasteredPier(x, y, 64)), { rough: 0.9, bump: 0.4 }),
    // dressed limestone, tooled smooth, no coursing: the ends, the base course, a pillar's base and capital (OR10)
    blockLight: textured(pixelTexture(128, 128, (x, y) => dressedLimestone(x, y, 6550, 1.08)), { rough: 0.9, bump: 0.5 }),
    block: textured(pixelTexture(128, 128, (x, y) => dressedLimestone(x, y, 6500, 1)), { rough: 0.92, bump: 0.6 }),
    // the coping: limestone slabs a tile long, one fine joint each
    cap: textured(pixelTexture(128, 128, (x, y) => shade(dressedLimestone(x, y, 6501, 1.04), Math.abs(x - 64) < 1.5 ? 0.62 : 1)), { rough: 0.92, bump: 0.6 }),
    core: textured(pixelTexture(128, 128, (x, y) => shade(mix(T.lo, T.mortar, vnoise(x / 9, y / 9, 6503) > 0.6 ? 0.2 : 0.7), 0.55 + 0.7 * fbm(x / 7, y / 7, 6502, 4))), { rough: 1, bump: 1.4 }),
    rust: textured(pixelTexture(64, 64, (x, y) => shade(mix("slate", "charcoal", 0.3), 0.8 + 0.4 * fbm(x / 6, y / 6, 6521))), { metal: 0.55, rough: 0.7 }),
    // carved and painted stone for the furniture of the dead
    stone: textured(pixelTexture(128, 128, (x, y) => shade(mix(T.lo, T.hi, 0.3 + 0.5 * fbm(x / 14, y / 14, 6531, 4)), 0.82 + 0.25 * fbm(x / 4, y / 4, 6532))), { rough: 0.9, bump: 1 }),
    stoneDark: textured(pixelTexture(128, 128, (x, y) => shade(mix(T.lo, T.mortar, 0.3), 0.75 + 0.3 * fbm(x / 10, y / 10, 6533, 4))), { rough: 0.95, bump: 1 }),
    alabaster: textured(pixelTexture(128, 128, (x, y) => shade(ALABASTER, 0.86 + 0.16 * Math.sin(x * 0.12 + fbm(x / 20, y / 8, 6541) * 6) + 0.06 * fbm(x / 4, y / 4, 6542))), { rough: 0.55, bump: 0.3 }),
    clay: textured(pixelTexture(128, 128, (x, y) => shade(CLAY, 0.78 + 0.3 * fbm(x / 12, y / 12, 6551) + 0.06 * Math.sin(y * 0.9))), { rough: 0.85, bump: 0.6 }),
    teal: plain(PAINT_TEAL, { rough: 0.8 }),
    ochre: plain(PAINT_OCHRE, { rough: 0.8 }),
    black: plain(PAINT_BLACK, { rough: 0.9 }),
    hollow: plain(HOLLOW, { rough: 1, side: THREE.DoubleSide }),
  };
  return TOMB;
}

// ── Plaster, paint and dressed limestone (FS-RSRDG §Change: Owner review 2026-12-06 OR10) ───────
//
// A tomb's wall is finished as the Sands' people finished theirs: a dado of dressed limestone at
// the foot, one tall course with at most one joint a tile; a painted block border over it; lime
// plaster above, aged, mottled and flaking here and there to the render beneath; and under a back
// piece's coping a painted frieze, a block border and a row of reed-bundle (khekher) finials, then
// a dark band. Every band runs in one tile, so neighbouring pieces carry on; the seed moves only the
// wear (flakes, cracks), kept off a piece's ends so neighbours always meet.

/** The bands up a tomb wall's face, in tile edges from the ground. */
export const TOMB_BANDS = {
  dado: 0.62,
  border: [0.62, 0.71],
  frieze: [2.96, 3.05],
  kheker: [3.05, 3.44],
  top: 3.44,
  /** Faint painted register lines, the ghosts of scenes long faded off the plaster. */
  registers: [1.62, 2.3],
};
/** One painted block or finial of the bands, in px: eight to a tile, so a tile repeats them whole. */
const MOTIF = PX / 8;
/** The block border's colours, and the finials', in turn along the wall. */
const BORDER_PAINT = [PAINT_TEAL, PAINT_RED, PAINT_OCHRE, PAINT_RED];
const KHEKER_PAINT = [PAINT_TEAL, PAINT_OCHRE, PAINT_RED, PAINT_OCHRE];

/** Dressed limestone at a texel: smooth, a faint diagonal tooling, a soft mottle; `lift` its brightness. */
function dressedLimestone(x, y, key, lift) {
  const m = fbm((x * 6) / 128, (y * 6) / 128, key, 4, 6);
  const tool = 0.97 + 0.03 * Math.sin((x + y) * 0.9 + 3 * vnoise(x / 9, y / 9, key + 1));
  return shade(mix(LIMESTONE_LO, LIMESTONE, 0.45 + 0.4 * m), lift * tool * (0.9 + 0.12 * m) * (0.97 + 0.05 * vnoise(x / 1.6, y / 1.6, key + 2)));
}

/** A plastered pier's texel: plaster, a red and a blue-green line painted down each edge. */
function plasteredPier(x, y, W) {
  const m = fbm(x / 20, y / 20, 6560, 4);
  let c = shade(PLASTER, 0.86 + 0.12 * m);
  const d = Math.min(x, W - 1 - x);
  if (d >= 4 && d < 7) c = mix(c, PAINT_RED, 0.6 + 0.2 * m);
  else if (d >= 9 && d < 11) c = mix(c, PAINT_TEAL, 0.55 + 0.2 * m);
  return c;
}

/** The block border at (x, depth into the band 0..1): coloured blocks between pale lines, dark-edged. */
function borderPaint(x, f, bandPx) {
  const at = (((x + MOTIF / 4) % PX) + PX) % PX;
  const i = Math.floor(at / MOTIF) % BORDER_PAINT.length;
  const edge = Math.min(f, 1 - f) * bandPx;
  if (edge < 1.3) return PAINT_BLACK;
  if (at % MOTIF < 2) return null; // the pale line between two blocks: the plaster shows
  return BORDER_PAINT[i];
}

/**
 * The khekher frieze at (x, height up the band 0..1): a row of reed bundles, each a shaft tied
 * twice and crowned with a knob and a point, outlined dark, in turn blue-green, ochre and red.
 */
function khekherPaint(x, f) {
  const at = (((x + MOTIF / 2) % PX) + PX) % PX;
  const k = Math.floor(at / MOTIF) % KHEKER_PAINT.length;
  const mx = (at % MOTIF) - MOTIF / 2;
  const ax = Math.abs(mx);
  const tie = (f > 0.16 && f < 0.23) || (f > 0.48 && f < 0.55);
  const shaft = f < 0.64 ? ax - (tie ? 3.8 : 2.8) : Infinity;
  const knob = (Math.hypot(mx / 4.4, (f - 0.74) / 0.13) - 1) * 4.4;
  const tip = f > 0.8 && f < 0.97 ? ax - 1.8 * (1 - (f - 0.8) / 0.17) : Infinity;
  const d = Math.min(shaft, knob, tip);
  if (d >= 0) return null;
  if (d > -1.1) return PAINT_BLACK;
  return tie ? PAINT_BLACK : KHEKER_PAINT[k];
}

/**
 * Paints a tomb wall's face over its texture (tower.js `masonry`'s `{ map, bump }`, the ground at
 * the bottom): the dado, the bands and the plaster, aged by `seed`. The texture is stretched over
 * its face, so a band is placed by world height: `base` is how high the face's foot stands and
 * `span` how tall the face is (see {@link wallFace}, {@link postFace}). `back` whether the frieze
 * is painted (a back piece, or a back post), `wear` whether flakes and cracks are.
 */
function paintTombFace(tex, { H, back, seed, base, span, wear = true }) {
  const col = tex.map.image;
  const bmp = tex.bump.image;
  const W = col.width;
  const Hp = col.height;
  const ci = col.getContext("2d").createImageData(W, Hp);
  const bi = bmp.getContext("2d").createImageData(W, Hp);
  const B = TOMB_BANDS;
  const bandPx = (b) => (b[1] - b[0]) * PX;
  // the dado's one joint a tile, where the face is a whole tile wide
  const jointX = W >= PX ? Math.round(PX * 0.37) : -99;
  for (let y = 0; y < Hp; y++) {
    const yb = Hp - 1 - y;
    // the texel row's world height (OR10: every piece carries its bands at the same heights)
    const t = base + ((yb + 0.5) / Hp) * span;
    for (let x = 0; x < W; x++) {
      const inner = wear ? smoothstep(4, 16, Math.min(x, W - 1 - x)) : 0;
      // the plaster, mottled in a tile's period so neighbours meet
      const mottle = fbm((x * 4) / PX, (yb * 4) / PX, 6620, 4, 4);
      let c = shade(PLASTER, 0.84 + 0.16 * mottle + 0.04 * (vnoise(x / 1.5, yb / 1.5, 6621) - 0.5));
      let h = 150 + 20 * mottle;
      const fade = 0.55 + 0.3 * fbm((x * 4) / PX, (yb * 4) / PX, 6622, 3, 4);
      let paint = null;
      if (t < B.dado) {
        // the dado: one tall course of dressed limestone, its joints fine
        const dx = Math.abs(x - jointX);
        const dy = Math.min((B.dado - t) * PX, t * PX);
        const e = Math.min(dx, dy) + (vnoise(x / 3, yb / 3, 6623) - 0.5) * 1.4;
        const pillow = smoothstep(0, 7, e);
        c = shade(dressedLimestone(x, yb, 6624, 0.94), 0.86 + 0.14 * pillow);
        c = mix(c, LIME_JOINT, 1 - smoothstep(0.6, 1.8, e));
        h = 110 + 90 * pillow;
      } else if (t < B.border[1]) paint = borderPaint(x, (t - B.border[0]) / (B.border[1] - B.border[0]), bandPx(B.border));
      else if (back && t >= B.frieze[0] && t < B.frieze[1]) paint = borderPaint(x + MOTIF / 2, (t - B.frieze[0]) / (B.frieze[1] - B.frieze[0]), bandPx(B.frieze));
      else if (back && t >= B.kheker[0] && t < B.kheker[1]) paint = khekherPaint(x, (t - B.kheker[0]) / (B.kheker[1] - B.kheker[0]));
      else if (back && t >= B.top) paint = (t - B.top) * PX < 2.5 ? PAINT_RED : mix(PAINT_OCHRE, PAINT_BLACK, 0.55);
      else if (back && B.registers.some((r) => Math.abs(t - r) * PX < 1)) c = mix(c, PAINT_RED, 0.22 * fade);
      if (paint) c = mix(c, paint, fade + 0.12);
      if (t >= B.dado && inner > 0) {
        // a flake of plaster fallen away to the coarse render, a pale lip round it
        const f = fbm(x / 14, yb / 14, seed * 31 + 7, 4);
        const flake = smoothstep(0.72, 0.74, f) * inner;
        const lip = smoothstep(0.69, 0.72, f) * (1 - flake) * inner;
        c = mix(c, shade(c, 1.08), lip * 0.6);
        c = mix(c, shade(RENDER, 0.9 + 0.2 * fbm(x / 4, yb / 4, seed + 11, 3)), flake);
        h = h * (1 - flake) + 85 * flake + 30 * lip;
        // a hairline crack, here and there
        const line = Math.abs(fbm(x / 16, yb / 16, seed * 7 + 3, 3) - 0.5);
        const crack = (1 - smoothstep(0.004, 0.012, line)) * smoothstep(0.55, 0.65, fbm(x / 40, yb / 40, seed + 13, 2)) * inner;
        c = mix(c, SOOT, crack * 0.4);
        h -= 60 * crack;
      }
      // dust at the foot, old lamp soot under the coping
      c = mix(c, DUST, 0.32 * (1 - smoothstep(0, 1.1, t)));
      if (back) c = mix(c, SOOT, 0.22 * smoothstep(H - 0.6, H, t));
      const n = (y * W + x) * 4;
      ci.data.set([Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2]), 255], n);
      const g = Math.max(0, Math.min(255, h));
      bi.data.set([g, g, g, 255], n);
    }
  }
  col.getContext("2d").putImageData(ci, 0, 0);
  bmp.getContext("2d").putImageData(bi, 0, 0);
  tex.map.needsUpdate = true;
  tex.bump.needsUpdate = true;
}

/**
 * Paints a glyph panel on a plastered face (after {@link paintTombFace}), between world heights
 * `from` and `to` on a face standing `base` to `base + span`: a whitewashed field in a painted
 * ochre frame, its glyphs in columns between fine blue-green rules, cut in sunk relief and picked
 * out in faded paint.
 */
function paintGlyphPanel(tex, { from, to, seed, base, span: tall }) {
  const col = tex.map.image;
  const bmp = tex.bump.image;
  const W = col.width;
  const Hp = col.height;
  const row = (t) => Math.round(Hp * (1 - (t - base) / tall));
  const y0 = row(to);
  const y1 = row(from);
  const x0 = Math.round(W * 0.12);
  const x1 = W - x0;
  const c = col.getContext("2d");
  const b = bmp.getContext("2d");
  // the field: fresh whitewash over the plaster, smooth
  const field = c.getImageData(x0, y0, x1 - x0, y1 - y0);
  for (let y = 0; y < y1 - y0; y++)
    for (let x = 0; x < x1 - x0; x++) {
      const m = fbm(x / 16, y / 16, seed, 4);
      const p = shade(mix(PLASTER, ALABASTER, 0.3), 0.86 + 0.12 * m + 0.03 * vnoise(x / 2, y / 2, seed + 1));
      field.data.set([Math.min(255, p[0]), Math.min(255, p[1]), Math.min(255, p[2]), 255], (y * (x1 - x0) + x) * 4);
    }
  c.putImageData(field, x0, y0);
  b.fillStyle = "rgb(150,150,150)";
  b.fillRect(x0, y0, x1 - x0, y1 - y0);
  // the frame: a broad ochre band, a red line inside it, a dark line outside
  for (const [style, inset, width] of [
    [cssRgb(PAINT_BLACK, 0.7), -1, 1],
    [cssRgb(PAINT_OCHRE, 0.75), 1.5, 3],
    [cssRgb(PAINT_RED, 0.7), 4, 1],
  ]) {
    c.strokeStyle = style;
    c.lineWidth = width;
    c.strokeRect(x0 + inset, y0 + inset, x1 - x0 - 2 * inset, y1 - y0 - 2 * inset);
  }
  // the columns: fine rules between them, each column's signs cut and painted in its own colour
  const cell = 22;
  const ix0 = x0 + 6;
  const cols = Math.max(1, Math.floor((x1 - x0 - 12) / cell));
  const span = (x1 - x0 - 12) / cols;
  const inks = [PAINT_BLACK, PAINT_TEAL, PAINT_RED];
  for (let k = 0; k < cols; k++) {
    const cx = ix0 + k * span;
    if (k > 0) {
      c.fillStyle = cssRgb(PAINT_TEAL, 0.5);
      c.fillRect(Math.round(cx), y0 + 6, 1, y1 - y0 - 12);
    }
    const ink = inks[(k + seed) % inks.length];
    carveGlyphs(c, cx, y0 + 6, span, y1 - y0 - 12, cell, seed + 17 * k, { groove: cssRgb(ink, 0.72), lip: "rgba(255,240,210,0.22)" });
    carveGlyphs(b, cx, y0 + 6, span, y1 - y0 - 12, cell, seed + 17 * k, { groove: "rgb(60,60,60)", lip: "rgb(190,190,190)" });
  }
  tex.map.needsUpdate = true;
  tex.bump.needsUpdate = true;
}

// ── Carved faces of the furniture ───────────────────────────────────────────────

/** A free-standing carved face (the slab, the sarcophagus's sides): dressed sandstone with glyph rows. */
function glyphFace(w, h, seed, { field = SANDSTONE.mid, rows = true } = {}) {
  const col = mkCanvas(w, h);
  const bmp = mkCanvas(w, h);
  const c = col.getContext("2d");
  const img = c.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const m = fbm(x / 14, y / 14, seed, 4);
      const p = shade(mix(SANDSTONE.lo, field, 0.4 + 0.5 * m), 0.82 + 0.26 * m);
      const i = (y * w + x) * 4;
      img.data.set([p[0], p[1], p[2], 255], i);
    }
  c.putImageData(img, 0, 0);
  const b = bmp.getContext("2d");
  b.fillStyle = "rgb(150,150,150)";
  b.fillRect(0, 0, w, h);
  if (rows) {
    const cell = Math.max(12, Math.round(Math.min(w, h) / 4.5));
    const m = Math.round(cell * 0.3);
    carveGlyphs(c, m, m, w - 2 * m, h - 2 * m, cell, seed + 3);
    carveGlyphs(b, m, m, w - 2 * m, h - 2 * m, cell, seed + 3, { groove: "rgb(30,30,30)", lip: "rgb(200,200,200)" });
  }
  return stoneMat({ map: canvasTexture(col), bump: canvasTexture(bmp) }, { bump: 1.5 });
}

// ── Walls (FS-RSRDG §E R33, the wall-sheet option; §Change: Owner review 2026-12-06 OR10) ────────

/**
 * The world heights a partition piece's face texture is stretched over (tower.js `partitionWall`):
 * the body from the ground to its top, which on a low piece stops 0.14 under its height for the
 * broken course.
 */
const wallFace = (H, back) => ({ base: 0, span: back ? H : H - 0.14 });
/** The same for a corner post's pier (tower.js `partitionPost`): lifted 0.04, H + 0.08 tall. */
const postFace = (H) => ({ base: 0.04, span: H + 0.08 });

/**
 * A tomb wall's stone for the tower's cutter: the tomb's limestone and plaster set, and its face
 * painter: the dado, bands and aged plaster, and on the glyph piece a painted panel over them.
 */
const tombStone = (variant, seed) => ({
  T: tombMaterials(),
  face: (tex, { H, back }) => {
    const at = wallFace(H, back);
    paintTombFace(tex, { H, back, seed, ...at });
    if (variant === "glyph") paintGlyphPanel(tex, { ...at, ...(back ? { from: 0.86, to: 2.82, seed: 6600 + seed } : { from: 0.74, to: 0.94, seed: 6610 + seed }) });
  },
});

/**
 * One tile of a tomb's wall, cut as the tower's partition piece (same heights, span, frame and
 * anchor, so the client cuts a tomb's walls as it cuts the run's, `WallSheets` prefix `tomb_`).
 * `variant` is plain | pillar | glyph: the glyph piece is the plain piece with a painted panel of
 * glyph columns in sunk relief on its plaster; the pillar a plastered pier on limestone.
 */
export function tombWall(H, variant, axis, seed) {
  return partitionWall(H, variant === "glyph" ? "plain" : variant, axis, seed, tombStone(variant, seed));
}

/** A tomb's corner pier, the tower's, faced with the walls' own bands at their heights so a run turns its corner unbroken. */
export const tombPost = (H) =>
  partitionPost(H, { T: tombMaterials(), face: (tex) => paintTombFace(tex, { H, back: H > 2, seed: 1, ...postFace(H), wear: false }) });

// ── The sarcophagus (FS-RSRDG §E R35, §F R40) ───────────────────────────────────────

/** The coffin's measures, in tile edges: a man's length, along world x. */
const COFFIN = { L: 1.8, W: 0.72, H: 0.62, lid: 0.16 };
/** How long the lid takes to slide aside, and its frames (~0.6 s, FS-RSRDG §F R40). */
export const SARCOPHAGUS_OPENING = { frames: 6, fps: 10 };

/**
 * The painted lid's face, its length along u: the effigy's striped headcloth at the head (+x),
 * a broad collar in bands of teal, ochre and red, the crossed arms, and a column of glyphs down the
 * legs, faded and flaking, on dressed stone.
 */
function lidPaint(seed) {
  const w = 256;
  const h = 96;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(w, h);
  const css = (rgb, a = 1) => `rgba(${rgb.map((v) => Math.round(Math.min(255, v))).join(",")},${a})`;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const m = fbm(x / 12, y / 12, seed, 4);
      const p = shade(mix(SANDSTONE.mid, SANDSTONE.hi, 0.4 + 0.4 * m), 0.85 + 0.2 * m);
      img.data.set([p[0], p[1], p[2], 255], (y * w + x) * 4);
    }
  ctx.putImageData(img, 0, 0);
  const cy = h / 2;
  // the headcloth (u from 0.78 to 1): stripes of teal and ochre across a rounded head
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = css(i % 2 ? PAINT_TEAL : PAINT_OCHRE, 0.85);
    ctx.fillRect(w * 0.8 + i * 5.5, cy - 30, 5.5, 60);
  }
  // the face (the effigy's), and the collar: concentric bands below the chin
  ctx.fillStyle = css(PAINT_OCHRE, 0.95);
  ctx.beginPath();
  ctx.ellipse(w * 0.86, cy, 13, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(PAINT_BLACK, 0.85);
  for (const dy of [-6, 6]) ctx.fillRect(w * 0.87, cy + dy - 1.5, 6, 3);
  for (const [r, col] of [
    [34, PAINT_RED],
    [28, PAINT_TEAL],
    [22, PAINT_OCHRE],
    [16, PAINT_TEAL],
  ]) {
    ctx.strokeStyle = css(col, 0.9);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w * 0.8, cy, r, Math.PI * 0.55, Math.PI * 1.45);
    ctx.stroke();
  }
  // the crossed arms, and the wings of a guardian spread over the belly
  ctx.strokeStyle = css(PAINT_OCHRE, 0.9);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(w * 0.7, cy - 26);
  ctx.lineTo(w * 0.6, cy + 10);
  ctx.moveTo(w * 0.7, cy + 26);
  ctx.lineTo(w * 0.6, cy - 10);
  ctx.stroke();
  for (let k = 0; k < 5; k++) {
    ctx.strokeStyle = css(k % 2 ? PAINT_TEAL : PAINT_RED, 0.8);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.53, cy - 34 + k * 2);
    ctx.quadraticCurveTo(w * 0.47 - k * 4, cy, w * 0.53, cy + 34 - k * 2);
    ctx.stroke();
  }
  // the column of glyphs down the legs, in a framed band
  ctx.fillStyle = css(PAINT_OCHRE, 0.55);
  ctx.fillRect(w * 0.06, cy - 11, w * 0.38, 22);
  carveGlyphs(ctx, w * 0.07, cy - 10, w * 0.36, 20, 18, seed + 7, { groove: css(PAINT_BLACK, 0.85), lip: "rgba(0,0,0,0)" });
  // age: flaking where the paint has gone, and grime in the low places
  const fade = ctx.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const flake = smoothstep(0.62, 0.76, fbm(x / 9, y / 9, seed + 11, 3));
      const base = shade(mix(SANDSTONE.mid, SANDSTONE.hi, 0.5), 0.9);
      for (let k = 0; k < 3; k++) fade.data[i + k] = fade.data[i + k] * (1 - flake * 0.7) + base[k] * flake * 0.7;
    }
  ctx.putImageData(fade, 0, 0);
  return textured(canvasTexture(c), { rough: 0.85, bump: 0.25 });
}

let HEADCLOTH = null;
/** The effigy's headcloth: bands of faded teal and ochre round the head's low relief. */
const headclothMaterial = () =>
  (HEADCLOTH ??= textured(
    pixelTexture(64, 64, (x, y) => shade(Math.floor(x / 5) % 2 ? PAINT_TEAL : PAINT_OCHRE, 0.85 + 0.25 * fbm(x / 8, y / 8, 6705, 3))),
    { rough: 0.85, bump: 0.2 },
  ));

let LID = null;
const lidMaterial = () => (LID ??= lidPaint(6701));
let SIDES = null;
const sideMaterials = () =>
  (SIDES ??= {
    long: glyphFace(256, 64, 6711),
    end: glyphFace(96, 64, 6713),
  });

/**
 * The lid as it lies: a thick slab whose top is the painted effigy, the head end raised as a low
 * relief (the headcloth's rise and the face), lying on the coffin when `t` is 0 and slid aside
 * across the coffin's back (-z) and turned askew when it is 1, its far edge resting on the rim.
 */
function lid(t) {
  const M = tombMaterials();
  const { L, W, H, lid: d } = COFFIN;
  const g = new THREE.Group();
  const paint = lidMaterial();
  const top = [M.stone, M.stone, paint, M.stoneDark, M.stone, M.stone];
  g.add(part(new THREE.BoxGeometry(L + 0.06, d, W + 0.06), top, { y: d / 2 }));
  // the effigy's head in low relief at the head end, in its striped headcloth
  g.add(part(new THREE.SphereGeometry(0.16, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), headclothMaterial(), { x: L * 0.4, y: d, sy: 0.4, sz: 1.1 }));
  const e = smoothstep(0, 1, t);
  g.position.set(0.08 * e, H + 0.02 * e - 0.04 * e * e, -W * 0.62 * e);
  g.rotation.set(-0.16 * e, 0.42 * e, 0);
  return g;
}

/**
 * The sarcophagus: a carved sandstone coffin on a plinth, its sides cut with glyph rows between
 * banded mouldings, the dark of its hollow under a painted lid. `t` is how far the lid has slid
 * aside, 0 shut (the slot occupied) to 1 open (sarcophagus.ts `shut`, `open`); between them the
 * `opening` clip's frames. One sheet for dormant slots and dressing alike (FS-RSRDG §F R40).
 */
export function sarcophagus(t = 0) {
  const M = tombMaterials();
  const S = sideMaterials();
  const { L, W, H } = COFFIN;
  const g = new THREE.Group();
  // the plinth
  g.add(part(roughBox(L + 0.2, 0.1, W + 0.2, 6721, 0.02), M.stoneDark, { y: 0.05 }));
  // the coffin: its walls round a hollow, so an open lid shows the dark inside
  const wall = 0.1;
  const body = H - 0.1;
  // each wall carved outside and dark within (box faces: +x, -x, +y, -y, +z, -z)
  for (const sz of [-1, 1]) {
    const faces = [M.stone, M.stone, M.stone, M.stone, sz > 0 ? S.long : M.hollow, sz > 0 ? M.hollow : S.long];
    g.add(part(new THREE.BoxGeometry(L, body, wall), faces, { y: 0.1 + body / 2, z: sz * (W / 2 - wall / 2) }));
  }
  for (const sx of [-1, 1]) {
    const faces = [sx > 0 ? S.end : M.hollow, sx > 0 ? M.hollow : S.end, M.stone, M.stone, M.stone, M.stone];
    g.add(part(new THREE.BoxGeometry(wall, body, W - 2 * wall), faces, { x: sx * (L / 2 - wall / 2), y: 0.1 + body / 2 }));
  }
  // the hollow: its dark floor deep below the rim, which the lid uncovers as it slides
  g.add(part(new THREE.BoxGeometry(L - 2 * wall, 0.02, W - 2 * wall), M.hollow, { y: 0.24 }));
  // the mouldings: a band at the foot and under the rim, standing proud
  // (a frame of four strips round the walls, never a slab over the hollow)
  const band = 0.05;
  for (const y of [0.13, H - 0.04]) {
    for (const sz of [-1, 1]) g.add(part(new THREE.BoxGeometry(L + 0.04, band, wall + 0.04), M.stoneDark, { y, z: sz * (W / 2 - wall / 2) }));
    for (const sx of [-1, 1]) g.add(part(new THREE.BoxGeometry(wall + 0.04, band, W - 2 * wall), M.stoneDark, { x: sx * (L / 2 - wall / 2), y }));
  }
  g.add(lid(t));
  return g;
}

// ── The furniture of the dead ───────────────────────────────────────────────────────

/** One canopic jar: an alabaster body with a painted glyph band, its lid a guardian's head. */
function canopicJar(head, seed) {
  const M = tombMaterials();
  const g = new THREE.Group();
  const prof = [
    [0.0, 0],
    [0.07, 0],
    [0.1, 0.04],
    [0.115, 0.13],
    [0.105, 0.24],
    [0.08, 0.3],
    [0.075, 0.31],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(part(new THREE.LatheGeometry(prof, 16), M.alabaster));
  g.add(part(new THREE.CylinderGeometry(0.113, 0.116, 0.04, 16, 1, true), seed % 2 ? M.teal : M.ochre, { y: 0.16 }));
  // the lid: a head on a short neck
  const hy = 0.36;
  g.add(part(new THREE.CylinderGeometry(0.07, 0.08, 0.03, 14), M.alabaster, { y: 0.32 }));
  if (head === "man") {
    g.add(part(new THREE.SphereGeometry(0.07, 12, 10), M.alabaster, { y: hy, sy: 1.1 }));
    g.add(part(new THREE.CylinderGeometry(0.08, 0.075, 0.08, 12, 1, true), M.teal, { y: hy - 0.01, sz: 0.9 }));
  } else if (head === "jackal") {
    g.add(part(new THREE.SphereGeometry(0.06, 12, 10), M.black, { y: hy }));
    g.add(part(new THREE.ConeGeometry(0.035, 0.09, 8), M.black, { y: hy - 0.01, z: 0.06, rx: Math.PI / 2 }));
    for (const sx of [-1, 1]) g.add(part(new THREE.ConeGeometry(0.02, 0.08, 4), M.black, { x: sx * 0.03, y: hy + 0.07, z: -0.01 }));
  } else if (head === "falcon") {
    g.add(part(new THREE.SphereGeometry(0.065, 12, 10), M.ochre, { y: hy }));
    g.add(part(new THREE.ConeGeometry(0.022, 0.05, 6), M.black, { y: hy - 0.02, z: 0.06, rx: Math.PI / 2 + 0.6 }));
  } else {
    // the baboon: a heavy brow and a blunt muzzle
    g.add(part(new THREE.SphereGeometry(0.068, 12, 10), M.alabaster, { y: hy, sx: 1.1 }));
    g.add(part(new THREE.SphereGeometry(0.04, 10, 8), M.alabaster, { y: hy - 0.02, z: 0.05, sx: 1.2 }));
  }
  return g;
}

/** The canopic jars: the four guardians' jars on a low stone tray, a little out of line. */
export function canopicJars(seed = 1) {
  const M = tombMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  g.add(part(roughBox(0.66, 0.06, 0.6, seed + 3, 0.04), M.stoneDark, { y: 0.03 }));
  ["man", "baboon", "jackal", "falcon"].forEach((head, i) => {
    const j = canopicJar(head, i);
    j.position.set((i % 2 ? 0.16 : -0.16) + (R() - 0.5) * 0.04, 0.06, (i < 2 ? -0.14 : 0.14) + (R() - 0.5) * 0.04);
    j.rotation.y = (R() - 0.5) * 0.6;
    g.add(j);
  });
  return scaled(g, 1.35);
}

/**
 * A burial urn (the tombs' sack, FS-RSRDG §E R38): a tall clay storage jar with painted bands, a
 * domed lid sealed on it while `closed`; `open`, the lid tipped off against its foot and the dark
 * of its mouth showing. Framed together, so the swap never moves the sprite.
 */
export function burialUrn(state = "closed") {
  const M = tombMaterials();
  const g = new THREE.Group();
  const prof = [
    [0.0, 0],
    [0.1, 0],
    [0.18, 0.06],
    [0.24, 0.2],
    [0.25, 0.32],
    [0.21, 0.46],
    [0.13, 0.54],
    [0.11, 0.58],
    [0.13, 0.62],
    [0.12, 0.63],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(part(new THREE.LatheGeometry(prof, 24), M.clay));
  for (const [y, r, mat] of [
    [0.22, 0.243, M.black],
    [0.26, 0.248, M.ochre],
    [0.42, 0.226, M.black],
  ])
    g.add(part(new THREE.CylinderGeometry(r, r, 0.025, 24, 1, true), mat, { y }));
  const lidGeo = new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  if (state === "open") {
    g.add(part(new THREE.CircleGeometry(0.11, 16), M.hollow, { y: 0.625, rx: -Math.PI / 2 }));
    const off = new THREE.Group();
    off.add(part(lidGeo, M.clay, { sy: 0.55 }));
    off.add(part(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16), M.clay));
    // tipped off and lying on its rim against the jar's foot, its dome turned to the wall
    off.position.set(0.31, 0.16, 0.1);
    off.rotation.set(0.25, 0.3, -1.35);
    g.add(off);
  } else {
    g.add(part(lidGeo, M.clay, { y: 0.63, sy: 0.55 }));
    g.add(part(new THREE.SphereGeometry(0.025, 8, 6), M.clay, { y: 0.71 }));
    // the seal: a cord round the lid's rim
    g.add(part(new THREE.TorusGeometry(0.128, 0.01, 5, 20), M.black, { y: 0.635, rx: Math.PI / 2 }));
  }
  return scaled(g, 1.35);
}

/** The gold heap: a spill of coins round a toppled cup and a small jar, gold among the dust. */
export function goldHeap(seed = 1) {
  const M = materials();
  const R = rng(seed);
  const g = new THREE.Group();
  // the heap's body, a low mound of coins
  const coins = 70;
  for (let i = 0; i < coins; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.36;
    const y = 0.008 + Math.max(0, 0.12 - d * 0.32) * R();
    g.add(part(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 10), R() > 0.2 ? M.gold : M.brass, { x: Math.cos(a) * d, y, z: Math.sin(a) * d * 0.85, rx: (R() - 0.5) * 1.2, rz: (R() - 0.5) * 1.2 }));
  }
  // the cup, on its side, spilling
  const cup = new THREE.Group();
  const bowl = [
    [0.0, 0.0],
    [0.04, 0.0],
    [0.04, 0.012],
    [0.012, 0.03],
    [0.012, 0.09],
    [0.06, 0.12],
    [0.075, 0.2],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  cup.add(part(new THREE.LatheGeometry(bowl, 16), M.gold));
  cup.position.set(0.14, 0.07, 0.04);
  cup.rotation.set(0.2, 0.5, 1.35);
  g.add(cup);
  // a small lidded jar, upright
  g.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 12), M.gold, { x: -0.18, y: 0.06, z: -0.1 }));
  g.add(part(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.brass, { x: -0.18, y: 0.12, z: -0.1 }));
  // and dust over the edges of it, the tomb's own grit
  const grit = plain(mix(SANDSTONE.lo, SANDSTONE.mortar, 0.4), { rough: 1, flat: true });
  for (let i = 0; i < 20; i++) {
    const a = R() * Math.PI * 2;
    const d = 0.28 + R() * 0.16;
    g.add(part(new THREE.DodecahedronGeometry(0.015 + R() * 0.02, 0), grit, { x: Math.cos(a) * d, y: 0.01, z: Math.sin(a) * d * 0.8, sy: 0.6 }));
  }
  return scaled(g, 1.3);
}

/**
 * A carved glyph slab, standing: a tall tablet of sandstone set in a base, its face cut with rows
 * of glyphs under a winged disc. The golden's `glyph_panel` dressing and the tombs' lore objects'
 * tablet (FS-RSRDG §E R33).
 */
export function glyphSlab(seed = 1) {
  const M = tombMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const w = 0.9;
  const h = 1.3;
  const t = 0.16;
  const face = glyphFace(96, 140, 6801 + seed);
  const slab = part(new THREE.BoxGeometry(w, h, t), [M.stone, M.stone, M.stone, M.stone, face, M.stone], { y: 0.12 + h / 2 });
  slab.rotation.set((R() - 0.5) * 0.05, (R() - 0.5) * 0.2, (R() - 0.5) * 0.04);
  g.add(slab);
  g.add(part(new THREE.BoxGeometry(w + 0.08, 0.08, t + 0.04), M.stoneDark, { y: 0.12 + h + 0.04 }));
  g.add(part(roughBox(w + 0.24, 0.12, t + 0.24, seed + 3, 0.04), M.stoneDark, { y: 0.06 }));
  return g;
}

/** Rubble: the tower's `rubble` (tower.js) under a sand tint, fallen sandstone and its grit. */
export const tombRubble = (seed) => retinted(rubble(seed), TOWER_STONE, SANDSTONE.mid);

export { COFFIN };
