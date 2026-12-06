// Castle Varnhold's dressing and grand stairs (FS-94CK3 §J R55, R56): built exactly as the catalogue
// builds them and measured in model space (one unit is one tile edge, 40 world px). A piece that
// collides is sized to the server's rect (§F, §B R11's furniture kinds), so what blocks is what is
// drawn; the stairs stand on their 160 × 120 gate footprint.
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
const D = await import("./castleDressing.js");

const u = (px) => px / 40;
/** How far a drawn edge may stand off its rect: a tenth of a tile (4 px), a moulding or a cloth. */
const TOL = 0.12;

const spans = (g) => {
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g);
  return { x: b.max.x - b.min.x, z: b.max.z - b.min.z, top: b.max.y, bottom: b.min.y };
};
const near = (got, want) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(TOL);

describe("the castle's furniture sized to the server's rects (FS-94CK3 §J R55)", () => {
  it.each([
    ["long table", (a) => D.castleLongTable(a), "long_table"],
    ["bookcase", (a) => D.bookcase(a), "bookcase"],
    ["altar on its dais", (a) => D.castleAltar(a), "altar_dais"],
  ])("lays the %s on its rect along x, and turned along y", (_name, build, rect) => {
    const [along, across] = D.RECTS[rect].map(u);
    const x = spans(build("x"));
    near(x.x, along);
    near(x.z, across);
    const y = spans(build("y"));
    near(y.z, along);
    near(y.x, across);
  });

  it("lays the high table and the reading table on their rects", () => {
    for (const [build, rect] of [
      [D.readingTable, "reading_table"],
    ]) {
      const s = spans(build());
      near(s.x, u(D.RECTS[rect][0]));
      near(s.z, u(D.RECTS[rect][1]));
    }
    // the high table's board on its rect; the lord's chair stands behind it, off the rect
    const t = D.highTable();
    t.updateMatrixWorld(true);
    const board = new THREE.Box3();
    for (const c of t.children) if (c.isMesh) board.expandByObject(c);
    near(board.max.x - board.min.x, u(D.RECTS.high_table[0]));
    near(board.max.z - board.min.z, u(D.RECTS.high_table[1]));
  });

  it("stands the throne on its 80 x 60 rect, the dais drawn wider round it, either way it faces", () => {
    for (const facing of ["n", "s"]) {
      const g = D.throne(facing);
      const seat = g.children.find((c) => c.userData.collider);
      expect(seat).toBeDefined();
      g.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(seat);
      near(b.max.x - b.min.x, u(80));
      near(b.max.z - b.min.z, u(60));
      expect(spans(g).x).toBeGreaterThan(u(80) + 1);
    }
  });
});

describe("the grand stairs (FS-94CK3 §J R56)", () => {
  it("stands each on its 160 x 120 footprint", () => {
    for (const build of [D.grandStairsUp, D.grandStairsDown]) {
      const s = spans(build());
      expect(s.x).toBeLessThanOrEqual(u(160) + TOL);
      expect(s.z).toBeLessThanOrEqual(u(120) + TOL);
      near(s.x, u(160));
    }
  });

  it("rises north to well over a man's height going up, and stays above the spill line going down", () => {
    expect(spans(D.grandStairsUp()).top).toBeGreaterThan(3);
    // a sprite has no floor round it: anything deeper would show through the floor beside the opening
    expect(spans(D.grandStairsDown()).bottom).toBeGreaterThanOrEqual(-D.GRAND_DOWN_STEP * (D.GRAND.treads + 1) - 0.06);
    expect(spans(D.grandStairsDown()).bottom).toBeGreaterThan(-0.6);
  });
});
