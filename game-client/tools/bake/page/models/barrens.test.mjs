// The Greywold Barrens' outdoor props (FS-94CK3 §J R52, §B R9): built exactly as the catalogue
// builds them and measured in model space (one unit is one tile edge, 40 world px). A prop drawn
// on a keep-out stands on the ruin stamp's rect it dresses, so what blocks is what is drawn.
//
// The bake page paints its textures on canvases; here a canvas is a blank stand-in of the right
// size and every shared material a plain one, since the measures read geometry only.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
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
    TONE: new Proxy({}, { get: () => [0, 0, 0] }),
  };
});
vi.mock("../palette.js", () => ({
  mix: () => [0, 0, 0],
  shade: () => [0, 0, 0],
  grey: () => [0, 0, 0],
  cssRgb: () => "rgb(0 0 0)",
  color: () => 0,
  normalized: () => [0, 0, 0],
  rgb: () => [0, 0, 0],
}));

const THREE = await import("three");
const B = await import("./barrens.js");

const u = (px) => px / 40;
const spans = (g) => {
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g);
  return { x: b.max.x - b.min.x, z: b.max.z - b.min.z, top: b.max.y };
};
/** What a fallen stone or a battered foot may lie past its rect: a hand's breadth each side. */
const SPILL = 1.0;

describe("the Barrens' props on their keep-outs (FS-94CK3 §J R52)", () => {
  it.each(Object.keys(B.RUIN_VARIANTS))("lays a %s ruin piece one tile along its rect and 30 px across, either way round", (variant) => {
    expect(B.RUIN_THICK).toBe(u(30));
    const x = spans(B.ruinWall(variant, "x", 1));
    expect(x.x).toBeGreaterThanOrEqual(1);
    expect(x.x).toBeLessThan(1 + SPILL);
    const y = spans(B.ruinWall(variant, "y", 1));
    expect(y.z).toBeGreaterThanOrEqual(1);
    expect(y.z).toBeLessThan(1 + SPILL);
    // never taller than its variant's highest stone, give or take a fallen block tumbled on end
    expect(x.top).toBeLessThanOrEqual(B.RUIN_VARIANTS[variant][1] + 0.15);
  });

  it("stands the watchtower on its 120 x 120 keep-out, broken off well above a man", () => {
    expect(B.WATCHTOWER_FOOT).toBe(u(120));
    expect(B.WATCHTOWER.r * 2).toBeLessThanOrEqual(u(120));
    const s = spans(B.watchtower());
    expect(Math.max(s.x, s.z)).toBeLessThanOrEqual(u(120) + SPILL);
    expect(s.top).toBeGreaterThan(5);
  });

  it("stands the statue's plinth on its 60 x 60 keep-out and the cairn on its 80 x 80", () => {
    expect([B.STATUE_FOOT, B.CAIRN_FOOT]).toEqual([u(60), u(80)]);
    const c = spans(B.helmCairn());
    expect(Math.max(c.x, c.z)).toBeLessThanOrEqual(u(80) + 0.6);
  });
});
