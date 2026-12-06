import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@/render/iso";
import type { ClientGameState } from "@/types/gameState";
import {
  dressingStandsBy,
  DRESSING_MAX,
  dressingBreaches,
  dressingStatics,
  DRESSING_AREA,
  planDressing,
  planRoomDressing,
  QUIET_BRAZIERS_MOST,
  type DressingLean,
  type DressingPiece,
  type DressingStatics,
} from "./runDressing";
import { RegionGrid, dressingRooms, dungeonWalls, wallPlan, type DungeonMap } from "./dungeon";
import fixture from "./dungeon.fixture.json";
import pinned from "./runDressing.fixture.json";
import pinnedFloor from "./runDressing.floor.fixture.json";
import { MASONRY_WALLS, thicknessPx } from "./walls";
import { TOWER_BANDS } from "./worldTheme";

const at = (x: number, y: number) => ({ x, y });

/** `AddBuilding`'s rooms: 20-thick walls, an 80-wide door gap centred in the south wall. */
function room(bx: number, by: number, bw: number, bh: number, id: string) {
  const gap = (bw - 80) / 2;
  const walls = [
    [bx, by, bw, 20],
    [bx, by, 20, bh],
    [bx + bw - 20, by, 20, bh],
    [bx, by + bh - 20, gap, 20],
    [bx + gap + 80, by + bh - 20, gap, 20],
  ].map(([x, y, width, height], i) => ({
    entity_id: `${id}${i}`,
    house_id: id,
    position: at(x, y),
    width,
    height,
  }));
  const door = { entity_id: `d${id}`, position: at(bx + gap, by + bh - 20), width: 80, height: 20, is_open: true };
  return { walls, door };
}

const rooms = [room(120, 80, 300, 200, "s"), room(560, 60, 400, 300, "m"), room(860, 500, 500, 400, "l")];

/** A floor's broadcast, as far as dressing reads it. */
const broadcast: Pick<ClientGameState, "walls" | "doors" | "containers" | "escape_doors" | "switches" | "stairs"> = {
  walls: rooms.flatMap((r) => r.walls),
  doors: rooms.map((r) => r.door),
  containers: [
    { container_id: "c", entity_id: "c1", kind: "chest", position: at(1080, 700), is_open: false, items: [] },
    { container_id: "p", entity_id: "p1", kind: "drop_pile", position: at(500, 600), is_open: true, items: [] },
    { container_id: "k", entity_id: "k1", kind: "sack", position: at(700, 820), is_open: true, items: [] },
  ],
  escape_doors: [{ entity_id: "e1", position: at(1380, 120), is_open: false, is_locked: true }],
  switches: [{ entity_id: "s1", position: at(60, 900), switch_id: 1, is_activated: false }],
  stairs: [{ entity_id: "st1", position: at(300, 700) }],
};
const statics = dressingStatics(broadcast, 1440, 960);

/** Lots of everything, so every rule gets tried. */
const lean: DressingLean = {
  count: 16,
  weights: [
    [30, "rubble"],
    [50, "bone_pile"],
    [70, "broken_crate"],
    [85, "chains"],
    [95, "roots"],
    [100, "brazier"],
  ],
  most: { brazier: 2 },
};

const square = (p: DressingPiece): Rect => ({ x: p.at.x - p.r, y: p.at.y - p.r, width: 2 * p.r, height: 2 * p.r });
const overlaps = (a: Rect, b: Rect) =>
  a.x + a.width >= b.x && a.x <= b.x + b.width && a.y + a.height >= b.y && a.y <= b.y + b.height;
const grow = (r: Rect, n: number, south = 0): Rect => ({
  x: r.x - n,
  y: r.y - n,
  width: r.width + 2 * n,
  height: r.height + 2 * n + south,
});
/** Distance from a point to the nearest point of a rect, 0 inside it. */
const reach = (p: Point, r: Rect) =>
  Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.width), Math.max(r.y - p.y, 0, p.y - r.y - r.height));
const rectOf = (e: { position: Point; width: number; height: number }): Rect => ({ ...e.position, width: e.width, height: e.height });

describe("dressingStatics (FS-8RBQY §C.5, R3)", () => {
  it("should keep out from the stairs, the chest, the sack, the escape door and the switch, but not a drop pile", () => {
    expect(statics.interactables).toEqual(
      expect.arrayContaining([at(300, 700), at(1080, 700), at(700, 820), at(1380, 120), at(60, 900)]),
    );
    expect(statics.interactables).toHaveLength(5);
  });

  // FS-2A6D8 §D R20 (I-2A6D8-4): the stairs down are kept clear as the stairs up are
  it("should keep out from the stairs down too", () => {
    const below = dressingStatics({ ...broadcast, stairs_down: [{ entity_id: "sd1", position: at(200, 200) }] }, 1440, 960);
    expect(below.interactables).toContainEqual(at(200, 200));
    expect(below.interactables).toHaveLength(6);
  });

  it("should take every wall and door rect from the broadcast", () => {
    expect(statics.walls).toHaveLength(15);
    expect(statics.doors).toEqual(rooms.map((r) => rectOf(r.door)));
  });
});

describe("dressingBreaches (FS-8RBQY §C.5)", () => {
  const empty: DressingStatics = { width: 1440, height: 960, walls: [], doors: [], interactables: [] };
  const fp = (x: number, y: number, r = 10) => ({ from: at(x, y), to: at(x, y), r });

  it("should pass a footprint in open floor", () => {
    expect(dressingBreaches(fp(700, 480), empty)).toEqual([]);
  });

  it("should refuse one within 24 px of a wall", () => {
    const s = { ...empty, walls: [{ x: 600, y: 400, width: 200, height: 20 }] };
    expect(dressingBreaches(fp(700, 453), s)).toContain("wall");
    expect(dressingBreaches(fp(700, 455), s)).not.toContain("wall");
  });

  it("should refuse one in a door's threshold, and 60 px down its approach lane", () => {
    const s = { ...empty, doors: [{ x: 600, y: 400, width: 80, height: 20 }] };
    expect(dressingBreaches(fp(640, 375), s)).toContain("door");
    expect(dressingBreaches(fp(640, 525), s)).toContain("door");
    expect(dressingBreaches(fp(640, 535), s)).not.toContain("door");
    expect(dressingBreaches(fp(640, 345), s)).not.toContain("door");
  });

  it("should refuse one within 60 px of something a player uses", () => {
    const s = { ...empty, interactables: [at(700, 480)] };
    expect(dressingBreaches(fp(765, 480), s)).toContain("interactable");
    expect(dressingBreaches(fp(775, 480), s)).not.toContain("interactable");
  });

  it("should refuse one within 30 px of the play area's edge", () => {
    expect(dressingBreaches(fp(35, 480), empty)).toContain("edge");
    expect(dressingBreaches(fp(700, 945), empty)).toContain("edge");
    expect(dressingBreaches(fp(41, 480), empty)).toEqual([]);
  });
});

describe("planDressing (FS-8RBQY §C.4–§C.5)", () => {
  const plan = planDressing(lean, 0x1234, statics);

  it("should strew some dressing, never more than 16 pieces", () => {
    expect(DRESSING_MAX).toBe(16);
    expect(plan.length).toBeGreaterThan(4);
    expect(plan.length).toBeLessThanOrEqual(16);
    expect(planDressing({ ...lean, count: 40 }, 0x1234, statics).length).toBeLessThanOrEqual(16);
  });

  it("should keep every piece clear of each keep-out rule", () => {
    const walls = broadcast.walls!.map(rectOf);
    const doors = broadcast.doors.map(rectOf);
    const uses = [at(300, 700), at(1080, 700), at(1380, 120), at(60, 900)];
    for (const p of plan) {
      const sq = square(p);
      expect(walls.some((w) => overlaps(sq, grow(w, 24)))).toBe(false);
      expect(doors.some((d) => overlaps(sq, grow(d, 40, 60)))).toBe(false);
      expect(uses.every((u) => reach(u, sq) > 60)).toBe(true);
      expect(sq.x >= 30 && sq.y >= 30 && sq.x + sq.width <= 1410 && sq.y + sq.height <= 930).toBe(true);
    }
  });

  it("should drop a crowded candidate, never nudge it", () => {
    // things to use everywhere: no candidate is left room
    const crowded = {
      ...statics,
      interactables: [...Array(19).keys()].flatMap((i) => [...Array(13).keys()].map((j) => at(i * 80, j * 80))),
    };
    expect(planDressing(lean, 0x1234, crowded)).toEqual([]);
    // a chest where the first piece stood: that piece goes, and the rest stand where they did
    const chest = at(plan[0].at.x, plan[0].at.y);
    const fewer = planDressing(lean, 0x1234, { ...statics, interactables: [...statics.interactables, chest] });
    expect(fewer.some((p) => reach(chest, square(p)) <= 60)).toBe(false);
    const kept = fewer.filter((p) => plan.some((q) => q.at.x === p.at.x && q.at.y === p.at.y));
    expect(kept.length).toBeGreaterThanOrEqual(plan.length / 2);
  });

  it("should plan the same dressing for the same floor, and different dressing for another", () => {
    expect(planDressing(lean, 0x1234, statics)).toEqual(plan);
    expect(planDressing(lean, 0x9876, statics)).not.toEqual(plan);
  });

  it("should strew only the lean's sheets, within each sheet's most", () => {
    const only = planDressing({ count: 12, weights: [[100, "chains"]] }, 7, statics);
    expect(only.length).toBeGreaterThan(0);
    expect(only.every((p) => p.sheet === "chains")).toBe(true);
    const fires = planDressing({ count: 16, weights: [[100, "brazier"]], most: { brazier: 2 } }, 7, statics);
    expect(fires).toHaveLength(2);
  });

  it("should not pile pieces on one another", () => {
    for (const a of plan)
      for (const b of plan)
        if (a !== b) expect(Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y)).toBeGreaterThan(a.r + b.r);
  });

  it("should stand a brazier up as tall, and lay everything else low", () => {
    const fires = planDressing({ count: 2, weights: [[100, "brazier"]] }, 7, statics);
    expect(fires.every((p) => p.tall)).toBe(true);
    expect(plan.filter((p) => p.sheet !== "brazier").every((p) => !p.tall)).toBe(true);
  });
});

describe("planRoomDressing: a dungeon floor's dressing, room by room (FS-KE075 §H.47)", () => {
  /** The levelgen golden (dungeon_seed_20261106) as its floor map gives it. */
  const map = fixture as DungeonMap & { walls: NonNullable<ClientGameState["walls"]> };
  const grid = new RegionGrid(map);
  const rooms = dressingRooms(grid);
  const statics = dressingStatics({ walls: map.walls, doors: [], containers: [], escape_doors: [], switches: [], stairs: [] }, map.width, map.height);
  const lean = TOWER_BANDS.lower.dressing;
  const plan = planRoomDressing(lean, 41, statics, rooms);
  const cellOf = (p: Point) => ({ cx: Math.floor(p.x / map.cell_size), cy: Math.floor(p.y / map.cell_size) });
  /** The cells a footprint touches. */
  const cellsUnder = (p: DressingPiece) => {
    const a = cellOf({ x: p.at.x - p.r, y: p.at.y - p.r });
    const b = cellOf({ x: p.at.x + p.r - 1e-6, y: p.at.y + p.r - 1e-6 });
    const out: [number, number][] = [];
    for (let cx = a.cx; cx <= b.cx; cx++) for (let cy = a.cy; cy <= b.cy; cy++) out.push([cx, cy]);
    return out;
  };
  /** Doorways as the golden's rooms list them, found here by brute force: a room cell beside another region. */
  const doorways: [number, number][] = [];
  for (let cx = 0; cx < grid.cols; cx++)
    for (let cy = 0; cy < grid.rows; cy++) {
      const id = grid.region(cx, cy);
      if (grid.kind(cx, cy) !== "room") continue;
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => ![0, id].includes(grid.region(cx + dx, cy + dy)));
      if (beside) doorways.push([cx, cy]);
    }

  it("should strew dressing over the floor's rooms", () => {
    expect(plan.length).toBeGreaterThan(DRESSING_MAX);
  });

  it("should stand every piece wholly in one room: never in a corridor or over the shell", () => {
    for (const p of plan) {
      const ids = new Set(cellsUnder(p).map(([cx, cy]) => grid.region(cx, cy)));
      expect(ids.size).toBe(1);
      expect(grid.kind(...cellsUnder(p)[0])).toBe("room");
    }
  });

  it("should keep every piece more than one cell from a doorway", () => {
    for (const p of plan)
      for (const [cx, cy] of cellsUnder(p))
        for (const [dx, dy] of doorways) expect(Math.max(Math.abs(cx - dx), Math.abs(cy - dy))).toBeGreaterThan(1);
  });

  it("should strew each room at FS-8RBQY §C's density for its area, at most", () => {
    for (const r of rooms) {
      const inRoom = plan.filter((p) => grid.region(cellOf(p.at).cx, cellOf(p.at).cy) === r.id);
      const quota = Math.round((lean.count * r.rect.width * r.rect.height) / DRESSING_AREA);
      expect(inRoom.length).toBeLessThanOrEqual(quota);
    }
    // the density FS-8RBQY §C tuned: its count on the 1440 × 960 floors 2 and 3
    expect(DRESSING_AREA).toBe(1440 * 960);
  });

  it("should still keep out of every wall, door and interactable, and space its pieces", () => {
    for (const p of plan) expect(dressingBreaches({ from: p.at, to: p.at, r: p.r }, statics)).toEqual([]);
    for (const a of plan)
      for (const b of plan) if (a !== b) expect(Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y)).toBeGreaterThan(a.r + b.r);
  });

  it("should strew the same floor on every client, and another floor's otherwise", () => {
    expect(planRoomDressing(lean, 41, statics, rooms)).toEqual(plan);
    expect(planRoomDressing(lean, 42, statics, rooms)).not.toEqual(plan);
  });

  it("should plan the same dressing as before the walls moved to their edges, piece for piece (FS-XK2B6 §D.14)", () => {
    // the plan for the floor, look and seed as it stood before FS-XK2B6, one piece per line in
    // runDressing.fixture.json, so a change shows which pieces moved: 24 px off every wall cell
    // was already the distance from the cell's edge, where the wall now stands. The floor is the
    // levelgen golden of that time, frozen in runDressing.floor.fixture.json: the golden has since
    // moved (FS-5FZ4J's sealed floors), and the pin is of the dressing, not of the generator
    const floor = pinnedFloor as DungeonMap & { walls: NonNullable<ClientGameState["walls"]> };
    const on = new RegionGrid(floor);
    const at = dressingStatics({ walls: floor.walls, doors: [], containers: [], escape_doors: [], switches: [], stairs: [] }, floor.width, floor.height);
    expect(pinned).toHaveLength(77);
    expect(planRoomDressing(lean, 41, at, dressingRooms(on))).toEqual(pinned);
  });

  it("should keep every footprint 24 px or more from the face of every wall as it is drawn on its edge (FS-XK2B6 §D.14)", () => {
    const thick = thicknessPx(MASONRY_WALLS);
    const { pieces } = dungeonWalls(wallPlan(map.walls, grid, thick), grid, 41, MASONRY_WALLS);
    expect(pieces.length).toBeGreaterThan(1000);
    for (const p of plan)
      for (const w of pieces) {
        const [hx, hy] = w.axis === "x" ? [20, thick / 2] : [thick / 2, 20];
        // the gap between the footprint's square and the piece's footprint, along each axis
        const gap = Math.max(Math.abs(p.at.x - w.at.x) - p.r - hx, Math.abs(p.at.y - w.at.y) - p.r - hy);
        expect(gap).toBeGreaterThanOrEqual(24);
      }
  });

  it("should hold a sheet's floor-wide most across every room", () => {
    const braziers = planRoomDressing(TOWER_BANDS.upper.dressing, 41, statics, rooms).filter((p) => p.sheet === "brazier");
    expect(braziers.length).toBeLessThanOrEqual(2);
  });
});

describe("a dungeon floor's dressing and a container seen later (FS-KE075 §H.47, review M1)", () => {
  // a piece of radius 14 at (400, 400): its square spans 386–414 each way
  const piece = { at: { x: 400, y: 400 }, r: 14 };

  it.each([
    ["on it", { x: 400, y: 400 }, true],
    ["a use's reach from its square's side", { x: 414 + 60, y: 400 }, true],
    ["just past a use's reach", { x: 414 + 61, y: 400 }, false],
    ["far off", { x: 900, y: 900 }, false],
  ] as const)("a container %s: stands by it %s", (_name, at, by) => {
    expect(dressingStandsBy(piece, at)).toBe(by);
  });
});

describe("planRoomDressing: a quiet room dressed for ambience (FS-KE075 §Change: Room variety R85)", () => {
  const map = fixture as DungeonMap & { walls: NonNullable<ClientGameState["walls"]> };
  const grid = new RegionGrid(map);
  const statics = dressingStatics({ walls: map.walls, doors: [], containers: [], escape_doors: [], switches: [], stairs: [] }, map.width, map.height);
  const lean = TOWER_BANDS.lower.dressing;
  const plain = dressingRooms(grid);
  /** The rooms large enough that a share of dressing rounds to a piece or more. */
  const big = plain.filter((r) => Math.round((lean.count * r.rect.width * r.rect.height) / DRESSING_AREA) >= 1).map((r) => r.id);
  const quiet = new Set(big.slice(0, 3));
  const roomOfPiece = (p: DressingPiece) => grid.region(Math.floor(p.at.x / map.cell_size), Math.floor(p.at.y / map.cell_size));
  const count = (plan: DressingPiece[], id: number) => plan.filter((p) => roomOfPiece(p) === id).length;

  it("should strew a quiet room more heavily than the same room not quiet", () => {
    const before = planRoomDressing(lean, 41, statics, plain);
    const after = planRoomDressing(lean, 41, statics, dressingRooms(grid, quiet));
    const sum = (plan: DressingPiece[]) => [...quiet].reduce((n, id) => n + count(plan, id), 0);
    expect(quiet.size).toBe(3);
    expect(sum(after)).toBeGreaterThan(sum(before));
  });

  it("should light a quiet room with a brazier where one fits, even on a band that strews none", () => {
    expect(lean.weights.some(([, sheet]) => sheet === "brazier")).toBe(false);
    const plan = planRoomDressing(lean, 41, statics, dressingRooms(grid, quiet));
    const lit = [...quiet].filter((id) => plan.some((p) => p.sheet === "brazier" && roomOfPiece(p) === id));
    expect(lit.length).toBeGreaterThan(0);
    expect(plan.filter((p) => p.sheet === "brazier").every((p) => quiet.has(roomOfPiece(p)))).toBe(true);
  });

  it("should hold the quiet rooms' braziers to the band's most, else to QUIET_BRAZIERS_MOST", () => {
    const every = new Set(plain.map((r) => r.id));
    const lower = planRoomDressing(lean, 41, statics, dressingRooms(grid, every)).filter((p) => p.sheet === "brazier");
    expect(lower.length).toBeLessThanOrEqual(QUIET_BRAZIERS_MOST);
    const upper = planRoomDressing(TOWER_BANDS.upper.dressing, 41, statics, dressingRooms(grid, every)).filter((p) => p.sheet === "brazier");
    expect(upper.length).toBeLessThanOrEqual(TOWER_BANDS.upper.dressing.most!.brazier!);
  });

  it("should count a shaped room's share by its walkable cells, never its cut ones (R86)", () => {
    for (const room of plain) {
      const cells = grid.regions.find((r) => r.id === room.id)!.cells.reduce((n, r) => n + r.w * r.h, 0);
      expect(room.area).toBe(cells * map.cell_size * map.cell_size);
      expect(room.area).toBeLessThanOrEqual(room.rect.width * room.rect.height);
    }
    expect(plain.some((r) => r.area < r.rect.width * r.rect.height)).toBe(true);
  });

  it("should light nothing on a band that strews no brazier when no room is quiet", () => {
    // a floor of plain rooms with none quiet is pinned piece for piece above (FS-XK2B6 §D.14)
    expect(planRoomDressing(lean, 41, statics, plain).filter((p) => p.sheet === "brazier")).toEqual([]);
  });
});
