import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, projectedBounds, screenToWorld } from "@/render/iso";
import {
  EDGE_FADE,
  OUTDOOR_GROUND,
  ROAD_RUN_ON,
  TOWER_GROUND,
  WILD_DUSK,
  pastEdge,
  wildDusk,
  planDecals,
  planFloors,
  planGround,
  planEdgeFade,
  planGroundLayer,
  tileHash,
  transitionEdge,
  worldSeed,
} from "./ground";

const T = WORLD_PX_PER_TILE;

describe("tileHash", () => {
  it("should seed per world, so the hub and a run do not share a pattern", () => {
    expect(worldSeed("hub")).not.toBe(worldSeed("run"));
    const differs = [...Array(20).keys()].some(
      (i) =>
        tileHash(i, i * 3, worldSeed("hub")) !==
        tileHash(i, i * 3, worldSeed("run")),
    );
    expect(differs).toBe(true);
  });
});

describe("wildDusk: how dark the ground past an outdoor world's edge lies (FS-J08ZC §B R6)", () => {
  it("should be none at the edge, ease up monotonically, and hold at its most from its depth on", () => {
    expect(wildDusk(0)).toBe(0);
    expect(wildDusk(-50)).toBe(0);
    let last = 0;
    for (let d = 10; d <= 2 * WILD_DUSK.over; d += 10) {
      const shade = wildDusk(d);
      expect(shade).toBeGreaterThanOrEqual(last);
      expect(shade).toBeLessThanOrEqual(0.35);
      last = shade;
    }
    expect(wildDusk(WILD_DUSK.over)).toBe(WILD_DUSK.most);
    expect(wildDusk(5 * WILD_DUSK.over)).toBe(WILD_DUSK.most);
    expect(WILD_DUSK).toEqual({ most: 0.35, over: 800 });
  });

  it("should measure a point's distance past the map as the largest of its four outward distances", () => {
    expect(pastEdge({ x: 50, y: 50 }, 100, 100)).toBe(0);
    expect(pastEdge({ x: -30, y: 50 }, 100, 100)).toBe(30);
    expect(pastEdge({ x: 140, y: -70 }, 100, 100)).toBe(70);
    expect(pastEdge({ x: 50, y: 160 }, 100, 100)).toBe(60);
  });
});

describe("planGround running on past an outdoor world's edge (FS-J08ZC §B R5, R6, R8)", () => {
  // each outdoor world's size and its camera's margin: the fields' 120, the hub's 64 (§A R4)
  const OUTDOOR: [string, number, number, number][] = [
    ["the hub", 2000, 2200, 64],
    ["Gentle Meadows", 4000, 2600, 120],
    ["the Forlorn Fen", 4000, 3200, 120],
    ["the Wayfarers' Road", 6400, 4000, 120],
    ["the Ashmar Sands", 6000, 4800, 120],
    ["the Greywold Barrens", 5600, 4800, 120],
  ];

  it.each(OUTDOOR)("should lay ground under every px of %s's camera reach", (_, width, height, margin) => {
    const tiles = planGround({ width, height, kind: "field", beyond: margin });
    const laid = new Set(tiles.map((t) => `${Math.floor(t.at.x / T)},${Math.floor(t.at.y / T)}`));
    const box = projectedBounds(width, height, margin);
    const steps = 60;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++) {
        const w = screenToWorld(box.x + (box.width * i) / steps, box.y + (box.height * j) / steps);
        expect(laid.has(`${Math.floor(w.x / T)},${Math.floor(w.y / T)}`), `${w.x},${w.y}`).toBe(true);
      }
  });

  const W = 20 * T;
  const H = 16 * T;

  it("should lay the world's own ground past the edge, whole, darkening by wildDusk with distance", () => {
    const tiles = planGround({ width: W, height: H, kind: "field", beyond: 120 });
    const inside = tiles.filter((t) => pastEdge(t.at, W, H) === 0);
    const outside = tiles.filter((t) => pastEdge(t.at, W, H) > 0);
    expect(inside).toEqual(planGround({ width: W, height: H, kind: "field" }));
    expect(outside.length).toBeGreaterThan(0);
    for (const t of outside) {
      expect(t.sheet).toBe("ground_grass");
      expect(t.alpha).toBeUndefined();
      const grey = t.shade! & 0xff;
      expect(t.shade).toBe(grey * 0x010101);
      expect(grey).toBe(Math.round(0xff * (1 - wildDusk(pastEdge(t.at, W, H)))));
    }
    // the tile hash carries on: the same frames the pattern gives at those tiles
    expect(new Set(outside.map((t) => t.index)).size).toBeGreaterThan(1);
  });

  it("should darken a trodden world's own shade further, never turning it to litter", () => {
    const trailShade = 0x808080;
    const tiles = planGround({ width: W, height: H, kind: "field", trodden: true, trailShade, litterShade: 0x404040, beyond: 120 });
    const outside = tiles.filter((t) => pastEdge(t.at, W, H) > 0);
    const far = outside.reduce((a, t) => (pastEdge(t.at, W, H) > pastEdge(a.at, W, H) ? t : a));
    expect(outside.every((t) => t.sheet === "ground_dirt")).toBe(true);
    const grey = Math.round(0xff * (1 - wildDusk(pastEdge(far.at, W, H))));
    expect(far.shade).toBe(Math.round((0x80 * grey) / 0xff) * 0x010101);
  });

  it("should run a road on past the edge, fading into the wild ground over ROAD_RUN_ON", () => {
    // a road out over the west edge, ROAD_RUN_ON and more past it
    const road = { x: -2 * ROAD_RUN_ON, y: 8 * T, width: 2 * ROAD_RUN_ON + 6 * T, height: T };
    const tiles = planGround({ width: W, height: H, kind: "field", paths: [road], beyond: 120 });
    const row = tiles.filter((t) => t.at.y === 8.5 * T && t.at.x < 0);
    const dirt = row.filter((t) => t.sheet === "ground_dirt");
    // every tile has its grass under it, and the road over it fading out
    const grass = new Set(row.filter((t) => t.sheet === "ground_grass" && t.alpha === undefined).map((t) => t.at.x));
    expect(dirt.length).toBeGreaterThan(0);
    expect(dirt.every((t) => grass.has(t.at.x))).toBe(true);
    expect(dirt.every((t) => t.alpha! > 0 && t.alpha! <= 1)).toBe(true);
    const alphaAt = (x: number) => dirt.find((t) => t.at.x === x)?.alpha ?? 0;
    expect(alphaAt(-0.5 * T)).toBeGreaterThan(alphaAt(-4.5 * T));
    expect(dirt.every((t) => -t.at.x < ROAD_RUN_ON * 1.1)).toBe(true);
  });

  it("should fade the hub's aprons into the continued ground, not into the dark", () => {
    const apron = { x: W, y: 2 * T, width: 6 * T, height: 4 * T, from: { x: W, y: 3.5 * T }, fade: 5 * T };
    const tiles = planGround({
      width: W,
      height: H,
      kind: "hub",
      paths: [{ x: 16 * T, y: 3 * T, width: 10 * T, height: T }],
      aprons: [apron],
      beyond: 64,
    });
    const onApron = tiles.filter((t) => t.at.x > W && t.at.x < W + apron.width && t.at.y > apron.y && t.at.y < apron.y + apron.height);
    // grass under the whole apron, whole; the path's dirt and its blend over it, fading out
    const whole = onApron.filter((t) => t.alpha === undefined);
    expect(whole.every((t) => t.sheet === "ground_grass")).toBe(true);
    const faded = onApron.filter((t) => t.alpha !== undefined);
    expect(faded.some((t) => t.sheet === "ground_dirt")).toBe(true);
    expect(faded.every((t) => t.sheet !== "ground_grass")).toBe(true);
    expect(faded.every((t) => t.at.x - W < apron.fade)).toBe(true);
  });
});

describe("planGround in a forest (FS-3QHQZ §Requirements 25)", () => {
  // a 6 × 4 tile forest: a stand over the west half, open ground (trail) east of it
  const stand = { x: 0, y: 0, width: 3 * T, height: 4 * T };
  const tiles = planGround({
    width: 6 * T,
    height: 4 * T,
    kind: "field",
    trodden: true,
    litter: [stand],
  });
  const at = (tx: number, ty: number) =>
    tiles.find((t) => t.at.x === (tx + 0.5) * T && t.at.y === (ty + 0.5) * T)!;

  it("should lay worn barrow dirt on the open ground", () => {
    for (let ty = 0; ty < 4; ty++)
      for (let tx = 3; tx < 6; tx++) expect(at(tx, ty).sheet).toBe("ground_dirt");
  });

  it("should lay leaf litter under the stands, blended where it meets the trail", () => {
    for (let ty = 0; ty < 4; ty++) {
      expect(at(0, ty).sheet).toBe("ground_grass");
      expect(at(2, ty)).toMatchObject({ sheet: "ground_grass_dirt", animation: "e" });
    }
  });
});

describe("planGround", () => {
  it("should cover the map with one tile per world tile, centred on it", () => {
    const tiles = planGround({ width: 4 * T, height: 3 * T, kind: "run" });
    expect(tiles).toHaveLength(12);
    expect(tiles[0].at).toEqual({ x: T / 2, y: T / 2 });
    expect(tiles.at(-1)!.at).toEqual({ x: 3.5 * T, y: 2.5 * T });
  });

  it("should lay dirt under a path and blend the grass that borders it", () => {
    // a one-tile path in the middle of a 3×3 patch of grass
    const tiles = planGround({
      width: 3 * T,
      height: 3 * T,
      kind: "hub",
      paths: [{ x: T, y: T, width: T, height: T }],
    });
    const at = (tx: number, ty: number) =>
      tiles.find(
        (t) => t.at.x === (tx + 0.5) * T && t.at.y === (ty + 0.5) * T,
      )!;
    expect(at(1, 1).sheet).toBe("ground_dirt");
    // the tile north of the path has dirt intruding from its south edge
    expect(at(1, 0)).toMatchObject({
      sheet: "ground_grass_dirt",
      animation: "s",
    });
    expect(at(2, 1)).toMatchObject({
      sheet: "ground_grass_dirt",
      animation: "w",
    });
    // only a diagonal neighbour is dirt: a corner
    expect(at(0, 0)).toMatchObject({
      sheet: "ground_grass_dirt",
      animation: "se",
    });
  });
});

describe("planGround's aprons beyond the edge (FS-0XMCP R18)", () => {
  const W = 10 * T;
  const H = 10 * T;
  // an apron six tiles deep past the east edge, a path running out through it
  const apron = {
    x: W,
    y: 2 * T,
    width: 6 * T,
    height: 4 * T,
    from: { x: W, y: 3.5 * T },
    fade: 5 * T,
  };
  const tiles = planGround({
    width: W,
    height: H,
    kind: "hub",
    paths: [{ x: 6 * T, y: 3 * T, width: 10 * T, height: T }],
    aprons: [apron],
  });
  const outside = tiles.filter((t) => t.at.x > W);

  it("should leave the map's own tiles whole", () => {
    const inside = tiles.filter((t) => t.at.x < W);
    expect(inside).toHaveLength(100);
    expect(inside.every((t) => t.alpha === undefined)).toBe(true);
  });

  it("should lay ground past the edge only on the apron, fading toward its far side", () => {
    expect(outside.length).toBeGreaterThan(0);
    for (const t of outside) {
      expect(t.at.x).toBeLessThan(apron.x + apron.width);
      expect(t.at.y).toBeGreaterThan(apron.y);
      expect(t.at.y).toBeLessThan(apron.y + apron.height);
      expect(t.alpha).toBeGreaterThan(0);
      expect(t.alpha).toBeLessThanOrEqual(1);
    }
    const mean = (col: number) => {
      const c = outside.filter((t) => t.at.x === W + (col + 0.5) * T);
      return c.reduce((n, t) => n + t.alpha!, 0) / Math.max(1, c.length);
    };
    expect(mean(0)).toBeGreaterThan(mean(3));
    // nothing survives past the fade
    expect(outside.every((t) => t.at.x - W < apron.fade)).toBe(true);
  });

  it("should carry the path on past the edge as dirt", () => {
    const row = outside.filter((t) => t.at.y === 3.5 * T && t.at.x < W + 3 * T);
    expect(row.length).toBeGreaterThan(0);
    expect(row.every((t) => t.sheet === "ground_dirt")).toBe(true);
  });
});

describe("planGround's straight-edge aprons (FS-X2F2H §Requirements 54)", () => {
  const W = 10 * T;
  const H = 10 * T;
  // a field's ground running on past its whole north edge, fading with distance from the edge
  const north = {
    x: 0,
    y: -6 * T,
    width: W,
    height: 6 * T,
    from: { x: 0, y: 0 },
    fade: 5 * T,
    along: "x" as const,
  };
  const outside = planGround({ width: W, height: H, kind: "field", aprons: [north] }).filter(
    (t) => t.at.y < 0,
  );

  it("should fade further from the edge, and lay nothing past the fade", () => {
    const mean = (y: number) => {
      const r = outside.filter((t) => t.at.y === y);
      return r.reduce((n, t) => n + t.alpha!, 0) / Math.max(1, r.length);
    };
    expect(mean(-0.5 * T)).toBeGreaterThan(mean(-3.5 * T));
    expect(outside.every((t) => -t.at.y < north.fade)).toBe(true);
  });
});

describe("planEdgeFade: a field's ground fading into its edge tint (FS-KSD6K §Requirements 16)", () => {
  const W = 20 * T;
  const H = 12 * T;
  const REACH = 8 * T;
  const bands = planEdgeFade(W, H, REACH);
  const covers = (r: { x: number; y: number; width: number; height: number }, p: { x: number; y: number }) =>
    p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
  /** How much of the ground is kept at a world point once every band is erased from it. */
  const kept = (p: { x: number; y: number }) =>
    bands.filter((b) => covers(b, p)).reduce((k, b) => k * (1 - b.erase), 1);

  it("should leave the ground whole more than the fade's depth inside every edge", () => {
    for (const p of [
      { x: W / 2, y: H / 2 },
      { x: EDGE_FADE + 1, y: EDGE_FADE + 1 },
      { x: W - EDGE_FADE - 1, y: H - EDGE_FADE - 1 },
      { x: W / 2, y: EDGE_FADE + 1 },
    ])
      expect(kept(p)).toBe(1);
  });

  it("should take everything past the map's edge, out to the reach, so only the tint shows there", () => {
    for (const p of [
      { x: -1, y: H / 2 },
      { x: W + 1, y: H / 2 },
      { x: W / 2, y: -1 },
      { x: W / 2, y: H + 1 },
      { x: -REACH + 1, y: -REACH + 1 },
      { x: W + REACH - 1, y: H + REACH - 1 },
      // the road home's run past the west edge goes with the ground
      { x: -2 * T, y: H / 2 },
    ])
      expect(kept(p)).toBe(0);
  });

  it("should fade the ground smoothly toward each edge: near nothing at the edge, more kept further in", () => {
    for (const edge of [
      (d: number) => ({ x: W / 2, y: d }),
      (d: number) => ({ x: W / 2, y: H - d }),
      (d: number) => ({ x: d, y: H / 2 }),
      (d: number) => ({ x: W - d, y: H / 2 }),
    ]) {
      const steps = [...Array(9).keys()].map((i) => kept(edge(((i + 0.5) / 9) * EDGE_FADE)));
      expect(steps[0]).toBeLessThan(0.1);
      expect(steps[steps.length - 1]).toBeGreaterThan(0.9);
      for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]);
    }
  });
});

describe("transitionEdge", () => {
  it("should name the north-west corner for only the north-west diagonal dirty", () => {
    const only =
      (...dirs: [number, number][]) =>
      (dx: number, dy: number) =>
        dirs.some(([x, y]) => x === dx && y === dy);
    expect(transitionEdge(only([-1, -1]))).toBe("nw");
  });
});

describe("planGroundLayer's overlay (a fen's bog water and boardwalks, FS-T1V3G §C R20, R21)", () => {
  const house = { id: "hut", x: 80, y: 80, width: 80, height: 80 };
  const water = { sheet: "ground_bog_water", animation: "variants", index: 3, at: { x: 100, y: 100 }, alpha: 0.6 };
  const plank = { sheet: "ground_planks", animation: "variants", index: 0, at: { x: 140, y: 100 }, flip: true };
  const layer = planGroundLayer({
    width: 2000,
    height: 1000,
    kind: "field",
    houses: [house],
    look: OUTDOOR_GROUND,
    overlay: [water, plank],
  });

  it("should lay the overlay as given, over the ground and its decals, under the houses' floors", () => {
    const first = layer.indexOf(water);
    expect(layer[first + 1]).toBe(plank);
    expect(layer.slice(0, first).some((p) => p.sheet === "ground_flagstone")).toBe(false);
    expect(layer.slice(0, first).some((p) => p.sheet.startsWith("decal_"))).toBe(true);
    expect(layer.slice(first + 2).every((p) => p.sheet === "ground_flagstone")).toBe(true);
  });
});

describe("planFloors with a house of its own floor (the Inn's planks)", () => {
  const inn = { id: "inn", x: 230, y: 50, width: 640, height: 440 };
  const store = { id: "store", x: 1130, y: 150, width: 300, height: 240 };

  it("should lay a house's own floor where it has one, flagstone under every other", () => {
    const tiles = planFloors([inn, store], worldSeed("hub"), "ground_flagstone", (h) =>
      h.id === "inn" ? "ground_plank_floor" : undefined,
    );
    const under = (h: typeof inn) =>
      new Set(tiles.filter((t) => t.at.x > h.x - T && t.at.x < h.x + h.width + T && t.at.y > h.y - T && t.at.y < h.y + h.height + T).map((t) => t.sheet));
    expect(under(inn)).toEqual(new Set(["ground_plank_floor"]));
    expect(under(store)).toEqual(new Set(["ground_flagstone"]));
  });
});

describe("planDecals", () => {
  const house = { id: "a", x: 4 * T, y: 4 * T, width: 8 * T, height: 6 * T };

  it("should keep decals out of houses", () => {
    const decals = planDecals({
      width: 30 * T,
      height: 20 * T,
      kind: "run",
      houses: [house],
    });
    for (const d of decals) {
      const inside =
        d.at.x >= house.x &&
        d.at.x <= house.x + house.width &&
        d.at.y >= house.y &&
        d.at.y <= house.y + house.height;
      expect(inside).toBe(false);
    }
  });
});

describe("planGroundLayer", () => {
  const houses = [
    { id: "a", x: 100, y: 60, width: 300, height: 200 },
    { id: "b", x: 600, y: 400, width: 400, height: 300 },
  ];
  const world = { width: 36 * T, height: 24 * T, kind: "run" as const, houses };

  it("should paint the outdoor ground exactly as before: dirt, then tufts and pebbles, then flagstone", () => {
    const seed = worldSeed("run");
    expect(planGroundLayer({ ...world, look: OUTDOOR_GROUND })).toEqual([
      ...planGround(world),
      ...planDecals(world),
      ...planFloors(houses, seed),
    ]);
  });

  describe("the tower interior (FS-8RBQY §B.1)", () => {
    const tower = planGroundLayer({ ...world, look: TOWER_GROUND });

    it("should lay no grass and no decal of any kind", () => {
      expect(tower.some((p) => p.sheet.includes("grass"))).toBe(false);
      expect(tower.some((p) => p.sheet.startsWith("decal_"))).toBe(false);
    });

    it("should lay the halls in worn flags, one per world tile", () => {
      const halls = tower.filter((p) => p.sheet === "ground_flags");
      expect(halls).toHaveLength(36 * 24);
      expect(new Set(halls.map((p) => p.animation))).toEqual(
        new Set(["variants"]),
      );
    });

    it("should plank every room floor, over the halls, on the same grid the flagstone used", () => {
      const planks = tower.filter((p) => p.sheet === "ground_planks");
      const flagstone = planFloors(houses, worldSeed("run"));
      expect(planks.map((p) => p.at)).toEqual(flagstone.map((p) => p.at));
      // drawn after the halls, so a room's planks lie over the flags beneath
      expect(
        tower.findIndex((p) => p.sheet === "ground_planks"),
      ).toBeGreaterThan(tower.findLastIndex((p) => p.sheet === "ground_flags"));
    });
  });

  describe("barrow earth breaking through the flags (FS-8RBQY §C.2, the lower band)", () => {
    const look = {
      ...TOWER_GROUND,
      patches: { sheet: "ground_dirt", edge: "ground_flags_dirt", count: 7 },
    };
    const lower = planGroundLayer({ ...world, look, houses: [] });
    const at = (p: { at: { x: number; y: number } }) =>
      `${Math.floor(p.at.x / T)},${Math.floor(p.at.y / T)}`;
    const dirt = new Set(lower.filter((p) => p.sheet === "ground_dirt").map(at));

    it("should lay a few patches of earth among the flags, still one tile per world tile", () => {
      expect(lower).toHaveLength(36 * 24);
      expect(dirt.size).toBeGreaterThan(10);
      expect(dirt.size).toBeLessThan((36 * 24) / 4);
    });

    it("should edge each patch with the flags/dirt transition, facing the earth", () => {
      const edges = lower.filter((p) => p.sheet === "ground_flags_dirt");
      expect(edges.length).toBeGreaterThan(0);
      for (const e of edges) {
        const [tx, ty] = at(e).split(",").map(Number);
        const near = [-1, 0, 1].some((dx) =>
          [-1, 0, 1].some((dy) => dirt.has(`${tx + dx},${ty + dy}`)),
        );
        expect(near).toBe(true);
        expect(["n", "e", "s", "w", "ne", "se", "sw", "nw"]).toContain(e.animation);
      }
    });
  });
});

describe("planGroundLayer on a dungeon floor (FS-KE075 §H.44, FS-XK2B6 §E)", () => {
  const world = { width: 12 * T, height: 8 * T, kind: "run" as const, houses: [] };
  // ground only west of x = 4 tiles: a stand-in for a floor's walkable cells
  const where = (p: { x: number }) => p.x < 4 * T;

  it("should lay ground only where the floor has it, each piece as the whole floor lays it", () => {
    const whole = planGroundLayer({ ...world, look: TOWER_GROUND });
    const masked = planGroundLayer({ ...world, look: TOWER_GROUND, where });
    expect(masked).toEqual(whole.filter((p) => where(p.at)));
    expect(masked).toHaveLength(4 * 8);
  });
});
