import { describe, expect, it } from "vitest";
import { projectedBounds, worldToScreen, type Point } from "@/render/iso/projection";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetAtlases, sheetScale } from "@/render/art/manifest";
import { fieldArt, sceneAtlases } from "@/render/art/sceneArt";
import { ChunkGrid } from "../chunks";
import { WAYFARERS_LOOK } from "../fieldLook";
import { worldSeed } from "../ground";
import {
  FRONT_SETBACK,
  PLAYER_BOX,
  THICKET_DEPTH,
  WILD_CAP,
  WILD_CHUNK,
  WILD_SHOWN_MAX,
  planWildEdge,
  wildSheet,
  type FrameSize,
  type WildEdgeInput,
  type WildEdgePlan,
  type WildGate,
} from "../wildEdge";
import { MEADOWS_EDGE_KIT } from "./meadows";
import { ROAD_EDGE_KIT } from "./road";

const manifest = shippedManifest();
/** Every atlas page the Road holds: the resident groups and its own scene groups. */
const held = new Set(sceneAtlases(manifest, fieldArt("wayfarers_road")));
/** Whether a sheet is baked and loaded on the Road. */
const loaded = (name: string) => {
  const sheet = manifest.sheets[name];
  return sheet !== undefined && sheetAtlases(sheet).every((atlas) => held.has(atlas));
};
/** The one new sheet the Road's row names (§E R27), drawn as its stand-in until it is baked. */
const NEW_SHEETS = new Set(["wild_hill"]);

const hills = () => ROAD_EDGE_KIT.pieces.filter((p) => p.sheet === "wild_hill");
const piece = (sheet: string) => ROAD_EDGE_KIT.pieces.find((p) => p.sheet === sheet);

describe("the Wayfarers' Road's edge kit (FS-J08ZC §D R22–R26, R25 Wayfarers' Road row)", () => {
  it("should draw copses, hedgerows, low hills and cairns: every sheet loaded on the Road, or new with a loaded stand-in", () => {
    const named = [
      ...ROAD_EDGE_KIT.pieces.map((p) => p.sheet),
      ...(ROAD_EDGE_KIT.flats ?? []).map((f) => f.sheet),
      ...(ROAD_EDGE_KIT.runs ?? []).map((r) => r.sheet),
    ];
    expect(new Set(named)).toEqual(new Set(["tree_oak", "tree_pine", "bush", "fern", "rock", "cairn", "wild_hill", "decal_grass_tuft"]));
    for (const entry of [...ROAD_EDGE_KIT.pieces, ...(ROAD_EDGE_KIT.runs ?? [])]) {
      if (NEW_SHEETS.has(entry.sheet)) {
        expect(entry.standIn, entry.sheet).toBeDefined();
        expect(loaded(entry.standIn!), `${entry.sheet}'s stand-in ${entry.standIn}`).toBe(true);
      } else {
        expect(loaded(entry.sheet), entry.sheet).toBe(true);
        expect(entry.standIn, entry.sheet).toBeUndefined();
      }
    }
    for (const flat of ROAD_EDGE_KIT.flats ?? []) expect(loaded(flat.sheet), flat.sheet).toBe(true);
  });

  it("should stand copses as the Meadows' woods of one kind, and bush, rock and cairn low, a low piece in the thicket", () => {
    for (const tree of ["tree_oak", "tree_pine"]) {
      expect(piece(tree)?.cluster, tree).toBe(true);
      expect(piece(tree)?.low, tree).toBeFalsy();
    }
    for (const low of ["bush", "rock", "cairn", "fern"]) expect(piece(low)?.low, low).toBe(true);
    // the south and east thicket lies inside the setback: it needs low pieces to stand at all (R13)
    expect(ROAD_EDGE_KIT.pieces.some((p) => p.low && p.bands.includes("thicket"))).toBe(true);
  });

  it("should run the Meadows' hedgerows on the north and west, beyond the thicket", () => {
    expect(ROAD_EDGE_KIT.runs).toEqual(MEADOWS_EDGE_KIT.runs);
    for (const run of ROAD_EDGE_KIT.runs ?? []) {
      expect(["n", "w"], run.sheet).toContain(run.side);
      expect(run.low, run.sheet).toBe(true);
      expect(run.depth, run.sheet).toBeGreaterThan(THICKET_DEPTH);
    }
  });

  it("should stand low hills in the wild, clustered, under the Road's own grass tint, a cluster of bush and rock until baked", () => {
    expect(hills().length).toBeGreaterThan(0);
    for (const hill of hills()) {
      expect(hill.cluster).toBe(true);
      expect(hill.low).toBeFalsy();
      expect(hill.bands).toEqual(["wild"]);
      // the hill is grassed in the ground's own turf, so the Road's ground tint reads on it (R26, §E R27)
      expect(hill.tint).toBe(WAYFARERS_LOOK.ground.tint);
    }
    expect(new Set(hills().map((h) => h.standIn))).toEqual(new Set(["bush", "rock"]));
  });
});

/** The Road as the server lays it: 6400 x 4000, a gate at its west, north and south road ends. */
const ROAD = { width: 6400, height: 4000 };
const GATES: WildGate[] = [
  { at: { x: 40, y: 2000 }, range: 80 },
  { at: { x: 3400, y: 40 }, range: 80 },
  { at: { x: 5400, y: 3960 }, range: 80 },
];
/** A gate's corridor half-width (R14): `max(range, 60) + 40`. */
const HALF = 120;
/** FieldScene's camera margin. */
const MARGIN = 120;

/** A sheet's frame as the scene draws it (`wildFrame`): the baked sheet, unscaled to screen px. */
const baked = (name: string): FrameSize | undefined => {
  const sheet = manifest.sheets[name];
  if (!sheet) return undefined;
  const k = sheetScale(sheet);
  return { width: sheet.frameWidth / k, height: sheet.frameHeight / k, anchor: sheet.anchor };
};
/** The frames with every new sheet still unbaked: its pieces measured by their stand-ins alone. */
const standIns = (name: string) => (NEW_SHEETS.has(name) ? undefined : baked(name));

const plan = (frame: WildEdgeInput["frame"], caps?: WildEdgeInput["caps"]) =>
  planWildEdge({
    ...ROAD,
    reach: projectedBounds(ROAD.width, ROAD.height, MARGIN),
    kit: ROAD_EDGE_KIT,
    gates: GATES,
    keepClear: [],
    seed: worldSeed("field"),
    frame,
    ...(caps ? { caps } : {}),
  });

describe("the Wayfarers' Road's wild edge, planned from its kit (FS-J08ZC §C R11–R17, R20)", () => {
  const { width, height } = ROAD;

  it("should plan the same wild edge twice, under its caps", () => {
    const a = plan(baked);
    expect(a).toEqual(plan(baked));
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = plan(baked, { standing: Infinity, flat: Infinity });
    const farthest = (p: WildEdgePlan) => Math.max(...p.standing.filter((s) => s.band === "wild").map((s) => s.past));
    console.info("Wayfarers' Road wild edge", {
      standing: a.standing.length,
      flat: a.flat.length,
      uncapped: { standing: whole.standing.length, flat: whole.flat.length },
      wildReach: { capped: Math.round(farthest(a)), uncapped: Math.round(farthest(whole)) },
    });
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for a gate's corridor", () => {
    const { standing } = plan(baked);
    const thicket = standing.filter((p) => p.band === "thicket");
    const edges = [
      { side: "n", long: width, along: thicket.filter((p) => p.at.y < 0).map((p) => p.at.x), gates: [3400] },
      { side: "s", long: width, along: thicket.filter((p) => p.at.y > height).map((p) => p.at.x), gates: [5400] },
      { side: "w", long: height, along: thicket.filter((p) => p.at.x < 0).map((p) => p.at.y), gates: [2000] },
      { side: "e", long: height, along: thicket.filter((p) => p.at.x > width).map((p) => p.at.y), gates: [] as number[] },
    ];
    for (const { side, long, along, gates } of edges) {
      const points = [0, ...along.filter((a) => a > 0 && a < long), long].sort((a, b) => a - b);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        if (gates.some((g) => a < g + HALF && b > g - HALF)) continue;
        expect(b - a, `${side} ${a}..${b}`).toBeLessThanOrEqual(60);
      }
    }
    // and each gate's corridor stays open
    const inCorridor = ({ x, y }: Point) =>
      (x < 0 && Math.abs(y - 2000) <= HALF) || (y < 0 && Math.abs(x - 3400) <= HALF) || (y > height && Math.abs(x - 5400) <= HALF);
    for (const p of standing) expect(inCorridor(p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
  });

  describe.each([
    ["stand-in", standIns],
    ["baked", baked],
  ] as const)("with %s frames", (_, frame) => {
    it("should stand only low pieces within the setback, and no frame it may draw over a player at the south or east edge", () => {
      const { standing } = plan(frame, { standing: Infinity, flat: Infinity });
      const feet = [
        ...Array.from({ length: width / 4 + 1 }, (_, i) => worldToScreen(i * 4, height)),
        ...Array.from({ length: height / 4 + 1 }, (_, i) => worldToScreen(width, i * 4)),
      ];
      const coversAPlayer = (f: FrameSize, at: Point) => {
        const s = worldToScreen(at.x, at.y);
        const [x0, y0] = [s.x - f.anchor.x * f.width, s.y - f.anchor.y * f.height];
        return feet.some(
          (q) => q.x - PLAYER_BOX.left < x0 + f.width && q.x + PLAYER_BOX.right > x0 && q.y - PLAYER_BOX.up < y0 + f.height && q.y + PLAYER_BOX.down > y0,
        );
      };
      const front = standing.filter((p) => p.at.x > width || p.at.y > height);
      expect(front.some((p) => p.band === "thicket" && p.low)).toBe(true);
      expect(front.some((p) => !p.low)).toBe(true);
      for (const p of front) {
        const setback = (p.at.y > height && p.at.y - height <= FRONT_SETBACK) || (p.at.x > width && p.at.x - width <= FRONT_SETBACK);
        if (setback) expect(p.low, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(true);
        if (p.low) continue;
        const frames = [p.sheet, p.standIn].map((s) => (s === undefined ? undefined : frame(s))).filter((f) => f !== undefined);
        expect(frames.length, p.sheet).toBeGreaterThan(0);
        for (const f of frames) expect(coversAPlayer(f, p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
      }
    });
  });

  it("should draw each planned low hill as its stand-in, a cluster of bush and rock, while wild_hill is unbaked", () => {
    const hillsPlanned = plan(standIns).standing.filter((p) => p.sheet === "wild_hill");
    expect(hillsPlanned.length).toBeGreaterThan(0);
    const unbaked = (name: string) => !NEW_SHEETS.has(name) && loaded(name);
    const drawn = hillsPlanned.map((p) => wildSheet(p, unbaked));
    expect(new Set(drawn)).toEqual(new Set(["bush", "rock"]));
    // a hill stands in a wood of hills: a cluster cell carries more than one
    const cells = new Map<string, number>();
    for (const { at } of hillsPlanned) {
      const key = `${Math.floor(at.x / 200)},${Math.floor(at.y / 200)}`;
      cells.set(key, (cells.get(key) ?? 0) + 1);
    }
    expect(Math.max(...cells.values())).toBeGreaterThan(1);
    // once baked and loaded, it draws as itself
    if (loaded("wild_hill")) expect(wildSheet(hillsPlanned[0], loaded)).toBe("wild_hill");
  });

  it("should show no more than WILD_SHOWN_MAX standing pieces at any camera position at the logical view", () => {
    const reach = projectedBounds(width, height, MARGIN);
    const grid = new ChunkGrid(reach, WILD_CHUNK);
    const perChunk = new Array<number>(grid.rects.length).fill(0);
    for (const { at } of plan(baked).standing) perChunk[grid.indexAt(worldToScreen(at.x, at.y))]++;
    const view = { width: 1280, height: 720 };
    let most = 0;
    for (let x = reach.x; x <= reach.x + reach.width - view.width + 80; x += 80)
      for (let y = reach.y; y <= reach.y + reach.height - view.height + 80; y += 80)
        most = Math.max(most, grid.near({ x, y, ...view }).reduce((sum, i) => sum + perChunk[i], 0));
    console.info("Wayfarers' Road wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
