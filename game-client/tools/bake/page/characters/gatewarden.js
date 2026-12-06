// The Gatewarden's shade (FS-94CK3 §I R48, D17): the castle gate's old keeper, still at his post
// west of the door. The town's human figure on the shared rig (ADR-0021), dressed as the hub's
// Spirewarden is (folk.js) for the watch he kept: a mail hauberk and coif, a tabard in Varnhold's
// colours with the tower on its breast, a halberd grounded at his side. All of it baked in the
// Forest ghost's pale recipe (forlorn.js `TONE.pale`, `gown`, `wisp`): cold, bloodless, the colours
// of his house gone to mist, so he reads as no living resident. He idles only. The client draws him
// at about 70% alpha (R48's resident alpha), so the sheet itself is baked opaque.

import * as THREE from "three";
import { mix, shade } from "../palette.js";
import { attach, createRig, ellipsoid, jointAt as J } from "./rig.js";
import { mat, paint, pf, pn } from "./fabrics.js";
import { FOLK_ANIMATIONS, pose } from "./clips.js";
import { arms, belt, boots, coif, hands, head, legs, neck, overTorso, shortBeard, skirt, skirtBones, torso } from "./anatomy.js";
import { inHand, limbGuard, placed, rod } from "./gear.js";

/** The ghost's pale recipe (forlorn.js TONE), and his house's colours seen through it. */
const PALE = {
  skin: mix(mix("vellum", "necrotic", 0.7), "slateLight", 0.1),
  mail: mix(mix("vellumDark", "necrotic", 0.55), "slateLight", 0.3),
  cloth: mix(mix("vellum", "necrotic", 0.62), "slateLight", 0.18),
  // the tabard's oxblood field, its blood gone out of it: a grey with a ghost of rose
  field: mix(mix("vellumDark", "oxblood", 0.1), "slate", 0.45),
  wisp: mix(mix("vellumDark", "necrotic", 0.5), "slateLight", 0.2),
  hollow: mix("slate", "pitch", 0.55),
};

/** Mist-smooth cloth or skin: little texture, a faint streak (forlorn.js `pallor`). */
const pallor = (tone, seed, streak = 0.15) =>
  paint(
    (x, y) => {
      const m = pf(x, y, 32, seed);
      const s = pn(x, y, 1, 16, seed + 1);
      return { c: shade(tone, 0.86 + 0.16 * m + streak * (s - 0.5)), h: 0.5 + 0.1 * m + 0.1 * s };
    },
    { strength: 0.6 },
  );

/** Mail seen through mist: the rings' rows faint, the sheen gone dull. */
const paleMail = (tone, seed) =>
  paint(
    (x, y) => {
      const ring = 0.5 + 0.5 * Math.sin((x * Math.PI) / 2) * Math.cos((y * Math.PI) / 3);
      const m = pf(x, y, 32, seed);
      return { c: shade(tone, 0.78 + 0.2 * ring + 0.1 * m), h: ring };
    },
    { strength: 1.4 },
  );

let SET = null;

function shadeFabrics() {
  if (SET) return SET;
  const D = THREE.DoubleSide;
  SET = {
    skin: mat(pallor(PALE.skin, 811), { rough: 0.55, normal: 0.5 }),
    mail: mat(paleMail(PALE.mail, 813), { rough: 0.7, normal: 1 }),
    mailDouble: mat(paleMail(PALE.mail, 813), { rough: 0.7, normal: 1, side: D }),
    cloth: mat(pallor(PALE.cloth, 815, 0.3), { rough: 0.75, side: D }),
    field: mat(pallor(PALE.field, 817, 0.25), { rough: 0.8, side: D }),
    wisp: mat(pallor(PALE.wisp, 819, 0.4), { rough: 0.8, side: D }),
    hollow: new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...PALE.hollow.map((v) => v / 255), THREE.SRGBColorSpace), roughness: 1 }),
  };
  return SET;
}

/**
 * A halberd in the grip frame (gear.js: the haft along +z out of the thumb side of the fist), stood
 * upright: its butt on the ground, an axe blade and a back spike under a long top spike.
 */
function halberd(rig, F) {
  const H = rig.H;
  const g = new THREE.Group();
  const butt = -0.55 * H;
  const top = 0.62 * H;
  g.add(placed(rod(0.011 * H, 0.01 * H, top - butt, 8), F.wisp, 0, 0, (top + butt) / 2));
  // the blade: a broad crescent on the far side (+y), the back spike on the near side
  const s = new THREE.Shape();
  s.moveTo(0, -0.07 * H);
  s.quadraticCurveTo(0.09 * H, -0.08 * H, 0.11 * H, -0.02 * H);
  s.quadraticCurveTo(0.12 * H, 0.04 * H, 0.1 * H, 0.08 * H);
  s.quadraticCurveTo(0.06 * H, 0.05 * H, 0, 0.05 * H);
  s.closePath();
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.006 * H, bevelEnabled: false });
  blade.translate(0, 0, -0.003 * H);
  // shape x → grip +y, shape y → grip +z, thickness across (grip x)
  blade.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  blade.translate(0, 0, top - 0.12 * H);
  g.add(new THREE.Mesh(blade, F.mailDouble));
  const spike = new THREE.ConeGeometry(0.012 * H, 0.07 * H, 5);
  spike.rotateZ(Math.PI / 2);
  g.add(placed(spike, F.mailDouble, 0, -0.04 * H, top - 0.12 * H));
  const point = new THREE.ConeGeometry(0.012 * H, 0.12 * H, 5);
  point.rotateX(Math.PI / 2);
  g.add(placed(point, F.mailDouble, 0, 0, top + 0.05 * H));
  return g;
}

/** The Gatewarden's shade (R48): the pale watchman, mail, tabard and halberd, idle only. */
export function gatewarden() {
  const F = shadeFabrics();
  const rig = createRig(2.04, { shoulderW: 1.06, torsoW: 1.02 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 55 });
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  const H = rig.H;

  torso(rig, F.mail);
  neck(rig, F.skin);
  arms(rig, F.mail);
  const hauberk = { top: hy + 0.02, bottom: ky + 0.02, rTop: [0.1, 0.08], rBottom: [0.12, 0.104] };
  legs(rig, F.cloth, { under: hauberk });
  hands(rig, F.wisp);
  boots(rig, F.wisp, { top: 0.2 });
  head(rig, F.skin);
  // the face gone hollow: dark sockets under the coif's brow, a grey beard
  const [, hyy, hz] = J(rig, "head");
  for (const sx of [-1, 1]) attach(rig, "head", ellipsoid(0.011 * H, 0.008 * H, 0.006 * H, 8), F.hollow, [sx * 0.022, hyy + 0.058, hz + 0.052], { noShadow: true });
  shortBeard(rig, F.wisp, { full: 1.3 });
  coif(rig, F.mailDouble);
  for (const s of ["L", "R"]) limbGuard(rig, `foreArm${s}`, wy + 0.02, fy - 0.03, [0.036, 0.034], F.wisp);
  skirt(rig, F.mail, { ...hauberk, legFollow: 0.8, segs: 24 });
  // the tabard over the mail, open at the sides, to the knee; the tower on its breast
  overTorso(rig, F.field, { from: hy + 0.02, pad: 0.012 });
  skirt(rig, F.field, { ...hauberk, bottom: hauberk.bottom + 0.03, rTop: [0.112, 0.092], rBottom: [0.128, 0.112], legFollow: 0.75, panels: true, panelWeight: 0.6, segs: 24, over: hauberk });
  const [, cy] = J(rig, "chest");
  const z = 0.079 * rig.p.torsoD + 0.018;
  attach(rig, "chest", new THREE.BoxGeometry(0.04 * H, 0.1 * H, 0.006 * H), F.cloth, [0, cy - 0.012, z]);
  for (const dx of [-0.016, 0, 0.016]) attach(rig, "chest", new THREE.BoxGeometry(0.01 * H, 0.016 * H, 0.006 * H), F.cloth, [dx, cy + 0.045, z]);
  belt(rig, F.wisp, F.mail, { r: [0.118, 0.098], dy: 0.03 });
  inHand(rig, "R").add(halberd(rig, F));

  const style = {
    speed: 0.8,
    // the halberd grounded at his right side, the haft upright in his fist; the left hand at his belt
    hold: pose({
      upperArmR: [-0.22, 0, -0.12],
      foreArmR: [-1.1, 0, 0],
      handR: [-0.06, 0, 0],
      upperArmL: [0.05, 0, 0.12],
      foreArmL: [-0.5, 0, 0],
    }),
    walk: { stride: 0.85, arms: [0.6, 0.2], lean: 0.02, twist: 0.6 },
    // stiff at his post, the head turning slowly as if listening for the gate
    idle: { lean: 0.0 },
    idleExtra: (i, ph) => pose({ neck: [0, 0.12 * Math.sin(ph), 0] }),
  };
  return { rig, style };
}

/** The shade's sheet: idle only (R48), its own palette; on the Barrens' scene-preloaded kit group. */
export const GATEWARDEN = [{ sheet: "folk_gatewarden", fn: "gatewarden", build: gatewarden, group: "barrens_kit", animations: { idle: FOLK_ANIMATIONS.idle } }];
