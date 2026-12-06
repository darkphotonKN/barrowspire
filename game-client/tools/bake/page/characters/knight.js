// Castle Varnhold's undead knights (FS-94CK3 §G R37, §H R45, D10, D12): a new builder on the shared
// humanoid rig (ADR-0021), built in code, never sourced. The kingdom's knights, dead at their posts
// and still holding them: upright and soldierly, never a shambling corpse. A skull with ember eyes
// looks out of an open-faced great helm over a mail coif; rust-pitted plate (a cuirass, pauldrons,
// vambraces, cuisses, greaves and knee cops, from the warrior kit's pieces: gear.js `spaulder`,
// `limbGuard`, `kneeCop`) over dark mail; a tattered tabard in Varnhold's faded colours, an oxblood
// field with a pale tower; an arming sword in the right hand and a heater shield on the left arm.
//
// Its clips: idle, upright, shield up, still; walk, a measured march; attack, a chop over the
// shield (the knight's own cut, clips.js `slash`, the shield held up throughout); death, to its
// knees and then down, the eyes going out.
//
// Three tiers on one builder (KNIGHT_TIERS): the knight; its elite in blackened steel with a tall
// crest, a torn half-cape and brighter eyes; and Sir Corvane the Oathbound, the knight-lord, at boss
// tier (about 2x), a crown of iron spikes round his helm, a long tattered cape and a broadsword, his
// cut swept wide, and a `charge` clip (shield lowered, a driving rush) only he has.

import * as THREE from "three";
import { materials, mkCanvas } from "../materials.js";
import { cssRgb, mix, shade } from "../palette.js";
import { attach, createRig, ellipsoid, jointAt as J } from "./rig.js";
import { arms, boots, cloak, cloakBones, coif, hands, legs, neck, overTorso, skirt, skirtBones, torso } from "./anatomy.js";
import { ANIMATIONS, ATTACKS, RUN_ANIMATIONS, add, pose, runCycle } from "./clips.js";
import { fabrics, mat, paint, pf, pn } from "./fabrics.js";
import { extrude, inHand, kneeCop, limbGuard, longsword, spaulder } from "./gear.js";

const sides = [
  ["L", 1],
  ["R", -1],
];

/**
 * The tiers (R37, R45): the rig's height (H, world units; a player is 2.0), the plate's finish,
 * the eyes' brightness, and what each adds. The lord is the knight at boss tier, about 2x.
 */
export const KNIGHT_TIERS = {
  base: { H: 2.1, plate: "rust", eyes: 1, crest: false, cape: null, crown: false, sword: "arming" },
  elite: { H: 2.12, plate: "black", eyes: 1.8, crest: true, cape: "half", crown: false, sword: "arming" },
  lord: { H: 4.1, plate: "black", eyes: 2.0, crest: false, cape: "long", crown: true, sword: "broad" },
};

/**
 * The knight-lord's clips (R45): the knight's four and the `charge`, a driving rush looping while
 * his action is the charge (the wind-up and the rush), at a run's pace and cloth.
 */
export const KNIGHT_LORD_ANIMATIONS = { ...ANIMATIONS, charge: { ...RUN_ANIMATIONS.run, frames: 8, fps: 12, loop: true, speed: 2.5 } };

// --- materials --------------------------------------------------------------------------------

/** Varnhold's colours, faded (R37): the oxblood field gone dull, the tower a pale grey. */
const FIELD = mix(mix("oxblood", "barrowDeep", 0.35), "slate", 0.15);
const TOWER = mix("vellumDark", "slateLight", 0.35);
const BLACK_STEEL = mix("pitch", "slate", 0.3);
const RUST_STEEL = mix("slate", "slateLight", 0.55);
const RUST = mix(mix("ember", "barrowDeep", 0.55), "slate", 0.2);

let SET = null;

/** The knights' own materials over the character set (fabrics.js), painted once per bake. */
function knightFabrics() {
  if (SET) return SET;
  const F = fabrics();
  const D = THREE.DoubleSide;
  // the tabard: faded wool, stained and holed toward its hem
  const tabard = paint(
    (x, y) => {
      const weave = 0.5 + 0.25 * Math.sin((x * Math.PI) / 2) * Math.sin((y * Math.PI) / 2);
      const stain = pf(x, y, 32, 911);
      const m = pn(x, y, 1, 12, 913);
      return { c: shade(mix(FIELD, "barrowDeep", 0.4 * stain), 0.78 + 0.22 * weave + 0.08 * m), h: weave };
    },
    { strength: 1.1 },
  );
  // blackened steel: dark, a dull sheen, pitted
  const black = paint(
    (x, y) => {
      const m = pf(x, y, 16, 921);
      const pit = pf(x, y, 4, 923) > 0.72 ? 0.7 : 1;
      return { c: shade(BLACK_STEEL, (0.75 + 0.4 * m) * pit), h: 0.5 + 0.3 * m - (pit < 1 ? 0.3 : 0) };
    },
    { strength: 1.4 },
  );
  // rust-pitted steel: old grey plate, rust eating in from its edges and dents in patches
  const pitted = paint(
    (x, y) => {
      const m = pf(x, y, 16, 925);
      const rust = Math.max(0, Math.min(1, (pf(x, y, 24, 927) - 0.5) * 3.2));
      const pit = pf(x, y, 4, 929) > 0.74 ? 0.72 : 1;
      return { c: shade(mix(RUST_STEEL, RUST, rust * 0.75), (0.74 + 0.4 * m) * pit), h: 0.5 + 0.3 * m - 0.25 * rust };
    },
    { strength: 1.5 },
  );
  const plate = (base) => ({ plate: base, plateDouble: Object.assign(base.clone(), { side: D }) });
  const rustSet = plate(mat(pitted, { metal: 0.6, rough: 0.62 }));
  const blackSet = plate(mat(black, { metal: 0.7, rough: 0.5 }));
  SET = {
    F,
    rust: rustSet,
    black: blackSet,
    tabard: mat(tabard, { rough: 0.9, side: D }),
    tower: Object.assign(F.surcoat.clone(), { color: new THREE.Color().setRGB(...TOWER.map((v) => v / 255), THREE.SRGBColorSpace) }),
    capeBlack: mat(
      paint((x, y) => ({ c: shade(mix("pitch", "oxblood", 0.18), 0.8 + 0.3 * pf(x, y, 32, 931)), h: 0.5 }), { strength: 0.8 }),
      { rough: 0.95, side: D },
    ),
    crest: mat(
      paint((x, y) => ({ c: shade(mix("oxblood", "pitch", 0.35), 0.7 + 0.5 * pn(x, y, 1, 32, 941)), h: pn(x, y, 1, 32, 941) }), { strength: 1.2 }),
      { rough: 0.95, side: D },
    ),
  };
  return SET;
}

/** The heater shield's painted face: the oxblood field, the pale tower, battered and grimed. */
function heaterFace() {
  const S = 128;
  const c = mkCanvas(S, S);
  const ctx = c.getContext("2d");
  ctx.fillStyle = cssRgb(FIELD);
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = cssRgb(TOWER);
  ctx.fillRect(S * 0.4, S * 0.3, S * 0.2, S * 0.42);
  for (let k = 0; k < 3; k++) ctx.fillRect(S * (0.38 + k * 0.09), S * 0.22, S * 0.06, S * 0.1);
  ctx.fillStyle = cssRgb(FIELD);
  ctx.fillRect(S * 0.47, S * 0.58, S * 0.06, S * 0.14);
  const grime = mix("barrowDeep", "pitch", 0.4);
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = cssRgb(grime, 0.15 + ((i * 7) % 10) / 40);
    ctx.fillRect((i * 97) % S, (i * 61 + ((i * i) % 37)) % S, 2 + (i % 3), 2);
  }
  ctx.strokeStyle = cssRgb(mix("slate", "pitch", 0.4));
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- pieces -----------------------------------------------------------------------------------

/** A skull on the head bone, its jaw on the jaw bone, ember light (`eye`) deep in the sockets. */
function skull(rig, bone, eye) {
  const M = materials();
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  attach(rig, "head", ellipsoid(r * 0.84 * H, r * 0.92 * H, r * 1.0 * H, 16), bone, [0, hy + 0.056, hz - 0.004]);
  attach(rig, "head", ellipsoid(r * 0.7 * H, r * 0.46 * H, r * 0.64 * H, 12), bone, [0, hy + 0.026, hz + 0.024]);
  for (const [, sx] of sides) {
    attach(rig, "head", ellipsoid(r * 0.28 * H, r * 0.25 * H, r * 0.2 * H, 10), M.black, [sx * r * 0.34, hy + 0.05, hz + r * 0.82]);
    attach(rig, "head", ellipsoid(r * 0.2 * H, r * 0.15 * H, r * 0.1 * H, 8), eye, [sx * r * 0.34, hy + 0.05, hz + r * 0.93], { noShadow: true });
  }
  const [, jy, jz] = J(rig, "jaw");
  attach(rig, "jaw", ellipsoid(r * 0.56 * H, r * 0.22 * H, r * 0.58 * H, 10), bone, [0, jy - 0.012, jz + 0.014]);
}

/**
 * The open-faced great helm (R37): a steel drum over the coif, open across the face so the skull
 * shows, a low dome on its flat top, a dark rim round the opening and a brow band.
 */
function openHelm(rig, P) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  const h = 0.15;
  const y = hy + 0.052;
  const z = hz - 0.002;
  const open = 0.8;
  attach(rig, "head", new THREE.CylinderGeometry(r * 1.16 * H, r * 1.24 * H, h * H, 24, 1, true, open, Math.PI * 2 - 2 * open), P.plateDouble, [0, y, z], { sz: 1.06 });
  // the brow over the opening, closing the drum's front above the eyes
  attach(rig, "head", new THREE.CylinderGeometry(r * 1.17 * H, r * 1.19 * H, 0.045 * H, 24, 1, true, -open - 0.05, 2 * open + 0.1), P.plateDouble, [0, y + h / 2 - 0.022, z], { sz: 1.06 });
  attach(rig, "head", new THREE.SphereGeometry(r * 1.16 * H, 22, 6, 0, Math.PI * 2, 0, Math.PI * 0.22), P.plate, [0, y + h / 2 - 0.004, z], { sz: 1.06, sy: 0.6 });
  attach(rig, "head", new THREE.CylinderGeometry(r * 1.27 * H, r * 1.27 * H, 0.016 * H, 24, 1, true), materials().black, [0, y - h / 2 + 0.01, z], { sz: 1.06 });
  return { top: y + h / 2 + 0.012, z };
}

/** The elite's tall crest (R37): a fan of oxblood horsehair stood fore and aft on the helm. */
function crest(rig, K, at) {
  const H = rig.H;
  const s = new THREE.Shape();
  const R = 0.11;
  s.moveTo(-R * 0.8 * H, 0);
  s.quadraticCurveTo(-R * 1.0 * H, R * 1.1 * H, R * 0.1 * H, R * 1.45 * H);
  s.quadraticCurveTo(R * 0.85 * H, R * 1.0 * H, R * 0.7 * H, 0);
  s.closePath();
  const g = extrude(s, 0.014 * H, 0.003 * H);
  g.rotateY(-Math.PI / 2);
  attach(rig, "head", g, K.crest, [0, at.top - 0.006, at.z - 0.01]);
}

/** The lord's crown (R45): an iron circlet of spikes round the great helm. */
function crownHelm(rig, P, at) {
  const H = rig.H;
  const r = rig.p.headR * 1.32;
  const band = new THREE.TorusGeometry(r * H, 0.007 * H, 6, 28);
  attach(rig, "head", band, P.plate, [0, at.top - 0.03, at.z], { rx: Math.PI / 2 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const tall = i % 2 === 0 ? 0.085 : 0.055;
    attach(rig, "head", new THREE.ConeGeometry(0.011 * H, tall * H, 5), P.plate, [Math.sin(a) * r, at.top - 0.03 + tall / 2, at.z + Math.cos(a) * r]);
  }
}

/**
 * A heater shield on the forearm (R37), as gear.js's kite shield is strapped: flat across its top,
 * its sides curving to a point, painted with Varnhold's tower; `scale` sizes it.
 */
function heaterShield(rig, side, F, { scale = 1 } = {}) {
  const H = rig.H;
  const w = 0.11 * H * scale;
  const top = 0.13 * H * scale;
  const bot = -0.18 * H * scale;
  const s = new THREE.Shape();
  s.moveTo(-w, top);
  s.lineTo(w, top);
  s.lineTo(w, top * 0.2);
  s.quadraticCurveTo(w * 0.95, bot * 0.55, 0, bot);
  s.quadraticCurveTo(-w * 0.95, bot * 0.55, -w, top * 0.2);
  s.closePath();
  const geo = extrude(s, 0.012 * H, 0.003 * H);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / w;
    pos.setZ(i, pos.getZ(i) - x * x * 0.02 * H * scale);
  }
  geo.computeVertexNormals();
  const t = heaterFace();
  t.repeat.set(1 / (2 * w), 1 / (top - bot));
  t.offset.set(0.5, -bot / (top - bot));
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, metalness: 0.1 });
  const sx = side === "L" ? 1 : -1;
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, sx, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(sx, 0, 0)));
  const [x, fy] = J(rig, `foreArm${side}`);
  const [, wy] = J(rig, `hand${side}`);
  return attach(rig, `foreArm${side}`, geo, [face, F.leatherDark], [x + sx * 0.042, (fy + wy) / 2 - 0.01, -0.03]);
}

/** A broadsword (R45): the arming sword's line, longer and broader in the blade, in the grip frame. */
function broadsword(rig, M, F, steel) {
  const g = longsword(rig, M, { ...F, steel });
  g.scale.set(1.25, 1.25, 1.35);
  return g;
}

// --- the builder ------------------------------------------------------------------------------

/** The knight at `tier` (KNIGHT_TIERS): every tier shares the rig's shape, the clips and the kit. */
function knightOf(tier) {
  const T = KNIGHT_TIERS[tier];
  if (!T) throw new Error(`knight: no tier "${tier}"`);
  const M = materials();
  const K = knightFabrics();
  const F = K.F;
  const P = T.plate === "black" ? K.black : K.rust;
  const rig = createRig(T.H, { jaw: true, shoulderW: 1.12, torsoW: 1.05, torsoD: 0.96, hipW: 0.98, headR: 0.058, limbR: 0.92 });
  rig.hooks = [];
  rig.rest.head = [-0.04, 0, 0];
  if (T.cape) cloakBones(rig, { length: T.cape === "long" ? 0.68 : 0.42, drag: 0.34 });
  skirtBones(rig, { stiffness: 50, drag: 0.3 });
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  // ember eyes (forlorn.js `fadingEyes`, brighter on the elite and the lord) that go out over the death
  const eye = M.hostileEye.clone();
  const lit = eye.emissiveIntensity * T.eyes;
  rig.hooks.push((r, p) => {
    eye.emissiveIntensity = lit * (p.fx.eyes ?? 1);
  });

  // the dead man in his mail: a dark hauberk's sleeves and chausses, the skull under the coif
  torso(rig, F.mailDark);
  neck(rig, F.bone);
  arms(rig, F.mailDark);
  const fauld = { top: hy + 0.02, bottom: hy - 0.14, rTop: [0.104, 0.084], rBottom: [0.122, 0.104] };
  legs(rig, F.mailDark, { under: fauld });
  hands(rig, P.plate);
  boots(rig, P.plate, { top: 0.1 });
  skull(rig, F.bone, eye);
  coif(rig, F.mailDark);
  const helm = openHelm(rig, P);
  if (T.crest) crest(rig, K, helm);
  if (T.crown) crownHelm(rig, P, helm);

  // the plate: cuirass, pauldrons, vambraces, cuisses, greaves and knee cops
  overTorso(rig, P.plate, { from: hy + 0.05, pad: 0.016 });
  skirt(rig, F.mailDark, { ...fauld, legFollow: tier === "lord" ? 0.95 : 0.75, segs: 24 });
  for (const [s] of sides) {
    spaulder(rig, s, P.plateDouble, { lames: 3, size: 1.2 });
    limbGuard(rig, `foreArm${s}`, wy + 0.012, fy - 0.02, [0.037, 0.035], P.plate);
    limbGuard(rig, `shin${s}`, 0.1, ky - 0.03, [0.042, 0.046], P.plate, { taper: 1.08 });
    kneeCop(rig, s, P.plateDouble);
  }

  // the tabard: a panel on the breast and the back with the tower on it, and its tattered skirt
  const H = rig.H;
  const [, cy] = J(rig, "chest");
  const z = 0.079 * rig.p.torsoD + 0.03;
  for (const [sz, ry] of [
    [1, 0],
    [-1, Math.PI],
  ]) {
    attach(rig, "chest", new THREE.BoxGeometry(0.12 * H, 0.18 * H, 0.006 * H), K.tabard, [0, cy - 0.03, sz * z], { ry, rx: -0.05 * sz });
    attach(rig, "chest", new THREE.BoxGeometry(0.03 * H, 0.08 * H, 0.006 * H), K.tower, [0, cy - 0.03, sz * (z + 0.005)], { ry, rx: -0.05 * sz });
    for (const dx of [-0.012, 0, 0.012]) attach(rig, "chest", new THREE.BoxGeometry(0.008 * H, 0.012 * H, 0.006 * H), K.tower, [dx, cy + 0.017, sz * (z + 0.005)], { ry, rx: -0.05 * sz });
  }
  skirt(rig, K.tabard, {
    over: fauld,
    top: hy + 0.03,
    // the lord's cut shorter, above the knee, so his rush's stride clears it
    bottom: tier === "lord" ? ky + 0.1 : ky + 0.03,
    rTop: [0.118, 0.098],
    rBottom: [0.13, 0.112],
    legFollow: tier === "lord" ? 0.95 : 0.7,
    panels: true,
    panelWeight: 0.7,
    ragged: { teeth: 9, depth: 0.07, seed: 951 },
    segs: 28,
  });
  if (T.cape === "half") cloak(rig, K.capeBlack, { length: 0.42, spread: 0.9, flare: 0.5, ragged: { teeth: 9, depth: 0.16, seed: 953 } });
  if (T.cape === "long") cloak(rig, K.capeBlack, { length: 0.68, spread: 1.4, flare: 1.1, ragged: { teeth: 15, depth: 0.12, seed: 955 } });

  // the arming sword, or the lord's broadsword; the heater shield
  const steel = T.plate === "black" ? F.blackIron : P.plate;
  inHand(rig, "R").add(T.sword === "broad" ? broadsword(rig, M, F, steel) : longsword(rig, M, { ...F, steel }));
  heaterShield(rig, "L", F, { scale: T.sword === "broad" ? 1.15 : 1 });

  // the carry: the shield up before the chest, the sword arm down at the side, point to the ground
  const hold = pose({
    upperArmL: [-0.38, -0.85, 0.12],
    foreArmL: [-1.25, 0, 0],
    upperArmR: [-0.1, 0, -0.12],
    foreArmR: [-0.35, 0, 0],
    handR: [0.9, 0, 0],
  });
  const style = {
    attack: "slash",
    speed: 0.85,
    hold,
    // a measured march: an even stride, no lean, the shield steady
    walk: { stride: 0.8, knee: 0.85, arms: [0.05, 0.3], lean: 0.0, twist: 0.5 },
    // upright and still: barely a breath
    idle: { lean: 0.0 },
    idleExtra: () => pose({}, {}, { jaw: 0.02 }),
    deathExtra: (i) => pose({}, {}, { eyes: Math.max(0, 1 - i / 5) }),
  };
  if (tier === "lord") {
    // his cut swept wide at the landing: the strike's arm and trunk carried further round
    style.clips = {
      attack: () => ATTACKS.slash().map((p, i) => (i === 3 || i === 4 ? add(p, pose({ upperArmR: [0.25, 0.55, 0.35], chest: [0, 0.18, 0], hips: [0, 0.12, 0] })) : p)),
      charge: () => chargeClip(style),
    };
  }
  return { rig, style };
}

/**
 * The charge (R45): a driving rush, the trunk thrown forward, the shield lowered before him like a
 * ram, the sword arm trailing back for the cleave at the landing; a run's legs (clips.js
 * `runCycle`) at a longer stride.
 */
function chargeClip(style) {
  return runCycle({
    ...style,
    run: {
      stride: 0.8,
      twist: 0.6,
      lean: 0.42,
      arms: [0, 0.25],
      elbow: [0, 0.4],
      hold: pose({
        upperArmL: [-0.55, -0.7, 0.15],
        foreArmL: [-0.75, 0, 0],
        upperArmR: [0.4, 0, -0.18],
        foreArmR: [-0.4, 0, 0],
        handR: [0.9, 0, 0],
      }),
    },
  });
}

/** The undead knight and its elite (R37), and Sir Corvane the Oathbound (R45). */
export const undeadKnight = () => knightOf("base");
export const undeadKnightElite = () => knightOf("elite");
export const knightLord = () => knightOf("lord");

/**
 * The knights' sheets (R37, R45): the knight's two on `undead_knight` (not the FS's `knight`, the
 * player knight class's resident group: an on-demand fetch would evict the player's figure), the
 * lord's on `knight_lord`, on demand, with his `charge` clip.
 */
export const KNIGHTS = [
  { sheet: "creature_undead_knight_base", group: "undead_knight", fn: "undeadKnight", module: "knight", build: undeadKnight },
  { sheet: "creature_undead_knight_elite", group: "undead_knight", fn: "undeadKnightElite", module: "knight", build: undeadKnightElite },
  { sheet: "creature_knight_lord_base", group: "knight_lord", fn: "knightLord", module: "knight", build: knightLord, animations: KNIGHT_LORD_ANIMATIONS },
];
