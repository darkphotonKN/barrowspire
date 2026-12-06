// Interactables, one model per server state (FS-2325V §B.4): door, escape door, switch,
// chest/container. Each state is framed with the others of its sheet, so a state swap changes
// the frame and never moves the sprite.

import * as THREE from "three";
import { fbm, rng, smoothstep, vnoise, vnoise3 } from "../noise.js";
import { mix, shade } from "../palette.js";
import { glow, materials, pixelTexture, plain, textured } from "../materials.js";
import { joint, part, scaled, V3 } from "./util.js";

const DOOR_H = 2.4;
/** A door gap: 80 world px of a 40 px tile, two tiles (game-service `runDoorWidth`, FS-MMA2H). */
export const DOOR_GAP = 80 / 40;
/** The oak frame's posts, and the clearance the frame leaves to the wall's jamb on each side. */
const FRAME = 0.1;
const CLEAR = 0.105;
/** The leaf: what the gap leaves inside the frame, 63.6 world px. One leaf, hinged at its west end. */
const DOOR_W = DOOR_GAP - 2 * (FRAME + CLEAR);
/** A plank's width, about: a wider leaf has more planks, not wider ones. */
const PLANK = 0.17;

function padlock(M, open) {
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(0.12, 0.1, 0.05), M.brass, { y: 0 }));
  const shackle = part(new THREE.TorusGeometry(0.04, 0.012, 6, 14, Math.PI), M.iron, { y: 0.05 });
  if (open) {
    shackle.position.set(0.03, 0.07, 0.02);
    shackle.rotation.set(0, 0.9, 0.3);
  }
  g.add(shackle);
  return g;
}

/**
 * A plank door in an oak frame. state: locked | unlocked | open | shut. axis: x | y. `shut` is a
 * town gap's drawn door (FS-9PN7X §B.5): closed with no lock on it, since it can't be acted on.
 */
export function door(state, axis) {
  const M = materials();
  const g = new THREE.Group();
  for (const sx of [-1, 1])
    g.add(part(new THREE.BoxGeometry(FRAME, DOOR_H + 0.1, 0.24), M.beam, { x: sx * (DOOR_W / 2 + FRAME / 2), y: (DOOR_H + 0.1) / 2 }));
  g.add(part(new THREE.BoxGeometry(DOOR_W + 0.3, 0.14, 0.26), M.beam, { y: DOOR_H + 0.12 }));
  g.add(part(new THREE.BoxGeometry(DOOR_W + 0.2, 0.05, 0.3), M.stone, { y: 0.025 }));

  const hinge = joint(g, -DOOR_W / 2, 0, 0);
  const leaf = new THREE.Group();
  hinge.add(leaf);
  const planks = Math.round(DOOR_W / PLANK);
  const pw = DOOR_W / planks;
  const R = rng(axis === "x" ? 31 : 37);
  for (let i = 0; i < planks; i++)
    leaf.add(
      part(new THREE.BoxGeometry(pw - 0.008, DOOR_H - 0.04 - R() * 0.03, 0.07), M.wood, {
        x: pw * (i + 0.5),
        y: DOOR_H / 2,
      }),
    );
  for (const y of [0.4, DOOR_H - 0.45])
    leaf.add(part(new THREE.BoxGeometry(DOOR_W - 0.04, 0.07, 0.085), M.iron, { x: DOOR_W / 2, y }));
  leaf.add(part(new THREE.TorusGeometry(0.05, 0.01, 6, 16), M.iron, { x: DOOR_W - 0.16, y: 1.1, z: 0.05 }));

  if (state === "locked") {
    leaf.add(part(new THREE.BoxGeometry(DOOR_W + 0.18, 0.09, 0.06), M.iron, { x: DOOR_W / 2, y: 1.2, z: 0.07 }));
    const lock = padlock(M, false);
    lock.position.set(DOOR_W - 0.14, 1.08, 0.1);
    leaf.add(lock);
  } else if (state !== "shut") {
    const lock = padlock(M, true);
    lock.position.set(DOOR_W - 0.14, 1.0, 0.07);
    leaf.add(lock);
  }
  if (state === "open") hinge.rotation.y = -Math.PI * 0.46;

  if (axis === "y") g.rotation.y = Math.PI / 2;
  return g;
}

/**
 * The way out: a stone arch with an iron portcullis and a rune keystone. Locked: gate down,
 * runes cold. Unlocked: gate down, runes lit arcane green (the canvas's "safe" channel). Open:
 * gate raised, the passage beyond lit.
 */
export function escapeDoor(state, axis) {
  const M = materials();
  const g = new THREE.Group();
  const W = 1.1;
  const H = 2.2;
  const stone = M.stone;
  for (const sx of [-1, 1]) {
    g.add(part(new THREE.BoxGeometry(0.34, H, 0.44), stone, { x: sx * (W / 2 + 0.17), y: H / 2 }));
    g.add(part(new THREE.BoxGeometry(0.42, 0.12, 0.5), M.cap, { x: sx * (W / 2 + 0.17), y: 0.06 }));
  }
  const arch = new THREE.TorusGeometry(W / 2 + 0.17, 0.17, 8, 18, Math.PI);
  g.add(part(arch, stone, { y: H, sz: 1.3 }));
  const lit = state !== "locked";
  const runeMat = lit ? M.arcane : plain(shade("necrotic", 0.45), { rough: 0.6 });
  g.add(part(new THREE.BoxGeometry(0.26, 0.3, 0.1), runeMat, { y: H + W / 2 + 0.17, z: 0.2 }));
  for (const sx of [-1, 1])
    g.add(part(new THREE.BoxGeometry(0.06, 0.5, 0.02), runeMat, { x: sx * (W / 2 + 0.17), y: 1.3, z: 0.225 }));

  // The passage: a dark recess, lit when open.
  g.add(part(new THREE.PlaneGeometry(W, H + W / 2), state === "open" ? glow(mix("arcane", "vellum", 0.3), 0.9) : M.black, { y: (H + W / 2) / 2, z: -0.18 }));

  const gate = new THREE.Group();
  const bars = 6;
  for (let i = 0; i < bars; i++)
    gate.add(part(new THREE.BoxGeometry(0.04, H + 0.2, 0.04), M.iron, { x: -W / 2 + (W / (bars - 1)) * i * 0.96 + 0.02, y: (H + 0.2) / 2 }));
  for (const y of [0.35, 1.1, 1.85]) gate.add(part(new THREE.BoxGeometry(W, 0.05, 0.05), M.iron, { y }));
  for (let i = 0; i < bars; i++)
    gate.add(part(new THREE.ConeGeometry(0.03, 0.1, 6), M.iron, { x: -W / 2 + (W / (bars - 1)) * i * 0.96 + 0.02, y: -0.04, rx: Math.PI }));
  if (state === "open") gate.position.y = H * 0.82;
  g.add(gate);

  if (axis === "y") g.rotation.y = Math.PI / 2;
  return g;
}

/** A floor lever on a stone plinth. Active: thrown forward, rune lit. */
export function lever(state) {
  const M = materials();
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(0.5, 0.18, 0.4), M.stone, { y: 0.09 }));
  g.add(part(new THREE.BoxGeometry(0.56, 0.05, 0.46), M.cap, { y: 0.02 }));
  const active = state === "active";
  g.add(part(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), active ? M.arcane : plain(shade("necrotic", 0.4)), { x: 0.14, y: 0.19, z: 0.1 }));
  const pivot = joint(g, 0, 0.2, 0);
  pivot.add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 10), M.iron, { rz: Math.PI / 2 }));
  const arm = joint(pivot, 0, 0, 0);
  arm.add(part(new THREE.CylinderGeometry(0.018, 0.022, 0.5, 8), M.iron, { y: 0.25 }));
  arm.add(part(new THREE.SphereGeometry(0.045, 10, 8), M.brass, { y: 0.52 }));
  arm.rotation.x = active ? 0.75 : -0.75;
  return scaled(g, 1.2);
}

/** A banded coffer. Open: lid thrown back, coin glinting inside. */
export function chest(state) {
  const M = materials();
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(0.9, 0.45, 0.55), M.wood, { y: 0.225 }));
  for (const sx of [-0.3, 0.3]) g.add(part(new THREE.BoxGeometry(0.06, 0.47, 0.57), M.iron, { x: sx, y: 0.235 }));
  g.add(part(new THREE.BoxGeometry(0.1, 0.12, 0.02), M.brass, { y: 0.36, z: 0.285 }));
  const pv = joint(g, 0, 0.45, -0.275);
  pv.add(part(new THREE.BoxGeometry(0.92, 0.14, 0.57), M.wood, { y: 0.07, z: 0.275 }));
  for (const sx of [-0.3, 0.3]) pv.add(part(new THREE.BoxGeometry(0.06, 0.16, 0.59), M.iron, { x: sx, y: 0.07, z: 0.275 }));
  if (state === "open") {
    pv.rotation.x = -1.9;
    g.add(part(new THREE.BoxGeometry(0.84, 0.02, 0.49), M.black, { y: 0.44 }));
    const R = rng(4);
    for (let i = 0; i < 16; i++)
      g.add(
        part(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12), M.gold, {
          x: (R() - 0.5) * 0.7,
          y: 0.45 + R() * 0.04,
          z: (R() - 0.5) * 0.4,
          rx: (R() - 0.5) * 0.6,
          rz: (R() - 0.5) * 0.6,
        }),
      );
  }
  return scaled(g, 1.5);
}

// The sack's cloth: coarse burlap, a loose weave over slubbed, grimy fibre. Made once per bake
// (seeded, so deterministic) from the chest's palette, a shade humbler than its oak.
const BURLAP = mix(mix("barrowBrown", "brass", 0.5), "vellumDark", 0.3);
let SACK = null;
function sackMaterials() {
  if (SACK) return SACK;
  const weave = (s) =>
    pixelTexture(128, 128, (x, y) => {
      const warp = x % 4 < 2 ? 1 : 0.84;
      const weft = y % 4 < 2 ? 1 : 0.86;
      const slub = 0.9 + 0.18 * vnoise(x / 1.5, y / 18, s + 2);
      const grime = 1 - 0.22 * smoothstep(0.5, 0.78, fbm(x / 22, y / 22, s + 4));
      return shade(BURLAP, (0.66 + 0.42 * fbm(x / 12, y / 12, s)) * warp * weft * slub * grime);
    }, 3);
  SACK = {
    burlap: textured(weave(61), { bump: 0.9, rough: 1, side: THREE.DoubleSide }),
    thong: plain(mix("barrowDeep", "ember", 0.28), { rough: 0.7 }),
    dark: plain(mix("pitch", "barrowDeep", 0.25), { rough: 1, side: THREE.DoubleSide }),
  };
  return SACK;
}

/**
 * A sack's body: a lathe of `profile` ([radius, height] in r, h units), slumped onto the floor
 * and lumpy with whatever is inside it. Above `neck` (a height fraction) the cloth is gathered
 * into pleats that fan out below the tie and fade down the belly.
 */
function sackBody(profile, r, h, neck, seed, { pleats = 9, crown = 0.3, slump = 0.14 } = {}) {
  const geo = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x * r, y * h)),
    40,
  );
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const R = rng(seed);
  const phase = R() * Math.PI * 2;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = v.y / h;
    const a = Math.atan2(v.z, v.x);
    const n = vnoise3(v.x * 7, v.y * 7, v.z * 7, seed);
    const fine = vnoise3(v.x * 22, v.y * 22, v.z * 22, seed + 1);
    // gathered folds: deepest at the tie, fading out down the belly; flaring above it
    const below = smoothstep(neck - 0.45, neck, t) * (t <= neck ? 1 : 0);
    const above = t > neck ? crown : 0;
    const fold = Math.sin(a * pleats + phase + n * 2.2);
    let k = 1 + (below * 0.2 + above) * fold + (n - 0.5) * 0.22 + (fine - 0.5) * 0.05;
    // the weight settles low: the belly bulges, mostly toward the front
    const belly = smoothstep(0.55, 0.05, t);
    k *= 1 + belly * slump;
    pos.setXYZ(i, v.x * k, v.y * (1 + (n - 0.5) * 0.06), v.z * k * 0.9);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A leather thong lying along `pts` (a curve of [x, y, z]). */
function thong(M, pts, r = 0.014) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => V3(x, y, z)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 6, false), M.thong);
}

/**
 * A burlap sack, the chest's humbler cousin (FS-1D6BX R17). Closed: tied at the neck with a
 * leather thong, the cloth above the tie fanned into a ruff, the belly slumped and lumpy with
 * what it holds. Open: the thong slipped and lying loose, the neck fallen open and rolled down,
 * the dark inside showing a glint of coin, one coin spilled at its lip.
 */
export function sack(state) {
  const M = materials();
  const S = sackMaterials();
  const g = new THREE.Group();
  const r = 0.27;
  if (state !== "open") {
    const h = 0.56;
    const neck = 0.82;
    const profile = [
      [0.0, 0.0],
      [0.62, 0.0],
      [0.92, 0.05],
      [1.06, 0.18],
      [1.1, 0.33],
      [1.02, 0.5],
      [0.82, 0.64],
      [0.52, 0.75],
      [0.27, 0.81],
      [0.2, 0.84],
      [0.21, 0.88],
      [0.36, 0.95],
      [0.5, 1.03],
      [0.46, 1.08],
      [0.3, 1.04],
      [0.12, 0.99],
      [0.0, 0.97],
    ];
    const body = part(sackBody(profile, r, h, neck, 71), S.burlap, { ry: 0.4, rz: -0.06, rx: 0.05 });
    g.add(body);
    // the tie: two turns of thong round the neck, a knot, and the ends hanging down the front
    const ny = h * 0.85;
    const nr = r * 0.22;
    for (const [dy, tilt] of [
      [0.0, 0.08],
      [0.022, -0.06],
    ])
      g.add(part(new THREE.TorusGeometry(nr + 0.01, 0.012, 6, 20), S.thong, { y: ny + dy, rx: Math.PI / 2 + tilt, rz: 0.1 }));
    const kx = nr * 0.7;
    const kz = nr * 0.75;
    g.add(part(new THREE.SphereGeometry(0.02, 8, 6), S.thong, { x: kx, y: ny + 0.01, z: kz, sx: 1.3 }));
    g.add(thong(S, [[kx, ny + 0.01, kz], [kx + 0.04, ny - 0.04, kz + 0.05], [kx + 0.05, ny - 0.13, kz + 0.1], [kx + 0.03, ny - 0.19, kz + 0.14]]));
    g.add(thong(S, [[kx, ny + 0.01, kz], [kx + 0.07, ny - 0.02, kz + 0.02], [kx + 0.12, ny - 0.09, kz + 0.06], [kx + 0.14, ny - 0.15, kz + 0.11]]));
    return scaled(g, 1.5);
  }

  // open: the neck untied and fallen open, the mouth rolled down over the shoulders
  const h = 0.44;
  const profile = [
    [0.0, 0.0],
    [0.66, 0.0],
    [0.98, 0.05],
    [1.14, 0.2],
    [1.16, 0.38],
    [1.06, 0.58],
    [0.9, 0.74],
    [0.84, 0.84],
    [0.92, 0.92],
    [1.02, 0.94],
    [1.0, 0.88],
    [0.86, 0.82],
    [0.76, 0.72],
  ];
  const body = sackBody(profile, r, h, 0.86, 73, { pleats: 6, crown: 0.07, slump: 0.1 });
  // the mouth slumps toward the viewer so its dark inside reads from the camera
  g.add(part(body, S.burlap, { ry: 0.2, rx: 0.16, rz: -0.16 }));
  const inside = new THREE.Group();
  inside.rotation.set(0.16, 0.2, -0.16);
  g.add(inside);
  inside.add(part(new THREE.CircleGeometry(r * 0.74, 20), S.dark, { y: h * 0.7, rx: -Math.PI / 2 }));
  const R = rng(5);
  for (let i = 0; i < 6; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * r * 0.5;
    inside.add(
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 12), M.gold, {
        x: Math.cos(a) * d,
        y: h * 0.71 + R() * 0.01,
        z: Math.sin(a) * d,
        rx: (R() - 0.5) * 0.7,
        rz: (R() - 0.5) * 0.7,
      }),
    );
  }
  // one coin spilled over the lip onto the floor
  g.add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 12), M.gold, { x: r * 1.05, y: 0.005, z: r * 1.25, rx: 0.08 }));
  // the slipped thong, lying loose beside the sack
  g.add(thong(S, [[r * 0.6, h * 0.86, r * 0.6], [r * 1.1, h * 0.5, r * 0.95], [r * 1.35, 0.012, r * 0.9], [r * 1.7, 0.012, r * 0.55], [r * 1.9, 0.012, r * 0.75]]));
  return scaled(g, 1.5);
}

// --- the Tome of Filth and the Altar of Consecration (FS-3103M §H R23) -----------------------
//
// Two very minor props, small on the floor: smaller than a chest on screen. Colours from BARROW
// only (ADR-0013): grime and filth from the barrow's browns and its bog green, old vellum for the
// pages, ash and scorch from its greys and blacks. No emissive: the burned altar is spent, cold.

// a cover gone the colour of what it was kept in, and the filth crusted over it
const TOME_COVER = mix(mix("barrowDeep", "arcaneDeep", 0.3), "pitch", 0.2);
const FILTH = mix(mix("arcaneDeep", "barrowBrown", 0.45), "pitch", 0.35);
const PAGES = mix("vellumDark", "barrowBrown", 0.3);
// the altar's stone, a pale consecrated limestone gone grey with the barrow's damp
const ALTAR_STONE = mix(mix("vellumDark", "slateLight", 0.5), "slate", 0.2);
const SCORCH = mix("pitch", "charcoal", 0.5);
const ASH = mix(mix("slateLight", "vellumDark", 0.3), "charcoal", 0.25);
const WAX = mix("vellum", "vellumDark", 0.4);

// the hallowed altar's (FS-5FZ4J §G R42, §K R57): the same altar made holy, its stone a pale warm
// limestone, gold let into it, its candles burning
const HALLOWED_STONE = mix(mix("vellumDark", "vellum", 0.4), "brass", 0.14);
const HALLOWED_WAX = mix("vellum", "amberBright", 0.15);

// the Altar of Transferring Light's (FS-544VP §F R34, R35): the same altar gone cool and pale, as if
// moonlit, its slab silvered, and its own light (`transferLight`) held over the top where the
// candles stood. The light's token tints the stone and silver a little and is the glow outright.
const TRANSFER_STONE = mix(mix("slateLight", "vellumDark", 0.45), "transferLight", 0.24);
const TRANSFER_SILVER = mix(mix("slateLight", "vellum", 0.5), "transferLight", 0.45);

let RITES = null;
function riteMaterials() {
  if (RITES) return RITES;
  const blotch = (base, over, s, k = 0.7) =>
    pixelTexture(128, 128, (x, y) => mix(shade(base, 0.72 + 0.45 * fbm(x / 10, y / 10, s)), over, k * smoothstep(0.5, 0.78, fbm(x / 18, y / 18, s + 3))));
  RITES = {
    cover: textured(blotch(TOME_COVER, FILTH, 71), { bump: 0.8, rough: 0.8 }),
    pages: textured(
      pixelTexture(64, 64, (x, y) => shade(PAGES, (y % 3 < 1 ? 0.78 : 1) * (0.8 + 0.3 * fbm(x / 8, y / 8, 73)))),
      { bump: 0.4, rough: 0.95 },
    ),
    stone: textured(
      pixelTexture(128, 128, (x, y) =>
        shade(ALTAR_STONE, (0.68 + 0.4 * fbm(x / 16, y / 16, 75)) * (0.92 + 0.16 * fbm(x / 4, y / 4, 76)) * (Math.abs(vnoise(x / 14, y / 14, 77) - 0.5) < 0.02 ? 0.6 : 1)),
      ),
      { bump: 0.7, rough: 0.95 },
    ),
    scorched: textured(blotch(SCORCH, mix("charcoal", "slate", 0.3), 79, 0.5), { bump: 0.5, rough: 1 }),
    ash: textured(
      pixelTexture(64, 64, (x, y) => shade(ASH, 0.7 + 0.45 * fbm(x / 5, y / 5, 81))),
      { bump: 0.9, rough: 1 },
    ),
    wax: plain(WAX, { rough: 0.6 }),
    dark: plain(mix("pitch", "charcoal", 0.3), { rough: 1 }),
  };
  return RITES;
}

let HALLOWS = null;
/** The hallowed look's materials: the rites' set with its stone and wax made holy, and gold. */
function hallowedMaterials() {
  if (HALLOWS) return HALLOWS;
  const M = materials();
  const R = riteMaterials();
  HALLOWS = {
    ...R,
    stone: textured(
      pixelTexture(128, 128, (x, y) =>
        shade(HALLOWED_STONE, (0.74 + 0.32 * fbm(x / 16, y / 16, 83)) * (0.93 + 0.12 * fbm(x / 4, y / 4, 84)) * (Math.abs(vnoise(x / 14, y / 14, 85) - 0.5) < 0.016 ? 0.7 : 1)),
      ),
      { bump: 0.6, rough: 0.85 },
    ),
    wax: plain(HALLOWED_WAX, { rough: 0.55 }),
    gold: M.gold,
    flame: M.flame,
    // holy water in the basin, the candlelight caught in it
    water: plain(mix("slate", "pitch", 0.4), { rough: 0.1, emissive: mix("amberBright", "vellum", 0.4), ei: 0.35 }),
  };
  return HALLOWS;
}

let TRANSFERS = null;
/** The transferring look's materials: the rites' set with its stone cooled, silver, and the held light. */
function transferMaterials() {
  if (TRANSFERS) return TRANSFERS;
  const R = riteMaterials();
  TRANSFERS = {
    ...R,
    stone: textured(
      pixelTexture(128, 128, (x, y) =>
        shade(TRANSFER_STONE, (0.76 + 0.3 * fbm(x / 16, y / 16, 87)) * (0.94 + 0.1 * fbm(x / 4, y / 4, 88)) * (Math.abs(vnoise(x / 14, y / 14, 89) - 0.5) < 0.016 ? 0.72 : 1)),
      ),
      { bump: 0.55, rough: 0.8 },
    ),
    silver: textured(
      pixelTexture(64, 64, (x, y) => shade(TRANSFER_SILVER, (0.82 + 0.28 * fbm(x / 8, y / 8, 91)) * (vnoise(x / 1.5, y / 24, 92) > 0.86 ? 1.12 : 1))),
      { metal: 0.75, rough: 0.35, bump: 0.2 },
    ),
    // the held light: a bright core, and the motes drifting round it dimmer
    light: glow("transferLight", 2.8),
    mote: glow("transferLight", 1.3),
    // still water in the basin, the light caught in it
    water: plain(mix("slate", "pitch", 0.35), { rough: 0.1, emissive: "transferLight", ei: 0.42 }),
  };
  return TRANSFERS;
}

/**
 * The altar's looks: the Altar of Consecration's (FS-3103M), the hallowed altar's (FS-5FZ4J), and
 * the Altar of Transferring Light's (FS-544VP).
 */
export const ALTAR_LOOKS = ["consecration", "hallowed", "transferring"];

/** The hallowed altar's candle flames, model space (for the manifest light). */
export const HALLOWED_CANDLES = [0, 0.66, 0.21];

/** The Altar of Transferring Light's held light, over the basin, model space (for the manifest light). */
export const TRANSFER_LIGHT = [0, 0.64, 0];

/**
 * The Tome of Filth (R23): a small, thick, grimy book lying shut on the floor, a little askew, its
 * leather cover crusted with filth, a tarnished clasp across its fore-edge, its pages swollen.
 */
export function tome() {
  const M = materials();
  const T = riteMaterials();
  const g = new THREE.Group();
  const w = 0.36;
  const d = 0.46;
  const h = 0.11;
  // the boards and spine, the swollen block of pages between them
  g.add(part(new THREE.BoxGeometry(w, 0.022, d), T.cover, { y: 0.011 }));
  g.add(part(new THREE.BoxGeometry(w, 0.022, d), T.cover, { y: h - 0.011 }));
  g.add(part(new THREE.CylinderGeometry(h / 2, h / 2, d, 10, 1, false, Math.PI, Math.PI), T.cover, { x: -w / 2, y: h / 2, rx: Math.PI / 2 }));
  g.add(part(new THREE.BoxGeometry(w - 0.03, h - 0.04, d - 0.03), T.pages, { x: 0.012, y: h / 2 }));
  // the clasp: a strap over the fore-edge, a tarnished boss on the cover
  g.add(part(new THREE.BoxGeometry(0.06, h + 0.006, 0.05), M.leather, { x: w / 2 - 0.02, y: h / 2 }));
  g.add(part(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 10), M.iron, { x: w / 2 - 0.06, y: h + 0.006 }));
  // a lump of filth on the cover
  g.add(part(new THREE.SphereGeometry(0.06, 10, 6), T.cover, { x: -0.04, y: h, z: 0.08, sy: 0.25 }));
  g.rotation.y = 0.5;
  return scaled(g, 1.3);
}

/**
 * The Altar of Consecration (R23): a low block of pale stone on a plinth under an overhanging
 * slab, a sunken panel cut in its face, a shallow basin in the slab between two candle stubs.
 * `dormant`: clean, cold, the candles whole. `burned`: the slab scorched black round a heap of
 * ash in the basin, soot streaked down its face, the candles melted to stubs.
 *
 * `look` `hallowed` is the hallowed altar (FS-5FZ4J §G R42, §K R57): the same altar in pale warm
 * stone, gold banding its slab and gold in its cross, holy water in its basin. `dormant`: its
 * candles burn and the water holds their light; `prayed`: spent, the candles burned down to cold
 * stubs in pools of wax, the water dark.
 *
 * `look` `transferring` is the Altar of Transferring Light (FS-544VP §F R34): the same altar in cool
 * pale stone, silver banding its slab and silver in its cross, still water in its basin, and no
 * candles: a soft pale light held in the air over the basin, a few motes about it, two low silver
 * bosses where the candles stood. One state, `lit`.
 */
export function altar(state, look = "consecration") {
  const hallowed = look === "hallowed";
  const transferring = look === "transferring";
  const T = hallowed ? hallowedMaterials() : transferring ? transferMaterials() : riteMaterials();
  const burned = state === "burned";
  const spent = burned || state === "prayed";
  const g = new THREE.Group();
  const W = 0.78;
  const D = 0.5;
  g.add(part(new THREE.BoxGeometry(W + 0.1, 0.08, D + 0.1), T.stone, { y: 0.04 }));
  g.add(part(new THREE.BoxGeometry(W, 0.3, D), T.stone, { y: 0.23 }));
  // the slab, and the basin sunk in it
  const top = 0.38 + 0.035;
  g.add(part(new THREE.BoxGeometry(W + 0.12, 0.07, D + 0.1), burned ? T.scorched : T.stone, { y: 0.38 + 0.035 }));
  g.add(part(new THREE.CylinderGeometry(0.15, 0.12, 0.02, 20), T.dark, { y: top + 0.026 }));
  g.add(part(new THREE.TorusGeometry(0.155, 0.02, 6, 24), burned ? T.scorched : T.stone, { y: top + 0.04, rx: Math.PI / 2 }));
  // the sunken panel on its face, a cut cross of consecration within it
  g.add(part(new THREE.BoxGeometry(W * 0.6, 0.18, 0.02), T.dark, { y: 0.23, z: D / 2 - 0.004 }));
  g.add(part(new THREE.BoxGeometry(0.04, 0.14, 0.024), burned ? T.scorched : T.stone, { y: 0.23, z: D / 2 }));
  g.add(part(new THREE.BoxGeometry(0.12, 0.035, 0.024), burned ? T.scorched : T.stone, { y: 0.26, z: D / 2 }));
  if (transferring) {
    // silver banding the slab's edge and inlaid in the cross, the basin's still water
    g.add(part(new THREE.BoxGeometry(W + 0.13, 0.018, D + 0.11), T.silver, { y: top - 0.022 }));
    g.add(part(new THREE.BoxGeometry(0.03, 0.12, 0.012), T.silver, { y: 0.23, z: D / 2 + 0.013 }));
    g.add(part(new THREE.BoxGeometry(0.1, 0.022, 0.012), T.silver, { y: 0.26, z: D / 2 + 0.013 }));
    g.add(part(new THREE.CylinderGeometry(0.135, 0.135, 0.01, 20), T.water, { y: top + 0.034 }));
    // two low silver bosses where the candles stood
    for (const sx of [-1, 1])
      g.add(part(new THREE.SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), T.silver, { x: sx * (W / 2 - 0.02), y: top + 0.035, z: D / 2 - 0.04, sy: 0.7 }));
    // the held light over the basin, and its motes: self-lit, casting no shadow
    const held = [
      [new THREE.SphereGeometry(0.05, 16, 10), T.light, TRANSFER_LIGHT],
      [new THREE.SphereGeometry(0.014, 8, 6), T.mote, [0.1, 0.57, 0.05]],
      [new THREE.SphereGeometry(0.011, 8, 6), T.mote, [-0.09, 0.7, -0.04]],
      [new THREE.SphereGeometry(0.012, 8, 6), T.mote, [-0.04, 0.53, 0.09]],
    ];
    for (const [geo, mat, [x, y, z]] of held) {
      const p = part(geo, mat, { x, y, z });
      p.userData.noShadow = true;
      g.add(p);
    }
    return scaled(g, 1.0);
  }
  // the candle stubs at the slab's two front corners
  for (const sx of [-1, 1]) {
    const hgt = spent ? 0.035 : hallowed ? 0.17 : 0.11;
    g.add(part(new THREE.CylinderGeometry(0.028, 0.034, hgt, 10), T.wax, { x: sx * (W / 2 - 0.02), y: top + 0.035 + hgt / 2, z: D / 2 - 0.04 }));
    if (spent) g.add(part(new THREE.CylinderGeometry(0.06, 0.07, 0.01, 12), T.wax, { x: sx * (W / 2 - 0.02), y: top + 0.04, z: D / 2 - 0.04 }));
    else g.add(part(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 4), T.dark, { x: sx * (W / 2 - 0.02), y: top + 0.035 + hgt + 0.01, z: D / 2 - 0.04 }));
    if (hallowed) {
      // a gold dish under each candle, and on the dormant altar its flame
      g.add(part(new THREE.CylinderGeometry(0.055, 0.045, 0.018, 12), T.gold, { x: sx * (W / 2 - 0.02), y: top + 0.04, z: D / 2 - 0.04 }));
      if (!spent) {
        const flame = part(new THREE.ConeGeometry(0.03, 0.1, 8), T.flame, { x: sx * (W / 2 - 0.02), y: top + 0.035 + hgt + 0.05, z: D / 2 - 0.04 });
        flame.userData.noShadow = true;
        g.add(flame);
      }
    }
  }
  if (hallowed) {
    // gold banding the slab's edge and inlaid in the cross, and the basin's water
    g.add(part(new THREE.BoxGeometry(W + 0.13, 0.018, D + 0.11), T.gold, { y: top - 0.022 }));
    g.add(part(new THREE.BoxGeometry(0.03, 0.12, 0.012), T.gold, { y: 0.23, z: D / 2 + 0.013 }));
    g.add(part(new THREE.BoxGeometry(0.1, 0.022, 0.012), T.gold, { y: 0.26, z: D / 2 + 0.013 }));
    g.add(part(new THREE.CylinderGeometry(0.135, 0.135, 0.01, 20), spent ? T.dark : T.water, { y: top + 0.034 }));
  }
  if (burned) {
    // ash heaped in the basin, a charred scrap of the tome's board in it
    g.add(part(new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), T.ash, { y: top + 0.03, sy: 0.55 }));
    g.add(part(new THREE.BoxGeometry(0.12, 0.012, 0.09), T.dark, { x: 0.03, y: top + 0.075, z: 0.02, ry: 0.6, rz: 0.3 }));
    // soot run down the face from the slab, and ash spilled on the plinth
    for (const [x, len] of [[-0.22, 0.22], [0.05, 0.3], [0.26, 0.16]])
      g.add(part(new THREE.BoxGeometry(0.07, len, 0.006), T.scorched, { x, y: 0.38 - len / 2, z: D / 2 + 0.004 }));
    g.add(part(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), T.ash, { x: 0.3, y: 0.08, z: D / 2 + 0.02, sy: 0.3 }));
  }
  return scaled(g, 1.0);
}
