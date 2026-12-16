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
import { SANDS_EDGE_KIT } from "./sands";

const manifest = shippedManifest();
/** Every atlas page the Sands holds: the resident groups and its own scene groups. */
const held = new Set(sceneAtlases(manifest, fieldArt("ashmar_sands")));
/** Whether a sheet is baked and loaded in the Sands. */
const loaded = (name: string) => {
  const sheet = manifest.sheets[name];
  return sheet !== undefined && sheetAtlases(sheet).every((atlas) => held.has(atlas));
};
/** The one new sheet the Sands' row names (§E R27), drawn as its stand-in while it is not baked. */
const NEW_SHEETS = new Set(["wild_mesa"]);

const piece = (sheet: string) => SANDS_EDGE_KIT.pieces.find((p) => p.sheet === sheet);

describe("the Ashmar Sands' edge kit (FS-J08ZC §D R22–R26, R25 Ashmar Sands row)", () => {
  it("should draw high dunes, mesas, bones, scrub and ripples: every sheet loaded in the Sands, or new with a loaded stand-in", () => {
    const named = [
      ...SANDS_EDGE_KIT.pieces.map((p) => p.sheet),
      ...(SANDS_EDGE_KIT.flats ?? []).map((f) => f.sheet),
      ...(SANDS_EDGE_KIT.runs ?? []).map((r) => r.sheet),
    ];
    expect(new Set(named)).toEqual(new Set(["desert_dune", "wild_mesa", "desert_bones", "desert_scrub", "desert_dune_ripple"]));
    for (const entry of [...SANDS_EDGE_KIT.pieces, ...(SANDS_EDGE_KIT.runs ?? [])]) {
      if (NEW_SHEETS.has(entry.sheet)) {
        expect(entry.standIn, entry.sheet).toBe("desert_outcrop");
        expect(loaded(entry.standIn!), `${entry.sheet}'s stand-in`).toBe(true);
      } else {
        expect(loaded(entry.sheet), entry.sheet).toBe(true);
        expect(entry.standIn, entry.sheet).toBeUndefined();
      }
    }
    for (const flat of SANDS_EDGE_KIT.flats ?? []) {
      expect(loaded(flat.sheet), flat.sheet).toBe(true);
      expect(flat.flat, flat.sheet).toBe("decal");
    }
  });

  it("should stand mesas in the wild band only, bones and scrub low, a low piece in the thicket", () => {
    expect(piece("wild_mesa")?.bands).toEqual(["wild"]);
    expect(piece("wild_mesa")?.low).toBeFalsy();
    for (const low of ["desert_bones", "desert_scrub"]) expect(piece(low)?.low, low).toBe(true);
    // the south and east thicket lies inside the setback: it needs low pieces to stand at all (R13)
    expect(SANDS_EDGE_KIT.pieces.some((p) => p.low && p.bands.includes("thicket"))).toBe(true);
  });

  it("should lay its high dunes in overlapping ranks along every side, beyond the thicket, as ridges", () => {
    const ranks = (SANDS_EDGE_KIT.runs ?? []).filter((r) => r.sheet === "desert_dune");
    expect(new Set(ranks.map((r) => r.side))).toEqual(new Set(["n", "e", "s", "w"]));
    const duneWidth = baked("desert_dune")!.width;
    for (const run of ranks) {
      expect(run.depth, run.side).toBeGreaterThan(THICKET_DEPTH);
      // a dune's drawn width along an edge runs 0.8 screen px a world px: a pitch under it overlaps
      expect(run.pitch * 0.8, run.side).toBeLessThan(duneWidth);
      expect(run.low, run.side).toBeFalsy();
    }
    // more than one rank on a side: ridges, not a single file
    for (const side of ["n", "e", "s", "w"]) expect(ranks.filter((r) => r.side === side).length, side).toBeGreaterThan(1);
  });
});

/**
 * The Sands as the server lays it (`ashmar_sands_map.go`): 6000 x 4800, its one edge gate, to the
 * Road, mid-way along the north edge, and its three tomb doors well inside the map, which open nothing.
 */
const SANDS = { width: 6000, height: 4800 };
const NORTH_GATE: WildGate = { at: { x: 3000, y: 60 }, range: 80 };
const GATES: WildGate[] = [
  NORTH_GATE,
  { at: { x: 900, y: 2700 }, range: 80 },
  { at: { x: 5100, y: 2300 }, range: 80 },
  { at: { x: 3000, y: 4500 }, range: 80 },
];
/** The north gate's corridor half-width (R14): `max(range, 60) + 40`. */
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
    ...SANDS,
    reach: projectedBounds(SANDS.width, SANDS.height, MARGIN),
    kit: SANDS_EDGE_KIT,
    gates: GATES,
    keepClear: [],
    seed: worldSeed("field"),
    frame,
    ...(caps ? { caps } : {}),
  });

/** Whether a point lies in the north gate's corridor: past the north edge, within its half-width. */
const inCorridor = (p: Point) => p.y < 0 && Math.abs(p.x - NORTH_GATE.at.x) <= HALF;

describe("the Ashmar Sands' wild edge, planned from its kit (FS-J08ZC §C R11–R17, R20)", () => {
  const { width, height } = SANDS;

  it("should plan the same wild edge twice, under its caps", () => {
    const a = plan(baked);
    expect(a).toEqual(plan(baked));
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = plan(baked, { standing: Infinity, flat: Infinity });
    const farthest = (p: WildEdgePlan) => Math.max(...p.standing.filter((s) => s.band === "wild").map((s) => s.past));
    const count = (p: WildEdgePlan, band: string) => p.standing.filter((s) => s.band === band).length;
    console.info("Ashmar Sands wild edge", {
      standing: a.standing.length,
      bands: { thicket: count(a, "thicket"), run: count(a, "run"), wild: count(a, "wild") },
      flat: a.flat.length,
      uncapped: { standing: whole.standing.length, flat: whole.flat.length },
      wildReach: { capped: Math.round(farthest(a)), uncapped: Math.round(farthest(whole)) },
    });
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for the north gate's corridor", () => {
    const { standing } = plan(baked);
    const thicket = standing.filter((p) => p.band === "thicket");
    const edges = [
      { side: "n", long: width, along: thicket.filter((p) => p.at.y < 0).map((p) => p.at.x), gates: [NORTH_GATE.at.x] },
      { side: "s", long: width, along: thicket.filter((p) => p.at.y > height).map((p) => p.at.x), gates: [] as number[] },
      { side: "w", long: height, along: thicket.filter((p) => p.at.x < 0).map((p) => p.at.y), gates: [] },
      { side: "e", long: height, along: thicket.filter((p) => p.at.x > width).map((p) => p.at.y), gates: [] },
    ];
    for (const { side, long, along, gates } of edges) {
      const points = [0, ...along.filter((a) => a > 0 && a < long), long].sort((a, b) => a - b);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        if (gates.some((g) => a < g + HALF && b > g - HALF)) continue;
        expect(b - a, `${side} ${a}..${b}`).toBeLessThanOrEqual(60);
      }
    }
  });

  it("should leave the north gate's corridor empty, with no road laid in it, and open none for a tomb door", () => {
    const { standing, flat } = plan(baked);
    for (const p of standing) expect(inCorridor(p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
    for (const f of flat) {
      expect(inCorridor(f.at), `${f.sheet} ${f.at.x},${f.at.y}`).toBe(false);
      expect(f.sheet, `${f.at.x},${f.at.y}`).toBe("desert_dune_ripple");
    }
    // the dune ridges break for the corridor alone: both ranks stand either side of it
    const ridgeN = standing.filter((p) => p.band === "run" && p.side === "n");
    expect(ridgeN.some((p) => p.at.x < NORTH_GATE.at.x - HALF && p.at.x > NORTH_GATE.at.x - 3 * HALF)).toBe(true);
    expect(ridgeN.some((p) => p.at.x > NORTH_GATE.at.x + HALF && p.at.x < NORTH_GATE.at.x + 3 * HALF)).toBe(true);
    // the south tomb door lies 300 px in: the south edge's thicket runs on unbroken past it
    const south = standing.filter((p) => p.band === "thicket" && p.at.y > height && Math.abs(p.at.x - 3000) <= HALF);
    expect(south.length).toBeGreaterThan(0);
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
      // dunes and mesas do stand on the south and east, where they clear the players
      expect(new Set(front.filter((p) => !p.low).map((p) => p.sheet))).toEqual(new Set(["desert_dune", "wild_mesa"]));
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

  it("should draw each planned mesa as a desert outcrop while wild_mesa is unbaked, and as itself once loaded", () => {
    const mesas = plan(standIns).standing.filter((p) => p.sheet === "wild_mesa");
    expect(mesas.length).toBeGreaterThan(0);
    for (const m of mesas) expect(m.band, `${m.at.x},${m.at.y}`).toBe("wild");
    const unbaked = (name: string) => !NEW_SHEETS.has(name) && loaded(name);
    expect(new Set(mesas.map((m) => wildSheet(m, unbaked)))).toEqual(new Set(["desert_outcrop"]));
    if (loaded("wild_mesa")) expect(wildSheet(mesas[0], loaded)).toBe("wild_mesa");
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
    console.info("Ashmar Sands wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
