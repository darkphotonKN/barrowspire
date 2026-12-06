import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import {
  CASTLE_CELLS,
  CASTLE_FLOORS,
  CASTLE_FURNISHINGS,
  CASTLE_HALLS,
  CASTLE_INTERIOR,
  castleCellAt,
  castlePassage,
  castleWallRule,
  CASTLE_BARE_KINDS,
  decorLike,
  planCastleFurnishings,
  planCastleWalls,
  planCastleKeepOuts,
  planRoomFloors,
} from "./castleDressing";
import type { KeepOut } from "./fieldDressing";
import { worldSeed } from "./ground";
import type { WallState } from "@/types/gameState";

const SIZE = { width: 2400, height: 1800 };
const SEED = 0x4649_4531;
const T = WORLD_PX_PER_TILE;
const inside = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const floorOf = (field: string) => golden.worlds.find((w) => w.field === field)!;
const keepOutsOf = (field: string): KeepOut[] =>
  floorOf(field).keepOuts.map(({ x, y, w, h, kind }) => ({ x, y, width: w, height: h, dressing: kind }));

describe("the castle's furnishing table, held to varnhold.golden.json (FS-94CK3 §K R60)", () => {
  it("should mirror each floor's furnishing slots, F1 to F4, in the golden's order", () => {
    expect(CASTLE_FLOORS).toEqual(["varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"]);
    for (const floor of CASTLE_FLOORS)
      expect(CASTLE_FURNISHINGS[floor], floor).toEqual(floorOf(floor).furnishings.map(({ kind, x, y }) => ({ kind, at: { x, y } })));
    // the plain cells' few hung pieces among the themed rooms' own, in plan order; barracks A, a themed room,
    // hangs nothing new (§Change: Owner review 2026-12-06, OR10)
    expect(CASTLE_FURNISHINGS.varnhold_hall.map((f) => f.kind)).toEqual([
      "lantern", "lantern", "portrait", "painting", "lantern",
      "banner", "banner", "rug", "candle_stand", "candle_stand",
      "painting", "lantern", "banner", "banner",
    ]);
  });

  it("should know every kind the golden furnishes and every furniture kind it collides, so none is left undrawn", () => {
    for (const floor of CASTLE_FLOORS) {
      for (const { kind } of CASTLE_FURNISHINGS[floor]) expect(CASTLE_INTERIOR.furnishings, `${floor} ${kind}`).toHaveProperty(kind);
      for (const { kind } of floorOf(floor).keepOuts)
        if (kind !== "wall") expect(CASTLE_INTERIOR.furniture, `${floor} ${kind}`).toHaveProperty(`${kind}`);
    }
  });
});

describe("the castle's sheets (FS-94CK3 §J R55, R56)", () => {
  const sheets = JSON.parse(readFileSync(join(process.cwd(), "public/art/manifest.json"), "utf8")).sheets as Record<
    string,
    { animations: Record<string, unknown> }
  >;

  it("should name only baked sheets, and on each the animations it picks between", () => {
    const looks = [...Object.values(CASTLE_INTERIOR.furniture), ...Object.values(CASTLE_INTERIOR.furnishings)];
    for (const look of looks) {
      expect(sheets, look.sheet).toHaveProperty(look.sheet);
      const animations = Object.keys(sheets[look.sheet].animations);
      const picks =
        "hang" in look && look.hang
          ? [look.hang.north, look.hang.west]
          : "animation" in look && look.animation
            ? [look.animation]
            : "turn" in look && look.turn === "axis"
              ? "axes" in look && look.axes
                ? [look.axes.x, look.axes.y]
                : ["x", "y"]
              : "turn" in look && look.turn === "facing"
                ? ["n", "s"]
                : [];
      for (const pick of picks) expect(animations, `${look.sheet} ${pick}`).toContain(pick);
    }
    for (const sheet of [CASTLE_INTERIOR.stairs.up, CASTLE_INTERIOR.stairs.down, ...Object.values(CASTLE_HALLS)])
      expect(sheets, sheet).toHaveProperty(sheet);
    for (const floor of CASTLE_FLOORS) for (const { sheet } of CASTLE_INTERIOR.rooms[floor]) expect(sheets, sheet).toHaveProperty(sheet);
    expect(sheets).toHaveProperty(`${CASTLE_INTERIOR.walls.prefix}wall_back_banner_x`);
  });

  it("should lean the partitions to banners and sconces over cobwebs", () => {
    const share = (kind: string) => {
      const table = CASTLE_INTERIOR.walls.back;
      const i = table.findIndex(([, k]) => k === kind);
      return table[i][0] - (i > 0 ? table[i - 1][0] : 0);
    };
    expect(share("banner")).toBeGreaterThan(share("cobweb"));
    expect(share("sconce")).toBeGreaterThan(share("cobweb"));
  });
});

describe("planCastleKeepOuts: walls by kind (FS-94CK3 §J R11, R55)", () => {
  it("should keep the derived walls apart as masonry partitions, and plan nothing standing on them", () => {
    const keepOuts = keepOutsOf("varnhold_hall");
    const { partitions, pieces, rest } = planCastleKeepOuts(keepOuts, CASTLE_INTERIOR, SIZE);
    expect(partitions).toEqual(keepOuts.filter((k) => k.dressing === "wall"));
    expect(rest).toEqual([]);
    // 8 pillars, the high table, two long tables and the dais; the plain rooms' few pieces, the kitchens'
    // bench and map table, barracks B's rack and bed, the entry landing's bench and the north corridor's
    // armour stand (§Change: Owner review 2026-12-06, OR8): one piece each
    expect(pieces).toHaveLength(18);
  });

  it("should stand each pillar as a column on its middle, tall enough to fade over a player", () => {
    const pillar: KeepOut = { x: 780, y: 900, width: 40, height: 40, dressing: "pillar" };
    const [column] = planCastleKeepOuts([pillar], CASTLE_INTERIOR, SIZE).pieces;
    expect(column).toMatchObject({ sheet: CASTLE_INTERIOR.furniture.pillar.sheet, at: { x: 800, y: 920 }, tall: true });
  });

  it("should turn a table or a bookcase the way its rect runs", () => {
    const along: KeepOut = { x: 840, y: 1100, width: 240, height: 60, dressing: "long_table" };
    const across: KeepOut = { x: 840, y: 1100, width: 60, height: 240, dressing: "long_table" };
    const shelf: KeepOut = { x: 520, y: 440, width: 200, height: 40, dressing: "bookcase" };
    const [x, y, case_] = planCastleKeepOuts([along, across, shelf], CASTLE_INTERIOR, SIZE).pieces;
    expect([x.sheet, x.animation, x.at]).toEqual(["castle_long_table", "x", { x: 960, y: 1130 }]);
    expect([y.sheet, y.animation]).toEqual(["castle_long_table", "y"]);
    expect([case_.sheet, case_.animation, case_.tall]).toEqual(["castle_bookcase", "x", true]);
  });

  it("should stand a plain room's reused pieces (OR8): a bench turned the way it runs, a weapon rack bare on its wall, the rest as baked", () => {
    const keepOuts: KeepOut[] = [
      { x: 160, y: 140, width: 120, height: 20, dressing: "bench" },
      { x: 40, y: 1080, width: 20, height: 120, dressing: "bench" },
      { x: 20, y: 1500, width: 20, height: 90, dressing: "weapon_rack" },
      { x: 400, y: 1300, width: 90, height: 20, dressing: "weapon_rack" },
      { x: 80, y: 1640, width: 64, height: 96, dressing: "bed" },
      { x: 300, y: 300, width: 24, height: 40, dressing: "cradle" },
      { x: 1440, y: 360, width: 96, height: 56, dressing: "map_table" },
      { x: 1860, y: 690, width: 40, height: 40, dressing: "armour_stand" },
    ];
    const { pieces, rest } = planCastleKeepOuts(keepOuts, CASTLE_INTERIOR, SIZE);
    expect(rest).toEqual([]);
    expect(pieces.map((p) => [p.sheet, p.animation])).toEqual([
      ["castle_bench", "x"],
      ["castle_bench", "y"],
      ["castle_weapon_rack", "y_bare"],
      ["castle_weapon_rack", "x_bare"],
      ["castle_bed", undefined],
      ["castle_cradle", undefined],
      ["castle_map_table", undefined],
      ["castle_armour_stand", undefined],
    ]);
    expect(pieces[4].at).toEqual({ x: 112, y: 1688 });
  });

  it("should face the keep's throne north from its south wall, to the great doors, and one in the north half south", () => {
    const south: KeepOut = { x: 1160, y: 1680, width: 80, height: 60, dressing: "throne" };
    const north: KeepOut = { x: 1160, y: 100, width: 80, height: 60, dressing: "throne" };
    const [n, s] = planCastleKeepOuts([south, north], CASTLE_INTERIOR, SIZE).pieces;
    expect([n.sheet, n.animation]).toEqual(["castle_throne", "n"]);
    expect(s.animation).toBe("s");
  });

  // review note (I-CASTLE-CONTENT): the chapel altar is the lore object's; the dais rect draws only its dais
  it("should lay the altar dais flat as the dais alone, so the lore object's altar is the only altar drawn", () => {
    const dais: KeepOut = { x: 2280, y: 1000, width: 60, height: 160, dressing: "altar_dais" };
    const [piece] = planCastleKeepOuts([dais], CASTLE_INTERIOR, SIZE).pieces;
    expect(piece).toMatchObject({ sheet: "dais", at: { x: 2310, y: 1080 }, flat: true, tall: false });
    expect(Object.values(CASTLE_INTERIOR.furniture).map((f) => f.sheet)).not.toContain("castle_altar");
  });

  it("should hand back a keep-out of no kind, or one it does not know, for the interior's own dressing", () => {
    const bare: KeepOut = { x: 0, y: 0, width: 120, height: 120 };
    const odd: KeepOut = { x: 200, y: 0, width: 120, height: 120, dressing: "water" };
    const { pieces, rest } = planCastleKeepOuts([bare, odd], CASTLE_INTERIOR, SIZE);
    expect(pieces).toEqual([]);
    expect(rest).toEqual([bare, odd]);
  });
});

describe("planCastleFurnishings: the golden's slots (FS-94CK3 §J R55)", () => {
  const plan = (field: (typeof CASTLE_FLOORS)[number]) => {
    const { partitions } = planCastleKeepOuts(keepOutsOf(field), CASTLE_INTERIOR, SIZE);
    return planCastleFurnishings(CASTLE_FURNISHINGS[field], CASTLE_INTERIOR, partitions, SIZE);
  };

  it("should stand one piece on each slot's own point, never blocking: no slot is a rect", () => {
    for (const floor of CASTLE_FLOORS) {
      const pieces = plan(floor);
      expect(pieces.map((p) => p.at), floor).toEqual(CASTLE_FURNISHINGS[floor].map((f) => f.at));
    }
  });

  it("should hang a wall piece on the face of the wall it stands by: a north wall's south face, a west wall's east face", () => {
    const hall = plan("varnhold_hall");
    const at = (x: number, y: number) => hall.find((p) => p.at.x === x && p.at.y === y)!;
    // the great hall's banners under its north wall (y 760)
    expect([at(760, 800), at(1640, 800)].map((p) => [p.sheet, p.animation])).toEqual([
      ["castle_wall_banner", "s"],
      ["castle_wall_banner", "s"],
    ]);
    // the rug and the chapel's candle stands
    expect(at(1200, 1280)).toMatchObject({ sheet: "rug", flat: true });
    expect([at(2240, 960), at(2240, 1200)].map((p) => p.sheet)).toEqual(["candelabra", "candelabra"]);
    // barracks B's lantern on the west bound, lit on its east face
    expect(at(40, 1440)).toMatchObject({ sheet: "lantern", animation: "wall_e" });
    // a west-wall slot faces east
    const west = planCastleFurnishings([{ kind: "portrait", at: { x: 40, y: 900 } }], CASTLE_INTERIOR, [], SIZE);
    expect(west[0].animation).toBe("e");
    const keep = plan("varnhold_keep");
    expect(keep.filter((p) => p.sheet === "castle_window").map((p) => p.animation)).toEqual(["s", "s"]);
    expect(plan("varnhold_galleries").find((p) => p.sheet === "castle_weapon_rack")).toMatchObject({ animation: "x_full" });
  });

  it("should name the partition point a hung piece hangs on, and none by a bound or for a standing piece", () => {
    const hall = plan("varnhold_hall");
    const at = (x: number, y: number) => hall.find((p) => p.at.x === x && p.at.y === y)!;
    // the great hall's banner under the north corridor's south wall, the line y 760
    expect(at(760, 800).wall).toEqual({ x: 760, y: 760 });
    // the entry landing's banners under the great hall's south wall, y 1480
    expect(at(1080, 1520).wall).toEqual({ x: 1080, y: 1480 });
    // the kitchens' lantern on the north bound, and the rug on the floor
    expect(at(1040, 40).wall).toBeUndefined();
    expect(at(1200, 1280).wall).toBeUndefined();
  });

  it("should skip a slot of a kind it does not know", () => {
    expect(planCastleFurnishings([{ kind: "harpsichord", at: { x: 100, y: 100 } }], CASTLE_INTERIOR, [], SIZE)).toEqual([]);
  });
});

describe("the castle's walls round the player's cell (FS-94CK3 §Change: Owner review 2026-12-06)", () => {
  const cells = CASTLE_CELLS.varnhold_hall;
  const named = (x: number, y: number, width: number, height: number) =>
    cells.find((c) => c.x === x && c.y === y && c.width === width && c.height === height)!;
  const greatHall = named(600, 760, 1200, 720);
  const corridor = named(0, 520, 2400, 240);

  it("should mirror each floor's cells from the golden, tiling its bounds", () => {
    for (const floor of CASTLE_FLOORS) {
      expect(CASTLE_CELLS[floor], floor).toEqual(floorOf(floor).cells.map(({ x, y, w, h }) => ({ x, y, width: w, height: h })));
      expect(CASTLE_CELLS[floor].reduce((area, c) => area + c.width * c.height, 0), floor).toBe(SIZE.width * SIZE.height);
    }
    expect(greatHall).toBeDefined();
    expect(corridor).toBeDefined();
  });

  it("should find the cell a body stands in, keeping the one it came from while it stands in a doorway", () => {
    expect(castleCellAt(cells, { x: 1200, y: 1100 })).toBe(greatHall);
    // in the door gap on the line y 760, between the corridor and the hall: still where it was
    expect(castleCellAt(cells, { x: 1200, y: 765 }, corridor)).toBe(corridor);
    expect(castleCellAt(cells, { x: 1200, y: 755 }, greatHall)).toBe(greatHall);
    // a body's half-width into the hall, it is in the hall
    expect(castleCellAt(cells, { x: 1200, y: 790 }, corridor)).toBe(greatHall);
    // in no cell yet, and in a doorway with none before
    expect(castleCellAt(cells, { x: 1200, y: 760 })).toBeUndefined();
  });

  it("should cut away only the two camera-facing walls of the player's cell, and stand every other wall full height", () => {
    const rule = castleWallRule(greatHall);
    // its south wall (y 1480) and its east wall (x 1800), corners and all, are low
    for (const at of [
      { x: 1000, y: 1480 },
      { x: 600, y: 1480 },
      { x: 1800, y: 1480 },
      { x: 1800, y: 1000 },
      { x: 1800, y: 760 },
    ])
      expect(rule.height(at), JSON.stringify(at)).toBe("front");
    // its north and west walls face the camera from inside: full height; so is every other room's wall
    for (const at of [
      { x: 1000, y: 760 },
      { x: 600, y: 1000 },
      { x: 300, y: 1280 },
      { x: 2100, y: 1400 },
      // the line runs on past the hall's corner, into the store's and the vestry's walls
      { x: 1800, y: 1600 },
      { x: 1900, y: 1480 },
    ])
      expect(rule.height(at), JSON.stringify(at)).toBe("back");
    expect(rule.lit({ x: 1000, y: 760 })).toBe(true);
  });

  it("should stand every wall full height before the player is in a cell", () => {
    const rule = castleWallRule(undefined);
    expect([{ x: 1000, y: 1480 }, { x: 1800, y: 1000 }].map((at) => rule.height(at))).toEqual(["back", "back"]);
  });

  it("should leave most of a full-height run bare, its sconces and banners the spice", () => {
    const table = CASTLE_INTERIOR.walls.back;
    const bare = table.filter(([, kind]) => kind === "plain" || kind === "pillar").at(-1)![0];
    expect(bare).toBeGreaterThanOrEqual(65);
  });
});

describe("planCastleWalls: each partition place at both heights, its decor sparse (FS-94CK3 §Change: Owner review 2026-12-06)", () => {
  const wallsOf = (field: (typeof CASTLE_FLOORS)[number]): WallState[] =>
    keepOutsOf(field)
      .filter((k) => k.dressing === "wall")
      .map((k, i) => ({ entity_id: `w${i}`, position: { x: k.x, y: k.y }, width: k.width, height: k.height, dressing: "wall" }) as WallState);
  const hungOf = (field: (typeof CASTLE_FLOORS)[number]) => {
    const { partitions } = planCastleKeepOuts(keepOutsOf(field), CASTLE_INTERIOR, SIZE);
    return planCastleFurnishings(CASTLE_FURNISHINGS[field], CASTLE_INTERIOR, partitions, SIZE).filter((p) => p.wall);
  };
  const kindOf = (sheet: string) => sheet.replace(/^tower_wall_(back|front)_/, "").replace(/_[xy]$/, "");

  it("should plan every piece and post at both heights on one point, the back face full height and the front cut away", () => {
    const plan = planCastleWalls(wallsOf("varnhold_hall"), SEED, CASTLE_INTERIOR.walls, []);
    expect(plan.pieces.length).toBeGreaterThan(0);
    expect(plan.posts.length).toBeGreaterThan(0);
    for (const slot of [...plan.pieces, ...plan.posts]) {
      expect(slot.back.at).toEqual(slot.at);
      expect(slot.front.at).toEqual(slot.at);
      expect([slot.back.height, slot.front.height]).toEqual(["back", "front"]);
    }
    expect(plan.pieces.every((p) => CASTLE_BARE_KINDS.includes(kindOf(p.front.sheet)))).toBe(true);
  });

  it("should hang a slot on the piece its wall point lies on, the stone behind it bare", () => {
    const hung = hungOf("varnhold_hall");
    const plan = planCastleWalls(wallsOf("varnhold_hall"), SEED, CASTLE_INTERIOR.walls, hung);
    expect(plan.hungOn).toHaveLength(hung.length);
    hung.forEach((h, i) => {
      const piece = plan.pieces[plan.hungOn[i]];
      expect(piece, JSON.stringify(h.at)).toBeDefined();
      expect(Math.hypot(piece.at.x - h.wall!.x, piece.at.y - h.wall!.y)).toBeLessThanOrEqual(T / 2);
      expect(kindOf(piece.back.sheet)).toBe("plain");
      expect(piece.hung).toBe(h.decor);
    });
  });

  // OR5: at most one decor piece in any three consecutive wall pieces of a run, never two alike side by
  // side, and some runs bare throughout; the hung slots counted with the sheet's own decor
  for (const floor of CASTLE_FLOORS)
    it(`should keep ${floor}'s wall decor sparse: one in any three pieces of a run, no two alike side by side, some runs bare`, () => {
      const hung = hungOf(floor);
      for (const seed of [SEED, worldSeed("field"), 1, 7, 99]) {
        const plan = planCastleWalls(wallsOf(floor), seed, CASTLE_INTERIOR.walls, hung);
        const runs = new Map<string, { i: number; like: string }[]>();
        let bare = 0;
        const byRun = new Map<string, number>();
        plan.pieces.forEach((p) => byRun.set(p.back.wallId, (byRun.get(p.back.wallId) ?? 0) + 1));
        const index = new Map<string, number>();
        for (const p of plan.pieces) {
          const i = index.get(p.back.wallId) ?? 0;
          index.set(p.back.wallId, i + 1);
          const kind = p.hung ?? kindOf(p.back.sheet);
          if (CASTLE_BARE_KINDS.includes(kind)) continue;
          const run = runs.get(p.back.wallId) ?? [];
          run.push({ i, like: decorLike(kind) });
          runs.set(p.back.wallId, run);
        }
        for (const [wallId, decor] of runs)
          for (let k = 1; k < decor.length; k++) {
            const where = `${floor} seed ${seed} run ${wallId} pieces ${decor[k - 1].i}, ${decor[k].i}`;
            expect(decor[k].i - decor[k - 1].i, where).toBeGreaterThanOrEqual(3);
            expect(decor[k].like, where).not.toBe(decor[k - 1].like);
          }
        for (const wallId of byRun.keys()) if (!runs.has(wallId)) bare++;
        expect(bare, `${floor} seed ${seed}: some runs bare throughout`).toBeGreaterThan(0);
      }
    });
});

describe("castlePassage: the grand stairs (FS-94CK3 §J R56)", () => {
  it("should draw a stair to the floor above as the stair up, and one to the floor below as the stair down", () => {
    expect(castlePassage("varnhold_hall", "varnhold_galleries", CASTLE_INTERIOR)).toBe("stairs_grand_up");
    expect(castlePassage("varnhold_galleries", "varnhold_hall", CASTLE_INTERIOR)).toBe("stairs_grand_down");
    expect(castlePassage("varnhold_galleries", "varnhold_quarters", CASTLE_INTERIOR)).toBe("stairs_grand_up");
    expect(castlePassage("varnhold_keep", "varnhold_quarters", CASTLE_INTERIOR)).toBe("stairs_grand_down");
  });

  it("should leave the great hall's door out to the Barrens to the door", () => {
    expect(castlePassage("varnhold_hall", "greywold_barrens", CASTLE_INTERIOR)).toBeUndefined();
    expect(castlePassage("dev_cellar_1", "dev_cellar_2", CASTLE_INTERIOR)).toBeUndefined();
  });

  it("should draw every golden stair gate on a castle floor as a grand stair, and only F1's door as no stair", () => {
    for (const floor of CASTLE_FLOORS)
      for (const gate of floorOf(floor).gates)
        expect(castlePassage(floor, gate.destination, CASTLE_INTERIOR) === undefined, `${floor} → ${gate.destination}`).toBe(
          gate.destination === "greywold_barrens",
        );
  });
});

describe("planRoomFloors: each floor's rooms (FS-94CK3 §J R54)", () => {
  it("should lay one tile of the room's sheet on every tile of its rect, and none outside it", () => {
    const room = { rect: { x: 0, y: 760, width: 600, height: 520 }, sheet: "ground_planks" };
    const tiles = planRoomFloors([room], SEED);
    expect(tiles).toHaveLength(Math.ceil(600 / T) * Math.ceil(520 / T));
    expect(tiles.every((t) => t.sheet === "ground_planks" && t.animation === "variants" && inside(t.at, room.rect))).toBe(true);
    expect(planRoomFloors([room], SEED)).toEqual(tiles);
  });

  it("should give F1's barracks planks, F2's library dressed stone, F3's bedchamber planks and F4 none", () => {
    const sheets = (floor: (typeof CASTLE_FLOORS)[number]) => CASTLE_INTERIOR.rooms[floor].map((r) => r.sheet);
    expect(sheets("varnhold_hall")).toEqual(["ground_planks", "ground_planks"]);
    expect(sheets("varnhold_galleries")).toEqual(["ground_dressed"]);
    expect(sheets("varnhold_quarters")).toEqual(["ground_planks"]);
    expect(sheets("varnhold_keep")).toEqual([]);
    for (const floor of CASTLE_FLOORS)
      for (const { rect } of CASTLE_INTERIOR.rooms[floor])
        expect(rect.x + rect.width <= SIZE.width && rect.y + rect.height <= SIZE.height, floor).toBe(true);
  });
});
