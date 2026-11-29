// The cast (FS-2325V §E.3): the playable classes and the run's creatures, each dressed on
// the shared rig and given a movement style for the clips. Rivals reuse the class models.
//
// Heights are in world units (one unit = one tile edge). A player stands about 2 units: under the
// 2.4-unit door lintel, roughly 80 px tall on screen, one tile wide at the shoulders.
//
// Every cast member returns { rig, style }. `style` feeds clips.js: `attack` names the attack,
// `hold` is how the arms carry the weapon (added to idle and walk), `walk` scales the gait.

import * as THREE from "three";
import { materials } from "../materials.js";
import { attach, createRig, ellipsoid, jointAt as J, mount, rigidTube } from "./rig.js";
import { fabrics, retonedFabrics, skinMaterial } from "./fabrics.js";
import { playerHead } from "./raceHeads.js";
import { BODY_BASE_SKIN, RACE_APPEARANCE, RACE_IDS, headBaseTones, toneFor, toneRgb } from "/data/raceAppearance.js";
import { mix, shade } from "../palette.js";
import { variantTones } from "./variantTones.js";
import { ANIMATIONS, pose } from "./clips.js";
import { drawGrip, solveDraw } from "./draw.js";
import {
  arms,
  bareFeet,
  belt,
  bust,
  boneLimbs,
  boots,
  cloak,
  cloakBones,
  face,
  coif,
  cowl,
  faceLocks,
  hair,
  hairFall,
  hands,
  head,
  legs,
  neck,
  overTorso,
  sash,
  shortBeard,
  skirt,
  skirtBones,
  standingCollar,
  torso,
} from "./anatomy.js";
import {
  cleaver,
  curvedSword,
  inHand,
  kiteShield,
  kneeCop,
  limbGuard,
  longbow,
  longsword,
  nasalHelm,
  quiver,
  scabbard,
  sceptre,
  spaulder,
  spikedClub,
  tome,
} from "./gear.js";
import { DEMON_ANIMATIONS, bloodDemon, demon } from "./demon.js";
import { banshee, barrowThrall, blightborn, fadingEyes, ghost, phantom, plagueThrall, shade as shadeWraith, spireWraith, zombie } from "./forlorn.js";
import { BOAR_ANIMATIONS, boar, eliteBoar } from "./boar.js";
import { HOUND_ANIMATIONS, hound } from "./hound.js";
import * as goblins from "./goblin.js";
import { ogre, ogreMauler, ogreTyrant } from "./ogre.js";
import { darkReaper, darkWarrior } from "./darkWarrior.js";
import { cut, dress } from "./look.js";
import { berserker, guardian } from "./warriorLooks.js";
import { pyromancer, spellwarden } from "./mageLooks.js";
import { hunter, shadowRanger } from "./archerLooks.js";
import { duelist, sellsword } from "./mercLooks.js";
import {
  ARCHER_BUILD,
  ARCHER_QUIVER,
  ARCHER_SHEET,
  ARCHER_STYLE,
  BERSERKER_SHEET,
  KNIGHT_BUILD,
  KNIGHT_SHEET,
  KNIGHT_STYLE,
  MERCENARY_BUILD,
  MERCENARY_SHEET,
  MERCENARY_STYLE,
  WIZARD_BUILD,
  WIZARD_SHEET,
  WIZARD_STYLE,
} from "./classStyles.js";

/**
 * A builder's fabrics: today's, or for a player's layered figure (FS-4X983 §H, `player`: `{ race,
 * style, gender, skin, hair }`, the rgb its layer is baked in) the same with its skin in the
 * layer's tone, so the neck, the bare hands and the head take it alike.
 */
function playerFabrics(player) {
  const F = fabrics();
  return player ? { ...F, skin: skinMaterial(player.skin) } : F;
}

/**
 * The Knight: the old guard of the barrow-watch. A conical nasal helm over a mail coif, the face
 * bare beneath it; a long mail hauberk to the knee, open at the front for the saddle, over mail
 * chausses; no plate at all. A heavy oxblood cloak to the calf, a longsword on a plain belt, and a
 * tall kite shield painted per pale in bone and oxblood.
 */
export function knight(look) {
  const M = materials();
  const d = dress(look, { F: fabrics(), M });
  const { F, kit, piece, opts } = d;
  const rig = createRig(...KNIGHT_BUILD);
  rig.hooks = [];
  rig.gender = "male";
  const cloakO = opts("cloak", { length: 0.64, spread: 1.5, flare: 1.3 });
  cloakBones(rig, { length: cloakO.length, drag: 0.34 });
  skirtBones(rig, { stiffness: 55 });
  d.bones(rig);
  const [, hy] = J(rig, "hips");
  const [, ky] = J(rig, "shinL");
  // the hauberk is open across the front by `gap` radians each side of centre
  const openFront = (gap) => [Math.PI / 2 + gap, Math.PI / 2 + Math.PI * 2 - gap];
  const hauberk = opts("hauberk", { top: hy + 0.02, bottom: ky + 0.02, rTop: [0.104, 0.082], rBottom: [0.13, 0.112], legFollow: 0.75, panels: true, panelWeight: 0.3, arc: openFront(0.12), segs: 30 });
  Object.assign(kit, { hy, ky, hauberk, openFront });

  piece("torso", F.mail, {}, (m) => torso(rig, m));
  piece("neck", F.mail, {}, (m) => neck(rig, m));
  piece("arms", F.mail, {}, (m) => arms(rig, m));
  piece("legs", F.mailDark, { under: cut(hauberk) }, (m, o) => legs(rig, m, o));
  piece("hands", F.leatherDark, {}, (m) => hands(rig, m));
  piece("boots", F.leatherDark, { top: 0.1 }, (m, o) => boots(rig, m, o));
  head(rig, F.skin);
  face(rig, F.face, F.browDark);
  piece("coif", F.mailDouble, {}, (m) => coif(rig, m));
  piece("helm", undefined, {}, () => nasalHelm(rig, F));
  piece("hauberk", F.mail, hauberk, (m, o) => skirt(rig, m, o));
  piece("belt", F.leatherDark, { r: [0.106, 0.086], dy: 0.03 }, (m, o) => belt(rig, m, M.brass, o));
  piece("cloak", F.cloakKnight, cloakO, (m, o) => cloak(rig, m, o));
  piece("weapon", undefined, {}, () => inHand(rig, "R").add(longsword(rig, M, F)));
  piece("shield", undefined, {}, (m, o) => kiteShield(rig, "L", F, o));

  return d.finish(rig, KNIGHT_STYLE);
}

export function archer(look) {
  const M = materials();
  const d = dress(look, { F: fabrics(), M });
  const { F, kit, piece, opts } = d;
  const rig = createRig(...ARCHER_BUILD);
  rig.hooks = [];
  rig.gender = "female";
  const cloakO = opts("cloak", { length: 0.56, spread: 1.4, ragged: { teeth: 13, depth: 0.03, seed: 4 } });
  const quiverO = opts("quiver", ARCHER_QUIVER);
  // a look may carry its cloak's drag (`cloak.drag`): the Shadow Ranger's (archerLooks.js)
  cloakBones(rig, { length: cloakO.cutFrom ?? cloakO.length, drag: cloakO.drag ?? 0.36, strap: quiverO.strap });
  skirtBones(rig, { stiffness: 55 });
  d.bones(rig);
  const [, hy] = J(rig, "hips");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  const tunic = opts("tunic", { top: hy + 0.02, bottom: hy - 0.14, rTop: [0.1, 0.077], rBottom: [0.112, 0.094], legFollow: 0.7, panels: true, panelWeight: 0.3 });
  Object.assign(kit, { hy, fy, wy, tunic });

  piece("torso", F.buff, {}, (m) => torso(rig, m));
  piece("neck", F.skin, {}, (m) => neck(rig, m));
  piece("arms", F.rangerNightDark, {}, (m) => arms(rig, m));
  piece("legs", F.rangerHose, { under: cut(tunic) }, (m, o) => legs(rig, m, o));
  piece("hands", F.leather, {}, (m) => hands(rig, m));
  piece("boots", F.leather, { top: 0.21 }, (m, o) => boots(rig, m, o));
  head(rig, F.skin);
  face(rig, F.face, F.browDark);
  // a deep cowl over a shadowed face, its crown drawn back into a long, full point that droops
  const point = { dir: [0, 0.46, -0.89], length: 0.094, droop: 0.4, pinch: 0.55, girth: 5, swell: 0.12 };
  piece("cowl", F.rangerNight, { shade: 2, brow: 0.34, gap: 1.05, point }, (m, o) => cowl(rig, m, o));
  piece("bracers", F.leatherDark, {}, (m) => {
    for (const s of ["L", "R"]) limbGuard(rig, `foreArm${s}`, wy + 0.02, fy - 0.025, [0.034, 0.031], m);
  });
  piece("tunic", F.buff, tunic, (m, o) => skirt(rig, m, o));
  piece("belt", F.leatherDark, { pouch: true }, (m, o) => belt(rig, m, M.brass, o));
  piece("cloak", F.rangerNight, cloakO, (m, o) => cloak(rig, m, o));
  piece("quiver", undefined, quiverO, (m, o) => quiver(rig, M, F, o));
  piece("weapon", undefined, {}, (m, o) => bowInHand(rig, M, F, o));

  return d.finish(rig, ARCHER_STYLE);
}

/**
 * A longbow in the left hand with its live string (the delver archer's, and the Bone Archer's):
 * while a clip draws (`fx.ik`), the right hand travels back along the arrow line and the string
 * follows it (`fx.draw`), an arrow on it when nocked (`fx.arrow`). A spec look hands its own bow
 * in through the weapon's options (`o.bow`, built as `longbow` is and strung by gear.js
 * `liveString`: the archer kit's, FS-1J1CB §Change: Looks v2 R58, R59), and keeps the draw.
 */
function bowInHand(rig, M, F, o = {}) {
  const bowMount = inHand(rig, "L");
  const bow = (o.bow ?? longbow)(rig, M, F, o);
  bowMount.add(bow.group);

  // the string follows the right hand while drawing; the hand is solved onto the arrow line
  // (draw.js)
  const handR = rig.bones.handR;
  const local = drawGrip(rig);
  const tmp = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  rig.hooks.push((r, p) => {
    solveDraw(r, bow.group, p, local);
    tmp.copy(local).applyMatrix4(handR.matrixWorld);
    inv.copy(bow.group.matrixWorld).invert();
    tmp.applyMatrix4(inv);
    bow.update((p.fx.draw ?? 0) > 0.5 ? tmp.clone() : null, (p.fx.arrow ?? 0) > 0.5);
  });
}

/**
 * The Mage, a woman by default: a raven-haired occultist. Her hair is drawn back from a centre
 * parting and falls straight down her back over a low standing collar. A black gown with long
 * trailing sleeves, girdled at the waist, under a scapular in the class's necrotic teal clasped in
 * brass down the chest. A short iron sceptre holds the stone in its prongs, and a black tome hangs
 * from the other hand. Narrower in the shoulder and chest than the men, the waist drawn in; no
 * hat, no hood, no staff, so she reads as neither the ranger's cowl nor the mercenary's bare head.
 */
export function wizard(look, { player = null } = {}) {
  const M = materials();
  const d = dress(look, { F: playerFabrics(player), M, player: !!player });
  const { F, kit, piece, opts } = d;
  const rig = createRig(...WIZARD_BUILD);
  rig.hooks = [];
  rig.gender = "female";
  skirtBones(rig, { stiffness: 38, drag: 0.28 });
  d.bones(rig);
  const [, hy] = J(rig, "hips");
  const [, cy] = J(rig, "chest");
  const td = rig.p.torsoD;
  // the scapular's front and back panels
  const panels = [
    [Math.PI / 2 - 0.5, Math.PI / 2 + 0.5],
    [-Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5],
  ];
  // her figure is drawn at the waist: the gown is cut to it and the skirt only opens from the hip
  const waist = 0.76;
  // the gown's rig (FS-HF0WW § Change: The guard measures a leg through the cloth; the owner,
  // 2026-11-12: "法師跑步會輕微破圖 膝蓋處會凸出衣服"): the thigh carries the cloth over the knee it
  // bends, handing it to the panels from 0.05 H under the knee, so the run's leading knee stays in
  // 64 columns, so the scapular's 10 lie on them one for one (anatomy.js `overSkirt`)
  const robe = opts("gown", {
    top: hy - 0.005,
    bottom: 0.016,
    rTop: [0.108, 0.08],
    rBottom: [0.155, 0.138],
    legFollow: 0.5,
    panels: true,
    panelWeight: 0.35,
    segs: 64,
    trail: 0.02,
    kneeCover: 0.05,
  });
  Object.assign(kit, { hy, cy, td, waist, robe, panels });

  piece("torso", F.robe, { waist, neckW: 0.85 }, (m, o) => torso(rig, m, o));
  piece("neck", F.skin, { w: 0.85 }, (m, o) => neck(rig, m, o));
  piece("arms", F.robe, { sleeve: (t) => 1 + 1.35 * THREE.MathUtils.smoothstep(t, 0.45, 1) }, (m, o) => arms(rig, m, o));
  // the thighs' roots drawn in under her pinched waist too, where the torso alone covers them over
  // the gown's top (the owner, 2026-11-12: "腰部似乎也有一點")
  piece("legs", F.breeches, { under: { ...cut(robe), torso: { waist } } }, (m, o) => legs(rig, m, o));
  piece("hands", F.skin, { size: 0.9 }, (m, o) => hands(rig, m, o));
  piece("boots", F.leatherDark, { top: 0.08 }, (m, o) => boots(rig, m, o));
  // a player's head layer (FS-4X983 R2, R38): the player's race and hairstyle on her jaw
  if (player) d.headLayer(() => (rig.regions = playerHead(rig, d, player, { jaw: 0.88 })));
  else {
    head(rig, F.skin, { jaw: 0.88 });
    face(rig, F.face, F.browRaven);
  }
  d.hair("hair", F.raven, { long: true }, (m, o) => hair(rig, m, o));
  piece("collar", F.scapular, { rise: 0.04, gap: 0.8 }, (m, o) => standingCollar(rig, m, o));
  piece("gown", F.robe, robe, (m, o) => skirt(rig, m, o));
  piece("scapular", F.scapular, {}, (m) => {
    for (const arc of panels) {
      overTorso(rig, m, { from: hy - 0.01, arc, pad: 0.012, waist });
      // cut on the gown's rig, so it moves with it and the black gown never comes out through it
      // (the owner, 2026-11-12: "法袍後面小腿處的裙擺綠色區塊跑動時似乎會被黑色吃掉")
      skirt(rig, m, { top: hy - 0.005, bottom: 0.05, rTop: [0.116, 0.086], rBottom: [0.16, 0.146], arc, over: robe });
    }
  });
  piece("bust", F.scapular, {}, (m) => bust(rig, m));
  d.hair("hairFall", F.raven, { length: 0.3, width: 0.07, depth: 0.098, arc: 0.85 }, (m, o) => hairFall(rig, m, o));
  d.hair("faceLocks", F.raven, {}, (m) => faceLocks(rig, m));
  // the scapular's clasps
  piece("clasps", M.brass, {}, (m) => {
    for (let i = 0; i < 3; i++)
      attach(rig, "chest", new THREE.BoxGeometry(0.018 * rig.H, 0.008 * rig.H, 0.008 * rig.H), m, [0, cy + 0.07 - i * 0.045, 0.086 * td + 0.012 - i * 0.004]);
  });
  piece("belt", F.leatherDark, { r: [0.056, 0.064], dy: 0.07, pouch: true }, (m, o) => belt(rig, m, M.brass, o));
  // the sceptre, or a look's focus (FS-1J1CB R3, R4): the stone glows with the clip (`fx.glow`)
  // in whatever holds it
  const orbMat = d.mat("orb", M.arcane).clone();
  const base = orbMat.emissiveIntensity;
  piece("weapon", orbMat, {}, (m) => inHand(rig, "R").add(sceptre(rig, M, F, m)));
  piece("tome", undefined, {}, () => inHand(rig, "L", { rx: -Math.PI / 2 }).add(tome(rig, F)));
  rig.hooks.push((r, p) => {
    orbMat.emissiveIntensity = base * (p.fx.glow ?? 1);
  });

  return d.finish(rig, WIZARD_STYLE);
}

/**
 * The Mercenary (FS-MAMHR §H): a lightly armoured, strength-and-skill swordsman, a fighter in the
 * open, never a skulker. A fitted quilted arming coat in faded madder, high-collared and skirted
 * to mid-thigh, split at the front; a madder sash at the waist; one blackened steel spaulder on
 * the off-hand shoulder, a steel vambrace on the sword arm and a leather bracer on the other, one
 * knee cop, tall boots. Bareheaded: the hair swept back and tied at the nape, a trimmed beard, so
 * the face and hair carry him. A curved, single-edged dueling sword with a knuckle-bow, an empty
 * scabbard at the hip, no shield, no cloak. Broad in the shoulder and heavy in the arm, so it
 * reads as neither the knight nor the archer.
 */
export function mercenary(look, { hair: withHair = true, player = null } = {}) {
  const d = dress(look, { F: playerFabrics(player), M: materials(), hair: withHair, player: !!player });
  const { F, kit, piece, opts } = d;
  const rig = createRig(...MERCENARY_BUILD);
  rig.hooks = [];
  rig.gender = "male";
  // the coat's panel springs; a look may give a panel its own (the Duelist's robe, mercLooks.js)
  skirtBones(rig, opts("skirtSprings", { stiffness: 55 }));
  d.bones(rig);
  const [, hy] = J(rig, "hips");
  const [, ny] = J(rig, "neck");
  const [, fy] = J(rig, "foreArmL");
  const [, wy] = J(rig, "handL");
  // the coat is open across the front by `gap` radians each side of centre
  const openFront = (gap) => [Math.PI / 2 + gap, Math.PI / 2 + Math.PI * 2 - gap];
  const coat = opts("coat", { top: hy + 0.02, bottom: hy - 0.2, rTop: [0.104, 0.084], rBottom: [0.13, 0.112], legFollow: 0.7, panels: true, panelWeight: 0.35, arc: openFront(0.16), segs: 30 });
  Object.assign(kit, { hy, ny, fy, wy, coat, openFront });

  piece("torso", F.coat, {}, (m) => torso(rig, m));
  piece("neck", F.skin, {}, (m) => neck(rig, m));
  piece("arms", F.coat, { r: 1.06 }, (m, o) => arms(rig, m, o));
  piece("legs", F.breeches, { under: cut(coat) }, (m, o) => legs(rig, m, o));
  piece("hands", F.leatherDark, {}, (m) => hands(rig, m));
  piece("boots", F.leatherDark, { top: 0.22 }, (m, o) => boots(rig, m, o));
  // the head layer (FS-4X983 R2): the skull, its face and brows, the hair and the beard; a
  // player's is the player's race and hairstyle (R38), and marks what the recolour masks (R9)
  d.headLayer(() => {
    if (player) rig.regions = playerHead(rig, d, player, { jaw: 1 });
    else {
      head(rig, F.skin, { markSkull: true });
      face(rig, F.face, F.browDark);
    }
    d.hair("hair", F.hairDark, { tail: true }, (m, o) => hair(rig, m, o));
    d.hair("beard", F.hairDark, { full: 0.8 }, (m, o) => shortBeard(rig, m, o));
  });
  // the coat's standing collar
  piece("collar", F.coat, {}, (m) => {
    const collar = rigidTube(
      rig.H,
      [
        { p: [0, ny - 0.016, 0.002], r: [0.05, 0.05] },
        { p: [0, ny + 0.022, 0.004], r: [0.044, 0.045] },
      ],
      { segs: 18, steps: 2, caps: false, arc: openFront(0.35) },
    );
    attach(rig, "chest", collar, m, [0, 0, 0]);
  });
  // the coat's skirts, split at the front
  piece("coat", F.coat, coat, (m, o) => skirt(rig, m, o));
  piece("sash", F.sash, { side: "R", depth: 0.045 }, (m, o) => sash(rig, m, o));
  piece("spaulder", F.darkSteelDouble, { lames: 3, size: 0.98 }, (m, o) => spaulder(rig, "L", m, o));
  piece("vambrace", F.darkSteel, {}, (m) => limbGuard(rig, "foreArmR", wy + 0.02, fy - 0.03, [0.04, 0.038], m));
  piece("bracer", F.leatherDark, {}, (m) => limbGuard(rig, "foreArmL", wy + 0.02, fy - 0.035, [0.038, 0.035], m));
  piece("kneeCop", F.darkSteel, {}, (m) => kneeCop(rig, "L", m));
  piece("scabbard", undefined, {}, () => scabbard(rig, "L", F));
  piece("weapon", undefined, {}, () => inHand(rig, "R").add(curvedSword(rig, F)));

  return d.finish(rig, MERCENARY_STYLE);
}

/** A skull on the head bone, its jaw on the jaw bone, hostile red light (`eye`) in the sockets. */
function skull(rig, boneMat, eye) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  attach(rig, "head", ellipsoid(r * 0.9 * H, r * 0.95 * H, r * 1.08 * H, 18), boneMat, [0, hy + 0.06, hz - 0.004]);
  attach(rig, "head", ellipsoid(r * 0.78 * H, r * 0.45 * H, r * 0.7 * H, 14), boneMat, [0, hy + 0.028, hz + 0.022]);
  for (const sx of [-1, 1]) {
    attach(rig, "head", ellipsoid(r * 0.3 * H, r * 0.26 * H, r * 0.2 * H, 10), materials().black, [sx * r * 0.36, hy + 0.052, hz + r * 0.86]);
    attach(rig, "head", ellipsoid(r * 0.24 * H, r * 0.2 * H, r * 0.1 * H, 8), eye, [sx * r * 0.36, hy + 0.052, hz + r * 0.97], { noShadow: true });
  }
  const [, jy, jz] = J(rig, "jaw");
  attach(rig, "jaw", ellipsoid(r * 0.62 * H, r * 0.26 * H, r * 0.62 * H, 12), boneMat, [0, jy - 0.012, jz + 0.012]);
  attach(rig, "jaw", ellipsoid(r * 0.45 * H, r * 0.2 * H, r * 0.4 * H, 10), materials().black, [0, jy - 0.002, jz + 0.02]);
}

/**
 * The ghoul's body, bare-handed: a hunched skeleton in grave rags, the skull's sockets lit with
 * `eye`. Shared by the ghoul and the Bone Archer. `legacySkirt` keeps the ghoul's rags on the old
 * weighting it was baked with (clearance.js MIRRORED_LEGACY); a new sheet never asks for it.
 * `variant` names a tiered variant (FS-C8VM7 §H R45) whose bone and rags take its own tones
 * (variantTones.js).
 */
function skeleton({ eye, legacySkirt = false, variant = null }) {
  const F = variant ? retonedFabrics(variantTones(mix, shade, variant)) : fabrics();
  const rig = createRig(1.9, {
    hunch: 1,
    jaw: true,
    torsoW: 0.78,
    torsoD: 0.82,
    shoulderW: 0.94,
    hipW: 0.86,
    headR: 0.058,
    limbR: 0.6,
  });
  rig.hooks = [];
  rig.rest.hunch = [0.42, 0, 0];
  rig.rest.neck = [-0.34, 0, 0];
  rig.rest.head = [-0.12, 0, 0];
  rig.rest.jaw = [0.05, 0, 0];
  cloakBones(rig, { length: 0.34, drag: 0.4, back: 0.065 });
  skirtBones(rig, { stiffness: 50 });
  const [, hy] = J(rig, "hips");

  torso(rig, F.bone, { ribs: true, waist: 0.42 });
  neck(rig, F.bone, { w: 0.62 });
  boneLimbs(rig, F.bone);
  hands(rig, F.bone, { size: 0.82, claws: F.bone });
  bareFeet(rig, F.bone, { size: 0.8 });
  skull(rig, F.bone, eye(rig));
  skirt(rig, F.rag, { top: hy + 0.012, bottom: hy - 0.2, rTop: [0.074, 0.058], rBottom: [0.098, 0.084], legFollow: 0.5, panels: true, ragged: { teeth: 11, depth: 0.07, seed: 3 }, mirrored: legacySkirt });
  cloak(rig, F.rag, { length: 0.34, spread: 0.85, flare: 0.2, back: 0.065, ragged: { teeth: 7, depth: 0.14, seed: 5 } });
  return rig;
}

/** The ghoul's gait and its restless skull, which the Bone Archer keeps: a shambling limp. */
const GHOUL_MOTION = {
  speed: 0.8,
  walk: { stride: 0.72, knee: 1.1, arms: [0.35, 0.35], lean: 0.06, twist: 1.5 },
  // the right step drags
  walkExtra: (i) => pose({ neck: [0.06 * Math.sin((i / 8) * Math.PI * 4), 0, 0.08 * Math.sin((i / 8) * Math.PI * 2)], shinR: [i >= 4 ? 0.12 : 0, 0, 0] }),
  idle: { lean: 0.02 },
  idleExtra: (i, ph) => pose({ neck: [0, 0.18 * Math.sin(ph), 0.1 * Math.sin(ph * 2)] }, {}, { jaw: 0.1 + 0.08 * Math.sin(ph * 2) }),
};

export const ghoul = () => ghoulOf({ legacySkirt: true });

/** The Ghast (FS-C8VM7 §H R45): the ghoul's look in grey-green bone, its rags on its own thighs. */
export const ghast = () => ghoulOf({ variant: "ghast" });

/** The Ravener (R45): the ghoul's look in blood-brown bone and near-black rags. */
export const ravener = () => ghoulOf({ variant: "ravener" });

function ghoulOf({ legacySkirt = false, variant = null }) {
  const M = materials();
  const F = fabrics();
  const rig = skeleton({ eye: () => M.hostileEye, legacySkirt, variant });
  inHand(rig, "R", { rx: 0.2 }).add(cleaver(rig, M, F));

  const style = {
    attack: "chop",
    ...GHOUL_MOTION,
    hold: pose({
      upperArmL: [-0.62, 0, 0.1],
      foreArmL: [-0.5, 0, 0],
      handL: [0.3, 0, 0],
      upperArmR: [-0.4, 0, -0.1],
      foreArmR: [-0.55, 0, 0],
      handR: [0.25, 0, 0],
      neck: [-0.05, 0, 0],
    }),
  };
  return { rig, style };
}

/**
 * The Bone Archer (FS-B4SG9 §E R24): the ghoul's own skeleton, rags and hostile eyes, the cleaver
 * gone and the delver archer's longbow in the left hand with its live string. Idle and walk carry
 * the bow with nothing nocked; the attack is the shot (clips.js `boneShot`), a draw held for the
 * server's wind-up; it dies as the ghoul does, bow in hand, the eyes out by the last frame.
 */
export const boneArcher = () => boneArcherOf();

/** The Ashen Archer (FS-C8VM7 §H R45): the Bone Archer's look in ash-grey bone and soot rags. */
export const ashenArcher = () => boneArcherOf("ashen_archer");

/** The Wight Archer (R45): the Bone Archer's look in a wight's cold grey and black rags. */
export const wightArcher = () => boneArcherOf("wight_archer");

function boneArcherOf(variant = null) {
  const M = materials();
  const F = fabrics();
  const rig = skeleton({ eye: fadingEyes, variant });
  bowInHand(rig, M, F);

  const style = {
    attack: "boneShot",
    ...GHOUL_MOTION,
    hold: BONE_ARCHER_CARRY,
    deathExtra: (i) => pose({}, {}, { eyes: 1 - i / (ANIMATIONS.death.frames - 1) }),
  };
  return { rig, style };
}

/**
 * How the Bone Archer carries the bow: low at the hip in the left hand, the stave stood up and
 * leant a little out from the body, so it shows in all 8 facings (FS-B4SG9 R27) while its upper
 * tip stays under the skull on screen: the sheet's crown, and so its size tier, stay the
 * ghoul's fodder band (a higher or wider carry lifted the crown past a player's). The draw hand
 * hangs empty, as the ghoul's off hand does.
 */
const BONE_ARCHER_CARRY = pose({
  upperArmL: [-0.25, 0, 0.45],
  foreArmL: [-0.35, 0, 0],
  handL: [-0.85, 0.4, 0],
  upperArmR: [-0.4, 0, -0.1],
  foreArmR: [-0.55, 0, 0],
  handR: [0.25, 0, 0],
  neck: [-0.05, 0, 0],
});

/** A troll's head: a low skull, heavy brow, long ears, tusked jaw and small hostile-red eyes. */
function trollHead(rig, mat, F, M) {
  const H = rig.H;
  const [, hy, hz] = J(rig, "head");
  const r = rig.p.headR;
  attach(rig, "head", ellipsoid(r * 1.05 * H, r * 0.9 * H, r * 1.1 * H, 18), mat, [0, hy + 0.045, hz - 0.006]);
  attach(rig, "head", ellipsoid(r * 1.02 * H, r * 0.32 * H, r * 0.45 * H, 14), mat, [0, hy + 0.058, hz + r * 0.72]);
  attach(rig, "head", ellipsoid(r * 0.32 * H, r * 0.32 * H, r * 0.4 * H, 10), mat, [0, hy + 0.035, hz + r * 1.02]);
  for (const sx of [-1, 1]) {
    const ear = new THREE.ConeGeometry(r * 0.28 * H, r * 1.3 * H, 6);
    attach(rig, "head", ear, mat, [sx * r * 1.05, hy + 0.055, hz - 0.004], { rz: -sx * 1.25, rx: -0.3 });
    attach(rig, "head", ellipsoid(r * 0.26 * H, r * 0.17 * H, r * 0.08 * H, 8), M.hostileEye, [sx * r * 0.42, hy + 0.047, hz + r * 0.96], { noShadow: true });
  }
  const [, jy, jz] = J(rig, "jaw");
  attach(rig, "jaw", ellipsoid(r * 0.95 * H, r * 0.42 * H, r * 0.95 * H, 14), mat, [0, jy - 0.012, jz + 0.01]);
  for (const sx of [-1, 1])
    attach(rig, "jaw", new THREE.ConeGeometry(r * 0.13 * H, r * 0.55 * H, 6), F.bone, [sx * r * 0.5, jy + 0.004, jz + r * 0.78], { rx: -0.25 });
}

export const troll = () => trollOf();

/** The Cave Troll (FS-C8VM7 §H R45): the troll's look in cold cave-rock grey. */
export const caveTroll = () => trollOf("cave_troll");

/** The Blood Troll (R45): the troll's look in a brown-black hide with a blood cast. */
export const bloodTroll = () => trollOf("blood_troll");

/**
 * The troll, or a tiered variant of it in its own tones (variantTones.js). The troll itself keeps
 * the old opposite-thigh weighting of its fur (clearance.js KNOWN_CLIPPING), so its pixels do not
 * move; a variant is a new sheet, so its fur is skinned to its own thighs and its legs drawn in
 * under it.
 */
function trollOf(variant = null) {
  const M = materials();
  const F = variant ? retonedFabrics(variantTones(mix, shade, variant)) : fabrics();
  const rig = createRig(2.7, {
    hunch: 1,
    jaw: true,
    hipY: 0.46,
    thigh: 0.2,
    shin: 0.205,
    spine: 0.1,
    neck: 0.1,
    torsoW: 1.45,
    torsoD: 1.3,
    shoulderW: 1.55,
    hipW: 1.25,
    limbR: 1.5,
    armR: 1.7,
    upperArm: 0.2,
    foreArm: 0.195,
    headR: 0.05,
  });
  rig.hooks = [];
  rig.rest.hunch = [0.5, 0, 0];
  rig.rest.neck = [-0.42, 0, 0];
  rig.rest.head = [-0.05, 0, 0];
  rig.rest.upperArmL = [0, 0, 0.3];
  rig.rest.upperArmR = [0, 0, -0.3];
  skirtBones(rig, { stiffness: 50 });
  const [, hy] = J(rig, "hips");

  torso(rig, F.troll, { hump: 0.022, neckW: 1.35 });
  neck(rig, F.troll, { w: 1.55 });
  arms(rig, F.troll, { bulk: 1.15 });
  const furSkirt = { top: hy + 0.02, bottom: hy - 0.19, rTop: [0.128, 0.104], rBottom: [0.15, 0.13], legFollow: 0.55, panels: true, ragged: { teeth: 12, depth: 0.06, seed: 8 }, mirrored: !variant };
  legs(rig, F.troll, variant ? { under: furSkirt } : {});
  hands(rig, F.troll, { size: 1.45, claws: F.bone });
  bareFeet(rig, F.troll, { size: 1.35, claws: F.bone });
  trollHead(rig, F.troll, F, M);
  skirt(rig, F.fur, furSkirt);
  belt(rig, F.leatherDark, F.bone, { r: [0.13, 0.108], dy: 0.03 });
  // a necklace of bones
  const [, ny] = J(rig, "neck");
  const necklace = mount(rig, "chest", [0, ny - 0.03, 0.02]);
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.15 + (0.7 * i) / 8);
    const tooth = new THREE.ConeGeometry(0.008 * rig.H, 0.028 * rig.H, 5);
    const m = new THREE.Mesh(tooth, F.bone);
    m.position.set(Math.cos(a) * 0.075 * rig.H, -Math.sin(a) * 0.02 * rig.H, Math.sin(a) * 0.07 * rig.H);
    m.rotation.x = Math.PI;
    necklace.add(m);
  }
  inHand(rig, "R", { rx: 0.1 }).add(spikedClub(rig, M, F));

  const style = {
    attack: "smash",
    speed: 0.75,
    hold: pose({
      upperArmL: [-0.18, 0, 0.0],
      foreArmL: [-0.35, 0, 0],
      upperArmR: [-0.22, 0, 0.0],
      foreArmR: [-0.55, 0, 0],
      handR: [0.35, 0, 0],
    }),
    walk: { stride: 0.78, knee: 0.85, arms: [0.9, 0.7], lean: 0.08, twist: 1.3 },
    walkExtra: (i) => pose({}, { rz: 0.035 * Math.sin((i / 8) * Math.PI * 2) }),
    idle: { lean: 0.04 },
    idleExtra: (i, ph) => pose({ neck: [0, 0.1 * Math.sin(ph), 0] }, {}, { jaw: 0.08 + 0.05 * Math.sin(ph) }),
  };
  return { rig, style };
}

/**
 * The four classes by sheet stem: the builder (cast.js) and its sheet's options (classStyles.js),
 * shared by the class's own row and its spec looks' rows, so a look is baked as its class is.
 */
const CLASS_ROWS = {
  knight: { build: knight, sheet: KNIGHT_SHEET },
  archer: { build: archer, sheet: ARCHER_SHEET },
  wizard: { build: wizard, sheet: WIZARD_SHEET },
  mercenary: { build: mercenary, sheet: MERCENARY_SHEET },
};

/** The class's own row: sheet `char_<base>_base` in group `<base>`, trimmed. */
function classRow(base) {
  const { build, sheet } = CLASS_ROWS[base];
  return { sheet: `char_${base}_base`, group: base, fn: base, build, ...sheet, trim: true };
}

/** Each class's specializations (FS-E1ZDG ids), by the class's sheet stem (FS-1J1CB R15). */
export const SPEC_LOOKS = {
  knight: ["guardian", "berserker"],
  wizard: ["spellwarden", "pyromancer"],
  archer: ["hunter", "shadow_ranger"],
  mercenary: ["duelist", "sellsword"],
};

/**
 * A spec look's cast row (FS-1J1CB R9, R15): its class's builder dressed in `look` (look.js), as
 * sheet `char_<base>_<spec>` packed alone in group `<base>_<spec>`, with the class's sheet options
 * (its clips, 1.5x) and trimmed as the class is. `module` and `fn` name where the look is authored,
 * for the manifest's provenance; `sheet` adds to the class's sheet options (the Berserker's
 * off-hand clips, R9). The base class's own row is untouched.
 */
export function specRow(base, spec, look, { module, fn, ...sheet } = {}) {
  const c = CLASS_ROWS[base];
  if (!c) throw new Error(`cast: no class "${base}" (one of ${Object.keys(CLASS_ROWS).join(", ")})`);
  if (!SPEC_LOOKS[base].includes(spec)) throw new Error(`cast: ${base} has no spec "${spec}" (one of ${SPEC_LOOKS[base].join(", ")})`);
  return {
    sheet: `char_${base}_${spec}`,
    group: `${base}_${spec}`,
    fn: fn ?? base,
    ...(module ? { module } : {}),
    build: () => c.build(look),
    ...c.sheet,
    ...sheet,
    trim: true,
  };
}

/** A layered figure's genders (FS-4X983 §G) as its sheet names carry them (R11), and as the table names them. */
const GENDERS = { m: "male", f: "female" };

/**
 * The gender each class builder builds today (rig.gender): a layered figure in any other is
 * refused until its build is picked and built (FS-4X983 §G, I-4X983-6), so a name cannot bake
 * another gender's figure under it.
 */
const BUILT_GENDERS = { knight: ["m"], archer: ["f"], wizard: ["f"], mercenary: ["m"] };

/**
 * A layered player figure's cast rows (FS-4X983 §B, §H, ADR-0105): one class look in one gender,
 * as its body sheet `char_<base>_base_<g>` and a head layer `head_<base>_base_<g>_<race>_<style>`
 * for every race and every picked hairstyle (R1, R11, R39), each from the one rig, one frame box
 * and one trim grid (R8: the rows are one `family`, whose union box main.js frames every one of
 * them on), and each with its recolour mask (R9). `layers.pass` says which layer the bake renders
 * (page/characters/layers.js); `layer` and `body` are what the manifest records.
 *
 * Each head is built in its race and hairstyle (raceHeads.js) and baked in its race's base tones,
 * the lightest of its skin shades and hair colours, read from the client's table (R10, R16); the
 * body's skin in the lightest shade of all four races. `layers.tones` records the tones baked.
 *
 * The body and each race's default head sit in the class's resident group (R24, R25), packed after
 * the group's committed page (`appendPage`), so today's whole figure keeps its bytes beside them
 * until the retirement (R44); every other head in its head group `head_<base>_base_<g>_<race>`
 * (R26). Two more rows, `proof_*`, are the R41 proof: the body and the Human default head at
 * today's tones (`GEAR.skin`, `hairDark` for him, `raven` for her), which the bake composites and
 * holds to today's whole figure (`proof`), then drops: never shipped.
 */
export function layeredRows(base, gender) {
  const c = CLASS_ROWS[base];
  if (!c) throw new Error(`cast: no class "${base}" (one of ${Object.keys(CLASS_ROWS).join(", ")})`);
  const g = GENDERS[gender];
  if (!g) throw new Error(`cast: no gender "${gender}" (one of ${Object.keys(GENDERS).join(", ")})`);
  if (!BUILT_GENDERS[base].includes(gender)) throw new Error(`cast: the ${base} is not built in gender "${gender}" (built: ${BUILT_GENDERS[base].join(", ")})`);
  const family = `${base}_base_${gender}`;
  const body = `char_${family}`;
  const human = RACE_APPEARANCE.human;
  const humanStyle = human.hairstyles[human.defaults[g].hairstyle];
  /** A row building the class's figure with a player's head in `race`, `style` and `tones`. */
  const row = (sheet, group, pass, { race, style, tones, layer, ...rest }) => ({
    sheet,
    group,
    fn: base,
    build: () => c.build(undefined, { player: { race, style, gender: g, skin: toneRgb(tones.skin), hair: toneRgb(tones.hair) } }),
    ...c.sheet,
    trim: true,
    ...(group === base ? { appendPage: true } : {}),
    layers: { pass, layer, family, gender: g, race, style, tones, ...rest },
  });
  // the body: a Human default head, of which the body pass keeps only the shared skull (R6)
  const bodyRow = row(body, base, "body", { race: "human", style: humanStyle, layer: "body", tones: { skin: BODY_BASE_SKIN, hair: headBaseTones("human", g).hair } });
  const heads = RACE_IDS.flatMap((race) => {
    const r = RACE_APPEARANCE[race];
    const fallback = r.hairstyles[r.defaults[g].hairstyle];
    return r.hairstyles.map((style) =>
      row(`head_${family}_${race}_${style}`, style === fallback ? base : `head_${family}_${race}`, "head", { race, style, layer: "head", body, tones: headBaseTones(race, g) }),
    );
  });
  // the R41 proof at today's tones, never shipped
  const today = { skin: toneFor(human.skinShades[human.defaults[g].skinShade], g), hair: toneFor(human.hairColours[human.defaults[g].hairColour], g) };
  const proof = { proof: `char_${base}_base`, proofBody: `proof_${body}` };
  const proofRows = [
    row(`proof_${body}`, base, "body", { race: "human", style: humanStyle, layer: "body", tones: today, ...proof }),
    row(`proof_head_${family}_human_${humanStyle}`, base, "head", { race: "human", style: humanStyle, layer: "head", body: `proof_${body}`, tones: today, ...proof }),
  ];
  return [...proofRows, bodyRow, ...heads];
}

/**
 * The cast as manifest sheets. `_base` is the body layer: equipment layers can join it later as
 * `<sheet>_<slot>` sheets sharing its frame size and anchor (FS-2325V §E.6). A creature built in
 * its own module names it (`module`, for the manifest's provenance); one with its own clip
 * lengths carries them (`animations`). The roster (FS-Q14EV §A.3) packs into its own groups, so
 * no existing atlas reflows.
 */
export const CAST = [
  // The four classes (FS-HF0WW, FS-3V7GC), each in its own group; each frame trimmed to its
  // pixels (lib/trim.mjs); each class moved to 1.5× (ADR-0076, the owner's 「感覺可以」) when it
  // was re-baked with the run (FS-HF0WW § Change: Class sheets at 1.5x). Each now sprints and
  // carries no attack on the move (FS-JS7C8 § Change: The knight's sprint, and the
  // attack-on-the-move clips retired R149, R155)
  ...Object.keys(CLASS_ROWS).map((base) => classRow(base)),
  // the specialization looks (FS-1J1CB §A, R15): each its class re-dressed, alone in its own group
  specRow("knight", "guardian", guardian, { module: "warriorLooks", fn: "guardian" }),
  specRow("knight", "berserker", berserker, { module: "warriorLooks", fn: "berserker", animations: BERSERKER_SHEET.animations }),
  specRow("wizard", "spellwarden", spellwarden, { module: "mageLooks", fn: "spellwarden" }),
  specRow("wizard", "pyromancer", pyromancer, { module: "mageLooks", fn: "pyromancer" }),
  specRow("archer", "hunter", hunter, { module: "archerLooks", fn: "hunter" }),
  specRow("archer", "shadow_ranger", shadowRanger, { module: "archerLooks", fn: "shadowRanger" }),
  specRow("mercenary", "duelist", duelist, { module: "mercLooks", fn: "duelist" }),
  specRow("mercenary", "sellsword", sellsword, { module: "mercLooks", fn: "sellsword" }),
  // the layered figures (FS-4X983 I-4X983-2, I-4X983-5): the mercenary's and the wizard's base looks
  // in their genders today, with every race's every picked hairstyle, beside their whole figures (R44)
  ...layeredRows("mercenary", "m"),
  ...layeredRows("wizard", "f"),
  { sheet: "creature_ghoul_base", group: "creatures", fn: "ghoul", build: ghoul },
  { sheet: "creature_troll_base", group: "creatures", fn: "troll", build: troll },
  // the Bone Archer (FS-B4SG9 §E R24, R25): the ghoul holding a bow, in the group the run already holds
  { sheet: "creature_bone_archer_base", group: "creatures", fn: "boneArcher", build: boneArcher },
  { sheet: "creature_demon_base", group: "boss", fn: "demon", module: "demon", build: demon, animations: DEMON_ANIMATIONS },
  // the blood demon (FS-VHGE7 §E R36, §F R42): the second boss, a variant on the demon rig, in a group of its own so most runs never load it
  { sheet: "creature_blood_demon_base", group: "blood_demon", fn: "bloodDemon", module: "demon", build: bloodDemon, animations: DEMON_ANIMATIONS },
  // the Forlorn Forest's dead (FS-3QHQZ §C R29), packed in their own group so no atlas reflows
  { sheet: "creature_zombie_base", group: "fodder", fn: "zombie", module: "forlorn", build: zombie },
  { sheet: "creature_ghost_base", group: "fodder", fn: "ghost", module: "forlorn", build: ghost },
  // the Spire's own dead (FS-M8CSE §H R37, R38): the Forest's two re-toned, in the group the run already holds
  { sheet: "creature_barrow_thrall_base", group: "creatures", fn: "barrowThrall", module: "forlorn", build: barrowThrall },
  { sheet: "creature_spire_wraith_base", group: "creatures", fn: "spireWraith", module: "forlorn", build: spireWraith },
  // The old families' tiered variants (FS-C8VM7 §H R45, §G R41): each its family's look baked in a
  // deeper shade with the step (variantTones.js), each in an on-demand group of its own named by
  // its variant id, so no existing atlas reflows
  { sheet: "creature_ghast_base", group: "ghast", fn: "ghast", build: ghast },
  { sheet: "creature_ravener_base", group: "ravener", fn: "ravener", build: ravener },
  { sheet: "creature_ashen_archer_base", group: "ashen_archer", fn: "ashenArcher", build: ashenArcher },
  { sheet: "creature_wight_archer_base", group: "wight_archer", fn: "wightArcher", build: wightArcher },
  { sheet: "creature_cave_troll_base", group: "cave_troll", fn: "caveTroll", build: caveTroll },
  { sheet: "creature_blood_troll_base", group: "blood_troll", fn: "bloodTroll", build: bloodTroll },
  { sheet: "creature_plague_thrall_base", group: "plague_thrall", fn: "plagueThrall", module: "forlorn", build: plagueThrall },
  { sheet: "creature_blightborn_base", group: "blightborn", fn: "blightborn", module: "forlorn", build: blightborn },
  { sheet: "creature_shade_base", group: "shade", fn: "shade", module: "forlorn", build: shadeWraith },
  { sheet: "creature_phantom_base", group: "phantom", fn: "phantom", module: "forlorn", build: phantom },
  { sheet: "creature_banshee_base", group: "banshee", fn: "banshee", module: "forlorn", build: banshee },
  // The goblin family (FS-C8VM7 §H R46), a new rig: each variant's two looks, blade and blade +
  // shield, in one group named by the variant (R41), the higher steps its recolours
  { sheet: "creature_goblin_base", group: "goblin", fn: "goblin", module: "goblin", build: goblins.goblin },
  { sheet: "creature_goblin_shield_base", group: "goblin", fn: "goblinShield", module: "goblin", build: goblins.goblinShield },
  { sheet: "creature_goblin_cutthroat_base", group: "goblin_cutthroat", fn: "goblinCutthroat", module: "goblin", build: goblins.goblinCutthroat },
  { sheet: "creature_goblin_cutthroat_shield_base", group: "goblin_cutthroat", fn: "goblinCutthroatShield", module: "goblin", build: goblins.goblinCutthroatShield },
  { sheet: "creature_goblin_reaver_base", group: "goblin_reaver", fn: "goblinReaver", module: "goblin", build: goblins.goblinReaver },
  { sheet: "creature_goblin_reaver_shield_base", group: "goblin_reaver", fn: "goblinReaverShield", module: "goblin", build: goblins.goblinReaverShield },
  { sheet: "creature_goblin_warchief_base", group: "goblin_warchief", fn: "goblinWarchief", module: "goblin", build: goblins.goblinWarchief },
  { sheet: "creature_goblin_warchief_shield_base", group: "goblin_warchief", fn: "goblinWarchiefShield", module: "goblin", build: goblins.goblinWarchiefShield },
  // The ogre family (R46), a new rig at the top of the brute band, each variant in its own group
  { sheet: "creature_ogre_base", group: "ogre", fn: "ogre", module: "ogre", build: ogre },
  { sheet: "creature_ogre_mauler_base", group: "ogre_mauler", fn: "ogreMauler", module: "ogre", build: ogreMauler },
  { sheet: "creature_ogre_tyrant_base", group: "ogre_tyrant", fn: "ogreTyrant", module: "ogre", build: ogreTyrant },
  // The dark warrior family (R46), a new rig in the brute band, each variant in its own group
  { sheet: "creature_dark_warrior_base", group: "dark_warrior", fn: "darkWarrior", module: "darkWarrior", build: darkWarrior },
  { sheet: "creature_dark_reaper_base", group: "dark_reaper", fn: "darkReaper", module: "darkWarrior", build: darkReaper },
  // Gentle Meadows' boar and its elite (FS-X2F2H §H R61), on the quadruped rig, in their own group
  { sheet: "creature_boar_base", group: "wildlife", fn: "boar", module: "boar", build: boar, animations: BOAR_ANIMATIONS },
  { sheet: "creature_boar_elite", group: "wildlife", fn: "eliteBoar", module: "boar", build: eliteBoar, animations: BOAR_ANIMATIONS },
  // the archer's hound (FS-X2CMM §I R47), on the quadruped rig, in a group of its own (resident: no scene table names it)
  { sheet: "creature_hound_base", group: "hound", fn: "hound", module: "hound", build: hound, animations: HOUND_ANIMATIONS },
];
