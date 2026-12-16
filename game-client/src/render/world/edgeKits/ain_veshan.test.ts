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
  type WildGate,
} from "../wildEdge";
import { AIN_VESHAN_EDGE_KIT } from "./ain_veshan";

const manifest = shippedManifest();
/** Every atlas page the town holds: the resident groups and its own scene groups. */
const held = new Set(sceneAtlases(manifest, fieldArt("ain_veshan")));
/** Whether a sheet is baked and loaded in the town. */
const loaded = (name: string) => {
  const sheet = manifest.sheets[name];
  return sheet !== undefined && sheetAtlases(sheet).every((atlas) => held.has(atlas));
};
/** The new sheets the town's row names (FS-J08ZC §E R27), each drawn as its stand-in until baked. */
const NEW_SHEETS = new Set(["wild_cliff", "wild_mesa"]);

const piece = (sheet: string) => AIN_VESHAN_EDGE_KIT.pieces.find((p) => p.sheet === sheet);
const runs = AIN_VESHAN_EDGE_KIT.runs ?? [];

describe("Ain Veshan's edge kit (FS-R1SG7 §I R39–R40, FS-J08ZC R25 Ain Veshan row)", () => {
  it("should draw sandstone cliffs, palms, mesas, outcrops, dunes and scrub: every sheet loaded in the town, or new with a loaded stand-in", () => {
    const named = [
      ...AIN_VESHAN_EDGE_KIT.pieces.map((p) => p.sheet),
      ...(AIN_VESHAN_EDGE_KIT.flats ?? []).map((f) => f.sheet),
      ...runs.map((r) => r.sheet),
    ];
    expect(new Set(named)).toEqual(
      new Set(["wild_cliff", "desert_palm", "wild_mesa", "desert_outcrop", "desert_dune", "desert_scrub"]),
    );
    for (const entry of [...AIN_VESHAN_EDGE_KIT.pieces, ...runs]) {
      if (NEW_SHEETS.has(entry.sheet)) {
        expect(entry.standIn, entry.sheet).toBe("desert_outcrop");
        expect(loaded(entry.standIn!), `${entry.sheet}'s stand-in`).toBe(true);
      } else {
        expect(loaded(entry.sheet), entry.sheet).toBe(true);
        expect(entry.standIn, entry.sheet).toBeUndefined();
      }
    }
    // the town's desert pieces stand untinted, so the edge's do too: no seam at the edge
    for (const entry of [...AIN_VESHAN_EDGE_KIT.pieces, ...runs]) expect(entry.tint, entry.sheet).toBeUndefined();
  });

  it("should stand palms in the hollow's thicket, the high desert beyond the cliffs, scrub low in both, a low piece in the thicket", () => {
    expect(piece("desert_palm")?.bands).toEqual(["thicket"]);
    for (const high of ["wild_mesa", "desert_dune"]) expect(piece(high)?.bands, high).toEqual(["wild"]);
    expect(piece("desert_scrub")?.low).toBe(true);
    for (const tall of ["desert_palm", "wild_mesa", "desert_outcrop", "desert_dune"]) expect(piece(tall)?.low, tall).toBeFalsy();
    // the south and east thicket lies inside the setback: it needs low pieces to stand at all (R13)
    expect(AIN_VESHAN_EDGE_KIT.pieces.some((p) => p.low && p.bands.includes("thicket"))).toBe(true);
  });

  it("should ring the hollow with one cliff run a side, laid a cliff's span apart, at or beyond the thicket's edge, a palm run at each one's face", () => {
    const cliffs = runs.filter((r) => r.sheet === "wild_cliff");
    const palms = runs.filter((r) => r.sheet === "desert_palm");
    for (const side of ["n", "e", "s", "w"] as const) {
      const cliff = cliffs.filter((r) => r.side === side);
      const palm = palms.filter((r) => r.side === side);
      expect(cliff.length, side).toBe(1);
      expect(palm.length, side).toBe(1);
      // WILD_CLIFF.span: two tile edges, anchor to anchor, so each length joins the next
      expect(cliff[0].pitch, side).toBe(80);
      expect(cliff[0].depth, side).toBeGreaterThanOrEqual(THICKET_DEPTH);
      expect(cliff[0].low, side).toBeFalsy();
      // the face is +y or +x: toward the map on the north and west, toward the camera on the south and east
      const faceOut = side === "s" || side === "e";
      if (faceOut) expect(palm[0].depth, side).toBeGreaterThan(cliff[0].depth);
      else expect(palm[0].depth, side).toBeLessThan(cliff[0].depth);
      expect(Math.abs(palm[0].depth - cliff[0].depth), side).toBeLessThanOrEqual(80);
    }
  });
});

/**
 * The town as the server lays it (FS-R1SG7 §A, §B R6): 3200 x 2400, its one gate, to the Sands, on
 * its north edge.
 */
const TOWN = { width: 3200, height: 2400 };
const NORTH_GATE: WildGate = { at: { x: 1600, y: 60 }, range: 80 };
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
    ...TOWN,
    reach: projectedBounds(TOWN.width, TOWN.height, MARGIN),
    kit: AIN_VESHAN_EDGE_KIT,
    gates: [NORTH_GATE],
    keepClear: [],
    seed: worldSeed("field"),
    frame,
    ...(caps ? { caps } : {}),
  });

const inCorridor = (p: Point) => p.y < 0 && Math.abs(p.x - NORTH_GATE.at.x) <= HALF;

describe("Ain Veshan's wild edge, planned from its kit (FS-R1SG7 §I R39; FS-J08ZC R13, R14)", () => {
  const { width, height } = TOWN;

  it("should plan the same edge twice, under its caps, with no foot inside the map", () => {
    const a = plan(baked);
    expect(a).toEqual(plan(baked));
    expect(a.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(a.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    for (const p of a.standing) {
      const outside = p.at.x < 0 || p.at.y < 0 || p.at.x > width || p.at.y > height;
      expect(outside, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(true);
    }
    const count = (band: string) => a.standing.filter((s) => s.band === band).length;
    console.info("Ain Veshan wild edge", {
      standing: a.standing.length,
      bands: { thicket: count("thicket"), run: count("run"), wild: count("wild") },
      flat: a.flat.length,
    });
  });

  describe.each([
    ["stand-in", standIns],
    ["baked", baked],
  ] as const)("with %s frames", (_, frame) => {
    it("should stand the cliffs unbroken along every side but the north gate's corridor, palms at their foot", () => {
      const { standing } = plan(frame);
      const reach = projectedBounds(width, height, MARGIN);
      const shown = (p: Point) => {
        const s = worldToScreen(p.x, p.y);
        return s.x >= reach.x && s.x <= reach.x + reach.width && s.y >= reach.y && s.y <= reach.y + reach.height;
      };
      // every place along each run the camera can show stands its piece, but the north gate's corridor
      for (const run of runs) {
        const long = run.side === "n" || run.side === "s" ? width : height;
        const stood = new Set(
          standing.filter((p) => p.band === "run" && p.sheet === run.sheet && p.side === run.side).map((p) => `${p.at.x},${p.at.y}`),
        );
        let unseen = 0;
        // a run with corners carries on past each end by its depth, the same lattice either way
        const past = run.corners ? run.depth : 0;
        const first = run.pitch / 2 - Math.ceil(past / run.pitch) * run.pitch;
        for (let along = first; along < long + past; along += run.pitch) {
          const at = { n: { x: along, y: -run.depth }, s: { x: along, y: height + run.depth }, w: { x: -run.depth, y: along }, e: { x: width + run.depth, y: along } }[run.side];
          if (!shown(at)) {
            unseen++;
            continue;
          }
          expect(stood.has(`${at.x},${at.y}`), `${run.sheet} ${run.side} ${at.x},${at.y}`).toBe(!inCorridor(at));
        }
        // the reach shows the whole side but a place or two at each corner, and little past them
        expect(unseen - 2 * Math.ceil(past / run.pitch), `${run.sheet} ${run.side}`).toBeLessThanOrEqual(4);
      }
      // the opening is the corridor's alone: cliffs stand either side of it
      const northCliffs = standing.filter((p) => p.sheet === "wild_cliff" && p.side === "n" && p.band === "run").map((p) => p.at.x);
      expect(Math.max(...northCliffs.filter((x) => x < NORTH_GATE.at.x))).toBeGreaterThanOrEqual(NORTH_GATE.at.x - HALF - 80);
      expect(Math.min(...northCliffs.filter((x) => x > NORTH_GATE.at.x))).toBeLessThanOrEqual(NORTH_GATE.at.x + HALF + 80);
      for (const p of standing) expect(inCorridor(p.at), `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
    });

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

  it("should stand the high desert beyond the north and west cliffs, none of it between a cliff and the town", () => {
    // the north and west faces turn toward the town: a wild piece short of its cliff would stand
    // on the town's side of it, among the palms, in front of the face the camera sees
    const cliffDepth = (side: string) => runs.find((r) => r.sheet === "wild_cliff" && r.side === side)!.depth;
    const { standing } = plan(baked, { standing: Infinity, flat: Infinity });
    const wild = standing.filter((p) => p.band === "wild" && (p.side === "n" || p.side === "w"));
    expect(wild.length).toBeGreaterThan(0);
    for (const p of wild) expect(p.past, `${p.sheet} ${p.side} ${p.at.x},${p.at.y}`).toBeGreaterThanOrEqual(cliffDepth(p.side));
    // the south and east cliffs are held out at the setback (R13), so the wild there starts inside them
    const inside = standing.filter((p) => p.band === "wild" && (p.side === "s" || p.side === "e") && p.past < cliffDepth(p.side));
    console.info("Ain Veshan wild edge: wild pieces inside the south and east cliffs", {
      s: inside.filter((p) => p.side === "s").length,
      e: inside.filter((p) => p.side === "e").length,
    });
  });

  it("should close the cliff ring at the corner the camera shows, the north-west, and carry it round every corner", () => {
    for (const cliff of runs.filter((r) => r.sheet === "wild_cliff")) expect(cliff.corners, cliff.side).toBe(true);
    // the reach's top vertex is the map's north-west corner: the only corner it shows past the
    // ring's depth. Both walls stand into it, so no corner square lies open behind the thicket
    const cliffs = plan(baked).standing.filter((p) => p.band === "run" && p.sheet === "wild_cliff");
    expect(cliffs.some((p) => p.side === "n" && p.at.x < 0), "north wall past the corner").toBe(true);
    expect(cliffs.some((p) => p.side === "w" && p.at.y < 0), "west wall past the corner").toBe(true);
    // the palms stay on their own side of the ring: carried round, they would cross the next wall
    for (const palm of runs.filter((r) => r.sheet === "desert_palm")) expect(palm.corners, palm.side).toBeFalsy();
  });

  it("should plan each cliff as the axis its side runs, x north and south, y west and east, and the palms as their sheet's own", () => {
    const { standing } = plan(baked);
    // the bake's axes: `x` runs along world x, `y` along world y (models/desert.js wildCliff)
    expect(Object.keys(manifest.sheets.wild_cliff?.animations ?? {}).sort()).toEqual(["x", "y"]);
    for (const side of ["n", "e", "s", "w"] as const) {
      const cliffs = standing.filter((p) => p.band === "run" && p.sheet === "wild_cliff" && p.side === side);
      expect(cliffs.length, side).toBeGreaterThan(0);
      expect(new Set(cliffs.map((p) => p.animation)), side).toEqual(new Set([side === "n" || side === "s" ? "x" : "y"]));
    }
    for (const p of standing.filter((s) => s.sheet !== "wild_cliff")) expect(p.animation, p.sheet).toBeUndefined();
  });

  it("should draw each cliff as a desert outcrop while wild_cliff is unbaked, and as itself once loaded", () => {
    const cliffs = plan(standIns).standing.filter((p) => p.sheet === "wild_cliff");
    expect(cliffs.length).toBeGreaterThan(0);
    const unbaked = (name: string) => !NEW_SHEETS.has(name) && loaded(name);
    expect(new Set(cliffs.map((c) => wildSheet(c, unbaked)))).toEqual(new Set(["desert_outcrop"]));
    expect(wildSheet(cliffs[0], loaded)).toBe("wild_cliff");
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
    console.info("Ain Veshan wild edge: most shown at once", most);
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });
});
