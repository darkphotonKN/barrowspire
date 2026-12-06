// The mire lurker (FS-T1V3G §C R30): its tones mixed from BARROW alone, its body posed exactly as
// the bake poses it (poses.js), its legs inside its reeds, its slam landing on the server's 0.8 s
// wind-up, and its build in the brute band, between the troll and the ogre. The bake page paints
// with canvases; here every material is a plain one, and the palette is palette.js's own mix and
// shade over BARROW.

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
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  return { materials: () => any, mkCanvas: () => { throw new Error("no canvas in Node"); } };
});
vi.mock("./fabrics.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  return { fabrics: () => any, mat: () => new THREE.MeshBasicMaterial(), paint: () => ({}), pf: () => 0, pn: () => 0 };
});

const { LURKER_ANIMATIONS, SLAM_FRAME, LURKER_TONE, mireLurker } = await import("./mireLurker.js");
const { characterPoses } = await import("./poses.js");
const { clearanceError, clearanceLimit, legClearance, mirroredGarment } = await import("./clearance.js");
const { CAST } = await import("./cast.js");

describe("the mire lurker (FS-T1V3G §C R30)", () => {
  it("is baked as creature_mire_lurker_base on group fen_dead, with its own clips (R28)", () => {
    const row = CAST.find((c) => c.sheet === "creature_mire_lurker_base");
    expect(row).toMatchObject({ group: "fen_dead", module: "mireLurker", fn: "mireLurker", animations: LURKER_ANIMATIONS });
    expect(Object.keys(LURKER_ANIMATIONS)).toEqual(["idle", "walk", "attack", "death"]);
  });

  it("mixes only RGB from BARROW tokens (ADR-0013), its peat skin darker than its reeds", () => {
    for (const tone of Object.values(LURKER_TONE)) {
      expect(tone).toHaveLength(3);
      for (const v of tone) expect(Number.isFinite(v)).toBe(true);
    }
    const sum = (c) => c.reduce((n, v) => n + v, 0);
    expect(sum(LURKER_TONE.peat)).toBeLessThan(sum(LURKER_TONE.reed));
  });

  it("lands its slam on the server's wind-up, 0.8 s into the attack (§B R15)", () => {
    const { attack } = LURKER_ANIMATIONS;
    expect(SLAM_FRAME / attack.fps).toBeCloseTo(0.8);
    expect(SLAM_FRAME).toBeLessThan(attack.frames);
  });

  it("keeps its legs inside its reeds through every guarded clip, on its own weighting", () => {
    const { rig, poses } = characterPoses({ name: "creature_mire_lurker_base", build: mireLurker, animations: LURKER_ANIMATIONS });
    expect(mirroredGarment(rig)).toBe(false);
    const clips = legClearance(rig, poses);
    for (const [anim, c] of Object.entries(clips ?? {})) expect(c.px, `${anim} frame ${c.frame}`).toBeLessThanOrEqual(clearanceLimit(1));
    expect(clearanceError("creature_mire_lurker_base", clips, { mirrored: false })).toBeNull();
  });

  it("holds both arms high through the wind-up and brings them down at the slam", () => {
    const { rig, style } = mireLurker();
    const keys = style.clips.attack(LURKER_ANIMATIONS.attack);
    expect(keys).toHaveLength(LURKER_ANIMATIONS.attack.frames);
    const rest = rig.rest.upperArmL?.[0] ?? 0;
    // raised past straight up (-π/2 at the shoulder) through the held keys, both arms alike
    for (let i = 3; i < SLAM_FRAME; i++) {
      expect(keys[i].b.upperArmL[0] + rest, `key ${i}`).toBeLessThan(-Math.PI / 2);
      expect(keys[i].b.upperArmR[0]).toBeCloseTo(keys[i].b.upperArmL[0]);
    }
    expect(keys[SLAM_FRAME].b.upperArmL[0]).toBeGreaterThan(-Math.PI / 2);
  });

  it("sinks into a pool of mud as it dies, which no other clip shows", () => {
    const { rig, poses } = characterPoses({ name: "creature_mire_lurker_base", build: mireLurker, animations: LURKER_ANIMATIONS });
    const pool = rig.root.children.find((o) => o !== rig.body);
    const seen = (anim) => poses.filter((p) => p.anim === anim).map((p) => (p.apply(), pool.visible));
    for (const anim of ["idle", "walk", "attack"]) expect(seen(anim).some(Boolean), anim).toBe(false);
    expect(seen("death").at(-1)).toBe(true);
    // the last frame squashed low into it
    expect(rig.body.scale.y).toBeLessThan(0.5);
  });

  it("is built in the brute band: taller than the troll (H 2.7), below the ogre (3.34), and slower than both", () => {
    const { rig, style } = mireLurker();
    expect(rig.H).toBeGreaterThan(2.7);
    expect(rig.H).toBeLessThan(3.34);
    expect(style.speed).toBeLessThan(0.6);
  });
});
