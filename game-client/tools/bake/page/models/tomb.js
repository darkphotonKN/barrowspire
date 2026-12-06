// The tombs' kit (FS-RSRDG §F R40): sandstone-block wall pieces cut as the tower's masonry pieces
// are (tower.js `partitionWall`, `partitionPost`, in a sandstone stone), a glyph-panel wall piece,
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
import { mix, shade } from "../palette.js";
import { canvasTexture, materials, mkCanvas, pixelTexture, plain, textured } from "../materials.js";
import { part, scaled } from "./util.js";
import { MASONRY_TONES, masonry, partitionPost, partitionWall, roughBox, rubble, stoneMat } from "./tower.js";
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

// ── Materials ────────────────────────────────────────────────────────────────────

let TOMB = null;

/**
 * The tomb's stone set, keyed as tower.js `towerMaterials` is for the keys a partition piece reads
 * (`block`, `blockLight`, `pier`, `cap`, `core`, `rust`), each in sandstone, so the tower's cutting
 * draws a tomb's walls with no second cutter.
 */
export function tombMaterials() {
  if (TOMB) return TOMB;
  const T = SANDSTONE;
  const cap = (s) =>
    pixelTexture(128, 128, (x, y) => {
      const n = fbm(x / 14, y / 14, s, 4);
      const joint = Math.abs(((x + 64 * Math.floor(y / 64)) % 64) - 32) > 30 || y % 64 < 2;
      return shade(mix(T.mid, T.hi, n * 0.6), (0.72 + 0.4 * n) * (joint ? 0.6 : 1) * (0.92 + 0.1 * vnoise(x / 2, y / 2, s + 1)));
    });
  const tones = { tones: SANDSTONE };
  TOMB = {
    pier: stoneMat(masonry(64, 512, { key: 6520, course: [34, 46], block: [64, 64], lift: 1.1, grime: 0.3, flaws: 0, ...tones }), { bump: 1.2 }),
    blockLight: stoneMat(masonry(128, 128, { key: 6550, course: [40, 60], block: [50, 90], lift: 1.12, grime: 0, damp: 0.2, flaws: 2, ...tones }), { bump: 1.4 }),
    block: stoneMat(masonry(128, 128, { key: 6500, course: [40, 60], block: [50, 90], grime: 0, damp: 0.2, flaws: 2, ...tones }), { bump: 1.4 }),
    cap: textured(cap(6501), { rough: 0.95, bump: 0.8 }),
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

// ── Glyph-carved faces ──────────────────────────────────────────────────────────

/**
 * Paints a glyph panel onto a masonry face's texture (tower.js `masonry`'s `{ map, bump }`, its
 * canvases at PX a tile edge, the ground at the bottom): a recessed field with a raised border,
 * between `from` and `to` tile edges up the face, and rows of glyphs carved in low relief inside.
 */
function paintGlyphPanel(tex, { from, to, seed }) {
  const col = tex.map.image;
  const bmp = tex.bump.image;
  const W = col.width;
  const Hp = col.height;
  const px = W; // one tile edge
  const y0 = Math.round(Hp - to * px);
  const y1 = Math.round(Hp - from * px);
  const x0 = Math.round(W * 0.1);
  const x1 = W - x0;
  const c = col.getContext("2d");
  const b = bmp.getContext("2d");
  // the recessed field: one dressed slab over the courses, smooth, a shade darker, lower in the bump
  const field = c.getImageData(x0, y0, x1 - x0, y1 - y0);
  for (let y = 0; y < y1 - y0; y++)
    for (let x = 0; x < x1 - x0; x++) {
      const m = fbm(x / 16, y / 16, seed, 4);
      const p = shade(mix(SANDSTONE.lo, SANDSTONE.mid, 0.55 + 0.35 * m), 0.82 + 0.16 * m + 0.05 * vnoise(x / 2, y / 2, seed + 1));
      field.data.set([p[0], p[1], p[2], 255], (y * (x1 - x0) + x) * 4);
    }
  c.putImageData(field, x0, y0);
  b.fillStyle = "rgb(110,110,110)";
  b.fillRect(x0, y0, x1 - x0, y1 - y0);
  // the border: a raised fillet round it, pale on top, dark under
  for (const [ctx, style, d] of [
    [c, "rgba(255,240,210,0.3)", -1],
    [c, "rgba(30,20,10,0.45)", 1],
    [b, "rgb(220,220,220)", 0],
  ]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + d, y0 + d, x1 - x0, y1 - y0);
  }
  // register lines between the rows, then the glyphs
  const cell = 26;
  const rows = Math.floor((y1 - y0 - 8) / cell);
  for (let r = 1; r < rows; r++) {
    const y = y0 + 4 + r * cell;
    c.fillStyle = "rgba(30,20,10,0.35)";
    c.fillRect(x0 + 4, y, x1 - x0 - 8, 1);
    b.fillStyle = "rgb(60,60,60)";
    b.fillRect(x0 + 4, y, x1 - x0 - 8, 1);
  }
  carveGlyphs(c, x0 + 4, y0 + 4, x1 - x0 - 8, rows * cell, cell, seed, { groove: "rgba(28,18,8,0.8)", lip: "rgba(255,238,200,0.4)" });
  carveGlyphs(b, x0 + 4, y0 + 4, x1 - x0 - 8, rows * cell, cell, seed, { groove: "rgb(20,20,20)", lip: "rgb(210,210,210)" });
  tex.map.needsUpdate = true;
  tex.bump.needsUpdate = true;
}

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

// ── Walls (FS-RSRDG §E R33, the wall-sheet option) ──────────────────────────────────

/** A tomb wall's stone for the tower's cutter: the sandstone set and blends, and the glyph panel's painter. */
const tombStone = (variant, back, seed) => ({
  T: tombMaterials(),
  tones: SANDSTONE,
  ...(variant === "glyph" ? { face: (tex) => paintGlyphPanel(tex, back ? { from: 0.45, to: 2.75, seed: 6600 + seed } : { from: 0.3, to: 0.92, seed: 6610 + seed }) } : {}),
});

/**
 * One tile of a tomb's sandstone wall, cut as the tower's partition piece (same heights, span,
 * frame and anchor, so the client cuts a tomb's walls as it cuts the run's, `WallSheets` prefix
 * `tomb_`). `variant` is plain | pillar | glyph: the glyph piece is the plain piece with a carved
 * panel of glyph rows in low relief on its face.
 */
export function tombWall(H, variant, axis, seed) {
  return partitionWall(H, variant === "glyph" ? "plain" : variant, axis, seed, tombStone(variant, H > 2, seed));
}

/** A tomb's corner pier, the tower's in sandstone. */
export const tombPost = (H) => partitionPost(H, { T: tombMaterials(), tones: SANDSTONE });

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
