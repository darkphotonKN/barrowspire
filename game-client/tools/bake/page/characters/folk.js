// The hub's folk (FS-2325V §G, ADR-0021): its residents and its two function NPCs, dressed on
// the same rig as the players, idling and walking only.
//
// Residents are ordinary people, and read as such next to a player: bare heads, homespun, no
// weapon, no armour, a working gait. They come in builds ("trousers", "skirt"), one sheet each;
// the server's `appearance` is "<palette>_<build>", and each palette in use is baked into the
// build's sheet as a variant that re-dresses the same rig (fabrics.js FOLK_PALETTES).
//
// Function NPCs are worth crossing the hub for, and their role reads from the silhouette: the
// Spirewarden, who sends players down, is tall in grave-watch mail and a hooded mantle, with a
// lantern hung from a crook; the Quartermaster, who keeps the stores, is stout, in a leather
// apron and felt cap, with a ledger on his arm.
//
// The Confessor keeps the chapel (FS-R4MYX §H R37). He is no function NPC yet and carries nothing:
// tall and gaunt in a dark hooded robe to the ground, his face in the cowl's shadow, a white stole
// hung from his neck as the one pale mark on him, his hands clasped before him.

import * as THREE from "three";
import { materials } from "../materials.js";
import { attach, createRig, jointAt as J, mount, rigidTube, skinTube } from "./rig.js";
import { fabrics, folkFabrics, linen, mat, plate, wool } from "./fabrics.js";
import { pilgrim } from "./encounter.js";
import { color, mix } from "../palette.js";
import { FOLK_ANIMATIONS, applyPose, pose } from "./clips.js";
import {
  arms,
  belt,
  boots,
  cap,
  cloak,
  cloakBones,
  cowl,
  face,
  hair,
  hairFall,
  hands,
  head,
  hood,
  legs,
  neck,
  overTorso,
  sash,
  shawl,
  shortBeard,
  skirt,
  skirtBones,
  torso,
} from "./anatomy.js";
import { inHand, keyRing, lanternPole, ledger, limbGuard, placed, rod } from "./gear.js";

const FRONT = [Math.PI / 2 - 0.8, Math.PI / 2 + 0.8];

/**
 * Palette variants for a build: `use(slot, meshes)` marks what a palette recolours; each variant
 * `dress()`es those meshes in its palette's materials. The first palette dresses the rig as built.
 */
function paletteSlots(names) {
  const slots = {};
  const use = (slot, meshes) => {
    (slots[slot] ??= []).push(...[meshes].flat());
    return meshes;
  };
  const variants = names.map((name) => ({
    name,
    dress: () => {
      const P = folkFabrics(name);
      for (const [slot, meshes] of Object.entries(slots)) for (const m of meshes) m.material = P[slot];
    },
  }));
  return { P: folkFabrics(names[0]), use, variants };
}

/** An unhurried working gait, arms loose. */
const RESIDENT_STYLE = {
  speed: 0.8,
  hold: pose({ foreArmL: [-0.12, 0, 0], foreArmR: [-0.12, 0, 0] }),
  walk: { stride: 0.85, arms: [0.8, 0.8], lean: 0.03, twist: 0.8 },
  idle: { lean: 0.02 },
};

/**
 * A resident. `trousers`: a cottar or woodcutter in a belted tunic over trousers, shirt sleeves.
 * `skirt`: a goodwife in a long kirtle and shawl, her hair up in a bun. `robe`: a dweller of Ain
 * Veshan in an ankle-length robe, head wrap and sash, sandalled ({@link robeResident}).
 */
export function resident(build, palettes) {
  if (build === "robe") return robeResident(palettes);
  const M = materials();
  const F = fabrics();
  const { P, use, variants } = paletteSlots(palettes);
  const skirted = build === "skirt";
  const rig = createRig(skirted ? 1.86 : 1.94, skirted ? { shoulderW: 0.92, torsoW: 0.93, hipW: 1.06 } : { shoulderW: 1.03, torsoW: 1.0 });
  rig.hooks = [];
  skirtBones(rig, skirted ? { stiffness: 40, drag: 0.26 } : { stiffness: 60 });
  const [, hy] = J(rig, "hips");

  use("cloth", torso(rig, P.cloth));
  neck(rig, F.skin);
  arms(rig, F.shirt);
  hands(rig, F.skin);
  head(rig, F.skin);
  // the brows follow each palette's hair (FS-67QQY R11)
  use("brow", face(rig, F.face, P.brow));
  use("hair", hair(rig, P.hair, skirted ? { long: true, bun: true } : {}));
  if (skirted) {
    // no legs under the kirtle, only boots: a stride can never poke through the cloth
    boots(rig, F.leatherDark, { top: 0.12 });
    use("cloth", skirt(rig, P.cloth, { top: hy + 0.03, bottom: 0.022, rTop: [0.11, 0.088], rBottom: [0.15, 0.13], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 30 }));
    use("under", shawl(rig, P.under));
    belt(rig, F.linen, F.linen, { r: [0.1, 0.08], dy: 0.05 });
  } else {
    const tunic = { top: hy + 0.02, bottom: hy - 0.15, rTop: [0.1, 0.078], rBottom: [0.116, 0.098] };
    use("under", legs(rig, P.under, { under: tunic }));
    boots(rig, F.leather, { top: 0.11 });
    use("cloth", skirt(rig, P.cloth, { ...tunic, legFollow: 0.7, panels: true, panelWeight: 0.3 }));
    belt(rig, F.leatherDark, M.iron, { pouch: true });
  }

  const style = skirted
    ? { ...RESIDENT_STYLE, walk: { ...RESIDENT_STYLE.walk, stride: 0.72, arms: [0.6, 0.6] } }
    : RESIDENT_STYLE;
  return { rig, style, variants };
}

/** The Spirewarden: tall, grave-watch mail under a hooded mantle, a lantern on a crook. */
export function spirewarden() {
  const M = materials();
  const F = fabrics();
  const rig = createRig(2.08, { shoulderW: 1.06, torsoW: 1.02 });
  rig.hooks = [];
  cloakBones(rig, { length: 0.62, drag: 0.3 });
  skirtBones(rig, { stiffness: 55 });
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");

  torso(rig, F.mail);
  neck(rig, F.skin);
  arms(rig, F.mail);
  // the hauberk hangs to the knee
  const hauberk = { top: hy + 0.02, bottom: ky + 0.01, rTop: [0.1, 0.08], rBottom: [0.12, 0.104] };
  legs(rig, F.breeches, { under: hauberk });
  hands(rig, F.leatherDark);
  boots(rig, F.leatherDark, { top: 0.2 });
  head(rig, F.skin);
  face(rig, F.face, F.browDark);
  hood(rig, F.wardWool);
  for (const s of ["L", "R"]) limbGuard(rig, `foreArm${s}`, wy + 0.02, fy - 0.03, [0.036, 0.034], F.leatherDark);
  skirt(rig, F.mail, { ...hauberk, legFollow: 0.8, segs: 24 });
  belt(rig, F.leatherDark, F.blackIron, { r: [0.106, 0.086], dy: 0.03 });
  keyRing(rig, F, "L");
  cloak(rig, F.wardWool, { length: 0.62, spread: 1.5, flare: 1.2 });
  inHand(rig, "R").add(lanternPole(rig, M, F));

  const style = {
    speed: 0.8,
    hold: pose({
      upperArmR: [-0.26, 0, -0.1],
      foreArmR: [-1.12, 0, 0],
      handR: [-0.08, 0, 0],
      foreArmL: [-0.2, 0, 0],
    }),
    walk: { stride: 0.9, arms: [0.7, 0.25], lean: 0.02, twist: 0.7 },
    idle: { lean: 0.01 },
  };
  return { rig, style };
}

/** The Quartermaster: stout, in shirt sleeves and a leather apron, felt cap, a ledger on his arm. */
export function quartermaster() {
  const M = materials();
  const F = fabrics();
  const rig = createRig(1.9, { shoulderW: 1.08, torsoW: 1.2, torsoD: 1.28, hipW: 1.12, limbR: 1.08, armR: 1.1 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 60 });
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  const [x, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");

  torso(rig, F.shirt);
  neck(rig, F.skin);
  arms(rig, F.shirt, { sleeve: (t) => 1 + 0.25 * THREE.MathUtils.smoothstep(t, 0.3, 0.5) * (1 - THREE.MathUtils.smoothstep(t, 0.55, 0.7)) });
  // the seat of his breeches (FS-HF0WW § Change: The folk's legs stay under their clothes, round
  // 2): a closed band in the breeches' cloth from a little over the belt, where it hugs the shirt,
  // to just below the crotch, as wide as his hips were, under the apron in front. Without it the
  // shirt's pale seat showed below the belt between the thigh roots, which came up through the shirt
  // at the hips and above the belt. His thighs are drawn in under it (legs({ under })), where it
  // covers them; below it, where only the apron covers their front, they are as built
  const seat = { top: hy + 0.05, bottom: hy - 0.1, rTop: [0.104, 0.09], rBottom: [0.13, 0.085], belly: 0.012, z: -0.006 };
  legs(rig, F.breeches, { under: seat });
  hands(rig, F.skin);
  boots(rig, F.leatherDark, { top: 0.1 });
  head(rig, F.skin);
  face(rig, F.face, F.browGrey);
  hair(rig, F.hairGrey);
  cap(rig, F.felt);
  skirt(rig, F.breeches, { ...seat, legFollow: 0.8, segs: 24 });
  // the apron: pale tanned leather, a bib over the chest and a long panel to the shin; the dark
  // ledger reads against it. It follows the thighs by half (0.4 before round 2, the least in 0.05
  // steps that keeps the leading thigh in under its side edge through the walk)
  overTorso(rig, F.apron, { from: hy, arc: FRONT, pad: 0.014 });
  skirt(rig, F.apron, { top: hy + 0.01, bottom: ky - 0.06, rTop: [0.118, 0.1], rBottom: [0.13, 0.116], arc: FRONT, panels: true, legFollow: 0.5, segs: 12 });
  belt(rig, F.leatherDark, M.brass, { r: [0.12, 0.104], dy: 0.03, pouch: true });
  keyRing(rig, F, "R");
  // upright on the raised forearm, on its outer side, so it stands in front of the body
  const book = mount(rig, "foreArmL", [x + 0.034, (fy + wy) / 2, 0.075]);
  book.add(ledger(rig, M, F));

  const style = {
    speed: 0.75,
    hold: pose({
      upperArmL: [-0.2, -0.75, 0.12],
      foreArmL: [-1.45, 0, 0],
      foreArmR: [-0.15, 0, 0],
    }),
    walk: { stride: 0.8, arms: [0.15, 0.9], lean: 0.0, twist: 1.1 },
    idle: { lean: -0.01 },
  };
  return { rig, style };
}

/** The stole's two bands, either side of the front (rad, 0 his right, π/2 his front). */
const STOLE = [
  [Math.PI / 2 + 0.17, Math.PI / 2 + 0.43],
  [Math.PI / 2 - 0.43, Math.PI / 2 - 0.17],
];

/**
 * The Confessor (FS-R4MYX §H R37): tall and gaunt, a dark hooded robe to the ground under a deep
 * cowl that shadows his eyes, a white stole from the neck to the shin, a cord at the waist, his
 * hands clasped before him in wide sleeves. No weapon, no marker, nothing amber.
 */
export function confessor() {
  const F = fabrics();
  const rig = createRig(2.06, { shoulderW: 0.9, torsoW: 0.84, torsoD: 0.86, hipW: 0.92, limbR: 0.84, armR: 0.84, headR: 0.059 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 50, drag: 0.24 });
  const [, hy] = J(rig, "hips");
  // the robe is cut as the wizard's gown is, to the ground, so a stride keeps the knee inside it
  const robe = { top: hy - 0.005, bottom: 0.016, rTop: [0.096, 0.072], rBottom: [0.15, 0.134], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 64, trail: 0.02, kneeCover: 0.05 };

  torso(rig, F.confessorRobe);
  neck(rig, F.skin, { w: 0.86 });
  // wide sleeves, falling open from the elbow
  arms(rig, F.confessorRobe, { sleeve: (t) => 1 + 0.9 * THREE.MathUtils.smoothstep(t, 0.4, 0.95) });
  legs(rig, F.breeches, { under: robe });
  hands(rig, F.skin, { size: 0.9 });
  boots(rig, F.leatherDark, { top: 0.08 });
  head(rig, F.skin, { jaw: 0.84 });
  face(rig, F.face, F.browGrey);
  // the crown drawn out behind into a short drooping point, so from behind he reads as hooded and
  // not as a dark ball over the robe
  cowl(rig, F.confessorRobe, { shade: 1, brow: 0.4, gap: 0.95, reach: 0.018, point: { dir: [0, 0.45, -0.9], length: 0.07, droop: 0.45, pinch: 0.75, girth: 2.6 } });
  skirt(rig, F.confessorRobe, robe);
  // the stole: two bands from under the cowl's mantle down his front, lying over the robe on its
  // own rig, so the robe never shows through it, to the shin
  for (const arc of STOLE) {
    overTorso(rig, F.stole, { from: hy - 0.01, arc, pad: 0.014 });
    skirt(rig, F.stole, { top: robe.top, bottom: 0.17, rTop: [robe.rTop[0] + 0.008, robe.rTop[1] + 0.008], rBottom: [robe.rBottom[0] + 0.006, robe.rBottom[1] + 0.008], arc, over: robe });
  }
  // a plain cord girdle over the robe and the stole
  belt(rig, F.cord, F.cord, { r: [0.113, 0.098], dy: 0 });

  const style = {
    speed: 0.7,
    // the hands clasped before him at the waist, the elbows in at his sides
    hold: pose({
      upperArmL: [-0.22, -0.72, -0.1],
      foreArmL: [-1.2, 0, 0],
      upperArmR: [-0.22, 0.72, 0.1],
      foreArmR: [-1.2, 0, 0],
    }),
    // a slow, measured step; the clasped hands barely swing
    walk: { stride: 0.7, knee: 0.85, arms: [0.08, 0.08], lean: 0.0, twist: 0.5 },
    idle: { lean: 0.0 },
  };
  return { rig, style };
}

// --- Old Mosswick, the Meadows' hermit (FS-6J5F3 §E R35) ----------------------------------------

/**
 * The hermit's staff, in the grip frame (gear.js: +z runs up the staff when the forearm is raised
 * level): a length of dark ash bent and knotted, its head a crook worn smooth, a hank of drying
 * herbs tied under it with cord, its foot on the ground.
 */
function hermitStaff(rig, M, F) {
  const H = rig.H;
  const g = new THREE.Group();
  const top = 0.3 * H;
  const foot = 0.52 * H;
  // the shaft, in two lengths a little out of line with a knot where they meet, so it reads as a branch
  g.add(placed(rod(0.012 * H, 0.011 * H, foot, 7), M.woodDark, 0, 0, -foot / 2, 0, 0.04, 0));
  g.add(placed(rod(0.011 * H, 0.01 * H, top, 7), M.woodDark, 0, 0, top / 2, -0.04, 0, 0));
  g.add(placed(new THREE.SphereGeometry(0.016 * H, 7, 5), M.woodDark, 0, 0.002 * H, 0.15 * H));
  // the crook: curling forward over the head
  const crook = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, top - 0.02 * H),
    new THREE.Vector3(0, -0.015 * H, top + 0.05 * H),
    new THREE.Vector3(0, -0.06 * H, top + 0.08 * H),
    new THREE.Vector3(0, -0.1 * H, top + 0.05 * H),
    new THREE.Vector3(0, -0.095 * H, top + 0.015 * H),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(crook, 16, 0.01 * H, 6, false), M.woodDark));
  // a hank of herbs hung under the crook, bound with cord
  g.add(placed(new THREE.CylinderGeometry(0.008 * H, 0.008 * H, 0.012 * H, 6), F.cord, 0, -0.095 * H, top + 0.005 * H, Math.PI / 2, 0, 0));
  for (let i = 0; i < 5; i++) {
    const len = (0.05 + 0.012 * (i % 3)) * H;
    const sprig = new THREE.ConeGeometry(0.009 * H, len, 5);
    sprig.rotateX(-Math.PI / 2);
    g.add(placed(sprig, F.hermitHerbs, (i - 2) * 0.006 * H, -0.095 * H + (i % 2) * 0.005 * H, top - len / 2, 0, (i - 2) * 0.08, 0));
  }
  return g;
}

/**
 * Old Mosswick (FS-6J5F3 §E R35, the Meadows' resident, appearance `hermit`): an old man who lives
 * alone in his hut, stooped a little, in a long robe of moss-dyed wool patched in earth and faded
 * moss, its hood up over grey hair, a grey beard spilling from it, a cord at the waist with a pouch
 * and a sprig of herbs, and a knotted staff in his right hand, hung with drying herbs. An ordinary
 * man, not a function NPC: no weapon, no armour, nothing amber.
 */
export function hermit() {
  const M = materials();
  const F = fabrics();
  const rig = createRig(1.88, { shoulderW: 0.95, torsoW: 0.92, torsoD: 0.94, hipW: 0.96, limbR: 0.9, armR: 0.9 });
  rig.hooks = [];
  // stooped with years: the back rounded, the head carried forward and up
  rig.rest.spine = [0.1, 0, 0];
  rig.rest.chest = [0.12, 0, 0];
  rig.rest.neck = [-0.12, 0, 0];
  rig.rest.head = [-0.06, 0, 0];
  skirtBones(rig, { stiffness: 50, drag: 0.24 });
  const [, hy] = J(rig, "hips");
  // the robe cut as the Confessor's is, to the ground, so a stride keeps the knee inside it
  const robe = { top: hy - 0.005, bottom: 0.018, rTop: [0.1, 0.078], rBottom: [0.15, 0.134], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 64, trail: 0.02, kneeCover: 0.05 };

  torso(rig, F.hermitRobe);
  neck(rig, F.skin, { w: 0.9 });
  // the sleeves loose, a little wide at the wrist
  arms(rig, F.hermitRobe, { sleeve: (t) => 1 + 0.4 * THREE.MathUtils.smoothstep(t, 0.55, 0.95) });
  legs(rig, F.breeches, { under: robe });
  hands(rig, F.skin, { size: 0.95 });
  boots(rig, F.leatherDark, { top: 0.08 });
  head(rig, F.skin, { jaw: 0.9 });
  face(rig, F.face, F.browGrey);
  hair(rig, F.hairGrey);
  shortBeard(rig, F.hairGrey, { full: 1.5 });
  hood(rig, F.hermitRobe);
  skirt(rig, F.hermitRobe, robe);
  belt(rig, F.cord, F.cord, { r: [0.112, 0.094], dy: 0, pouch: true });
  inHand(rig, "R").add(hermitStaff(rig, M, F));

  const style = {
    speed: 0.6,
    // the staff held upright at his side, the forearm raised to it; the other hand loose
    hold: pose({
      upperArmR: [-0.22, 0, -0.12],
      foreArmR: [-1.1, 0, 0],
      handR: [-0.06, 0, 0],
      foreArmL: [-0.25, 0, 0],
    }),
    // a slow old man's step, leaning on the staff, the free arm barely swinging
    walk: { stride: 0.66, knee: 0.85, arms: [0.3, 0.15], lean: 0.04, twist: 0.6 },
    idle: { lean: 0.03 },
  };
  return { rig, style };
}

// --- end of Old Mosswick ------------------------------------------------------------------------

// --- Mother Silt, the Fen's bog-witch (FS-T1V3G) ------------------------------------------------

/**
 * A reed basket hung from the hand by its bail: an open, tapering body of pale woven reed, a rim
 * rolled over it, a few sprigs of fen-herb and a dark root showing over the rim.
 */
function reedBasket(rig, F, side) {
  const H = rig.H;
  const [x, wy] = J(rig, `hand${side}`);
  const g = mount(rig, `hand${side}`, [x, wy - 0.05, 0.016]);
  const at = (geo, mat, px, py, pz, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px * H, py * H, pz * H);
    m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    g.add(m);
    return m;
  };
  const h = 0.055;
  const cy = -0.035 - h / 2;
  // the bail, over her fingers
  at(new THREE.TorusGeometry(0.03 * H, 0.0028 * H, 4, 14, Math.PI), F.bogReed, 0, cy + h / 2, 0, { ry: Math.PI / 2 });
  // the body, open at the top, and its floor
  at(new THREE.CylinderGeometry(0.036 * H, 0.028 * H, h * H, 14, 3, true), F.bogReed, 0, cy, 0);
  at(new THREE.CircleGeometry(0.028 * H, 14), F.bogReed, 0, cy - h / 2 + 0.001, 0, { rx: Math.PI / 2 });
  // the rolled rim
  at(new THREE.TorusGeometry(0.036 * H, 0.004 * H, 5, 16), F.bogReed, 0, cy + h / 2, 0, { rx: Math.PI / 2 });
  // what she has gathered, showing over the rim
  for (let i = 0; i < 4; i++) {
    const len = (0.03 + 0.008 * (i % 2)) * H;
    at(new THREE.ConeGeometry(0.006 * H, len, 5), F.hermitHerbs, (i - 1.5) * 0.012, cy + h / 2 + len / H / 2 - 0.006, (i % 2 ? 0.008 : -0.006), { rz: (i - 1.5) * 0.18 });
  }
  at(new THREE.CylinderGeometry(0.004 * H, 0.006 * H, 0.04 * H, 5), F.leatherDark, 0.008, cy + h / 2 + 0.008, 0.004, { rz: -0.6 });
  return g;
}

/**
 * Mother Silt (FS-T1V3G, the Fen's resident, appearance `bog_witch`): an old woman, stooped low, her
 * grey hair loose and long, a shawl the dark of cut peat over her shoulders, a skirt of fen-grey wool
 * patched in peat and old reed-green to the ground, a reed basket of gathered herbs hung from her
 * left hand. A resident, not a function NPC: no weapon, no armour, nothing amber.
 */
export function bogWitch() {
  const F = fabrics();
  const rig = createRig(1.8, { shoulderW: 0.9, torsoW: 0.92, torsoD: 0.94, hipW: 1.04, limbR: 0.88, armR: 0.86, headR: 0.058 });
  rig.hooks = [];
  // stooped lower than the hermit: the back rounded, the head carried forward and up
  rig.rest.spine = [0.14, 0, 0];
  rig.rest.chest = [0.16, 0, 0];
  rig.rest.neck = [-0.16, 0, 0];
  rig.rest.head = [-0.08, 0, 0];
  skirtBones(rig, { stiffness: 42, drag: 0.26 });
  const [, hy] = J(rig, "hips");
  // the skirt cut as the Confessor's robe is, to the ground, so a stride keeps the knee inside it
  const robe = { top: hy + 0.02, bottom: 0.016, rTop: [0.106, 0.084], rBottom: [0.152, 0.136], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 64, trail: 0.02, kneeCover: 0.05 };

  torso(rig, F.bogSkirt, { waist: 0.85 });
  neck(rig, F.skin, { w: 0.85 });
  arms(rig, F.shirt, { sleeve: (t) => 1 + 0.25 * THREE.MathUtils.smoothstep(t, 0.6, 0.95) });
  legs(rig, F.breeches, { under: robe });
  hands(rig, F.skin, { size: 0.9 });
  boots(rig, F.leatherDark, { top: 0.07 });
  head(rig, F.skin, { jaw: 0.86 });
  face(rig, F.face, F.browGrey);
  // the hair loose: long at the sides and falling down the back over the shawl
  hair(rig, F.hairGrey, { long: true });
  hairFall(rig, F.hairGrey, { length: 0.17, width: 0.085, depth: 0.104, arc: 0.95 });
  skirt(rig, F.bogSkirt, robe);
  shawl(rig, F.bogShawl);
  belt(rig, F.cord, F.cord, { r: [0.108, 0.09], dy: 0.04 });
  reedBasket(rig, F, "L");

  const style = {
    speed: 0.55,
    // the basket arm hanging a little forward of her side, the other loose
    hold: pose({ upperArmL: [-0.16, 0, 0.12], foreArmL: [-0.3, 0, 0], foreArmR: [-0.2, 0, 0] }),
    // a short, slow, bent step
    walk: { stride: 0.6, knee: 0.85, arms: [0.1, 0.35], lean: 0.05, twist: 0.5 },
    idle: { lean: 0.04 },
  };
  return { rig, style };
}

// --- end of Mother Silt -------------------------------------------------------------------------

/**
 * The peddler's frame pack (FS-9JV5K §G R26), rigid on the chest, standing off his back over the
 * cloak: a canvas body under a leather flap, two straps round it, a madder blanket rolled across
 * its top, an iron pan hung on its right side, two ash poles of its frame standing proud above it,
 * and from the left pole an iron arm that hangs his lantern out beside his head. Built in model
 * space (H units, bind pose); the shoulder straps come over his shoulders to his chest, where his
 * hands hold them. Returns the lantern's glass, so a test can find where the light sits.
 */
function peddlerPack(rig, M, F) {
  const H = rig.H;
  const [, hy] = J(rig, "hips");
  const [, ny] = J(rig, "neck");
  const td = rig.p.torsoD;
  const g = mount(rig, "chest");
  const at = (geo, mat, x, y, z, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x * H, y * H, z * H);
    m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    g.add(m);
    return m;
  };
  const tube = (points, r, mat) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x * H, y * H, z * H))), 24, r * H, 6, false), mat);
    g.add(m);
    return m;
  };

  // the body: a deep sack of canvas, a little wider than his shoulders' line, from his belt to
  // above his shoulders, its front off his back by the cloak's depth
  const w = 0.25;
  const front = -0.112 * td;
  const d = 0.13;
  const bottom = hy + 0.06;
  const top = ny + 0.06;
  const cz = front - d / 2;
  const body = new THREE.BoxGeometry(w * H, (top - bottom) * H, d * H, 3, 4, 2);
  // bellied: the canvas bulges out between its corners, so it reads stuffed, not boxed
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / ((w / 2) * H);
    const v = p.getY(i) / (((top - bottom) / 2) * H);
    const s = 1 + 0.12 * (1 - u * u) * (1 - v * v * 0.6);
    p.setZ(i, p.getZ(i) * s);
    p.setX(i, p.getX(i) * (1 + 0.06 * (1 - v * v)));
  }
  body.computeVertexNormals();
  at(body, F.merchantCanvas, 0, (top + bottom) / 2, cz);
  // the flap over its top and down its back, in leather, with a brass buckle
  at(new THREE.BoxGeometry((w + 0.012) * H, 0.014 * H, (d + 0.02) * H), F.leather, 0, top + 0.004, cz);
  at(new THREE.BoxGeometry((w * 0.8) * H, 0.11 * H, 0.012 * H), F.leather, 0, top - 0.05, front - d - 0.012);
  at(new THREE.BoxGeometry(0.03 * H, 0.03 * H, 0.012 * H), M.brass, 0, top - 0.1, front - d - 0.02);
  // two straps round the body
  for (const y of [bottom + 0.06, bottom + 0.17])
    at(new THREE.BoxGeometry((w * 1.08) * H, 0.018 * H, (d * 1.22) * H), F.leatherDark, 0, y, cz);
  // the frame's poles, up the back corners and proud of the top
  for (const sx of [-1, 1]) at(new THREE.CylinderGeometry(0.009 * H, 0.01 * H, (top - bottom + 0.16) * H, 6), M.wood, sx * (w / 2 + 0.006), (top + bottom) / 2 + 0.07, front - d + 0.012);
  // the blanket roll across the top, strapped down
  const roll = at(new THREE.CylinderGeometry(0.04 * H, 0.04 * H, (w + 0.05) * H, 14), F.merchantBlanket, 0, top + 0.045, cz - 0.01, { rz: Math.PI / 2 });
  roll.userData.roll = true;
  for (const sx of [-1, 1]) at(new THREE.TorusGeometry(0.042 * H, 0.006 * H, 5, 14), F.leatherDark, sx * 0.07, top + 0.045, cz - 0.01, { ry: Math.PI / 2 });
  // the pan, hung by its handle on the right side
  at(new THREE.CylinderGeometry(0.055 * H, 0.05 * H, 0.016 * H, 16), M.iron, -(w / 2 + 0.024), bottom + 0.13, cz - 0.01, { rz: Math.PI / 2 });
  at(new THREE.BoxGeometry(0.01 * H, 0.08 * H, 0.012 * H), M.iron, -(w / 2 + 0.024), bottom + 0.2, cz - 0.01);
  // a coil of rope on the left side
  at(new THREE.TorusGeometry(0.04 * H, 0.011 * H, 6, 16), F.cord, w / 2 + 0.016, bottom + 0.1, cz, { ry: Math.PI / 2 });
  // the shoulder straps: from the pack's top over each shoulder and down his chest, back under
  // the arm to the pack's foot
  const chestZ = 0.086 * td;
  for (const sx of [-1, 1])
    tube(
      [
        [sx * 0.07, top - 0.03, front - 0.01],
        [sx * 0.08, ny + 0.005, -0.02],
        [sx * 0.082, ny - 0.035, chestZ * 0.8],
        [sx * 0.085, ny - 0.1, chestZ + 0.006],
        [sx * 0.1, hy + 0.13, chestZ * 0.6],
        [sx * 0.11, hy + 0.09, -0.04],
        [sx * 0.1, bottom + 0.02, front - 0.01],
      ],
      0.009,
      F.leatherDark,
    );

  // the lantern's arm: from the top of the left pole, curving up and out over his left shoulder
  const px = w / 2 + 0.006;
  const py = top + 0.15;
  const pz = front - d + 0.012;
  const lx = px + 0.07;
  const lz = 0.0;
  // the arm and the lantern cast no shadow: so far out from him, theirs ran off as a stray thread
  const hung = [];
  hung.push(tube(
    [
      [px, py - 0.02, pz],
      [px + 0.02, py + 0.02, pz + 0.03],
      [lx - 0.01, py + 0.03, lz - 0.04],
      [lx, py + 0.0, lz],
    ],
    0.008,
    F.blackIron,
  ));
  // the lantern, hung from the arm's hook by its ring: lit glass in four iron posts under a cap
  const s = 0.03;
  const h = 0.068;
  const ly = py - 0.025 - h / 2;
  hung.push(at(new THREE.TorusGeometry(0.008 * H, 0.0022 * H, 4, 10), F.blackIron, lx, py - 0.008, lz));
  const glass = at(new THREE.BoxGeometry(s * 1.5 * H, h * 0.8 * H, s * 1.5 * H), M.glass, lx, ly, lz);
  hung.push(glass);
  for (const [ox, oz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    hung.push(at(new THREE.BoxGeometry(0.0045 * H, h * H, 0.0045 * H), F.blackIron, lx + ox * s * 0.8, ly, lz + oz * s * 0.8));
  hung.push(at(new THREE.ConeGeometry(s * 1.3 * H, 0.026 * H, 4), F.blackIron, lx, ly + h / 2 + 0.012, lz, { ry: Math.PI / 4 }));
  hung.push(at(new THREE.BoxGeometry(s * 1.8 * H, 0.006 * H, s * 1.8 * H), F.blackIron, lx, ly - h / 2, lz));
  for (const m of hung) m.userData.noShadow = true;
  return glass;
}

/**
 * A wide-brimmed felt hat, the brim turned down a little at its edge and tipped back off the brow
 * so the face shows under it from the camera's height.
 */
function wideHat(rig, mat, band) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  const at = [0, hy + 0.098, hz - 0.006];
  const tip = { rx: -0.26 };
  const brim = [
    [0.9 * r, 0.004],
    [1.35 * r, 0.002],
    [1.75 * r, -0.006],
    [1.82 * r, -0.012],
    [1.75 * r, -0.016],
    [1.35 * r, -0.006],
    [0.9 * r, -0.004],
  ].map(([x, y]) => new THREE.Vector2(x * H, y * H));
  attach(rig, "head", new THREE.LatheGeometry(brim, 24), mat, at, tip);
  const crown = [
    [0, 0.072],
    [0.62 * r, 0.07],
    [0.9 * r, 0.05],
    [1.0 * r, 0.0],
  ].map(([x, y]) => new THREE.Vector2(x * H, y * H));
  attach(rig, "head", new THREE.LatheGeometry(crown, 20), mat, at, tip);
  attach(rig, "head", new THREE.CylinderGeometry(1.01 * r * H, 1.02 * r * H, 0.014 * H, 20, 1, true), band, [at[0], at[1] + 0.008, at[2]], tip);
}

/**
 * The wandering merchant (FS-9JV5K §G R26): a stout, grizzled pedlar of the deep roads, in a
 * road-dusted cloak ragged at the hem over an ochre jerkin and breeches, tall travel boots and a
 * wide felt hat, bowed a little under a frame pack that stands above his shoulders, his lantern
 * hung out over his left shoulder from its frame. His hands hold the pack's straps at his chest.
 * He never walks, so he idles only.
 */
export function merchant() {
  const M = materials();
  const F = fabrics();
  const rig = createRig(1.94, { shoulderW: 1.05, torsoW: 1.08, torsoD: 1.12, hipW: 1.05, limbR: 1.04, armR: 1.04 });
  rig.hooks = [];
  // the cloak's top is held to his back under the pack, the rest hangs free below it
  cloakBones(rig, { length: 0.5, drag: 0.3, strap: [0.2, 0.35, 0.8, 1] });
  skirtBones(rig, { stiffness: 60 });
  const [, hy] = J(rig, "hips");

  torso(rig, F.merchantJerkin);
  neck(rig, F.skin);
  // sleeves of undyed brown wool: pale linen ones read as bare arms at 1x
  arms(rig, F.hunterWool);
  hands(rig, F.skin);
  head(rig, F.skin);
  face(rig, F.face, F.browGrey);
  hair(rig, F.hairGrey);
  shortBeard(rig, F.hairGrey, { full: 1.25 });
  wideHat(rig, F.felt, F.leatherDark);
  const tunic = { top: hy + 0.02, bottom: hy - 0.15, rTop: [0.1, 0.078], rBottom: [0.118, 0.1] };
  legs(rig, F.breeches, { under: tunic });
  boots(rig, F.leather, { top: 0.19 });
  skirt(rig, F.merchantJerkin, { ...tunic, legFollow: 0.7, panels: true, panelWeight: 0.3 });
  belt(rig, F.leatherDark, M.brass, { pouch: true });
  keyRing(rig, F, "R");
  cloak(rig, F.merchantCloak, { length: 0.5, spread: 1.35, flare: 1.15, ragged: { teeth: 15, depth: 0.04, seed: 9 } });
  peddlerPack(rig, M, F);

  const style = {
    speed: 0.7,
    // both hands up at his chest on the pack's straps, the elbows in at his sides
    hold: pose({
      upperArmL: [0.3, 0, -0.04],
      foreArmL: [-2.35, 0, 0],
      upperArmR: [0.3, 0, 0.04],
      foreArmR: [-2.35, 0, 0],
    }),
    walk: { stride: 0.7, arms: [0.1, 0.1], lean: 0.06, twist: 0.5 },
    // bowed a little under the pack's weight
    idle: { lean: 0.07 },
  };
  return { rig, style };
}

// ── FS-RSRDG §G R45 (I-RSRDG-16): Ishra the lantern-bearer, the Ashmar Sands' resident ────────

/**
 * A hand lantern hung from the bearer's fingers by its bail: lit glass between four iron posts
 * under a pierced cap, a little flame in it. The flame is baked; she casts no light (FS-RSRDG R45).
 * Built in model axes below the hand's grip, so it hangs while her arm hangs.
 */
function handLantern(rig, M, F, side) {
  const H = rig.H;
  const [x, wy] = J(rig, `hand${side}`);
  const g = mount(rig, `hand${side}`, [x, wy - 0.05, 0.012]);
  const at = (geo, mat, px, py, pz, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px * H, py * H, pz * H);
    m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    if (o.noShadow) m.userData.noShadow = true;
    g.add(m);
    return m;
  };
  const s = 0.028;
  const h = 0.07;
  const cy = -0.03 - h / 2;
  // the bail from her fingers to the cap
  at(new THREE.TorusGeometry(0.018 * H, 0.0025 * H, 4, 12, Math.PI), F.blackIron, 0, -0.012, 0, { rz: Math.PI });
  at(new THREE.ConeGeometry(s * 1.3 * H, 0.026 * H, 4), F.blackIron, 0, cy + h / 2 + 0.013, 0, { ry: Math.PI / 4 });
  at(new THREE.BoxGeometry(s * 1.5 * H, h * 0.8 * H, s * 1.5 * H), M.glass, 0, cy, 0, { noShadow: true });
  at(new THREE.ConeGeometry(0.008 * H, 0.03 * H, 6), M.flame, 0, cy + 0.004, 0, { noShadow: true });
  for (const [ox, oz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    at(new THREE.BoxGeometry(0.004 * H, h * H, 0.004 * H), F.blackIron, ox * s * 0.8, cy, oz * s * 0.8);
  at(new THREE.BoxGeometry(s * 1.8 * H, 0.006 * H, s * 1.8 * H), F.blackIron, 0, cy - h / 2, 0);
  return g;
}

/**
 * Ishra the lantern-bearer (FS-RSRDG §G R45): a woman of the Sands in a long robe the colour of the
 * dunes to the ground, a dark wrap over her head and shoulders, her face open under it, a lit hand
 * lantern hung at her side from her left hand. No weapon, no armour: a resident, idle and walk.
 */
export function lanternBearer() {
  const M = materials();
  const F = fabrics();
  const rig = createRig(1.88, { shoulderW: 0.92, torsoW: 0.92, torsoD: 0.94, hipW: 1.04, limbR: 0.9, armR: 0.88, headR: 0.058 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 45, drag: 0.26 });
  const [, hy] = J(rig, "hips");
  // the robe cut as the Confessor's is, to the ground, so a stride keeps the knee inside it
  const robe = { top: hy - 0.005, bottom: 0.016, rTop: [0.1, 0.078], rBottom: [0.15, 0.134], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 64, trail: 0.02, kneeCover: 0.05 };

  torso(rig, F.merchantCanvas, { waist: 0.8 });
  neck(rig, F.skin, { w: 0.85 });
  arms(rig, F.merchantCanvas, { sleeve: (t) => 1 + 0.35 * THREE.MathUtils.smoothstep(t, 0.55, 0.95) });
  legs(rig, F.breeches, { under: robe });
  hands(rig, F.skin, { size: 0.9 });
  boots(rig, F.leatherDark, { top: 0.07 });
  head(rig, F.skin, { jaw: 0.88 });
  face(rig, F.face, F.browDark);
  // the head wrap: a dark hood drawn over the head and down onto the shoulders, the face open
  hood(rig, F.confessorRobe);
  skirt(rig, F.merchantCanvas, robe);
  // a sash of the wrap's dark cloth at the waist
  belt(rig, F.confessorRobe, F.confessorRobe, { r: [0.106, 0.09], dy: 0.01 });
  handLantern(rig, M, F, "L");

  const style = {
    speed: 0.7,
    // the lantern arm hanging a little forward of her side, the other loose
    hold: pose({ upperArmL: [-0.18, 0, 0.12], foreArmL: [-0.25, 0, 0], foreArmR: [-0.15, 0, 0] }),
    walk: { stride: 0.72, knee: 0.85, arms: [0.12, 0.6], lean: 0.02, twist: 0.6 },
    idle: { lean: 0.01 },
  };
  return { rig, style };
}

// ── end FS-RSRDG Ishra ──

/** The merchant's sheet, on a group of its own fetched on demand (ADR-0071 Decision 6): idle only. */
export const MERCHANT = [{ sheet: "npc_merchant", fn: "merchant", build: merchant, group: "merchant", animations: { idle: FOLK_ANIMATIONS.idle } }];

// ── FS-W7RM2 §G R35 (I-W7RM2-10): Brother Wend, the Road's field resident ──────────────────

/** Brother Wend's tones: a habit sun-faded to dun, a hood a shade darker, a grey bundle; his hair is the folk's grey. */
export const WEND_TONES = {
  habit: mix(mix(mix("vellumDark", "barrowBrown", 0.42), "oxbloodText", 0.1), "vellumFaint", 0.15),
  hood: mix(mix("barrowBrown", "vellumDark", 0.3), "barrowDeep", 0.15),
  bundle: mix(mix("slate", "vellumFaint", 0.35), "barrowBrown", 0.2),
};

let WEND = null;

/** Brother Wend's slot materials, painted once per bake. */
function wendFabrics() {
  if (WEND) return WEND;
  const D = THREE.DoubleSide;
  const F = fabrics();
  const T = WEND_TONES;
  WEND = {
    robe: mat(wool(T.habit, { seed: 851, dirt: 0.55 }), { side: D }),
    hood: mat(wool(T.hood, { seed: 853, dirt: 0.5 }), { side: D }),
    hair: F.hairGrey,
    brow: F.browGrey,
    bundle: mat(wool(T.bundle, { seed: 857, dirt: 0.6 }), { side: D }),
  };
  return WEND;
}

/**
 * Brother Wend (FS-W7RM2 §G R35; appearance `road_pilgrim`): the encounter pilgrim's build
 * re-dressed (encounter.js `pilgrim`), a habit sun-faded to dun and frayed at the hem, his hood back
 * on his shoulders, grey-bearded, the staff and gourd, a bundle on his back. The folk's clips.
 */
export function roadPilgrim() {
  const W = wendFabrics();
  return pilgrim({ dress: W, ragged: { teeth: 22, depth: 0.025, seed: 23 }, bundle: W.bundle });
}

/**
 * The Road's folk sheet (FS-W7RM2 §F R32: a bespoke folk sheet, FS-6J5F3 R14), in the folk sheets'
 * group on a page of its own after theirs (lib/pack.mjs `appendPage`), so folk-0 keeps its bytes.
 */
export const ROAD_FOLK = [
  { sheet: "folk_road_pilgrim", fn: "roadPilgrim", build: roadPilgrim, group: "folk", animations: FOLK_ANIMATIONS, appendPage: true },
];
// ── end FS-W7RM2 §G R35 ──────────────────────────────────────────────────────────

// ── FS-R1SG7 §J R43 (I-R1SG7-3): Ain Veshan's folk in desert dress ─────────────────────────

/** Tamsa's tones: undyed pale linen, a paler veil, a cord in the spring's water tint, a copper bowl. */
export const KEEPER_TONES = {
  robe: mix(mix("vellum", "vellumDark", 0.35), "barrowBrown", 0.1),
  veil: mix("pigmentBone", "vellum", 0.15),
  cord: mix(mix("necrotic", "teal", 0.35), "slate", 0.2),
  copper: mix("copper", "ember", 0.15),
  water: mix(mix("necrotic", "slate", 0.45), "teal", 0.1),
};

let KEEPER = null;

/**
 * Tamsa's own materials, painted once per bake on her first build, after the shared sets it reads
 * (so no material any other sheet makes moves in creation order).
 */
function keeperFabrics() {
  if (KEEPER) return KEEPER;
  const D = THREE.DoubleSide;
  const F = fabrics();
  const T = KEEPER_TONES;
  KEEPER = {
    robe: mat(linen(T.robe, { seed: 871, dirt: 0.3 }), { side: D }),
    veil: mat(linen(T.veil, { seed: 873, dirt: 0.15 }), { side: D }),
    cord: mat(linen(T.cord, { seed: 875, dirt: 0.2 }), { rough: 0.9, normal: 1.4 }),
    copper: mat(plate(T.copper, { dents: 0.25, rust: 0, dirt: 0.35, seed: 877 }), { metal: 0.75, rough: 0.42, side: D }),
    water: new THREE.MeshStandardMaterial({ color: color(T.water), roughness: 0.15, metalness: 0 }),
    brow: F.browDark,
  };
  return KEEPER;
}

/** The robe build's body: a little lean, the robe falling straight from the shoulders. */
function robeRig() {
  const rig = createRig(1.9, { shoulderW: 0.95, torsoW: 0.93, torsoD: 0.95, hipW: 1.0, limbR: 0.9, armR: 0.88 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 45, drag: 0.26 });
  return rig;
}

/** The robe, cut as Ishra's is but stopping at the ankle, so the sandals show under its hem. */
const robeCut = (hy) => ({ top: hy - 0.005, bottom: 0.05, rTop: [0.1, 0.078], rBottom: [0.146, 0.13], legFollow: 0.5, panels: true, panelWeight: 0.35, segs: 64, trail: 0.015, kneeCover: 0.05 });

/**
 * Bare feet in sandals: the foot in skin on a dark leather sole, one strap over the instep. Built
 * as a boot's foot is (anatomy.js `boots`), the sole under it the grounded part.
 */
function sandals(rig, skin, leather) {
  const H = rig.H;
  for (const s of ["L", "R"]) {
    const [x, ay] = J(rig, `foot${s}`);
    const foot = rigidTube(
      H,
      [
        { p: [x, ay - 0.008, -0.034], r: [0.024, 0.022] },
        { p: [x, ay - 0.01, -0.018], r: [0.027, 0.027] },
        { p: [x, ay - 0.016, 0.03], r: [0.029, 0.02] },
        { p: [x, ay - 0.024, 0.07], r: [0.025, 0.014] },
        { p: [x, ay - 0.028, 0.09], r: [0.016, 0.01] },
      ],
      { front: [0, 1, 0], segs: 14, steps: 3 },
    );
    foot.computeBoundingBox();
    const b = foot.boundingBox;
    attach(rig, `foot${s}`, foot, skin, [0, 0, 0]);
    const sole = new THREE.BoxGeometry((b.max.x - b.min.x) * 1.12, 0.008 * H, (b.max.z - b.min.z) * 1.06);
    sole.translate((b.min.x + b.max.x) / 2, b.min.y - 0.003 * H, (b.min.z + b.max.z) / 2);
    attach(rig, `foot${s}`, sole, leather, [0, 0, 0], { ground: true });
    const strap = new THREE.BoxGeometry((b.max.x - b.min.x) * 1.08, 0.008 * H, 0.012 * H);
    strap.translate((b.min.x + b.max.x) / 2, (ay - 0.008) * H, 0.035 * H);
    attach(rig, `foot${s}`, strap, leather, [0, 0, 0]);
  }
}

/**
 * The head wrap: a full crown wound over the head and tied off at the brow, the cloth drawn round
 * the sides and the nape with the face open, and its loose end, the tail, thrown back over the left
 * shoulder to hang down the chest. Returns the meshes, for a palette to recolour.
 */
function headWrap(rig, mat) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const [, ny] = J(rig, "neck");
  const r = rig.p.headR;
  const td = rig.p.torsoD;
  const out = [];
  // the crown, full and a little high, tipped back off the brow
  out.push(attach(rig, "head", new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mat, [0, hy + 0.066, hz - 0.008], { sx: 1.16 * r * H, sy: 1.22 * r * H, sz: 1.16 * r * H, rx: -0.22 }));
  // the turn of cloth tied round the brow, the wrap's edge over the face
  const band = new THREE.TorusGeometry(1.13 * r * H, 0.016 * H, 6, 28);
  band.rotateX(Math.PI / 2);
  out.push(attach(rig, "head", band, mat, [0, hy + 0.07, hz - 0.006], { rx: -0.22, sz: 1.04 }));
  // the sides, nape and throat-back, open over the face
  out.push(attach(rig, "head", new THREE.SphereGeometry(r * 1.17 * H, 22, 12, Math.PI / 2 + 0.62, Math.PI * 2 - 1.24, Math.PI * 0.28, Math.PI * 0.42), mat, [0, hy + 0.055, hz - 0.006], { sy: 1.1 }));
  // the tail: from behind the left ear, over the left shoulder, down the chest
  out.push(
    skinTube(
      rig,
      [
        { p: [0.045, hy + 0.04, hz - 0.055], r: [0.02, 0.009], w: { head: 1 } },
        { p: [0.07, hy - 0.005, hz - 0.04], r: [0.022, 0.009], w: { head: 0.6, chest: 0.4 } },
        { p: [0.09, ny - 0.002, -0.012], r: [0.024, 0.009], w: { neck: 0.2, chest: 0.8 } },
        { p: [0.088, ny - 0.04, 0.07 * td], r: [0.024, 0.008], w: { chest: 1 } },
        { p: [0.078, ny - 0.1, 0.098 * td], r: [0.021, 0.007], w: { chest: 1 } },
        { p: [0.072, ny - 0.15, 0.104 * td], r: [0.016, 0.006], w: { chest: 1 } },
      ],
      mat,
      { segs: 8, steps: 4, ground: false, uv: 4 },
    ),
  );
  return out;
}

/**
 * Tamsa's veil: a long fall of fine linen over the head, open at the face, flaring from the crown
 * down over her shoulders as one drape (no neck under it), its back hanging to the small of her
 * back. The shell covers the crown; the drape, skinned from head to chest, takes it on from the
 * ears down and lies open at the front over the robe.
 */
function headVeil(rig, mat) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const [, ny] = J(rig, "neck");
  const R = rig.p.headR;
  const sw = rig.p.shoulderW;
  const td = rig.p.torsoD;
  const open = 0.85;
  const shell = new THREE.SphereGeometry(1.3 * R * H, 22, 8, Math.PI / 2 + open, Math.PI * 2 - 2 * open, 0, Math.PI * 0.5);
  attach(rig, "head", shell, mat, [0, hy + 0.05, hz - 0.002], { sy: 1.1 });
  skinTube(
    rig,
    [
      { p: [0, hy + 0.05, hz - 0.002], r: [1.3 * R, 1.3 * R], w: { head: 1 } },
      { p: [0, hy + 0.0, hz - 0.012], r: [1.38 * R, 1.42 * R], w: { head: 0.75, neck: 0.25 } },
      { p: [0, ny + 0.005, -0.008], r: [0.1 * sw, 0.09 * td], w: { neck: 0.3, chest: 0.7 } },
      { p: [0, ny - 0.045, -0.004], r: [0.148 * sw, 0.104 * td], w: { chest: 1 } },
      { p: [0, ny - 0.09, 0], r: [0.156 * sw, 0.108 * td], w: { chest: 1 } },
    ],
    mat,
    { segs: 24, steps: 4, caps: false, ground: false, uv: 4, arc: [-Math.PI / 2 - (Math.PI - open), -Math.PI / 2 + (Math.PI - open)] },
  );
  hairFall(rig, mat, { length: 0.3, width: 0.1, depth: 0.1, arc: 1.3 });
}

/** A shallow copper bowl of water, two hands across, built around its foot. */
function copperBowl(rig, K) {
  const H = rig.H;
  const g = new THREE.Group();
  const profile = [
    [0, 0],
    [0.034, 0.001],
    [0.06, 0.013],
    [0.076, 0.03],
    [0.08, 0.035],
    [0.075, 0.034],
    [0.059, 0.017],
    [0.033, 0.006],
    [0, 0.005],
  ].map(([x, y]) => new THREE.Vector2(x * H, y * H));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 24), K.copper));
  const water = new THREE.CircleGeometry(0.068 * H, 20);
  water.rotateX(-Math.PI / 2);
  water.translate(0, 0.026 * H, 0);
  g.add(new THREE.Mesh(water, K.water));
  return g;
}

/**
 * Hangs `thing` between both hands as `hold` poses them: on the chest, level, at the midpoint of
 * the palms, so it rides the chest's lean and the hands carry it. The rig is posed to find the
 * spot, then put back as it was.
 */
function holdInBothHands(rig, hold, thing) {
  const H = rig.H;
  const kept = Object.values(rig.bones).map((b) => [b, b.rotation.clone()]);
  const body = [rig.body.position.clone(), rig.body.rotation.clone()];
  applyPose(rig, hold);
  rig.root.updateMatrixWorld(true);
  const palm = (s) => rig.bones[`hand${s}`].localToWorld(new THREE.Vector3(0, -0.04 * H, 0.012 * H));
  const at = palm("L").add(palm("R")).multiplyScalar(0.5);
  const chest = rig.bones.chest;
  thing.position.copy(chest.worldToLocal(at));
  thing.quaternion.copy(chest.getWorldQuaternion(new THREE.Quaternion()).invert());
  chest.add(thing);
  for (const [b, rot] of kept) b.rotation.copy(rot);
  rig.body.position.copy(body[0]);
  rig.body.rotation.copy(body[1]);
  rig.root.updateMatrixWorld(true);
  return thing;
}

/** The robe build's figure, dressed in `dress` (robe, brow), its head covered by `cover`. */
function robeFigure(dress, cover, use = (_slot, meshes) => meshes) {
  const F = fabrics();
  const rig = robeRig();
  const [, hy] = J(rig, "hips");
  const robe = robeCut(hy);
  use("cloth", torso(rig, dress.robe, { waist: 0.85 }));
  neck(rig, F.skin, { w: 0.88 });
  use("cloth", arms(rig, dress.robe, { sleeve: (t) => 1 + 0.4 * THREE.MathUtils.smoothstep(t, 0.55, 0.95) }));
  legs(rig, F.skin, { under: robe });
  hands(rig, F.skin, { size: 0.92 });
  sandals(rig, F.skin, F.leatherDark);
  head(rig, F.skin, { jaw: 0.9 });
  use("brow", face(rig, F.face, dress.brow));
  cover(rig);
  use("cloth", skirt(rig, dress.robe, robe));
  return rig;
}

/** The meshes `build` adds to the rig, for a builder that does not return them. */
function added(rig, build) {
  const before = new Set();
  rig.root.traverse((o) => before.add(o));
  build();
  const out = [];
  rig.root.traverse((o) => o.isMesh && !before.has(o) && out.push(o));
  return out;
}

/** An easy, sandalled gait, a little shorter in the stride than the trousered folk's. */
const ROBE_STYLE = { ...RESIDENT_STYLE, walk: { ...RESIDENT_STYLE.walk, stride: 0.74, knee: 0.9, arms: [0.7, 0.7], twist: 0.7 } };

/**
 * The robe build (FS-R1SG7 §J R43): an ankle-length robe with wide sleeves, a head wrap with its
 * tail over the shoulder, a sash knotted at the right hip, sandals. Each palette dyes the robe
 * (`cloth`) and the wrap and sash (`under`).
 */
function robeResident(palettes) {
  materials();
  fabrics();
  const { P, use, variants } = paletteSlots(palettes);
  const rig = robeFigure({ robe: P.cloth, brow: P.brow }, (r) => use("under", headWrap(r, P.under)), use);
  use("under", added(rig, () => sash(rig, P.under, { side: "R", pad: 0.008 })));
  return { rig, style: ROBE_STYLE, variants };
}

/** Tamsa's hands before her at the waist, cupped under the bowl, the elbows in at her sides. */
const KEEPER_HOLD = pose({
  upperArmL: [-0.18, -0.55, -0.1],
  foreArmL: [-1.05, 0, 0],
  handL: [0.25, 0, -0.3],
  upperArmR: [-0.18, 0.55, 0.1],
  foreArmR: [-1.05, 0, 0],
  handR: [0.25, 0, 0.3],
});

/**
 * Tamsa, the Keeper of the Spring (FS-R1SG7 §J R43; appearance `spring_keeper`): the robe build
 * re-dressed, an undyed pale linen robe, a long head-veil, a cord at the waist in the water's tint,
 * and a shallow copper bowl of water held before her in both hands. A resident: no weapon, no
 * light, nothing amber.
 */
export function springKeeper() {
  materials();
  fabrics();
  const K = keeperFabrics();
  const rig = robeFigure({ robe: K.robe, brow: K.brow }, (r) => headVeil(r, K.veil));
  belt(rig, K.cord, K.cord, { r: [0.112, 0.094], dy: 0.005 });
  // the cord's two ends, hanging at her left hip
  const [, hy] = J(rig, "hips");
  for (const [dx, len] of [
    [0.0, 0.12],
    [0.014, 0.1],
  ])
    attach(rig, "hips", new THREE.CylinderGeometry(0.0035 * rig.H, 0.0035 * rig.H, len * rig.H, 5), K.cord, [0.06 + dx, hy - len / 2, 0.088]);
  holdInBothHands(rig, KEEPER_HOLD, copperBowl(rig, K));
  const style = {
    speed: 0.65,
    hold: KEEPER_HOLD,
    // a slow, careful step: the bowl is full
    walk: { stride: 0.66, knee: 0.85, arms: [0.04, 0.04], lean: 0.0, twist: 0.45 },
    idle: { lean: 0.0 },
  };
  return { rig, style };
}

/**
 * Ain Veshan's folk sheets: the robe build in its three palettes (`sand` the plain clips) and
 * Tamsa's own sheet. In the folk group on a page after folk-1's (lib/pack.mjs `appendPage` tier 2),
 * so neither committed folk page changes its bytes.
 */
export const DESERT_FOLK = [
  { sheet: "folk_resident_robe", fn: "resident", build: () => resident("robe", ["sand", "indigo", "ochre"]) },
  { sheet: "folk_spring_keeper", fn: "springKeeper", build: springKeeper },
].map((f) => ({ ...f, group: "folk", animations: FOLK_ANIMATIONS, appendPage: 2 }));
// ── end FS-R1SG7 §J R43 ──────────────────────────────────────────────────────────

/** The folk as manifest sheets: idle and walk only (FOLK_ANIMATIONS). */
export const FOLK = [
  // each build carries the palettes the hub sends (game-server hub_map.go hubResidents); the
  // first is the plain clips and the client's fallback for any palette the sheet lacks
  { sheet: "folk_resident_trousers", fn: "resident", build: () => resident("trousers", ["rust", "slate"]) },
  { sheet: "folk_resident_skirt", fn: "resident", build: () => resident("skirt", ["green", "flax"]) },
  { sheet: "folk_spirewarden", fn: "spirewarden", build: spirewarden },
  { sheet: "folk_quartermaster", fn: "quartermaster", build: quartermaster },
  { sheet: "folk_confessor", fn: "confessor", build: confessor },
  // Old Mosswick's look (FS-6J5F3 §E R35), from a page of its own after the committed folk-0, so
  // that page keeps its bytes (lib/pack.mjs `appendPage`)
  { sheet: "folk_hermit", fn: "hermit", build: hermit, appendPage: true },
  // FS-RSRDG §G R45 (I-RSRDG-16): Ishra, the Sands' resident, drawn by her appearance `lantern_bearer`
  { sheet: "folk_lantern_bearer", fn: "lanternBearer", build: lanternBearer, appendPage: true },
  // Mother Silt's look (FS-T1V3G, the Fen's resident, appearance `bog_witch`), after the others
  { sheet: "folk_bog_witch", fn: "bogWitch", build: bogWitch, appendPage: true },
].map((f) => ({ ...f, group: "folk", animations: FOLK_ANIMATIONS }));
