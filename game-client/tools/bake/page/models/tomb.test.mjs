// The tombs' kit (FS-RSRDG §F R40): models/tomb.js, built as the catalogue builds it and measured in
// model space (one unit is one tile edge; +x is world x, +z is world y, +y is up; each origin the
// footprint's centre, on the ground). Shared materials are blank stand-ins, as in desert.test.mjs;
// a canvas keeps real pixels for the reads and writes a painter makes (every other drawing call
// does nothing), and the palette blends real numbers over stand-in tokens, every one a mid grey
// but the paints' own hues, so a wall face's painted bands can be found by their colour.

import { describe, it, expect, vi } from "vitest";

vi.mock("../materials.js", async () => {
  const THREE = await import("three");
  const anything = new Proxy(function () {}, { get: () => anything, apply: () => anything, set: () => true });
  const mkCanvas = (width, height) => {
    const canvas = { width, height, pixels: new Uint8ClampedArray(width * height * 4) };
    const pixels = {
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (x0, y0, w, h) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) data.set(canvas.pixels.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + w) * 4), y * w * 4);
        return { width: w, height: h, data };
      },
      putImageData: (img, x0, y0) => {
        for (let y = 0; y < img.height; y++) canvas.pixels.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y0 + y) * width + x0) * 4);
      },
    };
    const ctx = new Proxy(pixels, { get: (t, k) => (k in t ? t[k] : anything), set: () => true });
    canvas.getContext = () => ctx;
    return canvas;
  };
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
// the theme (BARROW) is served to the bake page only: stand-in tokens, grey but the paints' hues
vi.mock("../palette.js", async () => {
  const THREE = await import("three");
  const HUES = { oxblood: [230, 20, 20], necrotic: [20, 200, 120], brass: [210, 160, 20] };
  const rgb = (c) => (typeof c === "string" ? (HUES[c] ?? [128, 128, 128]) : c);
  return {
    mix: (a, b, t) => rgb(a).map((x, k) => x + (rgb(b)[k] - x) * t),
    shade: (c, v) => rgb(c).map((x) => x * v),
    grey: (v) => [v, v, v],
    cssRgb: () => "rgb(0 0 0)",
    color: () => new THREE.Color(0.5, 0.5, 0.5),
    normalized: () => [255, 255, 255],
    rgb,
  };
});

const THREE = await import("three");
const { COFFIN, SARCOPHAGUS_OPENING, TOMB_BANDS, burialUrn, canopicJars, glyphSlab, goldHeap, sarcophagus, tombPost, tombRubble, tombWall } = await import("./tomb.js");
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

// FS-RSRDG §Change: Owner review 2026-12-06 OR10: dado, block border, plaster, and a frieze under the coping
describe("the tombs' wall bands, as the Sands' people built", () => {
  const B = TOMB_BANDS;

  it("stands the dado under the lower block border, and shows both on the low piece below its broken top", () => {
    expect(B.dado).toBe(B.border[0]);
    expect(B.border[0]).toBeLessThan(B.border[1]);
    // the low piece's body stops 0.14 under its height (tower.js partitionWall): measured, not assumed
    expect(B.border[1]).toBeLessThan(faceOf(tombWall(WALL_FRONT, "plain", "x", 1)).top);
  });

  it("paints the frieze in order up to the coping of a back piece, the faded registers in the plaster between", () => {
    expect([B.frieze[1], B.kheker[0], B.kheker[1]]).toEqual([B.kheker[0], B.frieze[1], B.top]);
    expect(B.frieze[0]).toBeGreaterThan(B.border[1]);
    expect(B.top).toBeLessThan(faceOf(tombWall(WALL_BACK, "plain", "x", 1)).top);
    for (const r of B.registers) expect(r > B.border[1] && r < B.frieze[0], String(r)).toBe(true);
  });
});

/**
 * A piece's painted face: the one visible box faced in its painted stone (the masonry texture's
 * material at the box's +z face), its texture's pixels and the world heights the face spans.
 */
function faceOf(piece) {
  piece.updateMatrixWorld(true);
  const faces = [];
  piece.traverseVisible((o) => {
    if (o.isMesh && Array.isArray(o.material) && o.material[4]?.bumpMap) faces.push(o);
  });
  expect(faces).toHaveLength(1);
  const [mesh] = faces;
  const { image } = mesh.material[4].map;
  const b = new THREE.Box3().setFromObject(mesh);
  return { image, bottom: b.min.y, top: b.max.y };
}

/** Whether a texel shows paint: one of the paints' hues, not the grey of plaster, stone, dust or soot. */
const painted = (d, n) => Math.max(d[n], d[n + 1], d[n + 2]) - Math.min(d[n], d[n + 1], d[n + 2]) > 35;

/**
 * Where each painted band starts, in world heights up the piece: the foot of every texel row,
 * from the ground up, where most of the row shows paint and the row under it does not.
 */
function bandStarts(piece) {
  const { image, bottom, top } = faceOf(piece);
  const { width: W, height: Hp, pixels } = image;
  const rows = Array.from({ length: Hp }, (_, yb) => {
    const y = Hp - 1 - yb;
    let n = 0;
    for (let x = 0; x < W; x++) if (painted(pixels, (y * W + x) * 4)) n++;
    return n / W > 0.4;
  });
  return { rows, starts: rows.flatMap((on, yb) => (on && !rows[yb - 1] ? [bottom + (yb / Hp) * (top - bottom)] : [])), texel: (top - bottom) / Hp };
}

// OR10: a corner post carries the same bands at the same world heights as the walls it joins
describe("the tombs' wall bands, at their world heights on every piece", () => {
  const B = TOMB_BANDS;
  /** A band's first painted row stands at its line: past the band's dark edge (1.3 px of PX), within a texel or two. */
  const atLine = (at, line) => {
    expect(at - line).toBeGreaterThanOrEqual(-0.008);
    expect(at - line).toBeLessThan(0.025);
  };
  /** The first band start at or above `from`. */
  const startAbove = (starts, from) => starts.find((s) => s >= from);

  it.each([
    ["low", WALL_FRONT],
    ["full", WALL_BACK],
  ])("paints the block border over the dado at its height on a %s wall piece and its corner post alike", (_, H) => {
    const wall = bandStarts(tombWall(H, "plain", "x", 1)).starts[0];
    const post = bandStarts(tombPost(H)).starts[0];
    for (const at of [wall, post]) atLine(at, B.border[0]);
    expect(Math.abs(wall - post)).toBeLessThan(0.012);
  });

  it("paints the frieze under the coping at its height on a back piece and its corner post alike", () => {
    const wall = startAbove(bandStarts(tombWall(WALL_BACK, "plain", "x", 1)).starts, B.frieze[0] - 0.2);
    const post = startAbove(bandStarts(tombPost(WALL_BACK)).starts, B.frieze[0] - 0.2);
    for (const at of [wall, post]) atLine(at, B.frieze[0]);
    expect(Math.abs(wall - post)).toBeLessThan(0.012);
  });

  it.each([
    ["low", WALL_FRONT],
    ["full", WALL_BACK],
  ])("sets the glyph panel in the plaster of a %s piece, clear of every band", (_, H) => {
    expect(bandStarts(tombWall(H, "glyph", "x", 1)).rows).toEqual(bandStarts(tombWall(H, "plain", "x", 1)).rows);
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
