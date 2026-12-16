// The Ashmar Sands' desert models, built in Node with plain materials (the bake page paints with
// canvases). One unit is one tile edge; +y is up.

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
const { WILD_CLIFF, wildCliff } = await import("./desert.js");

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

describe("the wild edge's sandstone cliff (FS-J08ZC §E R27)", () => {
  // a run lays one every span: each end of every variant is one profile (height and depth), so any
  // variant meets any other, bed to bed, with no step at the join
  it.each(["x", "y"])("should end every %s variant in the one profile, so any joins any", (axis) => {
    const half = WILD_CLIFF.span / 2;
    // along the run, and across it (the face's side), as the axis turns them
    const along = (p) => (axis === "x" ? p.x : -p.z);
    const across = (p) => (axis === "x" ? p.z : p.x);
    // to 1e-4, and -0 as 0 (the quarter turn leaves a hair either side of nought)
    const r = (v) => Math.round(v * 1e4) / 1e4 + 0;
    const profile = (vs, end) => [...new Set(vs.filter((p) => Math.abs(along(p) - end) < 1e-6).map((p) => `${r(p.y)},${r(across(p))}`))].sort();
    const ends = [1, 2, 3].flatMap((seed) => {
      const vs = vertices(wildCliff(seed, axis));
      return [profile(vs, -half), profile(vs, half)];
    });
    expect(ends[0].length).toBeGreaterThan(20);
    for (const end of ends) expect(end).toEqual(ends[0]);
  });
});
