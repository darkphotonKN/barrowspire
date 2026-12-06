// The Wayfarers' Road's props (FS-W7RM2 §F R27): the bandits' camp, the road's wrecks, markers
// and crossings, and the two compass stones. Authored in code (ADR-0020, ADR-0021; never
// sourced), on the town's materials, key light and scale (models/town.js), and reusing the town's
// kit where it serves: the wagons are the town's cart re-dressed (`cartBody`), the notice post is
// its signpost (`signpost`), and the two compass stones are one standing-stone model re-tinted
// (ADR-0116, ADR-0117). Ultima Online's hand-made props are the fidelity bar; BARROW tones only,
// nothing amber (amber means interactable) and nothing arcane-green.
//
// One three.js unit is one tile edge (40 world px); +x is world +x, +z is world +y. Each model's
// origin is the centre of its footprint, the point the scene places it on. A player stands about
// 1.6 tiles tall.

import * as THREE from "three";
import { clamp, fbm, fbm3, rng, smoothstep, vnoise, voronoi } from "../noise.js";
import { mix, shade } from "../palette.js";
import { glow, materials, pixelTexture, plain, textured } from "../materials.js";
import { cartBody, crateModel, plank, signpost, townMaterials, wheel } from "./town.js";
import { joint, part, rod, V3 } from "./util.js";

/** The view's diagonal: a face turned by it looks straight at the camera (sealed.js FACE_VIEW). */
const FACE_VIEW = Math.PI / 4;

// ── Palette (BARROW blends only) ───────────────────────────────────────────────────
const CANVAS = mix(mix("vellumFaint", "vellumDark", 0.4), "barrowBrown", 0.22);
const PATCH = [mix("vellumFaint", "barrowDeep", 0.38), mix("vellumDark", "barrowBrown", 0.45), mix(CANVAS, "slateLight", 0.35)];
const HIDE = [mix("barrowBrown", "umber", 0.25), mix("barrowBrown", "vellumFaint", 0.3), mix("barrowDeep", "umber", 0.3), mix("barrowBrown", "barrowDeep", 0.5)];
const ASH = mix(mix("slateLight", "vellumDark", 0.3), "charcoal", 0.3);
const CHAR = mix("pitch", "charcoal", 0.55);
const WOOL = mix(mix("slate", "necrotic", 0.22), "barrowDeep", 0.3);
const WOOL_STRIPE = mix("oxblood", "barrowDeep", 0.35);
const MOSS = mix(mix("arcaneDeep", "slate", 0.45), "barrowDeep", 0.2);
const LICHEN = mix(mix("slateLight", "vellumDark", 0.45), "barrowBrown", 0.15);
const WAX = mix("vellum", "vellumDark", 0.25);
const SOOT = mix("pitch", "charcoal", 0.4);
const INK = mix("charcoal", "barrowDeep", 0.4);
/** The compass stones' two tints (ADR-0116): north cold grey with rime, south a sun-warmed ochre. */
export const STONE_TINTS = {
  frost: mix(mix("slateLight", "vellumFaint", 0.25), "necrotic", 0.2),
  sun: mix(mix("vellumDark", "barrowBrown", 0.42), "brass", 0.18),
};
const RIME = mix("vellum", "slateLight", 0.25);
const WET = mix("slate", "barrowDeep", 0.3);

let ROAD = null;

/** Woven cloth in one colour (materials.js TEX.cloth's recipe), with patches sewn over it. */
function canvasTex(seed) {
  const R = rng(seed);
  const patches = Array.from({ length: 7 }, (_, i) => ({
    x: R() * 128,
    y: R() * 128,
    w: 14 + R() * 22,
    h: 12 + R() * 18,
    c: PATCH[i % PATCH.length],
  }));
  return pixelTexture(128, 128, (x, y) => {
    let c = CANVAS;
    let stitch = false;
    for (const p of patches) {
      const dx = (x - p.x + 128) % 128;
      const dy = (y - p.y + 128) % 128;
      if (dx < p.w && dy < p.h) {
        c = p.c;
        stitch = (dx < 1.5 || dy < 1.5 || dx > p.w - 1.5 || dy > p.h - 1.5) && (x + y) % 3 === 0;
      }
    }
    const weave = (0.72 + 0.48 * fbm(x / 14, y / 14, seed)) * ((x + y) % 4 < 2 ? 1 : 0.9);
    const grime = 1 - 0.28 * smoothstep(0.55, 0.85, fbm(x / 30, y / 18, seed + 9));
    return shade(c, weave * grime * (stitch ? 0.55 : 1));
  });
}

/** Stitched hides: irregular pieces of differing brown, each paler at its middle, sewn with dark seams. */
function hideTex(seed) {
  return pixelTexture(128, 128, (x, y) => {
    const wx = x / 58 + 0.45 * (fbm(x / 26, y / 26, seed + 5, 3, 0) - 0.5);
    const wy = y / 46 + 0.45 * (fbm(x / 26, y / 26, seed + 6, 3, 0) - 0.5);
    const { f1, f2, id } = voronoi(wx, wy, seed, 0);
    const piece = HIDE[Math.floor(id * HIDE.length) % HIDE.length];
    const seam = f2 - f1 < 0.025;
    const stitch = f2 - f1 < 0.07 && !seam && (x * 3 + y) % 7 === 0;
    const hair = 0.8 + 0.36 * vnoise(x / 1.1, y / 4, seed + 3) * vnoise(x / 3, y / 9, seed + 4);
    const belly = 1.06 - 0.22 * f1;
    return shade(mix(piece, HIDE[0], 0.35), (0.7 + 0.36 * fbm(x / 11, y / 11, seed + 1)) * hair * belly * (seam ? 0.45 : stitch ? 0.62 : 1));
  });
}

/** The Road's own materials, built once per bake (seeded, so deterministic). */
function roadMaterials() {
  if (ROAD) return ROAD;
  const D = THREE.DoubleSide;
  const M = materials();
  ROAD = {
    canvas: textured(canvasTex(201), { side: D, bump: 0.35 }),
    hide: textured(hideTex(203), { side: D, bump: 0.6, rough: 0.95 }),
    ash: textured(pixelTexture(64, 64, (x, y) => shade(ASH, 0.6 + 0.55 * fbm(x / 5, y / 5, 205))), { rough: 1, bump: 0.9 }),
    char: textured(pixelTexture(64, 128, (x, y) => shade(CHAR, 0.6 + 0.7 * Math.abs(Math.sin(y * 0.6 + fbm(x / 4, y / 9, 207) * 6)) * (0.7 + 0.5 * fbm(x / 3, y / 3, 208)))), { rough: 1, bump: 1 }),
    charDeep: plain(mix("pitch", "charcoal", 0.3), { rough: 1 }),
    ironBurnt: plain(mix("slate", "pitch", 0.55), { rough: 0.75, metal: 0.5 }),
    // burned ground: soot black at its heart, grey ash and earth showing through
    scorch: textured(pixelTexture(64, 64, (x, y) => shade(mix(CHAR, ASH, smoothstep(0.45, 0.8, fbm(x / 7, y / 7, 206))), 0.55 + 0.5 * fbm(x / 3, y / 3, 216))), { rough: 1, bump: 0.6 }),
    tan: textured(pixelTexture(64, 64, (x, y) => shade(mix("barrowBrown", "vellumFaint", 0.28), 0.68 + 0.45 * fbm(x / 6, y / 6, 217))), { rough: 0.8, bump: 0.5 }),
    // a dyed wool blanket, two dull red stripes near each end, its nap rough
    wool: textured(
      pixelTexture(128, 128, (x, y) => {
        const stripe = (x > 10 && x < 16) || (x > 20 && x < 23) || (x > 105 && x < 108) || (x > 112 && x < 118);
        return shade(stripe ? WOOL_STRIPE : WOOL, (0.74 + 0.4 * fbm(x / 6, y / 6, 209)) * (0.9 + 0.2 * vnoise(x / 1.5, y / 1.5, 210)));
      }),
      { side: D, bump: 0.8, rough: 1 },
    ),
    wax: plain(WAX, { rough: 0.6 }),
    soot: plain(SOOT, { rough: 1 }),
    ink: plain(INK, { rough: 1 }),
    moss: textured(pixelTexture(64, 64, (x, y) => shade(MOSS, 0.6 + 0.6 * fbm(x / 4, y / 4, 211))), { rough: 1, bump: 1.2 }),
    wet: textured(pixelTexture(128, 128, (x, y) => shade(WET, (0.6 + 0.5 * fbm(x / 12, y / 12, 213)) * (0.9 + 0.2 * fbm(x / 4, y / 4, 214)))), { rough: 0.45, bump: 0.6 }),
    // dying embers under the client's flame (slice 8 draws the flame and its light): fire's own ramp
    coal: glow(mix("fireDeep", "ember", 0.5), 1.4),
    leather: M.leather,
  };
  return ROAD;
}

/** A material set whose wood is burned black and whose iron has rusted: the town's cart, after the fire. */
function charredSet() {
  const M = materials();
  const C = roadMaterials();
  return { ...M, wood: C.char, woodDark: C.charDeep, iron: C.ironBurnt };
}

/** A noise-displaced, tapered rough stone with per-face grey jitter in its vertex colours (nature.js blob's recipe). */
function stoneGeo(r, seed, { detail = 2, amp = 0.3, freq = 1.3, squash = 1 } = {}) {
  const geo = new THREE.IcosahedronGeometry(r, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize();
    const f = fbm3((v.x * freq) / r + seed, (v.y * freq) / r, (v.z * freq) / r, seed, 3);
    v.addScaledVector(n, (f - 0.5) * 2 * amp * r);
    v.y *= squash;
    pos.setXYZ(i, v.x, v.y, v.z);
    const c = clamp(0.55 + (f - 0.45) * 1.1 + n.y * 0.25, 0.2, 1.25);
    cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = c;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A log of radius `r` and length `len` lying along x, bark round it, one end burned black. */
function log(g, r, len, burnt, M, C, o) {
  const w = new THREE.Group();
  w.position.set(o.x ?? 0, o.y ?? r, o.z ?? 0);
  w.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  const keep = len * (1 - burnt);
  w.add(part(new THREE.CylinderGeometry(r, r * 1.05, keep, 9), M.bark, { x: -len / 2 + keep / 2, rz: Math.PI / 2 }));
  if (burnt > 0) w.add(part(new THREE.CylinderGeometry(r * 0.7, r * 0.98, len - keep, 9), C.char, { x: len / 2 - (len - keep) / 2, rz: Math.PI / 2 }));
  g.add(w);
  return w;
}

// ── Camp ────────────────────────────────────────────────────────────────────────

/** The tent's two re-dressings (FS-W7RM2 §F R28: the client picks one from the tent's position). */
export const TENTS = ["canvas", "hide"];

/**
 * A ridge tent on the server's 80 × 60 px tent keep-out (field_stamps.go banditCampTents): its
 * ridge along x, its door at the east (+x) end, one flap tied back. One model, re-dressed:
 * `canvas`, pale canvas patched over, on a sawn pole at each end; `hide`, stitched hides on crossed
 * poles lashed at the ridge, a hide flung over the ridge.
 */
export function tent(variant) {
  const M = materials();
  const T = townMaterials();
  const C = roadMaterials();
  const hide = variant === "hide";
  const cloth = hide ? C.hide : C.canvas;
  const g = new THREE.Group();
  const L = 1.8;
  const W = 0.72;
  const H = 1.22;
  const R = rng(hide ? 221 : 223);

  // the two slopes: ridge to eave, each sagging between the poles
  for (const sz of [-1, 1]) {
    const nu = 14;
    const nv = 7;
    const pos = [];
    const uv = [];
    const idx = [];
    const n = new THREE.Vector3(0, W, sz * H).normalize();
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const sag = 0.07 * Math.sin(Math.PI * v) * (0.55 + 0.45 * Math.sin(Math.PI * u)) + 0.025 * (vnoise(u * 6, v * 4, hide ? 5 : 7) - 0.5);
        const x = (u - 0.5) * L * (1 + (hide ? 0.06 : 0.03) * v);
        const y = H * (1 - v) + 0.03 - n.y * sag;
        const z = sz * W * v * 1.04 - n.z * sag;
        pos.push(x, y, z);
        uv.push(u * 2.2, v * 1.3);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, cloth));
  }
  // the back (west) end closed; the door end: one flap down, the other tied back to the pole
  const tri = (pts, mat) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts.flat(), 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  };
  const back = -L / 2 - 0.02;
  g.add(tri([[back, 0.03, -W], [back, 0.03, W], [back, H + 0.02, 0]], cloth));
  const door = L / 2 + 0.01;
  g.add(tri([[door, 0.03, -W], [door + 0.05, 0.03, -0.04], [door, H + 0.02, 0]], cloth));
  // the tied-back flap: a rolled bundle down the door's south edge, a cord round it
  g.add(rod(V3(door + 0.02, 0.06, W * 0.86), V3(door + 0.02, H * 0.86, 0.1), 0.06, 0.035, cloth, 8));
  g.add(part(new THREE.TorusGeometry(0.065, 0.012, 4, 10), T.rope, { x: door + 0.02, y: H * 0.42, z: W * 0.47, rx: Math.PI / 2, rz: 0.55 }));
  // the dark inside, seen through the open half
  g.add(part(new THREE.PlaneGeometry(L * 0.96, W * 1.9), C.soot, { y: 0.02, rx: -Math.PI / 2 }));
  g.add(tri([[L / 2 - 0.12, 0.03, 0], [L / 2 - 0.12, 0.03, W * 0.9], [L / 2 - 0.12, H * 0.9, 0]], C.soot));

  if (hide) {
    // crossed poles at each end, lashed where they cross above the ridge, and the ridge pole in the crotch
    for (const x of [-L / 2 - 0.02, L / 2 + 0.04])
      for (const sz of [-1, 1]) g.add(rod(V3(x, 0, sz * W * 0.95), V3(x + (R() - 0.5) * 0.04, H + 0.28, -sz * 0.2), 0.03, 0.024, M.woodDark, 6));
    g.add(rod(V3(-L / 2 - 0.25, H + 0.03, 0), V3(L / 2 + 0.25, H + 0.03, 0), 0.03, 0.03, M.woodDark, 6));
    for (const x of [-L / 2 - 0.02, L / 2 + 0.04]) g.add(part(new THREE.TorusGeometry(0.05, 0.014, 4, 8), T.rope, { x, y: H + 0.04, ry: Math.PI / 2 }));
    // stones weighting the hides' edges down at the eaves
    for (const sz of [-1, 1])
      for (let i = 0; i < 4; i++) g.add(part(stoneGeo(0.07 + R() * 0.03, 225 + i + (sz > 0 ? 4 : 0), { detail: 1 }), M.stoneVc, { x: -0.7 + i * 0.45 + (R() - 0.5) * 0.1, y: 0.04, z: sz * (W + 0.06), sy: 0.65 }));
  } else {
    // a sawn pole at each end and a ridge rope; guy lines to pegs fore and aft
    for (const x of [-L / 2 - 0.02, L / 2 + 0.03]) {
      g.add(plank(0.06, H + 0.14, 0.06, M.woodDark, { x, y: (H + 0.14) / 2 }));
      const peg = x + Math.sign(x) * 0.55;
      g.add(rod(V3(x, H + 0.1, 0), V3(peg, 0.04, 0), 0.007, 0.007, T.rope, 4));
      g.add(rod(V3(peg, 0, 0), V3(peg - Math.sign(x) * 0.03, 0.12, 0), 0.016, 0.012, M.wood, 5));
    }
    g.add(rod(V3(-L / 2 - 0.02, H + 0.04, 0), V3(L / 2 + 0.03, H + 0.04, 0), 0.012, 0.012, T.rope, 4));
  }
  // pegs along each eave, the cloth's edge drawn down to them
  for (const sz of [-1, 1])
    for (const u of [-0.42, 0, 0.42]) {
      const x = u * L;
      g.add(rod(V3(x, 0, sz * (W + 0.14)), V3(x, 0.1, sz * (W + 0.1)), 0.014, 0.011, M.wood, 5));
      g.add(rod(V3(x, 0.06, sz * W * 1.04), V3(x, 0.08, sz * (W + 0.12)), 0.006, 0.006, T.rope, 4));
    }
  return g;
}

/**
 * The campfire on the server's 48 × 48 px `camp_fire` keep-out: a ring of field stones round a bed
 * of ash, logs laid in a star, their ends burned black, a few embers under them. Its flame is the
 * client's (the torch flame and its light, slice 8), drawn over the ring's centre.
 */
export function campfire() {
  const M = materials();
  const C = roadMaterials();
  const g = new THREE.Group();
  const R = rng(231);
  const ring = 0.5;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (R() - 0.5) * 0.2;
    const r = 0.11 + R() * 0.05;
    g.add(part(stoneGeo(r, 232 + i, { detail: 1, amp: 0.28 }), M.stoneVc, { x: Math.cos(a) * ring, y: r * 0.45, z: Math.sin(a) * ring, sy: 0.7, ry: R() * 6 }));
  }
  g.add(part(new THREE.CylinderGeometry(ring - 0.06, ring - 0.02, 0.04, 20), C.ash, { y: 0.02 }));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3 + (R() - 0.5) * 0.3;
    const len = 0.5 + R() * 0.12;
    const r = 0.045 + R() * 0.015;
    // each log's burned end at the centre, its far end on the ring
    log(g, r, len, 0.45, M, C, { x: Math.cos(a) * 0.2, y: 0.07 + r, z: Math.sin(a) * 0.2, ry: -a + Math.PI, rz: -0.18 });
  }
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.16;
    g.add(part(new THREE.SphereGeometry(0.03 + R() * 0.02, 6, 5), R() > 0.5 ? C.coal : C.charDeep, { x: Math.cos(a) * d, y: 0.05, z: Math.sin(a) * d, sy: 0.6 }));
  }
  // kindling dropped by the ring, and a stick left in the ash
  for (let i = 0; i < 3; i++) g.add(rod(V3(0.55 + R() * 0.1, 0.02, 0.2 + i * 0.12), V3(0.85 + R() * 0.1, 0.02, 0.1 + i * 0.16), 0.014, 0.012, M.woodDark, 5));
  g.add(rod(V3(-0.2, 0.04, 0.32), V3(-0.62, 0.1, 0.5), 0.016, 0.014, C.char, 5));
  return g;
}

/** A bedroll laid along x: a hide under a rumpled wool blanket over a sleeper's hollow, its head end rolled for a pillow, a strap loose. */
export function bedroll() {
  const C = roadMaterials();
  const T = townMaterials();
  const g = new THREE.Group();
  const L = 1.5;
  const W = 0.6;
  g.add(part(new THREE.BoxGeometry(L + 0.14, 0.03, W + 0.16), C.hide, { y: 0.015, ry: 0.04 }));
  // the blanket: humped where a body lay, its edges fallen to the hide, the head end thrown back
  const BL = L * 0.74;
  const geo = new THREE.PlaneGeometry(BL, W, 18, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / BL + 0.5;
    const v = y / W;
    const hump = 0.12 * Math.max(0, Math.cos(v * Math.PI * 0.95)) ** 0.7 * (0.55 + 0.45 * smoothstep(0, 0.35, u)) * (1 - 0.3 * smoothstep(0.75, 1, u));
    const crumple = 0.04 * (fbm(x * 4 + 3, y * 5, 241) - 0.5);
    pos.setZ(i, Math.max(0.012, hump + crumple));
  }
  geo.computeVertexNormals();
  g.add(part(geo, C.wool, { x: -L / 2 + BL / 2 + 0.02, y: 0.03, rx: -Math.PI / 2 }));
  // the thrown-back fold: the blanket's end doubled over toward the foot
  g.add(part(new THREE.BoxGeometry(0.16, 0.035, W * 0.92), C.wool, { x: -L / 2 + BL + 0.06, y: 0.07, rz: 0.25 }));
  // the roll at the head end, and its strap trailing
  g.add(part(new THREE.CylinderGeometry(0.1, 0.1, W * 0.94, 12), C.wool, { x: L / 2 - 0.12, y: 0.12, rx: Math.PI / 2 }));
  g.add(part(new THREE.TorusGeometry(0.105, 0.014, 4, 14), C.leather, { x: L / 2 - 0.12, y: 0.12, z: 0.14 }));
  g.add(rod(V3(L / 2 - 0.12, 0.02, 0.26), V3(L / 2 + 0.2, 0.01, 0.38), 0.014, 0.014, C.leather, 4));
  g.add(rod(V3(L / 2 - 0.3, 0.05, -0.28), V3(L / 2 - 0.5, 0.02, -0.42), 0.006, 0.006, T.rope, 4));
  return g;
}

// ── The road ────────────────────────────────────────────────────────────────────

/** The milestone's two faces (FS-W7RM2 §E R21: `road_milestone_worn`, `road_milestone_tally`). */
export const MILESTONES = ["worn", "tally"];

/**
 * A milestone: a squat dressed stone with a rounded head, its face turned to the road. One model:
 * `worn`, its miles weathered to faint grooves, one word still cut sharp; `tally`, mossed to the
 * shoulder, a tally of days scratched under the miles, then stopping.
 */
export function milestone(state) {
  const M = materials();
  const C = roadMaterials();
  const g = new THREE.Group();
  const s = joint(g, 0, 0, 0);
  // its face to the road, turned toward the key light (screen-left) so its grooves read
  s.rotation.y = 0.2;
  const w = 0.42;
  const d = 0.28;
  const h = 0.62;
  s.add(part(new THREE.BoxGeometry(w, h, d, 2, 3, 2), M.stone, { y: h / 2 }));
  s.add(part(new THREE.CylinderGeometry(w / 2, w / 2, d, 14, 1, false, Math.PI / 2, Math.PI), M.stone, { y: h, rx: Math.PI / 2 }));
  // the face's lines of miles, as grooves: shallow for the worn stone, the word kept sharp
  const R = rng(state === "tally" ? 251 : 253);
  for (let i = 0; i < 3; i++) {
    const y = h * 0.86 - i * 0.12;
    const width = i === 0 ? 0.24 : 0.16 + R() * 0.1;
    const sharp = state === "worn" && i === 0;
    s.add(part(new THREE.BoxGeometry(width, sharp ? 0.035 : 0.022, 0.012), sharp ? C.soot : C.ink, { y, z: d / 2 + 0.002 }));
  }
  if (state === "tally") {
    // tally marks under the miles: four strokes struck through, again, then two strokes and no more
    let x = -0.15;
    for (const group of [5, 5, 2]) {
      for (let k = 0; k < Math.min(group, 4); k++) s.add(part(new THREE.BoxGeometry(0.012, 0.09, 0.01), C.ink, { x: x + k * 0.025, y: 0.2, z: d / 2 + 0.003 }));
      if (group === 5) s.add(part(new THREE.BoxGeometry(0.11, 0.012, 0.01), C.ink, { x: x + 0.037, y: 0.2, z: d / 2 + 0.004, rz: 0.6 }));
      x += 0.12;
    }
    // moss to the shoulder: clumps up the sides and the back
    for (let i = 0; i < 22; i++) {
      const side = R();
      const y = R() * h * 0.9;
      const px = side < 0.5 ? (R() - 0.5) * w : (side < 0.75 ? -1 : 1) * w / 2;
      const pz = side < 0.5 ? -d / 2 : (R() - 0.5) * d;
      s.add(part(new THREE.SphereGeometry(0.04 + R() * 0.035, 6, 5), C.moss, { x: px, y, z: pz, sy: 0.6 }));
    }
    for (let i = 0; i < 6; i++) s.add(part(new THREE.SphereGeometry(0.035 + R() * 0.02, 6, 5), C.moss, { x: (R() - 0.5) * w, y: R() * 0.18, z: d / 2, sy: 0.7, sz: 0.5 }));
  } else {
    // worn: its edges chipped, a crack down one corner, lichen on its head
    s.add(part(new THREE.BoxGeometry(0.012, 0.3, 0.012), C.soot, { x: w / 2 - 0.04, y: 0.34, z: d / 2 + 0.002, rz: 0.15 }));
    for (let i = 0; i < 7; i++) s.add(part(new THREE.CircleGeometry(0.025 + R() * 0.025, 7), plain(LICHEN, { rough: 1 }), { x: (R() - 0.5) * w * 0.8, y: h + 0.02 + R() * 0.12, z: d / 2 + 0.003 }));
  }
  // sunk a hand into the verge: a skirt of earth and two stones at its foot
  g.add(part(stoneGeo(0.08, 255, { detail: 1 }), M.stoneVc, { x: 0.28, y: 0.03, z: 0.1, sy: 0.6 }));
  g.add(part(stoneGeo(0.06, 256, { detail: 1 }), M.stoneVc, { x: -0.1, y: 0.025, z: 0.3, sy: 0.6 }));
  return g;
}

/**
 * The broken wagon (`road_wagon`): the town's cart re-dressed, its north wheel off and lying where
 * it fell, the bed down on that side on its axle's end, the shafts dropped with their harness cut.
 */
export function brokenWagon() {
  const M = materials();
  const T = townMaterials();
  const g = new THREE.Group();
  const { g: body, bx } = cartBody(M, { wheels: 1 });
  // pivot on the standing wheel's foot (z = +0.48), the -z axle end down on the ground
  const pivot = joint(g, 0, 0, 0.48);
  pivot.rotation.x = -0.32;
  body.position.z = -0.48;
  pivot.add(body);
  // the loose wheel flat in the grass, its hub upturned
  const lying = new THREE.Group();
  wheel(lying, 0, 0, 0.4, M, 64);
  lying.rotation.x = -Math.PI / 2 + 0.08;
  lying.position.set(0.55, 0.06, -0.95);
  g.add(lying);
  // the shafts in the grass ahead, the harness straps cut short
  for (const [z, yaw] of [
    [-0.15, 0.12],
    [0.3, -0.2],
  ]) {
    g.add(rod(V3(0.42, 0.04, z), V3(1.32, 0.04, z + yaw), 0.035, 0.03, M.woodDark));
    g.add(rod(V3(1.12, 0.05, z + yaw * 0.8), V3(1.22, 0.02, z + yaw * 0.8 + 0.14), 0.014, 0.014, roadMaterials().leather, 4));
  }
  // what was left in it: a crate tipped out on the low side, a sack burst
  g.add(crateModel(0.32, M, { x: bx - 0.3, y: 0, z: -0.75, ry: 0.7 }));
  g.add(part(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), T.burlap, { x: 0.1, y: 0, z: -0.62, sy: 0.4 }));
  return g;
}

/**
 * The burned caravan (`road_burned_caravan`): three of the town's carts burned to their axles in a
 * huddle on a road bend, one still on its wheels, one fallen on its broken side, one down on its
 * bed with both wheels gone, ash and scorched ground round them.
 */
export function burnedWagons() {
  const C = roadMaterials();
  const M = charredSet();
  const g = new THREE.Group();
  const first = cartBody(M, { burned: true }).g;
  first.position.set(-0.9, 0, -0.55);
  first.rotation.y = 0.35;
  g.add(first);
  const second = joint(g, 0.9, 0, 0.1);
  second.rotation.y = -0.6;
  const tipped = joint(second, 0, 0, 0.48);
  tipped.rotation.x = -0.32;
  const body2 = cartBody(M, { burned: true, wheels: 1 }).g;
  body2.position.z = -0.48;
  tipped.add(body2);
  const third = joint(g, -0.25, 0, 1.05);
  third.rotation.y = 1.9;
  // both wheels gone: the bed down on the ground, a wheel left lying beside it
  const body3 = cartBody(M, { burned: true, wheels: 0 }).g;
  body3.position.y = -0.34;
  body3.rotation.z = 0.06;
  third.add(body3);
  const lost = new THREE.Group();
  wheel(lost, 0, 0, 0.4, M, 65, { burned: true });
  lost.rotation.x = -Math.PI / 2 + 0.1;
  lost.position.set(0.85, 0.05, 1.15);
  g.add(lost);
  // the scorch under them all: burned ground in ragged patches, ash and char strewn over it
  const R = rng(261);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + R();
    const d = 0.3 + R() * 0.7;
    g.add(part(new THREE.CircleGeometry(0.42 + R() * 0.3, 9), C.scorch, { x: Math.cos(a) * d, y: 0.004 + i * 0.0005, z: Math.sin(a) * d, rx: -Math.PI / 2, rz: R() * 3, sx: 1 + R() * 0.5 }));
  }
  for (let i = 0; i < 18; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 1.6;
    g.add(part(new THREE.BoxGeometry(0.06 + R() * 0.14, 0.03, 0.03 + R() * 0.05), C.char, { x: Math.cos(a) * d, y: 0.015, z: Math.sin(a) * d, ry: R() * 3 }));
  }
  return g;
}

/** A board nailed to the post facing the road, a rain-blurred sheet on it over an older torn one. */
export function noticeBoard(g, M) {
  const C = roadMaterials();
  const b = joint(g, 0, 1.3, 0);
  b.rotation.y = FACE_VIEW;
  b.add(plank(0.56, 0.44, 0.04, M.wood, { z: 0.075 }));
  b.add(plank(0.6, 0.05, 0.05, M.woodDark, { y: 0.24, z: 0.075 }));
  // the older sheet, torn to a corner, under the new
  b.add(plank(0.22, 0.2, 0.006, C.wax, { x: 0.15, y: -0.1, z: 0.1, rz: 0.12 }));
  b.add(plank(0.34, 0.3, 0.008, M.vellum, { x: -0.03, y: 0.0, z: 0.103, rz: -0.04 }));
  // its lines, run by the rain
  const R = rng(271);
  for (let i = 0; i < 5; i++)
    b.add(plank(0.14 + R() * 0.12, 0.016, 0.004, C.ink, { x: -0.05 + (R() - 0.5) * 0.04, y: 0.09 - i * 0.045, z: 0.109, rz: -0.04 }));
  // the struck-out sum, and the other hand beneath it
  b.add(plank(0.12, 0.012, 0.004, C.soot, { x: 0.02, y: -0.1, z: 0.11, rz: 0.2 }));
  for (const [x, y] of [
    [-0.18, 0.13],
    [0.12, 0.13],
    [-0.18, -0.13],
    [0.12, -0.12],
  ])
    b.add(part(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6), M.iron, { x, y, z: 0.112, rx: Math.PI / 2 }));
}

/** The notice post (`road_notice`): the town's signpost re-dressed, its arms off, a notice nailed on. */
export function noticePost() {
  return signpost({ notice: noticeBoard });
}

/** The roadside cairn (`road_cairn`): field stones heaped waist-high, a pair of good boots set on top. */
export function cairn() {
  const M = materials();
  const C = roadMaterials();
  const g = new THREE.Group();
  const R = rng(281);
  const layers = [
    [7, 0.42, 0.13],
    [6, 0.3, 0.12],
    [4, 0.18, 0.11],
    [2, 0.07, 0.1],
  ];
  let y = 0;
  layers.forEach(([n, ring, r], k) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.6 + (R() - 0.5) * 0.3;
      const rr = r * (0.85 + R() * 0.3);
      const flat = 0.5 + R() * 0.2;
      g.add(part(stoneGeo(rr, 282 + k * 10 + i, { detail: 1, amp: 0.34 }), R() > 0.45 ? M.stoneVc : C.wet, { x: Math.cos(a) * ring, y: y + rr * flat, z: Math.sin(a) * ring, sx: 1.1 + R() * 0.3, sy: flat, ry: R() * 6 }));
    }
    y += r * 1.05;
  });
  // the boots: leather shafts and feet side by side on the top stone, toes to the road
  const top = y + 0.02;
  const boots = joint(g, 0.02, top, 0);
  boots.rotation.y = FACE_VIEW + 0.2;
  for (const sx of [-1, 1]) {
    const b = joint(boots, sx * 0.07, 0, 0);
    b.rotation.y = sx * 0.12;
    b.add(part(new THREE.CylinderGeometry(0.05, 0.055, 0.24, 10), C.tan, { y: 0.14 }));
    b.add(part(new THREE.TorusGeometry(0.05, 0.01, 4, 10), C.tan, { y: 0.26, rx: Math.PI / 2 }));
    b.add(part(new THREE.CapsuleGeometry(0.045, 0.1, 4, 8), C.tan, { y: 0.04, z: 0.06, rx: Math.PI / 2, sx: 1.05, sy: 1, sz: 0.8 }));
    b.add(part(new THREE.BoxGeometry(0.1, 0.02, 0.2), C.charDeep, { y: 0.0, z: 0.05 }));
    // a fold down at one boot's top
    if (sx > 0) b.add(part(new THREE.CylinderGeometry(0.058, 0.056, 0.05, 10), C.tan, { y: 0.23, rz: 0.12 }));
  }
  return g;
}

/** A crossing laid along world x, or turned to run along world y. */
const along = (g, axis) => {
  if (axis === "y") g.rotation.y = -Math.PI / 2;
  const w = new THREE.Group();
  w.add(g);
  return w;
};

/** The deck's top over a crossing of half-length `half`, `rise` high at its middle, at x. */
const humped = (x, half, rise, end) => end + (rise - end) * (1 - (x / half) ** 2);

/**
 * The ruined bridge (`road_bridge`): a hump-backed stone span over the stream, its arch fallen at
 * the middle, both ends standing, the broken edges ragged, its stones in the water between.
 * `axis` is the way the road ran over it: along world x, or y.
 */
export function ruinedBridge(axis) {
  const M = materials();
  const C = roadMaterials();
  const g = new THREE.Group();
  const half = 2.5;
  const span = 1.35;
  const rise = 0.95;
  const archRise = 0.68;
  const deck = 1.3;
  const R = rng(291);
  for (const side of [-1, 1]) {
    // one standing half: outer end at the bank, the arch springing toward the middle, broken short
    const breakX = 0.42 + R() * 0.12;
    const shape = new THREE.Shape();
    const pts = [];
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const x = half - (half - breakX) * (i / steps);
      pts.push([x, humped(x, half + 0.2, rise, 0.18)]);
    }
    // the ragged break, top to underside
    const under = archRise * Math.sqrt(Math.max(0, 1 - (breakX / span) ** 2));
    const jag = 5;
    for (let k = 1; k < jag; k++) {
      const t = k / jag;
      pts.push([breakX + (R() - 0.3) * 0.16, humped(breakX, half + 0.2, rise, 0.18) * (1 - t) + under * t]);
    }
    for (let i = 0; i <= steps; i++) {
      const x = breakX + (span - breakX) * (i / steps);
      pts.push([x, archRise * Math.sqrt(Math.max(0, 1 - (x / span) ** 2))]);
    }
    pts.push([half, 0]);
    shape.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) shape.lineTo(x, y);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: deck, bevelEnabled: false });
    geo.translate(0, 0, -deck / 2);
    g.add(part(geo, M.stone, { sx: side }));
    // the arch ring: a band of dressed voussoirs proud of each face, from the spring to the break
    const ring = new THREE.Shape();
    const steps2 = 14;
    const outer = (x) => (archRise + 0.2) * Math.sqrt(Math.max(0, 1 - (x / (span + 0.2)) ** 2));
    for (let i = 0; i <= steps2; i++) {
      const x = breakX + (span - breakX) * (i / steps2);
      (i ? ring.lineTo.bind(ring) : ring.moveTo.bind(ring))(x, archRise * Math.sqrt(Math.max(0, 1 - (x / span) ** 2)));
    }
    ring.lineTo(span + 0.2, 0);
    for (let i = steps2; i >= 0; i--) {
      const x = breakX + (span + 0.2 - breakX) * (i / steps2);
      ring.lineTo(x, outer(x));
    }
    ring.closePath();
    for (const sz of [-1, 1]) {
      const band = new THREE.ExtrudeGeometry(ring, { depth: 0.035, bevelEnabled: false });
      band.translate(0, 0, sz > 0 ? deck / 2 : -deck / 2 - 0.035);
      g.add(part(band, M.cap, { sx: side }));
    }
    // the voussoirs' joints round the arch face, on both faces
    for (let k = 0; k < 6; k++) {
      const a = 0.15 + k * 0.22;
      const x = span * Math.cos(a);
      if (x < breakX + 0.05) continue;
      for (const sz of [-1, 1])
        g.add(part(new THREE.BoxGeometry(0.02, 0.2, 0.01), C.soot, { x: side * x * 1.07, y: archRise * Math.sin(a) + 0.1, z: sz * (deck / 2 + 0.038), rz: side * (Math.PI / 2 - a) }));
    }
    // the parapets: low walls along both edges, capped, broken off before the break
    for (const sz of [-1, 1]) {
      const end = breakX + 0.25 + R() * 0.45;
      const n = 7;
      for (let i = 0; i < n; i++) {
        const x0 = half - 0.1 - ((half - 0.1 - end) * i) / n;
        const x1 = half - 0.1 - ((half - 0.1 - end) * (i + 1)) / n;
        const xm = (x0 + x1) / 2;
        const ym = humped(xm, half + 0.2, rise, 0.18);
        const tilt = Math.atan2(humped(x1, half + 0.2, rise, 0.18) - humped(x0, half + 0.2, rise, 0.18), x1 - x0);
        const hgt = i === n - 1 ? 0.12 + R() * 0.08 : 0.24;
        g.add(part(new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.01, hgt, 0.13), M.stone, { x: side * xm, y: ym + hgt / 2, z: sz * (deck / 2 - 0.065), rz: side * tilt }));
        if (i < n - 1) g.add(part(new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.02, 0.05, 0.17), M.cap, { x: side * xm, y: ym + hgt + 0.02, z: sz * (deck / 2 - 0.065), rz: side * tilt }));
      }
    }
    // the abutment's footing stones at the bank, moss in their joints
    for (let i = 0; i < 3; i++)
      g.add(part(stoneGeo(0.16, 293 + i + (side > 0 ? 0 : 7), { detail: 1 }), M.stoneVc, { x: side * (half - 0.1), y: 0.05, z: (i - 1) * 0.5, sy: 0.55 }));
    for (let i = 0; i < 5; i++)
      g.add(part(new THREE.SphereGeometry(0.05 + R() * 0.04, 6, 5), C.moss, { x: side * (span + 0.2 + R() * 0.6), y: 0.05 + R() * 0.25, z: (R() > 0.5 ? 1 : -1) * (deck / 2 + 0.01), sz: 0.4 }));
  }
  // the fallen middle: its stones in the stream between the ends, a few on the deck by the break
  for (let i = 0; i < 9; i++) {
    const r = 0.1 + R() * 0.1;
    g.add(part(new THREE.BoxGeometry(r * 2, r * 1.2, r * 1.5), M.stone, { x: (R() - 0.5) * 0.9, y: r * 0.45, z: (R() - 0.5) * 1.4, rx: R() - 0.5, ry: R() * 3, rz: R() - 0.5 }));
  }
  for (const side of [-1, 1])
    g.add(part(new THREE.BoxGeometry(0.14, 0.08, 0.1), M.stone, { x: side * 0.75, y: humped(0.75, half + 0.2, rise, 0.18) + 0.04, z: (R() - 0.5) * 0.6, ry: R() * 3 }));
  return along(g, axis);
}

/**
 * The whole plank bridge for the other crossing: two log stringers over the stream on trestles at
 * each bank, adzed planks across them with gaps and a hair of warp, a pole rail along each side.
 */
export function plankBridge(axis) {
  const M = materials();
  const T = townMaterials();
  const g = new THREE.Group();
  const half = 2.1;
  const W = 1.25;
  const R = rng(301);
  const y = (x) => humped(x, half + 0.15, 0.42, 0.06);
  for (const sz of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const x = -half + (2 * half * i) / 8;
      pts.push(V3(x, y(x) - 0.07, sz * (W / 2 - 0.12)));
    }
    for (let i = 0; i < 8; i++) g.add(rod(pts[i], pts[i + 1], 0.07, 0.07, M.bark, 8));
  }
  const n = 26;
  for (let i = 0; i < n; i++) {
    const x = -half + 0.05 + ((2 * half - 0.1) * (i + 0.5)) / n;
    if (i === 17) continue; // one plank gone
    const tilt = Math.atan2(y(x + 0.05) - y(x - 0.05), 0.1);
    g.add(plank(0.13, 0.04, W + (R() - 0.5) * 0.12, R() > 0.3 ? M.wood : M.woodDark, { x, y: y(x) + 0.0, z: (R() - 0.5) * 0.05, rz: tilt + (R() - 0.5) * 0.05, ry: (R() - 0.5) * 0.04 }));
  }
  // trestles at each bank and a post mid-stream, rails on posts along both sides
  for (const x of [-half + 0.25, half - 0.25])
    for (const sz of [-1, 1]) g.add(rod(V3(x, 0, sz * (W / 2 - 0.1)), V3(x, y(x) - 0.08, sz * (W / 2 - 0.12)), 0.05, 0.05, M.woodDark, 6));
  for (const sz of [-1, 1]) {
    const posts = [-half + 0.25, -0.7, 0.7, half - 0.25];
    for (const x of posts) g.add(plank(0.07, 0.5, 0.07, M.woodDark, { x, y: y(x) + 0.25, z: sz * (W / 2 + 0.02) }));
    for (let i = 0; i < posts.length - 1; i++) {
      const a = V3(posts[i], y(posts[i]) + 0.46, sz * (W / 2 + 0.02));
      const b = V3(posts[i + 1], y(posts[i + 1]) + 0.46, sz * (W / 2 + 0.02));
      g.add(rod(a, b, 0.03, 0.03, M.wood, 6));
    }
    // rope lashings at the rail's joins
    for (const x of posts.slice(1, -1)) g.add(part(new THREE.TorusGeometry(0.045, 0.01, 4, 8), T.rope, { x, y: y(x) + 0.46, z: sz * (W / 2 + 0.02), ry: Math.PI / 2 }));
  }
  return along(g, axis);
}

/** The ford's stepping stones across the stream: flat, wet-dark stones set in a staggered line, pebbles between. */
export function fordStones(axis) {
  const C = roadMaterials();
  const M = materials();
  const g = new THREE.Group();
  const R = rng(311);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x = -1.8 + (3.6 * i) / (n - 1);
    const z = (i % 2 ? 0.14 : -0.12) + (R() - 0.5) * 0.12;
    const r = 0.2 + R() * 0.06;
    g.add(part(stoneGeo(r, 312 + i, { detail: 2, amp: 0.18, squash: 0.32 }), i === 0 || i === n - 1 ? M.stoneVc : C.wet, { x, y: 0.04, z, ry: R() * 6, sx: 1.15 }));
  }
  for (let i = 0; i < 12; i++)
    g.add(part(stoneGeo(0.04 + R() * 0.04, 330 + i, { detail: 1, squash: 0.6 }), C.wet, { x: (R() - 0.5) * 3.4, y: 0.015, z: (R() - 0.5) * 0.9 }));
  return along(g, axis);
}

/**
 * The wayside shrine (`road_shrine`): a small roofed stone niche on a squared pillar, opened to
 * the road, its floor crowded with candle stubs burned down and cold, soot up its back; more stubs
 * on the step at its foot.
 */
export function waysideShrine() {
  const M = materials();
  const C = roadMaterials();
  const g = new THREE.Group();
  const R = rng(321);
  g.add(part(stoneGeo(0.5, 322, { detail: 2, amp: 0.12, squash: 0.18 }), C.wet, { y: 0.03, sx: 1.1, sz: 1.1 }));
  const s = joint(g, 0, 0, 0);
  s.rotation.y = FACE_VIEW;
  s.add(part(new THREE.BoxGeometry(0.7, 0.14, 0.62), M.cap, { y: 0.1 }));
  s.add(part(new THREE.BoxGeometry(0.38, 0.72, 0.36), M.stone, { y: 0.17 + 0.36 }));
  s.add(part(new THREE.BoxGeometry(0.56, 0.08, 0.5), M.cap, { y: 0.93 }));
  // the niche: back, sides and floor, soot up its back
  const n = joint(s, 0, 0.97, 0);
  n.add(part(new THREE.BoxGeometry(0.52, 0.56, 0.07), M.stone, { y: 0.28, z: -0.2 }));
  for (const sx of [-1, 1]) n.add(part(new THREE.BoxGeometry(0.08, 0.56, 0.46), M.stone, { x: sx * 0.24, y: 0.28 }));
  n.add(part(new THREE.BoxGeometry(0.4, 0.42, 0.01), C.soot, { y: 0.32, z: -0.162 }));
  // a pitched roof of slate slabs and a ridge stone
  for (const sx of [-1, 1]) n.add(part(new THREE.BoxGeometry(0.38, 0.05, 0.62), M.cap, { x: sx * 0.15, y: 0.66, rz: sx * -0.6 }));
  n.add(part(new THREE.BoxGeometry(0.08, 0.07, 0.64), M.stone, { y: 0.78 }));
  // a dozen candle stubs, each its own height, wax run down them, none lit
  const stub = (parent, x, z, y0) => {
    const h = 0.025 + R() * 0.07;
    const r = 0.016 + R() * 0.008;
    parent.add(part(new THREE.CylinderGeometry(r, r * 1.15, h, 8), C.wax, { x, y: y0 + h / 2, z }));
    parent.add(part(new THREE.CylinderGeometry(r * 1.8, r * 2, 0.01, 8), C.wax, { x, y: y0 + 0.005, z }));
    parent.add(part(new THREE.CylinderGeometry(0.003, 0.003, 0.014, 4), C.soot, { x, y: y0 + h + 0.007, z }));
  };
  for (let i = 0; i < 9; i++) stub(n, -0.15 + (i % 5) * 0.075 + (R() - 0.5) * 0.02, -0.08 + Math.floor(i / 5) * 0.12, 0.005);
  for (let i = 0; i < 4; i++) stub(s, -0.25 + i * 0.16 + (R() - 0.5) * 0.04, 0.24 + (R() - 0.5) * 0.04, 0.17);
  // a sprig of dried flowers left at its foot
  s.add(rod(V3(0.18, 0.17, 0.27), V3(0.32, 0.18, 0.36), 0.008, 0.006, plain(mix("vellumDark", "barrowBrown", 0.4)), 4));
  for (let i = 0; i < 3; i++) s.add(part(new THREE.SphereGeometry(0.02, 5, 4), plain(mix("oxblood", "vellumDark", 0.55)), { x: 0.3 + i * 0.015, y: 0.19, z: 0.34 + (i - 1) * 0.02 }));
  return g;
}

// ── The compass stones (ADR-0116, ADR-0117) ─────────────────────────────────────────

/** The standing stone's two tints: `frost` (`road_stone_north`), split; `sun` (`road_stone_south`), whole. */
export const STANDING_STONES = ["frost", "sun"];

/** The standing stone's shape at a point: tapering, leaning a little, its faces rough (one field for both halves). */
function monolithGeo(x0, x1, seed, crack) {
  const H = 1.85;
  const D = 0.36;
  const geo = new THREE.BoxGeometry(x1 - x0, H, D, 6, 14, 4);
  geo.translate((x0 + x1) / 2, H / 2, 0);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = clamp(v.y / H, 0, 1);
    const taper = 1 - 0.32 * t ** 1.4;
    let x = v.x * taper;
    // the crack's two faces are one surface, so the halves fit when closed
    if (crack !== null && Math.abs(v.x - crack) < 1e-6) x = crack + 0.05 * (fbm3(0, v.y * 2.4, v.z * 3, seed + 5, 3) - 0.5);
    const n = fbm3(v.x * 2.2, v.y * 1.6, v.z * 2.2, seed, 3) - 0.5;
    const head = t > 0.86 ? (t - 0.86) * 1.6 : 0;
    pos.setXYZ(i, x + n * 0.12 + 0.06 * t, v.y * (1 - 0.04 * head) - head * (Math.abs(v.x) * 0.6 + Math.abs(v.z) * 0.3), v.z * taper + n * 0.09);
    const c = clamp(0.62 + n * 0.9 + 0.18 * t, 0.3, 1.2);
    cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = c;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * A tinted stone's material: the town's stone texture's recipe in the tint, under vertex shading.
 * `rime` frosts each face's upper part (a side face's top is its texture's top) and speckles the rest.
 */
function stoneOf(tint, seed, rime = false) {
  const tex = pixelTexture(128, 128, (x, y) => {
    const c = shade(tint, (0.68 + 0.42 * fbm(x / 16, y / 16, seed)) * (0.9 + 0.2 * fbm(x / 5, y / 5, seed + 3)) * (Math.abs(vnoise(x / 12, y / 12, seed + 6) - 0.5) < 0.02 ? 0.6 : 1));
    if (!rime) return c;
    const frost = smoothstep(0.6, 0.25, y / 128 + 0.25 * (fbm(x / 10, y / 10, seed + 9) - 0.5)) * 0.85 + (vnoise(x / 1.6, y / 1.6, seed + 11) > 0.86 ? 0.5 : 0);
    return mix(c, RIME, clamp(frost, 0, 0.9));
  });
  return textured(tex, { rough: 0.9, vc: true });
}

/**
 * One standing stone, re-tinted (ADR-0117): `frost` cold grey with rime on its head and windward
 * edge, split clean through, the halves fallen a hand apart; `sun` the same stone whole in warm
 * ochre, lichen on its south face. A ring of small stones at its foot.
 */
export function standingStone(state) {
  const M = materials();
  const C = roadMaterials();
  const frost = state === "frost";
  const g = new THREE.Group();
  const stone = stoneOf(STONE_TINTS[state], frost ? 341 : 343, frost);
  const seed = 345;
  const s = joint(g, 0, 0, 0);
  // its broad face to the key light, its narrow edge in shade, so it stands as a slab
  s.rotation.y = 0.35;
  if (frost) {
    // two halves of the one stone, each leaning off the crack
    for (const [x0, x1, lean, dx] of [
      [-0.34, 0.02, 0.035, -0.015],
      [0.02, 0.34, -0.045, 0.02],
    ]) {
      const half = joint(s, dx, 0, 0);
      half.rotation.z = lean;
      half.add(part(monolithGeo(x0, x1, seed, 0.02), stone));
    }
  } else {
    s.add(part(monolithGeo(-0.34, 0.34, seed, null), stone));
    const lichen = plain(mix(LICHEN, "brass", 0.25), { rough: 1 });
    const R = rng(349);
    for (let i = 0; i < 10; i++) s.add(part(new THREE.CircleGeometry(0.03 + R() * 0.04, 7), lichen, { x: (R() - 0.5) * 0.4, y: 0.2 + R() * 1.1, z: 0.19 + R() * 0.01 }));
  }
  const R = rng(351);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + R() * 0.4;
    g.add(part(stoneGeo(0.07 + R() * 0.05, 352 + i, { detail: 1 }), frost ? C.wet : M.stoneVc, { x: Math.cos(a) * 0.5, y: 0.03, z: Math.sin(a) * 0.45, sy: 0.6 }));
  }
  return g;
}

/**
 * The Road's sheets, by manifest name (catalogue.js `roadSheets` packs them on group `road`): each
 * builder by animation. The keys are fixed for the client's slices to name (FS-W7RM2 slices 2, 8,
 * 9): the camp and crossings by keep-out kind, the rest by lore key (§E R21).
 */
export const ROAD_SHEETS = [
  { name: "tent", fn: "tent", animations: Object.fromEntries(TENTS.map((v) => [v, () => tent(v)])) },
  { name: "campfire", fn: "campfire", animations: { default: campfire } },
  { name: "bedroll", fn: "bedroll", animations: { default: bedroll } },
  { name: "milestone", fn: "milestone", animations: Object.fromEntries(MILESTONES.map((v) => [v, () => milestone(v)])) },
  { name: "wagon_broken", fn: "brokenWagon", animations: { default: brokenWagon } },
  { name: "wagons_burned", fn: "burnedWagons", animations: { default: burnedWagons } },
  { name: "notice_post", fn: "noticePost", animations: { default: noticePost } },
  { name: "cairn", fn: "cairn", animations: { default: cairn } },
  { name: "bridge_ruined", fn: "ruinedBridge", animations: { x: () => ruinedBridge("x"), y: () => ruinedBridge("y") } },
  { name: "bridge_plank", fn: "plankBridge", animations: { x: () => plankBridge("x"), y: () => plankBridge("y") } },
  { name: "ford_stones", fn: "fordStones", animations: { x: () => fordStones("x"), y: () => fordStones("y") }, pad: 0.06 },
  { name: "wayside_shrine", fn: "waysideShrine", animations: { default: waysideShrine } },
  { name: "standing_stone", fn: "standingStone", animations: Object.fromEntries(STANDING_STONES.map((v) => [v, () => standingStone(v)])) },
];
