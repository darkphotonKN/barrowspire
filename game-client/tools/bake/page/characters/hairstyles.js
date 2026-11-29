// The races' hairstyles (FS-4X983 §H R39, Appendix A.2): each race's three picked styles, in a
// male and a female form, as the parts they are built from. A male form may carry its beard; a
// female form never does (S5). Every part is hair in the one hair material, the recolour's hair
// region (R9), except what must keep its own colour: the orc's bone ring, the Dusk Elf's brass
// clasp and the Erfanthan's bone beads, built in `F.bone` and `M.brass`, outside the mask.
//
// Ported from the /variants round's throwaway builders (the Human and Orc set and the Dusk Elf and
// Erfanthan set, one module here). Lengths are in H (the rig's height) or in `headR` where a part
// says so; `theta` angles are polar, from the top of the scalp, toward the nape when positive.
// The slugs are the client's table's (src/data/raceAppearance.ts), in its order: a test holds the
// two to one list.

import * as THREE from "three";
import { attach, ellipsoid, jointAt as J, rigidTube, skinTube } from "./rig.js";
import { faceLocks, hair, hairFall, shortBeard } from "./anatomy.js";
import { smoothstep } from "../noise.js";

const SIDES = [1, -1];

// --- the parts -----------------------------------------------------------------------------

/**
 * A close cap of hair, anatomy.js `hair()`'s crown and back-and-sides with every cut open: `k`
 * its size over the skull (0.975 hugs it for a shorn head), `crown` how far the crown reaches (of
 * π) and `tip` its tilt (the hairline: more negative sits it higher off the brow), `fall` how far
 * the sides come down (of π) and `open` how wide the face is left (radians each side). `segs` its
 * sphere's segments.
 */
function scalp(rig, m, { k = 1, crown = 0.4, tip = -0.28, fall = 0.4, open = 1.15, segs = [20, 10] }) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  const at = [0, hy + 0.058, hz - 0.004];
  const s = { sx: 0.99 * k * r * H, sy: 1.08 * k * r * H, sz: 1.06 * k * r * H };
  attach(rig, "head", new THREE.SphereGeometry(1, segs[0], segs[1], 0, Math.PI * 2, 0, Math.PI * crown), m, at, { ...s, rx: tip });
  attach(rig, "head", new THREE.SphereGeometry(1, segs[0], segs[1], Math.PI / 2 + open, Math.PI * 2 - 2 * open, Math.PI * 0.25, Math.PI * fall), m, at, s);
}

/** A point on the scalp's mid line at polar angle `th`, lifted `lift` headR off it. */
function scalpPoint(rig, th, lift = 0) {
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  return [0, hy + 0.058 + (1.02 + lift) * r * Math.cos(th), hz - 0.004 - (1.0 + lift) * r * Math.sin(th)];
}

/** A rope of lobes along `path` (H), `r` thick, alternately pinched: a braid, rigid. */
function ropeBraid(H, path, r, { lobe = 0.011, taper = 0.6 } = {}) {
  const pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (lobe / 2)));
    for (let s = 0; s < n; s++) pts.push(a.map((v, k) => v + ((b[k] - v) * s) / n));
  }
  pts.push(path[path.length - 1]);
  const cps = pts.map((p, i) => {
    const rr = r * (1 - (1 - taper) * (i / (pts.length - 1))) * (i % 2 ? 0.72 : 1);
    return { p, r: [rr, rr * 0.85] };
  });
  return rigidTube(H, cps, { segs: 8, steps: 2 });
}

/**
 * A plait of links along `pts` (H, the bind pose), each link an ellipsoid turned against the
 * last, tapering toward the end (`swell` also thins its start), on `bone` (or `bone(p)`, a bone
 * per link).
 */
function linkPlait(rig, bone, m, pts, { r, links, swell = false }) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const step = curve.getLength() / links;
  const up = new THREE.Vector3(0, 1, 0);
  const H = rig.H;
  for (let i = 0; i < links; i++) {
    const u = (i + 0.5) / links;
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    const taper = (1 - 0.35 * smoothstep(0.6, 1, u)) * (swell ? 0.7 + 0.3 * smoothstep(0, 0.3, u) : 1);
    const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 0, 1));
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const off = side.normalize().multiplyScalar((i % 2 ? 1 : -1) * r * 0.28);
    const mesh = attach(rig, typeof bone === "function" ? bone(p) : bone, ellipsoid(r * taper * H, step * 0.75 * H, r * 0.75 * taper * H, 10), m, [p.x + off.x, p.y + off.y, p.z + off.z]);
    const q = new THREE.Quaternion().setFromUnitVectors(up, tan);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(up, i % 2 ? 0.6 : -0.6));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), i % 2 ? 0.35 : -0.35));
    mesh.quaternion.copy(q);
  }
}

/** A plait from the nape down the back, rigid on the chest (Human, Orc: her crest's). */
function backPlait(rig, m, { length, r }) {
  const [, ny] = J(rig, "neck");
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  const path = [
    [0, hy + 0.03, hz - R * 0.98],
    [0, hy - 0.005, hz - R * 0.95],
    [0, ny - 0.02, -0.098],
    [0, ny - length * 0.55, -0.104],
    [0, ny - length, -0.1],
  ];
  attach(rig, "chest", ropeBraid(rig.H, path, r), m, [0, 0, 0]);
}

/** Braids from behind the ears forward over the shoulders (`sides`: 1 her left, −1 her right), rigid on the chest. */
function frontBraids(rig, m, { length, r, sides = SIDES }) {
  const [, ny] = J(rig, "neck");
  const [, hy, hz] = J(rig, "head");
  for (const sx of sides) {
    const path = [
      [sx * 0.056, hy + 0.05, hz - 0.012],
      [sx * 0.062, hy + 0.01, hz - 0.004],
      [sx * 0.07, ny - 0.012, 0.03],
      [sx * 0.078, ny - length * 0.5, 0.07],
      [sx * 0.08, ny - length, 0.078],
    ];
    attach(rig, "chest", ropeBraid(rig.H, path, r), m, [0, 0, 0]);
  }
}

/** `count` loose ropes of hair round the back and sides over `spread` radians each side, rigid on the chest. */
function dreads(rig, m, { count, length, r, spread }) {
  const [, ny] = J(rig, "neck");
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + spread * ((2 * i) / (count - 1) - 1);
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    // a fixed spread of lengths, so no two neighbours hang level
    const len = length * (0.85 + (0.3 * ((i * 7) % 5)) / 4);
    const path = [
      [cx * R * 0.98, hy + 0.05, hz - 0.004 + cz * R * 0.98],
      [cx * R * 1.06, hy, hz - 0.004 + cz * R * 1.05],
      [cx * 0.074, ny - 0.02, cz * 0.1 + (1 - Math.abs(cz)) * 0.01],
      [cx * 0.082, ny - len, cz * 0.104],
    ];
    attach(rig, "chest", rigidTube(rig.H, path.map((p, k) => ({ p, r: [r * (k === 3 ? 0.65 : 1), r] })), { segs: 7, steps: 3 }), m, [0, 0, 0]);
  }
}

/**
 * A ridge of hair along the scalp's mid line from polar angle `from` to `to`, tallest over the
 * crown (`height`, `width` in headR); `spikes` cuts it into cones.
 */
function crest(rig, m, { from, to, height, width, spikes = false }) {
  const H = rig.H;
  const r = rig.p.headR;
  const n = spikes ? 7 : 11;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const th = from + (to - from) * t;
    const h = height * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
    if (spikes) attach(rig, "head", new THREE.ConeGeometry(width * 1.3 * r * H, h * 1.5 * r * H, 6), m, scalpPoint(rig, th, h * 0.5), { rx: -th - 0.25 });
    else attach(rig, "head", ellipsoid(width * r * H, h * r * H, 0.32 * r * H, 10), m, scalpPoint(rig, th, h * 0.42), { rx: -th });
  }
}

/**
 * One long lock from the crown at `theta`, swept back over the skull and down the back, rigid on
 * the head, `r` thick at its root; a bone ring binds it (`ring`, in its own colour).
 */
function scalpLock(rig, m, { theta, length, r, ring = false }, { F }) {
  const [, ny] = J(rig, "neck");
  const root = scalpPoint(rig, theta, 0.05);
  const path = [root, scalpPoint(rig, theta + 0.6, 0.22), scalpPoint(rig, theta + 1.3, 0.3), scalpPoint(rig, 2, 0.32)];
  const last = path[path.length - 1];
  path.push([0, Math.min(last[1] - 0.03, ny - length + 0.1), last[2] - 0.012]);
  if (length > 0.22) path.push([0, ny - length + 0.12, -0.1]);
  const cps = path.map((p, k) => ({ p, r: [r * (k === 0 ? 1.2 : 1 - (0.45 * k) / path.length), r * 0.8] }));
  attach(rig, "head", rigidTube(rig.H, cps, { segs: 9, steps: 4 }), m, [0, 0, 0]);
  attach(rig, "head", ellipsoid(r * 1.4 * rig.H, r * 0.8 * rig.H, r * 1.4 * rig.H, 10), m, root, { rx: -theta });
  if (ring) {
    const g = new THREE.TorusGeometry(r * 1.05 * rig.H, 0.0038 * rig.H, 5, 12);
    g.rotateX(Math.PI / 2);
    attach(rig, "head", g, F.bone, path[2], { rx: -1.4 });
  }
}

/** A drooping moustache over the lip (a man's cropped style, under its heavy beard). */
function moustache(rig, m, { droop }) {
  const [, hy, hz] = J(rig, "head");
  for (const sx of SIDES) {
    const cps = [
      { p: [sx * 0.002, hy + 0.033, hz + 0.066], r: [0.006, 0.004] },
      { p: [sx * 0.011, hy + 0.03, hz + 0.064], r: [0.006, 0.004] },
      { p: [sx * 0.016, hy + 0.028 - droop * 0.6, hz + 0.058], r: [0.0045, 0.0035] },
      { p: [sx * 0.018, hy + 0.028 - droop, hz + 0.054], r: [0.003, 0.003] },
    ];
    attach(rig, "head", rigidTube(rig.H, cps, { segs: 6, steps: 3 }), m, [0, 0, 0]);
  }
}

/** A braid down from the beard's point. */
function beardBraid(rig, m, { length, r }) {
  const [, hy, hz] = J(rig, "head");
  const top = [0, hy - 0.02, hz + 0.05];
  const path = [top, [0, top[1] - length * 0.5, top[2] + 0.003], [0, top[1] - length, top[2] - 0.004]];
  attach(rig, "head", ropeBraid(rig.H, path, r, { lobe: 0.01 }), m, [0, 0, 0]);
}

/**
 * A lock down the side of the face from the temple to `length` below the neck (as faceLocks lays
 * them, its own length), skinned head to chest; `beads` bone beads strung on its lower length.
 */
function lock(rig, m, sx, { length, width = 0.016, depth = 0.011, beads = 0 }, { F }) {
  const [, ny] = J(rig, "neck");
  const [, hy, hz] = J(rig, "head");
  const pts = [
    { p: [sx * 0.03, hy + 0.11, hz + 0.03], r: [width * 0.7, depth], w: { head: 1 } },
    { p: [sx * 0.055, hy + 0.086, hz + 0.04], r: [width * 0.95, depth], w: { head: 1 } },
    { p: [sx * 0.062, hy + 0.05, hz + 0.036], r: [width, depth], w: { head: 1 } },
    { p: [sx * 0.062, hy + 0.01, hz + 0.03], r: [width, depth], w: { head: 0.6, chest: 0.4 } },
    { p: [sx * 0.064, ny - 0.005, 0.044], r: [width * 0.95, depth * 0.9], w: { head: 0.15, chest: 0.85 } },
    { p: [sx * 0.068, ny - length, 0.064], r: [width * 0.45, depth * 0.45], w: { chest: 1 } },
  ];
  skinTube(rig, pts, m, { segs: 10, steps: 4, ground: false, uv: 4 });
  if (!beads) return;
  const curve = new THREE.CatmullRomCurve3(pts.slice(2).map((c) => new THREE.Vector3(...c.p)));
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < beads; i++) {
    const u = Math.min(0.97, 0.45 + (0.45 * i) / Math.max(1, beads - 1));
    const p = curve.getPointAt(u);
    const g = new THREE.CylinderGeometry(width * 0.95 * rig.H, width * 0.95 * rig.H, 0.011 * rig.H, 10);
    attach(rig, p.y > ny + 0.01 ? "head" : "chest", g, F.bone, [p.x, p.y, p.z]).quaternion.setFromUnitVectors(up, curve.getTangentAt(u));
  }
}

/** A plaited circlet round the head over the hairline, `front` and `back` its heights over the head joint, laid on a scalp of `vol`. */
function crownBraid(rig, m, { r, links, front, back, vol }) {
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  const cy = hy + 0.058;
  const rad = [0.99 * vol * R, 1.08 * vol * R, 1.06 * vol * R];
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const fz = Math.cos(a);
    const y = hy + (front + back) / 2 + ((front - back) / 2) * fz;
    const e = Math.sqrt(Math.max(0.05, 1 - ((y - cy) / rad[1]) ** 2));
    pts.push([Math.sin(a) * (rad[0] * e + r * 0.6), y, hz - 0.004 + fz * (rad[2] * e + r * 0.6)]);
  }
  linkPlait(rig, "head", m, pts, { r, links });
}

/** A short plaited tail from the back of the crown (the Dusk Elf's braided crown, his). */
function tail(rig, m, { r, length }) {
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  const pts = [
    [0, hy + 0.04, hz - R * 1.02],
    [0, hy, hz - R * 1.1],
    [0, hy - 0.06, hz - R * 1.05],
  ];
  linkPlait(rig, "head", m, pts.slice(0, length > 0.08 ? 3 : 2), { r, links: 6 });
}

/** A gathered knot at the back of the crown, `at` over the head joint and `size` headR, held by a brass clasp bar. */
function knot(rig, m, { at, size }, { M }) {
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  const H = rig.H;
  const z = hz - R;
  attach(rig, "head", ellipsoid(R * size * H, R * size * 0.75 * H, R * size * 0.7 * H, 12), m, [0, hy + at, z]);
  attach(rig, "head", new THREE.BoxGeometry(R * size * 2.3 * H, 0.008 * H, 0.008 * H), M.brass, [0, hy + at, z - R * size * 0.55]);
  for (const sx of SIDES) attach(rig, "head", ellipsoid(0.006 * H, 0.006 * H, 0.006 * H, 8), M.brass, [sx * R * size * 1.15, hy + at, z - R * size * 0.5]);
}

/**
 * One braid swept back from the hairline over the crown (so it reads from the front) to the nape
 * and down the back, laid on a scalp of `vol`; its links ride the head above the neck and the
 * chest below.
 */
function sweptBraid(rig, m, { r, length, vol }) {
  const [, ny] = J(rig, "neck");
  const [, hy, hz] = J(rig, "head");
  const R = rig.p.headR;
  const back = -(0.088 * rig.p.torsoD + 0.014);
  const cy = hy + 0.058;
  const cz = hz - 0.004;
  const ry = 1.06 * vol * R + r * 0.3;
  const rz = 1.05 * vol * R + r * 0.3;
  // over the skull from the hairline (phi from the top, + toward the face) to the nape
  const over = [0.5, 0.15, -0.3, -0.85, -1.4, -1.95].map((phi) => [0, cy + ry * Math.cos(phi), cz + rz * Math.sin(phi)]);
  const pts = [...over, [0, ny - 0.01, back * 0.95], [0, ny - length * 0.5, back - 0.004], [0, ny - length, back - 0.002]];
  linkPlait(rig, (p) => (p.y > ny + 0.02 ? "head" : "chest"), m, pts, { r, links: Math.round(18 + length * 60), swell: true });
}

/** Each part by name: `(rig, m, o, kit)`, `kit` the figure's `{ F, M }`. */
const PARTS = {
  cap: (rig, m, o) => hair(rig, m, o),
  scalp: (rig, m, o) => scalp(rig, m, o),
  fall: (rig, m, o) => hairFall(rig, m, o),
  faceLocks: (rig, m, o) => faceLocks(rig, m, o),
  beard: (rig, m, o) => shortBeard(rig, m, o),
  moustache: (rig, m, o) => moustache(rig, m, o),
  beardBraid: (rig, m, o) => beardBraid(rig, m, o),
  backPlait: (rig, m, o) => backPlait(rig, m, o),
  frontBraids: (rig, m, o) => frontBraids(rig, m, o),
  dreads: (rig, m, o) => dreads(rig, m, o),
  crest: (rig, m, o) => crest(rig, m, o),
  scalpLock: (rig, m, o, kit) => scalpLock(rig, m, o, kit),
  locks: (rig, m, o, kit) => SIDES.forEach((sx) => lock(rig, m, sx, o, kit)),
  crownBraid: (rig, m, o) => crownBraid(rig, m, o),
  tail: (rig, m, o) => tail(rig, m, o),
  knot: (rig, m, o, kit) => knot(rig, m, o, kit),
  sweptBraid: (rig, m, o) => sweptBraid(rig, m, o),
};

// --- the styles ----------------------------------------------------------------------------

// The Dusk Elf and Erfanthan scalp: a little finer than the Human's, the hairline drawn higher
// (`tip`), as their round drew it
const ELDER = { segs: [24, 12], tip: -0.5 };
// today's mercenary's hair and beard, and today's wizard's hair, fall and face locks (R41)
const TODAY_HIS = [["cap", { tail: true }], ["beard", { full: 0.8 }]];
const TODAY_HERS = [["cap", { long: true }], ["fall", { length: 0.3, width: 0.07, depth: 0.098, arc: 0.85 }], ["faceLocks", {}]];

/** Each race's hairstyles by slug, in the client's order, each its male and female form's parts. */
export const HAIRSTYLES = {
  human: {
    cropped: {
      male: [["scalp", { k: 0.985, crown: 0.4, tip: -0.36, fall: 0.34, open: 1.2 }], ["beard", { full: 1.7 }], ["moustache", { droop: 0.018 }]],
      female: [["scalp", { k: 0.98, crown: 0.42, tip: -0.14, fall: 0.36, open: 1.2 }]],
    },
    tied: {
      male: TODAY_HIS,
      female: [["cap", { tail: true }], ["frontBraids", { sides: [-1], length: 0.2, r: 0.017 }]],
    },
    long: {
      male: [["cap", { long: true }], ["fall", { length: 0.2, width: 0.07, depth: 0.096, arc: 0.9 }], ["beard", { full: 1.5 }], ["beardBraid", { length: 0.07, r: 0.014 }]],
      female: TODAY_HERS,
    },
  },
  orc: {
    scalp_lock: {
      male: [["scalpLock", { theta: 0, length: 0.22, r: 0.02, ring: true }]],
      female: [["scalpLock", { theta: 0.05, length: 0.3, r: 0.02, ring: true }]],
    },
    dreads: {
      male: [["scalp", { k: 1, crown: 0.4, tip: -0.28, fall: 0.4, open: 1.15 }], ["dreads", { count: 11, length: 0.13, r: 0.0105, spread: 1.7 }]],
      female: [["scalp", { k: 1, crown: 0.4, tip: -0.28, fall: 0.4, open: 1.15 }], ["dreads", { count: 13, length: 0.2, r: 0.01, spread: 1.8 }]],
    },
    spiked_crest: {
      male: [["crest", { from: -0.6, to: 1.5, height: 0.42, width: 0.12, spikes: true }]],
      female: [["crest", { from: -0.5, to: 1.4, height: 0.36, width: 0.12, spikes: true }], ["backPlait", { length: 0.18, r: 0.013 }]],
    },
  },
  dusk_elf: {
    long_straight: {
      male: [["scalp", { ...ELDER, k: 1, fall: 0.6 }], ["fall", { length: 0.24, width: 0.07, depth: 0.092, arc: 0.95 }]],
      female: [["scalp", { ...ELDER, k: 1.02, fall: 0.62 }], ["fall", { length: 0.34, width: 0.072, depth: 0.098, arc: 0.95 }], ["locks", { length: 0.075, width: 0.016, depth: 0.011 }]],
    },
    braided_crown: {
      // under a circlet the hairline sits lower and the scalp a little fuller
      male: [["scalp", { ...ELDER, k: 0.985, tip: -0.2, fall: 0.42 }], ["crownBraid", { r: 0.0085, links: 22, front: 0.1, back: 0.072, vol: 0.98 }], ["tail", { r: 0.012, length: 0.12 }]],
      female: [["scalp", { ...ELDER, k: 0.99, tip: -0.2, fall: 0.5 }], ["crownBraid", { r: 0.0095, links: 24, front: 0.102, back: 0.07, vol: 0.99 }], ["fall", { length: 0.16, width: 0.066, depth: 0.09, arc: 0.85 }]],
    },
    half_up: {
      male: [["scalp", { ...ELDER, k: 1, fall: 0.6 }], ["knot", { at: 0.088, size: 0.42 }], ["fall", { length: 0.2, width: 0.068, depth: 0.09, arc: 0.9 }]],
      female: [
        ["scalp", { ...ELDER, k: 1.02, fall: 0.62 }],
        ["knot", { at: 0.09, size: 0.48 }],
        ["fall", { length: 0.32, width: 0.07, depth: 0.096, arc: 0.95 }],
        ["locks", { length: 0.06, width: 0.014, depth: 0.01 }],
      ],
    },
  },
  erfanthan: {
    close_shorn: {
      // shorn: the cap hugs the skull, the hairline a touch higher
      male: [["scalp", { ...ELDER, k: 0.975, tip: -0.52, fall: 0.38 }]],
      female: [["scalp", { ...ELDER, k: 0.975, tip: -0.52, fall: 0.4 }]],
    },
    bone_beads: {
      male: [["scalp", { ...ELDER, k: 1, fall: 0.6 }], ["fall", { length: 0.22, width: 0.068, depth: 0.09, arc: 0.9 }], ["locks", { length: 0.05, beads: 2, width: 0.012 }]],
      female: [["scalp", { ...ELDER, k: 1.01, fall: 0.62 }], ["fall", { length: 0.32, width: 0.07, depth: 0.096, arc: 0.95 }], ["locks", { length: 0.09, beads: 3, width: 0.013 }]],
    },
    swept_braid: {
      // swept: the crown cut shorter and the hairline drawn up and back off the brow
      male: [["scalp", { ...ELDER, k: 0.97, crown: 0.36, tip: -0.55, open: 1.25, fall: 0.42 }], ["sweptBraid", { r: 0.014, length: 0.24, vol: 0.97 }]],
      female: [["scalp", { ...ELDER, k: 0.98, crown: 0.36, tip: -0.55, open: 1.25, fall: 0.45 }], ["sweptBraid", { r: 0.015, length: 0.34, vol: 0.98 }]],
    },
  },
};

/** The parts of `race`'s hairstyle `style` in its `gender` ("male" | "female") form. */
export function hairstyleParts(race, style, gender) {
  const styles = HAIRSTYLES[race];
  if (!styles) throw new Error(`hairstyles: no race "${race}" (one of ${Object.keys(HAIRSTYLES).join(", ")})`);
  const form = styles[style]?.[gender];
  if (!form) throw new Error(`hairstyles: ${race} has no ${gender} hairstyle "${style}" (one of ${Object.keys(styles).join(", ")})`);
  return form;
}

/** Builds `race`'s hairstyle `style` for `gender` on `rig` in the hair material `m`; `kit` is the figure's `{ F, M }`. */
export function hairstyle(rig, { race, style, gender }, m, kit) {
  for (const [part, o] of hairstyleParts(race, style, gender)) PARTS[part](rig, m, o, kit);
}
