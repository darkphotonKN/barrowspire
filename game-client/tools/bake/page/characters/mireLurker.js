// The mire lurker (FS-T1V3G §C R30): the Forlorn Fen's elite, a bog-body, one of the old
// peat-kings from the kings' barrow, risen out of the mire it was sunk in. Built in code on the
// shared humanoid rig (ADR-0021), never sourced, inside the guideline's "Enemy design language":
// undead and barrow-born, grave materials from the cold end of BARROW, ember-red eyes the one
// emissive, a silhouette that breaks the human line, a readable wind-up, no gore.
//
// It is hunched and long-armed, its knuckles hanging past its knees, its head thrust forward low
// between high shoulders. Its skin is leathery and peat-black, pulled tight over ribs, cheekbones
// and knuckles, its hair gone the fox-red the bog dyes a buried head. Reeds wrap its hips and hang
// from its shoulders, mud drips from it in runnels, and a tarnished bronze circlet, green with
// verdigris, sits askew on its brow: the king it was.
//
// It lumbers slowly, rolling over each foot, a clump of weed dragging from its right claw. Its
// attack raises both arms high over its head and holds them there (the wind-up reads at 0.8 s,
// as the server's, §B R15), then brings them down in an overhead slam. It dies by buckling to its
// knees and sinking back into a spreading pool of mud, the eyes going out last.
//
// Brute tier (R27): it stands 1.3-1.5x a player, measured on its crown (manifest.test.ts ROSTER).

import * as THREE from "three";
import { materials } from "../materials.js";
import { mix, shade } from "../palette.js";
import { smoothstep } from "../noise.js";
import { attach, createRig, ellipsoid, jointAt as J } from "./rig.js";
import { mat, paint, pf, pn } from "./fabrics.js";
import { add, groundPose, idleCycle, pose, walkCycle } from "./clips.js";
import { bareFeet, legs, neck, skirt, skirtBones, torso } from "./anatomy.js";
import { arm, claw, fadingEyes } from "./forlorn.js";

const P = pose;
const sides = [
  ["L", 1],
  ["R", -1],
];

/**
 * Its clips: the four every roster sheet has (manifest.test.ts ROSTER), the walk slower than the
 * fodder's, the attack long enough that the slam lands at frame 8 of 10 fps, 0.8 s in (the
 * server's wind-up, FS-T1V3G §B R15), and the death slow, as it sinks.
 */
export const LURKER_ANIMATIONS = {
  idle: { frames: 6, fps: 4, loop: true },
  walk: { frames: 8, fps: 8, loop: true },
  attack: { frames: 12, fps: 10, loop: false },
  death: { frames: 8, fps: 7, loop: false },
};

/** The frame the slam lands on (0.8 s at the attack's 10 fps). */
export const SLAM_FRAME = 8;

// --- bog materials -------------------------------------------------------------------------

/** Tones, all mixed from BARROW tokens (ADR-0013). */
export const LURKER_TONE = {
  // peat-tanned skin: near-black brown with a leathery sheen, never the arcane token
  peat: mix(mix("barrowDeep", "pitch", 0.5), "barrowBrown", 0.18),
  // where it stretches tight over bone it pales toward old leather
  taut: mix("barrowBrown", "barrowDeep", 0.35),
  // wet peat mud, darker in its runnels
  mud: mix(mix("barrowBrown", "barrowDeep", 0.6), "slate", 0.15),
  // reeds and pond weed: a dead ochre-green, the weed darker
  reed: mix(mix("barrowBrown", "arcaneDeep", 0.35), "barrowDeep", 0.3),
  weed: mix("arcaneDeep", "pitch", 0.4),
  // the bog's fox-red, the colour peat dyes a buried head of hair
  hair: mix(mix("barrowBrown", "ember", 0.35), "barrowDeep", 0.3),
  // tarnished bronze gone green in patches
  bronze: mix("brass", "barrowDeep", 0.45),
  verdigris: mix("necrotic", "arcaneDeep", 0.4),
};

/** Leathery bog skin: tight, creased along the grain, glossed wet, mud caked in patches. */
function peatSkin(tones, seed = 211) {
  return paint(
    (x, y) => {
      const grain = pn(x, y, 1, 24, seed);
      const crease = 1 - smoothstep(0.0, 0.05, Math.abs(pf(x, y, 32, seed + 1) - 0.5));
      const taut = smoothstep(0.62, 0.82, pf(x, y, 16, seed + 2));
      const caked = smoothstep(0.64, 0.78, pf(x, y, 32, seed + 3));
      let c = shade(tones.peat, 0.82 + 0.25 * grain - 0.25 * crease);
      c = mix(c, tones.taut, 0.5 * taut);
      c = mix(c, shade(tones.mud, 0.8 + 0.3 * pn(x, y, 4, 4, seed + 4)), 0.7 * caked);
      return { c, h: 0.5 + 0.15 * grain - 0.35 * crease + 0.2 * taut + 0.25 * caked };
    },
    { strength: 1.8 },
  );
}

/** Reeds: long vertical stalks, light and dark, with dark weed tangled through them. */
function reedBundle(tones, seed = 221) {
  return paint(
    (x, y) => {
      const stalk = pn(x, y, 1, 32, seed);
      const tangle = smoothstep(0.6, 0.8, pf(x, y, 16, seed + 1));
      let c = shade(tones.reed, 0.6 + 0.6 * stalk);
      c = mix(c, shade(tones.weed, 0.8 + 0.3 * stalk), 0.6 * tangle);
      return { c, h: stalk * (1 - 0.4 * tangle) };
    },
    { strength: 1.5 },
  );
}

/** Wet mud: dark and glossy, lumped. */
function wetMud(tones, seed = 231) {
  return paint(
    (x, y) => {
      const lump = pf(x, y, 16, seed);
      return { c: shade(tones.mud, 0.7 + 0.35 * lump), h: lump };
    },
    { strength: 1.2 },
  );
}

/** Matted, bog-dyed hair. */
function mattedHair(tones, seed = 241) {
  return paint(
    (x, y) => {
      const s = pn(x, y, 1, 24, seed);
      return { c: shade(tones.hair, 0.6 + 0.55 * s), h: s };
    },
    { strength: 1.3 },
  );
}

/** Old bronze: dull metal, verdigris crusted in its pits. */
function tarnishedBronze(tones, seed = 251) {
  return paint(
    (x, y) => {
      const pit = smoothstep(0.55, 0.75, pf(x, y, 16, seed));
      const m = pf(x, y, 32, seed + 1);
      return { c: mix(shade(tones.bronze, 0.8 + 0.3 * m), tones.verdigris, 0.65 * pit), h: 0.5 + 0.2 * m - 0.3 * pit };
    },
    { strength: 1 },
  );
}

let SET = null;

/** The lurker's materials, painted once per bake (seeded, so a re-bake paints alike). */
function lurkerFabrics() {
  if (SET) return SET;
  const D = THREE.DoubleSide;
  const T = LURKER_TONE;
  SET = {
    peat: mat(peatSkin(T), { rough: 0.55, normal: 1.2 }),
    reed: mat(reedBundle(T), { rough: 0.95, side: D }),
    mud: mat(wetMud(T), { rough: 0.35, normal: 0.8 }),
    hair: mat(mattedHair(T), { rough: 0.9, side: D }),
    bronze: mat(tarnishedBronze(T), { rough: 0.5, metal: 0.55 }),
  };
  return SET;
}

// --- the body ------------------------------------------------------------------------------

/**
 * The bog-king's head: a leathery skull, sunken cheeks, lips shrunk back off the teeth, ember eyes
 * deep in the sockets, a hank of fox-red hair, and the bronze circlet sunk askew on the brow.
 */
function bogHead(rig, F, eye) {
  const M = materials();
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  // the skull, the skin tight over it, a little long
  attach(rig, "head", ellipsoid(r * 0.92 * H, r * 1.02 * H, r * 1.08 * H, 20), F.peat, [0, hy + 0.056, hz - 0.006]);
  // brow ridge and the cheekbones standing out over hollows
  attach(rig, "head", ellipsoid(r * 0.88 * H, r * 0.26 * H, r * 0.38 * H, 14), F.peat, [0, hy + 0.068, hz + r * 0.74]);
  for (const [, sx] of sides) {
    attach(rig, "head", ellipsoid(r * 0.22 * H, r * 0.16 * H, r * 0.2 * H, 10), F.peat, [sx * r * 0.56, hy + 0.034, hz + r * 0.7]);
    attach(rig, "head", ellipsoid(r * 0.28 * H, r * 0.26 * H, r * 0.2 * H, 10), M.black, [sx * r * 0.36, hy + 0.052, hz + r * 0.82]);
    attach(rig, "head", ellipsoid(r * 0.17 * H, r * 0.14 * H, r * 0.08 * H, 8), eye, [sx * r * 0.36, hy + 0.052, hz + r * 0.94], { noShadow: true });
  }
  // the nose shrunk flat to the face
  attach(rig, "head", ellipsoid(r * 0.16 * H, r * 0.22 * H, r * 0.14 * H, 8), F.peat, [0, hy + 0.036, hz + r * 0.94]);
  // the jaw, the lips gone, the teeth bared in a dark mouth
  const [, jy, jz] = J(rig, "jaw");
  attach(rig, "jaw", ellipsoid(r * 0.68 * H, r * 0.3 * H, r * 0.7 * H, 12), F.peat, [0, jy - 0.016, jz + 0.012]);
  attach(rig, "jaw", ellipsoid(r * 0.46 * H, r * 0.18 * H, r * 0.4 * H, 10), M.black, [0, jy - 0.004, jz + 0.026]);
  for (let i = 0; i < 5; i++)
    attach(rig, "jaw", new THREE.ConeGeometry(r * 0.06 * H, r * 0.16 * H, 5), M.bone, [(i - 2) * r * 0.16, jy + 0.002, jz + r * 0.64], { rx: -0.1 });
  for (let i = 0; i < 5; i++)
    attach(rig, "head", new THREE.ConeGeometry(r * 0.06 * H, r * 0.15 * H, 5), M.bone, [(i - 2) * r * 0.16, hy + 0.02, hz + r * 0.86], { rx: Math.PI + 0.1 });
  // matted hair, plastered back and hanging behind
  attach(rig, "head", ellipsoid(r * 0.9 * H, r * 0.5 * H, r * 0.7 * H, 16), F.hair, [0, hy + 0.066, hz - r * 0.42]);
  for (const [x, z, len] of [
    [-0.6, -0.7, 0.15],
    [0.1, -0.95, 0.18],
    [0.65, -0.6, 0.13],
    [-0.3, -0.85, 0.16],
  ]) {
    const hank = new THREE.CylinderGeometry(0.008 * H, 0.016 * H, len * H, 6);
    attach(rig, "head", hank, F.hair, [x * r, hy + 0.06 - len * 0.42, hz + z * r], { rx: z * 0.25, rz: x * 0.2 });
  }
  // the circlet: a bronze band with a row of points, slipped down over one brow, tilted
  const ring = new THREE.TorusGeometry(r * 1.0 * H, r * 0.055 * H, 6, 24);
  const circlet = attach(rig, "head", ring, F.bronze, [r * 0.05, hy + 0.072, hz + r * 0.06], { rx: Math.PI / 2 + 0.28, rz: 0.22 });
  for (let i = 0; i < 7; i++) {
    const a = Math.PI / 2 + ((i - 3) / 3) * 1.25;
    const point = new THREE.ConeGeometry(r * 0.07 * H, r * 0.24 * H, 4);
    const m = new THREE.Mesh(point, F.bronze);
    // round the front of the ring, standing up off it (the ring's local -z is up)
    m.position.set(Math.cos(a) * r * 1.0 * H, Math.sin(a) * r * 1.0 * H, -r * 0.12 * H);
    m.rotation.x = -Math.PI / 2;
    circlet.add(m);
  }
}

/** Reeds hanging from its shoulders and back, and caught on its arms: rigid stalks on their bones. */
function reeds(rig, F) {
  const H = rig.H;
  const [, cy] = J(rig, "chest");
  const [, ny] = J(rig, "neck");
  const stalk = (bone, at, len, o = {}) =>
    attach(rig, bone, new THREE.CylinderGeometry(0.004 * H, 0.008 * H, len * H, 5), o.weed ? F.mud : F.reed, [at[0], at[1] - len * 0.45, at[2]], o);
  // over the shoulders, down the front and the back
  for (const [, sx] of sides)
    for (let i = 0; i < 3; i++) {
      const x = sx * (0.06 + i * 0.018);
      stalk("chest", [x, ny - 0.03, 0.066 - i * 0.004], 0.09 + 0.02 * i, { rz: sx * 0.05, rx: -0.12 });
      stalk("chest", [x, ny - 0.03, -0.074 + i * 0.004], 0.12 + 0.02 * i, { rz: sx * 0.05, rx: 0.15 });
    }
  // a knot of weed at the breastbone
  attach(rig, "chest", ellipsoid(0.02 * H, 0.026 * H, 0.012 * H, 10), F.mud, [0.01, cy + 0.03, 0.084]);
  // caught round the upper arms
  for (const [s, sx] of sides) {
    const [x, uy] = J(rig, `upperArm${s}`);
    for (let i = 0; i < 3; i++) stalk(`upperArm${s}`, [x + sx * 0.03, uy - 0.04 - i * 0.01, (i - 1) * 0.02], 0.12, { rz: sx * 0.1 });
  }
}

/** Mud dripping off it: runnels down the chest and arms, a drip hanging from each elbow. */
function mudRunnels(rig, F) {
  const H = rig.H;
  const [, cy] = J(rig, "chest");
  const [, sy] = J(rig, "spine");
  for (const [x, y, z, len] of [
    [0.04, cy + 0.04, 0.085, 0.07],
    [-0.05, cy + 0.02, 0.083, 0.09],
    [0.0, sy + 0.02, 0.078, 0.06],
    [-0.07, cy + 0.0, -0.08, 0.08],
  ])
    attach(rig, "chest", ellipsoid(0.01 * H, len * 0.5 * H, 0.008 * H, 8), F.mud, [x, y, z]);
  for (const [s, sx] of sides) {
    const [x, fy] = J(rig, `foreArm${s}`);
    attach(rig, `foreArm${s}`, ellipsoid(0.008 * H, 0.03 * H, 0.008 * H, 8), F.mud, [x + sx * 0.005, fy - 0.02, -0.03]);
  }
}

/** A clump of weed dragging from the right claw: stalks trailing down and back off the hand. */
function draggedWeed(rig, F) {
  const H = rig.H;
  const [x, wy] = J(rig, "handR");
  for (let i = 0; i < 6; i++) {
    const len = 0.1 + 0.025 * (i % 3);
    const geo = new THREE.CylinderGeometry(0.003 * H, 0.007 * H, len * H, 5);
    attach(rig, "handR", geo, i % 2 ? F.reed : F.mud, [x + (i - 2.5) * 0.008, wy - 0.07 - len * 0.45, -0.01 - i * 0.004], { rx: -0.25 - 0.05 * i, rz: (i - 2.5) * 0.06 });
  }
}

/** The pool of mud it sinks into as it dies, flat on the ground, unseen until then (`fx.mud`). */
function mudPool(rig, F) {
  const H = rig.H;
  const geo = new THREE.CircleGeometry(0.3 * H, 24);
  geo.rotateX(-Math.PI / 2);
  const pool = new THREE.Mesh(geo, F.mud);
  pool.position.y = 0.002 * H;
  pool.userData.noShadow = true;
  pool.visible = false;
  // a ring of reeds left standing in it, tipping outward
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const len = 0.08 + 0.03 * (i % 3);
    const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.003 * H, 0.007 * H, len * H, 5), F.reed);
    reed.position.set(Math.cos(a) * 0.22 * H, len * 0.45 * H, Math.sin(a) * 0.22 * H);
    reed.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    pool.add(reed);
  }
  rig.root.add(pool);
  return pool;
}

export function mireLurker() {
  const M = materials();
  const F = lurkerFabrics();
  const rig = createRig(2.9, {
    hunch: 1,
    jaw: true,
    hipY: 0.5,
    thigh: 0.22,
    shin: 0.22,
    torsoW: 0.92,
    torsoD: 0.84,
    shoulderW: 1.22,
    hipW: 0.86,
    neck: 0.11,
    limbR: 0.7,
    armR: 0.72,
    // long arms: the knuckles hang past the knees
    upperArm: 0.215,
    foreArm: 0.2,
    headR: 0.055,
  });
  rig.hooks = [];
  // hunched, the head thrust forward and low between high shoulders, the arms hanging out wide
  rig.rest.hunch = [0.72, 0, 0];
  rig.rest.chest = [0.12, 0, 0];
  rig.rest.neck = [-0.62, 0, 0];
  rig.rest.head = [-0.12, 0, 0];
  rig.rest.jaw = [0.18, 0, 0];
  rig.rest.clavicleL = [0, 0, -0.12];
  rig.rest.clavicleR = [0, 0, 0.12];
  rig.rest.upperArmL = [0, 0, 0.2];
  rig.rest.upperArmR = [0, 0, -0.2];
  skirtBones(rig, { stiffness: 50, drag: 0.25 });
  const [, hy] = J(rig, "hips");
  const eye = fadingEyes(rig);
  const wrap = {
    top: hy + 0.03,
    bottom: hy - 0.14,
    rTop: [0.1, 0.085],
    rBottom: [0.12, 0.105],
    legFollow: 0.6,
    panels: true,
    panelWeight: 0.45,
    ragged: { teeth: 19, depth: 0.09, seed: 61 },
    segs: 32,
  };

  torso(rig, F.peat, { ribs: true, waist: 0.8, hump: 0.016 });
  neck(rig, F.peat, { w: 0.9 });
  for (const [s] of sides) arm(rig, s, F.peat, { r: 0.9, bulk: 1.05, fore: 1.05 });
  claw(rig, "L", F.peat, { size: 1.45, reach: 1.25, nail: M.bone });
  claw(rig, "R", F.peat, { size: 1.45, reach: 1.25, nail: M.bone });
  legs(rig, F.peat, { r: 0.92, under: wrap });
  bareFeet(rig, F.peat, { size: 1.25, claws: M.bone });
  bogHead(rig, F, eye);
  reeds(rig, F);
  mudRunnels(rig, F);
  draggedWeed(rig, F);
  // the reeds bound round its hips, ragged to the knee
  skirt(rig, F.reed, wrap);
  const pool = mudPool(rig, F);
  // it sinks as it dies: squashed down into the mud (`fx.sink`) as the pool spreads round it (`fx.mud`)
  rig.hooks.push((r, p) => {
    const sink = p.fx.sink ?? 0;
    const spread = p.fx.mud ?? 0;
    r.body.scale.set(1 + 0.12 * sink, 1 - 0.62 * sink, 1 + 0.12 * sink);
    groundPose(r);
    r.body.position.y -= 0.025 * sink * r.H;
    pool.visible = spread > 0;
    pool.scale.setScalar(0.35 + 0.65 * spread);
    r.root.updateMatrixWorld(true);
  });

  const hold = pose({
    // the long arms hanging forward and out, the claws below the knees
    upperArmL: [-0.55, 0, 0.12],
    foreArmL: [-0.3, 0, 0],
    handL: [0.25, 0, 0.1],
    upperArmR: [-0.6, 0, -0.12],
    foreArmR: [-0.25, 0, 0],
    handR: [0.3, 0, -0.1],
  });
  const style = {
    speed: 0.45,
    hold,
    // a slow lumber: short heavy steps, the body rolling over each foot, the arms swinging long
    walk: { stride: 0.58, knee: 0.75, arms: [0.45, 0.35], lean: 0.1, twist: 1.7 },
    walkExtra: (i) => {
      const ph = (i / 8) * Math.PI * 2;
      return pose(
        {
          hunch: [0.04 * Math.cos(ph * 2), 0, 0.05 * Math.sin(ph)],
          neck: [0.05 * Math.cos(ph * 2 + 0.5), 0.06 * Math.sin(ph), 0],
          // the weed-dragging arm trails behind the swing
          upperArmR: [0.12, 0, 0],
        },
        { rz: 0.06 * Math.sin(ph), y: -0.014 * Math.abs(Math.cos(ph)) },
      );
    },
    idle: { lean: 0.05 },
    idleExtra: (i, ph) =>
      pose(
        {
          neck: [0.05 * Math.sin(ph), 0.14 * Math.sin(ph + 0.5), 0],
          hunch: [0.03 * Math.sin(ph), 0, 0],
          upperArmL: [0.06 * Math.sin(ph + 1), 0, 0],
          upperArmR: [0.06 * Math.sin(ph + 2), 0, 0],
        },
        {},
        { jaw: 0.12 + 0.1 * Math.sin(ph) },
      ),
    clips: {
      idle: (spec) => idleCycle(style, spec.frames),
      walk: () => walkCycle(style),
      attack: () => overheadSlam(),
      death: () => sinkingDeath(),
    },
  };
  return { rig, style };
}

/** Its feet set wide for the slam, the knees bent under the weight. */
const PLANT = pose({
  hips: [0, 0.1, 0],
  thighL: [-0.25, 0, 0.1],
  shinL: [0.3, 0, 0],
  thighR: [0.15, 0, -0.1],
  shinR: [0.3, 0, 0],
  footR: [-0.3, 0, 0],
});

/** Both arms at `k` of the way up over the head (0 hanging, 1 raised high), the body rearing under them. */
const raised = (k, tremble = 0) => ({
  upperArmL: [-0.6 - 2.3 * k, 0.1 * k, 0.12 + 0.18 * k + tremble],
  upperArmR: [-0.6 - 2.3 * k, -0.1 * k, -0.12 - 0.18 * k - tremble],
  foreArmL: [-0.3 - 0.45 * k, 0, 0],
  foreArmR: [-0.3 - 0.45 * k, 0, 0],
  handL: [0.25 + 0.2 * k, 0, 0],
  handR: [0.25 + 0.2 * k, 0, 0],
  hunch: [-0.42 * k, 0, 0],
  chest: [-0.18 * k, 0, 0],
  neck: [-0.15 * k, 0, 0],
});

/**
 * The slam (R30): both arms hauled up high over the head as it rears (keys 0-3), held there with
 * a tremor (keys 4-7, the wind-up, so the blow lands at {@link SLAM_FRAME}, 0.8 s in), then brought
 * down together in front as the body pitches after them (key 8), the claws to the ground (key 9),
 * and back up to its crouch (keys 10-11).
 */
function overheadSlam() {
  const down = {
    upperArmL: [-1.15, 0, 0.12],
    upperArmR: [-1.15, 0, -0.12],
    foreArmL: [-0.05, 0, 0],
    foreArmR: [-0.05, 0, 0],
    handL: [-0.25, 0, 0],
    handR: [-0.25, 0, 0],
  };
  return [
    P(raised(0.15), {}, { jaw: 0.2, eyes: 1 }),
    P(raised(0.5), { z: -0.01 }, { jaw: 0.5, eyes: 1 }),
    P(raised(0.85), { z: -0.02 }, { jaw: 0.8, eyes: 1 }),
    P(raised(1), { z: -0.03 }, { jaw: 1, eyes: 1 }),
    P(raised(1, 0.03), { z: -0.03 }, { jaw: 1, eyes: 1 }),
    P(raised(1.02, -0.02), { z: -0.03 }, { jaw: 1, eyes: 1 }),
    P(raised(1, 0.02), { z: -0.03 }, { jaw: 1, eyes: 1 }),
    P(raised(1.03, 0), { z: -0.035 }, { jaw: 1, eyes: 1 }),
    // the slam
    P({ ...down, hunch: [0.45, 0, 0], chest: [0.22, 0, 0], neck: [0.1, 0, 0], spine: [0.12, 0, 0] }, { z: 0.07 }, { jaw: 0.9, eyes: 1 }),
    P({ ...down, upperArmL: [-0.8, 0, 0.18], upperArmR: [-0.8, 0, -0.18], hunch: [0.55, 0, 0], chest: [0.26, 0, 0], neck: [0.05, 0, 0], spine: [0.16, 0, 0] }, { z: 0.08 }, { jaw: 0.6, eyes: 1 }),
    P({ upperArmL: [-0.5, 0, 0.1], upperArmR: [-0.5, 0, -0.1], foreArmL: [-0.25, 0, 0], foreArmR: [-0.25, 0, 0], hunch: [0.25, 0, 0], chest: [0.1, 0, 0] }, { z: 0.04 }, { jaw: 0.35, eyes: 1 }),
    P({ upperArmL: [-0.1, 0, 0], upperArmR: [-0.1, 0, 0], hunch: [0.05, 0, 0] }, { z: 0.01 }, { jaw: 0.2, eyes: 1 }),
  ].map((p) => add(PLANT, p));
}

/**
 * Death (R30): it rears with its head thrown back, its knees give and it drops onto them, slumps
 * forward with its arms limp in front, and sinks back into the mud as the pool spreads round it,
 * until only a low mound of mud and reeds is left. The eyes go out by the last frame.
 */
function sinkingDeath() {
  const limp = { upperArmL: [-0.5, 0, 0.3], upperArmR: [-0.5, 0, -0.3], foreArmL: [-0.4, 0, 0], foreArmR: [-0.4, 0, 0] };
  const knelt = { thighL: [-1.45, 0, 0.12], thighR: [-1.35, 0, -0.12], shinL: [2.4, 0, 0], shinR: [2.3, 0, 0], footL: [0.6, 0, 0], footR: [0.6, 0, 0] };
  const slumped = { ...knelt, spine: [0.25, 0, 0], hunch: [0.45, 0, 0], neck: [0.35, 0, 0], upperArmL: [-0.9, 0, 0.25], upperArmR: [-0.9, 0, -0.25], foreArmL: [-0.2, 0, 0], foreArmR: [-0.2, 0, 0] };
  return [
    P({ ...limp, hunch: [-0.35, 0, 0], neck: [-0.4, 0, 0], head: [-0.25, 0, 0], upperArmL: [-1.2, 0, 0.5], upperArmR: [-1.2, 0, -0.5] }, { z: -0.03 }, { jaw: 1, eyes: 1 }),
    P({ ...limp, hunch: [-0.1, 0, 0], neck: [-0.1, 0, 0], thighL: [-0.7, 0, 0.1], thighR: [-0.6, 0, -0.1], shinL: [1.2, 0, 0], shinR: [1.1, 0, 0], footL: [-0.4, 0, 0], footR: [-0.4, 0, 0] }, { z: -0.04 }, { jaw: 0.8, eyes: 0.9 }),
    P({ ...limp, ...knelt, hunch: [0.2, 0, 0], neck: [0.1, 0, 0] }, { z: -0.08 }, { jaw: 0.6, eyes: 0.8, mud: 0.15 }),
    P({ ...slumped }, { z: -0.06 }, { jaw: 0.5, eyes: 0.65, mud: 0.35, sink: 0.1 }),
    P({ ...slumped }, { z: -0.05 }, { jaw: 0.5, eyes: 0.5, mud: 0.6, sink: 0.35 }),
    P({ ...slumped, neck: [0.45, 0, 0] }, { z: -0.04 }, { jaw: 0.5, eyes: 0.3, mud: 0.8, sink: 0.6 }),
    P({ ...slumped, neck: [0.5, 0, 0] }, { z: -0.03 }, { jaw: 0.5, eyes: 0.1, mud: 0.95, sink: 0.82 }),
    P({ ...slumped, neck: [0.5, 0, 0] }, { z: -0.03 }, { jaw: 0.5, eyes: 0, mud: 1, sink: 0.9 }),
  ];
}
