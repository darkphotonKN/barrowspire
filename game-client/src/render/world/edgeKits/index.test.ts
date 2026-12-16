import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, projectedBounds, screenToWorld, worldToScreen, type Point, type Rect } from "@/render/iso/projection";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetScale } from "@/render/art/manifest";
import { pastEdge, worldSeed } from "../ground";
import { HUB_CAMERA_MARGIN, HUB_KEEP_OUT, HUB_SIZE, HUB_WILD_KEEP_CLEAR } from "../hubKeepOut";
import {
  GATE_EDGE,
  RUN_AXIS,
  THICKET_DEPTH,
  WILD_FLOOR,
  planWildEdge,
  type FrameSize,
  type WildEdgeInput,
  type WildGate,
  type WildSide,
} from "../wildEdge";
import { EDGE_KITS, edgeKitOf } from "./index";
import { HUB_EDGE_KIT } from "./hub";
import { MEADOWS_EDGE_KIT } from "./meadows";
import { FEN_EDGE_KIT } from "./fen";
import { ROAD_EDGE_KIT } from "./road";
import { SANDS_EDGE_KIT } from "./sands";
import { BARRENS_EDGE_KIT } from "./barrens";
import { AIN_VESHAN_EDGE_KIT } from "./ain_veshan";

describe("the edge kits' registry (FS-J08ZC §D R22, R23; FS-R1SG7 §I R39)", () => {
  it("should map the hub and each outdoor field to the kit in its own file", () => {
    expect(EDGE_KITS).toEqual({
      hub: HUB_EDGE_KIT,
      gentle_meadows: MEADOWS_EDGE_KIT,
      forlorn_fen: FEN_EDGE_KIT,
      wayfarers_road: ROAD_EDGE_KIT,
      ashmar_sands: SANDS_EDGE_KIT,
      greywold_barrens: BARRENS_EDGE_KIT,
      ain_veshan: AIN_VESHAN_EDGE_KIT,
    });
    for (const world of Object.keys(EDGE_KITS)) expect(edgeKitOf(world), world).toBe(EDGE_KITS[world as keyof typeof EDGE_KITS]);
  });

  it("should give a world with no entry no kit: the ground runs on, nothing stands", () => {
    expect(edgeKitOf("somewhere_new")).toBeUndefined();
    expect(edgeKitOf("constructor")).toBeUndefined();
  });

  it("should give an interior world and a dev room no kit, whatever the registry holds", () => {
    for (const world of ["tomb_veiled_queen", "varnhold_hall", "dev_test_room", "dev_cellar_1", "dev_cellar_2"])
      expect(edgeKitOf(world), world).toBeUndefined();
  });
});

const manifest = shippedManifest();
/** A sheet's frame as the scene draws it (`wildFrame`): the baked sheet, unscaled to screen px. */
const baked = (name: string): FrameSize | undefined => {
  const sheet = manifest.sheets[name];
  if (!sheet) return undefined;
  const k = sheetScale(sheet);
  return { width: sheet.frameWidth / k, height: sheet.frameHeight / k, anchor: sheet.anchor };
};

describe("every edge kit's runs (FS-J08ZC §D R22)", () => {
  it.each(Object.keys(EDGE_KITS))("should draw %s's runs on a sheet baked along both axes as the axis each side runs", (world) => {
    for (const run of edgeKitOf(world)!.runs ?? []) {
      const animations = Object.keys(manifest.sheets[run.sheet]?.animations ?? {});
      const label = `${world} ${run.sheet} ${run.side}`;
      // a named animation is one the sheet has, else its own sheet draws the placeholder
      if (run.animation !== undefined && animations.length > 0) expect(animations, label).toContain(run.animation);
      // absent, the sheet's first: on a two-axis sheet that lies across the run on one pair of sides
      if (animations.includes("x") && animations.includes("y")) expect(run.animation, label).toBe(RUN_AXIS[run.side]);
    }
  });
});

const gate = (x: number, y: number): WildGate => ({ at: { x, y }, range: 80 });
/**
 * Every registered outdoor world as its scene plans it: its size (the server's), its camera margin,
 * its edge gates, the hub's keep-clear rects and its seed. Gates inside the map open nothing (R14).
 */
const WORLDS: Record<string, Omit<WildEdgeInput, "kit" | "reach" | "frame"> & { margin: number }> = {
  hub: {
    ...HUB_SIZE,
    margin: HUB_CAMERA_MARGIN,
    gates: HUB_KEEP_OUT.gates.at.map((at) => ({ at, range: HUB_KEEP_OUT.gates.range })),
    keepClear: HUB_WILD_KEEP_CLEAR,
    seed: worldSeed("hub"),
  },
  gentle_meadows: { width: 4000, height: 2600, margin: 120, gates: [gate(40, 1300), gate(3960, 1300)], keepClear: [], seed: worldSeed("field") },
  forlorn_fen: { width: 4000, height: 3200, margin: 120, gates: [gate(3960, 1600)], keepClear: [], seed: worldSeed("field") },
  wayfarers_road: { width: 6400, height: 4000, margin: 120, gates: [gate(40, 2000), gate(3400, 40), gate(5400, 3960)], keepClear: [], seed: worldSeed("field") },
  ashmar_sands: { width: 6000, height: 4800, margin: 120, gates: [gate(3000, 60)], keepClear: [], seed: worldSeed("field") },
  greywold_barrens: { width: 5600, height: 4800, margin: 120, gates: [gate(2800, 4760)], keepClear: [], seed: worldSeed("field") },
  ain_veshan: { width: 3200, height: 2400, margin: 120, gates: [gate(1600, 60)], keepClear: [], seed: worldSeed("field") },
};

/** The side a point outside the map lies furthest past, as the planner names it. */
function sideOf(p: Point, width: number, height: number): WildSide {
  const past: [WildSide, number][] = [["n", -p.y], ["e", p.x - width], ["s", p.y - height], ["w", -p.x]];
  return past.reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/**
 * How far past each side the camera's reach shows, world px, outside every gate's corridor (R14):
 * sampled every half tile over the reach.
 */
function reachPast(reach: Rect, width: number, height: number, gates: readonly WildGate[]): Record<WildSide, number> {
  const half = (g: WildGate) => Math.max(g.range, 60) + 40;
  const corridor = (p: Point, side: WildSide) =>
    gates.some((g) => {
      const near = { n: g.at.y <= GATE_EDGE, s: height - g.at.y <= GATE_EDGE, w: g.at.x <= GATE_EDGE, e: width - g.at.x <= GATE_EDGE }[side];
      const off = side === "n" || side === "s" ? Math.abs(p.x - g.at.x) : Math.abs(p.y - g.at.y);
      return near && off <= half(g);
    });
  const corners = [
    screenToWorld(reach.x, reach.y),
    screenToWorld(reach.x + reach.width, reach.y),
    screenToWorld(reach.x, reach.y + reach.height),
    screenToWorld(reach.x + reach.width, reach.y + reach.height),
  ];
  const most: Record<WildSide, number> = { n: 0, e: 0, s: 0, w: 0 };
  const step = WORLD_PX_PER_TILE / 2;
  const [x0, x1] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))];
  const [y0, y1] = [Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))];
  for (let x = x0; x <= x1; x += step)
    for (let y = y0; y <= y1; y += step) {
      const p = { x, y };
      const past = pastEdge(p, width, height);
      if (past === 0) continue;
      const s = worldToScreen(x, y);
      if (s.x < reach.x || s.x > reach.x + reach.width || s.y < reach.y || s.y > reach.y + reach.height) continue;
      const side = sideOf(p, width, height);
      if (!corridor(p, side)) most[side] = Math.max(most[side], past);
    }
  return most;
}

/**
 * How short of the reach the farthest piece may fall (R12): three of the floor's spacings. The
 * reach past a side narrows to a point, so its last stretch holds few cells at the floor's density.
 */
const SHORT_OF_REACH = (3 * WORLD_PX_PER_TILE) / Math.sqrt(WILD_FLOOR.density);

describe("every outdoor world's wild edge, planned from its own kit (FS-J08ZC §C R12, R16)", () => {
  it.each(Object.keys(EDGE_KITS))(
    "should fill %s's camera reach past every side but a gate's corridor, its cap thinning nothing",
    (world) => {
      // a world joins the registry with its row here
      expect(WORLDS[world], world).toBeDefined();
      const { margin, ...rest } = WORLDS[world];
      const kit = edgeKitOf(world)!;
      const input: WildEdgeInput = { ...rest, reach: projectedBounds(rest.width, rest.height, margin), kit, frame: baked };
      const plan = planWildEdge(input);
      const reach = reachPast(input.reach, rest.width, rest.height, rest.gates);
      const farthest: Record<WildSide, number> = { n: 0, e: 0, s: 0, w: 0 };
      for (const p of plan.standing) if (p.past > THICKET_DEPTH) farthest[p.side] = Math.max(farthest[p.side], p.past);
      console.info(`${world} wild edge`, {
        standing: plan.standing.length,
        flat: plan.flat.length,
        reach: Object.fromEntries(Object.entries(reach).map(([side, d]) => [side, Math.round(d)])),
        farthest: Object.fromEntries(Object.entries(farthest).map(([side, d]) => [side, Math.round(d)])),
      });
      for (const side of ["n", "e", "s", "w"] as const)
        expect(farthest[side], `${world} ${side}`).toBeGreaterThanOrEqual(reach[side] - SHORT_OF_REACH);
      // the cap is for cost: it thins nothing, of the standing pieces or the flat
      const whole = planWildEdge({ ...input, caps: { standing: Infinity, flat: Infinity } });
      expect(plan.standing.length, `${world} standing`).toBe(whole.standing.length);
      expect(plan.flat.length, `${world} flat`).toBe(whole.flat.length);
    },
  );
});
