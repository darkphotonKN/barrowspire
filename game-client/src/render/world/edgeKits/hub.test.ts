import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projectedBounds, worldToScreen, type Point } from "@/render/iso/projection";
import { SCENE_ART, SCENE_SCOPED_GROUPS, atlasGroup } from "@/render/art/sceneArt";
import { ChunkGrid } from "../chunks";
import { worldSeed } from "../ground";
import {
  HUB_CAMERA_MARGIN,
  HUB_KEEP_OUT,
  HUB_SIZE,
  HUB_SPIRE_FACADE,
  HUB_SPIRE_FACADE_FRAME,
  HUB_WILD_KEEP_CLEAR,
} from "../hubKeepOut";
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
} from "../wildEdge";
import { HUB_EDGE_KIT } from "./hub";

interface ManifestSheet {
  atlas: string;
  frameWidth: number;
  frameHeight: number;
  anchor: { x: number; y: number };
  scale?: number;
}
const MANIFEST = JSON.parse(readFileSync(join(__dirname, "../../../../public/art/manifest.json"), "utf8")) as {
  sheets: Record<string, ManifestSheet>;
};

/** A sheet's frame as the scene draws it (`wildFrame`): the baked one, in screen px. */
function bakedFrame(name: string): FrameSize | undefined {
  const sheet = MANIFEST.sheets[name];
  if (!sheet) return undefined;
  const k = sheet.scale ?? 1;
  return { width: sheet.frameWidth / k, height: sheet.frameHeight / k, anchor: sheet.anchor };
}

const { width, height } = HUB_SIZE;
const REACH = projectedBounds(width, height, HUB_CAMERA_MARGIN);
const GATES = HUB_KEEP_OUT.gates.at.map(({ x, y }) => ({ at: { x, y }, range: HUB_KEEP_OUT.gates.range }));
/** A gate's corridor either side of its centreline (R14). */
const HALF = Math.max(HUB_KEEP_OUT.gates.range, 60) + 40;

/** The hub's plan as HubScene makes it (`planWild`). */
const hubInput = (over: Partial<WildEdgeInput> = {}): WildEdgeInput => ({
  width,
  height,
  reach: REACH,
  kit: HUB_EDGE_KIT,
  gates: GATES,
  keepClear: HUB_WILD_KEEP_CLEAR,
  seed: worldSeed("hub"),
  frame: bakedFrame,
  ...over,
});

const inKeepClear = (p: Point) =>
  HUB_WILD_KEEP_CLEAR.some((r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height);

describe("the hub's edge kit (FS-J08ZC §D R22, R24, R25 Hub row)", () => {
  it("should be pine and oak woods and rocks: the trees clustered, bush and rock low, grass tufts and pebbles flat", () => {
    const pieces = Object.fromEntries(HUB_EDGE_KIT.pieces.map((p) => [p.sheet, p]));
    expect(Object.keys(pieces).sort()).toEqual(["bush", "rock", "tree_oak", "tree_oak_autumn", "tree_pine"]);
    for (const tree of ["tree_pine", "tree_oak", "tree_oak_autumn"]) {
      expect(pieces[tree].cluster, tree).toBe(true);
      expect(pieces[tree].low, tree).toBeFalsy();
    }
    for (const low of ["bush", "rock"]) expect(pieces[low].low, low).toBe(true);
    for (const p of HUB_EDGE_KIT.pieces) expect([...p.bands].sort(), p.sheet).toEqual(["thicket", "wild"]);
    expect((HUB_EDGE_KIT.flats ?? []).map((f) => [f.flat, f.sheet]).sort()).toEqual([
      ["decal", "decal_grass_tuft"],
      ["decal", "decal_pebbles"],
    ]);
    expect(HUB_EDGE_KIT.runs ?? []).toEqual([]);
  });

  it("should draw only sheets the hub loads: resident, or its own scene groups, with no stand-in needed", () => {
    const loaded = (sheet: string) => {
      const entry = MANIFEST.sheets[sheet];
      if (!entry) return false;
      const group = atlasGroup(entry.atlas);
      return !SCENE_SCOPED_GROUPS.has(group) || (SCENE_ART.HubScene as readonly string[]).includes(group);
    };
    for (const piece of [...HUB_EDGE_KIT.pieces, ...(HUB_EDGE_KIT.flats ?? [])]) {
      expect(loaded(piece.sheet), piece.sheet).toBe(true);
      expect("standIn" in piece ? piece.standIn : undefined, piece.sheet).toBeUndefined();
    }
  });
});

describe("the hub's wild edge as planned (FS-J08ZC §C R12–R17)", () => {
  const plan = planWildEdge(hubInput());

  it("should plan the same wild edge every time", () => {
    expect(plan.standing.length).toBeGreaterThan(0);
    expect(planWildEdge(hubInput())).toEqual(plan);
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for a gate's corridor or what the hub keeps clear", () => {
    const thicket = plan.standing.filter((p) => p.band === "thicket");
    const edges = [
      { edge: "n", long: width, along: (p: Point) => p.x, past: (p: Point) => -p.y, at: (a: number, o: number) => ({ x: a, y: -o }) },
      { edge: "s", long: width, along: (p: Point) => p.x, past: (p: Point) => p.y - height, at: (a: number, o: number) => ({ x: a, y: height + o }) },
      { edge: "w", long: height, along: (p: Point) => p.y, past: (p: Point) => -p.x, at: (a: number, o: number) => ({ x: -o, y: a }) },
      { edge: "e", long: height, along: (p: Point) => p.y, past: (p: Point) => p.x - width, at: (a: number, o: number) => ({ x: width + o, y: a }) },
    ];
    for (const { edge, long, along, past, at } of edges) {
      const near = thicket.filter((p) => past(p.at) > 0 && past(p.at) <= THICKET_DEPTH).map((p) => along(p.at));
      const corridors = GATES.filter(({ at: g }) => past(g) >= -120).map(({ at: g }) => along(g));
      const bare: number[] = [];
      for (let a = 0; a <= long; a += 10) {
        if (corridors.some((c) => Math.abs(a - c) <= HALF)) continue;
        if ([40, 120].some((o) => inKeepClear(at(a, o)))) continue;
        if (!near.some((n) => Math.abs(n - a) <= 30)) bare.push(a);
      }
      expect(bare, edge).toEqual([]);
    }
  });

  it("should hold the hub to WILD_CAP", () => {
    expect(plan.standing.length).toBeLessThanOrEqual(WILD_CAP.standing);
    expect(plan.flat.length).toBeLessThanOrEqual(WILD_CAP.flat);
    const whole = planWildEdge(hubInput({ caps: { standing: Infinity, flat: Infinity } }));
    console.info("hub wild edge", {
      standing: plan.standing.length,
      flat: plan.flat.length,
      uncapped: { standing: whole.standing.length, flat: whole.flat.length },
      farthest: Math.round(Math.max(...plan.standing.map((p) => p.past))),
      reach: Math.round(Math.max(...whole.standing.map((p) => p.past))),
    });
  });

  it("should show no more than WILD_SHOWN_MAX standing pieces at any camera position", () => {
    const grid = new ChunkGrid(REACH, WILD_CHUNK);
    const perChunk = new Array<number>(grid.rects.length).fill(0);
    for (const { at } of plan.standing) perChunk[grid.indexAt(worldToScreen(at.x, at.y))]++;
    let most = 0;
    const view = { width: 1280, height: 720 };
    for (let x = REACH.x; x <= REACH.x + REACH.width - view.width + 80; x += 80)
      for (let y = REACH.y; y <= REACH.y + REACH.height - view.height + 80; y += 80)
        most = Math.max(most, grid.near({ x, y, ...view }).reduce((sum, i) => sum + perChunk[i], 0));
    expect(most).toBeLessThanOrEqual(WILD_SHOWN_MAX);
  });

  it("should stand only low pieces within the south and east setback, and no tall frame over a player there (baked frames)", () => {
    const { standing } = planWildEdge(hubInput({ caps: { standing: Infinity, flat: Infinity } }));
    const feet = [
      ...Array.from({ length: width / 4 + 1 }, (_, i) => worldToScreen(i * 4, height)),
      ...Array.from({ length: height / 4 + 1 }, (_, i) => worldToScreen(width, i * 4)),
    ];
    const front = standing.filter((p) => p.at.x > width || p.at.y > height);
    expect(front.some((p) => p.low)).toBe(true);
    expect(front.some((p) => !p.low)).toBe(true);
    for (const p of front) {
      const setback = (p.at.y > height && p.at.y - height <= FRONT_SETBACK) || (p.at.x > width && p.at.x - width <= FRONT_SETBACK);
      if (setback) expect(p.low, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(true);
      if (p.low) continue;
      const f = bakedFrame(p.sheet)!;
      const s = worldToScreen(p.at.x, p.at.y);
      const [x0, y0] = [s.x - f.anchor.x * f.width, s.y - f.anchor.y * f.height];
      const covers = feet.some(
        (q) => q.x - PLAYER_BOX.left < x0 + f.width && q.x + PLAYER_BOX.right > x0 && q.y - PLAYER_BOX.up < y0 + f.height && q.y + PLAYER_BOX.down > y0,
      );
      expect(covers, `${p.sheet} ${p.at.x},${p.at.y}`).toBe(false);
    }
  });
});

describe("the hub's wild edge keeps clear of the hub's own dressing (FS-J08ZC §C R15)", () => {
  it("should stand no foot in a keep-clear rect, nor on the Spire facade's drawn frame", () => {
    const { standing } = planWildEdge(hubInput({ caps: { standing: Infinity, flat: Infinity } }));
    const f = HUB_SPIRE_FACADE_FRAME;
    const foot = worldToScreen(HUB_SPIRE_FACADE.at.x, HUB_SPIRE_FACADE.at.y);
    const frame = { x: foot.x - f.anchor.x * f.width, y: foot.y - f.anchor.y * f.height };
    for (const { at, sheet } of standing) {
      expect(inKeepClear(at), `${sheet} ${at.x},${at.y}`).toBe(false);
      const s = worldToScreen(at.x, at.y);
      const onFacade = s.x >= frame.x && s.x <= frame.x + f.width && s.y >= frame.y && s.y <= frame.y + f.height;
      expect(onFacade, `${sheet} ${at.x},${at.y}`).toBe(false);
    }
  });
});
