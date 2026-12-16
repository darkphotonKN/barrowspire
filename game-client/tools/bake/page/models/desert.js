// The Ashmar Sands' desert kit (FS-RSRDG §F R39): the mastaba with its sunken doorway, the obelisk,
// the half-buried statue of a king, the carved stele (and its squat well-stone), the palm, reeds,
// dry scrub, and the low walk-over dune mound and dune ripple; and two re-tints, not new models,
// the sandstone outcrop (the baked `rock`) and the bleached bones (`bonePile`). And the wild
// edge's two big pieces of the same sandstone (FS-J08ZC §E R27): the bedded mesa and the cliff
// that joins its neighbours into a run.
//
// Authored in code (ADR-0020, ADR-0021) on the same camera, key light and scale as every world
// sheet: one three.js unit is one tile edge, +x is world +x, +z is world +y (screen bottom-left), +y
// is up, and each model's origin is the centre of its footprint. Every colour is a BARROW blend
// through palette.js: the sand pale toward vellum and brass, the stone a sun-bleached sandstone,
// never amber (which means interactable). Nothing here casts a light.

import * as THREE from "three";
import { fbm, fbm3, rng, smoothstep, vnoise } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { leafTexture, materials, mkCanvas, canvasTexture, pixelTexture, plain, textured, TONE } from "../materials.js";
import { part, rod, scaled, V3 } from "./util.js";
import { rock } from "./nature.js";
import { bonePile, masonry, roughBox, stoneMat } from "./tower.js";
import { KEY_LIGHT } from "../shadow.js";

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────

/** Sun-pale sand: vellum warmed toward brass. */
export const SAND = shade(mix("vellum", "brass", 0.3), 0.9);
const SAND_SHADE = mix(SAND, "barrowBrown", 0.35);
/** Sandstone, sun-bleached: the tomb kit's stone too (models/tomb.js). */
export const SANDSTONE = {
  lo: mix(mix("vellumDark", "barrowBrown", 0.35), "brass", 0.2),
  mid: mix("vellumDark", "brass", 0.32),
  hi: mix("vellum", "brass", 0.18),
  mortar: mix("barrowBrown", "barrowDeep", 0.45),
  grime: mix("barrowBrown", "barrowDeep", 0.3),
  // wind-scour streaks, pale, where the tower's are damp
  damp: mix("vellum", "vellumDark", 0.4),
  // no moss under this sun: drifted sand at the foot instead
  moss: SAND,
};
const BLEACHED = mix("vellum", "vellumFaint", 0.35);
const FROND = mix(mix("arcaneDeep", "barrowBrown", 0.32), "vellumDark", 0.18);
const FROND_DRY = mix("vellumDark", "barrowBrown", 0.35);
const TRUNK = mix("barrowBrown", "vellumDark", 0.3);
const REED = mix(mix("arcaneDeep", "vellumDark", 0.45), "brass", 0.15);
const SCRUB_WOOD = mix("barrowBrown", "slate", 0.3);
const SCRUB_LEAF = mix(mix("vellumDark", "slate", 0.3), "arcaneDeep", 0.22);
const DATES = mix("barrowBrown", "oxblood", 0.25);
const HOLLOW = mix("pitch", "barrowDeep", 0.4);
const STRIPE = mix("barrowBrown", "barrowDeep", 0.35);

// ── Materials ────────────────────────────────────────────────────────────────────

let DESERT = null;

/** The kit's shared materials, built once per bake (seeded, so a re-bake paints alike). */
export function desertMaterials() {
  if (DESERT) return DESERT;
  const sand = (s) =>
    pixelTexture(128, 128, (x, y) => {
      // wind ripples across the grain, a soft mottle, a few darker grains
      const ripple = 0.5 + 0.5 * Math.sin(y * 0.55 + fbm(x / 24, y / 24, s) * 6);
      const m = fbm(x / 18, y / 18, s + 1);
      const grain = vnoise(x / 1.2, y / 1.2, s + 2) > 0.86 ? 0.82 : 1;
      return shade(mix(SAND, SAND_SHADE, 0.35 * (1 - ripple)), (0.86 + 0.24 * m) * grain);
    });
  const stone = (s, lift = 1) =>
    pixelTexture(128, 128, (x, y) => {
      const m = fbm(x / 14, y / 14, s, 4);
      const pit = vnoise(x / 2.2, y / 2.2, s + 1) > 0.82 ? 0.78 : 1;
      const band = 0.94 + 0.08 * Math.sin(y * 0.18 + fbm(x / 30, y / 6, s + 2) * 3);
      return shade(mix(SANDSTONE.lo, SANDSTONE.hi, 0.25 + 0.55 * m), lift * (0.8 + 0.3 * m) * pit * band);
    });
  DESERT = {
    sand: textured(sand(6101), { rough: 1, bump: 0.6 }),
    sandShaded: textured(sand(6103), { rough: 1, bump: 0.6, vc: true }),
    stone: textured(stone(6111), { rough: 0.95, bump: 1.1 }),
    stoneLight: textured(stone(6113, 1.12), { rough: 0.95, bump: 1.1 }),
    stoneDark: textured(stone(6115, 0.78), { rough: 0.95, bump: 1.1 }),
    hollow: plain(HOLLOW, { rough: 1 }),
    stripe: textured(stone(6117, 0.7), { rough: 0.9 }),
    // the king's headcloth: broad bands of pale and dark stone, its paint long gone to the stone's own
    nemes: textured(
      pixelTexture(64, 128, (x, y) => {
        const band = Math.floor(y / 9) % 2 === 0;
        const m = fbm(x / 10, y / 10, 6119, 3);
        return shade(band ? SANDSTONE.hi : mix(SANDSTONE.lo, STRIPE, 0.4), 0.82 + 0.3 * m);
      }),
      { rough: 0.95, bump: 0.8 },
    ),
    // the collar: rows of beads in alternating stone and faded paint
    collar: textured(
      pixelTexture(128, 64, (x, y) => {
        const row = Math.floor(y / 8);
        const bead = 0.75 + 0.35 * Math.abs(Math.sin((x + row * 3) * 0.6));
        const m = fbm(x / 12, y / 12, 6129, 3);
        return shade(row % 3 === 1 ? mix(SANDSTONE.lo, mix("necrotic", "slate", 0.5), 0.45) : SANDSTONE.mid, bead * (0.85 + 0.25 * m));
      }),
      { rough: 0.9, bump: 1 },
    ),
    trunk: textured(
      pixelTexture(64, 128, (x, y) => {
        // the palm's trunk: stacked leaf-bases, each a dark lip over a paler scale
        const ring = (y % 12) / 12;
        const lip = smoothstep(0.75, 0.95, ring);
        const fibre = 0.85 + 0.25 * vnoise(x / 1.5, y / 9, 6121);
        return shade(TRUNK, (0.7 + 0.35 * ring - 0.35 * lip) * fibre);
      }),
      { rough: 1, bump: 1.4 },
    ),
    frond: new THREE.MeshStandardMaterial({ color: color(FROND), roughness: 0.9, side: THREE.DoubleSide, vertexColors: true }),
    reed: new THREE.MeshStandardMaterial({ color: color(REED), roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }),
    reedHead: plain(mix("barrowBrown", "barrowDeep", 0.3), { rough: 1 }),
    scrubWood: plain(SCRUB_WOOD, { rough: 1 }),
    scrubLeaf: new THREE.MeshStandardMaterial({ map: leafTexture(false, rng), alphaTest: 0.45, side: THREE.DoubleSide, color: color(SCRUB_LEAF), roughness: 1 }),
    dates: plain(DATES, { rough: 0.7 }),
    brass: materials().brass,
  };
  return DESERT;
}

/** A sandstone face of `w` × `h` tile edges in coursed blocks: the mastaba's walls (tower.js `masonry`). */
function sandstoneFace(w, h, key, seed) {
  const px = 64;
  return stoneMat(
    masonry(Math.round(px * w), Math.round(px * h), { key, seed, course: [16, 26], block: [26, 52], tones: SANDSTONE, grime: 0.35, damp: 0.5, moss: 0.6, flaws: 4 }),
    { bump: 1.1 },
  );
}

// ── Re-tints ─────────────────────────────────────────────────────────────────────

/**
 * Re-tints a built model: every material it wears cloned with its colour multiplied, so a surface
 * of tone `from` comes out `to` (a mean shift: the texture's own grain and the vertex shading are
 * kept). ADR-0117's re-tinted kits: a model already baked, worn in another place's colour.
 */
export function retinted(model, from, to) {
  const a = color(from);
  const b = color(to);
  const k = [b.r / Math.max(1e-4, a.r), b.g / Math.max(1e-4, a.g), b.b / Math.max(1e-4, a.b)];
  const done = new Map();
  const swap = (m) => {
    if (!done.has(m)) {
      const c = m.clone();
      if (c.color) c.color.setRGB(c.color.r * k[0], c.color.g * k[1], c.color.b * k[2]);
      done.set(m, c);
    }
    return done.get(m);
  };
  model.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  return model;
}

/** The sandstone outcrop: the baked `rock` (nature.js) under a sun-bleached sandstone tint. */
export const outcrop = (seed) => retinted(rock(seed), shade(TONE.stone, 1.12), SANDSTONE.hi);

/** The bleached bones: the run's `bonePile` (tower.js) gone sun-white. */
export const bleachedBones = (seed) => retinted(bonePile(seed), mix("vellumDark", "barrowBrown", 0.2), BLEACHED);

// ── Glyphs ───────────────────────────────────────────────────────────────────────

/**
 * Carved glyphs in rows, drawn into a 2D context at (x, y) in cells of `cell` px: a seeded run of
 * simple sign shapes (an eye, a reed, a bird, water, a loop-cross, a disc, a seated figure, a
 * sickle), each cut as a dark groove with a pale lip below it, as low relief reads under a light
 * from above. Shared with the tomb kit's glyph panels and the sarcophagus (models/tomb.js).
 */
export function carveGlyphs(ctx, x0, y0, w, h, cell, seed, { groove = "rgba(20,14,8,0.62)", lip = "rgba(255,240,205,0.28)" } = {}) {
  const R = rng(seed);
  const signs = [eye, reed, bird, water, ankh, disc, seated, sickle, owl, feather];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const rows = Math.max(1, Math.floor(h / cell));
  const cols = Math.max(1, Math.floor(w / cell));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (R() < 0.08) continue;
      const sign = signs[Math.floor(R() * signs.length)];
      const cx = x0 + (c + 0.5) * (w / cols);
      const cy = y0 + (r + 0.5) * (h / rows);
      const s = cell * 0.36;
      for (const [style, dy] of [
        [lip, 1],
        [groove, 0],
      ]) {
        ctx.strokeStyle = style;
        ctx.fillStyle = style;
        ctx.lineWidth = Math.max(1, cell * 0.09);
        ctx.save();
        ctx.translate(cx, cy + dy);
        sign(ctx, s);
        ctx.restore();
      }
    }
  ctx.restore();
}
function eye(c, s) {
  c.beginPath();
  c.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, s * 0.22, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(-s * 0.2, s * 0.45);
  c.lineTo(-s * 0.35, s * 1.0);
  c.stroke();
}
function reed(c, s) {
  c.beginPath();
  c.moveTo(0, s);
  c.quadraticCurveTo(s * 0.15, 0, -s * 0.1, -s);
  c.moveTo(-s * 0.1, -s);
  c.quadraticCurveTo(s * 0.5, -s * 0.6, s * 0.35, -s * 0.1);
  c.stroke();
}
function bird(c, s) {
  c.beginPath();
  c.ellipse(0, s * 0.1, s * 0.55, s * 0.35, -0.2, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(s * 0.45, -s * 0.45, s * 0.2, 0, Math.PI * 2);
  c.moveTo(-s * 0.2, s * 0.45);
  c.lineTo(-s * 0.25, s);
  c.moveTo(s * 0.15, s * 0.45);
  c.lineTo(s * 0.1, s);
  c.moveTo(-s * 0.55, s * 0.1);
  c.lineTo(-s, s * 0.3);
  c.stroke();
}
function water(c, s) {
  c.beginPath();
  for (let i = 0; i <= 6; i++) {
    const x = -s + (i / 6) * 2 * s;
    const y = (i % 2 ? -1 : 1) * s * 0.25;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.stroke();
}
function ankh(c, s) {
  c.beginPath();
  c.ellipse(0, -s * 0.55, s * 0.28, s * 0.4, 0, 0, Math.PI * 2);
  c.moveTo(0, -s * 0.15);
  c.lineTo(0, s);
  c.moveTo(-s * 0.55, 0);
  c.lineTo(s * 0.55, 0);
  c.stroke();
}
function disc(c, s) {
  c.beginPath();
  c.arc(0, 0, s * 0.6, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, s * 0.15, 0, Math.PI * 2);
  c.fill();
}
function seated(c, s) {
  c.beginPath();
  c.arc(0, -s * 0.7, s * 0.22, 0, Math.PI * 2);
  c.moveTo(0, -s * 0.45);
  c.lineTo(0, s * 0.2);
  c.lineTo(s * 0.6, s * 0.2);
  c.lineTo(s * 0.6, s);
  c.moveTo(0, -s * 0.2);
  c.lineTo(s * 0.45, -s * 0.35);
  c.stroke();
}
function sickle(c, s) {
  c.beginPath();
  c.arc(0, 0, s * 0.7, Math.PI * 1.1, Math.PI * 1.9);
  c.moveTo(s * 0.55, -s * 0.4);
  c.lineTo(s * 0.2, s);
  c.stroke();
}
function owl(c, s) {
  c.beginPath();
  c.moveTo(-s * 0.4, s);
  c.lineTo(-s * 0.4, -s * 0.3);
  c.quadraticCurveTo(0, -s * 1.1, s * 0.4, -s * 0.3);
  c.lineTo(s * 0.4, s);
  c.stroke();
  c.beginPath();
  c.arc(-s * 0.13, -s * 0.35, s * 0.1, 0, Math.PI * 2);
  c.arc(s * 0.13, -s * 0.35, s * 0.1, 0, Math.PI * 2);
  c.fill();
}
function feather(c, s) {
  c.beginPath();
  c.ellipse(0, -s * 0.1, s * 0.22, s * 0.85, 0.15, 0, Math.PI * 2);
  c.moveTo(0, s * 0.7);
  c.lineTo(0, s);
  c.stroke();
}

/**
 * A carved face's texture, colour and bump: dressed sandstone, a sunk border, a disc with spread
 * wings in the lunette (`top`, for a round-headed stele), and rows of glyphs under it.
 */
function carvedFace(w, h, seed, { top = false, lift = 1 } = {}) {
  const col = mkCanvas(w, h);
  const bmp = mkCanvas(w, h);
  const c = col.getContext("2d");
  const b = bmp.getContext("2d");
  const img = c.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const m = fbm(x / 14, y / 14, seed, 4);
      const pit = vnoise(x / 2, y / 2, seed + 1) > 0.84 ? 0.8 : 1;
      const px = shade(mix(SANDSTONE.lo, SANDSTONE.hi, 0.3 + 0.5 * m), lift * (0.82 + 0.28 * m) * pit);
      const i = (y * w + x) * 4;
      img.data[i] = px[0];
      img.data[i + 1] = px[1];
      img.data[i + 2] = px[2];
      img.data[i + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  b.fillStyle = "rgb(150,150,150)";
  b.fillRect(0, 0, w, h);
  const m = Math.round(w * 0.08);
  // the sunk border
  for (const [ctx, style] of [
    [c, "rgba(40,28,14,0.35)"],
    [b, "rgb(70,70,70)"],
  ]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = Math.max(2, w * 0.025);
    ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  }
  let y0 = m * 1.6;
  if (top) {
    // the winged disc
    const cx = w / 2;
    const cy = m * 2.6;
    for (const [ctx, groove] of [
      [c, "rgba(30,20,10,0.55)"],
      [b, "rgb(40,40,40)"],
    ]) {
      ctx.strokeStyle = groove;
      ctx.fillStyle = groove;
      ctx.lineWidth = Math.max(1.5, w * 0.02);
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.07, 0, Math.PI * 2);
      ctx.fill();
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          ctx.moveTo(cx + sx * w * 0.09, cy + k * w * 0.018 - w * 0.02);
          ctx.quadraticCurveTo(cx + sx * w * 0.24, cy - w * 0.03 + k * w * 0.02, cx + sx * w * (0.36 - k * 0.05), cy + k * w * 0.03);
        }
        ctx.stroke();
      }
    }
    y0 = cy + w * 0.14;
  }
  const cell = Math.round(w * 0.16);
  carveGlyphs(c, m * 1.6, y0, w - 3.2 * m, h - y0 - m * 1.8, cell, seed + 5);
  carveGlyphs(b, m * 1.6, y0, w - 3.2 * m, h - y0 - m * 1.8, cell, seed + 5, { groove: "rgb(30,30,30)", lip: "rgb(200,200,200)" });
  return stoneMat({ map: canvasTexture(col), bump: canvasTexture(bmp) }, { bump: 1.6 });
}

// ── Sand ─────────────────────────────────────────────────────────────────────────

/** Stands `obj` on the ground at (x, z). */
const placed = (obj, x, z) => {
  obj.position.set(x, 0, z);
  return obj;
};

/**
 * A heap of drifted sand: a disc pushed up into a smooth mound, `w` × `d` across and `h` high,
 * lopsided by `seed` (steeper on its lee), its rim feathered flat to the ground so it never shows a
 * lip. The dune, and the drifts at the foot of the kit's big pieces.
 */
export function sandMound(w, d, h, seed, { lean = 0.35, rough = 0.06 } = {}) {
  const D = desertMaterials();
  // a disc of rings round its centre, fine enough for a smooth crest
  const rings = 10;
  const pos = [];
  const idx = [];
  const segs = 40;
  pos.push(0, 0, 0);
  for (let r = 1; r <= rings; r++)
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      pos.push((Math.cos(a) * r) / rings / 2, 0, (Math.sin(a) * r) / rings / 2);
    }
  for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let r = 1; r < rings; r++)
    for (let s = 0; s < segs; s++) {
      const a = 1 + (r - 1) * segs + s;
      const b2 = 1 + (r - 1) * segs + ((s + 1) % segs);
      const c = 1 + r * segs + s;
      const e = 1 + r * segs + ((s + 1) % segs);
      idx.push(a, b2, e, a, e, c);
    }
  const R = rng(seed);
  const ox = (R() - 0.5) * 0.2;
  const oz = (R() - 0.5) * 0.2;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(pos);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] * 2;
    const z = p[i + 2] * 2;
    const r = Math.hypot(x, z);
    // the crest shifted to windward, the lee falling away steeper
    const t = Math.max(0, 1 - Math.hypot(x - ox - lean * 0.3, z - oz) / 1.1);
    const body = smoothstep(0, 1, t) * (1 - smoothstep(0.85, 1, r));
    const n = (fbm(x * 2 + seed, z * 2, seed, 3) - 0.5) * rough;
    p[i] = (x * w) / 2;
    p[i + 1] = Math.max(0, h * body + n * body);
    p[i + 2] = (z * d) / 2;
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  const uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0, j = 0; i < p.length; i += 3, j += 2) {
    uv[j] = p[i] * 0.9;
    uv[j + 1] = p[i + 2] * 0.9;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  slopeLit(g);
  return new THREE.Mesh(g, D.sandShaded);
}

/**
 * The slope's light baked into a sand surface's vertex colours (guideline: shading first, before
 * any light-map): a face turned to the key light lifts, the lee darkens, so a low mound still
 * reads as a mound from above. `g` has its normals; the sand's `sandShaded` material reads the
 * colours.
 */
function slopeLit(g) {
  const n = g.attributes.normal;
  const L = new THREE.Vector3(...KEY_LIGHT).normalize();
  const cols = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const lit = n.getX(i) * L.x + n.getY(i) * L.y + n.getZ(i) * L.z;
    const v = 0.62 + 0.55 * Math.max(0, Math.min(1, (lit - 0.55) / 0.45));
    cols.set([v, v, v * 0.97], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
}

/** A dune mound, low and walk-over (FS-RSRDG §A R9): a long soft hump of sand, never a wall. */
export function dune(seed) {
  const R = rng(seed);
  const g = new THREE.Group();
  const w = 2.2 + R() * 0.6;
  const d = 1.3 + R() * 0.4;
  const m = sandMound(w, d, 0.42 + R() * 0.1, seed, { lean: 0.5 });
  m.rotation.y = (R() - 0.5) * 0.6;
  g.add(m);
  // a smaller hump shouldering off one end
  const s = sandMound(w * 0.5, d * 0.6, 0.22, seed + 3, { lean: 0.3 });
  s.position.set(w * 0.42 * (R() > 0.5 ? 1 : -1), 0, (R() - 0.5) * 0.3);
  g.add(s);
  return g;
}

/** A dune ripple: three or four long, very low ridges of wind-laid sand, flat enough to walk through. */
export function duneRipple(seed) {
  const R = rng(seed);
  const g = new THREE.Group();
  const n = 3 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    // each ridge a long, thin drift of sand, its crest a hand high, lying across the wind
    const ridge = sandMound(1.1 + R() * 0.5, 0.26, 0.05 + R() * 0.02, seed * 7 + i, { lean: 0.6, rough: 0.02 });
    ridge.position.set((R() - 0.5) * 0.25, 0, (i - (n - 1) / 2) * 0.32);
    ridge.rotation.y = (R() - 0.5) * 0.18;
    g.add(ridge);
  }
  return g;
}

// ── The kit ──────────────────────────────────────────────────────────────────────

/** The mastaba's footprint and height, in tile edges: big, the door gate's frame (FS-RSRDG §F R39). */
export const MASTABA = { w: 3.4, d: 2.6, h: 1.9 };

/**
 * A battered box: a block whose four walls lean in toward a smaller top, as a mastaba's do. `inset`
 * is how far each top edge stands in from its foot.
 */
function battered(w, d, h, inset, mats) {
  const geo = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * inset);
      p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * inset);
    }
  }
  geo.computeVertexNormals();
  return part(geo, mats, { y: h / 2 });
}

/**
 * The mastaba: a flat-topped bench tomb of coursed sandstone whose walls lean in, a cornice round
 * its top, its south face (toward the viewer's left) cut by a sunken doorway: a deep recess under a
 * lintel carved with a winged disc, framed by two jambs in a stepped false-door surround, its dark
 * mouth where the door gate stands. Sand has drifted against its foot and a fallen block lies by it.
 */
export function mastaba(seed = 1) {
  const D = desertMaterials();
  const R = rng(seed);
  const { w, d, h } = MASTABA;
  const g = new THREE.Group();
  const inset = 0.18;
  const faceX = sandstoneFace(w, h, 6200, seed);
  const faceZ = sandstoneFace(d, h, 6210, seed);
  const top = D.stoneLight;
  // the core, walls leaning in: [+x, -x, +y, -y, +z, -z]
  g.add(battered(w, d, h, inset, [faceZ, faceZ, top, top, faceX, faceX]));
  // the cornice: a projecting course at the top and a low parapet
  g.add(part(new THREE.BoxGeometry(w - 2 * inset + 0.12, 0.14, d - 2 * inset + 0.12), D.stoneLight, { y: h + 0.07 }));
  g.add(part(new THREE.BoxGeometry(w - 2 * inset - 0.1, 0.1, d - 2 * inset - 0.1), D.stone, { y: h + 0.19 }));
  // a plinth course at the foot
  g.add(part(roughBox(w + 0.1, 0.16, d + 0.1, seed + 5, 0.03), D.stoneDark, { y: 0.08 }));

  // the doorway in the south face (+z): the face leans in, so the surround stands on the plinth and
  // leans with it; the recess is a dark box sunk into the core
  const zf = d / 2;
  const lean = Math.atan2(inset, h);
  const door = new THREE.Group();
  door.position.set(0, 0, zf);
  door.rotation.x = -lean;
  g.add(door);
  const dw = 0.95;
  const dh = 1.5;
  // the stepped false-door surround, two orders proud of the face
  door.add(part(new THREE.BoxGeometry(dw + 0.62, dh + 0.34, 0.08), D.stone, { y: (dh + 0.34) / 2 + 0.12, z: 0.02 }));
  door.add(part(new THREE.BoxGeometry(dw + 0.34, dh + 0.16, 0.08), D.stoneLight, { y: (dh + 0.16) / 2 + 0.12, z: 0.08 }));
  // the jambs and the lintel, carved
  const jamb = carvedFace(48, 160, 6230 + seed);
  for (const sx of [-1, 1]) door.add(part(new THREE.BoxGeometry(0.16, dh, 0.14), [D.stone, D.stone, D.stone, D.stone, jamb, D.stone], { x: sx * (dw / 2 + 0.08), y: dh / 2 + 0.12, z: 0.12 }));
  const lintel = carvedFace(160, 48, 6240 + seed, { top: true });
  door.add(part(new THREE.BoxGeometry(dw + 0.44, 0.3, 0.16), [D.stone, D.stone, D.stone, D.stone, lintel, D.stone], { y: dh + 0.12 + 0.15, z: 0.13 }));
  // the drum over the door: a rolled stone, as a false door carries
  door.add(part(new THREE.CylinderGeometry(0.07, 0.07, dw, 12), D.stoneDark, { y: dh + 0.06, z: 0.12, rz: Math.PI / 2 }));
  // the dark mouth, sunk deep, and its sill
  door.add(part(new THREE.BoxGeometry(dw, dh - 0.05, 0.5), D.hollow, { y: (dh - 0.05) / 2 + 0.12, z: -0.1 }));
  door.add(part(new THREE.BoxGeometry(dw + 0.1, 0.06, 0.32), D.stoneDark, { y: 0.15, z: 0.12 }));
  // sand drifted against the foot: deepest at the corners and the back, the doorway swept clear
  for (const [x, z, sw, sd, sh] of [
    [-w / 2, -d / 2 + 0.2, 1.6, 1.2, 0.5],
    [w / 2 - 0.1, -d / 2 + 0.3, 1.4, 1.1, 0.42],
    [w / 2 + 0.05, d / 2 - 0.3, 1.0, 0.9, 0.3],
    [-w / 2 - 0.05, d / 2 - 0.25, 1.1, 0.9, 0.34],
    [-w / 2 + 0.3, d / 2 + 0.05, 0.9, 0.5, 0.18],
    [w / 2 - 0.3, d / 2 + 0.05, 0.8, 0.5, 0.16],
  ])
    g.add(placed(sandMound(sw, sd, sh, seed * 31 + Math.round(x * 10 + z * 3)), x, z));
  // a fallen cornice block by the east corner, half in the sand
  g.add(part(roughBox(0.42, 0.22, 0.3, seed + 9, 0.1), D.stoneLight, { x: w / 2 + 0.35, y: 0.08, z: d / 2 - 0.1, ry: 0.5 + R() * 0.3, rz: 0.15 }));
  return g;
}

/**
 * The obelisk: a tall four-sided shaft tapering to a pyramidion capped in tarnished brass, its
 * faces carved with a column of glyphs, on a two-step plinth half lost in the sand.
 */
export function obelisk(seed = 1) {
  const D = desertMaterials();
  const g = new THREE.Group();
  const H = 3.3 - (seed - 1) * 0.45;
  const b0 = 0.46;
  const b1 = 0.3;
  const face = carvedFace(48, 320, 6300 + seed, { lift: 1.05 });
  const geo = new THREE.CylinderGeometry(b1 / Math.SQRT2, b0 / Math.SQRT2, H, 4, 1, true);
  geo.rotateY(Math.PI / 4);
  const shaft = part(geo, face, { y: 0.42 + H / 2 });
  g.add(shaft);
  const cap = new THREE.ConeGeometry(b1 / Math.SQRT2, 0.32, 4);
  cap.rotateY(Math.PI / 4);
  g.add(part(cap, D.brass, { y: 0.42 + H + 0.16 }));
  g.add(part(roughBox(0.9, 0.22, 0.9, seed + 3, 0.03), D.stoneDark, { y: 0.11 }));
  g.add(part(roughBox(0.66, 0.2, 0.66, seed + 4, 0.03), D.stone, { y: 0.32 }));
  g.add(placed(sandMound(1.4, 1.2, 0.22, seed + 7, { lean: 0.6 }), -0.2, -0.25));
  return g;
}

/**
 * The half-buried statue: a king's head and shoulders out of the sand, as the desert took the rest
 * of him. A striped headcloth falling to the shoulders behind a long, calm face, its nose broken
 * away, a false beard under the chin, the shoulders' tops and a broad collar just clearing the dune
 * heaped round him. He leans a little, as a thing does that has sunk for a thousand years.
 */
export function halfBuriedStatue(seed = 1) {
  const D = desertMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const k = new THREE.Group();
  g.add(k);
  // sunk askew: a little forward and over, turned off the viewer by its seed
  k.rotation.set(0.1, (R() - 0.5) * 0.7, (R() - 0.5) * 0.24);
  const S = D.stone;
  const L = D.stoneLight;
  const N = D.nemes;
  // the shoulders' tops and the broad collar, just clearing the sand
  k.add(part(new THREE.SphereGeometry(0.5, 20, 12), S, { y: 0.12, sx: 2.0, sy: 0.62, sz: 0.95 }));
  k.add(part(new THREE.CylinderGeometry(0.42, 0.78, 0.26, 24, 1), D.collar, { y: 0.36, sz: 0.72 }));
  k.add(part(new THREE.CylinderGeometry(0.24, 0.3, 0.36, 14), S, { y: 0.6 }));
  // the head
  const hy = 1.08;
  k.add(part(new THREE.SphereGeometry(0.3, 18, 14), S, { y: hy, sx: 0.98, sy: 1.15, sz: 1.0 }));
  // the headcloth: a cap over the crown and the back of the head, the lappets either side of the
  // face falling to the collar, flaring as they go, all in its stripes
  const cap = new THREE.SphereGeometry(0.36, 20, 12, Math.PI * 0.12, Math.PI * 1.76, 0, Math.PI * 0.55);
  cap.rotateY(Math.PI / 2);
  k.add(part(cap, N, { y: hy + 0.02, sy: 1.05, sz: 1.08, z: -0.03 }));
  k.add(part(new THREE.BoxGeometry(0.6, 0.62, 0.2), N, { y: hy - 0.26, z: -0.2 }));
  for (const sx of [-1, 1]) {
    const lappet = new THREE.BoxGeometry(0.17, 0.66, 0.12);
    const p = lappet.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setX(i, p.getX(i) + sx * 0.06);
    lappet.computeVertexNormals();
    k.add(part(lappet, N, { x: sx * 0.33, y: hy - 0.28, z: 0.06, rz: sx * 0.06 }));
  }
  // the band over the brow and the rearing serpent at its middle
  k.add(part(new THREE.TorusGeometry(0.31, 0.03, 6, 24, Math.PI), L, { y: hy + 0.13, z: 0.0, rx: -0.12, rz: 0 }));
  k.add(part(new THREE.CylinderGeometry(0.025, 0.04, 0.14, 8), L, { y: hy + 0.22, z: 0.3, rx: 0.2 }));
  // the face: long and calm, set forward in the frame of the cloth
  k.add(part(new THREE.SphereGeometry(0.25, 18, 14), L, { y: hy - 0.04, z: 0.13, sx: 0.92, sy: 1.22, sz: 0.85 }));
  for (const sx of [-1, 1]) {
    // brow ridge, the eye as a shadowed hollow under it, a long painted line to the temple
    k.add(part(new THREE.BoxGeometry(0.13, 0.028, 0.05), L, { x: sx * 0.09, y: hy + 0.06, z: 0.32, rz: -sx * 0.1 }));
    k.add(part(new THREE.SphereGeometry(0.045, 10, 8), D.stoneDark, { x: sx * 0.09, y: hy + 0.0, z: 0.31, sy: 0.55, sx: 1.4 }));
    k.add(part(new THREE.SphereGeometry(0.06, 10, 8), L, { x: sx * 0.25, y: hy - 0.02, z: 0.07, sx: 0.4, sy: 1.2 }));
  }
  // the nose broken away to a rough stump, the full lips, the false beard under the chin
  k.add(part(roughBox(0.07, 0.11, 0.07, seed + 11, 0.35), D.stoneDark, { y: hy - 0.08, z: 0.35 }));
  k.add(part(new THREE.SphereGeometry(0.06, 10, 6), L, { y: hy - 0.2, z: 0.31, sx: 1.4, sy: 0.45 }));
  k.add(part(new THREE.CylinderGeometry(0.06, 0.04, 0.26, 8), N, { y: hy - 0.4, z: 0.27, rx: 0.3 }));
  // the dune heaped round him, deepest behind and to the lee
  g.add(sandMound(2.4, 1.9, 0.4, seed + 3, { lean: 0.45 }));
  g.add(placed(sandMound(1.3, 1.1, 0.55, seed + 5, { lean: 0.3 }), 0.25, -0.5));
  return scaled(g, 1.4);
}

/**
 * The carved stele: an upright round-headed slab of sandstone, a winged disc in its lunette and
 * rows of glyphs below, set in a low base. `squat` is the well-stone (FS-RSRDG §E R32): the same
 * stone cut short and broad, its glyphs worn.
 */
export function stele(seed = 1, { squat = false } = {}) {
  const D = desertMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const w = squat ? 0.78 : 0.6;
  const h = squat ? 0.62 : 1.35;
  const t = squat ? 0.26 : 0.17;
  const face = carvedFace(64, Math.round((64 * h) / w), 6400 + seed, { top: !squat, lift: squat ? 0.95 : 1.05 });
  const slab = new THREE.Group();
  slab.rotation.set(squat ? 0 : (R() - 0.5) * 0.08, (R() - 0.5) * 0.3, squat ? 0 : (R() - 0.5) * 0.1);
  g.add(slab);
  // the body, and its round head as a half-disc of the same thickness
  // squat, a block with a worn, rounded-off top; upright, a body with a round head: a disc of the
  // slab's thickness on its top, the disc's lower half inside it
  const body = squat ? h : h - w / 2;
  slab.add(part(squat ? roughBox(w, body, t, seed + 7, 0.04) : new THREE.BoxGeometry(w, body, t), squat ? D.stone : [D.stone, D.stone, D.stone, D.stone, face, D.stone], { y: 0.14 + body / 2 }));
  if (squat) slab.add(part(new THREE.BoxGeometry(w * 0.92, 0.02, 0.01), face, { y: 0.14 + body / 2, z: t / 2 + 0.012, sy: body / 0.02 * 0.8 }));
  else {
    const headGeo = new THREE.CylinderGeometry(w / 2, w / 2, t, 24);
    headGeo.rotateX(Math.PI / 2);
    slab.add(part(headGeo, D.stone, { y: 0.14 + body }));
  }
  // the base
  g.add(part(roughBox(w + 0.22, 0.16, t + 0.2, seed + 3, 0.05), D.stoneDark, { y: 0.08 }));
  if (!squat) g.add(placed(sandMound(1.0, 0.7, 0.12, seed + 5), 0.1, -0.2));
  return g;
}

/**
 * A date palm: a tall trunk of stacked leaf-bases leaning and curving, a crown of long arched
 * fronds, the old ones hanging dry and brown under the green, and clusters of dates under the crown.
 */
export function palm(seed = 1) {
  const D = desertMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const H = 3.2 + R() * 0.6;
  const lean = (R() - 0.5) * 0.5;
  const yaw = R() * Math.PI * 2;
  const tip = V3(Math.cos(yaw) * lean, H, Math.sin(yaw) * lean);
  const curve = new THREE.QuadraticBezierCurve3(V3(0, 0, 0), V3(-tip.x * 0.3, H * 0.5, -tip.z * 0.3), tip);
  const trunk = new THREE.TubeGeometry(curve, 24, 1, 10, false);
  const p = trunk.attributes.position;
  const v = new THREE.Vector3();
  // taper from a swollen foot to the crown (the tube's radius is 1: scale each ring by its height)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = Math.min(1, Math.max(0, v.y / H));
    const c = curve.getPointAt(t);
    const r = 0.16 - 0.05 * t + 0.08 * (1 - smoothstep(0, 0.12, t));
    p.setXYZ(i, c.x + (v.x - c.x) * r, v.y, c.z + (v.z - c.z) * r);
  }
  trunk.computeVertexNormals();
  g.add(new THREE.Mesh(trunk, D.trunk));
  // the crown's boss
  g.add(part(new THREE.SphereGeometry(0.17, 10, 8), D.trunk, { x: tip.x, y: tip.y, z: tip.z }));
  // fronds: a spine arching out and down, leaflets in pairs along it, as one ribbon of triangles
  const fronds = 18;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + R() * 0.3;
    const dry = f % 4 === 3;
    const rise = dry ? -1.1 - R() * 0.3 : 0.55 - R() * 0.9;
    const len = (dry ? 1.0 : 1.45) + R() * 0.35;
    g.add(frond(tip, a, rise, len, dry, seed * 13 + f, D));
  }
  // date clusters hanging under the crown
  for (let k = 0; k < 3; k++) {
    const a = R() * Math.PI * 2;
    const cl = new THREE.Group();
    for (let i = 0; i < 14; i++)
      cl.add(part(new THREE.SphereGeometry(0.035, 6, 5), D.dates, { x: (R() - 0.5) * 0.12, y: -R() * 0.28, z: (R() - 0.5) * 0.12, sy: 1.4 }));
    cl.position.set(tip.x + Math.cos(a) * 0.15, tip.y - 0.15, tip.z + Math.sin(a) * 0.15);
    g.add(cl);
  }
  return g;
}

/** One frond: a spine from `at` out along `a`, rising by `rise` then drooping, its leaflets in pairs. */
function frond(at, a, rise, len, dry, seed, D) {
  const R = rng(seed);
  const dir = V3(Math.cos(a), 0, Math.sin(a));
  const pts = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const out = len * t;
    const y = rise * t * len * 0.6 - 0.9 * t * t * len * 0.55;
    pts.push(V3(at.x + dir.x * out, at.y + y, at.z + dir.z * out));
  }
  const side = V3(-dir.z, 0, dir.x);
  const pos = [];
  const col = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const along = new THREE.Vector3().subVectors(p1, p0).normalize();
    const leaf = 0.4 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.05;
    for (const s of [-1, 1]) {
      // a leaflet: a long thin triangle from the spine, drooping outward
      const droop = -0.35 - 0.2 * R();
      const tipP = p0.clone().addScaledVector(side, s * leaf).addScaledVector(along, leaf * 0.5).add(V3(0, droop * leaf, 0));
      const w = 0.04;
      pos.push(p0.x, p0.y, p0.z, p0.x + along.x * w * 2, p0.y + along.y * w * 2, p0.z + along.z * w * 2, tipP.x, tipP.y, tipP.z);
      const shadeBase = dry ? 0.85 : 0.75 + 0.35 * R();
      const lite = shadeBase * (0.9 + 0.3 * t);
      for (let k = 0; k < 3; k++) col.push(k === 2 ? lite * 1.1 : shadeBase * 0.7, k === 2 ? lite * 1.1 : shadeBase * 0.7, k === 2 ? lite : shadeBase * 0.65);
    }
  }
  // the spine itself
  const spine = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.02, 4, false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = dry ? D.frond.clone() : D.frond;
  if (dry) mat.color = color(FROND_DRY);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, mat));
  g.add(new THREE.Mesh(spine, dry ? new THREE.MeshStandardMaterial({ color: color(FROND_DRY), roughness: 1 }) : new THREE.MeshStandardMaterial({ color: color(shade(FROND, 0.8)), roughness: 1 })));
  return g;
}

/** Reeds at the oasis's edge: a dense clump of tall blades and a few brown seed heads on stems. */
export function reeds(seed = 1) {
  const D = desertMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const pos = [];
  const col = [];
  const blades = 34 + Math.floor(R() * 10);
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.28;
    const bx = Math.cos(a) * d;
    const bz = Math.sin(a) * d;
    const h = 0.6 + R() * 0.55;
    const lean = (R() - 0.5) * 0.5;
    const yaw = R() * Math.PI;
    const w = 0.022 + R() * 0.012;
    const cx = Math.cos(yaw) * w;
    const cz = Math.sin(yaw) * w;
    const tx = bx + Math.cos(a) * lean * h;
    const tz = bz + Math.sin(a) * lean * h;
    pos.push(bx - cx, 0, bz - cz, bx + cx, 0, bz + cz, tx, h, tz);
    const dark = 0.5 + R() * 0.15;
    const lite = 0.95 + R() * 0.3;
    col.push(dark, dark, dark * 0.9, dark, dark, dark * 0.9, lite, lite, lite * 0.9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, D.reed));
  // seed heads: a thin stem and a brown cigar at its top
  for (let i = 0; i < 4 + Math.floor(R() * 3); i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.2;
    const h = 0.9 + R() * 0.35;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const top = V3(x + (R() - 0.5) * 0.1, h, z + (R() - 0.5) * 0.1);
    g.add(rod(V3(x, 0, z), top, 0.008, 0.006, D.reed, 4));
    g.add(part(new THREE.CapsuleGeometry(0.022, 0.1, 3, 6), D.reedHead, { x: top.x, y: top.y - 0.02, z: top.z }));
  }
  return g;
}

/** Dry scrub: a low, thorny, twiggy bush, its few small leaves grey-green and dusty. */
export function scrub(seed = 1) {
  const D = desertMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const leaves = [];
  const branch = (from, dir, len, r, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    g.add(rod(from, to, r, r * 0.65, D.scrubWood, 5));
    if (depth <= 1) leaves.push(to);
    if (depth === 0) return;
    const n = 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(V3((R() - 0.5) * 1.2, R() * 0.4, (R() - 0.5) * 1.2)).normalize();
      branch(to, d, len * (0.6 + R() * 0.2), r * 0.65, depth - 1);
    }
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + R();
    const foot = V3(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06);
    branch(foot, V3(Math.cos(a) * 0.45, 0.9, Math.sin(a) * 0.45).normalize(), 0.16 + R() * 0.06, 0.022, 3);
  }
  // sparse leaf cards at the twig ends, small and dusty
  for (const p of leaves)
    if (R() > 0.45) g.add(part(new THREE.PlaneGeometry(0.15, 0.15), D.scrubLeaf, { x: p.x, y: p.y, z: p.z, rx: R() * 3, ry: R() * 3 }));
  return g;
}

// ── FS-J08ZC §E R27 (I-J08ZC-1): the wild edge's sandstone ───────────────────────

/**
 * The bedded sandstone's texture: `px` texture px a tile edge, `w` tile edges across (it tiles
 * across, so a run of cliffs carries its beds over every join) and `h` up.
 */
const BEDS = { px: 64, w: 2, h: 4 };

/**
 * Bedded sandstone, the mesa's and the cliff's face: horizontal beds of the sandstone's own tones,
 * each with a dark parting under it, the harder beds paler; joints down each bed, desert varnish
 * streaking down, and the foot scoured pale. Tiles across (every noise on a period).
 */
function bedsTexture(seed) {
  const R = rng(seed);
  const beds = [];
  for (let y = 0; y < BEDS.h; ) {
    const t = 0.07 + R() * 0.2;
    beds.push({ y0: y, y1: y + t, tone: R(), hard: R() > 0.68 });
    y += t;
  }
  const W = BEDS.px * BEDS.w;
  const H = BEDS.px * BEDS.h;
  const VARNISH = mix("barrowBrown", "barrowDeep", 0.3);
  return pixelTexture(W, H, (x, py) => {
    const u = x / BEDS.px;
    const h = (H - 1 - py) / BEDS.px;
    // the beds wave a little along the face
    const hw = h + (fbm(u * 2, h * 0.5, seed + 1, 3, 4) - 0.5) * 0.1;
    const k = beds.findIndex((b) => hw < b.y1);
    const bed = beds[k < 0 ? beds.length - 1 : k];
    let c = mix(SANDSTONE.lo, SANDSTONE.hi, 0.15 + 0.7 * bed.tone);
    if (bed.hard) c = mix(c, BLEACHED, 0.25);
    let v = 0.84 + 0.28 * fbm(u * 8, h * 8, seed + 2, 3, 16);
    if (hw - bed.y0 < 0.018) v *= 0.72;
    // the joints: near-vertical cracks, each bed's its own, so they break at the partings
    if (Math.abs(vnoise(u * 4, hw * 0.35, seed + 3 + k, 8) - 0.5) < 0.012) v *= 0.62;
    c = mix(c, VARNISH, 0.32 * smoothstep(0.58, 0.75, fbm(u * 10, h * 0.5, seed + 4, 2, 20)));
    c = mix(c, SANDSTONE.damp, 0.3 * smoothstep(0.6, 0, h));
    return shade(c, v);
  });
}

/** The tops of the beds, bleached stone under a dusting of drifted sand. Tiles both ways. */
function capTexture(seed) {
  return pixelTexture(128, 128, (x, y) => {
    const m = fbm(x / 16, y / 16, seed, 4, 8);
    const sand = smoothstep(0.42, 0.66, fbm(x / 32, y / 32, seed + 1, 3, 4));
    const c = mix(mix(SANDSTONE.mid, BLEACHED, 0.45), SAND, 0.6 * sand);
    const grit = vnoise(x / 2, y / 2, seed + 2, 64) > 0.84 ? 0.84 : 1;
    return shade(c, (0.86 + 0.24 * m) * grit);
  });
}

let WILD = null;

/**
 * The wild sandstone's materials, built once per bake; double-sided, so a cut end never shows
 * through. Always after the kit's own (`desertMaterials`): where a face meets the talus or a block
 * at one depth, the renderer breaks the tie by material id, so a bake of this group alone and one
 * of the whole catalogue must make them in one order.
 */
function wildMaterials() {
  if (WILD) return WILD;
  desertMaterials();
  WILD = {
    beds: textured(bedsTexture(6301), { rough: 0.95, bump: 1.2, side: THREE.DoubleSide }),
    cap: textured(capTexture(6311), { rough: 0.95, bump: 0.8, side: THREE.DoubleSide }),
  };
  return WILD;
}

/**
 * Collects one mesh's vertices and its triangles in two material groups, 0 the bedded faces and 1
 * the tops (`wildMaterials`). A quad `a b c d` runs along its lower edge, then back along its upper.
 */
function meshBuilder() {
  const pos = [];
  const uv = [];
  const groups = [[], []];
  return {
    v(x, y, z, u, w) {
      pos.push(x, y, z);
      uv.push(u, w);
      return pos.length / 3 - 1;
    },
    tri(k, a, b, c) {
      groups[k].push(a, b, c);
    },
    quad(k, a, b, c, d) {
      groups[k].push(a, b, c, a, c, d);
    },
    mesh() {
      const W = wildMaterials();
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex([...groups[0], ...groups[1]]);
      g.addGroup(0, groups[0].length, 0);
      g.addGroup(groups[0].length, groups[1].length, 1);
      g.computeVertexNormals();
      return new THREE.Mesh(g, [W.beds, W.cap]);
    },
  };
}

/**
 * A wall of bedded sandstone stood along `path`, bed on bed (`beds`, foot first: `{ y0, y1 }`, and
 * for a stepped mass `scale` and `at`, the bed's outline drawn to that scale about `at`). A path
 * point is `{ x, z, nx, nz, u }`: where it stands, its outward normal, and the texture's u there; the
 * path runs with its outside on its left as seen from above, so each face looks out. `off(p, y,
 * bed, t)` is how far the face stands out (or, negative, in) from the path at height `y`, `t` up its
 * bed. Each bed is its own band of faces, so the step from one to the next is a crisp ledge, its
 * top in the tops' material. Returns each bed's top row of vertices (positions), the last the top's.
 */
function beddedWalls(B, path, beds, off) {
  const ROWS = 4;
  const at = (p, bed, o, y) => {
    const s = bed.scale ?? 1;
    const [cx, cz] = bed.at ?? [0, 0];
    return [cx + p.x * s + p.nx * o, y, cz + p.z * s + p.nz * o];
  };
  const tops = [];
  let below = null;
  for (const bed of beds) {
    const rows = [];
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const y = bed.y0 + (bed.y1 - bed.y0) * t;
      rows.push(path.map((p) => at(p, bed, off(p, y, bed, t), y)));
    }
    // the ledge from the bed below's top to this bed's foot
    if (below) {
      const a = below.map(([x, y, z]) => B.v(x, y, z, x / BEDS.w, z / BEDS.w));
      const b = rows[0].map(([x, y, z]) => B.v(x, y, z, x / BEDS.w, z / BEDS.w));
      for (let i = 0; i + 1 < path.length; i++) B.quad(1, a[i], a[i + 1], b[i + 1], b[i]);
    }
    const idx = rows.map((row) => row.map(([x, y, z], i) => B.v(x, y, z, path[i].u, y / BEDS.h)));
    for (let r = 0; r + 1 < idx.length; r++)
      for (let i = 0; i + 1 < path.length; i++) B.quad(0, idx[r][i], idx[r][i + 1], idx[r + 1][i + 1], idx[r + 1][i]);
    below = rows[ROWS];
    tops.push(rows);
  }
  return tops;
}

/**
 * A skirt of drifted sand and scree at a wall's foot, along `foot` (each `{ x, z, nx, nz }`, as
 * `beddedWalls`' path): `profile` the rows out from the foot, `[out, high]` each, raised by
 * `lift(p, k)`. Lit by its slope, as the dunes are.
 */
function talus(foot, profile, lift) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (const [k, [out, high]] of profile.entries())
    for (const p of foot) {
      const x = p.x + p.nx * out;
      const z = p.z + p.nz * out;
      pos.push(x, Math.max(0, high + lift(p, k)), z);
      uv.push(x * 0.9, z * 0.9);
    }
  const n = foot.length;
  for (let k = 0; k + 1 < profile.length; k++)
    for (let i = 0; i + 1 < n; i++) {
      const a = k * n + i;
      const b = (k + 1) * n + i;
      idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  slopeLit(g);
  return new THREE.Mesh(g, desertMaterials().sandShaded);
}

/** A few fallen blocks of the bedded stone, `at` each `[x, z, size]`, half sunk in the sand. */
function fallenBlocks(g, at, seed) {
  const D = desertMaterials();
  const R = rng(seed);
  for (const [x, z, s] of at) {
    const w = s * (0.8 + R() * 0.5);
    const h = s * (0.45 + R() * 0.3);
    g.add(part(roughBox(w, h, s * (0.7 + R() * 0.4), seed + Math.round(x * 31 + z * 17), 0.14), R() > 0.5 ? D.stone : D.stoneLight, { x, y: h * 0.32, z, ry: R() * Math.PI, rz: (R() - 0.5) * 0.4 }));
  }
}

/** The mesa's measures by variant: its footprint's half-widths and its height, in tile edges. */
const MESA = [
  { rx: 1.7, rz: 1.45, h: 2.1 },
  { rx: 1.45, rz: 1.8, h: 2.5 },
  // a butte on its bench: the lower beds broad, the upper stood back on them
  { rx: 1.9, rz: 1.65, h: 2.4, bench: 0.85 },
];

/**
 * The sandstone mesa (FS-J08ZC §E R27): a flat-topped mass of bedded sandstone some three or four
 * tiles across, bed on bed, each harder bed standing proud of the softer under it and a pale
 * caprock over all; its sides cut by gullies, its foot lost in a skirt of drifted sand and fallen
 * blocks, its top bleached and dusted with sand, a tuft of scrub clinging there. Sun-bleached, as
 * the south is (ADR-0116). Three variants (`MESA`): a broad mesa, a taller narrower one, and a
 * butte stood back on its own bench. It stands in the wild band only, far from any player.
 */
export function wildMesa(seed = 1) {
  const R = rng(6400 + seed * 13);
  const { rx, rz, h: H, bench } = MESA[(seed - 1) % MESA.length];
  const g = new THREE.Group();

  // the outline: an ellipse worn ragged, a few lobes and bays
  const waves = [2, 3, 4, 5, 7].map((k) => ({ k, a: (0.16 / k) * (0.5 + R()), p: R() * Math.PI * 2 }));
  const N = 96;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    // clockwise seen from above, so the faces look out
    const th = (-2 * Math.PI * i) / N;
    const r = 1 + waves.reduce((acc, w) => acc + w.a * Math.sin(w.k * th + w.p), 0);
    pts.push({ th, x: rx * r * Math.cos(th), z: rz * r * Math.sin(th) });
  }
  let L = 0;
  for (let i = 0; i < N; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    a.s = L;
    L += Math.hypot(b.x - a.x, b.z - a.z);
  }
  pts[N].s = L;
  const turns = Math.max(1, Math.round(L / BEDS.w));
  const path = pts.map((p, i) => {
    const a = pts[i === 0 ? N - 1 : i - 1];
    const b = pts[i === N ? 1 : i + 1];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const l = Math.hypot(tx, tz);
    return { ...p, nx: -tz / l, nz: tx / l, u: (p.s / L) * turns };
  });

  // the beds, foot first: soft beds worn back under the hard, the caprock proud over all
  const beds = [];
  let y = 0;
  let inset = 0;
  const CAP = 0.22;
  while (y < H - CAP - 0.15) {
    let t = Math.min(0.28 + R() * 0.32, H - CAP - y);
    // no bed crosses the bench: the one that would, or would leave a sliver under it, ends there
    if (bench && y < bench && bench - (y + t) < 0.2) t = bench - y;
    const hard = R() > 0.6;
    inset += hard ? 0.02 : 0.05 + R() * 0.05;
    const up = bench && y >= bench - 0.01;
    beds.push({ y0: y, y1: y + t, hard, inset, ...(up ? { scale: 0.52, at: [-0.32, -0.26] } : {}) });
    y += t;
  }
  const capAt = beds[beds.length - 1];
  beds.push({ y0: y, y1: H, hard: true, inset: inset - 0.07, cap: true, ...(capAt.scale ? { scale: capAt.scale, at: capAt.at } : {}) });

  const gullies = Array.from({ length: 4 + Math.floor(R() * 3) }, () => ({ a: R() * Math.PI * 2, w: 0.06 + R() * 0.08, d: 0.12 + R() * 0.16 }));
  // the angle between two bearings, 0 to π
  const ang = (a, b) => Math.abs((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  const off = (p, yy, bed, t) => {
    let o = -bed.inset + (bed.hard ? 0.03 : -0.08 * Math.sin(Math.PI * t));
    o += (fbm3(p.x * 1.6, yy * 1.4, p.z * 1.6, seed * 7 + 3) - 0.5) * 0.22;
    for (const gl of gullies) o -= gl.d * Math.exp(-((ang(p.th, gl.a) / gl.w) ** 2)) * (0.3 + (0.7 * yy) / H);
    return o;
  };
  const B = meshBuilder();
  const tops = beddedWalls(B, path, beds, off);

  // the top: a fan over the caprock, bleached and dusted with sand
  const top = tops[tops.length - 1][4];
  const [cx, cz] = capAt.at ?? [0, 0];
  const c = B.v(cx, H + 0.03, cz, cx / BEDS.w, cz / BEDS.w);
  const ring = top.map(([x, yy, z]) => B.v(x, yy, z, x / BEDS.w, z / BEDS.w));
  for (let i = 0; i + 1 < ring.length; i++) B.tri(1, c, ring[i], ring[i + 1]);
  g.add(B.mesh());

  // the skirt of sand and scree round the foot, deeper on the lee
  const foot = path.map((p) => {
    const o = off(p, 0, beds[0], 0);
    return { ...p, x: p.x + p.nx * o, z: p.z + p.nz * o };
  });
  g.add(
    talus(
      foot,
      [
        [-0.08, 0.4],
        [0.16, 0.24],
        [0.36, 0.09],
        [0.6, 0],
      ],
      (p, k) => (k < 3 ? (fbm3(p.x * 1.5, k, p.z * 1.5, seed * 5 + 1) - 0.45) * 0.3 * (1 - k / 3) : 0),
    ),
  );
  // fallen blocks at the foot, most on the faces the viewer sees
  const blocks = [];
  for (let i = 0; i < 5; i++) {
    // an angle on the faces turned to the viewer (+x, +z), as the path's index (it runs clockwise)
    const a = -Math.PI / 4 + R() * Math.PI;
    const p = path[Math.round(((((-a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * N) % N];
    blocks.push([p.x + p.nx * (0.35 + R() * 0.4), p.z + p.nz * (0.35 + R() * 0.4), 0.22 + R() * 0.22]);
  }
  fallenBlocks(g, blocks, seed * 11 + 5);

  // on the top (and on the butte's bench): drifted sand, a stone, a tuft of scrub
  const s = capAt.scale ?? 1;
  for (let i = 0; i < 2; i++) {
    const x = cx + (R() - 0.5) * 0.9 * rx * s;
    const z = cz + (R() - 0.5) * 0.9 * rz * s;
    const d = sandMound((0.7 + R() * 0.4) * s, (0.5 + R() * 0.3) * s, 0.1, seed * 17 + i, { lean: 0.4 });
    // sunk a hair, so its rim lies under the top and never fights it for a pixel
    d.position.set(x, H - 0.01, z);
    g.add(d);
  }
  const tuft = scaled(scrub(640 + seed), 0.8);
  tuft.position.set(cx + (R() - 0.5) * rx * s * 0.6, H, cz + (R() - 0.5) * rz * s * 0.6);
  g.add(tuft);
  const stone = scaled(outcrop(20 + seed), 0.55);
  stone.position.set(cx + (R() - 0.2) * rx * s * 0.5, H, cz + (R() - 0.2) * rz * s * 0.5);
  g.add(stone);
  if (bench) {
    // the bench's front, where the butte stands back: scree, a stone, a drift
    for (const [u, v] of [
      [0.55, 0.45],
      [0.2, 0.72],
      [0.7, -0.05],
    ]) {
      const d = sandMound(0.6, 0.45, 0.14, seed * 23 + Math.round(u * 10), { lean: 0.3 });
      d.position.set(u * rx * 0.9, bench - 0.01, v * rz * 0.9);
      g.add(d);
    }
    const o = scaled(outcrop(31), 0.7);
    o.position.set(0.45 * rx, bench, 0.3 * rz);
    g.add(o);
  }
  return g;
}

/**
 * The cliff's measures, in tile edges: `span` along its run (a run lays one every `span`), `depth`
 * across it and `h` high. Its beds are fixed, foot first (`h` their sum, `off` how far each stands
 * out from the face), and its noise falls to nothing at its two ends, so any variant joins any
 * other, bed to bed.
 */
export const WILD_CLIFF = {
  span: 2,
  depth: 1.6,
  h: 2.6,
  beds: [
    { t: 0.5, off: 0, hard: false },
    { t: 0.45, off: -0.1, hard: true },
    { t: 0.4, off: -0.05, hard: false },
    { t: 0.55, off: -0.16, hard: true },
    { t: 0.4, off: -0.09, hard: false },
    { t: 0.3, off: 0.03, hard: true },
  ],
};

/**
 * The sandstone cliff (FS-J08ZC §E R27): a two-tile length of bedded sandstone cliff, its face
 * stepped bed on bed and leaning back, cut by a gully or two, sand drifted at its foot and a stone
 * and a tuft of scrub on its top. It joins its neighbours side by side into a run (Ain Veshan's
 * ring): its beds, its height, its talus and its texture are the same at both ends of every
 * variant. `axis` is the way the run goes: `x` along world x with the face toward +y (the screen's
 * lower left), `y` along world y with the face toward +x (the lower right).
 */
export function wildCliff(seed = 1, axis = "x") {
  const { span: S, depth: Dp, h: H } = WILD_CLIFF;
  const R = rng(6500 + seed * 13);
  const g = new THREE.Group();
  // how much of each piece's own noise shows: none at its ends, where it meets its neighbours
  const ease = (x) => smoothstep(0, 0.4, S / 2 - Math.abs(x));

  const N = 40;
  const path = Array.from({ length: N + 1 }, (_, i) => {
    const x = -S / 2 + (S * i) / N;
    return { x, z: Dp / 2, nx: 0, nz: 1, u: (x + S / 2) / BEDS.w };
  });
  const beds = [];
  let y0 = 0;
  for (const b of WILD_CLIFF.beds) {
    beds.push({ y0, y1: y0 + b.t, off: b.off, hard: b.hard });
    y0 += b.t;
  }
  const gullies = Array.from({ length: 1 + Math.floor(R() * 2) }, () => ({ x: (R() - 0.5) * 1.1, w: 0.08 + R() * 0.08, d: 0.14 + R() * 0.14 }));
  const off = (p, y, bed, t) => {
    const o = bed.off - 0.14 * (y / H) + (bed.hard ? 0.02 : -0.06 * Math.sin(Math.PI * t));
    let n = (fbm3(p.x * 1.8, y * 1.4, 0.5, seed * 7 + 5) - 0.5) * 0.24;
    for (const gl of gullies) n -= gl.d * Math.exp(-(((p.x - gl.x) / gl.w) ** 2)) * (0.3 + (0.7 * y) / H);
    return o + ease(p.x) * n;
  };
  const B = meshBuilder();
  const tops = beddedWalls(B, path, beds, off);

  // the top: from the caprock's edge back to the cliff's back, dusted with sand
  const edge = tops[tops.length - 1][4];
  const topY = (x, k) => H + ease(x) * (fbm(x * 2 + 3, k, seed * 3 + 1, 3) - 0.5) * 0.1 * (k > 0 ? 1 : 0);
  const rowsZ = [null, Dp / 2 - 0.45, 0, -Dp / 2];
  const top = rowsZ.map((z, k) =>
    edge.map(([x, yy, ez]) => {
      const zz = z ?? ez;
      return B.v(x, k === 0 ? yy : topY(x, k), zz, x / BEDS.w, zz / BEDS.w);
    }),
  );
  for (let k = 0; k + 1 < top.length; k++) for (let i = 0; i < N; i++) B.quad(1, top[k][i], top[k][i + 1], top[k + 1][i + 1], top[k + 1][i]);
  // the back, unseen but closed: a plain face down from the top's back row
  const backTop = edge.map(([x]) => B.v(x, topY(x, rowsZ.length - 1), -Dp / 2, (x + S / 2) / BEDS.w, H / BEDS.h));
  const backFoot = edge.map(([x]) => B.v(x, 0, -Dp / 2, (x + S / 2) / BEDS.w, 0));
  for (let i = 0; i < N; i++) B.quad(0, backFoot[i + 1], backFoot[i], backTop[i], backTop[i + 1]);
  // the two ends: the same profile on every variant, so a joined run hides them; the last of a
  // run (where a gate's corridor breaks it) shows its beds in section
  for (const i of [0, N]) {
    const x = path[i].x;
    const profile = [];
    for (const rows of tops) for (const row of rows) profile.push(row[i]);
    profile.push([x, H, Dp / 2 - 0.45], [x, H, 0], [x, H, -Dp / 2], [x, 0, -Dp / 2]);
    const c = B.v(x, H / 2, -0.1, -0.1 / BEDS.w, H / 2 / BEDS.h);
    const ring = profile.map(([px, py, pz]) => B.v(px, py, pz, pz / BEDS.w, py / BEDS.h));
    for (let k = 0; k < ring.length; k++) B.tri(0, c, ring[k], ring[(k + 1) % ring.length]);
  }
  g.add(B.mesh());

  // the talus along the whole foot, its profile the same at both ends
  const foot = path.map((p) => ({ ...p, z: p.z + off(p, 0, beds[0], 0) }));
  g.add(
    talus(
      foot,
      [
        [-0.06, 0.4],
        [0.2, 0.24],
        [0.45, 0.08],
        [0.7, 0],
      ],
      (p, k) => (k < 3 ? ease(p.x) * (fbm(p.x * 3 + 5, k, seed * 5 + 2, 3) - 0.45) * 0.3 * (1 - k / 3) : 0),
    ),
  );
  fallenBlocks(
    g,
    Array.from({ length: 2 + Math.floor(R() * 2) }, () => [(R() - 0.5) * 1.2, Dp / 2 + 0.35 + R() * 0.3, 0.2 + R() * 0.2]),
    seed * 11 + 7,
  );
  // on the top, back from the edge and clear of the ends: a stone and a tuft of scrub
  const stone = scaled(outcrop(40 + seed), 0.5);
  stone.position.set((R() - 0.5) * 1.0, H, -0.2 - R() * 0.4);
  g.add(stone);
  const tuft = scaled(scrub(650 + seed), 0.75);
  tuft.position.set((R() - 0.5) * 1.0, H, (R() - 0.5) * 0.6);
  g.add(tuft);

  if (axis === "x") return g;
  // the run along world y: the same cliff turned a quarter, its face to +x
  g.rotation.y = Math.PI / 2;
  const w = new THREE.Group();
  w.add(g);
  return w;
}
