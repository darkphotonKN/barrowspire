// The tombs' kit (FS-RSRDG §F R40): models/tomb.js, built as the catalogue builds it and measured in
// model space (one unit is one tile edge; +x is world x, +z is world y, +y is up; each origin the
// footprint's centre, on the ground). Canvases and shared materials are blank stand-ins, as in
// desert.test.mjs: the measures read geometry only.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  // pixel reads and writes are real (blank) buffers; every other drawing call does nothing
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
    TONE: new Proxy({}, { get: () => [128, 128, 128] }),
  };
});
// the theme (BARROW) is served to the bake page only
vi.mock("../palette.js", async () => {
  const THREE = await import("three");
  return {
    mix: () => [128, 128, 128],
    shade: () => [128, 128, 128],
    grey: () => [0, 0, 0],
    cssRgb: () => "rgb(0 0 0)",
    color: () => new THREE.Color(0.5, 0.5, 0.5),
    normalized: () => [255, 255, 255],
    rgb: () => [128, 128, 128],
  };
});

const THREE = await import("three");
const { COFFIN, SARCOPHAGUS_OPENING, burialUrn, canopicJars, glyphSlab, goldHeap, sarcophagus, tombPost, tombRubble, tombWall } = await import("./tomb.js");
const { partitionPost, partitionWall, rubble } = await import("./tower.js");
const { WALL_BACK, WALL_FRONT } = await import("./architecture.js");

const box = (o) => {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o);
};
const same = (a, b) => ["min", "max"].every((k) => ["x", "y", "z"].every((c) => Math.abs(a[k][c] - b[k][c]) < 1e-6));

describe("the tombs' walls, cut as the tower's (FS-RSRDG §F R40, §E R33)", () => {
  // the bake frames a sheet by its models' bounds, the frame guide's included: equal bounds are an
  // equal frame and anchor, so the client cuts a tomb's walls as it cuts the run's
  it.each([
    [WALL_BACK, "plain", "x"],
    [WALL_BACK, "pillar", "y"],
    [WALL_BACK, "glyph", "x"],
    [WALL_BACK, "glyph", "y"],
    [WALL_FRONT, "plain", "y"],
    [WALL_FRONT, "pillar", "x"],
  ])("frames a %s-high %s piece along %s on the tower's partition piece", (H, variant, axis) => {
    expect(same(box(tombWall(H, variant, axis, 1)), box(partitionWall(H, variant === "glyph" ? "plain" : variant, axis, 1)))).toBe(true);
  });

  it.each([WALL_BACK, WALL_FRONT])("frames the %s-high corner post on the tower's", (H) => {
    expect(same(box(tombPost(H)), box(partitionPost(H)))).toBe(true);
  });
});

describe("the sarcophagus (FS-RSRDG §E R35, §F R40)", () => {
  /** The lid: the coffin's last child. */
  const lidOf = (g) => g.children.at(-1);
  const coffin = (t) => {
    const g = sarcophagus(t);
    const lid = lidOf(g);
    g.remove(lid);
    return { body: box(g), lid: box(lid) };
  };

  it("stands the coffin on its footprint's centre, a man's length along world x, where its dead rises", () => {
    const { body } = coffin(0);
    expect(Math.abs(body.max.x + body.min.x)).toBeLessThan(0.01);
    expect(Math.abs(body.max.z + body.min.z)).toBeLessThan(0.01);
    expect(body.max.x - body.min.x).toBeGreaterThanOrEqual(COFFIN.L);
    expect(body.max.z - body.min.z).toBeLessThan(body.max.x - body.min.x);
  });

  it("lays the lid over the whole coffin shut, and slides it aside open, the hollow's middle bare", () => {
    const shut = coffin(0);
    expect(shut.lid.min.x).toBeLessThanOrEqual(-COFFIN.L / 2);
    expect(shut.lid.max.x).toBeGreaterThanOrEqual(COFFIN.L / 2);
    expect(shut.lid.min.z).toBeLessThanOrEqual(-COFFIN.W / 2);
    expect(shut.lid.max.z).toBeGreaterThanOrEqual(COFFIN.W / 2);
    expect(shut.lid.min.y).toBeGreaterThanOrEqual(COFFIN.H - 0.01);
    const open = coffin(1);
    // slid back across the far rim (-z), askew: its middle out past the far wall's inner face
    expect((open.lid.max.z + open.lid.min.z) / 2).toBeLessThan(-0.4 * COFFIN.W);
  });

  it("slides it steadily through the opening clip's frames, over about 0.6 s", () => {
    const { frames, fps } = SARCOPHAGUS_OPENING;
    expect(frames / fps).toBeCloseTo(0.6, 1);
    const reach = Array.from({ length: frames }, (_, i) => {
      const { lid } = coffin((i + 1) / frames);
      return (lid.max.z + lid.min.z) / 2;
    });
    for (let i = 1; i < frames; i++) expect(reach[i]).toBeLessThanOrEqual(reach[i - 1] + 1e-9);
    const open = coffin(1).lid;
    expect(reach.at(-1)).toBeCloseTo((open.max.z + open.min.z) / 2, 6);
  });
});

describe("the tombs' furniture (FS-RSRDG §F R40)", () => {
  it.each([
    ["canopic jars", () => canopicJars(1)],
    ["burial urn, closed", () => burialUrn("closed")],
    ["burial urn, open", () => burialUrn("open")],
    ["gold heap", () => goldHeap(1)],
    ["glyph slab", () => glyphSlab(1)],
  ])("stands the %s on the ground over its origin", (_, build) => {
    const b = box(build());
    expect(b.min.y).toBeGreaterThan(-0.05);
    expect(b.min.x).toBeLessThan(0);
    expect(b.max.x).toBeGreaterThan(0);
  });

  it("keeps the gold heap low: dressing underfoot, its glint the client's", () => {
    expect(box(goldHeap(1)).max.y).toBeLessThan(0.4);
  });

  // ADR-0117: a re-tint, not a new model
  it("re-tints the tower's rubble in sandstone: the same stones", () => {
    expect(same(box(tombRubble(301)), box(rubble(301)))).toBe(true);
  });
});
