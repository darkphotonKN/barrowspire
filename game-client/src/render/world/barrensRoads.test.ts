import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import {
  BARRENS_CASTLE,
  BARRENS_FURNISHINGS,
  BARRENS_GRASS,
  BARRENS_ROADS,
  PAVE_HALF,
  planBarrensGround,
  planBattlefield,
  planBrokenPaving,
  planCastleRing,
  planGrassPatches,
  planPatchGrowth,
} from "./barrensRoads";
import { planRoadPaths } from "./wayfarersRoad";

const barrens = golden.worlds.find((w) => w.field === "greywold_barrens")!;
const T = WORLD_PX_PER_TILE;
const SEED = 0x4649_4531;
const inside = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The distance from `p` to the segment `a`–`b`. */
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
const toRoads = (p: Point) =>
  Math.min(...BARRENS_ROADS.roads.flatMap(({ points }) => points.slice(1).map((b, i) => toSegment(p, points[i], b))));

describe("the Barrens' tables, held to varnhold.golden.json (FS-94CK3 §C R16, §K R60)", () => {
  it("should mirror the golden's size, road polylines, castle footprint, grass patches and furnishings", () => {
    expect(BARRENS_ROADS.size).toEqual({ width: barrens.mapSize.w, height: barrens.mapSize.h });
    expect(BARRENS_ROADS.size).toEqual({ width: 5600, height: 4800 });
    expect(BARRENS_ROADS.roads).toEqual(barrens.roads);
    expect(BARRENS_ROADS.roads.map((r) => r.name)).toEqual(["south road", "west road", "east road"]);
    expect(BARRENS_ROADS.crossings).toEqual([]);
    expect(BARRENS_CASTLE).toEqual(
      barrens.castleFootprint.map(({ x, y, w, h, kind }) => ({ x, y, width: w, height: h, dressing: kind })),
    );
    expect(BARRENS_GRASS).toEqual(barrens.grassPatches.map(({ x, y, w, h }) => ({ x, y, width: w, height: h })));
    expect(BARRENS_FURNISHINGS).toEqual(barrens.furnishings.map(({ kind, x, y }) => ({ kind, at: { x, y } })));
  });
});

describe("planBrokenPaving (FS-94CK3 §J R51)", () => {
  const paving = planBrokenPaving(BARRENS_ROADS, "ground_flags", SEED);
  /** Every ground tile whose centre the paving could lay. */
  const full = (() => {
    let n = 0;
    for (let tx = 0; tx * T < BARRENS_ROADS.size.width; tx++)
      for (let ty = 0; ty * T < BARRENS_ROADS.size.height; ty++)
        if (toRoads({ x: (tx + 0.5) * T, y: (ty + 0.5) * T }) <= PAVE_HALF) n++;
    return n;
  })();

  it("should lay the tower's flags on the ground grid along the golden's roads, and nowhere off them", () => {
    expect(paving.length).toBeGreaterThan(0);
    for (const piece of paving) {
      expect(piece.sheet).toBe("ground_flags");
      expect(piece.animation).toBe("variants");
      expect((piece.at.x / T) % 1).toBe(0.5);
      expect((piece.at.y / T) % 1).toBe(0.5);
      expect(toRoads(piece.at)).toBeLessThanOrEqual(PAVE_HALF);
    }
    expect(new Set(paving.map((p) => `${p.at.x},${p.at.y}`)).size).toBe(paving.length);
  });

  it("should break it into patches with ash between: some of the road paved, never all of it", () => {
    expect(paving.length).toBeGreaterThan(full * 0.35);
    expect(paving.length).toBeLessThan(full * 0.85);
  });

  it("should pave every road somewhere, the same on every client", () => {
    for (const { name, points } of BARRENS_ROADS.roads)
      expect(
        paving.some((p) => points.slice(1).some((b, i) => toSegment(p.at, points[i], b) <= PAVE_HALF)),
        name,
      ).toBe(true);
    expect(planBrokenPaving(BARRENS_ROADS, "ground_flags", SEED)).toEqual(paving);
  });
});

describe("planCastleRing (FS-94CK3 §C R16, §J R51)", () => {
  it("should lay dirt the ring's 240 px wide all round the castle footprint, the footprint under it", () => {
    const [ring] = planCastleRing(BARRENS_CASTLE);
    for (const rect of BARRENS_CASTLE) {
      expect(ring.x).toBeLessThanOrEqual(rect.x - 240);
      expect(ring.y).toBeLessThanOrEqual(rect.y - 240);
      expect(ring.x + ring.width).toBeGreaterThanOrEqual(rect.x + rect.width + 240);
      expect(ring.y + ring.height).toBeGreaterThanOrEqual(rect.y + rect.height + 240);
    }
  });

  it("should lay none for a field with no castle", () => {
    expect(planCastleRing([])).toEqual([]);
  });
});

describe("planGrassPatches (FS-94CK3 §C R17, §J R50)", () => {
  const clear = [...planRoadPaths(BARRENS_ROADS), ...planCastleRing(BARRENS_CASTLE)];
  const patches = planGrassPatches(BARRENS_ROADS.size, BARRENS_GRASS, clear, SEED);

  it("should keep the golden's hopeful patch, and scatter a sparse few more inside the map", () => {
    expect(patches.slice(0, BARRENS_GRASS.length)).toEqual(BARRENS_GRASS);
    const scattered = patches.slice(BARRENS_GRASS.length);
    expect(scattered.length).toBeGreaterThan(10);
    const area = scattered.reduce((sum, r) => sum + r.width * r.height, 0);
    // sparse: well under a tenth of the map
    expect(area).toBeLessThan(BARRENS_ROADS.size.width * BARRENS_ROADS.size.height * 0.08);
    for (const r of scattered) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(BARRENS_ROADS.size.width);
      expect(r.y + r.height).toBeLessThanOrEqual(BARRENS_ROADS.size.height);
    }
  });

  it("should grow no scattered patch over a road or the castle's ring", () => {
    for (const r of patches.slice(BARRENS_GRASS.length))
      expect(clear.some((c) => overlaps(r, c)), JSON.stringify(r)).toBe(false);
  });
});

describe("planBarrensGround (FS-94CK3 §J R50, R51)", () => {
  const look = { roads: BARRENS_ROADS, paving: "ground_flags", grass: BARRENS_GRASS, growth: { flowers: "f", tufts: "t" }, furnishings: [], battlefield: {} };

  it("should lay the roads' dirt and the castle's ring as paths, and the grass clear of both", () => {
    const { paths, grass } = planBarrensGround(look, BARRENS_CASTLE, BARRENS_ROADS.size, SEED);
    expect(paths).toEqual([...planRoadPaths(BARRENS_ROADS), ...planCastleRing(BARRENS_CASTLE)]);
    expect(grass).toEqual(planGrassPatches(BARRENS_ROADS.size, BARRENS_GRASS, paths, SEED));
  });

  it("should lay no ring where the wire carries no castle", () => {
    expect(planBarrensGround(look, [], BARRENS_ROADS.size, SEED).paths).toEqual(planRoadPaths(BARRENS_ROADS));
  });
});

describe("planPatchGrowth (FS-94CK3 §C R17, §J R52)", () => {
  const scattered: Rect = { x: 1000, y: 3000, width: 200, height: 120 };
  const growth = planPatchGrowth(BARRENS_GRASS, [scattered], { flowers: "wildflowers", tufts: "grass_tuft_ash" }, SEED);

  it("should strew wildflowers through the hopeful patch, and only ash tufts on a scattered one", () => {
    const onHope = growth.filter((p) => inside(p.at, BARRENS_GRASS[0]));
    const onScattered = growth.filter((p) => inside(p.at, scattered));
    expect(onHope.filter((p) => p.sheet === "wildflowers").length).toBeGreaterThanOrEqual(6);
    expect(onScattered.length).toBeGreaterThan(0);
    expect(onScattered.every((p) => p.sheet === "grass_tuft_ash")).toBe(true);
    expect(growth.every((p) => !p.tall)).toBe(true);
    expect(onHope.length + onScattered.length).toBe(growth.length);
  });
});

describe("planBattlefield (FS-94CK3 §C R17, §J R52)", () => {
  it("should stand each golden furnishing as its prop on its point: banners on broken poles, the bones", () => {
    const pieces = planBattlefield(BARRENS_FURNISHINGS, { banner: "banner_pole", bone_pile: "bone_pile" }, SEED);
    expect(pieces.map((p) => [p.sheet, p.at])).toEqual(
      BARRENS_FURNISHINGS.map((f) => [f.kind === "banner" ? "banner_pole" : "bone_pile", f.at]),
    );
    expect(pieces.filter((p) => p.tall).map((p) => p.sheet)).toEqual(["banner_pole", "banner_pole"]);
  });

  it("should stand nothing for a furnishing kind it has no prop for", () => {
    expect(planBattlefield([{ kind: "rug", at: { x: 1, y: 1 } }], { banner: "banner_pole" }, SEED)).toEqual([]);
  });
});
