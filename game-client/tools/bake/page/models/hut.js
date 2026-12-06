// A field hut's kit (FS-6J5F3 §C R23; client src/render/world/hutKit.ts `KIT`): the cot, the pot
// and the hanging herbs a hermit's hut holds, authored in code (ADR-0021) on the shared materials
// and key light, modelled at life size in metres and scaled 1.5 like the town's furniture
// (interior.js), so they stand beside its `stool`.
//
// One three.js unit is one tile edge (40 world px), so one metre here is 1.5 units, 60 world px.
// +x is world +x, +z is world +y. Each model's origin is the centre of its footprint, the point the
// scene places it on. Footprints, in world px, the kit's spots:
//   cot            72 × 110, its length along its axis (x: runs world x; y: runs world y): a low
//                  plank frame on stub legs, a straw pallet, a rumpled blanket and a rolled bolster
//   pot            about 32 across: an iron cooking pot on three short legs, a ladle in it
//   hanging_herbs  about 32 across: a small drying rack, two uprights and a crossbar, bunches of
//                  herbs hung head-down from it
//
// Nothing here is lit or interactable: no amber.

import * as THREE from "three";
import { fbm, rng, vnoise } from "../noise.js";
import { mix, shade } from "../palette.js";
import { materials, pixelTexture, textured } from "../materials.js";
import { part, rod, scaled, V3 } from "./util.js";

/** Metres to model units: the furniture scale of props.js and interior.js. */
const S = 1.5;

/** The cot's footprint in metres: 72 × 110 world px. */
const COT_W = 72 / 60;
const COT_L = 110 / 60;

const box = (w, h, d, material, o = {}) => part(new THREE.BoxGeometry(w, h, d), material, o);

let HUT = null;

/** The kit's own materials, painted once per bake (seeded). */
function hutMaterials() {
  if (HUT) return HUT;
  const straw = mix(mix("vellumDark", "brass", 0.3), "barrowBrown", 0.25);
  const blanket = mix(mix("barrowBrown", "slate", 0.35), "arcaneDeep", 0.15);
  const herb = mix(mix("arcaneDeep", "vellumDark", 0.3), "barrowBrown", 0.2);
  const herbDry = mix(mix("vellumDark", "barrowBrown", 0.45), "arcaneDeep", 0.15);
  HUT = {
    // straw ticking: long strands, light and dark
    straw: textured(pixelTexture(128, 128, (x, y) => shade(straw, 0.65 + 0.45 * vnoise(x / 1.5, y / 18, 811) + 0.15 * fbm(x / 10, y / 10, 812))), { bump: 0.6 }),
    // coarse wool, darned
    blanket: textured(
      pixelTexture(128, 128, (x, y) => shade(blanket, (0.72 + 0.5 * fbm(x / 12, y / 12, 813)) * ((x + y) % 4 < 2 ? 1 : 0.9) * (vnoise(x / 6, y / 6, 814) > 0.86 ? 0.75 : 1))),
      { bump: 0.35, side: THREE.DoubleSide },
    ),
    herb: textured(pixelTexture(64, 64, (x, y) => shade(herb, 0.6 + 0.6 * vnoise(x / 2, y / 6, 815))), { bump: 0.5 }),
    herbDry: textured(pixelTexture(64, 64, (x, y) => shade(herbDry, 0.6 + 0.6 * vnoise(x / 2, y / 6, 816))), { bump: 0.5 }),
  };
  return HUT;
}

/**
 * The cot: a low frame of rough planks on four stub legs, a straw pallet sagging in it, a blanket
 * thrown over the foot half and rumpled, a rolled bolster at the head. `axis` names the world
 * axis its length runs along; `variant` 1 has the blanket pulled up further.
 */
export function cot(axis, variant = 0) {
  const M = materials();
  const H = hutMaterials();
  const g = new THREE.Group();
  const R = rng(821 + variant);
  // built along x: its length on x, its width on z
  const L = COT_L * 0.96;
  const W = COT_W * 0.86;
  const frameY = 0.2;
  // the rails and the end boards
  for (const sz of [-1, 1]) g.add(box(L, 0.07, 0.05, M.woodDark, { y: frameY, z: sz * (W / 2 - 0.025), ry: (R() - 0.5) * 0.01 }));
  for (const sx of [-1, 1]) g.add(box(0.05, 0.1, W, M.woodDark, { x: sx * (L / 2 - 0.025), y: frameY + 0.015 }));
  // stub legs
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.06, frameY, 0.06, M.woodDark, { x: sx * (L / 2 - 0.04), y: frameY / 2, z: sz * (W / 2 - 0.04) }));
  // the straw pallet, sagging toward the middle and lumped
  const pallet = new THREE.BoxGeometry(L - 0.1, 0.1, W - 0.08, 24, 1, 10);
  const p = pallet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) <= 0) continue;
    const x = p.getX(i);
    const z = p.getZ(i);
    const sag = 0.035 * Math.cos((x / (L / 2)) * (Math.PI / 2)) * Math.cos((z / (W / 2)) * (Math.PI / 2));
    p.setY(i, p.getY(i) - sag + 0.02 * vnoise(x * 6 + 3, z * 6, 823));
  }
  pallet.computeVertexNormals();
  g.add(part(pallet, H.straw, { y: frameY + 0.06 }));
  // the bolster at the head (-x)
  g.add(part(new THREE.CylinderGeometry(0.09, 0.09, W - 0.16, 12), H.straw, { x: -L / 2 + 0.17, y: frameY + 0.15, rx: Math.PI / 2, rz: 0.04 }));
  // the blanket over the foot, its folds a few ridges, a corner hanging over the side
  const cover = variant === 0 ? 0.55 : 0.75;
  const bl = new THREE.PlaneGeometry(L * cover, W + 0.06, 20, 12);
  const b = bl.attributes.position;
  for (let i = 0; i < b.count; i++) {
    const x = b.getX(i);
    const y = b.getY(i);
    const edge = Math.max(0, Math.abs(y) - W / 2 + 0.03);
    b.setZ(i, 0.02 * Math.sin(x * 9 + y * 2 + variant) + 0.015 * vnoise(x * 5, y * 5, 825) - edge * 2.2);
  }
  bl.computeVertexNormals();
  g.add(part(bl, H.blanket, { x: L / 2 - (L * cover) / 2 - 0.03, y: frameY + 0.12, rx: -Math.PI / 2 }));
  if (axis === "y") g.rotation.y = Math.PI / 2;
  return scaled(g, S);
}

/**
 * The pot: a squat iron cauldron on three short legs, a rolled lip and two lugs, a dark broth in
 * it and a wooden ladle leaning on its rim.
 */
export function pot() {
  const M = materials();
  const g = new THREE.Group();
  const legH = 0.08;
  const r = 0.17;
  // the belly: a lathe of a rounded bowl, its lip rolled
  const profile = [
    [0.001, 0],
    [0.08, 0.005],
    [0.14, 0.04],
    [r, 0.11],
    [r - 0.005, 0.18],
    [r - 0.02, 0.215],
    [r - 0.005, 0.225],
    [r - 0.03, 0.23],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(part(new THREE.LatheGeometry(profile, 20), M.iron, { y: legH }));
  // the broth, dark, just under the lip
  g.add(part(new THREE.CylinderGeometry(r - 0.035, r - 0.035, 0.01, 18), M.black, { y: legH + 0.2 }));
  // three legs
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    g.add(rod(V3(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), V3(Math.cos(a) * 0.1, legH + 0.03, Math.sin(a) * 0.1), 0.018, 0.022, M.iron, 6));
  }
  // two lugs at the shoulder
  for (const sx of [-1, 1]) g.add(part(new THREE.TorusGeometry(0.025, 0.008, 5, 10), M.iron, { x: sx * (r + 0.01), y: legH + 0.17, ry: Math.PI / 2 }));
  // the ladle, leaning out over the rim
  g.add(rod(V3(-0.04, legH + 0.12, 0.02), V3(0.16, legH + 0.42, 0.1), 0.012, 0.01, M.wood, 6));
  g.add(part(new THREE.SphereGeometry(0.035, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.wood, { x: -0.05, y: legH + 0.13, z: 0.015 }));
  return scaled(g, S);
}

/**
 * Hanging herbs: a small drying rack, two splayed uprights and a crossbar lashed across their
 * tops, bunches of herbs tied head-down along it, some green, some dried.
 */
export function hangingHerbs() {
  const M = materials();
  const H = hutMaterials();
  const g = new THREE.Group();
  const R = rng(831);
  const top = 0.95;
  const w = 0.42;
  // the uprights, each a pair of legs splayed so the rack stands on its own
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) g.add(rod(V3(sx * w * 0.5, 0, sz * 0.12), V3(sx * w * 0.48, top, 0), 0.016, 0.013, M.woodDark, 6));
  g.add(rod(V3(-w * 0.58, top, 0), V3(w * 0.58, top + 0.01, 0), 0.015, 0.015, M.woodDark, 6));
  // the bunches: tied at the stalk, hanging head-down, each a cone of leaves
  const n = 6;
  for (let i = 0; i < n; i++) {
    const x = -w * 0.45 + (i / (n - 1)) * w * 0.9;
    const len = 0.18 + R() * 0.1;
    const drop = 0.03 + R() * 0.03;
    g.add(rod(V3(x, top, 0), V3(x, top - drop, 0), 0.004, 0.004, M.woodDark, 4));
    const bunch = new THREE.ConeGeometry(0.05 + R() * 0.02, len, 7);
    g.add(part(bunch, i % 3 === 1 ? H.herbDry : H.herb, { x, y: top - drop - len / 2, z: (R() - 0.5) * 0.03, rz: (R() - 0.5) * 0.15 }));
  }
  return scaled(g, S);
}
