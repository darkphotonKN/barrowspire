/**
 * What a wall clue says when it is read (FS-0CQS4 §G R43): a lore line from the reply's `target` and
 * `toward`, the way named as the nearest of eight directions on the screen through the run's
 * projection, "north" up. A direction only, never a distance or a spot (§D R20). Pure, so the copy
 * is tested and tuned without a canvas; `loreCopy.ts` routes the `wall_clue` reply here.
 */

import { worldToScreen, type Point } from "@/render/iso/projection";
import type { InteractReply } from "./floor";
import type { LoreLine } from "./loreLine";

/** The reason a wall clue's read is answered with (§D R20). */
export const WALL_CLUE_REPLY = "wall_clue";

/** The eight ways a clue can point, counter-clockwise from east on the screen. */
const DIRECTIONS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"] as const;

export type ScreenDirection = (typeof DIRECTIONS)[number];

/** The nearest of the eight screen directions a world vector draws as. */
export function screenDirection(toward: Point): ScreenDirection {
  const s = worldToScreen(toward.x, toward.y);
  // screen y runs down, so up is -y
  const sector = Math.round(Math.atan2(-s.y, s.x) / (Math.PI / 4));
  return DIRECTIONS[(sector + 8) % 8];
}

/** Each target's line (R43); the hidden room's reads for a target this client does not know. */
const LINES: Record<string, (dir: ScreenDirection) => string> = {
  hidden_room: (dir) => `Scratches on the stone point ${dir}. Something lies behind the wall that way.`,
  hidden_cache: (dir) => `A crude mark points ${dir}. A loose stone, perhaps.`,
  reliquary_key: (dir) => `A key is scratched into the stone, its teeth pointing ${dir}.`,
};

/** A wall clue's line, or `null` for a reply with no way to name (no `toward`, or a still one). */
export function clueLine(reply: InteractReply): LoreLine | null {
  const toward = reply.toward;
  if (!toward || (toward.x === 0 && toward.y === 0)) return null;
  const line = (reply.target && Object.hasOwn(LINES, reply.target) ? LINES[reply.target] : LINES.hidden_room)(screenDirection(toward));
  return { text: line, tone: "lore" };
}
