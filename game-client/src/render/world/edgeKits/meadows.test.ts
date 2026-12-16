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
  type FrameSize,
  type WildEdgeInput,
  type WildEdgePlan,
  type WildGate,
} from "../wildEdge";
import { MEADOWS_EDGE_KIT } from "./meadows";

const manifest = shippedManifest();

/** Every sheet the kit names: its pieces', their stand-ins', its flats' and its runs'. */
const kitSheets = () => [
  ...MEADOWS_EDGE_KIT.pieces.flatMap((p) => [p.sheet, p.standIn]),
  ...(MEADOWS_EDGE_KIT.flats ?? []).map((f) => f.sheet),
  ...(MEADOWS_EDGE_KIT.runs ?? []).flatMap((r) => [r.sheet, r.standIn]),
].filter((s): s is string => s !== undefined);

describe("the Gentle Meadows' edge kit (FS-J08ZC §D R25 Gentle Meadows row)", () => {
  it("should draw only sheets the Meadows loads: copses, hedgerows, boulders and tall grass", () => {
    const held = new Set(sceneAtlases(manifest, fieldArt("gentle_meadows")));
    for (const name of kitSheets()) {
      const sheet = manifest.sheets[name];
      expect(sheet, name).toBeDefined();
      expect(sheetAtlases(sheet).every((atlas) => held.has(atlas)), name).toBe(true);
    }
    expect(new Set(kitSheets())).toEqual(new Set(["tree_oak", "tree_pine", "bush", "fern", "rock", "decal_grass_tuft"]));
  });

  it("should stand its copses as woods of one kind, over low bush, with low boulders", () => {
    const piece = (sheet: string) => MEADOWS_EDGE_KIT.pieces.find((p) => p.sheet === sheet);
    for (const tree of ["tree_oak", "tree_pine"]) {
      expect(piece(tree)?.cluster, tree).toBe(true);
      expect(piece(tree)?.low, tree).toBeFalsy();
    }
    for (const low of ["bush", "rock"]) expect(piece(low)?.low, low).toBe(true);
    // the south and east thicket lies inside the setback: it needs low pieces to stand at all
    expect(MEADOWS_EDGE_KIT.pieces.some((p) => p.low && p.bands.includes("thicket"))).toBe(true);
    expect(MEADOWS_EDGE_KIT.flats).toEqual([expect.objectContaining({ flat: "decal", sheet: "decal_grass_tuft" })]);
  });

  it("should run a hedgerow of low bush and fern beyond the thicket on the north and west, where the copses stand", () => {
    const runs = MEADOWS_EDGE_KIT.runs ?? [];
    for (const side of ["n", "w"] as const) {
      const hedge = runs.filter((r) => r.side === side);
      expect(new Set(hedge.map((r) => r.sheet)), side).toEqual(new Set(["bush", "fern"]));
      for (const r of hedge) {
        expect(r.low, side).toBe(true);
        expect(r.depth, side).toBeGreaterThan(THICKET_DEPTH);
      }
    }
    // the south and east thicket is the hedge itself: only its low bush, fern and rock stand there (R13)
    expect(runs.filter((r) => r.side === "s" || r.side === "e")).toEqual([]);
  });
});

/** The Meadows as the server lays it: 4000 x 2600, a gate mid-way down the west and east edges. */
const MEADOWS = { width: 4000, height: 2600 };
const GATES: WildGate[] = [
  { at: { x: 40, y: 1300 }, range: 80 },
  { at: { x: 3960, y: 1300 }, range: 80 },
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

const plan = (caps?: WildEdgeInput["caps"]) =>
  planWildEdge({
    ...MEADOWS,
    reach: projectedBounds(MEADOWS.width, MEADOWS.height, MARGIN),
    kit: MEADOWS_EDGE_KIT,
    gates: GATES,
    keepClear: [],
    seed: worldSeed("field"),
    frame: baked,
    ...(caps ? { caps } : {}),
  });

describe("the Gentle Meadows' wild edge, planned from its kit (FS-J08ZC §C R11–R17)", () => {
  const { width, height } = MEADOWS;

  it("should plan the same wild edge twice, under its caps", () => {
    const a = plan();
    expect(a).toEqual(plan());
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = plan({ standing: Infinity, flat: Infinity });
    const farthest = (p: WildEdgePlan) => Math.max(...p.standing.filter((s) => s.band === "wild").map((s) => s.past));
    console.info("Gentle Meadows wild edge", {
      standing: a.standing.length,
      flat: a.flat.length,
      uncapped: { standing: whole.standing.length, flat: whole.flat.length },
      wildReach: { capped: Math.round(farthest(a)), uncapped: Math.round(farthest(whole)) },
    });
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for a gate's corridor", () => {
    const { standing } = plan();
    const thicket = standing.filter((p) => p.band === "thicket");
    const edges = [
      { side: "n", long: width, along: thicket.filter((p) => p.at.y < 0).map((p) => p.at.x), gates: [] as number[] },
      { side: "s", long: width, along: thicket.filter((p) => p.at.y > height).map((p) => p.at.x), gates: [] },
      { side: "w", long: height, along: thicket.filter((p) => p.at.x < 0).map((p) => p.at.y), gates: [1300] },
      { side: "e", long: height, along: thicket.filter((p) => p.at.x > width).map((p) => p.at.y), gates: [1300] },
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
    for (const p of standing) expect(Math.abs(p.at.y - 1300) <= HALF && (p.at.x < 0 || p.at.x > width), `${p.at.x},${p.at.y}`).toBe(false);
  });

  it("should stand only low pieces within the setback, and no tall frame over a player at the south or east edge (baked frames)", () => {
    // every sheet is baked and resident: there is no stand-in frame to check apart
    const { standing } = plan({ standing: Infinity, flat: Infinity });
    const feet = [
      ...Array.from({ length: width / 4 + 1 }, (_, i) => worldToScreen(i * 4, height)),
      ...Array.from({ length: height / 4 + 1 }, (_, i) => worldToScreen(width, i * 4)),
    ];
    const coversAPlayer = (frame: FrameSize, at: Point) => {
      const s = worldToScreen(at.x, at.y);
      const x0 = s.x - frame.anchor.x * frame.width;
      const y0 = s.y - frame.anchor.y * frame.height;
      return feet.some(
        (f) =>
          f.x - PLAYER_BOX.left < x0 + frame.width &&
          f.x + PLAYER_BOX.right > x0 &&
          f.y - PLAYER_BOX.up < y0 + frame.height &&
          f.y + PLAYER_BOX.down > y0,
      );
    };
    const front = standing.filter((p) => p.at.x > width || p.at.y > height);
    expect(front.length).toBeGreaterThan(0);
    for (const p of front) {
      const setback = (p.at.y > height && p.at.y - height <= FRONT_SETBACK) || (p.at.x > width && p.at.x - width <= FRONT_SETBACK);
      if (setback) expect(p.low, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(true);
      if (!p.low) expect(coversAPlayer(baked(p.sheet)!, p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
    }
    // the front thicket is not bare: low pieces stand in it
    expect(front.some((p) => p.band === "thicket" && p.low)).toBe(true);
  });

  it("should show no more than WILD_SHOWN_MAX standing pieces at any camera position at the logical view", () => {
    const reach = projectedBounds(width, height, MARGIN);
    const grid = new ChunkGrid(reach, WILD_CHUNK);
    const perChunk = new Array<number>(grid.rects.length).fill(0);
    for (const { at } of plan().standing) perChunk[grid.indexAt(worldToScreen(at.x, at.y))]++;
    const view = { width: 1280, height: 720 };
    let most = 0;
    for (let x = reach.x; x <= reach.x + reach.width - view.width + 80; x += 80)
      for (let y = reach.y; y <= reach.y + reach.height - view.height + 80; y += 80)
        most = Math.max(most, grid.near({ x, y, ...view }).reduce((sum, i) => sum + perChunk[i], 0));
    console.info("Gentle Meadows wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
