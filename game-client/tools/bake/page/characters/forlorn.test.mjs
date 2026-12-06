// The Forlorn Fen's drowned zombie (FS-T1V3G §C R29): the zombie's body, rig and clips in a
// waterlogged tone set mixed from BARROW alone, its shroud on its own thighs. The bake page paints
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

const { DROWNED_TONE, barrowThrall, drownedZombie } = await import("./forlorn.js");
const { characterPoses } = await import("./poses.js");
const { clearanceError, legClearance, mirroredGarment } = await import("./clearance.js");
const { CAST } = await import("./cast.js");

const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

describe("the drowned zombie (FS-T1V3G §C R29)", () => {
  it("is baked as creature_drowned_zombie_base on group fen_dead, on the zombie's clips (R28)", () => {
    const row = CAST.find((c) => c.sheet === "creature_drowned_zombie_base");
    expect(row).toMatchObject({ group: "fen_dead", module: "forlorn", fn: "drownedZombie" });
    expect(row.animations).toBeUndefined();
  });

  it("differs from the Barrow Thrall in tones only: the same rig, the same key poses", () => {
    const a = drownedZombie();
    const b = barrowThrall();
    expect(a.rig.H).toBe(b.rig.H);
    expect(Object.keys(a.rig.bones)).toEqual(Object.keys(b.rig.bones));
    expect(a.rig.rest).toEqual(b.rig.rest);
    for (const clip of ["idle", "walk", "attack", "death"]) expect(a.style.clips[clip]({ frames: 6 }), clip).toEqual(b.style.clips[clip]({ frames: 6 }));
  });

  it("is waterlogged: a bluer, greener skin than the Forest's grave-rot, and a shroud soaked darker", () => {
    const [r, g, b] = rgb(DROWNED_TONE.rot);
    expect(b).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(r);
    const sum = (c) => rgb(c).reduce((n, v) => n + v, 0);
    expect(sum(DROWNED_TONE.shroud)).toBeLessThan(sum(mix(mix("vellumDark", "slate", 0.55), "charcoal", 0.22)));
    expect(distance(DROWNED_TONE.rot, DROWNED_TONE.shroud)).toBeGreaterThan(60);
  });

  it("keeps its legs inside its shroud, skinned to its own thighs", () => {
    const { rig, poses } = characterPoses({ name: "creature_drowned_zombie_base", build: drownedZombie });
    expect(mirroredGarment(rig)).toBe(false);
    expect(clearanceError("creature_drowned_zombie_base", legClearance(rig, poses), { mirrored: false })).toBeNull();
  });
});
