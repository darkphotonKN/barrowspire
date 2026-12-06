import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORLD_PX_PER_TILE, type Point, type Rect } from "@/render/iso/projection";
import golden from "./varnhold.golden.json";
import {
  CASTLE_FLOORS,
  CASTLE_FURNISHINGS,
  CASTLE_HALLS,
  CASTLE_INTERIOR,
  castlePassage,
  planCastleFurnishings,
  planCastleKeepOuts,
  planRoomFloors,
} from "./castleDressing";
import type { KeepOut } from "./fieldDressing";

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
    expect(CASTLE_FURNISHINGS.varnhold_hall.map((f) => f.kind)).toEqual(["banner", "banner", "rug", "candle_stand", "candle_stand"]);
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
              ? ["x", "y"]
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
    // 8 pillars, the high table, two long tables and the dais: one piece each
    expect(pieces).toHaveLength(12);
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
    // the great hall's banners under its north wall (y 760)
    expect(hall.slice(0, 2).map((p) => [p.sheet, p.animation])).toEqual([
      ["castle_wall_banner", "s"],
      ["castle_wall_banner", "s"],
    ]);
    // the rug and the chapel's candle stands
    expect(hall[2]).toMatchObject({ sheet: "rug", flat: true });
    expect(hall.slice(3).map((p) => p.sheet)).toEqual(["candelabra", "candelabra"]);
    // a west-wall slot faces east
    const west = planCastleFurnishings([{ kind: "portrait", at: { x: 40, y: 900 } }], CASTLE_INTERIOR, [], SIZE);
    expect(west[0].animation).toBe("e");
    const keep = plan("varnhold_keep");
    expect(keep.filter((p) => p.sheet === "castle_window").map((p) => p.animation)).toEqual(["s", "s"]);
    expect(plan("varnhold_galleries")[0]).toMatchObject({ sheet: "castle_weapon_rack", animation: "x_full" });
  });

  it("should skip a slot of a kind it does not know", () => {
    expect(planCastleFurnishings([{ kind: "harpsichord", at: { x: 100, y: 100 } }], CASTLE_INTERIOR, [], SIZE)).toEqual([]);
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
