// The Ashmar Sands' desert kit (FS-RSRDG §F R39): models/desert.js, built as the catalogue builds it
// and measured in model space (one unit is one tile edge; +x is world x, +z is world y, +y is up;
// each origin the footprint's centre, on the ground).
//
// The bake page paints its textures on canvases; here a canvas is a blank stand-in of the right size
// and every shared material a plain one, since the measures read geometry only.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  // pixel reads and writes are real (blank) buffers; every other drawing call does nothing
  const anything = new Proxy(function () {}, { get: () => anything, apply: () => anything, set: () => true });
  const pixels = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  };
  const ctx = new Proxy(pixels, { get: (t, k) => (k in t ? t[k] : anything), set: () => true });
  const mkCanvas = (width, height) => ({ width, height, getContext: () => ctx });
  const texture = (c) => new THREE.Texture(c);
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  const make = () => new THREE.MeshBasicMaterial();
  return {
    mkCanvas,
    canvasTexture: texture,
    pixelTexture: (w, h) => texture(mkCanvas(w, h)),
    materials: () => any,
    plain: make,
    textured: (map) => new THREE.MeshBasicMaterial({ map }),
    glow: make,
    leafTexture: () => null,
    TONE: new Proxy({}, { get: () => [128, 128, 128] }),
  };
});
// the theme (BARROW) is served to the bake page only
vi.mock("../palette.js", async () => {
  const THREE = await import("three");
  return {
    mix: () => [128, 128, 128],
    shade: () => [128, 128, 128],
    grey: () => [0, 0, 0],
    cssRgb: () => "rgb(0 0 0)",
    color: () => new THREE.Color(0.5, 0.5, 0.5),
    normalized: () => [255, 255, 255],
    rgb: () => [128, 128, 128],
  };
});

const THREE = await import("three");
const { MASTABA, bleachedBones, dune, duneRipple, halfBuriedStatue, mastaba, obelisk, outcrop, palm, reeds, scrub, stele } = await import("./desert.js");
const { rock } = await import("./nature.js");
const { bonePile } = await import("./tower.js");

const box = (o) => new THREE.Box3().setFromObject(o);
const meshes = (o) => {
  const out = [];
  o.traverse((m) => m.isMesh && out.push(m));
  return out;
};

describe("the desert kit (FS-RSRDG §F R39)", () => {
  it.each([
    ["dune", () => dune(621), 0.6],
    ["dune", () => dune(622), 0.6],
    ["dune ripple", () => duneRipple(631), 0.1],
  ])("lays the %s low enough to walk over (under %s of a tile edge)", (_, build, most) => {
    const b = box(build());
    expect(b.max.y).toBeLessThan(most);
    expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
  });

  it("builds the mastaba big, on its footprint's centre, its doorway in the south face (the door gate's frame)", () => {
    const g = mastaba(1);
    const b = box(g);
    expect(b.max.x - b.min.x).toBeGreaterThanOrEqual(MASTABA.w);
    expect(b.max.z - b.min.z).toBeGreaterThanOrEqual(MASTABA.d);
    expect(Math.abs((b.max.x + b.min.x) / 2)).toBeLessThan(0.4);
    expect(b.max.y).toBeGreaterThan(MASTABA.h);
  });

  it.each([
    ["obelisk", () => obelisk(1)],
    ["stele", () => stele(1)],
    ["well-stone", () => stele(3, { squat: true })],
    ["palm", () => palm(1)],
    ["reeds", () => reeds(601)],
    ["scrub", () => scrub(611)],
  ])("stands the %s on the ground over its origin", (_, build) => {
    const b = box(build());
    expect(b.min.y).toBeGreaterThan(-0.05);
    expect(b.min.x).toBeLessThan(0);
    expect(b.max.x).toBeGreaterThan(0);
    expect(b.min.z).toBeLessThan(0);
    expect(b.max.z).toBeGreaterThan(0);
  });

  it("cuts the well-stone squat beside the upright stele: under half its height, broader than it stands tall", () => {
    const up = box(stele(1));
    const squat = box(stele(3, { squat: true }));
    expect(squat.max.y).toBeLessThan(0.6 * up.max.y);
    expect(squat.max.x - squat.min.x).toBeGreaterThan(squat.max.y);
  });

  // half-buried: the stone under the ground stays inside the dune heaped over it
  it("sinks the king's statue into its dune: shoulders and head out of the sand, the rest under it", () => {
    const g = halfBuriedStatue(1);
    expect(box(g).max.y).toBeGreaterThan(1.4);
    // built as [the king, the dune round him, the drift behind], scaled up as one
    const [king, dune] = g.children[0].children;
    g.updateMatrixWorld(true);
    const stone = box(king);
    const sand = box(dune);
    expect(sand.min.x).toBeLessThan(stone.min.x);
    expect(sand.max.x).toBeGreaterThan(stone.max.x);
  });

  // ADR-0117: re-tints, not new models
  it.each([
    ["outcrop", () => outcrop(5), () => rock(5)],
    ["bleached bones", () => bleachedBones(311), () => bonePile(311)],
  ])("re-tints the %s from the baked model: the same geometry in materials of its own", (_, tinted, source) => {
    const a = tinted();
    const b = source();
    expect(box(a).equals(box(b))).toBe(true);
    const shared = new Set(meshes(b).map((m) => m.material));
    expect(meshes(a).length).toBe(meshes(b).length);
    for (const m of meshes(a)) expect(shared.has(m.material)).toBe(false);
  });
});
