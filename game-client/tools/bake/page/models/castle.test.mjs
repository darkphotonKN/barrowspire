// Castle Varnhold's exterior pieces (FS-94CK3 §E R22, R24): built exactly as the catalogue builds
// them and measured in model space (one unit is one tile edge, 40 world px; +y is up; each piece's
// origin is its footprint's centre, on the ground). Each stands on the castle stamp's rects, and
// none is taller than the logical view's height above its base, so the frame cuts the castle off.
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
const { CASTLE_FRAME_PX, CURTAIN, GATEHOUSE, KEEP, ROOF, TOWER, cornerTower, curtainSegment, gatehouse, innerRoof, keepMass } = await import("./castle.js");
const { VPX } = await import("../projection.js");
const { LOGICAL_HEIGHT } = await import("../../../../src/render/viewport/viewport");
const { WORLD_ZOOM } = await import("../../../../src/render/viewport/camera");

/** World px to model units. */
const u = (px) => px / 40;
/** How far a battered foot or a lantern may stand past its rect: a hand's breadth. */
const FOOT = 0.5;

const box = (g) => {
  g.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(g);
};

const PIECES = {
  curtain_x_plain: () => curtainSegment("x", "plain"),
  curtain_x_slit: () => curtainSegment("x", "slit"),
  curtain_y_plain: () => curtainSegment("y", "plain"),
  curtain_y_slit: () => curtainSegment("y", "slit"),
  tower: cornerTower,
  gatehouse,
  keep: keepMass,
  roof_x: () => innerRoof("x"),
  roof_y: () => innerRoof("y"),
  roof_flat: () => innerRoof("flat"),
};

describe("Castle Varnhold's exterior pieces (FS-94CK3 §E R24)", () => {
  it("bounds a piece by the logical view's height at the world camera's zoom", () => {
    expect(CASTLE_FRAME_PX).toBeCloseTo(LOGICAL_HEIGHT / WORLD_ZOOM, 6);
  });

  it.each(Object.keys(PIECES))("%s stands no taller than the frame above its base, and rises well above a man", (name) => {
    const b = box(PIECES[name]());
    expect(b.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(b.max.y * VPX).toBeLessThanOrEqual(CASTLE_FRAME_PX);
    // tall enough that the frame, not the model, ends it: over twice a player's 2 units
    expect(b.max.y).toBeGreaterThan(4);
  });

  it("lays a curtain segment 160 px along its axis, a hand thick, either way round", () => {
    const x = box(curtainSegment("x", "plain"));
    expect(x.max.x - x.min.x).toBeGreaterThanOrEqual(u(160));
    expect(x.max.x - x.min.x).toBeLessThan(u(160) + 0.1);
    expect(x.max.z - x.min.z).toBeLessThan(CURTAIN.thick + FOOT);
    const y = box(curtainSegment("y", "slit"));
    expect(y.max.z - y.min.z).toBeGreaterThanOrEqual(u(160));
    expect(y.max.x - y.min.x).toBeLessThan(CURTAIN.thick + 2 * FOOT);
  });

  it("stands a tower on its 240 x 240 rect and the gatehouse on its 320 x 160 rect", () => {
    const t = box(cornerTower());
    for (const span of [t.max.x - t.min.x, t.max.z - t.min.z]) expect(span).toBeLessThanOrEqual(u(240) + FOOT * 2);
    expect(TOWER.r * 2).toBeLessThanOrEqual(u(240));
    const gh = box(gatehouse());
    expect(gh.max.x - gh.min.x).toBeLessThanOrEqual(u(320) + FOOT * 2);
    expect(gh.max.z - gh.min.z).toBeLessThanOrEqual(u(160) + FOOT * 2);
    expect([GATEHOUSE.w, GATEHOUSE.d]).toEqual([u(320), u(160)]);
  });

  it("fits the keep and a roof cell inside the curtain rect, the roof tiling it in 160 px cells", () => {
    const k = box(keepMass());
    expect(k.max.x - k.min.x).toBeLessThan(u(1400) - 2 * CURTAIN.thick);
    expect(k.max.z - k.min.z).toBeLessThan(u(1000) - 2 * CURTAIN.thick);
    expect(KEEP.h).toBeGreaterThan(TOWER.h);
    expect(ROOF.size).toBe(u(160));
    const r = box(innerRoof("x"));
    expect(r.max.x - r.min.x).toBeLessThanOrEqual(ROOF.size + 0.3);
    // the roofs sit below the curtain's wall-walk, so the curtain frames them
    expect(r.max.y).toBeLessThan(CURTAIN.h);
  });
});
