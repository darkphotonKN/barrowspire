import { describe, expect, it } from "vitest";
import type { FloorRegion } from "@/types/gameState";
import { RegionGrid } from "./dungeon";
import {
  ARCH_SHEET,
  EscapeDoorUnlocks,
  FREE_STANDING_SHEET,
  UNLOCK_FRAMES,
  UNLOCK_MS,
  escapeDoorArt,
  escapeDoorDepth,
  escapeDoorFacing,
  escapeDoorLight,
  type DoorFacing,
} from "./escapeDoor";
import { worldDepth } from "@/render/iso";
import { MASONRY_WALLS, planEdgeWalls, thicknessPx, type EdgeLine } from "./walls";
import { palette } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { WAY_OUT_LOOK } from "./wayOut";

const CELL = 80;
/** A cell's centre, world px: where the server stands the door. */
const centre = (cx: number, cy: number) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });

/**
 * A room with an open 3 x 3 chamber behind its wall on `side`, the door on the middle cell of the
 * chamber's back row (FS-36KZS §B R10, §D R27), as the re-sent floor map carries it: the chamber's
 * region (kind `corridor`, §F R33) its wall row and its two rows inside.
 */
function chamberBehind(side: "north" | "south" | "west" | "east"): { grid: RegionGrid; door: { x: number; y: number } } {
  // the room: cells 10..19 x 10..19; the chamber's middle column or row lines up with the room's cell 14
  const room: FloorRegion = { id: 1, kind: "room", cells: [{ x: 10, y: 10, w: 10, h: 10 }] };
  const chamber = {
    north: { rect: { x: 13, y: 7, w: 3, h: 3 }, door: [14, 7] },
    south: { rect: { x: 13, y: 20, w: 3, h: 3 }, door: [14, 22] },
    west: { rect: { x: 7, y: 13, w: 3, h: 3 }, door: [7, 14] },
    east: { rect: { x: 20, y: 13, w: 3, h: 3 }, door: [22, 14] },
  }[side];
  const grid = new RegionGrid({
    width: 30 * CELL,
    height: 30 * CELL,
    cell_size: CELL,
    regions: [room, { id: 2, kind: "corridor", cells: [chamber.rect] }],
  });
  return { grid, door: centre(chamber.door[0], chamber.door[1]) };
}

describe("the escape door's facing (FS-36KZS §G R38)", () => {
  it.each<[string, "north" | "south" | "west" | "east", DoorFacing]>([
    ["a chamber north of its room: back wall north, the door faces south", "north", "s"],
    ["a chamber south of its room: back wall south, the door faces north", "south", "n"],
    ["a chamber west of its room: back wall west, the door faces east", "west", "e"],
    ["a chamber east of its room: back wall east, the door faces west", "east", "w"],
  ])("%s", (_name, side, facing) => {
    const { grid, door } = chamberBehind(side);
    expect(escapeDoorFacing(grid, door)).toBe(facing);
  });

  it("has none for a door standing in the open, or before its chamber is on the map", () => {
    const { grid } = chamberBehind("north");
    // the room's middle: no rock beside it
    expect(escapeDoorFacing(grid, centre(14, 14))).toBeUndefined();
    // the map without the chamber: the door's cell and all four beside it are rock
    const shut = new RegionGrid({ width: 30 * CELL, height: 30 * CELL, cell_size: CELL, regions: [grid.regions[0]] });
    expect(escapeDoorFacing(shut, centre(14, 7))).toBeUndefined();
  });
});

describe("the unlock, once a run (FS-36KZS §G R39)", () => {
  const unlocks = (reducedMotion = false) => new EscapeDoorUnlocks({ reducedMotion });

  it("plays the first frame the door is seen unlocked, then shows it still, seen again or not", () => {
    const u = unlocks();
    expect(u.shown("e1", "unlocked", true, 1000)).toEqual({ state: "unlocking", progress: 0 });
    expect(u.shown("e1", "unlocked", true, 1000 + UNLOCK_MS / 2)).toEqual({ state: "unlocking", progress: 0.5 });
    // it plays on while out of sight: it began in view
    expect(u.shown("e1", "unlocked", false, 1000 + UNLOCK_MS * 0.75)).toEqual({ state: "unlocking", progress: 0.75 });
    expect(u.shown("e1", "unlocked", true, 1000 + UNLOCK_MS)).toEqual({ state: "unlocked" });
    expect(u.shown("e1", "unlocked", true, 9000)).toEqual({ state: "unlocked" });
  });

  it("shows the locked look while its unlock is owed and unseen, so the unlock's first frame never jumps back", () => {
    const u = unlocks();
    expect(u.shown("e1", "unlocked", false, 0)).toEqual({ state: "locked" });
    expect(u.shown("e1", "unlocked", true, 500)).toEqual({ state: "unlocking", progress: 0 });
    // reduced motion: locked until seen, then unlocked at once
    const still = unlocks(true);
    expect(still.shown("e1", "unlocked", false, 0)).toEqual({ state: "locked" });
    expect(still.shown("e1", "unlocked", true, 10)).toEqual({ state: "unlocked" });
  });

  it("plays nothing for a door seen locked, and plays once when it turns unlocked while drawn", () => {
    const u = unlocks();
    expect(u.shown("e1", "locked", true, 0)).toEqual({ state: "locked" });
    expect(u.shown("e1", "locked", true, 100)).toEqual({ state: "locked" });
    expect(u.shown("e1", "unlocked", true, 200)).toEqual({ state: "unlocking", progress: 0 });
    expect(u.shown("e1", "unlocked", true, 200 + UNLOCK_MS)).toEqual({ state: "unlocked" });
  });

  it("shows the open look when it opens, mid-unlock too, and never plays for a door first seen open", () => {
    const u = unlocks();
    u.shown("e1", "unlocked", true, 0);
    expect(u.shown("e1", "open", true, 100)).toEqual({ state: "open" });
    expect(u.shown("e2", "open", true, 0)).toEqual({ state: "open" });
  });

  it("remembers a played unlock across floor changes until the run ends, and forgets one half played", () => {
    const u = unlocks();
    u.shown("e1", "unlocked", true, 0);
    u.shown("e1", "unlocked", true, UNLOCK_MS);
    u.leaveFloor();
    expect(u.shown("e1", "unlocked", true, 5000)).toEqual({ state: "unlocked" });

    u.shown("e2", "unlocked", true, 6000);
    u.leaveFloor();
    expect(u.shown("e2", "unlocked", true, 6100)).toEqual({ state: "unlocked" });

    u.reset();
    expect(u.shown("e1", "unlocked", true, 7000)).toEqual({ state: "unlocking", progress: 0 });
  });

  it("swaps to the unlocked look with no animation under reduced motion", () => {
    const u = unlocks(true);
    expect(u.shown("e1", "unlocked", true, 0)).toEqual({ state: "unlocked" });
    expect(u.shown("e1", "unlocked", true, 10)).toEqual({ state: "unlocked" });
  });
});

describe("the frame each look draws (FS-36KZS §G R38, R40)", () => {
  const baked = (...sheets: string[]) => (sheet: string) => sheets.includes(sheet);
  const both = baked(ARCH_SHEET, FREE_STANDING_SHEET);

  it("draws the arch's still frame for its look and facing", () => {
    expect(escapeDoorArt({ state: "locked" }, "s", both)).toEqual({ sheet: ARCH_SHEET, animation: "locked_s", index: 0 });
    expect(escapeDoorArt({ state: "unlocked" }, "e", both)).toEqual({ sheet: ARCH_SHEET, animation: "unlocked_e", index: 0 });
    expect(escapeDoorArt({ state: "open" }, "n", both)).toEqual({ sheet: ARCH_SHEET, animation: "open_n", index: 0 });
  });

  it("steps through the baked unlock, from its first frame to its last", () => {
    const at = (progress: number) => escapeDoorArt({ state: "unlocking", progress }, "w", both);
    expect(at(0)).toEqual({ sheet: ARCH_SHEET, animation: "unlock_w", index: 0 });
    expect(at(0.5)).toEqual({ sheet: ARCH_SHEET, animation: "unlock_w", index: UNLOCK_FRAMES / 2 });
    expect(at(0.999)).toEqual({ sheet: ARCH_SHEET, animation: "unlock_w", index: UNLOCK_FRAMES - 1 });
  });

  it("draws the free-standing door, the way out's sheet, for a door with no facing or before the arch is baked", () => {
    expect(FREE_STANDING_SHEET).toBe(WAY_OUT_LOOK.sheet);
    expect(escapeDoorArt({ state: "locked" }, undefined, both)).toEqual({ sheet: FREE_STANDING_SHEET, animation: "locked", index: 0 });
    const freeOnly = baked(FREE_STANDING_SHEET);
    expect(escapeDoorArt({ state: "open" }, "s", freeOnly)).toEqual({ sheet: FREE_STANDING_SHEET, animation: "open", index: 0 });
    // it has no unlock: it shows unlocked meanwhile
    expect(escapeDoorArt({ state: "unlocking", progress: 0.3 }, "s", freeOnly)).toEqual({ sheet: FREE_STANDING_SHEET, animation: "unlocked", index: 0 });
  });

  it("draws the scene's own texture with no baked sheet at all", () => {
    expect(escapeDoorArt({ state: "locked" }, "s", baked())).toEqual({ placeholder: "escape_door_locked" });
    expect(escapeDoorArt({ state: "unlocking", progress: 0.3 }, undefined, baked())).toEqual({ placeholder: "escape_door_unlocked" });
  });
});

describe("the cold light an unlocked door stands in (FS-36KZS §G R38)", () => {
  const feet = { x: 300, y: 200 };

  it("has none while the door is locked", () => {
    expect(escapeDoorLight(feet, 7, "locked")).toBeUndefined();
  });

  it("is a cold pool over the doorway once it is unlocked, never amber, and brighter once open", () => {
    const unlocked = escapeDoorLight(feet, 7, "unlocked")!;
    const open = escapeDoorLight(feet, 7, "open")!;
    for (const pool of [unlocked, open]) {
      expect(pool.color).toBe(palette.escapeDoorLight);
      expect([BARROW_HEX.amber, BARROW_HEX.amberBright]).not.toContain(pool.color);
      expect(pool.x).toBe(feet.x);
      expect(pool.y).toBeLessThan(feet.y);
    }
    expect(open.intensity).toBeGreaterThan(unlocked.intensity);
    expect(open.radius).toBeGreaterThanOrEqual(unlocked.radius);
  });
});

describe("the door sorted against its own wall (FS-36KZS §G R38)", () => {
  const door = { x: 1240, y: 1640 };
  const thickness = thicknessPx(MASONRY_WALLS);
  /** The chamber's back wall behind the door, three cells along, as the floor's wall plan lays it. */
  const backWall = (facing: DoorFacing): EdgeLine => {
    const run = { wallId: "w", thickness };
    switch (facing) {
      case "s":
        return { ...run, axis: "x", wallSide: "north", height: "back", from: { x: door.x - 120, y: door.y - 40 }, to: { x: door.x + 120, y: door.y - 40 } };
      case "n":
        return { ...run, axis: "x", wallSide: "south", height: "front", from: { x: door.x - 120, y: door.y + 40 }, to: { x: door.x + 120, y: door.y + 40 } };
      case "e":
        return { ...run, axis: "y", wallSide: "west", height: "back", from: { x: door.x - 40, y: door.y - 120 }, to: { x: door.x - 40, y: door.y + 120 } };
      case "w":
        return { ...run, axis: "y", wallSide: "east", height: "front", from: { x: door.x + 40, y: door.y - 120 }, to: { x: door.x + 40, y: door.y + 120 } };
    }
  };

  it.each<DoorFacing>(["s", "e", "n", "w"])("faces %s: drawn just over every piece of its wall across its cell, never under one", (facing) => {
    const line = backWall(facing);
    const { pieces } = planEdgeWalls({ runs: [line], posts: [] }, 7, MASONRY_WALLS, () => false);
    // the two pieces standing across the door's cell
    const own = pieces.filter((p) => Math.abs(p.at[line.axis] - door[line.axis]) < 40);
    expect(own).toHaveLength(2);
    const { at, layer } = escapeDoorDepth(door, facing, 80, thickness);
    const mine = worldDepth(at.x, at.y, layer);
    const theirs = Math.max(...own.map((p) => worldDepth(p.depthAt.x, p.depthAt.y)));
    expect(mine, facing).toBeGreaterThan(theirs);
    // a cut-away wall's door sorts just over it, within one world px, as one more layer of its piece
    if (line.height === "front") expect(mine - theirs).toBeLessThanOrEqual(worldDepth(0, 1) - worldDepth(0, 0));
  });

  it("stands a door in a full back wall, or in the open, at its own feet", () => {
    expect(escapeDoorDepth(door, "s", 80, thickness)).toEqual({ at: door, layer: 0 });
    expect(escapeDoorDepth(door, "e", 80, thickness)).toEqual({ at: door, layer: 0 });
    expect(escapeDoorDepth(door, undefined, 80, thickness)).toEqual({ at: door, layer: 0 });
  });
});
