import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE } from "@/render/iso";
import { BARROW_HEX } from "@/utils/theme";
import {
  EDGE_FADE,
  OUTDOOR_GROUND,
  TOWER_GROUND,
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
  it("should give the same value for the same world tile every time", () => {
    for (const [tx, ty] of [
      [0, 0],
      [7, 3],
      [-4, 19],
      [35, 23],
    ])
      expect(tileHash(tx, ty, 11)).toBe(tileHash(tx, ty, 11));
  });

  it("should give neighbouring tiles different values", () => {
    const seen = new Set<number>();
    for (let tx = 0; tx < 10; tx++)
      for (let ty = 0; ty < 10; ty++) seen.add(tileHash(tx, ty, 1) % 4);
    expect(seen.size).toBe(4);
  });

  it("should seed per world, so the hub and a run do not share a pattern", () => {
    expect(worldSeed("hub")).not.toBe(worldSeed("run"));
    const differs = [...Array(20).keys()].some(
      (i) =>
        tileHash(i, i * 3, worldSeed("hub")) !==
        tileHash(i, i * 3, worldSeed("run")),
    );
    expect(differs).toBe(true);
  });

  it("should seed a field world of its own (FS-X2F2H §Requirements 54)", () => {
    expect(worldSeed("field")).not.toBe(worldSeed("hub"));
    expect(worldSeed("field")).not.toBe(worldSeed("run"));
  });
});

describe("planGround in a field world (FS-X2F2H §Requirements 55)", () => {
  it("should lay grass, as the hub does, until slice 9 dresses the Meadows", () => {
    const field = planGround({ width: 3 * T, height: 3 * T, kind: "field" });
    expect(new Set(field.map((t) => t.sheet))).toEqual(new Set(["ground_grass"]));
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

  it("should shade the litter alone, darker than the trail, when the look gives a shade", () => {
    const shaded = planGround({
      width: 6 * T,
      height: 4 * T,
      kind: "field",
      trodden: true,
      litter: [stand],
      litterShade: BARROW_HEX.vellumDark,
    });
    const c = (v: number) => [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
    const half = c(BARROW_HEX.vellumDark).map((v) => Math.round(v + (255 - v) / 2));
    for (const t of shaded) {
      const where = `${t.sheet} at ${t.at.x}`;
      if (t.sheet === "ground_dirt") expect(t.shade, where).toBeUndefined();
      else if (t.sheet === "ground_grass") expect(t.shade, where).toBe(BARROW_HEX.vellumDark);
      // where the litter meets the trail, half shaded: no step against the dirt beside it
      else expect(c(t.shade!), where).toEqual(half);
    }
    // without a shade, nothing is shaded
    expect(tiles.every((t) => t.shade === undefined)).toBe(true);
  });

  it("should lay a field's grass as before when the ground is not trodden", () => {
    const meadow = planGround({ width: 3 * T, height: 3 * T, kind: "field", litter: [stand] });
    expect(new Set(meadow.map((t) => t.sheet))).toEqual(new Set(["ground_grass"]));
  });

  it("should shade the trodden open ground alone when the look gives a trail shade, the blend between it and the litter evenly (a fen's peat mud, FS-T1V3G §C R21)", () => {
    const muddy = planGround({
      width: 6 * T,
      height: 4 * T,
      kind: "field",
      trodden: true,
      litter: [stand],
      litterShade: BARROW_HEX.vellumDark,
      trailShade: BARROW_HEX.slate,
    });
    const c = (v: number) => [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
    const even = c(BARROW_HEX.vellumDark).map((v, i) => Math.round((v + c(BARROW_HEX.slate)[i]) / 2));
    for (const t of muddy) {
      const where = `${t.sheet} at ${t.at.x}`;
      if (t.sheet === "ground_dirt") expect(t.shade, where).toBe(BARROW_HEX.slate);
      else if (t.sheet === "ground_grass") expect(t.shade, where).toBe(BARROW_HEX.vellumDark);
      else expect(c(t.shade!), where).toEqual(even);
    }
  });

  it("should carry trodden and litter through planGroundLayer from the look and the world", () => {
    const layer = planGroundLayer({
      width: 6 * T,
      height: 4 * T,
      kind: "field",
      litter: [stand],
      houses: [],
      look: { ...OUTDOOR_GROUND, decals: false, trodden: true },
    });
    expect(layer).toEqual(tiles);
  });
});

describe("planGround", () => {
  it("should cover the map with one tile per world tile, centred on it", () => {
    const tiles = planGround({ width: 4 * T, height: 3 * T, kind: "run" });
    expect(tiles).toHaveLength(12);
    expect(tiles[0].at).toEqual({ x: T / 2, y: T / 2 });
    expect(tiles.at(-1)!.at).toEqual({ x: 3.5 * T, y: 2.5 * T });
  });

  it("should plan the same ground for the same place on every client", () => {
    const a = planGround({ width: 36 * T, height: 24 * T, kind: "run" });
    const b = planGround({ width: 36 * T, height: 24 * T, kind: "run" });
    expect(a).toEqual(b);
  });

  it("should lay barrow dirt in a run and grass in the hub", () => {
    const run = planGround({ width: 3 * T, height: 3 * T, kind: "run" });
    const hub = planGround({ width: 3 * T, height: 3 * T, kind: "hub" });
    expect(new Set(run.map((t) => t.sheet))).toEqual(new Set(["ground_dirt"]));
    expect(new Set(hub.map((t) => t.sheet))).toEqual(new Set(["ground_grass"]));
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

  it("should plan the same apron on every client", () => {
    const again = planGround({
      width: W,
      height: H,
      kind: "hub",
      paths: [{ x: 6 * T, y: 3 * T, width: 10 * T, height: T }],
      aprons: [apron],
    });
    expect(again).toEqual(tiles);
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

  it("should fade by distance from the edge alone: a row past the edge is laid evenly", () => {
    const row = outside.filter((t) => t.at.y === -0.5 * T);
    expect(row).toHaveLength(10);
    // the hash roughens each tile a little, never by more than its rag
    const alphas = row.map((t) => t.alpha!);
    expect(Math.max(...alphas) - Math.min(...alphas)).toBeLessThan(0.35);
  });

  it("should fade further from the edge, and lay nothing past the fade", () => {
    const mean = (y: number) => {
      const r = outside.filter((t) => t.at.y === y);
      return r.reduce((n, t) => n + t.alpha!, 0) / Math.max(1, r.length);
    };
    expect(mean(-0.5 * T)).toBeGreaterThan(mean(-3.5 * T));
    expect(outside.every((t) => -t.at.y < north.fade)).toBe(true);
  });

  it("should fade a west edge by its x distance", () => {
    const west = { x: -6 * T, y: 0, width: 6 * T, height: H, from: { x: 0, y: 0 }, fade: 5 * T, along: "y" as const };
    const tiles = planGround({ width: W, height: H, kind: "field", aprons: [west] }).filter((t) => t.at.x < 0);
    const column = tiles.filter((t) => t.at.x === -0.5 * T);
    expect(column).toHaveLength(10);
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

  it("should start one tile deep", () => {
    expect(EDGE_FADE).toBe(T);
  });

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

  it("should fade a corner at least as much as either edge beside it", () => {
    const d = EDGE_FADE / 2;
    expect(kept({ x: d, y: d })).toBeLessThanOrEqual(kept({ x: W / 2, y: d }));
    expect(kept({ x: d, y: d })).toBeLessThanOrEqual(kept({ x: d, y: H / 2 }));
  });

  it("should erase only within the map's fade band or outside the map", () => {
    for (const b of bands) {
      expect(b.erase).toBeGreaterThan(0);
      expect(b.erase).toBeLessThanOrEqual(1);
      if (b.erase === 1) continue;
      const inside = b.x >= 0 && b.y >= 0 && b.x + b.width <= W && b.y + b.height <= H;
      const nearEdge =
        b.y + b.height <= EDGE_FADE ||
        b.y >= H - EDGE_FADE ||
        b.x + b.width <= EDGE_FADE ||
        b.x >= W - EDGE_FADE;
      expect(inside && nearEdge).toBe(true);
    }
  });
});

describe("transitionEdge", () => {
  const only =
    (...dirs: [number, number][]) =>
    (dx: number, dy: number) =>
      dirs.some(([x, y]) => x === dx && y === dy);

  it.each<[string, [number, number][], string | undefined]>([
    ["nothing", [], undefined],
    ["north", [[0, -1]], "n"],
    ["east", [[1, 0]], "e"],
    [
      "north and east",
      [
        [0, -1],
        [1, 0],
      ],
      "ne",
    ],
    [
      "south and west",
      [
        [0, 1],
        [-1, 0],
      ],
      "sw",
    ],
    ["only the north-west diagonal", [[-1, -1]], "nw"],
  ])("should name the edge for %s", (_, dirs, want) => {
    expect(transitionEdge(only(...dirs))).toBe(want);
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

describe("planFloors", () => {
  it("should flag a house with flagstone, the grid centred on the house", () => {
    // 300×200: 7.5 × 5 tiles, so 8 × 5 tiles overhanging 10px either side along x
    const tiles = planFloors(
      [{ id: "a", x: 100, y: 60, width: 300, height: 200 }],
      worldSeed("run"),
    );
    expect(tiles).toHaveLength(40);
    expect(tiles.every((t) => t.sheet === "ground_flagstone")).toBe(true);
    const xs = tiles.map((t) => t.at.x);
    expect(Math.min(...xs)).toBe(100 - 10 + T / 2);
    expect(Math.max(...xs)).toBe(400 + 10 - T / 2);
    expect(Math.min(...tiles.map((t) => t.at.y))).toBe(60 + T / 2);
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

  it("should lay the same grid whatever the floor", () => {
    const flag = planFloors([inn], worldSeed("hub"));
    const planks = planFloors([inn], worldSeed("hub"), "ground_flagstone", () => "ground_plank_floor");
    expect(planks.map((t) => [t.at, t.index])).toEqual(flag.map((t) => [t.at, t.index]));
  });

  it("should lay a look's own floors through the ground layer's plan", () => {
    const pieces = planGroundLayer({
      width: 2000,
      height: 1000,
      kind: "hub",
      houses: [inn, store],
      look: { ...OUTDOOR_GROUND, floorFor: (h) => (h.id === "inn" ? "ground_plank_floor" : undefined) },
    });
    expect(pieces.some((p) => p.sheet === "ground_plank_floor")).toBe(true);
    expect(pieces.some((p) => p.sheet === "ground_flagstone")).toBe(true);
  });
});

describe("planDecals", () => {
  const house = { id: "a", x: 4 * T, y: 4 * T, width: 8 * T, height: 6 * T };

  it("should scatter the same decals every time", () => {
    const a = planDecals({
      width: 30 * T,
      height: 20 * T,
      kind: "hub",
      houses: [house],
    });
    const b = planDecals({
      width: 30 * T,
      height: 20 * T,
      kind: "hub",
      houses: [house],
    });
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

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

  it("should only use decal sheets", () => {
    const decals = planDecals({
      width: 30 * T,
      height: 20 * T,
      kind: "hub",
      houses: [],
    });
    expect(decals.every((d) => d.sheet.startsWith("decal_"))).toBe(true);
  });
});

describe("planGroundLayer", () => {
  const houses = [
    { id: "a", x: 100, y: 60, width: 300, height: 200 },
    { id: "b", x: 600, y: 400, width: 400, height: 300 },
  ];
  const world = { width: 36 * T, height: 24 * T, kind: "run" as const, houses };
  const inRoom = (p: { x: number; y: number }) =>
    houses.some(
      (h) =>
        p.x >= h.x - T / 2 &&
        p.x <= h.x + h.width + T / 2 &&
        p.y >= h.y &&
        p.y <= h.y + h.height,
    );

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
      expect(new Set(halls.map((p) => p.index % 4)).size).toBe(4);
    });

    it("should plank every room floor, over the halls, on the same grid the flagstone used", () => {
      const planks = tower.filter((p) => p.sheet === "ground_planks");
      const flagstone = planFloors(houses, worldSeed("run"));
      expect(planks.map((p) => p.at)).toEqual(flagstone.map((p) => p.at));
      expect(planks.every((p) => inRoom(p.at))).toBe(true);
      // drawn after the halls, so a room's planks lie over the flags beneath
      expect(
        tower.findIndex((p) => p.sheet === "ground_planks"),
      ).toBeGreaterThan(tower.findLastIndex((p) => p.sheet === "ground_flags"));
    });

    it("should be the same plan on every call", () => {
      expect(planGroundLayer({ ...world, look: TOWER_GROUND })).toEqual(tower);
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

    it("should lay the same patches for the same seed, and others for another", () => {
      expect(planGroundLayer({ ...world, look, houses: [] })).toEqual(lower);
      expect(planGroundLayer({ ...world, look, houses: [], seed: 99 })).not.toEqual(lower);
    });
  });

  it("should seed the ground from the floor when one is given, and from the world kind when not", () => {
    const base = planGroundLayer({ ...world, look: TOWER_GROUND });
    expect(planGroundLayer({ ...world, look: TOWER_GROUND, seed: worldSeed("run") })).toEqual(base);
    expect(planGroundLayer({ ...world, look: TOWER_GROUND, seed: 5 })).not.toEqual(base);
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
