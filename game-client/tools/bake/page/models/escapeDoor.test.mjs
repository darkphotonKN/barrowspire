// The escape door set into its chamber's back wall (FS-36KZS §G R38, R39) fits the cell the client
// stands it on: built exactly as the catalogue builds it, measured in model space (one unit is one
// tile edge, so a floor cell of 80 px is 2; +x is world +x, +z is world +y; the origin is the door's
// cell's centre, the point the scene stands it on).
//
// The bake page paints its materials on canvases; here every material is a plain one, since the
// measures read geometry only.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  // each material remembers what it was made of, so two builds compare by their light too
  const made = (kind) => (c, o) => Object.assign(new THREE.MeshBasicMaterial(), { userData: { kind, o } });
  return { materials: () => any, plain: made("plain"), glow: made("glow") };
});
// the theme (BARROW) is served to the bake page only
vi.mock("../palette.js", () => ({ color: () => null, mix: () => [0, 0, 0], shade: () => [0, 0, 0] }));
// a rough stone as the box its jitter can reach: tower.js `roughBox` moves each vertex by up to half
// of `amount` times its least side along x and z, and 0.6 of that up and down
vi.mock("./tower.js", async () => {
  const THREE = await import("three");
  return {
    roughBox: (w, h, d, _seed, amount = 0.18) => {
      const j = Math.min(w, h, d) * amount;
      const geo = new THREE.BoxGeometry(w + j, h + j * 0.6, d + j);
      geo.userData.rough = true;
      return geo;
    },
  };
});

const THREE = await import("three");
const { escapeDoorArch, UNLOCK_FRAMES } = await import("./escapeDoor.js");
const { WALL_BACK, WALL_FRONT } = await import("../dimensions.js");
const client = await import("../../../../src/render/world/escapeDoor.ts");

/**
 * The world-space box of `obj`'s stone and iron, of its light on the floor (its translucent parts),
 * and each mesh's box and geometry, rounded so two builds compare.
 */
function measure(obj) {
  obj.updateMatrixWorld(true);
  const meshes = [];
  const solid = new THREE.Box3();
  const light = new THREE.Box3();
  const r = (v) => Math.round(v * 1000) / 1000;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    (o.material.transparent ? light : solid).union(b);
    const look = { ...o.material.userData, opacity: r(o.material.opacity) };
    const kind = o.geometry.userData.rough ? "rough" : o.parent?.userData.rune ? "rune" : "part";
    meshes.push({ type: o.geometry.type, kind, look, box: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(r) });
  });
  return { all: solid, light, meshes };
}

/** Half a floor cell: the wall's face behind the door, and the cell's side either way along it. */
const HALF = 1;
/** A masonry wall's thickness, behind its face (src/render/world/bake.ts WALL_FOOT.masonry). */
const WALL_THICK = 0.24;

describe("the escape door in its back wall (FS-36KZS §G R38)", () => {
  it.each([
    // facing, the axis along the wall, the axis into it, which way the wall lies
    ["s", "x", "z", -1],
    ["e", "z", "x", -1],
  ])("faces %s, in a full back wall: its stones within its cell along the wall and set into the wall's face, its light on the chamber's floor", (facing, along, into, wall) => {
    for (const state of ["locked", "unlocked", "open"]) {
      const { all, light } = measure(escapeDoorArch(state, facing));
      expect(all.min[along], `${facing} ${state}`).toBeGreaterThanOrEqual(-HALF);
      expect(all.max[along], `${facing} ${state}`).toBeLessThanOrEqual(HALF);
      // the stones reach back past the wall's face, into the wall; nothing stands beyond the wall piece's thickness
      const back = wall < 0 ? -all.min[into] : all.max[into];
      expect(back, `${facing} ${state}`).toBeGreaterThan(HALF);
      expect(back, `${facing} ${state}`).toBeLessThan(HALF + WALL_THICK);
      if (state === "locked") {
        expect(light.isEmpty(), `${facing} locked: no light`).toBe(true);
        continue;
      }
      // the chamber: three cells along the wall, the door on the middle one; two cells deep inside
      expect(light.min[along]).toBeGreaterThanOrEqual(-3 * HALF);
      expect(light.max[along]).toBeLessThanOrEqual(3 * HALF);
      const reach = wall < 0 ? light.max[into] : -light.min[into];
      expect(reach, `${facing} ${state}: the light falls forward, into the chamber`).toBeGreaterThan(0);
      expect(reach).toBeLessThanOrEqual(3 * HALF);
      expect(light.max.y).toBeLessThan(0.02);
    }
  });

  it.each([
    // facing, the axis along the wall, the axis into it, which way the wall lies (south and east: toward the camera)
    ["n", "x", "z", 1],
    ["w", "z", "x", 1],
  ])("faces %s, in a cut-away wall: within its cell along the wall, built over the wall's outer face, its runes on that face, and no light on the floor", (facing, along, into, wall) => {
    const outer = HALF + WALL_THICK;
    for (const state of ["locked", "unlocked", "open"]) {
      const { all, light, meshes } = measure(escapeDoorArch(state, facing));
      expect(all.min[along], `${facing} ${state}`).toBeGreaterThanOrEqual(-HALF);
      expect(all.max[along], `${facing} ${state}`).toBeLessThanOrEqual(HALF);
      // the stones reach through the wall and stand proud of its outer face, where the camera sees them
      const back = wall > 0 ? all.max[into] : -all.min[into];
      expect(back, `${facing} ${state}`).toBeGreaterThan(outer + 0.04);
      expect(back, `${facing} ${state}`).toBeLessThan(outer + 0.2);
      // every stone of the jambs reaches from inside the wall's inner face out past its outer face
      const index = into === "x" ? 0 : 2;
      const jambs = meshes.filter((m) => m.kind === "rough" && m.box[1] > 0.1);
      expect(jambs.length, `${facing} ${state}`).toBeGreaterThan(0);
      for (const j of jambs) {
        const [near, far] = wall > 0 ? [j.box[index], j.box[index + 3]] : [-j.box[index + 3], -j.box[index]];
        expect(near, `${facing} ${state} jamb`).toBeLessThan(HALF);
        expect(far, `${facing} ${state} jamb`).toBeGreaterThan(outer);
      }
      // the runes on the outer face, the camera's side
      for (const r of meshes.filter((m) => m.kind === "rune")) {
        const near = wall > 0 ? r.box[index] : -r.box[index + 3];
        expect(near, `${facing} ${state} rune`).toBeGreaterThan(outer);
      }
      expect(light.isEmpty(), `${facing} ${state}: no light on the floor`).toBe(true);
    }
  });

  it.each([
    // facing, the wall it stands in: full in a north or west wall, cut away in a south or east one (dungeon.ts edgeHeight)
    ["s", WALL_BACK],
    ["e", WALL_BACK],
    ["n", WALL_FRONT],
    ["w", WALL_FRONT],
  ])("faces %s: no taller than its own wall, %s, in every look and every frame of the unlock, and nothing of it under the floor", (facing, wall) => {
    const builds = [
      ...["locked", "unlocked", "open"].map((state) => [state, escapeDoorArch(state, facing)]),
      ...Array.from({ length: UNLOCK_FRAMES }, (_, k) => [`unlock ${k}`, escapeDoorArch("unlock", facing, k / (UNLOCK_FRAMES - 1))]),
    ];
    for (const [name, obj] of builds) {
      const { all } = measure(obj);
      expect(all.max.y, `${facing} ${name}`).toBeLessThanOrEqual(wall);
      expect(all.min.y, `${facing} ${name}`).toBeGreaterThanOrEqual(-0.02);
    }
  });

  it("cut away, shows the passage's light from the camera's side once unlocked or open, and none while locked", () => {
    const lit = (state, facing) =>
      measure(escapeDoorArch(state, facing)).meshes.filter((m) => m.look.kind === "glow" && m.type === "PlaneGeometry");
    for (const facing of ["n", "w"]) {
      expect(lit("locked", facing), facing).toEqual([]);
      for (const state of ["unlocked", "open"]) expect(lit(state, facing).length, `${facing} ${state}`).toBe(1);
    }
  });
});

describe("the unlock's frames (FS-36KZS §G R39)", () => {
  it("bakes as many frames as the client steps through", () => {
    expect(UNLOCK_FRAMES).toBe(client.UNLOCK_FRAMES);
  });

  it("starts on the locked look and ends on the unlocked, so the swaps either side never jump", () => {
    for (const facing of ["s", "e", "n", "w"]) {
      expect(measure(escapeDoorArch("unlock", facing, 0)).meshes).toEqual(measure(escapeDoorArch("locked", facing)).meshes);
      expect(measure(escapeDoorArch("unlock", facing, 1)).meshes).toEqual(measure(escapeDoorArch("unlocked", facing)).meshes);
    }
  });

  it("sinks the slab as it goes: the door's stones stand alone in the arch once unlocked", () => {
    // in the slab's plane, inside the reveal: the slab fills the opening up to its head when locked;
    // unlocked, nothing stands there above the threshold
    const inOpening = (obj) =>
      measure(obj).meshes.filter(({ box: [x0, y0, z0, x1, y1, z1] }) => x0 > -0.56 && x1 < 0.56 && z0 > -1.05 && z1 < -0.86 && y1 > 0.1);
    expect(inOpening(escapeDoorArch("locked", "s")).length).toBeGreaterThan(0);
    expect(inOpening(escapeDoorArch("unlocked", "s"))).toEqual([]);
  });
});

describe("the runes (FS-36KZS §G R38)", () => {
  it.each(["s", "e", "n", "w"])("faces %s: every rune stands clear of the stones' roughest faces, so none is buried", (facing) => {
    for (const state of ["locked", "unlocked"]) {
      const { meshes } = measure(escapeDoorArch(state, facing));
      const box = (m) => new THREE.Box3(new THREE.Vector3(...m.box.slice(0, 3)), new THREE.Vector3(...m.box.slice(3)));
      const runes = meshes.filter((m) => m.kind === "rune");
      const stones = meshes.filter((m) => m.kind === "rough").map(box);
      expect(runes.length, `${facing} ${state}`).toBeGreaterThan(0);
      for (const rune of runes) expect(stones.some((s) => s.intersectsBox(box(rune))), `${facing} ${state} ${rune.box}`).toBe(false);
    }
  });
});
