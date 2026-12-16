/**
 * The Wayfarers' Road's roads (FS-W7RM2 §C R9, R11, R14; §F R25, R29, R30): what the server never
 * sends. Its roads are ground paint and its crossings dressing, so `wayfarers_road_map.go`'s golden
 * test writes them to `wayfarersRoad.golden.json`, imported here as data and never hand-edited;
 * {@link WAYFARERS_ROADS} is its typed mirror, held to it by vitest.
 *
 * From the plan: each road's run of dirt for the ground (`planRoadPaths`), a bare signpost at each
 * road end on the map's edge where no gate stands yet (`planBareSignposts`), and a plank bridge or a
 * ford's stepping stones at each crossing, over a strip of the stream's water (`planCrossings`).
 * Every choice is a position, never `Math.random`: every client draws the same Road. Pure planning,
 * no Phaser; `FieldScene` draws it.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Point, Rect } from "@/render/iso/projection";
import golden from "./wayfarersRoad.golden.json";
import { ROAD_RUN_ON } from "./ground";
import {
  WATER_BANK,
  planRoadHome,
  waterSurface,
  type FieldPiece,
  type KeepOut,
  type WaterSurface,
} from "./fieldDressing";

/** One road: a named polyline of world points, 160 px wide (§C R9). */
export interface FieldRoad {
  name: string;
  points: readonly Point[];
}

/** How a road crosses the stream: by a whole bridge, or a ford (§C R11). */
export type CrossingKind = "bridge" | "ford";

/** A stream gap a road passes through: its centre on the road, the way the road (a bridge's deck) runs, and how. */
export interface RoadCrossing {
  at: Point;
  run: "east_west" | "north_south";
  kind: CrossingKind;
}

/** A field's road plan, from its golden: its size, its roads and its crossings. */
export interface RoadPlan {
  size: { width: number; height: number };
  roads: readonly FieldRoad[];
  crossings: readonly RoadCrossing[];
}

/** The golden, in the client's shape (§C R14). */
export const WAYFARERS_ROADS: RoadPlan = {
  size: { width: golden.mapSize.w, height: golden.mapSize.h },
  roads: golden.roads,
  crossings: golden.crossings.map(({ x, y, run, kind }) => ({
    at: { x, y },
    run: run as RoadCrossing["run"],
    kind: kind as CrossingKind,
  })),
};

/** How a field lays its golden roads: the plan, and the baked sheets its crossings stand. */
export interface RoadLook {
  plan: RoadPlan;
  /** A crossing's sheet by its kind, with an `x` and a `y` animation for the way its deck runs. */
  crossings: Readonly<Record<CrossingKind, string>>;
}

/** Half a road's width, world px: the server's 160 px corridor (§C R9). */
export const ROAD_HALF = 80;
/** How far apart along a road its dirt squares are laid, world px: close, so its edge reads smooth on the tile grid. */
const ROAD_STEP = 40;
/**
 * How far a road runs on past the map's edge it ends on: as far as it fades into the wild ground
 * there (FS-J08ZC §B R8), so the edge row reads as dirt, never a blend.
 */
const ROAD_OUT = ROAD_RUN_ON;

/** The map edge a road end lies on, if it lies on one, and the way out over it. */
function edgeOut(p: Point, size: RoadPlan["size"]): Point | undefined {
  if (p.x <= 0) return { x: -1, y: 0 };
  if (p.x >= size.width) return { x: 1, y: 0 };
  if (p.y <= 0) return { x: 0, y: -1 };
  if (p.y >= size.height) return { x: 0, y: 1 };
  return undefined;
}

const square = (c: Point): Rect => ({
  x: c.x - ROAD_HALF,
  y: c.y - ROAD_HALF,
  width: 2 * ROAD_HALF,
  height: 2 * ROAD_HALF,
});

/**
 * Every road's dirt (§F R25): a 160 px square every `ROAD_STEP` along each leg of its polyline, so
 * the ground lays it as one run of dirt, blended into the grass by the grass–dirt tile; a road
 * ending on the map's edge runs on over it, and the ground fades it into the wild ground there
 * (FS-J08ZC §B R8).
 */
export function planRoadPaths(plan: RoadPlan): Rect[] {
  const rects: Rect[] = [];
  for (const { points } of plan.roads) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / ROAD_STEP),
      );
      for (let s = i === 1 ? 0 : 1; s <= steps; s++)
        rects.push(
          square({
            x: a.x + ((b.x - a.x) * s) / steps,
            y: a.y + ((b.y - a.y) * s) / steps,
          }),
        );
    }
    for (const end of [points[0], points[points.length - 1]]) {
      const out = end && edgeOut(end, plan.size);
      if (!out) continue;
      for (let d = ROAD_STEP; d <= ROAD_OUT; d += ROAD_STEP)
        rects.push(square({ x: end.x + out.x * d, y: end.y + out.y * d }));
    }
  }
  return rects;
}

/** Every road end on the map's edge (§B R7): where a gate stands, or will. */
export function roadEdgeEnds(plan: RoadPlan): Point[] {
  return plan.roads
    .flatMap(({ points }) => [points[0], points[points.length - 1]])
    .filter((p) => p && edgeOut(p, plan.size));
}

/** How near a gate must stand to a road end to be that end's gate, world px (the server sets each 40 in). */
const GATE_AT_END = 200;
/** How far in from the edge a road end's gate stands, world px, where its signpost is measured from. */
const GATE_IN = 40;

/**
 * A bare signpost at each road end on the map's edge with no gate on the wire (§B R6, R7; Edge
 * States "A gate whose destination is not built yet"): where the gate's own signpost would stand,
 * reading nothing. A gated end's signpost is the gate's, with its words (§F R29).
 */
export function planBareSignposts(
  plan: RoadPlan,
  gates: readonly { position: Point }[],
): Point[] {
  return roadEdgeEnds(plan)
    .filter(
      (end) =>
        !gates.some(
          (g) =>
            Math.hypot(g.position.x - end.x, g.position.y - end.y) <=
            GATE_AT_END,
        ),
    )
    .map((end) => {
      const out = edgeOut(end, plan.size)!;
      const gate = { x: end.x - out.x * GATE_IN, y: end.y - out.y * GATE_IN };
      return planRoadHome(gate, plan.size).signpost;
    });
}

/** A crossing's prop: a baked piece, its deck running along `animation`'s axis. */
export interface CrossingPiece extends FieldPiece {
  animation: "x" | "y";
}

/** How far up and down the stream a crossing looks for the water either side of its gap, world px. */
const CROSSING_REACH = 400;

/**
 * What stands at each crossing (§F R30): a plank bridge or a ford's stepping stones on its centre,
 * its deck along the road, and under it a strip of the stream's water across the road, as wide as the
 * stream either side of the gap, so the water runs on under the bridge and through the ford. The
 * gap past the road stays the server's open ground. Where no water lies near, the prop alone.
 */
export function planCrossings(
  look: RoadLook,
  keepOuts: readonly KeepOut[],
): { pieces: CrossingPiece[]; water: WaterSurface[] } {
  const streams = keepOuts.filter((k) => k.dressing === "water");
  return {
    pieces: look.plan.crossings.map(({ at, run, kind }) => ({
      sheet: look.crossings[kind],
      index: 0,
      at,
      tall: false,
      animation: run === "east_west" ? "x" : "y",
    })),
    water: look.plan.crossings.flatMap((crossing) =>
      waterUnder(crossing, streams),
    ),
  };
}

/**
 * The stream's water run on across the road at `crossing`: a strip the road's width, as broad as the
 * nearest water rect either side of the gap (averaged where there are two), drawn in by its bank.
 * Its banks run with the stream's; across the road it meets the dry gap, unrounded. None where no
 * water lies within reach.
 */
function waterUnder(
  { at, run }: RoadCrossing,
  streams: readonly KeepOut[],
): WaterSurface[] {
  const ew = run === "east_west";
  // along the stream, which runs across the road: y for a road running east-west
  const along = (k: KeepOut): [number, number] =>
    ew ? [k.y, k.y + k.height] : [k.x, k.x + k.width];
  const across = (k: KeepOut): [number, number] =>
    ew ? [k.x, k.x + k.width] : [k.y, k.y + k.height];
  const [c, cross] = ew ? [at.y, at.x] : [at.x, at.y];
  const near = streams.filter((k) => {
    const [a0, a1] = across(k);
    return a1 >= cross - CROSSING_REACH / 2 && a0 <= cross + CROSSING_REACH / 2;
  });
  const before = near
    .filter((k) => along(k)[1] <= c && c - along(k)[1] <= CROSSING_REACH)
    .sort((p, q) => along(q)[1] - along(p)[1])[0];
  const after = near
    .filter((k) => along(k)[0] >= c && along(k)[0] - c <= CROSSING_REACH)
    .sort((p, q) => along(p)[0] - along(q)[0])[0];
  const sides = [before, after]
    .filter((k): k is KeepOut => k !== undefined)
    .map((k) => {
      const [a0, a1] = across(k);
      const bank = Math.min(k.width, k.height) * WATER_BANK;
      return [a0 + bank, a1 - bank];
    });
  if (sides.length === 0) return [];
  const lo = sides.reduce((sum, [a]) => sum + a, 0) / sides.length;
  const hi = sides.reduce((sum, [, b]) => sum + b, 0) / sides.length;
  const strip: Rect = ew
    ? { x: lo, y: c - ROAD_HALF, width: hi - lo, height: 2 * ROAD_HALF }
    : { x: c - ROAD_HALF, y: lo, width: 2 * ROAD_HALF, height: hi - lo };
  // no bank where it meets the dry gap: those sides count as joined
  return [waterSurface(strip, { north: ew, south: ew, east: !ew, west: !ew })];
}
