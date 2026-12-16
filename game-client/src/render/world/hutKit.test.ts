import { describe, expect, it } from "vitest";
import type { Rect } from "@/render/iso/projection";
import type { WallState } from "@/types/gameState";
import { doorGaps } from "./buildingLooks";
import { housesFrom } from "./houses";
import {
  DOOR_LANE_DEPTH,
  FEN_HUT_KIT,
  HUT_KIT,
  STILT_WATER_REACH,
  VESHAN_HUT_KIT,
  clearOfHuts,
  doorSide,
  hutGround,
  hutKitOf,
  hutLookOf,
  planHutKit,
  planHutStilts,
  type DoorSide,
} from "./hutKit";
import { ROOF_EAVE, planGables, planRoof } from "./roofs";
import { planWalls } from "./walls";

const wall = (x: number, y: number, width: number, height: number, house_id = "hut"): WallState => ({
  entity_id: `${x},${y},${width},${height}`,
  house_id,
  position: { x, y },
  width,
  height,
});

/** The hub's cut of a building, walls 20 thick, its 80-wide door gap centred in its door face (hub_map.go `outerWalls`). */
function hut(x: number, y: number, w: number, h: number, face: DoorSide = "s"): WallState[] {
  const [north, south] = [wall(x, y, w, 20), wall(x, y + h - 20, w, 20)];
  const [west, east] = [wall(x, y, 20, h), wall(x + w - 20, y, 20, h)];
  // the door face's wall cut in two either side of its gap
  const across = (at: number) => {
    const gap = x + (w - 80) / 2;
    return [wall(x, at, gap - x, 20), wall(gap + 80, at, x + w - gap - 80, 20)];
  };
  const along = (at: number) => {
    const gap = y + (h - 80) / 2;
    return [wall(at, y, 20, gap - y), wall(at, gap + 80, 20, y + h - gap - 80)];
  };
  switch (face) {
    case "s":
      return [north, west, east, ...across(y + h - 20)];
    case "e":
      return [north, west, south, ...along(x + w - 20)];
    case "n":
      return [west, east, south, ...across(y)];
    case "w":
      return [north, east, south, ...along(x)];
  }
}

const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("hutGround (FS-6J5F3 §C R21, §D R28)", () => {
  it("should keep each hut's footprint under its eave and the ground before its door, and nothing else", () => {
    // Old Mosswick's: 240 × 240 at (1780, 300), its door gap at x 1860–1940 in the south face
    const ground = hutGround(hut(1780, 300, 240, 240));

    expect(clearOfHuts({ x: 1900, y: 640 }, ground)).toBe(false);
    expect(clearOfHuts({ x: 1800, y: 600 }, ground)).toBe(true);
  });
});

describe("planHutKit (FS-6J5F3 §C R23)", () => {
  it.each([
    ["a south door", hut(1780, 300, 240, 240, "s"), "y"],
    ["an east door", hut(100, 100, 240, 240, "e"), "x"],
  ])("should lay a cot, herbs, a pot and a stool in the room, clear of the walk in and the middle, for %s", (_, walls, axis) => {
    const [house] = housesFrom(walls);
    const [door] = doorGaps(walls);
    const room = { x: house.x + 20, y: house.y + 20, width: house.width - 40, height: house.height - 40 };
    const middle = { x: room.x + room.width / 2, y: room.y + room.height / 2 };

    const kit = planHutKit(house, door, 20);

    for (const spot of kit) {
      const rect = { x: spot.at.x - spot.size[0] / 2, y: spot.at.y - spot.size[1] / 2, width: spot.size[0], height: spot.size[1] };
      expect(inside(rect, room), `${spot.sheet} in the room`).toBe(true);
      expect(clearOfHuts(middle, [rect]), `${spot.sheet} off the middle`).toBe(true);
      // the door gap carried into the room
      const lane =
        axis === "y"
          ? { x: door.position.x, y: door.position.y - DOOR_LANE_DEPTH, width: door.width, height: DOOR_LANE_DEPTH }
          : { x: door.position.x - DOOR_LANE_DEPTH, y: door.position.y, width: DOOR_LANE_DEPTH, height: door.height };
      expect(overlaps(rect, lane), `${spot.sheet} out of the walk in`).toBe(false);
    }
  });

  // the kit's own sheets (models/hut.js), each laid in its spot once baked, its stand-in until then
  it("should lay the kit's own cot, pot and hanging herbs once they are baked, each where its stand-in stood", () => {
    const walls = hut(1780, 300, 240, 240, "s");
    const [house] = housesFrom(walls);
    const [door] = doorGaps(walls);
    const standIns = planHutKit(house, door, 20);

    const own = planHutKit(house, door, 20, { baked: () => true });

    expect(own.map((s) => s.at)).toEqual(standIns.map((s) => s.at));
    expect(own.map((s) => s.size)).toEqual(standIns.map((s) => s.size));
  });

  it("should keep a stand-in for each of the kit's sheets the art does not have yet", () => {
    const walls = hut(1780, 300, 240, 240, "s");
    const [house] = housesFrom(walls);
    const kit = planHutKit(house, doorGaps(walls)[0], 20, { baked: (sheet) => sheet === "pot" });
    expect(kit.map((s) => s.sheet).sort()).toEqual(["pot", "potted_plant", "rug", "stool"]);
  });

  it("should leave out what a small room has no space for", () => {
    const walls = hut(0, 0, 140, 140);
    const [house] = housesFrom(walls);

    const kit = planHutKit(house, doorGaps(walls)[0], 20);

    expect(kit.length).toBeLessThan(4);
    for (const spot of kit) {
      expect(spot.at.x - spot.size[0] / 2).toBeGreaterThanOrEqual(20);
      expect(spot.at.x + spot.size[0] / 2).toBeLessThanOrEqual(120);
    }
  });

  // FS-T1V3G §C R26: Mother Silt's hut, its door in the east face
  it("should lay the Fen's kit, a hearth, a stool, a shelf and a barrel, the shelf's back on the north wall, clear of the walk in and the middle", () => {
    const walls = hut(1160, 2160, 240, 240, "e");
    const [house] = housesFrom(walls);
    const [door] = doorGaps(walls);
    const room = { x: house.x + 20, y: house.y + 20, width: house.width - 40, height: house.height - 40 };
    const middle = { x: room.x + room.width / 2, y: room.y + room.height / 2 };
    const lane = { x: door.position.x - DOOR_LANE_DEPTH, y: door.position.y, width: DOOR_LANE_DEPTH, height: door.height };

    const kit = planHutKit(house, door, 20, { kit: FEN_HUT_KIT });

    for (const spot of kit) {
      const rect = { x: spot.at.x - spot.size[0] / 2, y: spot.at.y - spot.size[1] / 2, width: spot.size[0], height: spot.size[1] };
      expect(inside(rect, room), `${spot.sheet} in the room`).toBe(true);
      expect(clearOfHuts(middle, [rect]), `${spot.sheet} off the middle`).toBe(true);
      expect(overlaps(rect, lane), `${spot.sheet} out of the walk in`).toBe(false);
    }
  });

  // FS-R1SG7 §G R33: Ain Veshan's huts face the plaza, so their doors stand in every face
  it.each<DoorSide>(["s", "e", "n", "w"])(
    "should lay Ain Veshan's kit, a rug, a pot and a stool, clear of the walk in and the middle, for a door in the %s face",
    (face) => {
      const walls = hut(880, 760, 240, 240, face);
      const [house] = housesFrom(walls);
      const [door] = doorGaps(walls);
      const room = { x: house.x + 20, y: house.y + 20, width: house.width - 40, height: house.height - 40 };
      const middle = { x: room.x + room.width / 2, y: room.y + room.height / 2 };
      // the door gap carried DOOR_LANE_DEPTH into the room, from whichever face it stands in
      const { x, y } = door.position;
      const lane = {
        s: { x, y: y - DOOR_LANE_DEPTH, width: door.width, height: DOOR_LANE_DEPTH },
        n: { x, y: y + door.height, width: door.width, height: DOOR_LANE_DEPTH },
        e: { x: x - DOOR_LANE_DEPTH, y, width: DOOR_LANE_DEPTH, height: door.height },
        w: { x: x + door.width, y, width: DOOR_LANE_DEPTH, height: door.height },
      }[face];
      expect(doorSide(house, door)).toBe(face);

      const kit = planHutKit(house, door, 20, { kit: VESHAN_HUT_KIT });

      expect(kit.map((s) => s.sheet).sort()).toEqual(["barrel", "rug", "stool"]);
      for (const spot of kit) {
        const rect = { x: spot.at.x - spot.size[0] / 2, y: spot.at.y - spot.size[1] / 2, width: spot.size[0], height: spot.size[1] };
        expect(inside(rect, room), `${spot.sheet} in the room`).toBe(true);
        expect(clearOfHuts(middle, [rect]), `${spot.sheet} off the middle`).toBe(true);
        expect(overlaps(rect, lane), `${spot.sheet} out of the walk in`).toBe(false);
      }
    },
  );
});

describe("hutKitOf (FS-6J5F3 §C R23, FS-T1V3G §C R26)", () => {
  it("should give the Fen's hut its own kit and every other field's the hermit's", () => {
    expect(hutKitOf("forlorn_fen")).toBe(FEN_HUT_KIT);
    expect(hutKitOf("gentle_meadows")).toBe(HUT_KIT);
    expect(hutKitOf("wayfarers_road")).toBe(HUT_KIT);
    expect(hutKitOf("ain_veshan")).toBe(VESHAN_HUT_KIT);
  });
});

// FS-R1SG7 §G R33: a field's huts may name their house look; Ain Veshan's are adobe
describe("hutLookOf (FS-R1SG7 §G R33)", () => {
  const walls = hut(880, 760, 240, 240, "w");
  const [house] = housesFrom(walls);
  const sheetsOf = (look: NonNullable<ReturnType<typeof hutLookOf>>) => {
    const { pieces, posts } = planWalls(walls, 7, look.sheets);
    return [...pieces, ...posts, ...planRoof(house, look.roof.prefix), ...planGables(house, 20, look.roof.prefix)].map((p) => p.sheet);
  };

  it("should plan Ain Veshan's huts' walls and roof from the adobe sheets, with no chimney, once they are baked", () => {
    const look = hutLookOf("ain_veshan", () => true);

    expect(look).toBeDefined();
    expect(look!.roof.chimney).toBe(false);
    const sheets = sheetsOf(look!);
    expect(sheets.length).toBeGreaterThan(0);
    for (const sheet of sheets) expect(sheet).toMatch(/^adobe_/);
  });

  it("should leave Ain Veshan's huts in the town's timber look while any adobe wall or roof sheet is missing", () => {
    expect(hutLookOf("ain_veshan", () => false)).toBeUndefined();
    expect(hutLookOf("ain_veshan", (sheet) => !sheet.startsWith("adobe_roof_"))).toBeUndefined();
    expect(hutLookOf("ain_veshan", (sheet) => !sheet.startsWith("adobe_wall_"))).toBeUndefined();
  });

  it("should name no look for a field whose huts are the town's timber", () => {
    expect(hutLookOf("gentle_meadows", () => true)).toBeUndefined();
    expect(hutLookOf("forlorn_fen", () => true)).toBeUndefined();
  });
});

// FS-T1V3G §C R26: Mother Silt's hut is raised on a plank platform, its posts showing at its water edges
describe("planHutStilts (FS-T1V3G §C R26)", () => {
  /** A water keep-out, a house id of its own, as the Fen's bog pools arrive. */
  const pool = (x: number, y: number, width: number, height: number): WallState => ({
    ...wall(x, y, width, height, `pool ${x},${y}`),
    dressing: "water",
  });
  /** Mother Silt's hut as fen_map.go lays it, and the bog pools round it: water 10 px off its west and north faces. */
  const FEN_HUT = hut(1160, 2160, 240, 240, "e");
  const FEN_WATER = [pool(680, 1950, 640, 200), pool(1320, 1950, 120, 200), pool(680, 2150, 470, 300), pool(850, 2450, 300, 150), pool(1850, 2250, 250, 350)];
  const [HOUSE] = housesFrom(FEN_HUT);

  it("should raise the Fen's hut on a deck past its eave at its west and north water edges only, posts along each deck's outer edge end to end", () => {
    const [stilts, ...more] = planHutStilts("forlorn_fen", [...FEN_HUT, ...FEN_WATER]);

    expect(more).toEqual([]);
    expect(stilts.house).toEqual(HOUSE);
    expect([...stilts.sides].sort()).toEqual(["n", "w"]);
    // every plank outside the walls, and reaching out past the roof's eave, so it shows from outside
    for (const plank of stilts.deck) expect(overlaps(plank, HOUSE), "a deck plank off the footprint").toBe(false);
    const westmost = Math.min(...stilts.deck.map((r) => r.x));
    const northmost = Math.min(...stilts.deck.map((r) => r.y));
    expect(westmost).toBeLessThan(HOUSE.x - ROOF_EAVE);
    expect(northmost).toBeLessThan(HOUSE.y - ROOF_EAVE);
    // nothing on the dry east or south
    for (const plank of stilts.deck) {
      expect(plank.x + plank.width).toBeLessThanOrEqual(HOUSE.x + HOUSE.width);
      expect(plank.y + plank.height).toBeLessThanOrEqual(HOUSE.y + HOUSE.height);
    }
    // the posts stand on the decks' outer edges, past the eave, along each water face end to end
    const west = stilts.posts.filter((p) => p.x < HOUSE.x - ROOF_EAVE);
    const north = stilts.posts.filter((p) => p.y < HOUSE.y - ROOF_EAVE);
    expect(west.length + north.length).toBeGreaterThanOrEqual(stilts.posts.length);
    expect(Math.min(...west.map((p) => p.y))).toBeLessThanOrEqual(HOUSE.y);
    expect(Math.max(...west.map((p) => p.y))).toBeGreaterThanOrEqual(HOUSE.y + HOUSE.height - ROOF_EAVE);
    expect(Math.min(...north.map((p) => p.x))).toBeLessThanOrEqual(HOUSE.x);
    expect(Math.max(...north.map((p) => p.x))).toBeGreaterThanOrEqual(HOUSE.x + HOUSE.width - ROOF_EAVE);
    for (const post of stilts.posts) expect(clearOfHuts(post, stilts.deck), "a post on the deck").toBe(false);
  });

  it("should raise no hut whose water lies further than its reach, or beside it only as a keep-out of another kind", () => {
    const far = FEN_WATER.map((w) => ({ ...w, position: { x: w.position.x - STILT_WATER_REACH - 20, y: w.position.y - STILT_WATER_REACH - 20 } }));
    const dry = FEN_WATER.map(({ dressing: _, ...w }) => w);

    expect(planHutStilts("forlorn_fen", [...FEN_HUT, ...far])).toEqual([]);
    expect(planHutStilts("forlorn_fen", [...FEN_HUT, ...dry])).toEqual([]);
  });

  it("should raise no hut on stilts in a field whose huts stand on the ground", () => {
    expect(planHutStilts("gentle_meadows", [...FEN_HUT, ...FEN_WATER])).toEqual([]);
  });
});
