// The stairs down (FS-2A6D8 §H R43) are a way down into the floor: the model's geometry, from the
// builder the catalogue calls, measured in model space (one unit is one tile edge, 40 world px; +x
// is world +x, +z is world +y, +y up; the origin is the footprint's centre, the point the scene
// places it on).
//
// The bake has no ground to hide what lies below the floor, so the model carries its own: a holdout
// that writes depth and no colour. What these tests pin is that nothing below the floor can show
// outside the opening, so the sprite never draws stone over the floor round it, and that the amber
// the player reads as "act here" is where the camera can see it.
//
// Not the bake's exact meshes: the materials, the palette and tower.js are mocked (the bake page
// paints on canvases), and `roughBox` is a plain box here, so a rough stone's jitter is not measured.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const make = () => new THREE.MeshBasicMaterial();
  return { pixelTexture: () => null, plain: make, textured: make, glow: make };
});
// the theme (BARROW) is served to the bake page only
vi.mock("../palette.js", () => ({ mix: () => [0, 0, 0], shade: () => [0, 0, 0] }));
vi.mock("./tower.js", async () => {
  const THREE = await import("three");
  const any = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshBasicMaterial()) });
  return {
    PX: 128,
    masonry: () => ({}),
    stoneMat: () => new THREE.MeshBasicMaterial(),
    roughBox: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    towerMaterials: () => any,
  };
});

const THREE = await import("three");
const { stairsDown, OPENING, STAIRS_DOWN_LIGHT } = await import("./stairwell.js");
const { ELEVATION, VIEW_DIR } = await import("../projection.js");

/** A floor cell's edge in units: 80 world px of 40 px tiles. */
const CELL = 2;

/**
 * Where a point below the floor shows on screen, as the floor point drawn at the same pixel: the
 * bake's camera looks down at 30° from +x+z, so a point `d` below the floor lands where the floor
 * point `d·cot 30° / √2` toward the camera on each of x and z does.
 */
const SHIFT = 1 / Math.tan(ELEVATION) / Math.SQRT2;

/** Per triangle edge, the steps of the barycentric grid each face is sampled on. */
const GRID = 8;

/**
 * Points over every face of `mesh`, in world space: each triangle sampled on a barycentric grid, its
 * corners included, so a face whose corners are covered but whose middle is not still shows.
 */
function samplesOf(mesh) {
  const pos = mesh.geometry.attributes.position;
  const index = mesh.geometry.index;
  const corner = (i) => new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
  const count = index ? index.count : pos.count;
  const out = [];
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    for (let i = 0; i <= GRID; i++)
      for (let j = 0; i + j <= GRID; j++) {
        const [u, v] = [i / GRID, j / GRID];
        out.push(a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v));
      }
  }
  return out;
}

/** Every mesh of the model, the holdout apart from the rest. */
function partsOf(model) {
  model.updateMatrixWorld(true);
  const holdout = [];
  const drawn = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    (o.name === "holdout" ? holdout : drawn).push({ mesh: o, box: new THREE.Box3().setFromObject(o) });
  });
  return { holdout, drawn };
}

/** Toward the camera: a ray from a point that meets nothing on its way there is seen. */
const TO_CAMERA = new THREE.Vector3(...VIEW_DIR).normalize();

/** The share of a box mesh's top face the camera sees, over a grid of points just above it. */
function seenShare(mesh, model) {
  const box = new THREE.Box3().setFromObject(mesh);
  const others = [];
  model.traverse((o) => o.isMesh && o !== mesh && others.push(o));
  const ray = new THREE.Raycaster();
  let seen = 0;
  let all = 0;
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 4; j++) {
      const at = new THREE.Vector3(
        box.min.x + ((box.max.x - box.min.x) * i) / 10,
        box.max.y + 1e-4,
        box.min.z + ((box.max.z - box.min.z) * j) / 4,
      );
      ray.set(at, TO_CAMERA);
      all++;
      if (ray.intersectObjects(others, false).length === 0) seen++;
    }
  return seen / all;
}

const HAIR = 1e-6;
const inside = (x, z, r) => x >= r.x0 - HAIR && x <= r.x1 + HAIR && z >= r.z0 - HAIR && z <= r.z1 + HAIR;

describe("the stairs down (FS-2A6D8 §H R43)", () => {
  it("stands inside one floor cell and stays low, a way down rather than a structure", () => {
    const { drawn } = partsOf(stairsDown());
    const all = drawn.reduce((b, p) => b.union(p.box), new THREE.Box3());
    for (const v of [all.min.x, all.min.z]) expect(v).toBeGreaterThan(-CELL / 2);
    for (const v of [all.max.x, all.max.z]) expect(v).toBeLessThan(CELL / 2);
    // knee height at most: the spiral's drum rises past four tile edges
    expect(all.max.y).toBeLessThan(0.5);
    // treads descending into the floor, well below it
    expect(all.min.y).toBeLessThan(-0.6);
  });

  it("shows nothing below the floor outside its opening: each such point is seen through it or held out", () => {
    const { holdout, drawn } = partsOf(stairsDown());
    expect(holdout.length).toBeGreaterThan(0);
    // the holdout lies flat on the floor, round the opening
    for (const h of holdout) {
      expect(Math.abs(h.box.min.y)).toBeLessThan(HAIR);
      expect(Math.abs(h.box.max.y)).toBeLessThan(HAIR);
    }
    const covered = holdout.map(({ box }) => ({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z }));
    const below = drawn.flatMap((p) => samplesOf(p.mesh)).filter((p) => p.y < -HAIR);
    expect(below.length).toBeGreaterThan(0);
    const strays = below.filter((p) => {
      const d = -p.y;
      const [x, z] = [p.x + d * SHIFT, p.z + d * SHIFT];
      return !inside(x, z, OPENING) && !covered.some((r) => inside(x, z, r));
    });
    expect(strays).toEqual([]);
  });

  it("holds out in depth only: the holdout writes no colour, casts no shadow, and is drawn first", () => {
    const { holdout } = partsOf(stairsDown());
    for (const { mesh } of holdout) {
      expect(mesh.material.colorWrite).toBe(false);
      expect(mesh.material.depthWrite).toBe(true);
      expect(mesh.userData.noShadow).toBe(true);
      expect(mesh.renderOrder).toBeLessThan(0);
    }
  });

  // design guideline "Gameplay accent": amber marks where the player acts, so an amber strip the
  // camera cannot see marks nothing. A deeper nosing shows only in part: the well's east rim hides
  // its east end, as a narrow stairwell's would (about 0.8 of the first, 0.55 of the second)
  it("puts its amber where the camera sees it: the threshold and a good part of each marked nosing in view", () => {
    const model = stairsDown();
    const { drawn } = partsOf(model);
    const marks = drawn.filter((p) => p.mesh.name === "threshold" || p.mesh.name === "nosing");
    expect(marks.map((p) => p.mesh.name).sort()).toEqual(["nosing", "nosing", "threshold"]);
    for (const { mesh } of marks) expect(seenShare(mesh, model), mesh.name).toBeGreaterThan(0.4);
  });

  it("hangs its pool over the opening's lip, above the floor, where the way down begins", () => {
    const [x, y, z] = STAIRS_DOWN_LIGHT;
    expect(y).toBeGreaterThan(0);
    expect(inside(x, z, { ...OPENING, z1: OPENING.z1 + 0.3 })).toBe(true);
    // toward the entrance (+z), not the dark end
    expect(z).toBeGreaterThan((OPENING.z0 + OPENING.z1) / 2);
  });
});
