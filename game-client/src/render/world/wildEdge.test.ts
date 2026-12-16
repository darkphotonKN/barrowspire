import { describe, expect, it } from "vitest";
import { projectedBounds, screenToWorld, worldToScreen, type Point, type Rect } from "@/render/iso/projection";
import { ChunkGrid } from "./chunks";
import { WILD_DUSK, pastEdge, worldSeed } from "./ground";
import {
  FRONT_SETBACK,
  PLAYER_BOX,
  THICKET_DEPTH,
  WILD_CAP,
  WILD_CHUNK,
  WILD_FLOOR,
  WILD_SHOWN_MAX,
  planWildEdge,
  wildSheet,
  type EdgeKit,
  type FrameSize,
  type WildEdgeInput,
  type WildGate,
} from "./wildEdge";

/** The fixture kit: a tall tree and a low bush, both in either band; the tree clusters. */
const KIT: EdgeKit = {
  pieces: [
    { sheet: "tree", standIn: "tree_old", weight: 2, bands: ["thicket", "wild"], cluster: true },
    { sheet: "bush", weight: 1, bands: ["thicket", "wild"], low: true },
  ],
};

/** Frame sizes as the stand-ins and the baked sheets draw them, screen px. */
const STAND_IN: Record<string, FrameSize> = {
  tree_old: { width: 224, height: 212, anchor: { x: 0.41, y: 0.81 } },
  bush: { width: 96, height: 67, anchor: { x: 0.45, y: 0.69 } },
};
const BAKED: Record<string, FrameSize> = {
  ...STAND_IN,
  tree: { width: 300, height: 340, anchor: { x: 0.5, y: 0.9 } },
};

const HUB = { width: 2000, height: 2200 };
/** The outdoor fields' sizes (game-service common/constants/game.go). */
const FIELDS = {
  gentle_meadows: { width: 4000, height: 2600 },
  forlorn_fen: { width: 4000, height: 3200 },
  wayfarers_road: { width: 6400, height: 4000 },
  greywold_barrens: { width: 5600, height: 4800 },
  ashmar_sands: { width: 6000, height: 4800 },
};

function input(over: Partial<WildEdgeInput> & { width: number; height: number; margin?: number }): WildEdgeInput {
  const { margin = 120, ...rest } = over;
  return {
    reach: projectedBounds(over.width, over.height, margin),
    kit: KIT,
    gates: [],
    keepClear: [],
    seed: worldSeed("field"),
    frame: (sheet) => STAND_IN[sheet],
    ...rest,
  };
}

const outside = (p: Point, w: number, h: number) => p.x < 0 || p.y < 0 || p.x > w || p.y > h;
const inRect = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** The hub's three edge gates as the fixture's: the west trail, the east road, the Spire. */
const HUB_GATES: WildGate[] = [
  { at: { x: 0, y: 580 }, range: 80 },
  { at: { x: 2000, y: 365 }, range: 80 },
  { at: { x: 1000, y: 0 }, range: 80 },
];
/** Each fixture gate's corridor (R14): `max(range, 60) + 40` either side of its centreline. */
const HALF = 120;

/** Every world the fixture kit is planned for: the hub at its own margin, the fields at theirs. */
const WORLDS: { name: string; width: number; height: number; margin: number; gates: WildGate[] }[] = [
  { name: "hub", ...HUB, margin: 64, gates: HUB_GATES },
  ...Object.entries(FIELDS).map(([name, size]) => ({
    name,
    ...size,
    margin: 120,
    gates: [{ at: { x: 40, y: size.height / 2 }, range: 80 }],
  })),
];

/** The world rect a screen rect covers. */
function worldBox(r: Rect): Rect {
  const c = [
    screenToWorld(r.x, r.y),
    screenToWorld(r.x + r.width, r.y),
    screenToWorld(r.x, r.y + r.height),
    screenToWorld(r.x + r.width, r.y + r.height),
  ];
  const x = Math.min(...c.map((p) => p.x));
  const y = Math.min(...c.map((p) => p.y));
  return { x, y, width: Math.max(...c.map((p) => p.x)) - x, height: Math.max(...c.map((p) => p.y)) - y };
}

/**
 * The bare stretches along one edge longer than 1.5 tiles: the gaps between the thicket's feet
 * projected onto the edge, measured over [0, long] and not crossing an open corridor.
 */
function bareStretches(along: number[], long: number, corridors: number[]): [number, number][] {
  const points = [0, ...along.filter((a) => a > 0 && a < long), long].sort((a, b) => a - b);
  const bare: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (b - a <= 60) continue;
    if (corridors.some((c) => a < c + HALF && b > c - HALF)) continue;
    bare.push([a, b]);
  }
  return bare;
}

describe("planWildEdge (FS-J08ZC §C R10–R12)", () => {
  it("should plan the same wild edge twice from the same inputs", () => {
    const a = planWildEdge(input(HUB));
    const b = planWildEdge(input(HUB));
    expect(a.standing.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it("should plan nothing for an empty kit", () => {
    expect(planWildEdge(input({ ...HUB, kit: { pieces: [] } }))).toEqual({ standing: [], flat: [] });
  });

  it("should stand every foot outside the map and inside the camera's reach, in every world", () => {
    for (const { name, width, height, margin, gates } of WORLDS) {
      const reach = projectedBounds(width, height, margin);
      const { standing } = planWildEdge(input({ width, height, margin, gates }));
      expect(standing.length, name).toBeGreaterThan(0);
      for (const { at } of standing) {
        expect(outside(at, width, height), `${name} ${at.x},${at.y}`).toBe(true);
        expect(inRect(worldToScreen(at.x, at.y), reach), `${name} ${at.x},${at.y}`).toBe(true);
      }
    }
  });

  it("should leave no stretch of any edge longer than 1.5 tiles without a thicket piece, but for a gate's corridor", () => {
    for (const { name, width, height, margin, gates } of WORLDS) {
      const { standing } = planWildEdge(input({ width, height, margin, gates }));
      const near = (d: number) => d > 0 && d <= THICKET_DEPTH;
      const edges = [
        { edge: "n", long: width, along: standing.filter((p) => near(-p.at.y)).map((p) => p.at.x), gates: gates.filter((g) => g.at.y <= 120).map((g) => g.at.x) },
        { edge: "s", long: width, along: standing.filter((p) => near(p.at.y - height)).map((p) => p.at.x), gates: gates.filter((g) => height - g.at.y <= 120).map((g) => g.at.x) },
        { edge: "w", long: height, along: standing.filter((p) => near(-p.at.x)).map((p) => p.at.y), gates: gates.filter((g) => g.at.x <= 120).map((g) => g.at.y) },
        { edge: "e", long: height, along: standing.filter((p) => near(p.at.x - width)).map((p) => p.at.y), gates: gates.filter((g) => width - g.at.x <= 120).map((g) => g.at.y) },
      ];
      for (const { edge, long, along, gates: corridors } of edges)
        expect(bareStretches(along, long, corridors), `${name} ${edge}`).toEqual([]);
    }
  });

  it("should thin past the thicket to its floor, and hold that floor out to the reach", () => {
    const size = { width: 6000, height: 4800 };
    const reach = projectedBounds(size.width, size.height, 120);
    const { standing } = planWildEdge(input({ ...size, caps: { standing: Infinity, flat: Infinity } }));
    // the area of each band, in square tiles, by sampling every tile's centre over the reach
    const box = worldBox(reach);
    const area = { near: 0, far: 0 };
    for (let x = Math.floor(box.x / 40) * 40 + 20; x < box.x + box.width; x += 40)
      for (let y = Math.floor(box.y / 40) * 40 + 20; y < box.y + box.height; y += 40) {
        const p = { x, y };
        if (!outside(p, size.width, size.height) || !inRect(worldToScreen(x, y), reach)) continue;
        const d = pastEdge(p, size.width, size.height);
        if (d > THICKET_DEPTH && d <= 400) area.near++;
        if (d >= WILD_FLOOR.at) area.far++;
      }
    const near = standing.filter((p) => p.past > THICKET_DEPTH && p.past <= 400).length / area.near;
    const far = standing.filter((p) => p.past >= WILD_FLOOR.at).length / area.far;
    expect(area.far).toBeGreaterThan(2000);
    expect(far).toBeGreaterThan(WILD_FLOOR.density * 0.75);
    expect(far).toBeLessThan(WILD_FLOOR.density * 1.25);
    expect(near).toBeGreaterThan(far * 4);
  });

  it("should shade every piece by its dusk, deeper the farther, never past the most", () => {
    const { standing } = planWildEdge(input(HUB));
    for (const p of standing) {
      expect(p.dusk).toBeGreaterThanOrEqual(0);
      expect(p.dusk).toBeLessThanOrEqual(WILD_DUSK.most);
    }
    const sorted = [...standing].sort((a, b) => a.past - b.past);
    expect(sorted[0].dusk).toBeLessThan(sorted[sorted.length - 1].dusk);
    // the shade is a multiply: the nearest drawn lighter than the farthest
    expect(sorted[0].tint & 0xff).toBeGreaterThan(sorted[sorted.length - 1].tint & 0xff);
  });
});

describe("planWildEdge's cap (FS-J08ZC §C R16)", () => {
  it("should hold every world's plan to WILD_CAP", () => {
    const counts: Record<string, { standing: number; flat: number }> = {};
    const kit: EdgeKit = { ...KIT, flats: [{ flat: "decal", sheet: "tuft", weight: 1, bands: ["thicket", "wild"] }] };
    for (const { name, width, height, margin, gates } of WORLDS) {
      const plan = planWildEdge(input({ width, height, margin, gates, kit }));
      counts[name] = { standing: plan.standing.length, flat: plan.flat.length };
      expect(plan.standing.length, name).toBeLessThanOrEqual(WILD_CAP.standing);
      expect(plan.flat.length, name).toBeLessThanOrEqual(WILD_CAP.flat);
    }
    console.info("wild edge counts with the fixture kit", counts);
  });

  it("should thin the farthest pieces first, and never the thicket nor a run", () => {
    // a run laid deep, among the farthest of the wild: a zone's ridge or wall is never thinned (R22)
    const kit: EdgeKit = { ...KIT, runs: [{ side: "w", sheet: "ridge", pitch: 80, depth: 700 }] };
    const whole = planWildEdge(input({ ...HUB, kit, caps: { standing: Infinity, flat: Infinity } }));
    const held = whole.standing.filter((p) => p.band !== "wild").length;
    const run = whole.standing.filter((p) => p.band === "run").length;
    expect(run).toBeGreaterThan(10);
    const cap = held + 50;
    expect(whole.standing.length).toBeGreaterThan(cap);
    const capped = planWildEdge(input({ ...HUB, kit, caps: { standing: cap, flat: Infinity } }));
    expect(capped.standing).toHaveLength(cap);
    expect(capped.standing.filter((p) => p.band !== "wild")).toEqual(whole.standing.filter((p) => p.band !== "wild"));
    const key = (p: { at: Point }) => `${p.at.x},${p.at.y}`;
    const kept = new Set(capped.standing.map(key));
    const gone = whole.standing.filter((p) => !kept.has(key(p)));
    const farthestKept = Math.max(...capped.standing.filter((p) => p.band === "wild").map((p) => p.past));
    for (const p of gone) expect(p.past).toBeGreaterThanOrEqual(farthestKept);
  });
});

describe("planWildEdge's openings (FS-J08ZC §C R14, R15)", () => {
  it("should open a corridor out to the reach at every gate on an edge, lined by the thicket on either side", () => {
    const { standing } = planWildEdge(input({ ...HUB, margin: 64, gates: HUB_GATES }));
    const corridors = [
      { past: (p: Point) => p.x < 0, off: (p: Point) => Math.abs(p.y - 580) },
      { past: (p: Point) => p.x > HUB.width, off: (p: Point) => Math.abs(p.y - 365) },
      { past: (p: Point) => p.y < 0, off: (p: Point) => Math.abs(p.x - 1000) },
    ];
    for (const { past, off } of corridors) {
      expect(standing.filter((p) => past(p.at) && off(p.at) <= HALF)).toEqual([]);
      // lined: the thicket stands right up to the corridor's sides
      const lining = standing.filter((p) => p.band === "thicket" && past(p.at) && off(p.at) > HALF && off(p.at) <= HALF + 60);
      expect(lining.length).toBeGreaterThan(0);
    }
  });

  it("should open nothing for a gate inside the map, a door or stairs", () => {
    const door = [{ at: { x: 1000, y: 1100 }, range: 80 }];
    expect(planWildEdge(input({ ...HUB, gates: door }))).toEqual(planWildEdge(input(HUB)));
  });

  it("should stand no foot in a keep-clear rect", () => {
    const keepClear: Rect = { x: -300, y: 200, width: 300, height: 400 };
    expect(planWildEdge(input(HUB)).standing.some((p) => inRect(p.at, keepClear))).toBe(true);
    const { standing } = planWildEdge(input({ ...HUB, keepClear: [keepClear] }));
    expect(standing.some((p) => inRect(p.at, keepClear))).toBe(false);
  });
});

describe("planWildEdge's runs (FS-J08ZC §D R22)", () => {
  const kit: EdgeKit = { ...KIT, runs: [{ side: "n", sheet: "mountain", standIn: "tree_old", pitch: 80, depth: 240 }] };

  it("should lay a run along its side at its pitch, unbroken but for a gate's corridor", () => {
    const gates = [{ at: { x: 2000, y: 40 }, range: 80 }];
    const reach = projectedBounds(4000, 2600, 120);
    const run = planWildEdge(input({ width: 4000, height: 2600, kit, gates })).standing.filter((p) => p.band === "run");
    const laid = new Set(run.map((p) => p.at.x));
    let open = 0;
    for (let x = 40; x < 4000; x += 80) {
      const s = worldToScreen(x, -240);
      if (!inRect(s, reach)) continue;
      const inCorridor = Math.abs(x - 2000) <= HALF;
      expect(laid.has(x), `x ${x}`).toBe(!inCorridor);
      if (!inCorridor) open++;
    }
    expect(open).toBeGreaterThan(10);
    for (const p of run) expect(p.at.y).toBe(-240);
  });

  it("should carry a run with corners on past each end of its side by its depth, at the same pitch, still broken by a corridor", () => {
    const corners: EdgeKit = { ...KIT, runs: [{ ...kit.runs![0], corners: true }] };
    const reach = projectedBounds(4000, 2600, 120);
    const laidOf = (k: EdgeKit, gates: WildGate[]) =>
      new Set(planWildEdge(input({ width: 4000, height: 2600, kit: k, gates })).standing.filter((p) => p.band === "run").map((p) => p.at.x));
    const gates = [{ at: { x: 2000, y: 40 }, range: 80 }];
    const plain = laidOf(kit, gates);
    const laid = laidOf(corners, gates);
    // the same places along the side, and the camera's share of [-depth, 0) and (long, long + depth]
    for (const x of plain) expect(laid.has(x), `x ${x}`).toBe(true);
    for (let x = -200; x < 4240; x += 80) {
      const shown = inRect(worldToScreen(x, -240), reach);
      expect(laid.has(x), `x ${x}`).toBe(shown && Math.abs(x - 2000) > HALF);
    }
    expect([...laid].some((x) => x < 0)).toBe(true);
    expect([...plain].some((x) => x < 0 || x > 4000)).toBe(false);
    // a gate by the corner opens its corridor through the corner's run too
    expect(laidOf(corners, [{ at: { x: 60, y: 40 }, range: 80 }]).has(-40)).toBe(false);
  });

  it("should draw each run as the animation it names, its sheet's own, and name none for a piece that names none", () => {
    // a two-axis run sheet: `x` runs along world x, `y` along world y; the west and east walls are `y`
    const walls: EdgeKit = {
      ...KIT,
      runs: [
        { side: "n", sheet: "cliff", standIn: "tree_old", animation: "x", pitch: 80, depth: 240 },
        { side: "w", sheet: "cliff", standIn: "tree_old", animation: "y", pitch: 80, depth: 240 },
        { side: "n", sheet: "palm", pitch: 170, depth: 200 },
      ],
    };
    const { standing } = planWildEdge(input({ ...HUB, kit: walls }));
    const animations = (side: string, sheet: string) =>
      new Set(standing.filter((p) => p.band === "run" && p.side === side && p.sheet === sheet).map((p) => p.animation));
    expect(animations("n", "cliff")).toEqual(new Set(["x"]));
    expect(animations("w", "cliff")).toEqual(new Set(["y"]));
    expect(animations("n", "palm")).toEqual(new Set([undefined]));
    for (const p of standing.filter((s) => s.band !== "run")) expect(p, `${p.sheet} ${p.band}`).not.toHaveProperty("animation");
  });
});

describe("planWildEdge's front edges (FS-J08ZC §C R13)", () => {
  /** Whether a frame at `at` overlaps a player's box anywhere on the south or east edge, by sampling every 4 world px. */
  function coversAPlayer(frame: FrameSize, at: Point, width: number, height: number): boolean {
    const s = worldToScreen(at.x, at.y);
    const f = { x0: s.x - frame.anchor.x * frame.width, y0: s.y - frame.anchor.y * frame.height };
    const f1 = { x: f.x0 + frame.width, y: f.y0 + frame.height };
    const feet = [
      ...Array.from({ length: width / 4 + 1 }, (_, i) => worldToScreen(i * 4, height)),
      ...Array.from({ length: height / 4 + 1 }, (_, i) => worldToScreen(width, i * 4)),
    ];
    return feet.some(
      (p) => p.x - PLAYER_BOX.left < f1.x && p.x + PLAYER_BOX.right > f.x0 && p.y - PLAYER_BOX.up < f1.y && p.y + PLAYER_BOX.down > f.y0,
    );
  }

  for (const [label, frames] of [
    ["stand-in", STAND_IN],
    ["baked", BAKED],
  ] as const)
    it(`should stand only low pieces within the setback, and no tall frame over a player at the south or east edge (${label} frames)`, () => {
      for (const { name, width, height, margin, gates } of WORLDS) {
        // uncapped: the property holds for every piece a cap may keep
        const caps = { standing: Infinity, flat: Infinity };
        // tall walls on the front sides, carried round their corners: a corner piece is held to R13 too
        const wall = (side: "s" | "e", depth: number) => ({ side, sheet: "tree", standIn: "tree_old", pitch: 80, depth, corners: true });
        const kit: EdgeKit = { ...KIT, runs: [wall("s", 200), wall("e", 200), wall("s", 320), wall("e", 320)] };
        const { standing } = planWildEdge(input({ width, height, margin, gates, caps, kit, frame: (sheet: string) => frames[sheet] }));
        const front = standing.filter((p) => p.at.x > width || p.at.y > height);
        expect(front.length, name).toBeGreaterThan(0);
        for (const p of front) {
          const setback = (p.at.y > height && p.at.y - height <= FRONT_SETBACK) || (p.at.x > width && p.at.x - width <= FRONT_SETBACK);
          if (setback) expect(p.low, `${name} ${p.at.x},${p.at.y}`).toBe(true);
          if (p.low) continue;
          for (const sheet of [p.sheet, p.standIn].filter((s): s is string => !!s && !!frames[s]))
            expect(coversAPlayer(frames[sheet], p.at, width, height), `${name} ${sheet} ${p.at.x},${p.at.y}`).toBe(false);
        }
        // tall pieces still stand on the front sides, where they clear
        expect(front.some((p) => !p.low), name).toBe(true);
      }
    });
});

describe("planWildEdge's cost (FS-J08ZC §C R17)", () => {
  it("should show no more than WILD_SHOWN_MAX standing pieces at any camera position at the logical view", () => {
    for (const { name, width, height, margin, gates } of WORLDS) {
      const reach = projectedBounds(width, height, margin);
      const grid = new ChunkGrid(reach, WILD_CHUNK);
      const perChunk = new Array<number>(grid.rects.length).fill(0);
      for (const { at } of planWildEdge(input({ width, height, margin, gates })).standing)
        perChunk[grid.indexAt(worldToScreen(at.x, at.y))]++;
      let most = 0;
      const view = { width: 1280, height: 720 };
      for (let x = reach.x; x <= reach.x + reach.width - view.width + 80; x += 80)
        for (let y = reach.y; y <= reach.y + reach.height - view.height + 80; y += 80) {
          const shown = grid.near({ x, y, ...view }).reduce((sum, i) => sum + perChunk[i], 0);
          most = Math.max(most, shown);
        }
      expect(most, name).toBeLessThanOrEqual(WILD_SHOWN_MAX);
    }
  });
});

describe("planWildEdge's flat pieces (FS-J08ZC §B R9)", () => {
  const kit: EdgeKit = {
    pieces: [],
    flats: [
      { flat: "decal", sheet: "tuft", weight: 3, bands: ["thicket", "wild"] },
      { flat: "patch", sheet: "bog", weight: 1, bands: ["wild"], radius: 2 },
    ],
  };

  it("should lay decals and patches of their material outside the map, in the reach, clear of corridors", () => {
    const reach = projectedBounds(HUB.width, HUB.height, 64);
    const { flat, standing } = planWildEdge(input({ ...HUB, margin: 64, kit, gates: HUB_GATES }));
    expect(standing).toEqual([]);
    expect(flat.some((f) => f.kind === "decal" && f.sheet === "tuft")).toBe(true);
    const tiles = flat.filter((f) => f.kind === "tile");
    expect(tiles.length).toBeGreaterThan(0);
    for (const f of flat) {
      expect(outside(f.at, HUB.width, HUB.height)).toBe(true);
      expect(inRect(worldToScreen(f.at.x, f.at.y), reach)).toBe(true);
      expect(f.at.x < 0 && Math.abs(f.at.y - 580) <= HALF).toBe(false);
    }
    // a patch lies on whole tiles, each once
    for (const t of tiles) expect([t.at.x % 40, t.at.y % 40].map(Math.abs)).toEqual([20, 20]);
    expect(new Set(tiles.map((t) => `${t.at.x},${t.at.y}`)).size).toBe(tiles.length);
    expect(planWildEdge(input({ ...HUB, margin: 64, kit, gates: HUB_GATES })).flat).toEqual(flat);
  });
});

describe("wildSheet (FS-J08ZC §C R20)", () => {
  it("should draw a piece's own sheet, else its stand-in, else nothing", () => {
    const piece = { sheet: "wild_mesa", standIn: "desert_outcrop" };
    expect(wildSheet(piece, (s) => s === "wild_mesa" || s === "desert_outcrop")).toBe("wild_mesa");
    expect(wildSheet(piece, (s) => s === "desert_outcrop")).toBe("desert_outcrop");
    expect(wildSheet(piece, () => false)).toBeUndefined();
    expect(wildSheet({ sheet: "rock" }, () => false)).toBeUndefined();
  });
});
