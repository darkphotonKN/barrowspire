// The wild edge's northern and hill pieces, built in Node with plain materials (the bake page
// paints with canvases). One unit is one tile edge; +y is up, +z is world +y.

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
const { WILD_MOUNTAIN, wildCrag, wildHill, wildMountain } = await import("./wilds.js");

/** Every vertex of a built model, in model space. */
function vertices(obj) {
  obj.updateMatrixWorld(true);
  const out = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  return out;
}

describe("the wild edge's mountain (FS-J08ZC §E R27)", () => {
  // the Barrens' north wall lays one every span: each end of every variant is one profile (height
  // and depth), so any variant meets any other with no step at the join
  it("should end every variant in the one profile, so any joins any", () => {
    const half = WILD_MOUNTAIN.span / 2;
    const r = (v) => Math.round(v * 1e4) / 1e4 + 0;
    const profile = (vs, end) => [...new Set(vs.filter((p) => Math.abs(p.x - end) < 1e-6).map((p) => `${r(p.y)},${r(p.z)}`))].sort();
    const ends = [1, 2, 3].flatMap((seed) => {
      const vs = vertices(wildMountain(seed));
      return [profile(vs, -half), profile(vs, half)];
    });
    expect(ends[0].length).toBeGreaterThan(20);
    for (const end of ends) expect(end).toEqual(ends[0]);
  });
});

describe("the wild edge's pieces' measures (FS-J08ZC §E R27)", () => {
  /** Footprint (the wider of x and z) and height, in tile edges. */
  const measure = (obj) => {
    const vs = vertices(obj);
    const span = (k) => Math.max(...vs.map((p) => p[k])) - Math.min(...vs.map((p) => p[k]));
    return { across: Math.max(span("x"), span("z")), high: Math.max(...vs.map((p) => p.y)) };
  };
  it.each([
    ["crag", wildCrag, [2, 3], [1, 3]],
    ["mountain", wildMountain, [6, 8], [4.5, 8]],
    ["hill", wildHill, [4, 6], [0.3, 1]],
  ])("should build every %s variant to its size", (_name, build, [a0, a1], [h0, h1]) => {
    for (const seed of [1, 2, 3]) {
      const { across, high } = measure(build(seed));
      expect(across).toBeGreaterThanOrEqual(a0);
      expect(across).toBeLessThanOrEqual(a1);
      expect(high).toBeGreaterThanOrEqual(h0);
      expect(high).toBeLessThan(h1);
    }
  });
});
