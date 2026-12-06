import { describe, expect, it } from "vitest";
import { TILE_WIDTH, WORLD_PX_PER_TILE } from "@/render/iso";
import type { WallState } from "@/types/gameState";
import { EAST_DOOR_WALLS } from "./eastDoor.fixture";
import { housesFrom } from "./houses";
import { BAKE } from "./bake";
import {
  CHAPEL_WALLS,
  INTERIOR_PARTITION,
  MASONRY_WALLS,
  TIMBER_WALLS,
  TOMB_WALLS,
  cutExterior,
  cutWall,
  heightOf,
  planEdgeWalls,
  planWalls,
  sideOf,
  thicknessPx,
  type EdgeLine,
  trimCrop,
  unlitSheets,
} from "./walls";

const T = WORLD_PX_PER_TILE;

const wall = (
  x: number,
  y: number,
  width: number,
  height: number,
  house_id?: string,
): WallState => ({
  entity_id: `${house_id}:${x},${y},${width},${height}`,
  house_id,
  position: { x, y },
  width,
  height,
});

/** AddBuilding's run house: 300×200, walls 20 thick, an 80-wide door gap in the south wall. */
const runHouse = (bx: number, by: number) => [
  wall(bx, by, 300, 20, "h"),
  wall(bx, by, 20, 200, "h"),
  wall(bx + 280, by, 20, 200, "h"),
  wall(bx, by + 180, 110, 20, "h"),
  wall(bx + 190, by + 180, 110, 20, "h"),
];

describe("sideOf / heightOf", () => {
  const walls = runHouse(100, 60);
  const [house] = housesFrom(walls);

  it("should name the side of the house each wall stands on", () => {
    expect(walls.map((w) => sideOf(w, house))).toEqual([
      "north",
      "west",
      "east",
      "south",
      "south",
    ]);
  });

  it("should stand north and west sides full height and cut away south and east", () => {
    expect(heightOf("north")).toBe("back");
    expect(heightOf("west")).toBe("back");
    expect(heightOf("south")).toBe("front");
    expect(heightOf("east")).toBe("front");
    // a wall that belongs to no house has no front to cut away
    expect(heightOf(undefined)).toBe("back");
  });
});

describe("cutWall", () => {
  it("should cut a 5.5-tile wall into 5 full pieces and 1 trimmed piece", () => {
    const pieces = cutWall(wall(0, 0, 5.5 * T, 20), "back", 3);
    expect(pieces).toHaveLength(6);
    expect(pieces.slice(0, 5).every((p) => p.keep === 1)).toBe(true);
    expect(pieces[5].keep).toBeCloseTo(0.5);
    // one tile apart along the wall's centreline; the trimmed piece stands where a full one would
    expect(pieces.map((p) => p.at)).toEqual(
      [0.5, 1.5, 2.5, 3.5, 4.5, 5.5].map((k) => ({ x: k * T, y: 10 })),
    );
  });

  it("should take the wall's height and axis in the sheet name", () => {
    const back = cutWall(wall(0, 0, 3 * T, 20), "back", 1);
    const front = cutWall(wall(0, 0, 20, 3 * T), "front", 1);
    expect(
      back.every((p) =>
        /^wall_back_(plain|brace|window|torch)_x$/.test(p.sheet),
      ),
    ).toBe(true);
    expect(
      front.every((p) =>
        /^wall_front_(plain|brace|window|torch)_y$/.test(p.sheet),
      ),
    ).toBe(true);
    expect(front.map((p) => p.at)).toEqual(
      [0.5, 1.5, 2.5].map((k) => ({ x: 10, y: k * T })),
    );
  });

  it("should keep a trimmed piece plain, so a cut never slices a window or a torch", () => {
    for (let seed = 0; seed < 40; seed++) {
      const last = cutWall(wall(0, 0, 2.3 * T, 20), "back", seed).at(-1)!;
      expect(last.sheet).toBe("wall_back_plain_x");
    }
  });

  it("should pick the same variants for the same wall on every client", () => {
    const a = cutWall(wall(120, 40, 12 * T, 20), "back", 9);
    const b = cutWall(wall(120, 40, 12 * T, 20), "back", 9);
    expect(a).toEqual(b);
    expect(new Set(a.map((p) => p.sheet)).size).toBeGreaterThan(1);
  });

  it("should leave a wall shorter than a tile as one trimmed piece", () => {
    const [piece, ...rest] = cutWall(wall(0, 0, 25, 20), "front", 1);
    expect(rest).toEqual([]);
    expect(piece.keep).toBeCloseTo(25 / T);
  });

  it("should sort each piece by the back corner of its footprint", () => {
    const pieces = cutWall(wall(100, 60, 3 * T, 20), "back", 1);
    expect(pieces.map((p) => p.depthAt)).toEqual([
      { x: 100, y: 60 },
      { x: 140, y: 60 },
      { x: 180, y: 60 },
    ]);
  });
});

describe("planWalls", () => {
  it("should post every corner and door jamb once, as tall as the tallest wall it joins", () => {
    const { posts } = planWalls(runHouse(100, 60), 1);
    const at = (x: number, y: number) =>
      posts.find((p) => p.at.x === x && p.at.y === y)?.sheet;
    expect(posts).toHaveLength(6);
    expect(at(110, 70)).toBe("post_back"); // NW: north + west
    expect(at(390, 70)).toBe("post_back"); // NE: north (back) meets east (front)
    expect(at(110, 250)).toBe("post_back"); // SW: west (back) meets south (front)
    expect(at(390, 250)).toBe("post_front"); // SE: east + south, both cut away
    expect(at(200, 250)).toBe("post_front"); // door jambs
    expect(at(300, 250)).toBe("post_front");
  });

  it("should name the server wall every piece and post belongs to, so they go with it", () => {
    const walls = runHouse(100, 60);
    const ids = new Set(walls.map((w) => w.entity_id));
    const { pieces, posts } = planWalls(walls, 1);
    expect([...pieces, ...posts].every((p) => ids.has(p.wallId))).toBe(true);
    // the north wall's pieces are its own
    const north = walls[0].entity_id;
    expect(
      pieces.filter((p) => p.wallId === north).every((p) => p.at.y === 70),
    ).toBe(true);
  });

  it("should stand the north and west walls full height and the south and east low", () => {
    const { pieces } = planWalls(runHouse(100, 60), 1);
    const heights = (pred: (x: number, y: number) => boolean) =>
      new Set(
        pieces
          .filter((p) => pred(p.at.x, p.at.y))
          .map((p) => p.sheet.split("_")[1]),
      );
    expect(heights((_, y) => y === 70)).toEqual(new Set(["back"])); // north
    expect(heights((x, y) => x === 110 && y > 70)).toEqual(new Set(["back"])); // west
    expect(heights((x, y) => x === 390 && y > 70)).toEqual(new Set(["front"])); // east
    expect(heights((_, y) => y === 250)).toEqual(new Set(["front"])); // south
  });
});

describe("planWalls with the door in the east wall (FS-R4MYX §B R9)", () => {
  it.each([
    ["timber", TIMBER_WALLS, ""],
    ["masonry", MASONRY_WALLS, "tower_"],
  ])("should post every corner and both jambs once, the east side's posts low (%s)", (_, sheets, prefix) => {
    const { posts } = planWalls(EAST_DOOR_WALLS, 1, sheets);
    const at = (x: number, y: number) => posts.filter((p) => p.at.x === x && p.at.y === y).map((p) => p.sheet);
    expect(posts).toHaveLength(6);
    expect(at(670, 1050)).toEqual([`${prefix}post_back`]); // NW
    expect(at(1130, 1050)).toEqual([`${prefix}post_back`]); // NE: north (back) meets east (front)
    expect(at(670, 1370)).toEqual([`${prefix}post_back`]); // SW: west (back) meets south (front)
    expect(at(1130, 1370)).toEqual([`${prefix}post_front`]); // SE: east + south, both cut away
    expect(at(1130, 1160)).toEqual([`${prefix}post_front`]); // the door's north jamb
    expect(at(1130, 1260)).toEqual([`${prefix}post_front`]); // its south jamb
  });

  it("should cut both east segments into low y pieces on the wall's centreline, none reaching into the gap", () => {
    const { pieces } = planWalls(EAST_DOOR_WALLS, 1, MASONRY_WALLS);
    const east = pieces.filter((p) => p.at.x === 1130);
    expect(east.length).toBeGreaterThan(0);
    for (const p of east) {
      expect(p.axis).toBe("y");
      expect(p.sheet).toMatch(/^tower_wall_front_(plain|pillar)_y$/);
    }
    // 130 px a segment: three whole tiles and a quarter, the quarter at the segment's far end, so
    // the north segment's last piece stops at the gap and the south segment's first starts there
    const [north, south] = [EAST_DOOR_WALLS[3], EAST_DOOR_WALLS[4]].map((w) => east.filter((p) => p.wallId === w.entity_id));
    expect(north.map((p) => p.keep)).toEqual([1, 1, 1, 0.25]);
    expect(north.at(-1)!.at.y - T / 2 + 0.25 * T).toBeCloseTo(1170);
    expect(south.map((p) => p.keep)).toEqual([1, 1, 1, 0.25]);
    expect(south[0].at.y - T / 2).toBe(1250);
  });
});

describe("planWalls with masonry sheets (FS-8RBQY §B.2)", () => {
  /** The server's three rooms (small, medium, large), walls 20 thick, door gap in the south. */
  const room = (bx: number, by: number, bw: number, bh: number, id: string) => {
    const gap = (bw - 80) / 2;
    return [
      wall(bx, by, bw, 20, id),
      wall(bx, by, 20, bh, id),
      wall(bx + bw - 20, by, 20, bh, id),
      wall(bx, by + bh - 20, gap, 20, id),
      wall(bx + gap + 80, by + bh - 20, gap, 20, id),
    ];
  };
  const floor = [
    ...room(80, 60, 300, 200, "small"),
    ...room(500, 80, 400, 300, "medium"),
    ...room(860, 480, 500, 400, "large"),
  ];
  const timber = planWalls(floor, 5);
  const masonry = planWalls(floor, 5, MASONRY_WALLS);

  it("should cut the same pieces in the same places, with the same cut-away, as the timber walls", () => {
    const shape = (p: {
      at: unknown;
      keep?: number;
      depthAt?: unknown;
      height: string;
    }) => [p.at, p.keep, p.depthAt, p.height];
    expect(masonry.pieces.map(shape)).toEqual(timber.pieces.map(shape));
    expect(masonry.posts.map(shape)).toEqual(timber.posts.map(shape));
  });

  it("should draw back pieces only as plain, pillar, sconce, banner or cobweb masonry", () => {
    const back = masonry.pieces.filter((p) => p.height === "back");
    expect(back.length).toBeGreaterThan(0);
    for (const p of back)
      expect(p.sheet).toMatch(
        /^tower_wall_back_(plain|pillar|sconce|banner|cobweb)_[xy]$/,
      );
    // every kind turns up somewhere on a floor of three rooms
    expect(new Set(back.map((p) => p.sheet.split("_")[3]))).toEqual(
      new Set(["plain", "pillar", "sconce", "banner", "cobweb"]),
    );
  });

  it("should draw front pieces only as plain or pillar masonry: no window indoors", () => {
    const front = masonry.pieces.filter((p) => p.height === "front");
    expect(front.length).toBeGreaterThan(0);
    for (const p of front)
      expect(p.sheet).toMatch(/^tower_wall_front_(plain|pillar)_[xy]$/);
  });

  it("should post corners and jambs with masonry piers", () => {
    expect(new Set(masonry.posts.map((p) => p.sheet))).toEqual(
      new Set(["tower_post_back", "tower_post_front"]),
    );
  });

  it("should keep a trimmed masonry piece plain", () => {
    for (let seed = 0; seed < 40; seed++)
      expect(
        cutWall(wall(0, 0, 2.3 * T, 20), "back", seed, MASONRY_WALLS).at(-1)!
          .sheet,
      ).toBe("tower_wall_back_plain_x");
  });

  it("should leave the timber walls exactly as they were when no sheets are named", () => {
    expect(planWalls(floor, 5, TIMBER_WALLS)).toEqual(timber);
    for (const p of timber.pieces)
      expect(p.sheet).toMatch(
        /^wall_(back|front)_(plain|brace|window|torch)_[xy]$/,
      );
  });
});

describe("cutExterior (FS-9PN7X §B.2, §F.2)", () => {
  const walls = [wall(0, 0, 5.5 * T, 20, "h"), wall(0, 0, 20, 3 * T, "h")];

  it("should stand every exterior piece on its cut-away piece's footprint, full height", () => {
    for (const sheets of [TIMBER_WALLS, MASONRY_WALLS])
      for (const w of walls) {
        const front = cutWall(w, "front", 7, sheets);
        const outside = cutExterior(w, 7, sheets);
        const shape = (p: (typeof front)[number]) => [p.wallId, p.axis, p.at, p.depthAt, p.keep];
        expect(outside.map(shape)).toEqual(front.map(shape));
        expect(outside.every((p) => p.height === "back")).toBe(true);
      }
  });

  it("should name timber exterior pieces plain, brace or window, never a torch", () => {
    const pieces = Array.from({ length: 30 }, (_, seed) => cutExterior(walls[0], seed)).flat();
    for (const p of pieces) expect(p.sheet).toMatch(/^wall_exterior_(plain|brace|window)_x$/);
    expect(new Set(pieces.map((p) => p.sheet))).toEqual(
      new Set(["wall_exterior_plain_x", "wall_exterior_brace_x", "wall_exterior_window_x"]),
    );
  });

  it("should name masonry exterior pieces plain or pillar", () => {
    const pieces = Array.from({ length: 30 }, (_, seed) =>
      cutExterior(walls[1], seed, MASONRY_WALLS),
    ).flat();
    for (const p of pieces) expect(p.sheet).toMatch(/^tower_wall_exterior_(plain|pillar)_y$/);
    expect(new Set(pieces.map((p) => p.sheet.split("_")[3]))).toEqual(new Set(["plain", "pillar"]));
  });

  it("should keep a trimmed exterior piece plain", () => {
    for (let seed = 0; seed < 40; seed++)
      expect(cutExterior(walls[0], seed).at(-1)!.sheet).toBe("wall_exterior_plain_x");
  });
});

describe("a building type's other sheets (FS-9PN7X §F.3, §F.4)", () => {
  it("should name a stone cap for masonry only, and no dark opening for either (amended 2026-11-03)", () => {
    expect(MASONRY_WALLS.cap).toBe("tower_cap");
    // entrances show a door, not a dark opening: no type names an opening sheet
    expect("opening" in TIMBER_WALLS).toBe(false);
    expect("opening" in MASONRY_WALLS).toBe(false);
    // timber buildings keep their roof
    expect(TIMBER_WALLS.cap).toBeUndefined();
  });
});

describe("trimCrop", () => {
  const frame = { width: 136, anchorX: 0.25 };
  const origin = 136 * 0.25;

  it("should keep a whole piece whole", () => {
    expect(trimCrop("x", 1, frame)).toEqual({ x: 0, width: 136 });
  });

  it("should cut an x-axis piece on the screen column where its kept length ends", () => {
    // world +x runs screen-right: half a tile kept ends at the origin
    expect(trimCrop("x", 0.5, frame)).toEqual({ x: 0, width: origin });
    expect(trimCrop("x", 0.25, frame).width).toBeCloseTo(
      origin - TILE_WIDTH / 8,
    );
  });

  it("should cut a y-axis piece from the other side, since world +y runs screen-left", () => {
    const crop = trimCrop("y", 0.25, frame);
    expect(crop.x).toBeCloseTo(origin + TILE_WIDTH / 8);
    expect(crop.x + crop.width).toBe(136);
  });
});

describe("planWalls by a piece rule (a dungeon floor, FS-KE075 §H.46–§H.47)", () => {
  // a rule that keeps everything west of x = 200 low, and lets a light stand only north of y = 100
  const rule = {
    height: (at: { x: number }) => (at.x < 200 ? ("front" as const) : ("back" as const)),
    lit: (at: { y: number }) => at.y < 100,
  };

  it("should give each piece the rule's height where it stands, so one wall can be both", () => {
    const { pieces } = planWalls([wall(0, 0, 400, 80)], 7, MASONRY_WALLS, { rule: rule });
    for (const p of pieces) {
      expect(p.height).toBe(p.at.x < 200 ? "front" : "back");
      expect(p.sheet.startsWith(`tower_wall_${p.height}_`)).toBe(true);
    }
    expect(new Set(pieces.map((p) => p.height))).toEqual(new Set(["front", "back"]));
  });

  it("should post each end at the rule's height there", () => {
    const { posts } = planWalls([wall(0, 0, 400, 80)], 7, MASONRY_WALLS, { rule: rule });
    expect(posts.map((p) => [p.at.x, p.sheet])).toEqual([
      [40, "tower_post_front"],
      [360, "tower_post_back"],
    ]);
  });

  it("should draw no lit kind where the rule lets no light stand: a sconce there is plain", () => {
    // a long back wall at y = 400: no light may stand there
    const dark = planWalls([wall(200, 400, 4000, 80)], 7, MASONRY_WALLS, { rule: rule }).pieces;
    expect(dark.some((p) => p.sheet.includes("sconce"))).toBe(false);
    // the same wall north of y = 100 keeps today's share of sconces
    const lit = planWalls([wall(200, 0, 4000, 80)], 7, MASONRY_WALLS, { rule: rule }).pieces;
    expect(lit.some((p) => p.sheet.includes("sconce"))).toBe(true);
  });

  it("should name every lit kind of both materials, so none slips past the rule", () => {
    expect(MASONRY_WALLS.lit).toEqual(["sconce"]);
    expect(TIMBER_WALLS.lit).toEqual(["torch", "window"]);
  });
});

describe("CHAPEL_WALLS, the chapel's own material (FS-R4MYX R23, R42)", () => {
  const kinds = (table: readonly (readonly [number, string])[]) => table.map(([, kind]) => kind);

  it("should name every piece and post `chapel_`, as thick as the masonry", () => {
    expect(CHAPEL_WALLS.prefix).toBe("chapel_");
    expect(CHAPEL_WALLS.thickness).toBe(BAKE.WALL_FOOT.masonry);
    expect(thicknessPx(CHAPEL_WALLS)).toBe(thicknessPx(MASONRY_WALLS));
  });

  it("should be plain or pillar inside and plain, lancet or buttress on the outward face, each table closing at 100", () => {
    expect(kinds(CHAPEL_WALLS.back)).toEqual(["plain", "pillar"]);
    expect(kinds(CHAPEL_WALLS.front)).toEqual(["plain", "pillar"]);
    expect(kinds(CHAPEL_WALLS.outward)).toEqual(["plain", "lancet", "buttress"]);
    for (const table of [CHAPEL_WALLS.back, CHAPEL_WALLS.front, CHAPEL_WALLS.outward]) {
      const shares = table.map(([share]) => share);
      expect(shares.at(-1)).toBe(100);
      expect([...shares].sort((a, b) => a - b)).toEqual(shares);
    }
  });

  it("should carry no lit kind and no stone cap: the candelabra are its only light, and it wears a roof", () => {
    expect(CHAPEL_WALLS.lit ?? []).toEqual([]);
    expect(CHAPEL_WALLS.cap).toBeUndefined();
  });

  it("should cut an east-door building in the chapel's sheets, every kind turning up on its outward face", () => {
    const { pieces, posts } = planWalls(EAST_DOOR_WALLS, 1, CHAPEL_WALLS);
    for (const p of pieces) expect(p.sheet).toMatch(/^chapel_wall_(back|front)_(plain|pillar)_[xy]$/);
    for (const p of posts) expect(p.sheet).toMatch(/^chapel_post_(back|front)$/);
    const long = wall(0, 0, 40 * T, 20, "c");
    const outward = new Set(cutExterior(long, 1, CHAPEL_WALLS).map((p) => p.sheet));
    expect(outward).toEqual(new Set(["chapel_wall_exterior_plain_x", "chapel_wall_exterior_lancet_x", "chapel_wall_exterior_buttress_x"]));
  });
});

describe("fixed kinds (FS-R4MYX §Change: the chapel's windows match inside and out, W1)", () => {
  // 5.5 tiles along x from 0: pieces at 20, 60, 100, 140, 180 and a trimmed one at 220
  const w = wall(0, 0, 5.5 * T, 20, "c");
  const fixed = { at: { 60: "lancet", 100: "buttress", 220: "lancet" }, rest: [[100, "plain"]] as const };

  it("should give a piece its named kind where it stands, and hash the rest from the face's own table", () => {
    const kinds = cutExterior(w, 7, CHAPEL_WALLS, fixed).map((p) => p.sheet);
    expect(kinds).toEqual([
      "chapel_wall_exterior_plain_x",
      "chapel_wall_exterior_lancet_x",
      "chapel_wall_exterior_buttress_x",
      "chapel_wall_exterior_plain_x",
      "chapel_wall_exterior_plain_x",
      // trimmed: plain, whatever is named for it
      "chapel_wall_exterior_plain_x",
    ]);
  });

  it("should keep every piece's variant frame, place and trim as hashed without fixed kinds", () => {
    const shape = (p: { index: number; at: unknown; keep: number; depthAt: unknown }) => [p.index, p.at, p.keep, p.depthAt];
    expect(cutWall(w, "back", 7, CHAPEL_WALLS, fixed).map(shape)).toEqual(cutWall(w, "back", 7, CHAPEL_WALLS).map(shape));
  });

  it("should hash the unnamed pieces from the material's table when the face names no table of its own", () => {
    const named = cutWall(w, "back", 7, CHAPEL_WALLS, { at: { 60: "lancet" } });
    const hashed = cutWall(w, "back", 7, CHAPEL_WALLS);
    expect(named[1].sheet).toBe("chapel_wall_back_lancet_x");
    expect(named.filter((_, i) => i !== 1).map((p) => p.sheet)).toEqual(hashed.filter((_, i) => i !== 1).map((p) => p.sheet));
  });

  it("should leave planWalls as it was with no fixed kinds", () => {
    expect(planWalls(EAST_DOOR_WALLS, 1, CHAPEL_WALLS, { fixed: undefined })).toEqual(planWalls(EAST_DOOR_WALLS, 1, CHAPEL_WALLS));
  });

  it("should read the fixed kinds by face and house side: the north wall's full-height inner face", () => {
    const [house] = housesFrom(EAST_DOOR_WALLS);
    const { pieces } = planWalls(EAST_DOOR_WALLS, 1, CHAPEL_WALLS, { fixed: { back: { north: { at: { [house.x + 60]: "lancet" } } } } });
    const lancets = pieces.filter((p) => p.sheet.includes("_lancet_"));
    expect(lancets.map((p) => [p.sheet, p.at])).toEqual([["chapel_wall_back_lancet_x", { x: house.x + 60, y: house.y + 10 }]]);
  });

  it("should refuse a piece rule and fixed kinds together: the rule replaces the house sides the kinds are read by", () => {
    expect(() => planWalls(EAST_DOOR_WALLS, 1, CHAPEL_WALLS, { rule: INTERIOR_PARTITION, fixed: {} })).toThrow(/rule and fixed kinds/);
  });
});

describe("unlitSheets (the Inn's walls: lit only by its hearth, candelabra and lanterns)", () => {
  const unlit = unlitSheets(TIMBER_WALLS);

  it("should turn every lit kind to the plain kind, keeping each other kind's share", () => {
    expect(unlit.back).toEqual([
      [55, "plain"],
      [78, "brace"],
      [90, "plain"],
      [100, "plain"],
    ]);
    expect(unlit.front).toEqual(unlit.back);
    expect(unlit.lit).toEqual([]);
  });

  it("should leave the outward face and the prefix as they were: the exterior is the same building", () => {
    expect(unlit.outward).toEqual(TIMBER_WALLS.outward);
    expect(unlit.prefix).toBe(TIMBER_WALLS.prefix);
  });

  it("should plan a house with no torch and no window piece", () => {
    const sheets = planWalls(runHouse(0, 0), 7, unlit).pieces.map((p) => p.sheet);
    expect(sheets.length).toBeGreaterThan(0);
    expect(sheets.filter((s) => /torch|window/.test(s))).toEqual([]);
    // the same house in timber has some, so the swap is what took them
    expect(planWalls(runHouse(0, 0), 7).pieces.some((p) => /torch|window/.test(p.sheet))).toBe(true);
  });
});

describe("INTERIOR_PARTITION (the Inn's partition, drawn as interior masonry)", () => {
  // the Inn's partition inside the room, either side of its door gap
  const partition = [wall(505, 70, 20, 160, "inn"), wall(505, 310, 20, 160, "inn")];

  it("should cut it low, in masonry, with no sconce: the camera sees over it into both rooms", () => {
    const { pieces, posts } = planWalls(partition, 7, MASONRY_WALLS, { rule: INTERIOR_PARTITION });
    expect(pieces.length).toBeGreaterThan(0);
    for (const p of pieces) {
      expect(p.sheet).toMatch(/^tower_wall_front_(plain|pillar)_y$/);
      expect(p.height).toBe("front");
    }
    expect(posts.map((p) => p.sheet)).toEqual(Array(4).fill("tower_post_front"));
  });

  it("should post both jambs of its door gap", () => {
    const { posts } = planWalls(partition, 7, MASONRY_WALLS, { rule: INTERIOR_PARTITION });
    const ys = posts.map((p) => p.at.y).sort((a, b) => a - b);
    // each segment's ends, inset by half its thickness: the gap's jambs at 220 and 320
    expect(ys).toEqual([80, 220, 320, 460]);
  });
});

describe("planEdgeWalls: walls on their edges (a dungeon floor, FS-XK2B6 §A–§D)", () => {
  const THICK = thicknessPx(MASONRY_WALLS);
  const HALF = THICK / 2;
  /** A 3 × 3 room of 80 px cells at (80, 80): its four sides as edge runs, three cells each. */
  const run = (wallSide: EdgeLine["wallSide"], height: EdgeLine["height"] = wallSide === "north" || wallSide === "west" ? "back" : "front"): EdgeLine => {
    const line = wallSide === "north" || wallSide === "west" ? 80 : 320;
    const along = wallSide === "north" || wallSide === "south";
    return {
      wallId: `w-${wallSide}`,
      axis: along ? "x" : "y",
      from: along ? { x: 80, y: line } : { x: line, y: 80 },
      to: along ? { x: 320, y: line } : { x: line, y: 320 },
      wallSide,
      height,
      thickness: THICK,
    };
  };
  const dark = () => false;
  const piecesOf = (r: EdgeLine, lit: (run: EdgeLine, at: { x: number; y: number }) => boolean = dark) =>
    planEdgeWalls({ runs: [r], posts: [] }, 7, MASONRY_WALLS, lit).pieces;

  it("should cut a run three cells long along a room's north edge into six whole pieces, their centres half a thickness north of the edge, none beyond its two corners", () => {
    const pieces = piecesOf(run("north"));
    expect(pieces.map((p) => p.at.x)).toEqual([100, 140, 180, 220, 260, 300]);
    for (const p of pieces) {
      expect(p.at.y).toBeCloseTo(80 - HALF, 9);
      expect([p.keep, p.axis, p.height, p.wallId]).toEqual([1, "x", "back", "w-north"]);
      expect(p.sheet).toMatch(/^tower_wall_back_[a-z]+_x$/);
    }
  });

  it.each([
    ["north", "x", { x: 100, y: 80 - HALF }],
    ["south", "x", { x: 100, y: 320 + HALF }],
    ["west", "y", { x: 80 - HALF, y: 100 }],
    ["east", "y", { x: 320 + HALF, y: 100 }],
  ] as const)("should stand a piece on a region's %s edge half a thickness inside its wall cell, its face on the edge", (wallSide, axis, first) => {
    const pieces = piecesOf(run(wallSide));
    expect(pieces).toHaveLength(6);
    expect(pieces[0].axis).toBe(axis);
    expect(pieces[0].at.x).toBeCloseTo(first.x, 9);
    expect(pieces[0].at.y).toBeCloseTo(first.y, 9);
    // end to end along the edge, one tile apart
    pieces.forEach((p, k) => expect(p.at[axis]).toBe(100 + k * T));
  });

  it("should give every piece its run's height, in that height's kinds", () => {
    for (const p of piecesOf(run("south"))) {
      expect(p.height).toBe("front");
      expect(p.sheet).toMatch(/^tower_wall_front_(plain|pillar)_x$/);
    }
    // a wall on a region's north side drawn low (FS-XK2B6 §B.8, ruling E1)
    for (const p of piecesOf(run("north", "front"))) expect(p.sheet).toMatch(/^tower_wall_front_(plain|pillar)_x$/);
  });

  describe("what a piece sorts by (ADR-0074)", () => {
    const key = (p: { x: number; y: number }) => p.x + p.y;

    it.each([
      ["south", { x: 120, y: 320 + THICK }],
      ["east", { x: 320 + THICK, y: 120 }],
    ] as const)("should sort a piece on a region's %s edge by its footprint's front corner", (wallSide, corner) => {
      const [first] = piecesOf(run(wallSide));
      expect(first.depthAt.x).toBeCloseTo(corner.x, 9);
      expect(first.depthAt.y).toBeCloseTo(corner.y, 9);
    });

    it.each([
      ["north", { x: 80, y: 80 - THICK }],
      ["west", { x: 80 - THICK, y: 80 }],
    ] as const)("should sort a piece on a region's %s edge by its footprint's back corner, as a wall piece always has", (wallSide, corner) => {
      const [first] = piecesOf(run(wallSide));
      expect(first.depthAt.x).toBeCloseTo(corner.x, 9);
      expect(first.depthAt.y).toBeCloseTo(corner.y, 9);
    });

    it("should keep the back corner for a wall on a region's north side drawn low: the side decides, not the height", () => {
      expect(piecesOf(run("north", "front")).map((p) => p.depthAt)).toEqual(piecesOf(run("north")).map((p) => p.depthAt));
    });

    it.each(["north", "south", "west", "east"] as const)(
      "should sort a body pressed against a region's %s wall on its own side of every piece it stands along",
      (wallSide) => {
        const r = run(wallSide);
        const behind = wallSide === "south" || wallSide === "east";
        // a body of radius 20 against the wall's face, its centre anywhere along the run
        const into = wallSide === "north" || wallSide === "west" ? 20 : -20;
        for (const p of piecesOf(r))
          for (let d = -T / 2; d <= T / 2; d += 2) {
            const body = r.axis === "x" ? { x: p.at.x + d, y: r.from.y + into } : { x: r.from.x + into, y: p.at.y + d };
            if (behind) expect(key(body)).toBeLessThan(key(p.depthAt));
            else expect(key(body)).toBeGreaterThan(key(p.depthAt));
          }
      },
    );
  });

  describe("which pieces may carry a light", () => {
    /** A back run 100 cells long: enough pieces for every kind to turn up. */
    const long: EdgeLine = { ...run("north"), to: { x: 80 + 100 * 80, y: 80 } };

    it("should draw a lit kind only where it is let: a sconce elsewhere is plain, every other kind's share kept", () => {
      const lit = piecesOf(long, () => true);
      const unlit = piecesOf(long);
      expect(lit.some((p) => p.sheet.includes("sconce"))).toBe(true);
      expect(unlit.some((p) => p.sheet.includes("sconce"))).toBe(false);
      lit.forEach((p, i) => expect(unlit[i].sheet).toBe(p.sheet.replace("sconce", "plain")));
    });

    it("should ask of each piece by its run and the place it stands", () => {
      const asked: [EdgeLine, { x: number; y: number }][] = [];
      const pieces = piecesOf(run("west"), (r, at) => (asked.push([r, at]), false));
      expect(asked.map(([r]) => r.wallSide)).toEqual(Array(6).fill("west"));
      expect(asked.map(([, at]) => at)).toEqual(pieces.map((p) => p.at));
    });
  });

  it("should stand a post where the plan says, in the sheet of its height", () => {
    const { posts } = planEdgeWalls(
      {
        runs: [],
        posts: [
          { wallId: "a", at: { x: 80 - HALF, y: 80 - HALF }, height: "back" },
          { wallId: "b", at: { x: 320 + HALF, y: 320 + HALF }, height: "front" },
        ],
      },
      7,
      MASONRY_WALLS,
      dark,
    );
    expect(posts).toEqual([
      { wallId: "a", sheet: "tower_post_back", height: "back", at: { x: 80 - HALF, y: 80 - HALF } },
      { wallId: "b", sheet: "tower_post_front", height: "front", at: { x: 320 + HALF, y: 320 + HALF } },
    ]);
  });

  it("should hash a piece's kind and variant from where it stands, the same on every client", () => {
    expect(piecesOf(run("north"))).toEqual(piecesOf(run("north")));
    const other = planEdgeWalls({ runs: [run("north")], posts: [] }, 8, MASONRY_WALLS, dark).pieces;
    expect(other.map((p) => p.index)).not.toEqual(piecesOf(run("north")).map((p) => p.index));
  });
});

// FS-RSRDG §E R33: a tomb's `wall` keep-outs cut into sandstone-block pieces, glyph panels among them
describe("planWalls with the tomb's sandstone sheets (FS-RSRDG §E R33)", () => {
  const corridor = [wall(400, 200, 30 * T, 40), wall(400, 200, 40, 12 * T)];
  const { pieces, posts } = planWalls(corridor, 7, TOMB_WALLS);

  it("should cut each wall rect into sandstone pieces along it, end to end over its length", () => {
    expect(pieces.every((p) => /^tomb_wall_back_(plain|pillar|glyph)_[xy]$/.test(p.sheet))).toBe(true);
    const along = pieces.filter((p) => p.axis === "x");
    expect(along).toHaveLength(30);
    expect(along.every((p) => p.at.y === 220 && p.at.x > 400 && p.at.x < 400 + 30 * T)).toBe(true);
    expect(posts.every((p) => p.sheet === "tomb_post_back")).toBe(true);
  });

  it("should carve glyph panels among the plain and pillared blocks, never on the low face, and carry no light", () => {
    const kinds = new Set(pieces.map((p) => p.sheet.split("_")[3]));
    expect(kinds).toEqual(new Set(["plain", "pillar", "glyph"]));
    expect(TOMB_WALLS.front.map(([, kind]) => kind)).not.toContain("glyph");
    expect(TOMB_WALLS.lit).toEqual([]);
    expect(TOMB_WALLS.thickness).toBe(BAKE.WALL_FOOT.masonry);
  });
});
