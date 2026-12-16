import { describe, expect, it } from "vitest";
import { projectedBounds, worldToScreen, type Point } from "@/render/iso/projection";
import { shippedManifest } from "@/render/art/artLoader.standin";
import { sheetAtlases, sheetScale } from "@/render/art/manifest";
import { fieldArt, sceneAtlases } from "@/render/art/sceneArt";
import { ChunkGrid } from "../chunks";
import { FEN_LOOK } from "../fieldLook";
import { worldSeed } from "../ground";
import {
  FRONT_SETBACK,
  PLAYER_BOX,
  WILD_CAP,
  WILD_CHUNK,
  WILD_SHOWN_MAX,
  planWildEdge,
  type FrameSize,
  type WildEdgeInput,
  type WildEdgePlan,
  type WildGate,
} from "../wildEdge";
import { FEN_EDGE_KIT } from "./fen";

const manifest = shippedManifest();

/** Every sheet the kit names: its pieces', their stand-ins', its flats' and its runs'. */
const kitSheets = () =>
  [
    ...FEN_EDGE_KIT.pieces.flatMap((p) => [p.sheet, p.standIn]),
    ...(FEN_EDGE_KIT.flats ?? []).map((f) => f.sheet),
    ...(FEN_EDGE_KIT.runs ?? []).flatMap((r) => [r.sheet, r.standIn]),
  ].filter((s): s is string => s !== undefined);

const piece = (sheet: string) => FEN_EDGE_KIT.pieces.find((p) => p.sheet === sheet);

describe("the Forlorn Fen's edge kit (FS-J08ZC §D R25 Forlorn Fen row)", () => {
  it("should draw only sheets the Fen loads: dead trees, reeds, stumps, toadstools and its bog water", () => {
    const held = new Set(sceneAtlases(manifest, fieldArt("forlorn_fen")));
    for (const name of kitSheets()) {
      const sheet = manifest.sheets[name];
      expect(sheet, name).toBeDefined();
      expect(sheetAtlases(sheet).every((atlas) => held.has(atlas)), name).toBe(true);
    }
    expect(new Set(kitSheets())).toEqual(
      new Set(["tree_dead", "tree_dead_snag", "tree_drowned", "reeds", "stump", "toadstools", FEN_LOOK.fen.water.sheet]),
    );
  });

  it("should stand its dead trees tall and wet-dark as the Fen's own, over low reeds, stumps and toadstools", () => {
    for (const tree of ["tree_dead", "tree_dead_snag", "tree_drowned"]) expect(piece(tree)?.low, tree).toBeFalsy();
    // the forest's dead trees re-tinted wet-dark, as the Fen's stands tint them; the drowned tree is baked wet
    expect(piece("tree_dead")?.tint).toBe(FEN_LOOK.stands.tint.tree_dead);
    expect(piece("tree_dead_snag")?.tint).toBe(FEN_LOOK.stands.tint.tree_dead_snag);
    expect(piece("tree_drowned")?.tint).toBeUndefined();
    for (const low of ["reeds", "stump", "toadstools"]) {
      expect(piece(low)?.low, low).toBe(true);
      expect(piece(low)?.bands, low).toContain("thicket");
    }
  });

  it("should lay its black pools as flat patches of the Fen's own bog water, never as sprites", () => {
    expect(FEN_EDGE_KIT.flats?.filter((f) => f.flat === "patch").map((f) => f.sheet)).toEqual([FEN_LOOK.fen.water.sheet]);
    expect(FEN_EDGE_KIT.pieces.map((p) => p.sheet)).not.toContain(FEN_LOOK.fen.water.sheet);
  });
});

/** The Fen as the server lays it (`fen_map.go`): 4000 x 3200, its one gate mid-way down the east edge. */
const FEN = { width: 4000, height: 3200 };
const GATE: WildGate = { at: { x: 3960, y: 1600 }, range: 80 };
/** The gate's corridor half-width (R14): `max(range, 60) + 40`. */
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
    ...FEN,
    reach: projectedBounds(FEN.width, FEN.height, MARGIN),
    kit: FEN_EDGE_KIT,
    gates: [GATE],
    keepClear: [],
    seed: worldSeed("field"),
    frame: baked,
    ...(caps ? { caps } : {}),
  });

/** Whether a point lies in the gate's corridor: past the east edge, within its half-width. */
const inCorridor = (p: Point) => p.x > FEN.width && Math.abs(p.y - GATE.at.y) <= HALF;

describe("the Forlorn Fen's wild edge, planned from its kit (FS-J08ZC §C R11–R17)", () => {
  const { width, height } = FEN;

  it("should plan the same wild edge twice, under its caps", () => {
    const a = plan();
    expect(a).toEqual(plan());
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = plan({ standing: Infinity, flat: Infinity });
    const farthest = (p: WildEdgePlan) => Math.max(...p.standing.filter((s) => s.band === "wild").map((s) => s.past));
    const farthestPool = (p: WildEdgePlan) => Math.max(...p.flat.map((f) => f.past));
    console.info("Forlorn Fen wild edge", {
      standing: a.standing.length,
      flat: a.flat.length,
      uncapped: { standing: whole.standing.length, flat: whole.flat.length },
      wildReach: { capped: Math.round(farthest(a)), uncapped: Math.round(farthest(whole)) },
      poolReach: { capped: Math.round(farthestPool(a)), uncapped: Math.round(farthestPool(whole)) },
    });
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for the gate's corridor", () => {
    const { standing } = plan();
    const thicket = standing.filter((p) => p.band === "thicket");
    const edges = [
      { side: "n", long: width, along: thicket.filter((p) => p.at.y < 0).map((p) => p.at.x), gates: [] as number[] },
      { side: "s", long: width, along: thicket.filter((p) => p.at.y > height).map((p) => p.at.x), gates: [] },
      { side: "w", long: height, along: thicket.filter((p) => p.at.x < 0).map((p) => p.at.y), gates: [] },
      { side: "e", long: height, along: thicket.filter((p) => p.at.x > width).map((p) => p.at.y), gates: [GATE.at.y] },
    ];
    for (const { side, long, along, gates } of edges) {
      const points = [0, ...along.filter((a) => a > 0 && a < long), long].sort((a, b) => a - b);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        if (gates.some((g) => a < g + HALF && b > g - HALF)) continue;
        expect(b - a, `${side} ${a}..${b}`).toBeLessThanOrEqual(60);
      }
    }
    // the gate's corridor stays open
    for (const p of standing) expect(inCorridor(p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
  });

  it("should keep its black pools past the edge and off the gate's road", () => {
    const { flat } = plan();
    const pools = flat.filter((f) => f.sheet === FEN_LOOK.fen.water.sheet);
    expect(pools.length).toBeGreaterThan(0);
    for (const f of pools) {
      expect(f.kind, `${f.at.x},${f.at.y}`).toBe("tile");
      expect(f.at.x < 0 || f.at.y < 0 || f.at.x > width || f.at.y > height, `${f.at.x},${f.at.y}`).toBe(true);
      expect(inCorridor(f.at), `${f.at.x},${f.at.y}`).toBe(false);
    }
  });

  it("should stand only low pieces within the setback, and no tall frame over a player at the south or east edge (baked frames)", () => {
    // every sheet is baked and loaded in the Fen: there is no stand-in frame to check apart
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
    console.info("Forlorn Fen wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
