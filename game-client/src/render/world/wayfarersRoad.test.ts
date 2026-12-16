import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@/render/iso/projection";
import { ROAD_RUN_ON, planGround } from "./ground";
import type { KeepOut } from "./fieldDressing";
import {
  ROAD_HALF,
  WAYFARERS_ROADS,
  planBareSignposts,
  planCrossings,
  planRoadPaths,
  roadEdgeEnds,
  type RoadLook,
} from "./wayfarersRoad";

const LOOK: RoadLook = {
  plan: WAYFARERS_ROADS,
  crossings: { bridge: "bridge_plank", ford: "ford_stones" },
};
const { width: W, height: H } = WAYFARERS_ROADS.size;
const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

describe("planRoadPaths (FS-W7RM2 §F R25)", () => {
  const paths = planRoadPaths(WAYFARERS_ROADS);
  const dirt = (p: Point) => paths.some((r) => inside(p, r));

  it("should lay every golden road as dirt its whole length, 160 px wide", () => {
    for (const { name, points } of WAYFARERS_ROADS.roads)
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
        for (let t = 0; t <= 1; t += 0.05)
          for (const off of [0, ROAD_HALF * 0.95, -ROAD_HALF * 0.95]) {
            const p = {
              x: a.x + (b.x - a.x) * t + nx * off,
              y: a.y + (b.y - a.y) * t + ny * off,
            };
            expect(
              dirt(p),
              `${name} leg ${i} at ${Math.round(p.x)},${Math.round(p.y)}`,
            ).toBe(true);
          }
      }
  });

  it("should lay no dirt far from every road", () => {
    // the north-east corner holds no road
    expect(dirt({ x: 6200, y: 300 })).toBe(false);
    expect(
      paths.every(
        (r) => r.width === 2 * ROAD_HALF && r.height === 2 * ROAD_HALF,
      ),
    ).toBe(true);
  });

  it("should run each road ending on the map's edge on over it, so the edge row is dirt, never a blend", () => {
    const ground = planGround({ width: W, height: H, kind: "field", paths });
    const tileAt = (p: Point) =>
      ground.find(
        (g) => Math.abs(g.at.x - p.x) <= 20 && Math.abs(g.at.y - p.y) <= 20,
      )!;
    for (const end of roadEdgeEnds(WAYFARERS_ROADS)) {
      const edgeTile = {
        x: Math.min(Math.max(end.x, 20), W - 20),
        y: Math.min(Math.max(end.y, 20), H - 20),
      };
      expect(tileAt(edgeTile).sheet, `${end.x},${end.y}`).toBe("ground_dirt");
    }
  });

  it("should run each road ending on the map's edge on past it, in its own direction, as far as it fades (FS-J08ZC §B R8)", () => {
    for (const end of roadEdgeEnds(WAYFARERS_ROADS)) {
      const out = end.x <= 0 ? { x: -1, y: 0 } : end.x >= W ? { x: 1, y: 0 } : end.y <= 0 ? { x: 0, y: -1 } : { x: 0, y: 1 };
      expect(dirt({ x: end.x + out.x * ROAD_RUN_ON, y: end.y + out.y * ROAD_RUN_ON }), `${end.x},${end.y}`).toBe(true);
    }
  });
});

describe("planBareSignposts (FS-W7RM2 §B R6, R7; §F R29)", () => {
  const ends = roadEdgeEnds(WAYFARERS_ROADS);
  const at = (x: number, y: number) => ({ position: { x, y } });

  it("should find a road end on each of the west, north and south edges", () => {
    expect(ends).toHaveLength(3);
    expect(ends.some((p) => p.x === 0)).toBe(true);
    expect(ends.some((p) => p.y === 0)).toBe(true);
    expect(ends.some((p) => p.y === H)).toBe(true);
  });

  it("should stand a bare signpost only at a road end with no gate on the wire, inside the map", () => {
    // the west and south gates, as wayfarers_road_map.go stands them; the north gate not yet built
    const posts = planBareSignposts(WAYFARERS_ROADS, [
      at(40, 2000),
      at(5400, 3960),
    ]);
    expect(posts).toHaveLength(1);
    const [post] = posts;
    expect(Math.abs(post.x - 3400)).toBeLessThan(120);
    expect(post.y).toBeGreaterThan(0);
    expect(post.y).toBeLessThan(200);
  });

  it("should stand none once every road end has its gate, and one at every end with none", () => {
    expect(
      planBareSignposts(WAYFARERS_ROADS, [
        at(40, 2000),
        at(3400, 40),
        at(5400, 3960),
      ]),
    ).toEqual([]);
    expect(planBareSignposts(WAYFARERS_ROADS, [])).toHaveLength(3);
  });
});

describe("planCrossings (FS-W7RM2 §F R30)", () => {
  /** The stream either side of the bridge's gap, and of the ford's, as LayStream lays them. */
  const water = (x: number, y: number): KeepOut => ({
    x,
    y,
    width: 100,
    height: 200,
    dressing: "water",
  });
  const STREAM = [
    water(4370, 1800),
    water(4365, 2240),
    water(4350, 3200),
    water(4350, 3560),
  ];

  it("should stand a plank bridge or a ford's stepping stones on each golden crossing, its deck along the road", () => {
    const { pieces } = planCrossings(LOOK, STREAM);
    expect(pieces).toHaveLength(WAYFARERS_ROADS.crossings.length);
    expect(pieces.map((p) => p.sheet)).toEqual(["bridge_plank", "ford_stones"]);
  });

  it("should run the stream's water on across the road under each crossing, as wide as the stream beside it", () => {
    const { water: strips } = planCrossings(LOOK, STREAM);
    expect(strips).toHaveLength(2);
    for (const [i, c] of WAYFARERS_ROADS.crossings.entries()) {
      const strip = strips[i];
      expect(inside(c.at, strip)).toBe(true);
      expect(strip.banks).toEqual(["east", "west"]);
    }
  });

  it("should stand the prop alone where no water lies near its crossing", () => {
    const { pieces, water: strips } = planCrossings(LOOK, []);
    expect(pieces).toHaveLength(WAYFARERS_ROADS.crossings.length);
    expect(strips).toEqual([]);
  });
});
