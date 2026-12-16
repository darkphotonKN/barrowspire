import { describe, expect, it } from "vitest";
import { projectedBounds, worldToScreen, type Point } from "@/render/iso/projection";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetAtlases, sheetScale } from "@/render/art/manifest";
import { fieldArt, sceneAtlases } from "@/render/art/sceneArt";
import { ChunkGrid } from "../chunks";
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
import { BARRENS_EDGE_KIT } from "./barrens";

const manifest = shippedManifest();
/** Every atlas page the Barrens holds: the resident groups and its own scene groups. */
const held = new Set(sceneAtlases(manifest, fieldArt("greywold_barrens")));
/** Whether a sheet is baked and loaded in the Barrens. */
const loaded = (name: string) => {
  const sheet = manifest.sheets[name];
  return sheet !== undefined && sheetAtlases(sheet).every((atlas) => held.has(atlas));
};
/** The new sheets the Barrens' row names (§E R27), each drawn as its stand-in until it is baked. */
const NEW_SHEETS = new Set(["wild_crag", "wild_mountain"]);
/** Whether a sheet is loaded with every new sheet still unbaked. */
const unbaked = (name: string) => !NEW_SHEETS.has(name) && loaded(name);

const piece = (sheet: string) => BARRENS_EDGE_KIT.pieces.find((p) => p.sheet === sheet);

describe("the Greywold Barrens' edge kit (FS-J08ZC §D R22–R26, R25 Greywold Barrens row)", () => {
  it("should draw grey crags, dead pines, rock, ash grass and a mountain wall: every sheet loaded in the Barrens, or new with a loaded stand-in", () => {
    const named = [
      ...BARRENS_EDGE_KIT.pieces.map((p) => p.sheet),
      ...(BARRENS_EDGE_KIT.flats ?? []).map((f) => f.sheet),
      ...(BARRENS_EDGE_KIT.runs ?? []).map((r) => r.sheet),
    ];
    expect(new Set(named)).toEqual(
      new Set(["wild_crag", "tree_pine_gloom", "tree_dead_snag", "rock", "grass_tuft_ash", "wild_mountain"]),
    );
    for (const entry of [...BARRENS_EDGE_KIT.pieces, ...(BARRENS_EDGE_KIT.runs ?? [])]) {
      if (NEW_SHEETS.has(entry.sheet)) {
        // the Barrens' grey stone stands in for its crags and its mountains until they are baked
        expect(entry.standIn, entry.sheet).toBe("rock");
        expect(loaded(entry.standIn!), `${entry.sheet}'s stand-in`).toBe(true);
      } else {
        expect(loaded(entry.sheet), entry.sheet).toBe(true);
        expect(entry.standIn, entry.sheet).toBeUndefined();
      }
    }
  });

  it("should stand dead pines in groves of one kind and crags in fields of their own, rock and ash grass low, a low piece in the thicket", () => {
    for (const grove of ["tree_pine_gloom", "wild_crag"]) {
      expect(piece(grove)?.cluster, grove).toBe(true);
      expect(piece(grove)?.low, grove).toBeFalsy();
    }
    expect(piece("tree_dead_snag")?.low).toBeFalsy();
    for (const low of ["rock", "grass_tuft_ash"]) expect(piece(low)?.low, low).toBe(true);
    // the south and east thicket lies inside the setback: it needs low pieces to stand at all (R13)
    expect(BARRENS_EDGE_KIT.pieces.some((p) => p.low && p.bands.includes("thicket"))).toBe(true);
  });

  it("should lean cold: the crags, the pines and the mountain wall under a frost-touched tint (R26, ADR-0116)", () => {
    const cold = [piece("wild_crag"), piece("tree_pine_gloom"), piece("tree_dead_snag"), ...(BARRENS_EDGE_KIT.runs ?? [])];
    for (const entry of cold) {
      expect(entry?.tint, entry?.sheet).toBeDefined();
      const [r, , b] = [(entry!.tint! >> 16) & 0xff, (entry!.tint! >> 8) & 0xff, entry!.tint! & 0xff];
      // a multiply that keeps more blue than red: it cools what it lies over
      expect(b, entry!.sheet).toBeGreaterThan(r);
    }
  });
});

/** The Barrens as the server lays it (FS-94CK3 R15): 5 600 x 4 800, the Road's gate at its south. */
const BARRENS = { width: 5600, height: 4800 };
/** The south gate on the edge, and the castle door well inside, which opens nothing (R14). */
const GATES: WildGate[] = [
  { at: { x: 2800, y: 4760 }, range: 80 },
  { at: { x: 2800, y: 2700 }, range: 80 },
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

const plan = (frame: WildEdgeInput["frame"], opts: { caps?: WildEdgeInput["caps"]; gates?: WildGate[] } = {}) =>
  planWildEdge({
    ...BARRENS,
    reach: projectedBounds(BARRENS.width, BARRENS.height, MARGIN),
    kit: BARRENS_EDGE_KIT,
    gates: opts.gates ?? GATES,
    keepClear: [],
    seed: worldSeed("field"),
    frame,
    ...(opts.caps ? { caps: opts.caps } : {}),
  });

describe("the Greywold Barrens' wild edge, planned from its kit (FS-J08ZC §C R11–R17, R20, §D R22)", () => {
  const { width, height } = BARRENS;

  it("should plan the same wild edge twice, under its caps", () => {
    const a = plan(baked);
    expect(a).toEqual(plan(baked));
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = plan(baked, { caps: { standing: Infinity, flat: Infinity } });
    const farthest = (p: WildEdgePlan) => Math.max(...p.standing.filter((s) => s.band === "wild").map((s) => s.past));
    console.info("Greywold Barrens wild edge", {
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
      { side: "n", long: width, along: thicket.filter((p) => p.at.y < 0).map((p) => p.at.x), gates: [] as number[] },
      { side: "s", long: width, along: thicket.filter((p) => p.at.y > height).map((p) => p.at.x), gates: [2800] },
      { side: "w", long: height, along: thicket.filter((p) => p.at.x < 0).map((p) => p.at.y), gates: [] as number[] },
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
    // the south gate's corridor stays open; the castle door, well inside, opens none
    for (const p of standing) expect(p.at.y > height && Math.abs(p.at.x - 2800) <= HALF, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
  });

  it("should lay the mountain wall along the whole north edge, unbroken but for a gate's corridor, as rock until baked", () => {
    const north = { at: { x: 1400, y: 40 }, range: 80 };
    for (const [frame, gates] of [standIns, baked].flatMap((f) => [GATES, [...GATES, north]].map((g) => [f, g] as const))) {
      // the plan as the scene holds it, under its cap: the wall is not thinned away
      const { standing } = plan(frame, { gates });
      for (const run of BARRENS_EDGE_KIT.runs ?? []) {
        expect(run.side, run.sheet).toBe("n");
        expect(run.depth, run.sheet).toBeGreaterThan(THICKET_DEPTH);
        const laid = standing.filter((p) => p.band === "run" && p.sheet === run.sheet);
        const xs = laid.map((p) => p.at.x).sort((a, b) => a - b);
        expect(xs.length, run.sheet).toBeGreaterThan(0);
        for (const p of laid) expect(p.at.y, run.sheet).toBe(-run.depth);
        // from corner to corner, but for what the camera's reach cuts off at each end
        expect(xs[0], run.sheet).toBeLessThanOrEqual(run.depth);
        expect(xs[xs.length - 1], run.sheet).toBeGreaterThanOrEqual(width - run.depth);
        for (let i = 1; i < xs.length; i++) {
          const [a, b] = [xs[i - 1], xs[i]];
          const corridor = gates.includes(north) && a < north.at.x && b > north.at.x;
          if (corridor) expect(b - a, `${run.sheet} across the corridor`).toBeLessThanOrEqual(2 * HALF + 2 * run.pitch);
          else expect(b - a, `${run.sheet} ${a}..${b}`).toBe(run.pitch);
        }
        if (gates.includes(north)) for (const x of xs) expect(Math.abs(x - north.at.x), run.sheet).toBeGreaterThan(HALF);
        // each joins its neighbours on screen once baked: its step along the edge is under its drawn width
        const own = baked(run.sheet);
        if (own) expect(worldToScreen(run.pitch, 0).x, run.sheet).toBeLessThan(own.width);
        // drawn as the rock while the wall is not baked, and as itself once it is
        expect(new Set(laid.map((p) => wildSheet(p, unbaked)))).toEqual(new Set(["rock"]));
        if (loaded(run.sheet)) expect(wildSheet(laid[0], loaded)).toBe(run.sheet);
      }
    }
    // and while unbaked, the close rank of crags joins as its rock: the wall stands unbroken as stone
    const ranks = (BARRENS_EDGE_KIT.runs ?? []).filter((r) => worldToScreen(r.pitch, 0).x < baked(r.standIn!)!.width);
    expect(ranks.map((r) => r.sheet)).toEqual(["wild_crag"]);
  });

  describe.each([
    ["stand-in", standIns],
    ["baked", baked],
  ] as const)("with %s frames", (_, frame) => {
    it("should stand only low pieces within the setback, and no frame it may draw over a player at the south or east edge", () => {
      const { standing } = plan(frame, { caps: { standing: Infinity, flat: Infinity } });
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

  it("should draw each planned crag as the Barrens' grey rock while wild_crag is unbaked, in fields of crags", () => {
    const crags = plan(standIns).standing.filter((p) => p.sheet === "wild_crag" && p.band !== "run");
    expect(crags.length).toBeGreaterThan(0);
    expect(new Set(crags.map((p) => wildSheet(p, unbaked)))).toEqual(new Set(["rock"]));
    // a crag stands in a field of crags: a cluster cell carries more than one
    const cells = new Map<string, number>();
    for (const { at } of crags) {
      const key = `${Math.floor(at.x / 200)},${Math.floor(at.y / 200)}`;
      cells.set(key, (cells.get(key) ?? 0) + 1);
    }
    expect(Math.max(...cells.values())).toBeGreaterThan(1);
    if (loaded("wild_crag")) expect(wildSheet(crags[0], loaded)).toBe("wild_crag");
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
    console.info("Greywold Barrens wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
