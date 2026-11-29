/**
 * Entering the HUB as a server character, and what the player is told when one cannot be made
 * (FS-BDA7X req 39, 41).
 */

import type { EnterHubPayload } from "@/assets/types/client";
import { ApiError } from "@/utils/apiError";
import type { Character } from "./roster";

/**
 * The `enter_hub` request for the chosen character. `characterId` is what the server seats by;
 * class and name ride along for a server that does not read the id yet.
 */
export function enterHubPayload(character: Character): EnterHubPayload {
  const className = character.className.toLowerCase();
  return {
    characterId: character.id,
    class: className,
    className,
    characterName: character.name,
    username: character.name,
  };
}

export const NAME_TAKEN =
  "That name is taken. Another player already bears it.";
export const LEDGER_UNREACHABLE =
  "The barrow's ledger is out of reach. Try again shortly.";

/**
 * A refused name, class or choice (FS-KHVYR R30): the gateway's detail is generic and carries no
 * downstream reason (FS-22WKC R9-R10), so the creator says its own line. v1 copy, tunable.
 */
export const HERO_REFUSED = "The ledger will not take this hero.";

/** Why a character could not be made, in words for the player: keyed on the code, never the detail. */
export function creationRefusal(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return NAME_TAKEN;
    if (err.status === 400 && err.code === "VALIDATION_FAILED") return HERO_REFUSED;
  }
  return LEDGER_UNREACHABLE;
}
