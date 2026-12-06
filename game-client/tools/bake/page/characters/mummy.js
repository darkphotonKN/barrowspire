// The tombs' dead (FS-RSRDG §F R42, R43): the mummy, its gilded elite, and the mummy-king, built on
// the shared humanoid rig (ADR-0021) and held to the guideline's "Enemy design language": grave
// materials (old linen, tarnished gold), ember-red eyes as the one emissive, a silhouette that breaks
// the human line (hunched, the arms held out before it, linen ends trailing), readable wind-ups, no
// gore.
//
// The mummy is wrapped head to foot in linen bands gone the colour of old bone, darkest where the
// resins soaked it, a few loose ends trailing from its hips and wrists. It stands
// hunched, its arms reaching forward, its eyes two embers in the slit of its face's wrapping. It
// shambles, raises both hands high before it grasps and pulls, folds down into its wrappings when it
// dies, and `rise`s from its sarcophagus: lying, it sits up, draws its knees in, stands and steps out.
//
// The elite is the same build in gilded wrappings with a gold collar (variantTones.js `mummy_elite`,
// measured against the mummy by the variant rule). The mummy-king is the build at boss size in a gold
// death-mask, a striped headcloth, a broad gilded collar and a crook, with the mummy's clips and one
// of its own: `call`, its arms flung up and its head thrown back, held through the wake call's wind-up.

import * as THREE from "three";
import { materials } from "../materials.js";
import { mix, shade } from "../palette.js";
import { smoothstep } from "../noise.js";
import { attach, createRig, ellipsoid, jointAt as J } from "./rig.js";
import { mat, paint, pf, pn } from "./fabrics.js";
import { ANIMATIONS, add, idleCycle, pose, walkCycle } from "./clips.js";
import { bareFeet, legs, neck, torso } from "./anatomy.js";
import { arm, fadingEyes } from "./forlorn.js";
import { inHand } from "./gear.js";
import { FAMILY_BASE, toneOf, variantTones } from "./variantTones.js";

const P = pose;
const sides = [
  ["L", 1],
  ["R", -1],
];

/**
 * Its clips (FS-RSRDG §F R42, R43): the standard four, `rise` over the server's wake time (~1.2 s)
 * and, the king's alone, `call` held for the wake call's 1.0 s wind-up.
 */
export const MUMMY_ANIMATIONS = {
  ...ANIMATIONS,
  rise: { frames: 9, fps: 7.5, loop: false },
};
export const MUMMY_KING_ANIMATIONS = {
  ...MUMMY_ANIMATIONS,
  call: { frames: 6, fps: 6, loop: false },
};

/** The rig's height (a player stands about 2): the mummy at the fodder band's top, the king at boss size. */
const MUMMY_H = 2.0;
const KING_H = 3.9;

// --- linen and gold ----------------------------------------------------------------------------

/** The mummy's tones as baked, by key: its recipes are variantTones.js `FAMILY_BASE.mummy`, the elite's step 0. */
const TONE = Object.fromEntries(Object.entries(FAMILY_BASE.mummy).map(([k, r]) => [k, toneOf(mix, shade, r)]));
/** The king's regalia: tarnished gold, and the headcloth's faded stripes. */
const GOLD = mix("brassBright", "brass", 0.35);
const STRIPE_A = mix(mix("necrotic", "slate", 0.35), "vellumDark", 0.1);
const STRIPE_B = mix("brass", "vellumDark", 0.3);

/**
 * Linen bands wound round a limb (texture y runs along it): each band a little wider than the
 * next, laid at a slant, its edges dark where it overlaps the one under it, a coarse weave, stains
 * of resin and the grave in patches.
 */
function linenBands(tone, { seed = 301, stain = 0.5, tones } = {}) {
  return paint(
    (x, y) => {
      const u = (y + x * 0.35) / 9;
      const band = u - Math.floor(u);
      const edge = smoothstep(0.78, 0.98, band);
      const weave = 0.92 + 0.08 * ((x + y) % 3 === 0 ? 1 : 0) + 0.06 * pn(x, y, 1, 4, seed);
      const resin = stain * smoothstep(0.52, 0.78, pf(x, y, 32, seed + 1));
      let c = shade(tone, (0.84 + 0.18 * band - 0.32 * edge) * weave);
      c = mix(c, tones.resin, 0.55 * resin);
      return { c, h: 0.55 + 0.35 * band - 0.5 * edge + 0.08 * weave };
    },
    { strength: 1.4 },
  );
}

/** Old gold: a tarnished sheen, mottled darker in its hollows. */
function oldGold(tone, { seed = 331 } = {}) {
  return paint(
    (x, y) => {
      const m = pf(x, y, 16, seed);
      const tarnish = smoothstep(0.55, 0.8, pf(x, y, 32, seed + 1));
      return { c: mix(shade(tone, 0.85 + 0.3 * m), mix("barrowDeep", "brass", 0.4), 0.45 * tarnish), h: 0.5 + 0.2 * m };
    },
    { strength: 0.8 },
  );
}

/** A headcloth's stripes, running round the head (texture x across it). */
function stripes(a, b, { seed = 341 } = {}) {
  return paint(
    (x, y) => {
      const band = Math.floor(y / 8) % 2 === 0;
      const m = pf(x, y, 32, seed);
      return { c: shade(band ? a : b, 0.82 + 0.25 * m), h: band ? 0.6 : 0.4 };
    },
    { strength: 1 },
  );
}

const SETS = new Map();

/** The wrapped dead's materials in one set of tones, painted once per bake. */
function mummyFabrics(tones) {
  if (SETS.has(tones)) return SETS.get(tones);
  const D = THREE.DoubleSide;
  const set = {
    linen: mat(linenBands(tones.linen, { tones }), { rough: 0.95, normal: 1.1 }),
    linenDark: mat(linenBands(tones.wrapDark, { seed: 303, stain: 0.7, tones }), { rough: 0.95, normal: 1.1 }),
    trail: mat(linenBands(tones.linen, { seed: 305, stain: 0.35, tones }), { rough: 0.95, side: D }),
    gold: mat(oldGold(GOLD), { rough: 0.35, metal: 0.85, normal: 0.6 }),
    stripes: mat(stripes(STRIPE_A, STRIPE_B), { rough: 0.85, side: D }),
  };
  SETS.set(tones, set);
  return set;
}

// --- the build ---------------------------------------------------------------------------------

/**
 * The wrapped head: a skull bound round in linen, the bands crossing over the brow, a dark slit
 * across the eyes where the wrapping has parted, two embers in it. Returns the eye material.
 */
function wrappedHead(rig, F, eye) {
  const M = materials();
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  attach(rig, "head", ellipsoid(r * 1.0 * H, r * 1.12 * H, r * 1.06 * H, 20), F.linen, [0, hy + 0.054, hz - 0.004]);
  // the jaw's mass, bound under the chin
  attach(rig, "head", ellipsoid(r * 0.72 * H, r * 0.5 * H, r * 0.76 * H, 14), F.linen, [0, hy + 0.012, hz + r * 0.25]);
  // two bands crossing over the brow, standing proud
  for (const [, sx] of sides) attach(rig, "head", new THREE.TorusGeometry(r * 1.02 * H, r * 0.12 * H, 5, 20, Math.PI * 1.2), F.linenDark, [0, hy + 0.06, hz], { rx: Math.PI / 2 - 0.25, rz: sx * 0.5 + Math.PI * 0.4 });
  // the slit: a dark gap across the face, and the embers in it
  attach(rig, "head", ellipsoid(r * 0.66 * H, r * 0.14 * H, r * 0.2 * H, 14), M.black, [0, hy + 0.058, hz + r * 0.92]);
  for (const [, sx] of sides) attach(rig, "head", ellipsoid(r * 0.17 * H, r * 0.09 * H, r * 0.08 * H, 8), eye, [sx * r * 0.32, hy + 0.058, hz + r * 1.04], { noShadow: true });
}

/**
 * The trailing ends: linen strips come loose, hanging from the hips and the wrists, each a narrow
 * ribbon bent a little as it falls. Rigid on their bones, not on springs:
 * on springs they stood off the body like a board through the death and the rise, where the body
 * turns over.
 */
function trailingEnds(rig, F) {
  const H = rig.H;
  const [, hy] = J(rig, "hips");
  const td = rig.p.torsoD;
  const ribbon = (len, w, bend) => {
    const g = new THREE.PlaneGeometry(w * H, len * H, 1, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i) / (len * H);
      p.setZ(i, -bend * H * t * t);
    }
    g.translate(0, (-len / 2) * H, 0);
    g.computeVertexNormals();
    return g;
  };
  // off the hips, at the side and behind, where the bands have come undone
  attach(rig, "hips", ribbon(0.2, 0.03, 0.04), F.trail, [0.09, hy + 0.01, -0.02], { rz: 0.25 });
  attach(rig, "hips", ribbon(0.24, 0.034, 0.05), F.trail, [-0.04, hy + 0.02, -0.08 * td], { rz: -0.08 });
}

/** A broad collar of gold and stripes over the chest and shoulders: the elite's slim, the king's broad. */
function collar(rig, F, { broad }) {
  const H = rig.H;
  const [, ny] = J(rig, "neck");
  const r0 = 0.05;
  const r1 = broad ? 0.135 : 0.1;
  const h = broad ? 0.06 : 0.035;
  const outer = new THREE.CylinderGeometry(r0 * H, r1 * H, h * H, 24, 1, true);
  attach(rig, "chest", outer, F.gold, [0, ny - h / 2 - 0.004, 0.002], { sz: 0.82 * rig.p.torsoD });
  if (broad) {
    const inner = new THREE.CylinderGeometry((r0 + 0.006) * H, (r1 - 0.025) * H, h * 0.55 * H, 24, 1, true);
    attach(rig, "chest", inner, F.stripes, [0, ny - h * 0.3 - 0.002, 0.004], { sz: 0.84 * rig.p.torsoD });
  }
}

/**
 * The king's regalia on the wrapped head: a gold death-mask over the face with the embers showing
 * through its eyes, a striped headcloth over the crown falling in lappets to the collar, a rearing
 * serpent at its brow.
 */
function regalia(rig, F, eye) {
  const M = materials();
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  // the mask: the face's front half in gold, a calm brow and long eyes, the false beard
  const face = new THREE.SphereGeometry(r * 0.98 * H, 20, 14, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.12, Math.PI * 0.72);
  face.rotateY(Math.PI / 2);
  attach(rig, "head", face, F.gold, [0, hy + 0.05, hz + r * 0.14], { sy: 1.12 });
  for (const [, sx] of sides) {
    attach(rig, "head", ellipsoid(r * 0.24 * H, r * 0.1 * H, r * 0.06 * H, 10), M.black, [sx * r * 0.32, hy + 0.06, hz + r * 1.02], { rz: sx * 0.12 });
    attach(rig, "head", ellipsoid(r * 0.16 * H, r * 0.08 * H, r * 0.06 * H, 8), eye, [sx * r * 0.32, hy + 0.06, hz + r * 1.07], { noShadow: true });
  }
  attach(rig, "head", new THREE.CylinderGeometry(r * 0.16 * H, r * 0.1 * H, r * 0.8 * H, 8), F.stripes, [0, hy - 0.012, hz + r * 0.8], { rx: 0.3 });
  // the headcloth: a cap over the crown and the back of the head, and its two lappets
  const cap = new THREE.SphereGeometry(r * 1.22 * H, 20, 12, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.56);
  cap.rotateY(Math.PI / 2);
  attach(rig, "head", cap, F.stripes, [0, hy + 0.058, hz - r * 0.06], { sy: 1.05 });
  attach(rig, "head", new THREE.BoxGeometry(r * 1.9 * H, r * 1.5 * H, r * 0.5 * H), F.stripes, [0, hy - 0.02, hz - r * 0.9]);
  for (const [, sx] of sides) {
    const lappet = new THREE.BoxGeometry(r * 0.5 * H, r * 1.8 * H, r * 0.3 * H);
    const p = lappet.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setX(i, p.getX(i) + sx * r * 0.18 * H);
    lappet.computeVertexNormals();
    attach(rig, "head", lappet, F.stripes, [sx * r * 1.0, hy - 0.03, hz + r * 0.2], { rz: sx * 0.08 });
  }
  attach(rig, "head", new THREE.TorusGeometry(r * 1.06 * H, r * 0.1 * H, 5, 22, Math.PI), F.gold, [0, hy + 0.09, hz + r * 0.05], { rx: -0.2 });
  attach(rig, "head", new THREE.CylinderGeometry(r * 0.08 * H, r * 0.12 * H, r * 0.5 * H, 8), F.gold, [0, hy + 0.12, hz + r * 1.05], { rx: 0.25 });
}

/** The crook in the king's right hand: a gold-and-striped staff, its head bent over in a hook. */
function crook(rig, F) {
  const H = rig.H;
  const g = inHand(rig, "R");
  const len = 0.36;
  const at = (mesh, y, x = 0) => {
    mesh.position.set(x * H, y * H, 0);
    g.add(mesh);
  };
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.008 * H, 0.008 * H, len * H, 8), F.stripes), 0.1);
  at(new THREE.Mesh(new THREE.TorusGeometry(0.03 * H, 0.008 * H, 6, 14, Math.PI * 1.15), F.gold), 0.1 + len / 2, 0.03);
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.011 * H, 0.011 * H, 0.03 * H, 8), F.gold), 0);
}

/**
 * The wrapped dead on the shared rig, in `tones`: `rank` is "mummy", "elite" (a slim gold collar)
 * or "king" (the regalia, the crook and the call), the king at boss size.
 */
function wrappedDead(tones, rank) {
  const king = rank === "king";
  const F = mummyFabrics(tones);
  const rig = createRig(king ? KING_H : MUMMY_H, {
    hunch: 1,
    torsoW: 0.88,
    torsoD: 0.88,
    shoulderW: king ? 1.04 : 0.98,
    hipW: 0.9,
    headR: 0.058,
    limbR: 0.82,
    armR: 0.8,
  });
  rig.hooks = [];
  // hunched, the head thrust forward and a little to one side: never a player's upright stance
  rig.rest.hunch = [king ? 0.2 : 0.32, 0, 0.06];
  rig.rest.chest = [0.06, 0.04, 0.03];
  rig.rest.neck = [king ? 0.05 : 0.14, 0, 0.12];
  rig.rest.head = [-0.12, 0.08, -0.06];
  const eye = fadingEyes(rig);

  torso(rig, F.linen, { waist: 0.84 });
  neck(rig, F.linen, { w: 0.9 });
  for (const [s] of sides) arm(rig, s, F.linen, { r: 0.9 });
  for (const [s, sx] of sides) {
    // bound hands: a wrapped mitt with the fingers' shapes under the linen
    const [x, wy] = J(rig, `hand${s}`);
    attach(rig, `hand${s}`, ellipsoid(0.024 * rig.H, 0.04 * rig.H, 0.03 * rig.H, 12), F.linenDark, [x, wy - 0.035, 0.006]);
    attach(rig, `hand${s}`, ellipsoid(0.02 * rig.H, 0.03 * rig.H, 0.012 * rig.H, 8), F.linenDark, [x, wy - 0.07, 0.016], { rx: 0.4 });
    attach(rig, `hand${s}`, ellipsoid(0.008 * rig.H, 0.02 * rig.H, 0.009 * rig.H, 8), F.linenDark, [x - sx * 0.018, wy - 0.03, 0.022], { rz: sx * 0.5 });
  }
  legs(rig, F.linen, { r: 0.84 });
  bareFeet(rig, F.linenDark, { size: 0.92 });
  wrappedHead(rig, F, eye);
  trailingEnds(rig, F);
  // a loose end hanging from each forearm: a short rigid strip off the wrist, as the bands come undone
  for (const [s, sx] of sides) {
    const [x, fy] = J(rig, `foreArm${s}`);
    const [, wy] = J(rig, `hand${s}`);
    attach(rig, `foreArm${s}`, new THREE.PlaneGeometry(0.02 * rig.H, 0.12 * rig.H), F.trail, [x + sx * 0.03, (fy + wy) / 2 - 0.05, -0.01], { rz: sx * 0.15 });
  }
  if (rank !== "mummy") collar(rig, F, { broad: king });
  if (king) {
    regalia(rig, F, eye);
    crook(rig, F);
  }

  // the arms held out before it, the hands drooping; the king carries the crook against his chest
  const reach = {
    upperArmL: [-1.35, 0.05, 0.12],
    foreArmL: [-0.3, 0, 0],
    handL: [0.45, 0, 0.1],
    upperArmR: [-1.3, -0.05, -0.12],
    foreArmR: [-0.35, 0, 0],
    handR: [0.45, 0, -0.1],
  };
  const carry = king ? { ...reach, upperArmR: [-0.35, 0.3, -0.1], foreArmR: [-1.5, 0, 0], handR: [0, 0, 0] } : reach;
  const hold = pose(carry);
  const style = {
    speed: king ? 0.6 : 0.5,
    hold,
    // a slow shamble: short steps, the left foot dragged, the body rolling over each step
    walk: { stride: 0.5, knee: 0.7, arms: [0.08, 0.08], lean: 0.08, twist: 1.2 },
    walkExtra: (i) => {
      const ph = (i / 8) * Math.PI * 2;
      return pose(
        {
          footL: [i < 4 ? 0.45 : 0.05, 0, 0],
          hunch: [0.05 * Math.sin(ph * 2), 0, 0.07 * Math.sin(ph)],
          neck: [0.06 * Math.sin(ph * 2 + 1), 0, 0.08 * Math.sin(ph + 0.6)],
        },
        { rz: 0.04 * Math.sin(ph) },
      );
    },
    idle: { lean: 0.04 },
    idleExtra: (i, ph) =>
      pose({
        neck: [0.05 * Math.sin(ph), 0.1 * Math.sin(ph + 0.4), 0.06 * Math.sin(ph)],
        upperArmL: [0.06 * Math.sin(ph + 1.2), 0, 0],
        upperArmR: [0.06 * Math.sin(ph + 2), 0, 0],
        hunch: [0.025 * Math.sin(ph * 2), 0, 0],
      }),
    clips: {
      idle: (spec) => idleCycle(style, spec.frames),
      walk: () => walkCycle(style),
      attack: () => grasp(carry),
      death: () => foldDown(),
      rise: (spec) => rise(spec.frames, carry),
      ...(king ? { call: (spec) => call(spec.frames, carry) } : {}),
    },
  };
  return { rig, style };
}

/** The mummy (FS-RSRDG §F R42): wrapped linen the colour of old bone, at the fodder band's top. */
export const mummy = () => wrappedDead(TONE, "mummy");

/** The elite: the same build in gilded wrappings with a gold collar (variantTones.js `mummy_elite`). */
export const eliteMummy = () => wrappedDead({ ...TONE, ...variantTones(mix, shade, "mummy_elite") }, "elite");

/** The mummy-king (FS-RSRDG §F R43): the build at boss size in a gold death-mask, headcloth, collar and crook. */
export const mummyKing = () => wrappedDead(TONE, "king");

// --- clips -------------------------------------------------------------------------------------

/** A shuffling brace for the grasp: the left foot forward. */
const BRACE = pose({
  hips: [0, 0.15, 0],
  thighL: [-0.3, 0, 0.05],
  shinL: [0.3, 0, 0],
  thighR: [0.2, 0, -0.06],
  shinR: [0.28, 0, 0],
  footR: [-0.3, 0, 0],
});

/**
 * The grasp and pull: both hands raised high and wide over the head (the wind-up, about a third of
 * a second, held so it reads), then thrown forward and closed on the target, and hauled back to the
 * chest, and the reach recovered.
 */
function grasp(carry) {
  const up = (k) => ({
    upperArmL: [-1.2 - 1.4 * k, 0, 0.15 + 0.45 * k],
    upperArmR: [-1.2 - 1.4 * k, 0, -0.15 - 0.45 * k],
    foreArmL: [-0.3 - 0.3 * k, 0, 0],
    foreArmR: [-0.3 - 0.3 * k, 0, 0],
    handL: [0.3, 0, 0],
    handR: [0.3, 0, 0],
  });
  return [
    P({ ...carry, hunch: [0, 0, 0] }, {}, { eyes: 1 }),
    P({ ...up(0.6), hunch: [-0.15, 0, 0], neck: [-0.15, 0, 0] }, { z: -0.01 }, { eyes: 1 }),
    P({ ...up(1), hunch: [-0.25, 0, 0], neck: [-0.22, 0, 0] }, { z: -0.02 }, { eyes: 1 }),
    P({ ...up(1.02), hunch: [-0.26, 0, 0], neck: [-0.24, 0, 0] }, { z: -0.02 }, { eyes: 1 }),
    // thrown forward, the hands closing at the target's chest
    P({ upperArmL: [-1.45, 0, 0.05], upperArmR: [-1.45, 0, -0.05], foreArmL: [-0.1, 0, 0], foreArmR: [-0.1, 0, 0], handL: [-0.3, 0, 0], handR: [-0.3, 0, 0], hunch: [0.35, 0, 0], neck: [0.1, 0, 0] }, { z: 0.08 }, { eyes: 1 }),
    // hauled back, the elbows driving behind it
    P({ upperArmL: [-0.5, 0, 0.25], upperArmR: [-0.5, 0, -0.25], foreArmL: [-1.4, 0, 0], foreArmR: [-1.4, 0, 0], handL: [-0.3, 0, 0], handR: [-0.3, 0, 0], hunch: [0.1, 0, 0], neck: [-0.05, 0, 0] }, { z: 0.02 }, { eyes: 1 }),
    P({ ...carry, hunch: [0.05, 0, 0] }, {}, { eyes: 1 }),
  ].map((p) => add(BRACE, p));
}

/**
 * Death: the knees give and it folds down onto them, the arms dropping, then pitches forward and
 * collapses face down into a heap of its wrappings. The eyes go out by the last frame. No gore.
 */
function foldDown() {
  const limp = (k) => ({ upperArmL: [-1.0 + 0.8 * k, 0, 0.2], upperArmR: [-1.0 + 0.8 * k, 0, -0.2], foreArmL: [-0.4, 0, 0], foreArmR: [-0.4, 0, 0] });
  const kneel = (k) => ({ thighL: [-1.4 * k, 0, 0.08], thighR: [-1.3 * k, 0, -0.08], shinL: [2.2 * k, 0, 0], shinR: [2.1 * k, 0, 0], footL: [0.5 * k, 0, 0], footR: [0.5 * k, 0, 0] });
  return [
    P({ ...limp(0.2), hunch: [-0.2, 0, 0], neck: [-0.35, 0, 0], ...kneel(0.1) }, { z: -0.02 }, { eyes: 1 }),
    P({ ...limp(0.5), hunch: [0.1, 0, 0.05], neck: [0.15, 0, 0.1], ...kneel(0.45) }, { z: -0.04 }, { eyes: 0.85 }),
    P({ ...limp(0.8), spine: [0.25, 0, 0], hunch: [0.4, 0, 0.08], neck: [0.3, 0, 0.15], ...kneel(1) }, { z: -0.1 }, { eyes: 0.65 }),
    P({ ...limp(0.9), spine: [0.35, 0, 0], hunch: [0.5, 0, 0.1], neck: [0.35, 0, 0.2], ...kneel(1) }, { rx: 0.45, z: -0.08 }, { eyes: 0.45 }),
    P({ upperArmL: [-2.2, 0, 0.35], upperArmR: [-2.0, 0, -0.4], foreArmL: [-0.3, 0, 0], foreArmR: [-0.4, 0, 0], spine: [0.2, 0, 0], hunch: [0.3, 0, 0.1], neck: [0.1, 0.4, 0], ...kneel(0.6) }, { rx: 1.05, z: 0.05 }, { eyes: 0.25 }),
    P({ upperArmL: [-2.5, 0, 0.4], upperArmR: [-2.4, 0, -0.45], foreArmL: [-0.2, 0, 0], foreArmR: [-0.3, 0, 0], spine: [0.05, 0, 0], hunch: [0.1, 0, 0.05], neck: [-0.1, 0.6, 0], ...kneel(0.25) }, { rx: 1.45, z: 0.14 }, { eyes: 0.05 }),
    P({ upperArmL: [-2.55, 0, 0.42], upperArmR: [-2.45, 0, -0.45], foreArmL: [-0.2, 0, 0], foreArmR: [-0.3, 0, 0], spine: [0.02, 0, 0], hunch: [0.05, 0, 0.05], neck: [-0.12, 0.65, 0], ...kneel(0.2) }, { rx: 1.52, z: 0.16 }, { eyes: 0 }),
  ];
}

/**
 * The rise (FS-RSRDG §E R35): lying on its back as it lay in the sarcophagus, it sits up stiffly
 * from the waist, the arms coming up before it, draws its knees in under it, stands, and takes one
 * dragging step out, ending in its stance. The client plays it on the prop's point in place of the
 * fade.
 */
function rise(n, carry) {
  // keys over the clip's span: [t, pose]
  const lying = P({ upperArmL: [0.0, 0, 0.1], upperArmR: [0.0, 0, -0.1], foreArmL: [-0.2, 0, 0], foreArmR: [-0.2, 0, 0], hunch: [-0.3, 0, 0], neck: [-0.2, 0, 0], thighL: [0.0, 0, 0.03], thighR: [0.0, 0, -0.03] }, { rx: -1.5, z: 0.42 }, { eyes: 0.6 });
  const sitting = P({ upperArmL: [-1.3, 0, 0.12], upperArmR: [-1.3, 0, -0.12], foreArmL: [-0.2, 0, 0], foreArmR: [-0.2, 0, 0], hunch: [0.15, 0, 0], neck: [0.1, 0, 0], thighL: [-1.5, 0, 0.05], thighR: [-1.5, 0, -0.05], shinL: [0.1, 0, 0], shinR: [0.1, 0, 0], footL: [0.3, 0, 0], footR: [0.3, 0, 0] }, { z: -0.12 }, { eyes: 1 });
  const tucked = P({ upperArmL: [-1.2, 0, 0.15], upperArmR: [-1.2, 0, -0.15], foreArmL: [-0.3, 0, 0], foreArmR: [-0.3, 0, 0], spine: [0.3, 0, 0], hunch: [0.45, 0, 0], neck: [0.1, 0, 0], thighL: [-1.9, 0, 0.08], thighR: [-1.7, 0, -0.08], shinL: [2.3, 0, 0], shinR: [2.1, 0, 0], footL: [0.4, 0, 0], footR: [0.3, 0, 0] }, { z: -0.04 }, { eyes: 1 });
  const rising = P({ ...carry, spine: [0.15, 0, 0], hunch: [0.35, 0, 0], thighL: [-0.8, 0, 0.06], thighR: [-0.6, 0, -0.06], shinL: [1.1, 0, 0], shinR: [0.9, 0, 0], footL: [0.1, 0, 0] }, { z: 0 }, { eyes: 1 });
  const stepping = P({ ...carry, thighL: [-0.45, 0, 0.05], shinL: [0.4, 0, 0], thighR: [0.25, 0, -0.05], shinR: [0.2, 0, 0], footR: [0.35, 0, 0] }, { z: 0.02 }, { eyes: 1 });
  const standing = P({ ...carry }, { z: 0.05 }, { eyes: 1 });
  const keys = [
    [0, lying],
    [0.28, sitting],
    [0.5, tucked],
    [0.68, rising],
    [0.86, stepping],
    [1, standing],
  ];
  return Array.from({ length: n }, (_, i) => between(keys, i / (n - 1)));
}

/**
 * The call (FS-RSRDG §E R36): the king flings his arms up and wide, the crook raised high, and
 * throws his head back, and holds it through the wake call's 1.0 s wind-up, shaking with it.
 */
function call(n, carry) {
  const flung = (k, shake = 0) =>
    P(
      {
        upperArmL: [-1.15 - 1.75 * k, 0, 0.12 + 0.55 * k + shake],
        upperArmR: [-1.1 - 1.75 * k, 0, -0.12 - 0.55 * k - shake],
        foreArmL: [-0.3 + 0.15 * k, 0, 0],
        foreArmR: [-0.35 + 0.15 * k, 0, 0],
        hunch: [-0.32 * k, 0, 0],
        chest: [-0.15 * k, 0, 0],
        neck: [-0.45 * k, 0, 0],
        head: [-0.3 * k, 0, 0],
      },
      { z: -0.02 * k },
      { eyes: 1 },
    );
  const out = [add(P(carry), flung(0)), flung(0.7), flung(1)];
  for (let i = out.length; i < n; i++) out.push(flung(1, 0.05 * (i % 2 ? 1 : -1)));
  return out;
}

/** A pose between keys `[t, pose]` at `t`, each bone and body offset eased between the keys either side. */
function between(keys, t) {
  let k = 1;
  while (k < keys.length - 1 && keys[k][0] < t) k++;
  const [t0, a] = keys[k - 1];
  const [t1, b] = keys[k];
  const u = smoothstep(0, 1, (t - t0) / Math.max(1e-6, t1 - t0));
  const out = pose();
  for (const name of new Set([...Object.keys(a.b), ...Object.keys(b.b)])) {
    const x = a.b[name] ?? [0, 0, 0];
    const y = b.b[name] ?? [0, 0, 0];
    out.b[name] = x.map((v, i) => v + (y[i] - v) * u);
  }
  for (const name of new Set([...Object.keys(a.body), ...Object.keys(b.body)])) out.body[name] = (a.body[name] ?? 0) + ((b.body[name] ?? 0) - (a.body[name] ?? 0)) * u;
  out.fx = { eyes: (a.fx.eyes ?? 1) + ((b.fx.eyes ?? 1) - (a.fx.eyes ?? 1)) * u };
  return out;
}

