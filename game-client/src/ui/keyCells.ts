/**
 * The party's carried keys as the bag shows them (FS-310T5 §B R9, R14, R15): the stair key while the
 * seal says `key_carried`, the reliquary key while `reliquary_key_carried`, the cage key while
 * `cage_key_carried`, in that order (the floor's way up first). The flags are party-wide, so every
 * member's bag shows the same keys; the hub and the fields never send them, so they show none. Each
 * key takes a bag space (R11), as game-service counts it (§F R30). Pure: it follows the state, with
 * no memory, so a key goes on the broadcast its flag clears.
 */

/** The keys a party may carry, in the order their cells stand (R9). */
export const KEY_KINDS = ["stair", "reliquary", "cage"] as const;
export type KeyKind = (typeof KEY_KINDS)[number];

/** One carried key: what it is, and its tip's three lines (R14). */
export interface KeyCell {
  readonly kind: KeyKind;
  readonly name: string;
  readonly opens: string;
  readonly stays: string;
}

/** The flags of a run broadcast the keys are read off. */
export interface KeyFlags {
  seal?: { key_carried?: boolean };
  reliquary_key_carried?: boolean;
  cage_key_carried?: boolean;
}

/** That a key is the barrow's: it never leaves on an escape (R14, charter default B3). */
const STAYS = "Bound to the barrow. It will not leave with you.";

/** Each key's tip copy (R14's starting copy, tune freely). */
const KEYS: Readonly<Record<KeyKind, KeyCell>> = {
  stair: { kind: "stair", name: "Stair Key", opens: "Opens the seal's gate on this floor.", stays: STAYS },
  reliquary: { kind: "reliquary", name: "Reliquary Key", opens: "Opens the locked reliquary on this floor.", stays: STAYS },
  cage: { kind: "cage", name: "Cage Key", opens: "Opens the captives' cage on this floor.", stays: STAYS },
};

/** Whether the state says the party carries each key. */
const CARRIED: Readonly<Record<KeyKind, (state: KeyFlags) => boolean>> = {
  stair: (s) => s.seal?.key_carried === true,
  reliquary: (s) => s.reliquary_key_carried === true,
  cage: (s) => s.cage_key_carried === true,
};

/** The keys this broadcast says the party carries, in R9's order; none with no flag set. */
export function carriedKeys(state: KeyFlags): KeyCell[] {
  return KEY_KINDS.filter((kind) => CARRIED[kind](state)).map((kind) => KEYS[kind]);
}
