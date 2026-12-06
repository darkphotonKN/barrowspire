// Castle Varnhold's exterior (FS-94CK3 §E R24, §J R57): the modular pieces the client lays on the
// castle stamp's rects by kind (R26): the curtain wall's segments along its four sides, a round
// tower on each corner rect, the gatehouse on its rect proud of the south curtain, and inside the
// curtain the keep's lower mass and the inner roofs, so no ground shows within it.
//
// In the Spire's masonry and stone (tower.js, spire.js's doorway idiom) at castle scale, so the
// castle and the Spire read as one people's building. Only what the camera frames is modelled: no
// piece stands taller than the logical view's height above its base (CASTLE_FRAME_PX), so its upper
// storeys run out of the top of the frame and the castle reads big, never squat. The masonry goes
// dark as it climbs (masonry `fade`), as the Spire's drum does. The gatehouse's two lanterns are the
// only amber on it. Each piece is one sprite, so FS-9PN7X's occlusion fade works on each as on a
// building's.
//
// One three.js unit is one tile edge (40 world px), +x is world +x, +z is world +y (south, toward
// the viewer), +y is up; each piece's origin is the centre of its footprint, on the ground.

import * as THREE from "three";
import { fbm, rng, smoothstep, vnoise } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { materials, pixelTexture, plain, textured } from "../materials.js";
import { part } from "./util.js";
import { PX, masonry, roughBox, stoneMat, towerMaterials } from "./tower.js";

// ── Dimensions (tile edges) ─────────────────────────────────────────────────────────
/** A curtain segment's length (160 px, R24), its thickness and its wall-walk's height. */
export const CURTAIN = { length: 4, thick: 1.0, h: 6.4, merlon: 0.75 };
/** A corner tower: its radius (the 240 × 240 rect, R22) and its parapet's top. */
export const TOWER = { r: 2.95, h: 8.6 };
/** The gatehouse rect (R22): 320 × 160 px. Its drums, their height and the arch between them. */
export const GATEHOUSE = { w: 8, d: 4, drumR: 1.6, drumX: 2.2, h: 8.2, archHalf: 1.0, archSpring: 2.3 };
/** The keep's lower mass: its footprint (a block in the middle of the curtain) and its cut height. */
export const KEEP = { w: 8, d: 8, h: 12.6 };
/** An inner roof tile: its footprint, the walls' eave height under it and its ridge. */
export const ROOF = { size: 4, eave: 4.3, ridge: 6.0 };
/**
 * The frame bound (R24): a piece is never drawn taller than the logical view's height above its
 * base. The logical view is 720 px high, shown at the world camera's 1.2 zoom: 600 sprite px.
 */
export const CASTLE_FRAME_PX = 720 / 1.2;

/** The lanterns' warm pool: between them, under the arch's head (the manifest light). */
export const GATE_LIGHT = [0, 2.4, GATEHOUSE.d / 2 + 0.3];

// ── Palette (BARROW blends only) ─────────────────────────────────────────────────────
const SLATE_ROOF = mix("slate", "charcoal", 0.35);
const LEAD = mix("slate", "slateLight", 0.3);
const IRON = mix("charcoal", "slate", 0.35);

let CASTLE = null;

/** The castle's materials, built once per bake (seeded, so deterministic). */
function castleMaterials() {
  if (CASTLE) return CASTLE;
  const T = towerMaterials();
  const face = (w, h, seed, fade) => stoneMat(masonry(w, h, { key: 5500, seed, course: [30, 44], block: [48, 96], grime: 0.75, damp: 0.6, moss: 0.3, flaws: 6, fade }), { bump: 1.5 });
  const tiles = (tone, s) =>
    textured(
      pixelTexture(128, 128, (x, y) => {
        const row = Math.floor(y / 10);
        const joint = y % 10 < 1.5 || (x + (row % 2) * 8) % 16 < 1.2;
        return shade(tone, (0.72 + 0.4 * fbm(x / 10, y / 10, s)) * (joint ? 0.55 : 1) * (0.92 + 0.12 * vnoise(x / 3, y / 3, s + 1)));
      }),
      { rough: 0.9, bump: 1 },
    );
  CASTLE = {
    T,
    face,
    // a curtain's face over its whole segment, dark above the second storey
    curtain: (seed) => face(Math.round(PX * CURTAIN.length), Math.round(PX * (CURTAIN.h + CURTAIN.merlon)), seed, [4.2, CURTAIN.h + 2]),
    curtainEnd: face(Math.round(PX * CURTAIN.thick), Math.round(PX * CURTAIN.h), 41, [4.2, CURTAIN.h + 2]),
    dressed: stoneMat(masonry(256, 256, { key: 5350, seed: 31, course: [40, 60], block: [50, 90], lift: 1.15, grime: 0, damp: 0.2, flaws: 2 }), { bump: 1.3 }),
    slot: plain(mix("pitch", "charcoal", 0.4), { rough: 1 }),
    void: new THREE.MeshBasicMaterial({ color: color("pitch") }),
    roof: tiles(SLATE_ROOF, 6101),
    lead: textured(pixelTexture(64, 64, (x, y) => shade(LEAD, (0.7 + 0.35 * fbm(x / 8, y / 8, 6103)) * (x % 16 < 1 ? 0.6 : 1))), { rough: 0.8, metal: 0.3 }),
    iron: textured(pixelTexture(64, 64, (x, y) => shade(IRON, 0.75 + 0.4 * fbm(x / 6, y / 6, 6105))), { metal: 0.6, rough: 0.65 }),
    flame: new THREE.MeshStandardMaterial({ color: color("pitch"), emissive: color("amber"), emissiveIntensity: 1.05 }),
  };
  return CASTLE;
}

/** Merlons along a run of `length` on the line z = `z`, their tops at `top` (a box each, rough-hewn). */
function merlons(g, C, length, y, z, seed, ry = 0, cx = 0, cz = 0) {
  const R = rng(seed);
  const step = 0.9;
  const n = Math.floor(length / step);
  const x0 = -((n - 1) * step) / 2;
  for (let i = 0; i < n; i++) {
    const m = part(roughBox(0.5, CURTAIN.merlon, 0.32, Math.floor(R() * 1000), 0.03), C.T.block, { y: y + CURTAIN.merlon / 2 });
    const x = x0 + i * step;
    m.position.x = cx + Math.cos(ry) * x + Math.sin(ry) * z;
    m.position.z = cz - Math.sin(ry) * x + Math.cos(ry) * z;
    m.rotation.y = ry;
    g.add(m);
  }
}

/** An arrow slit on a flat face at (x, y) on the plane z = `z`, facing +z: dark, with dressed jambs and lintel. */
function slit(g, C, x, y, z, h = 1.1) {
  g.add(part(new THREE.BoxGeometry(0.1, h, 0.04), C.slot, { x, y, z }));
  for (const s of [-1, 1]) g.add(part(new THREE.BoxGeometry(0.1, h + 0.08, 0.06), C.dressed, { x: x + s * 0.1, y, z: z + 0.005 }));
  g.add(part(roughBox(0.42, 0.14, 0.1, Math.round(x * 31 + y * 7), 0.05), C.dressed, { x, y: y + h / 2 + 0.08, z: z + 0.01 }));
}

// ── The curtain wall ─────────────────────────────────────────────────────────────────

/**
 * One curtain segment (R24): 160 px of crenellated wall along its axis (`x` along world x, `y`
 * along world y), masonry both faces with a battered plinth, a string course under the wall-walk
 * and merlons along both edges of it. `variant`: `plain`, or `slit`, two arrow slits and a shallow
 * buttress between them.
 */
export function curtainSegment(axis, variant) {
  const C = castleMaterials();
  const { length: L, thick: D, h } = CURTAIN;
  const g = new THREE.Group();
  const face = C.curtain(variant === "slit" ? 23 : 17);
  g.add(part(new THREE.BoxGeometry(L + 0.02, h, D), [C.curtainEnd, C.curtainEnd, C.T.cap, C.T.cap, face, face], { y: h / 2 }));
  // the battered plinth both sides, a string course and the walk's parapet edges
  for (const s of [-1, 1]) {
    g.add(part(roughBox(L + 0.02, 0.7, 0.24, 61 + s, 0.03), C.T.block, { y: 0.35, z: s * (D / 2 + 0.08) }));
    g.add(part(new THREE.BoxGeometry(L + 0.02, 0.14, 0.12), C.dressed, { y: h - 0.35, z: s * (D / 2 + 0.04) }));
  }
  for (const s of [-1, 1]) merlons(g, C, L, h, s * (D / 2 - 0.16), 70 + s + (variant === "slit" ? 5 : 0));
  if (variant === "slit") {
    for (const s of [-1, 1]) for (const x of [-1.1, 1.1]) slit(g, C, x, 3.6, s * (D / 2 + 0.01));
    for (const s of [-1, 1]) {
      g.add(part(new THREE.BoxGeometry(0.7, 4.6, 0.32), [C.curtainEnd, C.curtainEnd, C.T.cap, C.T.cap, C.curtainEnd, C.curtainEnd], { y: 2.3, z: s * (D / 2 + 0.16) }));
      g.add(part(roughBox(0.76, 0.12, 0.5, 80 + s, 0.03), C.dressed, { y: 4.62, z: s * (D / 2 + 0.12), rx: s * 0.6 }));
    }
  }
  if (axis === "y") g.rotation.y = Math.PI / 2;
  return g;
}

// ── Round towers ─────────────────────────────────────────────────────────────────────

/** A drum of masonry, battered at its foot, darkening as it climbs; `r` its radius, `h` its height. */
function drum(g, C, r, h, seed, at = [0, 0]) {
  const tex = masonry(768, 512, { key: 5500, seed, course: [30, 44], block: [48, 96], grime: 0.7, damp: 0.7, moss: 0.3, flaws: 6 });
  for (const t of [tex.map, tex.bump]) t.repeat.set(Math.max(2, Math.round((r * 2 * Math.PI) / 6)), h / 4);
  const geo = new THREE.CylinderGeometry(r, r, h, 56, 16, false);
  geo.translate(0, h / 2, 0);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const v = (0.62 + 0.38 * smoothstep(0, 1.6, y)) * (1 - 0.55 * smoothstep(4.5, h + 1.5, y));
    col.fill(v, i * 3, i * 3 + 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.add(part(geo, stoneMat(tex, { bump: 1.4, vc: true }), { x: at[0], z: at[1] }));
  g.add(part(new THREE.CylinderGeometry(r + 0.02, r + 0.4, 1.0, 56, 1, true), C.T.block, { x: at[0], y: 0.5, z: at[1] }));
}

/** A drum's parapet: a corbel ring, the parapet and its merlons round the top at `h`. */
function drumParapet(g, C, r, h, seed, at = [0, 0]) {
  const R = rng(seed);
  const n = Math.round(r * 2 * Math.PI / 0.45);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.add(part(roughBox(0.2, 0.26, 0.22, Math.floor(R() * 1000), 0.06), C.dressed, { x: at[0] + Math.sin(a) * (r + 0.08), y: h - 0.5, z: at[1] + Math.cos(a) * (r + 0.08), ry: a }));
  }
  g.add(part(new THREE.CylinderGeometry(r + 0.2, r + 0.2, 0.5, 56, 1, false), C.T.cap, { x: at[0], y: h - 0.12, z: at[1] }));
  const m = Math.round(r * 2 * Math.PI / 0.9);
  for (let i = 0; i < m; i++) {
    const a = (i / m) * Math.PI * 2;
    g.add(part(roughBox(0.5, CURTAIN.merlon, 0.3, Math.floor(R() * 1000), 0.03), C.T.block, { x: at[0] + Math.sin(a) * (r + 0.05), y: h + 0.13 + CURTAIN.merlon / 2, z: at[1] + Math.cos(a) * (r + 0.05), ry: a }));
  }
}

/** Slits round a drum at angles `deg` (0 the front, +z) and heights. */
function drumSlits(g, C, r, list, at = [0, 0]) {
  for (const [deg, y] of list) {
    const a = (deg * Math.PI) / 180;
    const p = (d) => ({ x: at[0] + Math.sin(a) * (r + d), z: at[1] + Math.cos(a) * (r + d), ry: a });
    g.add(part(new THREE.BoxGeometry(0.1, 1.1, 0.04), C.slot, { y, ...p(0.01) }));
    g.add(part(roughBox(0.42, 0.14, 0.1, deg + Math.round(y * 10), 0.05), C.dressed, { y: y + 0.63, ...p(0.03) }));
    g.add(part(roughBox(0.36, 0.1, 0.12, deg + Math.round(y * 10) + 1, 0.05), C.dressed, { y: y - 0.58, ...p(0.03) }));
  }
}

/** A round corner tower (R24) on its 240 × 240 rect: battered drum, slits, a string course and parapet. */
export function cornerTower() {
  const C = castleMaterials();
  const { r, h } = TOWER;
  const g = new THREE.Group();
  drum(g, C, r, h - 0.4, 6111);
  g.add(part(new THREE.CylinderGeometry(r + 0.1, r + 0.1, 0.18, 56), C.dressed, { y: 4.6 }));
  drumSlits(g, C, r, [
    [-60, 2.6],
    [0, 3.0],
    [60, 2.6],
    [-30, 6.4],
    [30, 6.4],
    [120, 3.0],
    [-120, 3.0],
    [180, 6.4],
  ]);
  drumParapet(g, C, r, h - 0.4, 6113);
  return g;
}

// ── The gatehouse ────────────────────────────────────────────────────────────────────

/** A pointed arch's outline (spire.js's idiom): `half` wide each side, springing at `spring`. */
function archOutline(half, spring, n = 12) {
  const arc = half * 1.5;
  const cx = arc - half;
  const top = Math.acos(-cx / arc);
  const left = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI - (Math.PI - top) * (i / n);
    left.push([cx + arc * Math.cos(a), spring + arc * Math.sin(a)]);
  }
  const right = left
    .slice(0, -1)
    .reverse()
    .map(([x, y]) => [-x, y]);
  return [[-half, 0], ...left, ...right, [half, 0]];
}

/**
 * The gatehouse (R24): twin drum towers round a dark pointed arch, the portcullis raised in its
 * head, a lantern each side burning amber (the only amber on the castle), a parapet across the
 * front between the drums. Stands on its 320 × 160 rect proud of the south curtain; the door gate
 * is at its foot (R23).
 */
export function gatehouse() {
  const C = castleMaterials();
  const M = materials();
  const { w, d, drumR, drumX, h, archHalf, archSpring } = GATEHOUSE;
  const g = new THREE.Group();
  const front = d / 2;
  for (const s of [-1, 1]) {
    drum(g, C, drumR, h - 0.4, 6121 + s, [s * drumX, 0]);
    drumParapet(g, C, drumR, h - 0.4, 6123 + s, [s * drumX, 0]);
    drumSlits(g, C, drumR, [
      [s * 50, 2.6],
      [s * 20, 5.6],
    ], [s * drumX, 0]);
  }
  // the block between the drums, pierced by the arch
  const midW = 2 * (drumX - drumR * 0.55);
  const midH = h - 1.2;
  const arch = archOutline(archHalf, archSpring);
  const apex = Math.max(...arch.map(([, y]) => y));
  const outline = new THREE.Shape();
  [[-midW / 2, 0], [midW / 2, 0], [midW / 2, midH], [-midW / 2, midH]].forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)));
  const hole = new THREE.Path();
  arch.forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
  outline.holes.push(hole);
  const tex = masonry(Math.round(PX * midW), Math.round(PX * midH), { key: 5500, seed: 6125, course: [30, 44], block: [48, 96], grime: 0.75, damp: 0.55, moss: 0.3, flaws: 5, fade: [4.4, midH + 2], soot: [-1, 1].map((s) => ({ x: Math.round((midW / 2 + s * (archHalf + 0.55)) * PX), y: Math.round(2.9 * PX), r: 28 })) });
  for (const t of [tex.map, tex.bump]) {
    t.repeat.set(1 / midW, 1 / midH);
    t.offset.set(0.5, 0);
  }
  const geo = new THREE.ExtrudeGeometry(outline, { depth: d, bevelEnabled: false, curveSegments: 1 });
  g.add(part(geo, [stoneMat(tex, { bump: 1.5 }), C.T.dark], { z: front - d }));
  // the dark beyond the arch, and the passage floor
  g.add(part(new THREE.PlaneGeometry(archHalf * 2, apex), C.void, { y: apex / 2, z: front - 1.6 }));
  g.add(part(new THREE.BoxGeometry(archHalf * 2, 0.1, d), C.T.dark, { y: 0.05 }));
  // the arch's voussoirs, two orders, and a keystone
  for (const [grow, proud] of [
    [0.22, 0.05],
    [0.42, 0.1],
  ]) {
    const inner = archOutline(archHalf + grow - 0.2, archSpring);
    const outer = archOutline(archHalf + grow, archSpring);
    const ring = new THREE.Shape();
    outer.forEach(([x, y], i) => (i ? ring.lineTo(x, y) : ring.moveTo(x, y)));
    const ih = new THREE.Path();
    inner.forEach(([x, y], i) => (i ? ih.lineTo(x, y) : ih.moveTo(x, y)));
    ring.holes.push(ih);
    g.add(part(new THREE.ExtrudeGeometry(ring, { depth: proud + 0.02, bevelEnabled: false, curveSegments: 1 }), [C.dressed, C.dressed], { z: front - 0.02 }));
  }
  g.add(part(roughBox(0.34, 0.46, 0.16, 6127, 0.05), C.dressed, { y: apex + 0.36, z: front + 0.08 }));
  // the portcullis, raised: its spiked foot hanging in the arch's head
  const pz = front - 0.35;
  const foot = archSpring + 0.6;
  for (let x = -archHalf + 0.12; x <= archHalf - 0.11; x += 0.2) {
    g.add(part(new THREE.BoxGeometry(0.05, 1.2, 0.05), C.iron, { x, y: foot + 0.6, z: pz }));
    g.add(part(new THREE.ConeGeometry(0.035, 0.18, 4), C.iron, { x, y: foot - 0.09, z: pz, rx: Math.PI }));
  }
  for (const y of [foot + 0.15, foot + 0.55]) g.add(part(new THREE.BoxGeometry(archHalf * 2, 0.05, 0.06), C.iron, { y, z: pz }));
  // a lantern each side of the arch: an iron bracket and cage, amber within
  for (const s of [-1, 1]) {
    const x = s * (archHalf + 0.55);
    const y = 2.9;
    const z = front + 0.3;
    g.add(part(new THREE.BoxGeometry(0.04, 0.04, 0.3), M.iron, { x, y: y + 0.32, z: front + 0.15 }));
    g.add(part(new THREE.BoxGeometry(0.2, 0.3, 0.2), C.flame, { x, y, z }));
    for (const [ox, oz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      g.add(part(new THREE.BoxGeometry(0.025, 0.34, 0.025), M.iron, { x: x + ox * 0.11, y, z: z + oz * 0.11 }));
    g.add(part(new THREE.ConeGeometry(0.17, 0.14, 4), M.iron, { x, y: y + 0.24, z, ry: Math.PI / 4 }));
  }
  // slits over the arch, a corbel table and the parapet across the front
  for (const s of [-1, 1]) slit(g, C, s * 0.7, 5.0, front + 0.01, 0.9);
  const R = rng(6129);
  for (let x = -midW / 2 + 0.2; x <= midW / 2 - 0.19; x += 0.4)
    g.add(part(roughBox(0.18, 0.24, 0.2, Math.floor(R() * 1000), 0.06), C.dressed, { x, y: midH - 0.4, z: front + 0.08 }));
  g.add(part(new THREE.BoxGeometry(midW + 0.2, 0.5, 0.3), C.T.cap, { y: midH - 0.05, z: front + 0.04 }));
  merlons(g, C, midW, midH + 0.2, front, 6131);
  merlons(g, C, midW, midH + 0.2, front - d + 0.15, 6133);
  return g;
}

// ── Inside the curtain ───────────────────────────────────────────────────────────────

/**
 * The keep's lower mass (R24): a great square block of masonry in the middle of the footprint,
 * pilaster buttresses at its corners and middles, rows of slits and string courses, its upper
 * storeys running dark into the top of the frame (cut at KEEP.h, never capped).
 */
export function keepMass() {
  const C = castleMaterials();
  const { w, d, h } = KEEP;
  const g = new THREE.Group();
  const fade = [5.5, h + 2.5];
  const fx = C.face(Math.round(PX * w), Math.round(PX * h), 6141, fade);
  const fz = C.face(Math.round(PX * d), Math.round(PX * h), 6143, fade);
  g.add(part(new THREE.BoxGeometry(w, h, d), [fz, fz, C.lead, C.T.dark, fx, fx], { y: h / 2 }));
  // the parapet round its leaded top, should the frame ever reach it
  for (const [ry, off, len] of [
    [0, d / 2 - 0.16, w],
    [0, -d / 2 + 0.16, w],
    [Math.PI / 2, w / 2 - 0.16, d],
    [Math.PI / 2, -w / 2 + 0.16, d],
  ])
    merlons(g, C, len, h, off, 6147 + Math.round(off * 3 + ry * 5), ry);
  // battered plinth all round
  for (const [sx, sz, len, ry] of [
    [0, 1, w, 0],
    [0, -1, w, 0],
    [1, 0, d, Math.PI / 2],
    [-1, 0, d, Math.PI / 2],
  ])
    g.add(part(roughBox(len + 0.3, 1.0, 0.3, 6145 + sx + sz * 3, 0.03), C.T.block, { x: (sx * (w + 0.3)) / 2, y: 0.5, z: (sz * (d + 0.3)) / 2, ry }));
  // pilasters at the corners and the middle of each face
  for (const x of [-w / 2, 0, w / 2])
    for (const z of [-d / 2, d / 2]) g.add(part(new THREE.BoxGeometry(0.7, h, 0.36), [fz, fz, C.T.dark, C.T.dark, fx, fx], { x, y: h / 2, z: z + Math.sign(z) * 0.16 }));
  for (const z of [0])
    for (const x of [-w / 2, w / 2]) g.add(part(new THREE.BoxGeometry(0.36, h, 0.7), [fz, fz, C.T.dark, C.T.dark, fx, fx], { x: x + Math.sign(x) * 0.16, y: h / 2, z }));
  // string courses at the storeys
  for (const y of [4.4, 8.4]) {
    g.add(part(new THREE.BoxGeometry(w + 0.5, 0.16, 0.14), C.dressed, { y, z: d / 2 + 0.06 }));
    g.add(part(new THREE.BoxGeometry(0.14, 0.16, d + 0.5), C.dressed, { x: w / 2 + 0.06, y }));
    g.add(part(new THREE.BoxGeometry(0.14, 0.16, d + 0.5), C.dressed, { x: -w / 2 - 0.06, y }));
    g.add(part(new THREE.BoxGeometry(w + 0.5, 0.16, 0.14), C.dressed, { y, z: -d / 2 - 0.06 }));
  }
  // slits on the two faces the camera sees, and a tall window on each storey's middle
  for (const y of [2.6, 6.4, 10.4])
    for (const x of [-2, 2]) {
      slit(g, C, x, y, d / 2 + 0.01);
      const s = new THREE.Group();
      slit(s, C, x, y, 0);
      s.rotation.y = Math.PI / 2;
      s.position.x = w / 2 + 0.01;
      g.add(s);
    }
  return g;
}

/**
 * An inner roof tile (R24): one 160 × 160 px cell of the castle's inner buildings, its walls to
 * the eaves and its roof above, filling the curtain's inside so no ground shows. `ridge`: `x` a
 * pitched slate roof with its ridge along world x, `y` along world y, `flat` a leaded flat with a
 * chimney stack.
 */
export function innerRoof(ridge) {
  const C = castleMaterials();
  const { size: S, eave, ridge: top } = ROOF;
  const g = new THREE.Group();
  const face = C.face(Math.round(PX * S), Math.round(PX * eave), ridge === "flat" ? 6151 : 6153, [2.5, eave + 1.5]);
  g.add(part(new THREE.BoxGeometry(S, eave, S), [face, face, C.T.dark, C.T.dark, face, face], { y: eave / 2 }));
  if (ridge === "flat") {
    g.add(part(new THREE.BoxGeometry(S + 0.1, 0.12, S + 0.1), C.lead, { y: eave + 0.06 }));
    g.add(part(new THREE.BoxGeometry(S + 0.12, 0.4, 0.2), C.T.cap, { y: eave + 0.2, z: S / 2 - 0.05 }));
    g.add(part(new THREE.BoxGeometry(0.2, 0.4, S + 0.12), C.T.cap, { y: eave + 0.2, x: S / 2 - 0.05 }));
    const stack = C.face(Math.round(PX * 0.9), Math.round(PX * 2.2), 6155);
    g.add(part(new THREE.BoxGeometry(0.9, 2.2, 0.7), [stack, stack, C.T.cap, C.T.cap, stack, stack], { x: -0.6, y: eave + 1.1, z: -0.5 }));
    g.add(part(new THREE.BoxGeometry(1.0, 0.12, 0.8), C.dressed, { x: -0.6, y: eave + 2.26, z: -0.5 }));
    return g;
  }
  // a pitched roof: two slopes meeting at the ridge, gables of masonry at the ends
  const rise = top - eave;
  const half = S / 2;
  const slope = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const s of [-1, 1])
    g.add(part(new THREE.BoxGeometry(S + 0.16, 0.1, slope + 0.12), C.roof, { y: eave + rise / 2 + 0.04, z: (s * half) / 2, rx: s * ang }));
  g.add(part(new THREE.BoxGeometry(S + 0.2, 0.14, 0.18), C.lead, { y: top + 0.08 }));
  const gable = new THREE.Shape();
  gable.moveTo(-half, 0);
  gable.lineTo(half, 0);
  gable.lineTo(0, rise);
  gable.closePath();
  for (const s of [-1, 1]) {
    const geo = new THREE.ExtrudeGeometry(gable, { depth: 0.2, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    g.add(part(geo, [C.T.block, C.T.block], { x: s * (half - 0.1) - 0.1, y: eave }));
  }
  if (ridge === "y") g.rotation.y = Math.PI / 2;
  return g;
}
