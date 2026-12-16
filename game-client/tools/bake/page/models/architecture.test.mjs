// The town house's builders and the skins they dress (architecture.js, building.js), built in Node
// with plain materials (the bake page paints with canvases). Where two surfaces meet at one depth
// the renderer breaks the tie by material id, so the order materials are made in is part of a bake.

import { describe, it, expect, vi, beforeEach } from "vitest";

/** What made a material, in the order it was asked for: "shared" (materials()) or "own" (a skin's). */
const made = [];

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
  // a 2D context that draws nothing
  const ctx = () =>
    new Proxy(
      {},
      {
        get: (t, k) =>
          k in t
            ? t[k]
            : k === "createImageData"
              ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
              : () => ({ addColorStop() {} }),
      },
    );
  return {
    materials: () => {
      made.push("shared");
      return new Proxy({}, { get: mat });
    },
    pixelTexture: () => ({}),
    canvasTexture: () => ({}),
    leafTexture: () => null,
    mkCanvas: () => ({ getContext: ctx }),
    textured: mat,
    plain: mat,
    glow: mat,
    TONE: new Proxy({}, { get: () => [0, 0, 0] }),
  };
});

const THREE = await import("three");
const { post, roofRidge, roofSlope, TIMBER_SKIN, wallPiece, WALL_BACK } = await import("./architecture.js");
const { doorHead, timberExterior, timberGable } = await import("./building.js");

/** A skin whose `mats()` makes only its own materials, never the shared set first. */
function bareSkin(roof = new THREE.MeshBasicMaterial()) {
  return {
    ...TIMBER_SKIN,
    mats() {
      made.push("own");
      const m = () => new THREE.MeshBasicMaterial();
      return { cap: m(), beam: m(), post: m(), ridge: m(), ridgeCap: m(), roof };
    },
  };
}

/** Every material a built model's meshes are drawn with. */
function materialsOf(obj) {
  const out = new Set();
  obj.traverse((o) => {
    if (o.isMesh) for (const m of [o.material].flat()) out.add(m);
  });
  return out;
}

describe("a skinned builder", () => {
  beforeEach(() => {
    made.length = 0;
  });

  const builders = {
    wallPiece: (skin) => wallPiece(WALL_BACK, "plain", "x", 1, skin),
    post: (skin) => post(WALL_BACK, skin),
    roofSlope: (skin) => roofSlope("s", skin),
    roofRidge: (skin) => roofRidge("x", skin),
    timberExterior: (skin) => timberExterior("plain", "x", 2, skin),
    timberGable: (skin) => timberGable("x", "s", skin),
    doorHead: (skin) => doorHead("timber", "x", skin),
  };

  it.each(Object.keys(builders))("%s makes the shared materials before the skin's own, whatever the skin's mats() does", (name) => {
    builders[name](bareSkin());
    expect(made[0]).toBe("shared");
    expect(made).toContain("own");
  });
});

describe("roofSlope", () => {
  it("covers its slope in the skin's roof", () => {
    const thatch = new THREE.MeshBasicMaterial();
    expect(materialsOf(roofSlope("e", bareSkin(thatch)))).toEqual(new Set([thatch]));
  });

  it("covers a skin with no roof of its own, the town's, in the town's shingles", () => {
    const [shingles] = materialsOf(roofSlope("s", TIMBER_SKIN));
    expect(shingles).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(materialsOf(roofSlope("n"))).toEqual(new Set([shingles]));
  });
});
