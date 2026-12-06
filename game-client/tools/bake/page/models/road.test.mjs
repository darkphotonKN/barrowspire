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
// the town's cart and signpost, watched: the Road re-dresses them rather than copying them
vi.mock("./town.js", async (importOriginal) => {
  const town = await importOriginal();
  return { ...town, cartBody: vi.fn(town.cartBody), signpost: vi.fn(town.signpost) };
});

const THREE = await import("three");
const town = await import("./town.js");
const { ROAD_SHEETS, STONE_TINTS, standingStone } = await import("./road.js");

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
  // the keys the client's slices draw by: camp and crossings by keep-out kind (slice 8), the rest by
  // lore key (slice 9, §E R21); a crossing turns to run along either world axis
  it("should name every prop the FS lists, each with its states", () => {
    expect(Object.fromEntries(ROAD_SHEETS.map(({ name, animations }) => [name, Object.keys(animations)]))).toEqual({
      tent: ["canvas", "hide"],
      campfire: ["default"],
      bedroll: ["default"],
      milestone: ["worn", "tally"],
      wagon_broken: ["default"],
      wagons_burned: ["default"],
      notice_post: ["default"],
      cairn: ["default"],
      bridge_ruined: ["x", "y"],
      bridge_plank: ["x", "y"],
      ford_stones: ["x", "y"],
      wayside_shrine: ["default"],
      standing_stone: ["frost", "sun"],
    });
  });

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

  // nothing amber, nothing lit: the campfire's flame and light are the client's (slice 8), so the
  // one glow baked is its embers', in fire's own ramp
  it("should glow nowhere but the campfire's embers", () => {
    for (const { name, anim, build } of every) {
      const glowing = meshes(build()).filter(({ mesh }) => mesh.material.userData.glow);
      if (name === "campfire") expect(glowing.length, `${name} ${anim}`).toBeGreaterThan(0);
      else expect(glowing, `${name} ${anim}`).toEqual([]);
    }
  });

  it("should build the wrecks from the town's cart and the notice post from its signpost", () => {
    const sheet = (name) => ROAD_SHEETS.find((s) => s.name === name).animations.default;
    town.cartBody.mockClear();
    sheet("wagon_broken")();
    expect(town.cartBody.mock.calls.map(([, o]) => o)).toEqual([{ wheels: 1 }]);
    town.cartBody.mockClear();
    sheet("wagons_burned")();
    expect(town.cartBody.mock.calls.map(([, o]) => o)).toEqual([{ burned: true }, { burned: true, wheels: 1 }, { burned: true, wheels: 0 }]);
    town.signpost.mockClear();
    sheet("notice_post")();
    expect(town.signpost).toHaveBeenCalledTimes(1);
    expect(town.signpost.mock.calls[0][0].notice).toBeTypeOf("function");
  });

  // ADR-0116: north cold, south warm; ADR-0117: one model re-tinted
  it("should make the compass stones one model in two tints, the north's cold and split, the south's warm and whole", () => {
    const [r, , b] = STONE_TINTS.frost;
    expect(b).toBeGreaterThan(r);
    expect(STONE_TINTS.sun[0]).toBeGreaterThan(STONE_TINTS.sun[2]);
    const slabs = (state) => meshes(standingStone(state)).filter(({ at }) => Math.max(...at.map((p) => p.y)) > 1.2);
    expect(slabs("frost")).toHaveLength(2);
    expect(slabs("sun")).toHaveLength(1);
    const tone = (state) => slabs(state)[0].mesh.material.userData.tone;
    expect(tone("frost")[2]).toBeGreaterThan(tone("frost")[0]);
    expect(tone("sun")[0]).toBeGreaterThan(tone("sun")[2]);
    // the two halves are one stone: together as tall and as broad as the whole one
    const box = (parts) => new THREE.Box3().setFromPoints(parts.flatMap(({ at }) => at));
    const split = box(slabs("frost"));
    const whole = box(slabs("sun"));
    expect(split.max.y).toBeCloseTo(whole.max.y, 0);
    expect(split.max.x - split.min.x).toBeGreaterThan((whole.max.x - whole.min.x) * 0.9);
  });
});
