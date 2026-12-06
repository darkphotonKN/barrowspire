// The Wayfarers' Road's bandits (FS-W7RM2 §G R34, ADR-0021): five whole-figure looks built from the
// encounter cast (encounter.js), the town's human re-outfitted on the shared rig (ADR-0105
// Decision 5: no layered figure), under the design guideline's outlaw clause: the shared face with
// eyes never emissive, worn leather, wool, hide and rusted iron from the warm, desaturated end of
// BARROW, and one blood-red cloth accent each, dyed darker than a player's heraldic oxblood.
//
//  - cutthroat `a`: hooded, a leather jerkin, a long knife, a blood-red sash. `b`: bareheaded under
//    an iron skullcap, a blood-red bandana over the lower face, a short sword.
//  - archer `a`: a blood-red hood and short cloak, a short bow, a hip quiver. `b`: an iron kettle
//    helm, a brigandine, the same bow, a blood-red sash. The archer class's draw and loose, the
//    arrow away on the strike key.
//  - brute `a`: broad, a rusted nasal helm, a hide mantle over mail, a blood-red sash, a
//    long-hafted two-hand axe. Brute tier.
//
// A sheet's second look re-dresses the same rig as the encounter cast's variants do: its clips
// follow the first look's as `<anim>_<letter>` (`idle_b`), so the client's `variantLooks` reads
// `bandit_cutthroat_b` off `npc_bandit_cutthroat`. One group, `bandits` (FS-W7RM2 §F R32).

import * as THREE from "three";
import { materials } from "../materials.js";
import { mix } from "../palette.js";
import { attach, createRig, jointAt as J, mount } from "./rig.js";
import { encounterFabrics, fabrics, leather, mat, paint, pf, wool } from "./fabrics.js";
import { KNIGHT_STYLE, MERCENARY_STYLE, ARCHER_STYLE, REST_ARM, REST_BLADE, REST_ELBOW } from "./classStyles.js";
import { pose } from "./clips.js";
import { arms, belt, boots, capelet, cloak, cloakBones, cowl, face, hands, head, legs, neck, overTorso, sash, skirt, skirtBones, torso } from "./anatomy.js";
import { inHand, limbGuard, nasalHelm, placed, rod } from "./gear.js";
import { heavyAxe } from "./warriorKit.js";
import { falchion } from "./mercKit.js";
import { recurve } from "./archerKit.js";
import { bowInHand } from "./cast.js";
import { ENCOUNTER_ANIMATIONS, longKnife, scarf, shortBeardMeshes } from "./encounter.js";
import { cut } from "./look.js";

// --- the outlaws' cloth (the outlaw clause) -------------------------------------------------------

/**
 * The outlaws' tones. `red` is the clause's one red: oxblood dyed down toward umber and charcoal, so
 * it is always darker than a player's heraldic `oxblood` (bandits.test.mjs holds it so).
 */
export const BANDIT_TONES = {
  red: mix(mix("oxblood", "umber", 0.3), "charcoal", 0.14),
  jerkin: mix(mix("barrowBrown", "barrowDeep", 0.45), "umber", 0.15),
  hood: mix(mix("barrowBrown", "slate", 0.25), "barrowDeep", 0.2),
  slateLeather: mix(mix("slate", "barrowDeep", 0.5), "umber", 0.2),
  tunic: mix(mix("barrowDeep", "slate", 0.3), "vellumFaint", 0.1),
  brigandine: mix(mix("barrowDeep", "umber", 0.35), "slate", 0.15),
  hide: mix(mix("barrowBrown", "barrowDeep", 0.35), "vellumFaint", 0.08),
};

/** Brigandine: dyed leather over small plates, its rivets in staggered rows. */
function brigandine(tone, seed) {
  return paint(
    (x, y) => {
      const row = Math.floor(y / 10);
      const off = (row % 2) * 6;
      const dx = ((x + off) % 12) - 6;
      const dy = (y % 10) - 5;
      const rivet = Math.max(0, 1 - Math.hypot(dx, dy) / 1.6);
      const plateEdge = Math.abs(dy) > 4 ? 0.7 : 1;
      const h = 0.45 + 0.4 * rivet - (plateEdge < 1 ? 0.15 : 0);
      const c = rivet > 0.2 ? mix("slate", "barrowDeep", 0.4) : tone.map((v) => v * (0.78 + 0.3 * pf(x, y, 16, seed)) * plateEdge);
      return { c, h };
    },
    { strength: 1.6 },
  );
}

let SET = null;

/** The outlaws' materials, painted once per bake. */
export function banditFabrics() {
  if (SET) return SET;
  const D = THREE.DoubleSide;
  const T = BANDIT_TONES;
  SET = {
    red: mat(wool(T.red, { seed: 801, dirt: 0.5 }), { side: D }),
    jerkin: mat(leather(T.jerkin, { seed: 803, dirt: 0.6 }), { rough: 0.72, side: D }),
    hood: mat(wool(T.hood, { seed: 805, dirt: 0.55 }), { side: D }),
    slateLeather: mat(leather(T.slateLeather, { seed: 807, dirt: 0.6 }), { rough: 0.72, side: D }),
    tunic: mat(wool(T.tunic, { seed: 809, dirt: 0.5 }), { side: D }),
    brigandine: mat(brigandine(T.brigandine, 811), { rough: 0.7, side: D }),
    hide: mat(leather(T.hide, { seed: 813, dirt: 0.7 }), { rough: 0.85, side: D }),
  };
  return SET;
}

// --- looks --------------------------------------------------------------------------------------

/** The meshes `build` adds to the rig. */
function added(rig, build) {
  const before = new Set();
  rig.root.traverse((o) => o.isMesh && before.add(o));
  build();
  const out = [];
  rig.root.traverse((o) => o.isMesh && !before.has(o) && out.push(o));
  return out;
}

/** Marks meshes as a helm (bandits.test.mjs: "some wear helmets"). */
const helm = (meshes) => {
  for (const m of meshes) m.userData.helm = true;
  return meshes;
};

/**
 * A sheet's looks on one rig: the first shows `shown.a` and wears each slot's first material, the
 * next `shown.b` and its second, as the encounter cast's variants re-dress (encounter.js
 * `variantsOf`). `slots` names the meshes by the material they were built in: `{ jerkin: [a, b] }`.
 */
function looksOf(rig, letters, shown, slots = {}) {
  const worn = Object.fromEntries(Object.keys(slots).map((s) => [s, []]));
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    for (const [s, [first]] of Object.entries(slots)) if (o.material === first) worn[s].push(o);
  });
  return letters.map((letter, k) => ({
    name: letter,
    dress: () => {
      for (const [s, mats] of Object.entries(slots)) for (const m of worn[s]) m.material = mats[k];
      for (const [l, meshes] of Object.entries(shown)) for (const m of meshes) m.visible = l === letter;
    },
  }));
}

/** A dome of iron over the crown with a riveted rim: the cutthroat's skullcap. */
function skullcap(rig, iron, rim) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  return helm([
    attach(rig, "head", new THREE.SphereGeometry(r * 1.13 * H, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), iron, [0, hy + 0.05, hz - 0.004], { rx: -0.1 }),
    attach(rig, "head", new THREE.TorusGeometry(r * 1.03 * H, 0.0045 * H, 5, 22), rim, [0, hy + 0.068, hz - 0.004], { rx: Math.PI / 2 - 0.1 }),
  ]);
}

/** An iron kettle helm: a round dome over a broad brim that sheds rain and arrows. */
function kettleHelm(rig, iron, rim) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  const at = [0, hy + 0.06, hz - 0.004];
  return helm([
    attach(rig, "head", new THREE.SphereGeometry(r * 1.14 * H, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.5), iron, at, { rx: -0.08 }),
    attach(rig, "head", new THREE.CylinderGeometry(r * 1.16 * H, r * 1.85 * H, 0.022 * H, 22, 1, true), iron, [0, hy + 0.05, hz - 0.004], { rx: -0.08 }),
    attach(rig, "head", new THREE.TorusGeometry(r * 1.84 * H, 0.004 * H, 4, 24), rim, [0, hy + 0.039, hz - 0.004], { rx: Math.PI / 2 - 0.08 }),
    attach(rig, "head", new THREE.TorusGeometry(r * 1.12 * H, 0.004 * H, 4, 22), rim, [0, hy + 0.062, hz - 0.004], { rx: Math.PI / 2 - 0.08 }),
  ]);
}

/** A quiver on the right hip, hung slanting back from the belt, its fletching up. */
function hipQuiver(rig, M, F, B) {
  const H = rig.H;
  const [, hy] = J(rig, "hips");
  const g = mount(rig, "hips", [-0.12 * rig.p.hipW, hy - 0.02, -0.02], { rx: -0.32, rz: -0.12 });
  g.add(placed(new THREE.CylinderGeometry(0.026 * H, 0.021 * H, 0.2 * H, 10), F.leatherDark, 0, -0.06 * H, 0));
  g.add(placed(new THREE.TorusGeometry(0.026 * H, 0.004 * H, 4, 12), F.blackIron, 0, 0.04 * H, 0, Math.PI / 2));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const x = Math.cos(a) * 0.012 * H;
    const z = Math.sin(a) * 0.012 * H;
    g.add(placed(new THREE.CylinderGeometry(0.0025 * H, 0.0025 * H, 0.06 * H, 4), M.wood, x, 0.07 * H, z));
    g.add(placed(new THREE.BoxGeometry(0.012 * H, 0.04 * H, 0.002 * H), B.hood, x, 0.095 * H, z, 0, a, 0));
  }
}

/** The short bow every bandit archer carries: the archer kit's recurve, in plain wood and rawhide. */
const shortBow = (rig, M, F) => recurve(rig, M, F, { wood: M.woodDark, horn: F.horn, grip: F.rawhide, sinew: F.sinew });

/**
 * The long-hafted axe the brute swings two-handed: the Berserker's bearded head (warriorKit.js
 * `heavyAxe`) on a haft run on past his fist to an iron-shod butt, rusted and dull.
 */
function longAxe(rig, M, F) {
  const H = rig.H;
  const g = heavyAxe(rig, { wood: M.woodDark, cord: F.cord, iron: F.rustIron, edge: F.blackIron });
  const extra = 0.3 * H;
  g.add(placed(rod(0.0128 * H, 0.0118 * H, extra, 10), M.woodDark, 0, 0, -0.07 * H - extra / 2));
  g.add(placed(rod(0.014 * H, 0.014 * H, 0.03 * H, 10), F.rustIron, 0, 0, -0.07 * H - extra));
  return g;
}

/** The bandits' common body: jerkin and skirts over breeches, boots, the shared face, a belt. */
function outlawBody(rig, F, { jerkin, sleeves, skirtCut, bracers = true }) {
  const [, hy] = J(rig, "hips");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  torso(rig, jerkin);
  neck(rig, F.skin);
  arms(rig, sleeves);
  hands(rig, F.leatherDark);
  legs(rig, F.breeches, { under: cut(skirtCut) });
  boots(rig, F.leatherDark, { top: 0.21 });
  head(rig, F.skin);
  // the shared human face (FS-67QQY), its eyes painted, never emissive (the outlaw clause)
  face(rig, F.face, F.browDark);
  skirt(rig, jerkin, skirtCut);
  overTorso(rig, jerkin, { from: hy + 0.06, pad: 0.008 });
  belt(rig, F.leatherDark, F.blackIron, { r: [0.108, 0.088], dy: 0.03, pouch: true });
  if (bracers) for (const s of ["L", "R"]) limbGuard(rig, `foreArm${s}`, wy + 0.02, fy - 0.035, [0.038, 0.035], F.leatherDark);
}

/** A skirt to mid-thigh, split at the front, on the rig's hips. */
const jerkinCut = (hy, o = {}) => ({ top: hy + 0.02, bottom: hy - 0.17, rTop: [0.104, 0.082], rBottom: [0.124, 0.104], legFollow: 0.7, panels: true, panelWeight: 0.35, segs: 30, ...o });

/**
 * The bandit cutthroat (FS-W7RM2 §G R34), the encounter cutthroat's build re-outfitted: lean and
 * quick, the mercenary's carry and drawing cut. `a` hooded in a leather jerkin, a long knife, a
 * blood-red sash; `b` in slate leathers under an iron skullcap, a blood-red bandana over his mouth
 * and nose, a short sword.
 */
export function banditCutthroat() {
  const F = fabrics();
  const E = encounterFabrics();
  const B = banditFabrics();
  const rig = createRig(1.94, { shoulderW: 1.02, torsoW: 0.96, torsoD: 0.96, hipW: 0.95, limbR: 0.96, armR: 0.98 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 55 });
  const [, hy] = J(rig, "hips");
  outlawBody(rig, F, { jerkin: B.jerkin, sleeves: F.hunterWool, skirtCut: jerkinCut(hy) });
  const beard = shortBeardMeshes(rig, F.hairDark, 0.9);
  const hooded = added(rig, () =>
    cowl(rig, B.hood, { shade: 1, brow: 0.42, gap: 1.0, reach: 0.012, point: { dir: [0, 0.3, -0.95], length: 0.05, droop: 0.7, pinch: 0.75, girth: 2.4 } }),
  );
  const red = added(rig, () => sash(rig, B.red, { side: "L", depth: 0.05 }));
  const cap = skullcap(rig, F.blackIron, F.rustIron);
  const bandana = [scarf(rig, B.red)];
  const hand = inHand(rig, "R");
  const knife = longKnife(rig, E.dagger, F);
  const sword = falchion(rig, { steel: E.dagger, edge: E.dagger, iron: F.blackIron, grip: F.leatherDark });
  hand.add(knife, sword);
  rig.hooks.push(() => {
    sword.visible = cap[0].visible;
    knife.visible = !sword.visible;
  });
  const style = { ...MERCENARY_STYLE, speed: 1.1, walk: { stride: 1.0, arms: [0.7, 0.45], lean: 0.1, twist: 0.9 }, idle: { lean: 0.06 } };
  const variants = looksOf(rig, ["a", "b"], { a: [...beard, ...hooded, ...red], b: [...cap, ...bandana] }, { jerkin: [B.jerkin, B.slateLeather] });
  return { rig, style, variants };
}

/**
 * The bandit archer (R34): spare, the archer class's carry and its draw and loose (`shot`), the
 * arrow released on the strike key. `a` under a blood-red hood and short cloak, a wool tunic; `b`
 * in an iron kettle helm and a riveted brigandine, a blood-red sash. Both the short bow and a quiver
 * on the right hip.
 */
export function banditArcher() {
  const M = materials();
  const F = fabrics();
  const B = banditFabrics();
  const rig = createRig(1.94, { shoulderW: 1.0, torsoW: 0.95, torsoD: 0.95, hipW: 0.95, limbR: 0.94, armR: 0.95 });
  rig.hooks = [];
  cloakBones(rig, { length: 0.3, drag: 0.32 });
  skirtBones(rig, { stiffness: 55 });
  const [, hy] = J(rig, "hips");
  outlawBody(rig, F, { jerkin: B.tunic, sleeves: F.hunterWool, skirtCut: jerkinCut(hy, { bottom: hy - 0.15 }) });
  const beard = shortBeardMeshes(rig, F.hairBrown, 0.7);
  const hooded = added(rig, () => {
    cowl(rig, B.red, { shade: 1, brow: 0.4, gap: 1.05, reach: 0.012, point: { dir: [0, 0.4, -0.9], length: 0.06, droop: 0.6, pinch: 0.7, girth: 2.6 } });
    cloak(rig, B.red, { length: 0.3, spread: 1.3, ragged: { teeth: 11, depth: 0.03, seed: 17 } });
  });
  const kettle = kettleHelm(rig, F.blackIron, F.rustIron);
  const red = added(rig, () => sash(rig, B.red, { side: "L", depth: 0.05 }));
  hipQuiver(rig, M, F, B);
  bowInHand(rig, M, F, { bow: shortBow });
  const style = { ...ARCHER_STYLE, speed: 1.0, walk: { arms: [0.7, 1], lean: 0.08 }, idle: { lean: 0.05 } };
  const variants = looksOf(rig, ["a", "b"], { a: [...beard, ...hooded], b: [...kettle, ...red] }, { tunic: [B.tunic, B.brigandine] });
  return { rig, style, variants };
}

/** The brute's carry: the long axe held under its head in his right fist, the head low and ahead, the haft trailing up behind his arm. */
const BRUTE_HOLD = pose({
  upperArmL: [REST_ARM[0], 0, 0.16],
  foreArmL: [-0.35, 0, 0],
  upperArmR: [REST_ARM[0] - 0.1, 0, -0.16],
  foreArmR: REST_ELBOW,
  handR: [REST_BLADE[0] - 0.15, 0, 0],
});

/**
 * The bandit brute (R34), always elite: broad and heavy in a mail hauberk to the knee under a hide
 * mantle, a rusted nasal helm, a blood-red sash, the long axe. Brute tier: the client draws him at
 * 1.4x a player's height (FS-W7RM2 §F R31). The knight's heavy cut, his free fist up before him.
 */
export function banditBrute() {
  const M = materials();
  const F = fabrics();
  const B = banditFabrics();
  const rig = createRig(2.06, { shoulderW: 1.24, torsoW: 1.2, torsoD: 1.14, hipW: 1.08, limbR: 1.16, armR: 1.2, headR: 0.06 });
  rig.hooks = [];
  skirtBones(rig, { stiffness: 55 });
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  const hauberk = { top: hy + 0.02, bottom: ky + 0.03, rTop: [0.106, 0.084], rBottom: [0.13, 0.112], legFollow: 0.75, panels: true, panelWeight: 0.3, segs: 32 };
  torso(rig, F.mailDark);
  neck(rig, F.skin, { w: 1.1 });
  arms(rig, F.mailDark);
  hands(rig, F.leatherDark);
  legs(rig, F.breeches, { under: cut(hauberk) });
  boots(rig, F.leatherDark, { top: 0.18 });
  head(rig, F.skin, { jaw: 1.08 });
  face(rig, F.face, F.browDark);
  shortBeardMeshes(rig, F.hairDark, 1.5);
  helm(added(rig, () => nasalHelm(rig, { darkSteel: F.rustIron, blackIron: F.blackIron })));
  skirt(rig, F.mailDark, hauberk);
  // the hide mantle over his shoulders, its fur turned in, its edge ragged over the mail
  capelet(rig, B.hide);
  overTorso(rig, B.hide, { from: J(rig, "chest")[1] + 0.02, pad: 0.02 });
  belt(rig, F.leatherDark, F.blackIron, { r: [0.112, 0.092], dy: 0.03 });
  sash(rig, B.red, { side: "L", depth: 0.06, pad: 0.01 });
  for (const s of ["L", "R"]) limbGuard(rig, `foreArm${s}`, wy + 0.02, fy - 0.03, [0.044, 0.041], F.leatherDark);
  inHand(rig, "R").add(longAxe(rig, M, F));
  const style = {
    ...KNIGHT_STYLE,
    speed: 0.8,
    hold: BRUTE_HOLD,
    walk: { arms: [0.5, 0.45], lean: 0.05, stride: 0.82, twist: 1.2 },
    idle: { lean: 0.04 },
  };
  return { rig, style };
}

/**
 * The bandits as manifest sheets (FS-W7RM2 §G R34), on group `bandits` (§F R32), which the Road
 * preloads; `letters` are the looks each carries, the first on the plain clips, as the server's
 * `BanditLooks` name them (game-service bandits.go). Trimmed at 1x as the encounter cast is.
 */
export const BANDITS = [
  { sheet: "npc_bandit_cutthroat", fn: "banditCutthroat", build: banditCutthroat, letters: ["a", "b"] },
  { sheet: "npc_bandit_archer", fn: "banditArcher", build: banditArcher, letters: ["a", "b"] },
  { sheet: "npc_bandit_brute", fn: "banditBrute", build: banditBrute, letters: ["a"] },
].map((c) => ({ ...c, group: "bandits", animations: ENCOUNTER_ANIMATIONS, trim: true }));
