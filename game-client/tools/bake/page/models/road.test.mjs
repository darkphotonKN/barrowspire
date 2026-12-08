// The Wayfarers' Road's props (FS-W7RM2 §F R27): every sheet the client's slices name, built in
// code from the town's kit where it serves. Built in Node with plain materials (the bake page paints
// with canvases); each painted material carries the colour its painter gives at one point, so a
// tint reads back as a colour. One unit is one tile edge (40 world px); +y is up.

import { describe, it, expect, vi } from "vitest";
import { BARROW } from "../../../../src/utils/theme";

const rgb = (c) => {
  if (typeof c !== "string") return c;
  const n = parseInt(BARROW[c].slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const shade = (c, v) => rgb(c).map((x) => x * v);

vi.mock("../palette.js", () => ({ cssRgb: () => "", mix, shade, grey: (v) => [v, v, v], normalized: (c) => c }));
vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const tagged = (userData) => Object.assign(new THREE.MeshBasicMaterial(), { userData });
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= tagged({ key: k })) });
  return {
    materials: () => any,
    // a painted texture is the colour its painter gives at a plain point low on the face
    pixelTexture: (w, h, fn) => ({ tone: fn(Math.floor(w / 2), Math.floor(h * 0.8)) }),
    textured: (tex) => tagged({ tone: tex.tone }),
    plain: (c) => tagged({ tone: rgb(c) }),
    glow: (c) => tagged({ tone: rgb(c), glow: true }),
    TONE: new Proxy({}, { get: () => [0, 0, 0] }),
  };
});

const THREE = await import("three");
const { ROAD_SHEETS } = await import("./road.js");

/** Every mesh of a built model, its vertices in model space. */
function meshes(obj) {
  obj.updateMatrixWorld(true);
  const out = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const v = new THREE.Vector3();
    const pos = o.geometry.attributes.position;
    const at = [];
    for (let i = 0; i < pos.count; i++) at.push(v.fromBufferAttribute(pos, i).clone().applyMatrix4(o.matrixWorld));
    out.push({ mesh: o, at });
  });
  return out;
}

const every = ROAD_SHEETS.flatMap(({ name, animations }) => Object.entries(animations).map(([anim, build]) => ({ name, anim, build })));

describe("the Road's sheets (FS-W7RM2 §F R27)", () => {
  // stones may sit half sunk, as the meadow's rocks do, but nothing is buried or floats, and no
  // vertex is lost to a bad number (the bake's frame box would be NaN)
  it.each(every)("$name $anim stands on the ground, no vertex lost", ({ build }) => {
    const parts = meshes(build());
    expect(parts.length).toBeGreaterThan(0);
    for (const { at } of parts) for (const p of at) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    const ys = parts.flatMap(({ at }) => at.map((p) => p.y));
    expect(Math.min(...ys)).toBeGreaterThan(-0.2);
    expect(Math.min(...ys)).toBeLessThan(0.08);
  });
});
