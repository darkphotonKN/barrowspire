/**
 * The escape door card (FS-36KZS §G R38, R39): the door set into its chamber's back wall in each
 * facing, locked, unlocked, open, and unlocking, drawn by the run's own look (`escapeDoor.ts`) and fed
 * as a broadcast would feed it, the unlock looping. Pure: the sheet draws them.
 */

import type { Point } from "@/render/iso";
import type { DoorFacing, EscapeDoorLook } from "@/render/world/escapeDoor";
import { UNLOCK_MS } from "@/render/world/escapeDoor";
import type { EdgeLine } from "@/render/world/walls";

/** A floor cell, world px. */
const CELL = 80;

/** A column the card shows: a still look, or the unlock playing. */
export type EscapeDoorCardState = EscapeDoorLook | "unlock";

export const ESCAPE_DOOR_CARDS: readonly { state: EscapeDoorCardState; name: string }[] = [
  { state: "locked", name: "Locked" },
  { state: "unlocked", name: "Unlocked" },
  { state: "open", name: "Open" },
  { state: "unlock", name: "First seen unlocked" },
];

/** The card's rows: every facing, away from the back wall. */
export const ESCAPE_DOOR_FACINGS: readonly DoorFacing[] = ["s", "e", "n", "w"];

/** How long the unlock card's door stands locked at the start of each loop. */
export const UNLOCK_HOLD_MS = 800;
/** The unlock card's loop: the locked beat, the unlock, then the door standing unlocked a while. */
export const UNLOCK_LOOP_MS = UNLOCK_HOLD_MS + UNLOCK_MS + 1200;

/** What a card's door is fed at `tMs`: its look, and which loop it is in (a new loop is a run afresh). */
export function cardFeed(state: EscapeDoorCardState, tMs: number): { look: EscapeDoorLook; cycle: number } {
  if (state !== "unlock") return { look: state, cycle: 0 };
  const at = tMs % UNLOCK_LOOP_MS;
  return { look: at < UNLOCK_HOLD_MS ? "locked" : "unlocked", cycle: Math.floor(tMs / UNLOCK_LOOP_MS) };
}

/**
 * The chamber's back wall behind a door at `at` (its cell's centre) facing `facing`, as the floor's
 * wall plan lays it, for `planEdgeWalls`: on the edge of the door's cell away from its facing, three
 * cells along, centred on it; full on a north or west edge, cut away on a south or east one, as the
 * run draws them (dungeon.ts `edgeHeight`).
 */
export function chamberWall(at: Point, facing: DoorFacing, thickness: number): EdgeLine {
  const half = CELL / 2;
  const span = 1.5 * CELL;
  const run = { wallId: `escape-${facing}`, thickness };
  switch (facing) {
    case "s":
      return { ...run, axis: "x", wallSide: "north", height: "back", from: { x: at.x - span, y: at.y - half }, to: { x: at.x + span, y: at.y - half } };
    case "n":
      return { ...run, axis: "x", wallSide: "south", height: "front", from: { x: at.x - span, y: at.y + half }, to: { x: at.x + span, y: at.y + half } };
    case "e":
      return { ...run, axis: "y", wallSide: "west", height: "back", from: { x: at.x - half, y: at.y - span }, to: { x: at.x - half, y: at.y + span } };
    case "w":
      return { ...run, axis: "y", wallSide: "east", height: "front", from: { x: at.x + half, y: at.y - span }, to: { x: at.x + half, y: at.y + span } };
  }
}
