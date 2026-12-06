import { describe, expect, it } from "vitest";
import { worldDepth } from "@/render/iso";
import { escapeDoorDepth } from "@/render/world/escapeDoor";
import { MASONRY_WALLS, planEdgeWalls, thicknessPx } from "@/render/world/walls";
import { ESCAPE_DOOR_CARDS, ESCAPE_DOOR_FACINGS, UNLOCK_HOLD_MS, UNLOCK_LOOP_MS, cardFeed, chamberWall } from "./escapeDoorCard";

describe("the escape door card (FS-36KZS §G R38, R39)", () => {
  it("shows every look, and the unlock, in every facing", () => {
    expect(ESCAPE_DOOR_CARDS.map((c) => c.state)).toEqual(["locked", "unlocked", "open", "unlock"]);
    expect([...ESCAPE_DOOR_FACINGS]).toEqual(["s", "e", "n", "w"]);
  });

  it("feeds a still card its own look, always", () => {
    for (const look of ["locked", "unlocked", "open"] as const)
      for (const t of [0, 1500, 99_000]) expect(cardFeed(look, t)).toEqual({ look, cycle: 0 });
  });

  it("feeds the unlock card a locked door for a beat, then the door unlocked, a door found afresh each loop", () => {
    expect(cardFeed("unlock", 0)).toEqual({ look: "locked", cycle: 0 });
    expect(cardFeed("unlock", UNLOCK_HOLD_MS)).toEqual({ look: "unlocked", cycle: 0 });
    expect(cardFeed("unlock", UNLOCK_LOOP_MS - 1)).toEqual({ look: "unlocked", cycle: 0 });
    expect(cardFeed("unlock", UNLOCK_LOOP_MS)).toEqual({ look: "locked", cycle: 1 });
  });
});

describe("the card's chamber wall, laid and sorted as the run lays it (FS-36KZS §G R38)", () => {
  const at = { x: 440, y: 440 };
  const thickness = thicknessPx(MASONRY_WALLS);

  it.each([
    ["s", "north", "back", "x", { y: 400 }],
    ["n", "south", "front", "x", { y: 480 }],
    ["e", "west", "back", "y", { x: 400 }],
    ["w", "east", "front", "y", { x: 480 }],
  ] as const)("faces %s: the wall on the %s edge of the door's cell, %s, three cells along", (facing, wallSide, height, axis, line) => {
    const wall = chamberWall(at, facing, thickness);
    expect(wall).toMatchObject({ wallSide, height, axis, thickness });
    expect(wall.from).toMatchObject(line);
    expect(wall.to[axis] - wall.from[axis]).toBe(240);
    expect((wall.to[axis] + wall.from[axis]) / 2).toBe(at[axis]);
  });

  it.each(ESCAPE_DOOR_FACINGS)("faces %s: the run's pieces from it, and the door sorted over those across its cell", (facing) => {
    const wall = chamberWall(at, facing, thickness);
    const { pieces } = planEdgeWalls({ runs: [wall], posts: [] }, 7, MASONRY_WALLS, () => false);
    expect(pieces).toHaveLength(6);
    const own = pieces.filter((p) => Math.abs(p.at[wall.axis] - at[wall.axis]) < 40);
    const sorted = escapeDoorDepth(at, facing, 80, thickness);
    const door = worldDepth(sorted.at.x, sorted.at.y, sorted.layer);
    for (const p of own) expect(door, facing).toBeGreaterThan(worldDepth(p.depthAt.x, p.depthAt.y));
  });
});
