/**
 * The climb's words on the HUD (FS-F6F88 req 29, 31): which floor the party stands on. What the
 * stairs say when the party has not gathered is a lore line now (FS-XWHZP, `loreCopy.ts`). Pure,
 * so the copy is tested without a canvas; the scene draws what these return.
 */

import type { ClientGameState } from "@/types/gameState";

/** "Floor N" from the broadcast, or `null` where there are no floors (the hub) (FS-M8CSE R7). */
export function floorLabel(state: Pick<ClientGameState, "floor">): string | null {
  return state.floor === undefined ? null : `Floor ${state.floor}`;
}

/**
 * Whether the top-right column's floor line shows (FS-56CKV §Change: Map name, E9 as amended
 * 2026-11-12, owner: "地城樓層顯示兩次 拿掉下面的"): there is a floor, and the minimap's name does
 * not already name it. `named` is the floor the map name names, none while no name is up (a floor
 * without regions, a dungeon floor before its map is in).
 */
export function showsFloorLine(floor: number | undefined, named: number | undefined): boolean {
  return floor !== undefined && floor !== named;
}

/**
 * Where a broadcast or a floor map stands (FS-2A6D8 §F R35): its floor, and the run's floor-change count
 * it was sent for (`floor_change`), which an older server does not send.
 */
export interface FloorStamp {
  floor?: number;
  floor_change?: number;
}

/**
 * Which way `incoming` lies from `held`: later, the same or earlier (FS-2A6D8 §G R38). By the `floor_change`
 * count when both carry one, since a floor change may go down; by the floor number otherwise, as an
 * older server's floors only ever go up (FS-F6F88 req 28). `undefined` with nothing to compare.
 */
function order(held: FloorStamp | undefined, incoming: FloorStamp): number | undefined {
  if (held?.floor === undefined || incoming.floor === undefined) return undefined;
  if (held.floor_change !== undefined && incoming.floor_change !== undefined)
    return Math.sign(incoming.floor_change - held.floor_change);
  return Math.sign(incoming.floor - held.floor);
}

/**
 * Whether the party changed floor between two broadcasts (FS-2A6D8 §G R38): a later `floor_change`, up or
 * down. With nothing held (the first broadcast after a connect or reconnect) the incoming floor is
 * the baseline, built directly with no transition (FS-F6F88 req 32).
 */
export function floorChanged(held: FloorStamp | undefined, incoming: FloorStamp): boolean {
  return order(held, incoming) === 1;
}

/**
 * Whether a broadcast or a map is late (FS-2A6D8 §G R38, FS-KE075 §H.40–§H.41): from an earlier
 * `floor_change` than the one held, whatever its floor number, and so dropped.
 */
export function lateFrame(held: FloorStamp | undefined, incoming: FloorStamp): boolean {
  return order(held, incoming) === -1;
}

/**
 * Whether a floor map is the one for a state's floor (FS-2A6D8 §F R35): the same floor and, where
 * both carry it, the same `floor_change`, so a map held from an earlier visit never stands for this one.
 */
export function sameFloorChange(map: FloorStamp, state: FloorStamp): boolean {
  return map.floor !== undefined && map.floor === state.floor && order(map, state) === 0;
}

/**
 * Whether the party stands on the top floor (FS-M8CSE R8): the broadcast's `stairs` list is
 * there and empty. An absent list is the hub, which has no stairs to run out of.
 */
export function isTopFloor(state: Pick<ClientGameState, "stairs">): boolean {
  return state.stairs?.length === 0;
}

const ORDINALS = [
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
];

/** The card the view comes back up with after a climb (FS-F6F88 req 32): a name and one line. */
export interface FloorCard {
  title: string;
  line: string;
}

/** "The Second Floor", and what waits there: worse below the top, the end of the stair at it. */
export function floorCard(state: { floor: number; top: boolean }): FloorCard {
  const ordinal = ORDINALS[state.floor - 1];
  const title = ordinal ? `The ${ordinal} Floor` : `Floor ${state.floor}`;
  const line = state.top
    ? "No stair climbs higher. Only the way out remains."
    : "The dead walk heavier here.";
  return { title, line };
}

/** The server's `interact` reply (FS-F6F88 req 22 adds `reason` and `missing`). */
export interface InteractReply {
  success: boolean;
  message: string;
  reason?: string;
  /** Living players not yet in range of the stairs, on a `party_not_gathered` refusal. */
  missing?: number;
  /** The mural's glyphs, in the order the levers are pulled, on a `mural` reply (FS-5FZ4J §I R49). */
  glyphs?: string[];
  /**
   * What a wall clue points at, on a `wall_clue` reply (FS-0CQS4 §D R20): `hidden_room`, `hidden_cache`
   * or `reliquary_key`, or a kind this client does not know.
   */
  target?: string;
  /** The unit vector in world axes from a wall clue to its target, on a `wall_clue` reply (R20). */
  toward?: { x: number; y: number };
  /** A field lore object's key, on a `lore_object` reply (FS-6J5F3 §A R4): its line is the client's. */
  key?: string;
}

/**
 * How a HUD notice reads: `done` and `refused` keep today's colours; `waiting` is neither a success
 * nor harm done. Inside a run only the interface's messages are HUD notices now (FS-XWHZP R20);
 * the world's are lore lines (`loreCopy.ts`).
 */
export type NoticeTone = "done" | "refused" | "waiting";

/**
 * The reason the server gives when a floor-1 chest is reached for while its guards still stand
 * (FS-KE075 §J R60). Its words are a lore line (`loreCopy.ts`); here it only closes the reach.
 */
export const CONTAINER_GUARDED = "container_guarded";

/** Whether a reply refuses the chest the E key reached for: it is guarded, and stays shut. */
export function refusesContainer(reply: InteractReply): boolean {
  return !reply.success && reply.reason === CONTAINER_GUARDED;
}
