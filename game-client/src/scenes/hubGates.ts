/**
 * Which hub gate a player stands in, and when they step in or out (FS-0XMCP §Requirements 7, 10,
 * 22). Pure: no Phaser, so it is tested without a canvas.
 *
 * The scene feeds it the player's last server-reported world position and the gates from the
 * hub's state, never a predicted position or a client copy of the gates, so the client opens a
 * gate's panel only where the server agrees the player is at it.
 */

import { ActionType, type FieldId } from "@/assets/types/client";
import type { GateState, Position } from "@/types/gameState";
import { fieldName } from "@/ui/placeCard";

/**
 * The gate the player is at, if any: the server's rule, distance from the gate's position at most
 * its range. The hub's gates never overlap; a field's may (a door beside stairs), and then the
 * nearest is the one (FS-JMQ16 §H R31).
 */
export function gateAt(pos: Position, gates: readonly GateState[]): GateState | undefined {
  let nearest: GateState | undefined;
  let nearestAway = Infinity;
  for (const gate of gates) {
    const away = Math.hypot(pos.x - gate.position.x, pos.y - gate.position.y);
    if (away <= gate.range && away < nearestAway) {
      nearest = gate;
      nearestAway = away;
    }
  }
  return nearest;
}

/** What changed between two frames: the gate stepped into and the gate stepped out of. */
export interface GateEdges {
  entered: GateState | undefined;
  left: GateState | undefined;
}

/**
 * The enter and leave edges between the gate a player was at and the one they are at now.
 * Gates are compared by entity id, since each state carries fresh copies: lingering fires
 * nothing.
 */
export function gateEdges(before: GateState | undefined, now: GateState | undefined): GateEdges {
  if (before?.entity_id === now?.entity_id) return { entered: undefined, left: undefined };
  return { entered: now, left: before };
}

/**
 * Where a hub field gate leads: every hub gate but the Spire's (FS-0XMCP §Requirements 21). A
 * field's own gates lead elsewhere: the road home (`hub`, FS-X2F2H §Requirements 3) and a field's
 * gates on to other fields, which name field ids (FS-JMQ16 §H R31); nor do the dev gates that
 * start a run lead to a field: the endgame test run's (FS-BDRTJ §Change: Endgame test run, R21)
 * and the room trial's (FS-JKGJF §A R6).
 */
export type FieldDestination = Extract<GateState["destination"], "fen" | "meadows" | "dev_test_room">;

/** The dev gates that start a run, not a field visit. */
export type DevRunDestination = "dev_endgame_run" | "dev_room_trial";

/** The one message each run-starting dev gate sends on stepping in, with an empty payload. */
const DEV_RUN_ACTIONS = {
  dev_endgame_run: ActionType.StartDevEndgameRun,
  dev_room_trial: ActionType.StartDevRoomTrial,
} as const satisfies Record<DevRunDestination, ActionType>;

/** The message that asks for a dev run. */
export type DevRunAction = (typeof DEV_RUN_ACTIONS)[DevRunDestination];

/** Every dev run's message, for the scene to hear each one's refusal. */
export const DEV_RUN_ACTION_LIST: readonly DevRunAction[] = Object.values(DEV_RUN_ACTIONS);

const isDevRun = (destination: GateState["destination"]): destination is DevRunDestination =>
  Object.hasOwn(DEV_RUN_ACTIONS, destination);

/**
 * The run a gate starts on stepping in (FS-BDRTJ R21; FS-JKGJF §A R4), or undefined for every
 * other gate and no gate at all.
 */
export function devRunOf(gate: GateState | undefined): DevRunAction | undefined {
  return gate && isDevRun(gate.destination) ? DEV_RUN_ACTIONS[gate.destination] : undefined;
}

/**
 * What the screen calls each field, over its gate's signpost (CONTEXT.md, *Field world*): the
 * field's own name, from the one table by field id (`fieldName`).
 */
export const FIELD_NAMES: Record<FieldDestination, string> = {
  fen: fieldName("forlorn_fen"),
  meadows: fieldName("gentle_meadows"),
  dev_test_room: fieldName("dev_test_room"),
};

const isFieldGate = (destination: GateState["destination"]): destination is FieldDestination =>
  Object.hasOwn(FIELD_NAMES, destination);

/** The dev-only gates, which a production build ignores (FS-BDRTJ §Requirements 2, 3; R23; FS-JKGJF §A R6). */
export type DevDestination = Extract<GateState["destination"], "dev_test_room" | DevRunDestination>;

/** The plain label each dev gate stands under (FS-BDRTJ §Requirements 5; R20). */
export const DEV_GATE_LABELS: Record<DevDestination, string> = {
  dev_test_room: FIELD_NAMES.dev_test_room,
  dev_endgame_run: "Endgame Test Run",
  dev_room_trial: "Room Trial",
};

const isDevGate = (gate: GateState): boolean => Object.hasOwn(DEV_GATE_LABELS, gate.destination);

/**
 * The field id `enter_field` names for each field gate (FS-X2F2H §Requirements 2, 11; FS-T1V3G §F R36).
 * A gate with no id here sends nothing.
 */
export const FIELD_IDS: Partial<Record<FieldDestination, FieldId>> = {
  fen: "forlorn_fen",
  meadows: "gentle_meadows",
  dev_test_room: "dev_test_room",
};

/**
 * The gates this build acts on, given its `NODE_ENV`: all of them, but a production build ignores
 * the dev gates (FS-BDRTJ §Requirements 2, 3; R23), since it can meet a server with them on.
 */
export function gatesInThisBuild(
  gates: readonly GateState[],
  nodeEnv: string | undefined,
): readonly GateState[] {
  if (nodeEnv !== "production") return gates;
  return gates.filter((gate) => !isDevGate(gate));
}

/**
 * The field a gate leads to, or undefined for the Spire's gate, a road home, a dev gate that
 * starts a run, and no gate at all.
 */
export function fieldOf(gate: GateState | undefined): FieldDestination | undefined {
  return gate && isFieldGate(gate.destination) ? gate.destination : undefined;
}

/**
 * Where a gate's signpost stands, for its name to hang over: the signpost in the hub's dressing
 * nearest the server's gate, or the gate itself when there is none. Presentation only: the gate
 * is still found by its server position.
 */
export function signpostOf(
  gate: GateState,
  dressing: readonly { sheet: string; at: Position }[],
): Position {
  const away = (at: Position) => Math.hypot(at.x - gate.position.x, at.y - gate.position.y);
  const posts = dressing.filter((spot) => spot.sheet === "signpost").map((spot) => spot.at);
  return posts.sort((a, b) => away(a) - away(b))[0] ?? gate.position;
}
