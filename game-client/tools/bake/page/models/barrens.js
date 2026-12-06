// The Greywold Barrens' outdoor props (FS-94CK3 §J R52, §I R46): the ruins of a forgotten
// kingdom on ash ground. Crumbled wall pieces sized to the ruin stamp's rects, the ruined
// watchtower on its 120 × 120 keep-out, the battlefield's toppled king, helm cairn and banner, the
// oath stone, the chapel's fallen bell, the bones with the unsent letter, and the grass and pale
// flowers that still mean to live. Authored in code (ADR-0020, ADR-0021), in the tower interior's
// masonry (tower.js) gone grey with ash, so the kingdom outside reads as the one whose castle stands
// in the middle. One three.js unit is one tile edge (40 world px), +x is world +x, +z is world +y
// (south, toward the viewer), +y is up; each model's origin is the centre of its footprint.
//
// Cold and bleak: nothing here is lit, nothing amber, nothing arcane-green but the grass's own
// muted, ash-dulled green (the one hope, guideline "Materials are grave materials").

import * as THREE from "three";
import { fbm, hash2, rng, smoothstep, vnoise } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { canvasTexture, mkCanvas, pixelTexture, plain, textured } from "../materials.js";
import { part, rod, scaled, V3 } from "./util.js";
import { grassTuft } from "./nature.js";
import { PX, bonePile, masonry, roughBox, stoneMat, towerMaterials } from "./tower.js";

// ── Dimensions (tile edges) ─────────────────────────────────────────────────────────
/** A ruin piece runs one tile along its axis (the client lays a rect's length in them), plus a hair. */
export const RUIN_LENGTH = 1.024;
/** The ruin stamp's walls are 30 px thick (FS-94CK3 §B R9, as the Fen's chapel ruin's). */
export const RUIN_THICK = 30 / 40;
/** The ruined watchtower's keep-out: 120 × 120 px (R9). */
export const WATCHTOWER_FOOT = 120 / 40;
/** The statue's plinth: 60 × 60 px (R9). */
export const STATUE_FOOT = 60 / 40;
/** The helm cairn: 80 × 80 px (R9). */
export const CAIRN_FOOT = 80 / 40;
/** Each ruin variant's standing height (its lowest and highest stones). */
export const RUIN_VARIANTS = {
  tall: [1.5, 2.7],
  mid: [0.9, 1.6],
  low: [0.35, 0.8],
  breach: [0.12, 0.3],
};

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────
const ASH = mix(mix("slateLight", "vellumFaint", 0.3), "slate", 0.35);
const ASH_DARK = mix("slate", "charcoal", 0.4);
const SOOT = mix("charcoal", "pitch", 0.5);
const LIMESTONE = mix(mix("vellumDark", "slateLight", 0.6), "slate", 0.3);
const IRON_OLD = mix(mix("slate", "charcoal", 0.35), "barrowDeep", 0.2);
const BRONZE = mix(mix("brass", "barrowDeep", 0.6), "slate", 0.25);
const VERDIGRIS = mix("necrotic", "slate", 0.35);
const BANNER_RED = mix("oxblood", "barrowDeep", 0.45);
const BANNER_PALE = mix("vellumDark", "slateLight", 0.35);
const GRASS_ASH = mix(mix("arcaneDeep", "slate", 0.45), "vellumFaint", 0.12);
const NETTLE = mix(mix("arcaneDeep", "charcoal", 0.4), "slate", 0.25);
const FLOWER = mix("vellum", "slateLight", 0.18);
const FLOWER_EYE = mix("brass", "vellumDark", 0.55);
const PARCHMENT = mix("vellumDark", "barrowBrown", 0.25);
const INK = mix("pitch", "barrowDeep", 0.4);

let KIT = null;

/** The Barrens' own materials, built once per bake (seeded, so deterministic). */
function barrensMaterials() {
  if (KIT) return KIT;
  const T = towerMaterials();
  const ashen = (o) => stoneMat(masonry(o.w, o.h, { key: 5900, seed: o.seed, course: [26, 40], block: [44, 90], grime: 0.85, damp: 0.25, moss: 0.12, flaws: 4, lift: 1.06 }), { bump: 1.5 });
  const flat = (tone, s, o = {}) =>
    textured(
      pixelTexture(128, 128, (x, y) => shade(tone, (0.7 + 0.42 * fbm(x / 12, y / 12, s)) * (0.92 + 0.12 * vnoise(x / 2, y / 2, s + 1)))),
      { rough: o.rough ?? 0.95, bump: o.bump ?? 0.9, metal: o.metal ?? 0, side: o.side },
    );
  KIT = {
    T,
    ashen,
    // the ash on a broken top: grey dust over the rubble core
    ash: flat(ASH, 5911, { bump: 1.2 }),
    soot: flat(SOOT, 5913),
    // one dressed block's face, no joints: a wall's broken courses are laid stone by stone
    stone: flat(mix(mix("slate", "barrowBrown", 0.3), "slateLight", 0.2), 5914, { bump: 1.3 }),
    limestone: textured(
      pixelTexture(128, 128, (x, y) => {
        const n = fbm(x / 14, y / 14, 5915);
        const lichen = smoothstep(0.62, 0.78, fbm(x / 9, y / 9, 5916));
        return mix(shade(LIMESTONE, 0.72 + 0.4 * n), mix("slate", "arcaneDeep", 0.25), 0.5 * lichen);
      }),
      { rough: 0.95, bump: 1.1 },
    ),
    ironOld: textured(
      pixelTexture(64, 64, (x, y) => mix(shade(IRON_OLD, 0.7 + 0.45 * fbm(x / 6, y / 6, 5917)), mix("ember", "barrowDeep", 0.7), 0.4 * smoothstep(0.45, 0.72, fbm(x / 8, y / 8, 5918)))),
      { metal: 0.45, rough: 0.75 },
    ),
    ironOldDouble: textured(
      pixelTexture(64, 64, (x, y) => mix(shade(IRON_OLD, 0.7 + 0.45 * fbm(x / 6, y / 6, 5917)), mix("ember", "barrowDeep", 0.7), 0.4 * smoothstep(0.45, 0.72, fbm(x / 8, y / 8, 5918)))),
      { metal: 0.45, rough: 0.75, side: THREE.DoubleSide },
    ),
    bronze: textured(
      pixelTexture(128, 128, (x, y) => mix(shade(BRONZE, 0.75 + 0.4 * fbm(x / 10, y / 10, 5919)), VERDIGRIS, 0.7 * smoothstep(0.42, 0.68, fbm(x / 14, y / 14, 5920)))),
      { metal: 0.3, rough: 0.75, side: THREE.DoubleSide },
    ),
    wood: flat(mix("barrowBrown", "slate", 0.45), 5921, { rough: 1 }),
    char: flat(mix("charcoal", "barrowDeep", 0.3), 5923, { rough: 1 }),
    banner: bannerMaterial(),
    letter: letterMaterial(),
    dark: plain(mix("pitch", "charcoal", 0.3), { rough: 1 }),
  };
  return KIT;
}

/**
 * Varnhold's banner (§I R46 `barrens_banner`): the white tower on red, the red gone the colour of
 * old blood, the tower faded to grey, torn and grimed toward the fly.
 */
function bannerMaterial() {
  const W = 128;
  const H = 256;
  return textured(
    pixelTexture(W, H, (x, y) => {
      const weave = ((x + y) % 4 < 2 ? 1 : 0.9) * (0.9 + 0.14 * vnoise(x / 2, y / 24, 5931));
      const n = fbm(x / 16, y / 16, 5932, 3);
      let c = shade(BANNER_RED, (0.68 + 0.45 * n) * weave);
      // the tower: a shaft with a crenellated top and a dark gate, on a mound
      const cx = Math.abs(x - W / 2);
      const shaft = y > 70 && y < 190 && cx < 18;
      const merlons = y > 54 && y <= 70 && cx < 24 && Math.floor((x - W / 2 + 24) / 8) % 2 === 0;
      const gate = y > 160 && y < 190 && cx < 6;
      if ((shaft || merlons) && !gate) c = mix(c, shade(BANNER_PALE, 0.82 + 0.3 * n), 0.82);
      c = mix(c, mix("charcoal", "barrowDeep", 0.5), 0.5 * smoothstep(150, 256, y) * (0.6 + 0.4 * n));
      return c;
    }),
    { side: THREE.DoubleSide, bump: 0.3, rough: 1 },
  );
}

/** The unsent letter's page: old parchment, a few lines of brown ink, folded once. */
function letterMaterial() {
  const S = 64;
  const c = mkCanvas(S, S);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const n = fbm(x / 8, y / 8, 5941);
      let px = shade(PARCHMENT, 0.82 + 0.3 * n);
      const line = y > 10 && y < 54 && y % 7 < 2 && x > 8 && x < 56 - ((y * 13) % 17) && hash2(x >> 2, y, 5942) > 0.25;
      if (line) px = mix(px, INK, 0.75);
      if (Math.abs(x - S / 2) < 1) px = shade(px, 0.7);
      const i = (y * S + x) * 4;
      img.data[i] = px[0];
      img.data[i + 1] = px[1];
      img.data[i + 2] = px[2];
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return new THREE.MeshStandardMaterial({ map: canvasTexture(c), roughness: 0.9, side: THREE.DoubleSide });
}

// ── The ruin stamp's walls ───────────────────────────────────────────────────────────

/**
 * One tile of crumbled wall (R52): `variant` a RUIN_VARIANTS key, `axis` x running along world x,
 * y along world y. The stones stand to an uneven, broken line between the variant's heights, the
 * rubble core and ash on top, fallen blocks at the foot; a breach is a stub and its spill.
 */
export function ruinWall(variant, axis, seed) {
  const K = barrensMaterials();
  const [lo, hi] = RUIN_VARIANTS[variant] ?? RUIN_VARIANTS.mid;
  const R = rng(seed * 31 + 7);
  const face = K.ashen({ w: PX, h: Math.round(PX * lo), seed });
  const g = new THREE.Group();
  // the body to the lowest course, then the broken courses in columns of uneven height
  g.add(part(new THREE.BoxGeometry(RUIN_LENGTH, lo, RUIN_THICK), [K.T.block, K.T.block, K.ash, K.ash, face, face], { y: lo / 2 }));
  let x = -RUIN_LENGTH / 2;
  while (x < RUIN_LENGTH / 2 - 0.05) {
    const w = Math.min(RUIN_LENGTH / 2 - x, 0.14 + R() * 0.14);
    const top = lo + (hi - lo) * Math.pow(R(), 0.8);
    let y = lo;
    // course by course to the column's top, each block a hair set in or out
    while (y < top - 0.05) {
      const h = Math.min(top - y, 0.15 + R() * 0.1);
      g.add(part(roughBox(w - 0.015, h - 0.012, RUIN_THICK * (0.9 + R() * 0.1), Math.floor(R() * 1000), 0.08), [K.stone, K.stone, K.ash, K.ash, K.stone, K.stone], { x: x + w / 2, y: y + h / 2, z: (R() - 0.5) * 0.04 }));
      y += h;
    }
    x += w;
  }
  // the fallen: blocks and grit at the foot, both sides
  const spill = variant === "breach" ? 9 : 4;
  for (let i = 0; i < spill; i++) {
    const s = 0.1 + R() * 0.16;
    const side = R() < 0.5 ? -1 : 1;
    g.add(
      part(roughBox(s * 1.5, s, s * 1.1, Math.floor(R() * 1000), 0.3, 2), K.T.blockLight, {
        x: (R() - 0.5) * RUIN_LENGTH * 0.9,
        y: s * 0.4,
        z: side * (RUIN_THICK / 2 + 0.06 + R() * 0.3),
        rx: R() * 2,
        ry: R() * 3,
        rz: R() * 2,
      }),
    );
  }
  if (axis === "y") g.rotation.y = Math.PI / 2;
  return g;
}

/** A ruin's corner or broken end: a square pier standing taller than the wall, its top shattered. */
export function ruinPier(seed) {
  const K = barrensMaterials();
  const R = rng(seed * 17 + 3);
  const S = RUIN_THICK + 0.18;
  const h = 1.9 + R() * 0.9;
  const face = K.ashen({ w: Math.round(PX * S), h: Math.round(PX * h * 0.7), seed: seed + 50 });
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(S, h * 0.7, S), [face, face, K.ash, K.ash, face, face], { y: (h * 0.7) / 2 }));
  // the shattered top: three or four blocks standing to different heights
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    if (R() < 0.3) continue;
    const bh = h * (0.12 + R() * 0.3);
    g.add(part(roughBox(S / 2 - 0.02, bh, S / 2 - 0.02, Math.floor(R() * 1000), 0.1), [K.stone, K.stone, K.ash, K.ash, K.stone, K.stone], { x: (dx * S) / 4, y: h * 0.7 + bh / 2, z: (dz * S) / 4 }));
  }
  g.add(part(roughBox(S + 0.16, 0.3, S + 0.16, seed + 91, 0.05), K.T.block, { y: 0.15 }));
  for (let i = 0; i < 3; i++) {
    const s = 0.1 + R() * 0.14;
    const a = R() * Math.PI * 2;
    g.add(part(roughBox(s * 1.4, s, s, Math.floor(R() * 1000), 0.3, 2), K.T.blockLight, { x: Math.cos(a) * (S * 0.7 + R() * 0.2), y: s * 0.4, z: Math.sin(a) * (S * 0.7 + R() * 0.2), ry: R() * 3 }));
  }
  return g;
}

// ── The ruined watchtower ────────────────────────────────────────────────────────────

/**
 * A round drum whose top is broken along `profile(angle)`: outer face, inner face and the broken
 * course between them, the masonry's v running with height so no course stretches.
 */
function raggedDrum(r, t, maxH, profile, outerMat, innerMat, topMat, segs = 40) {
  const g = new THREE.Group();
  const face = (radius, mat, side) => {
    const geo = new THREE.CylinderGeometry(radius, radius, maxH, segs, 1, true);
    geo.translate(0, maxH / 2, 0);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > maxH / 2) pos.setY(i, profile(Math.atan2(pos.getX(i), pos.getZ(i))));
      uv.setY(i, pos.getY(i) / maxH);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, side ? Object.assign(mat.clone(), { side }) : mat);
  };
  g.add(face(r, outerMat));
  g.add(face(r - t, innerMat, THREE.BackSide));
  // the broken top: a strip from the outer rim to the inner at each angle
  const pts = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const y = profile(a);
    pts.push(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * (r - t), y - 0.04, Math.cos(a) * (r - t));
    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  top.setIndex(idx);
  top.computeVertexNormals();
  g.add(new THREE.Mesh(top, Object.assign(topMat.clone(), { side: THREE.DoubleSide })));
  return g;
}

/** The watchtower's measures: its drum's radius and wall, and its broken top's lowest and highest. */
export const WATCHTOWER = { r: 1.38, wall: 0.36, low: 3.1, high: 6.2 };

/**
 * The ruined watchtower (R52, §I R46 `barrens_watchtower`): a round drum on its 120 × 120
 * keep-out, broken off unevenly, highest at the back, a dark doorway at its foot; on the last
 * standing ledge the iron beacon basket, laid and never lit, its logs black. Rubble round its foot.
 */
export function watchtower() {
  const K = barrensMaterials();
  const { r, wall, low, high } = WATCHTOWER;
  const g = new THREE.Group();
  // the top highest to the north-west (the back), falling ragged to the front
  const profile = (a) => {
    const back = 0.5 - 0.5 * Math.cos(a - Math.PI * 1.2);
    const jag = (hash2(Math.floor(((a + Math.PI * 4) % (Math.PI * 2)) * 4.2), 3, 5951) - 0.5) * 0.7;
    return low + (high - low) * Math.pow(back, 1.6) + jag;
  };
  const outer = masonry(512, Math.round(PX * (high + 0.6)), { key: 5900, seed: 5, course: [26, 40], block: [44, 90], grime: 0.85, damp: 0.25, moss: 0.12, flaws: 6, lift: 1.06 });
  for (const t of [outer.map, outer.bump]) t.repeat.set(4, 1);
  const outerMat = new THREE.MeshStandardMaterial({ map: outer.map, bumpMap: outer.bump, bumpScale: 1.5, roughness: 0.94 });
  g.add(raggedDrum(r, wall, high + 0.6, profile, outerMat, K.T.dark, K.ash));
  // a battered plinth, its stones loosened
  g.add(part(new THREE.CylinderGeometry(r + 0.04, r + 0.22, 0.6, 40, 1, true), K.T.block, { y: 0.3 }));
  // the doorway at its foot, facing the road (south): a dark opening under a lintel
  g.add(part(new THREE.BoxGeometry(0.62, 1.35, 0.1), K.dark, { y: 0.8, z: r - 0.03 }));
  g.add(part(roughBox(0.9, 0.22, 0.2, 5953, 0.05), K.T.blockLight, { y: 1.55, z: r + 0.02 }));
  for (const s of [-1, 1]) g.add(part(roughBox(0.16, 1.45, 0.16, 5954 + s, 0.05), K.T.blockLight, { x: s * 0.38, y: 0.75, z: r - 0.02 }));
  // a slit or two on the standing side
  for (const [a, y] of [
    [-0.9, 2.4],
    [-0.4, 4.1],
    [0.6, 2.2],
  ]) {
    const rr = r + 0.005;
    if (y > profile(a) - 0.5) continue;
    g.add(part(new THREE.BoxGeometry(0.08, 0.6, 0.04), K.dark, { x: Math.sin(a) * rr, y, z: Math.cos(a) * rr, ry: a }));
  }
  // the beacon: an iron basket on a ledge of the last standing course, its logs laid and black
  const a = Math.PI * 1.2;
  const by = profile(a) - 0.1;
  const bx = Math.sin(a) * (r - wall / 2);
  const bz = Math.cos(a) * (r - wall / 2);
  const basket = new THREE.Group();
  basket.add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), K.ironOld, { y: 0.25 }));
  basket.add(part(new THREE.CylinderGeometry(0.34, 0.2, 0.36, 10, 1, true), K.ironOldDouble, { y: 0.66 }));
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2;
    basket.add(part(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 4), K.ironOld, { x: Math.cos(ang) * 0.3, y: 0.7, z: Math.sin(ang) * 0.3, rz: Math.cos(ang) * 0.25, rx: -Math.sin(ang) * 0.25 }));
  }
  for (let k = 0; k < 7; k++) basket.add(part(new THREE.CylinderGeometry(0.035, 0.04, 0.5, 6), K.char, { y: 0.8 + (k % 3) * 0.05, rz: Math.PI / 2, ry: (k / 7) * Math.PI }));
  basket.position.set(bx, by, bz);
  g.add(basket);
  // rubble fallen from the top, round the foot
  const R = rng(5955);
  for (let i = 0; i < 16; i++) {
    const s = 0.1 + R() * 0.22;
    const ang = R() * Math.PI * 2;
    const d = r + 0.15 + R() * 0.25;
    g.add(part(roughBox(s * 1.5, s, s * 1.2, Math.floor(R() * 1000), 0.3, 2), K.T.blockLight, { x: Math.sin(ang) * d, y: s * 0.4, z: Math.cos(ang) * d, rx: R() * 2, ry: R() * 3 }));
  }
  return g;
}

// ── The battlefield ──────────────────────────────────────────────────────────────────

/**
 * The toppled king (R52, §I R46 `barrens_toppled_king`): a weathered plinth on the 60 × 60
 * keep-out, the statue's booted feet still standing on it, broken at the shins; the king himself
 * face down in the ash beside it, crowned, his stone cloak over his back, an arm flung out.
 */
export function toppledStatue() {
  const K = barrensMaterials();
  const L = K.limestone;
  const g = new THREE.Group();
  const P = STATUE_FOOT;
  // the plinth: a stepped base, the die, a moulded cap
  g.add(part(roughBox(P, 0.26, P, 5961, 0.04), K.T.block, { y: 0.13 }));
  g.add(part(roughBox(P - 0.3, 0.6, P - 0.3, 5962, 0.03), L, { y: 0.26 + 0.3 }));
  g.add(part(new THREE.BoxGeometry(P - 0.5, 0.08, 0.01), K.dark, { y: 0.6, z: (P - 0.3) / 2 + 0.006 }));
  g.add(part(roughBox(P - 0.16, 0.14, P - 0.16, 5963, 0.04), L, { y: 0.93 }));
  // the feet, broken off at the shin
  for (const s of [-1, 1]) {
    g.add(part(roughBox(0.17, 0.12, 0.34, 5964 + s, 0.08), L, { x: s * 0.13, y: 1.06, z: 0.04 }));
    g.add(part(new THREE.CylinderGeometry(0.075, 0.085, 0.32, 8), L, { x: s * 0.13, y: 1.24, z: -0.02 }));
    g.add(part(roughBox(0.17, 0.05, 0.17, 5966 + s, 0.4), L, { x: s * 0.13, y: 1.41, z: -0.02 }));
  }
  // the king, face down, lying out to the south-east of the plinth
  const king = new THREE.Group();
  king.add(part(roughBox(0.66, 0.36, 1.1, 5967, 0.06), L, { y: 0.2, z: 0 }));
  for (const s of [-1, 1]) king.add(part(new THREE.SphereGeometry(0.17, 10, 8), L, { x: s * 0.33, y: 0.24, z: 0.42 }));
  king.add(part(new THREE.SphereGeometry(0.24, 12, 10), L, { y: 0.2, z: 0.72, sx: 0.9, sy: 0.85 }));
  // the crown's points on the back of his head, pressed into the ash
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    king.add(part(new THREE.ConeGeometry(0.045, 0.14, 4), L, { x: Math.cos(a) * 0.2, y: 0.32 + Math.sin(a) * 0.05, z: 0.8 + Math.sin(a) * 0.14, rx: -1.2 }));
  }
  // the cloak, broad over his back and down past his hips
  king.add(part(roughBox(0.78, 0.12, 1.3, 5968, 0.08), L, { y: 0.4, z: -0.12 }));
  // the legs to the break, the stumps rough
  for (const s of [-1, 1]) king.add(part(new THREE.CylinderGeometry(0.11, 0.09, 0.7, 8), L, { x: s * 0.15, y: 0.14, z: -0.85, rx: Math.PI / 2 }));
  // an arm flung out, the sword hand gone
  king.add(part(new THREE.CylinderGeometry(0.075, 0.065, 0.7, 8), L, { x: 0.55, y: 0.12, z: 0.42, rz: Math.PI / 2, ry: -0.5 }));
  king.position.set(0.95, 0, 0.75);
  king.rotation.y = -0.7;
  g.add(king);
  // chips in the ash where he fell
  const R = rng(5969);
  for (let i = 0; i < 8; i++) {
    const s = 0.05 + R() * 0.08;
    g.add(part(roughBox(s, s * 0.6, s, Math.floor(R() * 1000), 0.4, 2), L, { x: 0.4 + R() * 1.2, y: s * 0.3, z: 0.2 + R() * 1.2, ry: R() * 3 }));
  }
  return g;
}

/** One helm, its face toward +z: a great helm, a kettle hat or a nasal helm, rusted. */
function helm(K, kind, seed) {
  const g = new THREE.Group();
  const R = rng(seed);
  const iron = K.ironOld;
  if (kind === 0) {
    g.add(part(new THREE.CylinderGeometry(0.15, 0.16, 0.3, 12), iron, { y: 0.15 }));
    g.add(part(new THREE.SphereGeometry(0.15, 12, 4, 0, Math.PI * 2, 0, Math.PI * 0.3), iron, { y: 0.3 }));
    g.add(part(new THREE.BoxGeometry(0.22, 0.03, 0.02), K.dark, { y: 0.2, z: 0.155 }));
    g.add(part(new THREE.BoxGeometry(0.025, 0.14, 0.02), iron, { y: 0.12, z: 0.16 }));
  } else if (kind === 1) {
    g.add(part(new THREE.SphereGeometry(0.14, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), iron, { y: 0.06 }));
    g.add(part(new THREE.CylinderGeometry(0.24, 0.25, 0.025, 14), K.ironOldDouble, { y: 0.06, rx: 0.15 }));
  } else {
    g.add(part(new THREE.ConeGeometry(0.15, 0.3, 12), iron, { y: 0.2 }));
    g.add(part(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12, 1, true), K.ironOldDouble, { y: 0.06 }));
    g.add(part(new THREE.BoxGeometry(0.03, 0.12, 0.02), iron, { y: 0.03, z: 0.15 }));
  }
  g.rotation.set((R() - 0.5) * 0.25, (R() - 0.5) * 0.35, (R() - 0.5) * 0.3);
  return g;
}

/**
 * The helm cairn (R52, §I R46 `barrens_helm_cairn`): a heap of field stones on the 80 × 80
 * keep-out, a hundred helms laid over it in rings, every visor turned to the castle (south).
 */
export function helmCairn() {
  const K = barrensMaterials();
  const g = new THREE.Group();
  const R = rng(5971);
  const half = CAIRN_FOOT / 2;
  // the stones: a low dome of rough blocks
  for (let i = 0; i < 90; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * (half - 0.2);
    const top = 1.15 * (1 - (d / half) ** 2);
    const s = 0.16 + R() * 0.16;
    g.add(part(roughBox(s * 1.4, s, s * 1.2, Math.floor(R() * 1000), 0.25, 2), i % 3 ? K.stone : K.T.blockLight, { x: Math.cos(a) * d, y: Math.max(s / 2, top * (0.75 + 0.25 * R())), z: Math.sin(a) * d, ry: R() * 3 }));
  }
  g.add(part(new THREE.SphereGeometry(half - 0.35, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), K.stone, { sy: 0.95 / (half - 0.35) }));
  // the helms, ring over ring up the heap, each facing south
  let n = 0;
  for (const [ringR, y, count] of [
    [half - 0.18, 0.12, 14],
    [half - 0.42, 0.5, 11],
    [half - 0.66, 0.82, 7],
    [0.2, 1.08, 3],
  ])
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + ringR;
      const h = helm(K, (n * 7 + k) % 3, 5972 + n++);
      h.position.set(Math.cos(a) * ringR, y, Math.sin(a) * ringR * 0.92);
      g.add(h);
    }
  const crown = helm(K, 0, 5999);
  crown.position.set(0, 1.22, 0.05);
  crown.rotation.set(0, 0, 0);
  g.add(crown);
  return g;
}

/**
 * A banner on a broken pole (R52, §I R46 `barrens_banner`): Varnhold's tower on red gone to old
 * blood. `snapped`: the pole broken at head height, the banner hanging from the stub of its cross
 * bar; else whole and leaning, the cloth hanging slack and torn.
 */
export function bannerPole(snapped) {
  const K = barrensMaterials();
  const g = new THREE.Group();
  const pole = new THREE.Group();
  const H = snapped ? 2.1 : 3.3;
  pole.add(part(new THREE.CylinderGeometry(0.045, 0.055, H, 7), K.wood, { y: H / 2 }));
  if (snapped) pole.add(part(new THREE.ConeGeometry(0.05, 0.22, 5), K.wood, { y: H + 0.08, rz: 0.3 }));
  else pole.add(part(new THREE.ConeGeometry(0.06, 0.24, 6), K.ironOld, { y: H + 0.12 }));
  const barY = H - (snapped ? 0.25 : 0.15);
  const barL = snapped ? 0.55 : 0.9;
  pole.add(part(new THREE.CylinderGeometry(0.025, 0.025, barL, 6), K.wood, { x: barL / 2 - 0.05, y: barY, rz: Math.PI / 2 }));
  // the cloth: hanging from the bar, torn into tongues at the fly
  const bw = barL - 0.08;
  const bh = snapped ? 1.2 : 1.55;
  const geo = new THREE.PlaneGeometry(bw, bh, 10, 18);
  const pos = geo.attributes.position;
  const R = rng(snapped ? 5981 : 5982);
  const rag = Array.from({ length: 11 }, () => R() * 0.4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const col = Math.round(((x + bw / 2) / bw) * 10);
    const t = (y + bh / 2) / bh;
    const lift = rag[col] * (1 - t) ** 2 * 1.4;
    const fold = Math.sin(((x + bw / 2) / bw) * Math.PI * 2.6) * 0.035 * (0.5 + 0.5 * (1 - t));
    // the fly sags: a torn banner hangs lower at its free end
    pos.setXYZ(i, x, y + lift - ((x + bw / 2) / bw) * 0.12 * (1 - t), fold);
  }
  geo.computeVertexNormals();
  pole.add(part(geo, K.banner, { x: bw / 2 + 0.02, y: barY - bh / 2 - 0.02, z: 0.03 }));
  pole.rotation.z = snapped ? -0.08 : -0.22;
  pole.rotation.x = snapped ? 0.06 : -0.1;
  g.add(pole);
  // stones heaped round its foot to hold it
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + R();
    const s = 0.1 + R() * 0.08;
    g.add(part(roughBox(s * 1.3, s, s, Math.floor(R() * 1000), 0.3, 2), K.T.blockLight, { x: Math.cos(a) * 0.16, y: s * 0.4, z: Math.sin(a) * 0.16, ry: R() * 3 }));
  }
  return g;
}

/**
 * The oath stone (R52, §I R46 `barrens_oath_stone`): a tall dressed slab where the roads meet,
 * THE OATH HOLDS cut deep across its face and cut again by other hands, deeper, slashes scored
 * through the letters.
 */
export function oathStone() {
  const K = barrensMaterials();
  const g = new THREE.Group();
  const W = 0.82;
  const H = 1.75;
  const D = 0.32;
  g.add(part(roughBox(W, H, D, 5985, 0.05), K.limestone, { y: H / 2, rx: -0.03 }));
  g.add(part(new THREE.CylinderGeometry(W / 2, W / 2, D * 0.96, 14, 1, false, -Math.PI / 2, Math.PI), K.limestone, { y: H, rx: Math.PI / 2 - 0.03, rz: Math.PI / 2 }));
  // three lines of cut letters: short dark strokes, upright and slanted
  const R = rng(5986);
  const z = D / 2 + 0.006;
  for (const [y, n] of [
    [1.42, 3],
    [1.16, 4],
    [0.9, 5],
  ])
    for (let k = 0; k < n * 2; k++) {
      const x = -0.28 + (k / (n * 2 - 1)) * 0.56;
      g.add(part(new THREE.BoxGeometry(0.022, 0.14, 0.01), K.dark, { x, y: y + (R() - 0.5) * 0.02, z, rz: (R() - 0.5) * 0.7, rx: -0.03 }));
    }
  // the second hand: long gouges scored deeper through the lines
  for (const [x, y, a] of [
    [-0.05, 1.2, 0.9],
    [0.12, 1.05, -0.8],
    [0.0, 0.6, 0.15],
  ])
    g.add(part(new THREE.BoxGeometry(0.035, 0.62, 0.016), K.soot, { x, y, z: z + 0.002, rz: a, rx: -0.03 }));
  // its footing in the ash
  for (let i = 0; i < 5; i++) {
    const s = 0.08 + R() * 0.08;
    g.add(part(roughBox(s * 1.4, s, s, Math.floor(R() * 1000), 0.3, 2), K.T.blockLight, { x: (R() - 0.5) * 1.0, y: s * 0.4, z: (R() < 0.5 ? -1 : 1) * (D / 2 + 0.1 + R() * 0.15) }));
  }
  return g;
}

/** A clump of nettles or ash-dulled grass: the nature kit's tuft, re-coloured. */
function tuft(seed, tone, s = 1) {
  const t = grassTuft(seed);
  t.traverse((o) => {
    if (o.isMesh) o.material = Object.assign(o.material.clone(), { color: color(tone) });
  });
  return scaled(t, s);
}

/**
 * The chapel's fallen bell (R52, §I R46 `barrens_chapel_bell`): a bronze bell on its side in the
 * nettles, verdigris in its folds, a crack up its waist; the stump of its yoke beside it.
 */
export function chapelBell() {
  const K = barrensMaterials();
  const g = new THREE.Group();
  const profile = [
    [0.0, 0.95],
    [0.18, 0.94],
    [0.27, 0.86],
    [0.3, 0.7],
    [0.34, 0.45],
    [0.45, 0.2],
    [0.56, 0.06],
    [0.58, 0.0],
    [0.53, 0.02],
    [0.42, 0.18],
    [0.3, 0.44],
    [0.25, 0.7],
    [0.2, 0.84],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bell = new THREE.Group();
  bell.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 24), K.bronze));
  bell.add(part(new THREE.TorusGeometry(0.1, 0.035, 6, 10), K.bronze, { y: 1.0 }));
  // the crack, up the waist from the lip
  bell.add(part(new THREE.BoxGeometry(0.02, 0.45, 0.02), K.dark, { x: 0.36, y: 0.32, rz: 0.45 }));
  bell.rotation.set(0, 0.5, Math.PI / 2 - 0.12);
  bell.position.set(0.5, 0.5, 0);
  g.add(bell);
  // the yoke's broken beam
  g.add(part(roughBox(1.2, 0.18, 0.2, 5991, 0.06), K.wood, { x: -0.25, y: 0.09, z: 0.55, ry: 0.4 }));
  g.add(part(new THREE.BoxGeometry(0.05, 0.05, 0.3), K.ironOld, { x: -0.6, y: 0.2, z: 0.4, ry: 0.4 }));
  // the nettles round it
  for (const [x, z, s] of [
    [-0.5, -0.3, 1.4],
    [0.1, 0.65, 1.2],
    [1.1, -0.35, 1.3],
    [-0.2, -0.6, 1.1],
  ]) {
    const t = tuft(Math.round(5992 + x * 10 + z * 100), NETTLE, s);
    t.position.set(x, 0, z);
    g.add(t);
  }
  return g;
}

/**
 * The bones with the unsent letter (R52, §I R46 `barrens_letter`): the run's bone pile, a soldier
 * fallen where he sat, and a folded page in the ash by his hand. No other zone bakes it, so it is
 * baked here (R52: reused where a sibling has it).
 */
export function bonesLetter() {
  const K = barrensMaterials();
  const g = bonePile(5995);
  const page = new THREE.Group();
  page.add(part(new THREE.PlaneGeometry(0.22, 0.28), K.letter, { rx: -Math.PI / 2 + 0.06, y: 0.012 }));
  page.add(part(new THREE.PlaneGeometry(0.22, 0.14), K.letter, { rx: -Math.PI / 2 + 0.7, y: 0.05, z: -0.17 }));
  page.position.set(0.42, 0, 0.3);
  page.rotation.y = 0.5;
  g.add(page);
  // a rusted helm and a sword's broken blade beside him
  const h = helm(K, 2, 5996);
  h.rotation.set(0.2, 0.4, 1.4);
  h.position.set(-0.45, 0.12, 0.2);
  g.add(h);
  g.add(part(new THREE.BoxGeometry(0.05, 0.012, 0.55), K.ironOld, { x: 0.1, y: 0.01, z: -0.4, ry: 1.1 }));
  return g;
}

/** Ash-dulled grass (R52 "grass tuft", verge dressing): the nature kit's tuft in the Barrens' green. */
export function ashGrass(seed) {
  return tuft(seed, GRASS_ASH, 1.1);
}

/**
 * Wildflowers (R52, §I R46 `barrens_wildflowers`): a patch of the Barrens' grass with a few pale
 * flowers pushing up through it, the zone's one hope.
 */
export function wildflowers(seed) {
  const g = new THREE.Group();
  const R = rng(seed);
  for (let i = 0; i < 3; i++) {
    const t = tuft(seed * 3 + i, mix(GRASS_ASH, "arcaneDeep", 0.2), 0.9 + R() * 0.4);
    t.position.set((R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.4);
    g.add(t);
  }
  const petal = plain(FLOWER, { rough: 0.8 });
  const eye = plain(FLOWER_EYE, { rough: 0.8 });
  const stem = plain(GRASS_ASH, { rough: 1 });
  for (let i = 0; i < 9; i++) {
    const x = (R() - 0.5) * 0.6;
    const z = (R() - 0.5) * 0.5;
    const h = 0.22 + R() * 0.2;
    g.add(rod(V3(x, 0, z), V3(x + (R() - 0.5) * 0.05, h, z), 0.006, 0.005, stem, 4));
    const head = new THREE.Group();
    for (let k = 0; k < 5; k++) head.add(part(new THREE.SphereGeometry(0.024, 5, 4), petal, { x: Math.cos((k / 5) * Math.PI * 2) * 0.026, z: Math.sin((k / 5) * Math.PI * 2) * 0.026, sy: 0.4 }));
    head.add(part(new THREE.SphereGeometry(0.014, 5, 4), eye, { y: 0.008 }));
    head.position.set(x, h, z);
    head.rotation.set(0.5 + R() * 0.3, R() * 3, 0);
    g.add(head);
  }
  return g;
}
