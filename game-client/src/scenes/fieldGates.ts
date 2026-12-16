/**
 * What a field's gates are and say on the ground (FS-JMQ16 §H R33; D2, D16). Pure: no Phaser, so it
 * is tested without a canvas.
 *
 * Every gate in a field's state is a way out (R31); what it is depends on its two ends. A gate with
 * an interior at one end is a door, with interiors at both ends stairs, and anything else a road.
 * The road home reads "The road home"; a road to another outdoor field reads that field's name, from
 * the one table by field id (`fieldName`); a door and stairs say nothing. The hub is outdoors. Which
 * fields are interiors is the look's list (`isInteriorField`). Every road is laid as dirt through its
 * gate and over its own edge (`gateRoads`), except in a field whose look is roadless, where only its
 * signpost stands.
 */

import type { FieldId } from "@/assets/types/client";
import type { GateState } from "@/types/gameState";
// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import { fieldLook, isInteriorField } from "@/render/world/fieldLook";
import { planRoadHome } from "@/render/world/fieldDressing";
import type { Rect } from "@/render/iso/projection";
import { PLACE_CARDS, fieldName } from "@/ui/placeCard";

/** What the road home is called on the ground, for a player to walk to (FS-X2F2H §Requirements 54). */
const ROAD_HOME = "The road home";

/** How a gate is drawn: a road with its signpost, a door, or stairs. */
export type GateKind = "road" | "door" | "stairs";

/** What the gate from `here` to `destination` (a field id, or `hub`) is, by its two ends. */
export function gateKind(here: FieldId, destination: string): GateKind {
  const inside = Number(isInteriorField(here)) + Number(isInteriorField(destination));
  return inside === 2 ? "stairs" : inside === 1 ? "door" : "road";
}

/** Whether this client knows `destination` as a field, and so has a name for it (D2). */
const isKnownField = (destination: string): destination is FieldId => Object.hasOwn(PLACE_CARDS.field, destination);

/**
 * The gates drawn with nothing (FS-R1SG7 §H R38), by world and destination: no signpost, no words, no
 * ring and no pool. Walking into one crosses as into any gate; to the server it is an ordinary gate.
 * Its way back is not hidden.
 */
const HIDDEN_GATES: Partial<Record<FieldId, readonly string[]>> = {
  // the cleft in the Sands' far south-east, stumbled upon (charter default: no marker)
  ashmar_sands: ["ain_veshan"],
};

/** Whether the gate from `here` to `destination` is drawn with nothing (R38). */
export function isHiddenGate(here: FieldId, destination: string): boolean {
  return HIDDEN_GATES[here]?.includes(destination) ?? false;
}

/** The gates of the field `here` that are drawn, each as its kind makes it: all but its hidden ones (R38). */
export function drawnGates<G extends Pick<GateState, "destination">>(here: FieldId, gates: readonly G[]): G[] {
  return gates.filter((gate) => !isHiddenGate(here, gate.destination));
}

/**
 * The words over the signpost of `gate` in the field `here`, or none: none for a door or stairs, and
 * none for a field this client has no name for, whose id never reaches the screen (D2).
 */
export function gateSign(here: FieldId, gate: GateState): string | undefined {
  const { destination } = gate;
  if (gateKind(here, destination) !== "road") return undefined;
  if (destination === "hub") return ROAD_HOME;
  return isKnownField(destination) ? fieldName(destination) : undefined;
}

/**
 * The dirt each road gate lays on the field's ground (FS-X2F2H R54; §Change: A sprawling Meadows
 * R89): from inside the gate, through it and over the edge it stands on, home or on to another
 * outdoor field alike. A door or stairs lays none, and nor does any gate in a field whose look is
 * roadless (the Sands, FS-RSRDG §A R3).
 */
export function gateRoads(
  here: FieldId,
  gates: readonly GateState[],
  size: { width: number; height: number },
): Rect[] {
  if (fieldLook(here).roadless) return [];
  return gates
    .filter((gate) => gateKind(here, gate.destination) === "road")
    .flatMap((gate) => planRoadHome(gate.position, size).paths);
}
