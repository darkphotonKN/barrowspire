// The Forlorn Fen's kit (FS-T1V3G §C R20, R22, R23, R25, R28), authored in code (ADR-0020,
// ADR-0021), never sourced: the drowned tree, the reeds, the wisp, the fallen bell and the
// drowned saint. The bog water is a ground material (ground.js `bog_water`).
//
// Look: grave materials gone under water. Cold, wet and dark, but never black; bark and stone
// stained near-black below a pale scum line, weed toward olive, slate and brown. Nothing amber
// (amber means interactable) and nothing arcane-green (green means safe): the one glow is the
// wisp's, a pale cold necrotic mote.

import * as THREE from "three";
import { clamp, fbm, rng, smoothstep, vnoise, vnoise3 } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { pixelTexture, plain, textured } from "../materials.js";
import { bend, branch, lichenBeard, limb } from "./nature.js";
import { bonePile } from "./tower.js";
import { raster } from "./fx.js";
import { part, rod, scaled, V3 } from "./util.js";

// wet dead wood: darker and colder than the Forest's silvered bark
const WET_BARK = mix(mix("barrowBrown", "slateLight", 0.42), "charcoal", 0.12);
// below the waterline: soaked near-black, a breath of green
const SOAKED = mix(mix("pitch", "barrowDeep", 0.45), "arcaneDeep", 0.14);
// the pale tide mark the water left where it stood
const SCUM = mix(mix("vellumDark", "slate", 0.5), "necrotic", 0.14);
// pond weed and drowned moss
const WEED = mix(mix("arcaneDeep", "charcoal", 0.35), "barrowBrown", 0.22);
const PEAT = mix(mix("pitch", "barrowDeep", 0.5), "barrowBrown", 0.12);
const MUD = mix(mix("barrowDeep", "charcoal", 0.4), "arcaneDeep", 0.08);
// reeds: live blades olive toward slate, dead ones straw-grey; bulrush heads dark brown
const REED = mix(mix("arcaneDeep", "barrowBrown", 0.42), "slate", 0.16);
const REED_DEAD = mix(mix("vellumDark", "barrowBrown", 0.45), "slate", 0.12);
const BULRUSH = mix("barrowDeep", "barrowBrown", 0.45);
// old bronze, darkened by the bog, and its verdigris (mixed from tokens: the `verdigris` token
// is the passive tree's alone)
const BRONZE = mix(mix("brass", "barrowDeep", 0.42), "slate", 0.08);
const PATINA = mix(mix(mix("necrotic", "slate", 0.55), "arcaneDeep", 0.2), "barrowDeep", 0.24);
const PATINA_CRUST = mix(PATINA, "vellumFaint", 0.25);
// weathered limestone, and the algae that stains it from the water up
const LIMESTONE = mix(mix("slateLight", "vellumFaint", 0.45), "slate", 0.18);
const ALGAE = mix(mix("arcaneDeep", "charcoal", 0.5), "slate", 0.15);
const LICHEN = mix(mix("slateLight", "vellumDark", 0.5), "necrotic", 0.12);
const ROTTEN_WOOD = mix(mix("barrowDeep", "charcoal", 0.35), "slate", 0.1);

let FEN = null;

/** The Fen's own materials, built once per bake (seeded textures, so deterministic). */
function fenMaterials() {
  if (FEN) return FEN;
  // furrowed bark, as the Forest's, darker and wet: a lower roughness gives it a dull sheen
  const bark = pixelTexture(64, 128, (x, y) =>
    shade(WET_BARK, (0.5 + 0.5 * Math.abs(Math.sin(y * 0.4 + fbm(x / 30, y / 5, 61) * 5))) * (0.72 + 0.45 * fbm(x / 6, y / 3, 62))),
  );
  bark.repeat.set(3, 1);
  const soaked = pixelTexture(64, 128, (x, y) =>
    shade(SOAKED, (0.6 + 0.4 * Math.abs(Math.sin(y * 0.4 + fbm(x / 30, y / 5, 63) * 5))) * (0.8 + 0.35 * fbm(x / 5, y / 4, 64))),
  );
  soaked.repeat.set(3, 1);
  // bronze under verdigris: the green crust over most of it, streaked where water ran down
  // (the lathe's v runs along the bell's axis), the bronze showing through on worn high spots
  const bell = pixelTexture(128, 128, (x, y) => {
    const blot = fbm(x / 14, y / 14, 65);
    const runs = vnoise(x / 2.5, y / 40, 66);
    const crust = smoothstep(0.62, 0.8, fbm(x / 6, y / 6, 67));
    const cover = 0.85 * smoothstep(0.38, 0.56, blot * 0.75 + runs * 0.35);
    const metal = shade(BRONZE, 0.75 + 0.4 * fbm(x / 4, y / 4, 68));
    const green = shade(mix(PATINA, PATINA_CRUST, crust), 0.8 + 0.3 * runs);
    return mix(metal, green, cover);
  });
  const stone = pixelTexture(128, 128, (x, y) =>
    shade(LIMESTONE, (0.66 + 0.42 * fbm(x / 14, y / 14, 69)) * (0.88 + 0.2 * fbm(x / 4, y / 4, 70)) * (vnoise(x / 3, y / 3, 71) > 0.82 ? 0.78 : 1)),
  );
  const peat = pixelTexture(64, 64, (x, y) => shade(PEAT, (0.7 + 0.5 * fbm(x / 6, y / 6, 72)) * (vnoise(x / 2, y / 2, 73) > 0.8 ? 1.25 : 1)));
  FEN = {
    deadBark: textured(bark, { rough: 0.62, bump: 0.8 }),
    soaked: textured(soaked, { rough: 0.5, bump: 0.6 }),
    scum: plain(SCUM, { rough: 1, flat: true }),
    lichen: plain(WEED, { rough: 1, side: THREE.DoubleSide }),
    weed: plain(WEED, { rough: 0.8, side: THREE.DoubleSide }),
    heartwood: plain(mix(WET_BARK, "vellumDark", 0.35), { rough: 1, flat: true }),
    mud: plain(MUD, { rough: 0.55, flat: true }),
    peat: textured(peat, { rough: 0.7, bump: 0.9 }),
    bell: textured(bell, { rough: 0.78, metal: 0.12, bump: 0.35, side: THREE.DoubleSide }),
    bellInside: plain(shade(mix(BRONZE, PATINA, 0.4), 0.45), { rough: 0.9, side: THREE.BackSide }),
    stone: textured(stone, { rough: 0.95, bump: 0.7, vc: true }),
    rotten: plain(ROTTEN_WOOD, { rough: 1, flat: true }),
    iron: plain(mix(mix("slate", "barrowDeep", 0.4), "ember", 0.12), { rough: 0.9, flat: true }),
  };
  return FEN;
}

/** A low mound of displaced blob, flattened to lie on the ground: mud, peat. */
function mound(r, h, seed, material, o = {}) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = vnoise3(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2, seed) * 0.35 + vnoise3(v.x * 6, v.y * 6, v.z * 6, seed + 1) * 0.12;
    v.multiplyScalar(0.8 + n);
    // flatten the underside onto the ground
    pos.setXYZ(i, v.x * r, Math.max(-0.02, v.y * h), v.z * r * (o.sz ?? 1));
  }
  geo.computeVertexNormals();
  return part(geo, material, o);
}

/** A few strands of weed hanging from `at`, as the Forest's lichen beards but dark and wet. */
function weedStrands(g, M, R, at, n = 3, len = 0.3) {
  for (let i = 0; i < n; i++) {
    const h = len * (0.5 + R() * 0.7);
    g.add(part(new THREE.ConeGeometry(0.014 + R() * 0.01, h, 4), M.weed, { x: at.x + (R() - 0.5) * 0.07, y: at.y - h / 2, z: at.z + (R() - 0.5) * 0.07, rx: Math.PI + (R() - 0.5) * 0.2 }));
  }
}

// ── tree_drowned (R22) ─────────────────────────────────────────────────────────────

/** Pale broken spikes round a snapped trunk's top. */
function splinters(g, M, R, at, r, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + R() * 0.5;
    const h = 0.08 + R() * (i % 3 === 0 ? 0.38 : 0.16);
    g.add(
      part(new THREE.ConeGeometry(r * (0.22 + R() * 0.15), h, 4), i % 2 ? M.heartwood : M.deadBark, {
        x: at.x + Math.cos(a) * r * 0.62,
        y: at.y + h / 2 - 0.02,
        z: at.z + Math.sin(a) * r * 0.62,
        rx: (R() - 0.5) * 0.35,
        rz: (R() - 0.5) * 0.35,
      }),
    );
  }
}

/**
 * A drowned tree: the Forest's dead tree, stood in the bog until it died. Its roots splay wide
 * and arch out of the water like a cage; below the waterline the trunk is soaked near-black,
 * with the pale tide mark where the water stood; above it the bark is wet and dark, weed hangs
 * from the low limbs. Even seeds keep a gnarled crown; odd seeds are snapped part way up.
 */
export function drownedTree(seed) {
  const M = fenMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const snapped = seed % 2 === 1;
  const r = 0.2 + R() * 0.04;
  const h = snapped ? 1.35 + R() * 0.3 : 1.8 + R() * 0.4;
  const waterline = 0.4 + R() * 0.12;
  // the trunk leans and twists on its way up, as the dead tree's
  const trunk = [V3(0, 0, 0)];
  let p = V3(0, 0, 0);
  let d = V3((R() - 0.5) * 0.4, 1, (R() - 0.5) * 0.4).normalize();
  for (let i = 0; i < 5; i++) {
    d = bend(d, R, 0.22, V3(0, 0.16, 0));
    p = p.clone().addScaledVector(d, h / 5);
    trunk.push(p);
  }
  // split at the waterline: soaked below, wet bark above, the tide mark between
  const k = trunk.findIndex((q) => q.y > waterline);
  const t = (waterline - trunk[k - 1].y) / (trunk[k].y - trunk[k - 1].y);
  const wl = trunk[k - 1].clone().lerp(trunk[k], t);
  const rw = r * (1 - 0.38 * Math.pow(waterline / h, 0.8));
  g.add(limb([...trunk.slice(0, k), wl], r * 1.15, rw, M.soaked, seed));
  g.add(limb([wl, ...trunk.slice(k)], rw, r * 0.6, M.deadBark, seed + 1));
  g.add(part(new THREE.TorusGeometry(rw * 1.02, 0.01, 4, 20), M.scum, { x: wl.x, y: wl.y, z: wl.z, rx: Math.PI / 2 }));
  // the roots: splayed wide, each arching up out of the water and down into the mud
  const roots = 5 + Math.floor(R() * 2);
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + (R() - 0.5) * 0.6;
    const out = V3(Math.cos(a), 0, Math.sin(a));
    const reach = 0.6 + R() * 0.35;
    const from = 0.22 + R() * 0.2;
    g.add(
      limb(
        [
          V3(0, from, 0).addScaledVector(out, r * 0.45),
          V3(0, from + 0.06 + R() * 0.06, 0).addScaledVector(out, reach * 0.36),
          V3(0, 0.12 + R() * 0.08, 0).addScaledVector(out, reach * 0.72),
          V3(0, -0.03, 0).addScaledVector(out, reach),
        ],
        r * 0.58,
        r * 0.2,
        M.soaked,
        seed + 20 + i,
      ),
    );
  }
  const ends = [];
  // a low limb, weed hanging from it
  const la = R() * Math.PI * 2;
  const lowAt = trunk[2];
  branch(g, M, R, lowAt, V3(Math.cos(la), 0.35, Math.sin(la)).normalize(), 0.8, r * 0.42, 1, seed + 50, ends);
  for (const at of ends.splice(0)) weedStrands(g, M, R, at, 2 + Math.floor(R() * 3), 0.32);
  if (snapped) {
    splinters(g, M, R, p, r * 0.62, 8);
    // one limb left, broken short
    const a = la + Math.PI * (0.7 + R() * 0.5);
    branch(g, M, R, trunk[4], V3(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8).normalize(), 0.7, r * 0.34, 1, seed + 70, ends);
  } else {
    g.add(part(new THREE.SphereGeometry(r * 0.62, 10, 8), M.deadBark, { x: p.x, y: p.y, z: p.z }));
    const crown = 3;
    for (let c = 0; c < crown; c++) {
      const a = (c / crown) * Math.PI * 2 + R();
      const dir = V3(Math.cos(a) * 0.8, 0.6 + R() * 0.3, Math.sin(a) * 0.8).normalize();
      branch(g, M, R, p, dir, 0.75 + R() * 0.25, r * 0.55, 2, seed + 60 + c * 7, ends);
    }
  }
  for (const at of ends) if (R() > 0.82) lichenBeard(g, M, R, at);
  // mud gathered round the foot
  g.add(mound(0.42, 0.08, seed + 90, M.mud));
  return g;
}

// ── reeds (R20, R31) ───────────────────────────────────────────────────────────────

/** One reed blade, a curved tapering strip, appended to `out` ({ pos, col }). */
function blade(out, base, h, lean, yaw, w, dark, lite) {
  const steps = 4;
  const dir = V3(Math.cos(yaw), 0, Math.sin(yaw));
  const side = V3(-dir.z, 0, dir.x);
  const at = (t) => base.clone().addScaledVector(dir, lean * h * t * t).add(V3(0, h * t, 0));
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a = at(t0);
    const b = at(t1);
    const w0 = w * (1 - t0 * 0.85);
    const w1 = w * (1 - t1 * 0.85);
    const c0 = dark + (lite - dark) * t0;
    const c1 = dark + (lite - dark) * t1;
    const q = [a.clone().addScaledVector(side, -w0), a.clone().addScaledVector(side, w0), b.clone().addScaledVector(side, w1), b.clone().addScaledVector(side, -w1)];
    for (const [j, c] of [
      [0, c0],
      [1, c0],
      [2, c1],
      [0, c0],
      [2, c1],
      [3, c1],
    ]) {
      out.pos.push(q[j].x, q[j].y, q[j].z);
      out.col.push(c, c, c);
    }
  }
}

/** A clump of reeds: many tall blades, some dead and straw-grey, a few bulrush heads standing above. */
export function reeds(seed) {
  const M = fenMaterials();
  const R = rng(seed);
  const g = new THREE.Group();
  const live = { pos: [], col: [] };
  const dead = { pos: [], col: [] };
  const blades = 30 + Math.floor(R() * 14);
  const spread = 0.22 + (seed % 3) * 0.05;
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2;
    const dd = Math.sqrt(R()) * spread;
    const base = V3(Math.cos(a) * dd, 0, Math.sin(a) * dd * 0.85);
    const h = 0.45 + R() * 0.45;
    // blades lean outward from the clump's heart, a few bent right over
    const lean = (0.12 + R() * 0.3) * (R() > 0.9 ? 2.2 : 1);
    const yaw = a + (R() - 0.5) * 0.9;
    const set = R() > 0.72 ? dead : live;
    blade(set, base, h, lean, yaw, 0.014 + R() * 0.01, 0.42 + R() * 0.12, 0.9 + R() * 0.35);
  }
  for (const [set, tone] of [
    [live, REED],
    [dead, REED_DEAD],
  ]) {
    if (!set.pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(set.pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(set.col, 3));
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: color(tone), vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })));
  }
  // bulrushes: a stiff stalk, a dark velvet head, a thin spike above
  const head = plain(BULRUSH, { rough: 1 });
  const stalk = plain(shade(REED, 0.85), { rough: 0.9 });
  const rushes = 1 + (seed % 3) + Math.floor(R() * 2);
  for (let i = 0; i < rushes; i++) {
    const a = R() * Math.PI * 2;
    const dd = R() * spread * 0.6;
    const x = Math.cos(a) * dd;
    const z = Math.sin(a) * dd;
    const h = 0.85 + R() * 0.25;
    const tip = V3(x + (R() - 0.5) * 0.12, h, z + (R() - 0.5) * 0.12);
    g.add(rod(V3(x, 0, z), tip, 0.008, 0.006, stalk, 5));
    const dir = tip.clone().sub(V3(x, 0, z)).normalize();
    const c = tip.clone().addScaledVector(dir, -0.1);
    const m = part(new THREE.CapsuleGeometry(0.024, 0.11, 2, 7), head, { x: c.x, y: c.y, z: c.z });
    m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
    g.add(m);
    g.add(rod(tip, tip.clone().addScaledVector(dir, 0.08), 0.004, 0.002, stalk, 4));
  }
  return scaled(g, 1.1);
}

// ── wisp (R23) ─────────────────────────────────────────────────────────────────────

/**
 * The wisp's frame: drawn per pixel (fx.js `raster`), as a mote of light has no form for a camera
 * to light. The anchor is the ground point under it, at the frame's foot; the mote floats above.
 */
export const WISP = { width: 36, height: 64, anchor: { x: 0.5, y: 1 } };
/** Where the mote's heart sits in the frame, in px. */
const WISP_HEART = [18, 20];
/** The wisp's declared light, at its heart: screen px from the anchor. */
export const WISP_LIGHT_OFFSET = { x: WISP_HEART[0] - WISP.width * WISP.anchor.x, y: WISP_HEART[1] - WISP.height * WISP.anchor.y };

const WISP_HALO = mix("necrotic", "slateLight", 0.2);
const WISP_CORE = mix(mix("vellum", "necrotic", 0.3), "slateLight", 0.1);

/**
 * A small pale cold mote with a soft halo (`variant` 0..2: round; a thin trail curling down
 * behind it; drawn a little tall, like a flame's tongue). Never white and never hard-edged.
 */
export function wisp(variant) {
  const [hx, hy] = WISP_HEART;
  const R = rng(500 + variant);
  // faint motes drifting about it, a handful
  const specks = Array.from({ length: 4 }, () => [hx + (R() - 0.5) * 22, hy + (R() - 0.5) * 26, 0.6 + R() * 0.5]);
  return raster(WISP.width, WISP.height, (x, y) => {
    let dx = x - hx;
    let dy = y - hy;
    if (variant === 2) dy *= dy < 0 ? 0.62 : 1.1;
    const d = Math.hypot(dx, dy);
    // the halo: a soft falloff, faint at its rim
    let halo = 0.5 * Math.exp(-((d / 9) ** 2)) + 0.18 * Math.exp(-((d / 15) ** 2));
    // the trail: a thin curl falling away below and to one side
    if (variant === 1 && dy > 0) {
      const cx = hx - 5 * Math.sin((dy / 22) * Math.PI);
      const along = Math.exp(-(((x - cx) / (1.6 + dy * 0.05)) ** 2)) * smoothstep(34, 4, dy);
      halo = Math.max(halo, 0.32 * along);
    }
    for (const [sx, sy, r] of specks) halo = Math.max(halo, 0.35 * Math.exp(-((Math.hypot(x - sx, y - sy) / r) ** 2)));
    const heart = Math.exp(-((d / 2.6) ** 2));
    const a = clamp(halo + heart, 0, 1);
    if (a < 0.01) return null;
    const c = mix(WISP_HALO, WISP_CORE, clamp(heart * 1.2 + halo * 0.4, 0, 1));
    return [c[0], c[1], c[2], a];
  });
}

// ── fallen_bell (R25) ──────────────────────────────────────────────────────────────

/** A bell's profile, mouth to crown, in its own space (axis +y, mouth at y = 0). */
const BELL_PROFILE = [
  [0.45, 0.0],
  [0.465, 0.025],
  [0.44, 0.06],
  [0.37, 0.13],
  [0.31, 0.22],
  [0.272, 0.34],
  [0.255, 0.46],
  [0.25, 0.58],
  [0.243, 0.66],
  [0.21, 0.72],
  [0.13, 0.76],
  [0.0, 0.775],
];

/** `geo` moved by `m`, everything under the ground pressed flat onto it: sunk in the mud. */
function sunk(geo, m, floor = 0.0) {
  geo.applyMatrix4(m);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < floor) pos.setY(i, floor);
  return geo;
}

/** The bell's outer radius at height `y` along its axis, from the profile. */
function bellRadius(y) {
  for (let i = 1; i < BELL_PROFILE.length; i++) {
    const [r1, y1] = BELL_PROFILE[i];
    const [r0, y0] = BELL_PROFILE[i - 1];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 0;
}

/** A mesh's own placement folded into its geometry, so `sunk` can move it on with the bell. */
const placed = (mesh) => {
  mesh.updateMatrix();
  return mesh.geometry.applyMatrix4(mesh.matrix);
};

/** Which way the bell lies: in profile across the screen, its mouth to the left and a touch toward the viewer. */
const BELL_YAW = 0.95;

/**
 * The chapel's bell, fallen from its tower into the bog: bronze gone dark under verdigris, lying
 * on its side half sunk in the mud, seen in profile, its mouth turned a touch toward the viewer,
 * its clapper fallen to the low side. Weed lies across its back; a length of its rotten
 * headstock lies behind it, its iron strap rusted. Everything of the bell is built in its own
 * space (axis +y, mouth at the origin) and laid down by one matrix; whatever that puts under the
 * ground is pressed flat onto it, under the mud heaped round it.
 */
export function fallenBell() {
  const M = fenMaterials();
  const R = rng(611);
  const g = new THREE.Group();
  // on its side (the bell's +y to world +x; its local -x comes up), rolled a touch, turned, and
  // set down with its axis below the mouth's radius: half sunk, centred on the origin
  const crownDir = V3(Math.cos(BELL_YAW), 0, -Math.sin(BELL_YAW));
  const centre = crownDir.clone().multiplyScalar(-0.37);
  const lay = new THREE.Matrix4()
    .makeTranslation(centre.x, 0.2, centre.z)
    .multiply(new THREE.Matrix4().makeRotationY(BELL_YAW))
    .multiply(new THREE.Matrix4().makeRotationX(0.12))
    .multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
  const outer = new THREE.LatheGeometry(BELL_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  g.add(new THREE.Mesh(sunk(outer, lay), M.bell));
  // the inside: the profile pulled in by the bronze's thickness, seen from within
  const inner = new THREE.LatheGeometry(
    BELL_PROFILE.slice(0, -1).map(([r, y]) => new THREE.Vector2(Math.max(0.02, r - 0.04), Math.min(0.7, y + 0.01))),
    28,
  );
  g.add(new THREE.Mesh(sunk(inner, lay), M.bellInside));
  // the sound bow's lip and two cast bands round the waist and shoulder
  for (const [y, tube] of [
    [0.03, 0.02],
    [0.2, 0.012],
    [0.6, 0.012],
  ]) {
    const ring = new THREE.TorusGeometry(bellRadius(y), tube, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0);
    g.add(new THREE.Mesh(sunk(ring, lay), M.bell));
  }
  // the crown's canon loop
  g.add(new THREE.Mesh(sunk(new THREE.TorusGeometry(0.08, 0.024, 6, 14).translate(0, 0.8, 0), lay), M.bell));
  // the clapper, fallen to the low side (local +x goes down) and lying out toward the mouth
  g.add(new THREE.Mesh(sunk(placed(rod(V3(0, 0.66, 0), V3(0.2, 0.17, 0), 0.02, 0.016, M.iron, 6)), lay, 0.02), M.iron));
  g.add(new THREE.Mesh(sunk(new THREE.SphereGeometry(0.065, 10, 8).translate(0.22, 0.13, 0), lay, 0.02), M.iron));
  // weed lying across its back: arcs round the bell, centred on its top (local -x)
  for (let i = 0; i < 4; i++) {
    const y = 0.14 + i * 0.13 + (R() - 0.5) * 0.06;
    const arc = 1.1 + R() * 0.7;
    const weed = new THREE.TorusGeometry(bellRadius(y) + 0.012, 0.011, 4, 12, arc)
      .rotateZ(Math.PI - arc / 2 + (R() - 0.5) * 0.4)
      .rotateX(Math.PI / 2)
      .translate(0, y, 0);
    g.add(new THREE.Mesh(sunk(weed, lay, 0.01), M.weed));
  }
  // mud heaped round where it sank, along its length
  g.add(mound(0.62, 0.12, 613, M.mud, { sz: 0.72, ry: BELL_YAW }));
  // the headstock's broken length, behind it, half in the mud, its iron strap rusted
  const beam = new THREE.Group();
  beam.add(part(new THREE.BoxGeometry(0.85, 0.12, 0.14), M.rotten, { y: 0.03 }));
  beam.add(part(new THREE.BoxGeometry(0.06, 0.135, 0.155), M.iron, { x: 0.18, y: 0.03 }));
  for (let i = 0; i < 4; i++)
    beam.add(part(new THREE.ConeGeometry(0.03, 0.08 + R() * 0.06, 4), M.rotten, { x: 0.44, y: 0.03 + (R() - 0.5) * 0.08, z: (R() - 0.5) * 0.1, rz: -Math.PI / 2 + (R() - 0.5) * 0.4 }));
  beam.position.set(0.2, 0, -0.55);
  beam.rotation.set(0, 0.25, 0.05);
  g.add(beam);
  return scaled(g, 1.5);
}

// ── drowned_saint (R25) ────────────────────────────────────────────────────────────

/**
 * Tints a stone mesh's vertex colours by height, as a multiplier over its texture: algae from
 * the water up to `line`, then a pale tide mark, then clean weathered stone, with lichen in
 * blotches. Every hue is a ratio of tokens (ALGAE / LIMESTONE), never typed in.
 */
function stain(mesh, line, seed) {
  mesh.updateMatrix();
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const base = LIMESTONE;
  const ratio = (c) => c.map((x, i) => clamp(x / Math.max(1, base[i]), 0, 1.6));
  const algae = ratio(ALGAE);
  const tide = ratio(SCUM);
  const lichen = ratio(LICHEN);
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix);
    const wet = 1 - smoothstep(line - 0.04, line + 0.06, v.y + (vnoise(v.x * 18, v.z * 18, seed) - 0.5) * 0.05);
    const mark = Math.exp(-(((v.y - line - 0.07) / 0.022) ** 2));
    const spot = smoothstep(0.66, 0.8, vnoise3(v.x * 9, v.y * 9, v.z * 9, seed + 1)) * (1 - wet);
    for (let k = 0; k < 3; k++) {
      let c = 1 + (algae[k] - 1) * wet;
      c += (tide[k] - c) * mark * 0.6;
      c += (lichen[k] - c) * spot * 0.55;
      cols[i * 3 + k] = c;
    }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return mesh;
}

/** A geometry's vertices pushed in and out by noise: stone worn by water and weather. */
function weather(geo, amount, freq, seed) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize();
    const f = vnoise3(v.x * freq, v.y * freq, v.z * freq, seed) - 0.5;
    v.addScaledVector(n, f * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * The drowned shrine's saint: a weathered wayside statue sunk to the chest in the bog, hooded,
 * hands joined at its breast, worn smooth by water until the face is barely a face; the right
 * forearm broken off. A chipped stone nimbus stands behind the head. Algae stains it from the
 * water up to a pale tide mark. Round its foot, a heap of peat and old bone, the offerings and
 * the drowned.
 */
export function drownedSaint() {
  const M = fenMaterials();
  const g = new THREE.Group();
  const fig = new THREE.Group();
  const add = (mesh) => fig.add(stain(mesh, 0.12, 617));
  // the robed chest and shoulders, rising out of the peat
  const chest = new THREE.LatheGeometry(
    [
      [0.25, -0.08],
      [0.255, 0.1],
      [0.245, 0.22],
      [0.2, 0.31],
      [0.11, 0.36],
      [0.0, 0.37],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  add(part(weather(chest, 0.04, 9, 618), M.stone, { sx: 1.22, sz: 0.82 }));
  // the hood's cowl down over the shoulders, and the hood round the head
  add(part(weather(new THREE.ConeGeometry(0.2, 0.2, 14, 1, true), 0.025, 10, 619), M.stone, { y: 0.39, sx: 1.1, sz: 0.95 }));
  // (open at the front, +z, for the face: three's sphere puts phi = pi/2 at +z)
  add(part(weather(new THREE.SphereGeometry(0.16, 14, 10, Math.PI * 0.78, Math.PI * 1.44, 0, Math.PI * 0.62), 0.02, 12, 620), M.stone, { y: 0.5, z: -0.03, sz: 1.05 }));
  // the face, worn almost flat: a head, a brow, the stub of a nose
  add(part(weather(new THREE.SphereGeometry(0.11, 12, 10), 0.012, 14, 621), M.stone, { y: 0.48, z: 0.06 }));
  add(part(new THREE.BoxGeometry(0.12, 0.022, 0.035), M.stone, { y: 0.51, z: 0.155 }));
  add(part(new THREE.ConeGeometry(0.02, 0.05, 4), M.stone, { y: 0.475, z: 0.175, rx: Math.PI / 2 + 0.3 }));
  // the nimbus: a stone disc behind the head, a piece broken out of its rim
  add(part(weather(new THREE.CylinderGeometry(0.23, 0.23, 0.035, 22, 1, false, 0.6, Math.PI * 1.62), 0.015, 8, 622), M.stone, { y: 0.56, z: -0.13, rx: Math.PI / 2 - 0.15 }));
  // the arms: the upper arms down the robe, the left forearm across the breast to the joined
  // hands; the right forearm broken off below the elbow
  for (const sx of [-1, 1]) add(part(new THREE.CapsuleGeometry(0.055, 0.16, 3, 8), M.stone, { x: sx * 0.255, y: 0.17, z: 0.04, rz: sx * 0.12 }));
  add(part(new THREE.CapsuleGeometry(0.048, 0.16, 3, 8), M.stone, { x: -0.13, y: 0.11, z: 0.17, rz: Math.PI / 2 - 0.5, ry: -0.25 }));
  add(part(new THREE.CapsuleGeometry(0.05, 0.03, 3, 8), M.stone, { x: 0.23, y: 0.07, z: 0.11, rx: 1.2 }));
  add(part(weather(new THREE.SphereGeometry(0.055, 10, 8), 0.012, 16, 623), M.stone, { x: -0.01, y: 0.19, z: 0.2, sy: 1.4 }));
  fig.rotation.y = Math.PI / 4;
  g.add(fig);
  // the peat heaped round it, and the bone among it
  const bones = bonePile(3);
  bones.position.set(0.16, 0.06, 0.34);
  bones.rotation.y = 0.5;
  bones.scale.setScalar(0.5);
  g.add(bones);
  g.add(mound(0.5, 0.18, 624, M.peat, { sz: 0.85 }));
  g.add(mound(0.24, 0.1, 625, M.peat, { x: 0.36, z: 0.22 }));
  g.add(mound(0.22, 0.09, 626, M.peat, { x: -0.36, z: 0.24 }));
  // weed caught round the joined hands and hanging from the broken arm
  const R = rng(627);
  const hangs = new THREE.Group();
  weedStrands(hangs, M, R, V3(0.23, 0.08, 0.15), 3, 0.18);
  weedStrands(hangs, M, R, V3(-0.01, 0.17, 0.24), 2, 0.12);
  hangs.rotation.y = Math.PI / 4;
  g.add(hangs);
  return scaled(g, 1.7);
}
