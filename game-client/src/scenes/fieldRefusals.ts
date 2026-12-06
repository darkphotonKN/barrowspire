/**
 * What the player is told when a field will not take them or let them go (FS-X2F2H §Requirements
 * 10, 14, 60), through any of its gates (FS-JMQ16 §H R36). The server sends a stable reason; the
 * words are the client's, in the guideline's voice (grim, terse), and a reason code never reaches
 * the screen.
 */

import { ActionType } from "@/assets/types/client";

const ENTER: Record<string, string> = {
  not_in_hub: "You are not standing in the hub.",
  no_character: "Choose who walks out first.",
  unknown_field: "That road is not open yet.",
  not_at_gate: "Walk to the gate first.",
  queued: "The delve is gathering. Leave the queue first.",
  loadout_unavailable: "Your gear cannot be fetched. Try again shortly.",
};

/** Leaving by any gate, home or on to the next field (FS-JMQ16 §H R36). */
const LEAVE: Record<string, string> = {
  not_in_field: "You are not out in the fields.",
  not_at_gate: "Walk to the gate first.",
  fallen: "You have fallen. You will rise where you came in.",
  unknown_gate: "That way is shut.",
};

const FALLBACK: Record<string, string> = {
  [ActionType.EnterField]: "The road is shut for now. Try again.",
  [ActionType.LeaveField]: "The way out is barred for now. Try again.",
};

/** A pile still held for the one who made the kill (FS-X2F2H §Requirements 33, 59), and a tomb's personal container refused. */
const LOOT: Record<string, string> = {
  loot_reserved: "Not yours yet. The one who slew it has first claim.",
  // a tomb's personal container opened again inside its lockout, or one the server could not
  // claim (FS-RSRDG §Change: Tomb loot 2026-12-06 TL5, TL6)
  loot_spent: "You have emptied it. The dead need time to give again.",
  loot_unavailable: "It will not yield just now. Try again.",
};

/** The words for a refused pickup from a field pile, or a refused personal container's open, by its reason; none for any other refusal. */
export function lootRefusalCopy(reason: string | undefined): string | undefined {
  return reason ? LOOT[reason] : undefined;
}

/**
 * The words for a refused find_game or start_solo at the Spire's door. Unreadable gear refuses
 * there as it refuses at a field's gate, in the same words; any other refusal is in the server's
 * words, else fallback.
 */
export function spireRefusalCopy(reason: string | undefined, message: string | undefined, fallback: string): string {
  return (reason === "loadout_unavailable" && ENTER[reason]) || message || fallback;
}

/** The words for a refused enter_field or leave_field, by its reason. */
export function fieldRefusalCopy(action: string, reason: string | undefined): string {
  const words = action === ActionType.LeaveField ? LEAVE : ENTER;
  return (reason && words[reason]) || FALLBACK[action] || FALLBACK[ActionType.EnterField];
}
