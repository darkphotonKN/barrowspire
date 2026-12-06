// Castle Varnhold's undead knights (FS-94CK3 §G R37, §H R45): the knight, its elite and Sir Corvane
// on one builder, built and posed exactly as the bake poses them (poses.js), with plain materials
// (the bake page paints with canvases) and palette.js's own mix and shade over BARROW.

import { describe, it, expect, vi } from "vitest";
import { BARROW } from "../../../../src/utils/theme";

const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const shade = (c, v) => rgb(c).map((x) => x * v);

vi.mock("../palette.js", () => ({ cssRgb: () => "", mix, shade }));
vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial()) });
  // the shield's painted face draws on a canvas: a blank stand-in that takes every call
  const anything = new Proxy(function () {}, { get: () => anything, apply: () => anything, set: () => true });
  const mkCanvas = (width, height) => ({ width, height, getContext: () => anything });
  return { materials: () => any, mkCanvas };
});
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial()) });
  return { fabrics: () => any, retonedFabrics: () => any, mat: () => new THREE.MeshStandardMaterial(), paint: () => ({}), pf: () => 0, pn: () => 0 };
});

const THREE = await import("three");
const { KNIGHTS, KNIGHT_TIERS, KNIGHT_LORD_ANIMATIONS, knightLord, undeadKnight } = await import("./knight.js");
const { characterPoses } = await import("./poses.js");
const { ANIMATIONS, clipsFor } = await import("./clips.js");
const { clearanceError, legClearance, mirroredGarment } = await import("./clearance.js");

const row = (sheet) => KNIGHTS.find((k) => k.sheet === sheet);
const worldZ = (rig, bone) => new THREE.Vector3().setFromMatrixPosition(rig.bones[bone].matrixWorld).z;

describe("the knights' sheets (FS-94CK3 §G R37, §H R45)", () => {
  it("bakes the knight and its elite on `undead_knight`, never the player knight's group, and the lord on `knight_lord`", () => {
    expect(KNIGHTS.map((k) => [k.sheet, k.group])).toEqual([
      ["creature_undead_knight_base", "undead_knight"],
      ["creature_undead_knight_elite", "undead_knight"],
      ["creature_knight_lord_base", "knight_lord"],
    ]);
  });

  it("gives the charge clip to the lord only, the knight's four clips to each", () => {
    expect(row("creature_knight_lord_base").animations).toBe(KNIGHT_LORD_ANIMATIONS);
    expect(Object.keys(KNIGHT_LORD_ANIMATIONS)).toEqual([...Object.keys(ANIMATIONS), "charge"]);
    for (const sheet of ["creature_undead_knight_base", "creature_undead_knight_elite"]) expect(row(sheet).animations).toBeUndefined();
  });

  it("draws the lord at boss tier, about twice the knight", () => {
    const k = KNIGHT_TIERS.lord.H / KNIGHT_TIERS.base.H;
    expect(k).toBeGreaterThan(1.8);
    expect(k).toBeLessThan(2.2);
  });
});

describe("the knights' bodies and clips (FS-94CK3 §G R37, §H R45)", () => {
  it.each(KNIGHTS.map((k) => k.sheet))("%s poses every clip it bakes, its legs inside its garments", (sheet) => {
    const r = row(sheet);
    const { rig, poses, animations } = characterPoses({ name: sheet, build: r.build, animations: r.animations });
    for (const [anim, spec] of Object.entries(r.animations ?? ANIMATIONS)) expect(poses.filter((p) => p.anim === anim)).toHaveLength(spec.frames);
    expect(Object.keys(animations)).toEqual(Object.keys(r.animations ?? ANIMATIONS));
    // the bake's own leg guard (characters/clearance.js), as bakeCharacterSheet runs it
    expect(clearanceError(sheet, legClearance(rig, poses), { mirrored: mirroredGarment(rig) })).toBeNull();
  });

  it("stands upright: no hunch, the head held level", () => {
    const { rig } = undeadKnight();
    expect(rig.bones.hunch).toBeUndefined();
    expect((rig.rest.neck ?? [0])[0]).toBeGreaterThanOrEqual(0);
  });

  it("puts the eyes out over the death: lit at its first key, dark at its last", () => {
    const { style } = undeadKnight();
    const death = clipsFor(style).death;
    expect(death[0].fx.eyes).toBe(1);
    expect(death[death.length - 1].fx.eyes).toBe(0);
  });

  it("throws the lord forward in his charge, the head driven out ahead of the hips as never in his idle", () => {
    const r = row("creature_knight_lord_base");
    const { rig, poses } = characterPoses({ name: r.sheet, build: knightLord, animations: r.animations });
    const lead = (anim) => {
      const p = poses.find((x) => x.anim === anim && x.i === 0);
      p.apply();
      rig.root.updateMatrixWorld(true);
      return worldZ(rig, "head") - worldZ(rig, "hips");
    };
    expect(lead("charge")).toBeGreaterThan(lead("idle") + 0.1 * rig.H * 0.5);
  });
});
