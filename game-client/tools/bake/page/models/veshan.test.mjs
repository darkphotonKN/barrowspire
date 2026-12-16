// Ain Veshan's props, built in Node with plain materials (the bake page paints with canvases). One
// unit is one tile edge (40 world px); +y is up, +z is world +y.

import { describe, it, expect, vi } from "vitest";

vi.mock("../palette.js", async () => {
  const THREE = await import("three");
  const rgb = (c) => (typeof c === "string" ? [128, 128, 128] : c);
  return {
    color: () => new THREE.Color(0.5, 0.5, 0.5),
    cssRgb: () => "",
    mix: (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t),
    shade: (c, v) => rgb(c).map((x) => x * v),
    grey: (v) => [v, v, v],
    normalized: (c) => c,
  };
});
vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const mat = () => new THREE.MeshBasicMaterial();
  return {
    materials: () => new Proxy({}, { get: mat }),
    pixelTexture: () => ({}),
    canvasTexture: () => ({}),
    leafTexture: () => null,
    mkCanvas: () => ({}),
    textured: mat,
    plain: mat,
    glow: mat,
    TONE: new Proxy({}, { get: () => [0, 0, 0] }),
  };
});

const THREE = await import("three");
const { FLOW, dovecote, dryShaft, flowPhases, fountain, shrine } = await import("./veshan.js");

/** Every vertex of a built model at or above the ground, in model space. */
function vertices(obj) {
  obj.updateMatrixWorld(true);
  const out = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (p.y >= -1e-6) out.push(p);
    }
  });
  return out;
}

/** Footprint along world x and world y (three's z), and height, in tile edges. */
function measure(obj) {
  const vs = vertices(obj);
  const lo = (k) => Math.min(...vs.map((p) => p[k]));
  const hi = (k) => Math.max(...vs.map((p) => p[k]));
  return { x: [lo("x"), hi("x")], z: [lo("z"), hi("z")], high: hi("y") };
}

// §C R10: what blocks is what is drawn. Each keep-out in px over 40 px a tile edge, centred on the
// model's origin, and each model filling most of it
describe("Ain Veshan's props' footprints (FS-R1SG7 §J R41, §C R10)", () => {
  it.each([
    ["the fountain, every flow frame", () => Array.from({ length: FLOW.frames }, (_, i) => fountain(i)), 200, 200, [1.5, 3]],
    ["the shrine", () => [shrine()], 120, 70, [1.8, 3.2]],
    ["the dry shaft", () => [dryShaft()], 80, 80, [0.9, 1.6]],
    ["the dovecote", () => [dovecote()], 60, 60, [2.6, 4]],
  ])("should stand %s within its keep-out and fill it", (_name, build, w, d, [h0, h1]) => {
    for (const model of build()) {
      const { x, z, high } = measure(model);
      const [hw, hd] = [w / 80, d / 80];
      expect(x[0]).toBeGreaterThanOrEqual(-hw - 1e-6);
      expect(x[1]).toBeLessThanOrEqual(hw + 1e-6);
      expect(z[0]).toBeGreaterThanOrEqual(-hd - 1e-6);
      expect(z[1]).toBeLessThanOrEqual(hd + 1e-6);
      expect(x[1] - x[0]).toBeGreaterThan(2 * hw * 0.85);
      expect(z[1] - z[0]).toBeGreaterThan(2 * hd * 0.85);
      expect(high).toBeGreaterThanOrEqual(h0);
      expect(high).toBeLessThan(h1);
    }
  });
});

describe("the fountain's flow (FS-R1SG7 §J R41)", () => {
  it("should run about eight frames, each one moving the water", () => {
    expect(FLOW.frames).toBeGreaterThanOrEqual(6);
    expect(FLOW.frames).toBeLessThanOrEqual(10);
    const heights = (i) => vertices(fountain(i)).map((p) => Math.round(p.y * 1e4));
    expect(heights(1)).not.toEqual(heights(0));
  });

  // the last frame leads back to the first: one frame past the run, every motion of the water (the
  // pools' rings and churn, the sheets' streaks, the spring's swell) stands where it stood at
  // frame 0, a whole number of turns on, and none stands still
  it("should come round: frame n is frame 0 again in every motion of the water", () => {
    const [start, end] = [flowPhases(0), flowPhases(FLOW.frames)];
    expect(Object.keys(end).sort()).toEqual(["churn", "counterChurn", "fineStreak", "rings", "streak", "swell"]);
    for (const [motion, phase] of Object.entries(end)) {
      const turns = phase - start[motion];
      expect(Math.abs(turns - Math.round(turns)), motion).toBeLessThan(1e-9);
      expect(Math.round(turns), motion).not.toBe(0);
    }
  });
});
