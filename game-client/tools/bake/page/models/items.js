// Item icons for the container view (FS-2325V §B.4, §D): each item modelled small, laid on the
// ground plane, and baked centred in a fixed square slot with its own shadow. `generic` is the
// fallback for any item with no mapped icon.
//
// Icon names are categories, not item names: slice 4 maps a server item onto one of these by its
// fields (weapon_type, armor_slot, healing/mana amount), and anything unmapped gets `generic`.
// Gear (weapons, armour, rings) comes from gear.js, in four tiers by item level.

import * as THREE from "three";
import { fbm, rng, vnoise } from "../noise.js";
import { color, mix, shade } from "../palette.js";
import { materials, pixelTexture, plain, textured } from "../materials.js";
import { gearIcons } from "./gear.js";
import { V3, part, scaled } from "./util.js";

function bottle(M, liquid, glowTone) {
  const g = new THREE.Group();
  const prof = [
    [0, 0],
    [0.1, 0],
    [0.12, 0.04],
    [0.12, 0.16],
    [0.05, 0.22],
    [0.035, 0.28],
    [0.04, 0.3],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(
    part(
      new THREE.LatheGeometry(prof, 18),
      new THREE.MeshStandardMaterial({ color: color(liquid), emissive: color(glowTone), roughness: 0.15, metalness: 0.1 }),
    ),
  );
  g.add(part(new THREE.CylinderGeometry(0.03, 0.028, 0.06, 10), M.wood, { y: 0.32 }));
  return g;
}

/**
 * The antidote (FS-9JV5K §G R26): a slim, straight-sided vial on a flat foot, where the potions
 * are round-bellied flasks, so it parts from them by its outline before its colour: a pale, milky
 * draught (vellum warmed toward brass, none of the potions' oxblood, teal or green) under a tall
 * cork stopper, a cord tied round its neck and a wax seal on the cork.
 */
function antidote(M) {
  const g = new THREE.Group();
  const prof = [
    [0, 0],
    [0.058, 0],
    [0.062, 0.012],
    [0.06, 0.24],
    [0.04, 0.268],
    [0.03, 0.29],
    [0.038, 0.3],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const draught = mix("vellum", "brass", 0.3);
  g.add(
    part(
      new THREE.LatheGeometry(prof, 18),
      new THREE.MeshStandardMaterial({ color: color(draught), emissive: color(shade("brass", 0.3)), roughness: 0.2, metalness: 0.05 }),
    ),
  );
  g.add(part(new THREE.CylinderGeometry(0.03, 0.026, 0.08, 10), M.wood, { y: 0.335 }));
  g.add(part(new THREE.CylinderGeometry(0.034, 0.032, 0.014, 10), M.crimson, { y: 0.378 }));
  g.add(part(new THREE.TorusGeometry(0.034, 0.008, 6, 14), M.leather, { y: 0.272, rx: Math.PI / 2 }));
  return g;
}

/**
 * The Restoring Draught (FS-9JV5K §Change: The Restoring Draught, D6): a flat pilgrim's flask, a
 * disc of glass seen edge-on with a short neck, so it parts from the round potions and the
 * antidote's slim vial by its outline before its colour. Its draught is the resource-refill tone:
 * bright brass lifted toward vellum and lit from within, the gold the stamina and parry bars share,
 * none of the health potion's oxblood nor the antidote's milky pallor. A brass collar at the neck,
 * a cork, and a leather cord looped through two lugs on its shoulders.
 */
function restoringDraught(M) {
  const g = new THREE.Group();
  const draught = mix("brassBright", "vellum", 0.25);
  const glass = new THREE.MeshStandardMaterial({ color: color(draught), emissive: color(shade("brassBright", 0.5)), roughness: 0.15, metalness: 0.1 });
  // the disc: a sphere pressed flat front to back, standing on its rim
  g.add(part(new THREE.SphereGeometry(0.13, 20, 14), glass, { y: 0.14, sz: 0.5 }));
  // a low foot so it stands, and the short neck rising from its crown
  g.add(part(new THREE.CylinderGeometry(0.05, 0.06, 0.02, 14), glass, { y: 0.01 }));
  g.add(part(new THREE.CylinderGeometry(0.026, 0.034, 0.07, 12), glass, { y: 0.29 }));
  g.add(part(new THREE.CylinderGeometry(0.032, 0.032, 0.016, 12), M.brass, { y: 0.32 }));
  g.add(part(new THREE.CylinderGeometry(0.024, 0.021, 0.05, 10), M.wood, { y: 0.35 }));
  // the cord's lugs on the shoulders and the cord slung between them
  for (const sx of [-1, 1]) g.add(part(new THREE.TorusGeometry(0.018, 0.006, 6, 10), M.brass, { x: sx * 0.085, y: 0.245, rz: sx * 0.6 }));
  g.add(part(new THREE.TorusGeometry(0.1, 0.006, 6, 18, Math.PI), M.leather, { y: 0.245, rx: -1.1 }));
  g.rotation.y = 0.45;
  return g;
}

/** Faces a model built in the XY plane (its face toward +z) to the camera, tipped back by `tilt`. */
function propped(g, tilt) {
  const w = new THREE.Group();
  g.rotation.x = -tilt;
  w.add(g);
  w.rotation.y = Math.PI / 4;
  return w;
}

/**
 * A boar hide (FS-JSMBB §E R28): a pelt stretched flat, four leg flaps, the neck and a stub of
 * tail, propped toward the eye so its outline reads at icon size. Dark bristle on the hair side,
 * a ridge of darker crest down the spine, and the pale flesh side showing as a rim round the edge.
 */
function hide() {
  const half = [
    [0, 0.27],
    [0.06, 0.235],
    [0.1, 0.18],
    [0.2, 0.21],
    [0.215, 0.165],
    [0.14, 0.095],
    [0.155, -0.04],
    [0.145, -0.12],
    [0.225, -0.19],
    [0.19, -0.235],
    [0.09, -0.185],
    [0.03, -0.225],
  ];
  const pts = [...half, [0, -0.3], ...half.slice(1).reverse().map(([x, y]) => [-x * 0.96, y + 0.006])].map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  shape.splineThru([...pts.slice(1), pts[0]]);
  const geo = (depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 1, curveSegments: 6 });
  // uv = shape coords, so u = 0 is the spine: the crest is the band nearest it, across the wrap
  const bristle = mix("charcoal", "barrowBrown", 0.5);
  const fur = textured(
    pixelTexture(128, 128, (x, y) => {
      const crest = Math.min(x, 128 - x) < 6 ? 0.6 : 1;
      // short bristles: fine streaks with lighter grizzled tips among them
      const hair = vnoise(x / 1.2, y / 4, 23);
      const tip = hair > 0.78 ? mix(bristle, "vellumDark", 0.35) : shade(bristle, hair < 0.3 ? 0.7 : 1);
      return shade(tip, crest * (0.75 + 0.4 * fbm(x / 14, y / 14, 21)));
    }, 2.4),
    { bump: 1.4, rough: 0.95 },
  );
  const flesh = plain(mix("vellumDark", "barrowBrown", 0.35), { rough: 0.95 });
  const g = new THREE.Group();
  g.add(part(geo(0.012), flesh, { z: -0.014, sx: 1.04, sy: 1.03 }));
  g.add(part(geo(0.014), fur));
  return propped(g, 0.95);
}

/**
 * A tied leather pouch (FS-JSMBB §E R28): a squat purse of tan hide gathered in pleats at the neck
 * and bound with a thong whose two ends hang down its front, brass beads on their tips. Lighter,
 * rounder and plainer-necked than `generic`'s tall cloth sack, so the two part at a glance.
 */
function pouch() {
  const M = materials();
  const tan = textured(
    pixelTexture(128, 128, (x, y) => shade(mix("barrowBrown", "brass", 0.3), (0.75 + 0.4 * fbm(x / 9, y / 9, 31)) * (vnoise(x / 6, y / 6, 33) > 0.8 ? 0.82 : 1))),
    { bump: 0.6, rough: 0.8 },
  );
  const prof = [
    [0, 0],
    [0.12, 0.01],
    [0.19, 0.07],
    [0.2, 0.13],
    [0.16, 0.2],
    [0.07, 0.25],
    [0.055, 0.27],
    [0.085, 0.31],
    [0.11, 0.33],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(prof, 32);
  // pleats: the radius ripples round the gathered neck and the frill above it
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.16 * Math.max(0, (y - 0.23) / 0.1) * Math.cos(a * 9) + 0.04 * Math.sin(a * 2 + 0.5) * (y / 0.33);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  body.computeVertexNormals();
  const g = new THREE.Group();
  g.add(part(body, tan, { sx: 1.08, sz: 0.94 }));
  // the thong wound twice round the neck, and its two ends hanging down the front
  for (const y of [0.255, 0.275]) g.add(part(new THREE.TorusGeometry(0.062, 0.011, 6, 18), M.leather, { y, rx: Math.PI / 2 }));
  const thong = M.leather;
  const ends = [
    [V3(0.03, 0.26, 0.06), V3(0.05, 0.19, 0.17), V3(0.06, 0.1, 0.205)],
    [V3(-0.02, 0.26, 0.062), V3(-0.03, 0.2, 0.165), V3(-0.055, 0.13, 0.2)],
  ];
  for (const [a, b, c] of ends) {
    g.add(part(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, b, c), 8, 0.009, 6), thong));
    g.add(part(new THREE.SphereGeometry(0.02, 10, 8), M.brass, { x: c.x, y: c.y, z: c.z }));
  }
  g.rotation.y = 0.5;
  return g;
}

/**
 * An iron key (FS-JSMBB §E R28): a ring bow, a collared shank and a toothed bit, propped toward
 * the eye and turned on the diagonal so its outline reads at icon size.
 */
function key() {
  const M = materials();
  const g = new THREE.Group();
  g.add(part(new THREE.TorusGeometry(0.075, 0.022, 8, 20), M.iron, { y: 0.2 }));
  g.add(part(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), M.iron, { y: 0.11 }));
  g.add(part(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 10), M.iron, { y: -0.06 }));
  g.add(part(new THREE.CylinderGeometry(0.027, 0.027, 0.02, 12), M.iron, { y: 0.07 }));
  // the bit: a plate off the shank's tip with two teeth cut into it
  g.add(part(new THREE.BoxGeometry(0.09, 0.11, 0.026), M.iron, { x: 0.055, y: -0.185 }));
  g.add(part(new THREE.BoxGeometry(0.035, 0.035, 0.026), M.iron, { x: 0.115, y: -0.155 }));
  g.add(part(new THREE.BoxGeometry(0.035, 0.035, 0.026), M.iron, { x: 0.115, y: -0.215 }));
  g.rotation.z = -Math.PI / 4;
  return propped(g, 0.9);
}

export const ICONS = {
  ...gearIcons(),
  potion_health: () => scaled(bottle(materials(), "oxblood", shade("oxblood", 0.5)), 2.4),
  potion_mana: () => scaled(bottle(materials(), mix("necrotic", "slate", 0.2), shade("necrotic", 0.35)), 2.4),
  vial_tonic: () => scaled(bottle(materials(), "arcane", shade("arcaneDeep", 0.5)), 2.1),
  coins: () => {
    const M = materials();
    const g = new THREE.Group();
    const R = rng(12);
    for (let i = 0; i < 18; i++)
      g.add(
        part(new THREE.CylinderGeometry(0.06, 0.06, 0.014, 16), M.gold, {
          x: (R() - 0.5) * 0.3,
          y: 0.01 + R() * 0.06 * (1 - Math.abs(R() - 0.5)),
          z: (R() - 0.5) * 0.3,
          rx: (R() - 0.5) * 0.7,
          rz: (R() - 0.5) * 0.7,
        }),
      );
    return scaled(g, 2.4);
  },
  gem: () => {
    const g = new THREE.Group();
    g.add(part(new THREE.OctahedronGeometry(0.1, 0), plain(mix("oxblood", "necrotic", 0.35), { rough: 0.12, metal: 0.2, flat: true, emissive: shade("oxblood", 0.35) }), { y: 0.1, sy: 1.4, rz: 1.25, ry: 0.5 }));
    return scaled(g, 2.4);
  },
  scroll: () => {
    const M = materials();
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 14), M.vellum, { y: 0.05, rz: Math.PI / 2 }));
    g.add(part(new THREE.TorusGeometry(0.053, 0.01, 6, 16), M.crimson, { y: 0.05, ry: Math.PI / 2 }));
    g.rotation.y = -0.5;
    return scaled(g, 2.4);
  },
  skull: () => {
    const M = materials();
    const g = new THREE.Group();
    g.add(part(new THREE.SphereGeometry(0.12, 16, 12), M.bone, { y: 0.14, sz: 1.15 }));
    g.add(part(new THREE.BoxGeometry(0.13, 0.07, 0.12), M.bone, { y: 0.05, z: 0.04 }));
    for (const sx of [-1, 1]) g.add(part(new THREE.SphereGeometry(0.03, 8, 6), M.black, { x: sx * 0.045, y: 0.14, z: 0.118, sz: 0.45 }));
    g.rotation.y = 0.4;
    return scaled(g, 1.9);
  },
  /** Fallback: a tied cloth pouch — "something", whatever it is. */
  generic: () => {
    const M = materials();
    const g = new THREE.Group();
    const prof = [
      [0, 0],
      [0.13, 0.02],
      [0.17, 0.09],
      [0.15, 0.17],
      [0.06, 0.23],
      [0.05, 0.26],
      [0.09, 0.31],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    g.add(part(new THREE.LatheGeometry(prof, 16), M.leather));
    g.add(part(new THREE.TorusGeometry(0.055, 0.012, 6, 14), M.crimson, { y: 0.235, rx: Math.PI / 2 }));
    return scaled(g, 2.2);
  },
  antidote: () => scaled(antidote(materials()), 2.2),
  restoring_draught: () => scaled(restoringDraught(materials()), 2.2),
  // FS-JSMBB §E R28: quest-item icons
  hide: () => scaled(hide(), 2.2),
  pouch: () => scaled(pouch(), 2.2),
  key: () => scaled(key(), 2.2),
};
