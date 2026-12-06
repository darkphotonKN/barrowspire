/**
 * The mystery wall card (FS-36KZS §F R37): the wall shut, detected, worked and opening, each a
 * section of a room's wall drawn by the run's own look (`mysteryWall.ts`), fed as a broadcast would
 * feed it, looping. Pure: the sheet draws them.
 */

/** A state the card shows. */
export type MysteryWallCardState = "shut" | "detected" | "worked" | "opening";

export const MYSTERY_WALL_CARDS: readonly { state: MysteryWallCardState; name: string }[] = [
  { state: "shut", name: "Shut: rock, not yet found" },
  { state: "detected", name: "Detected: the seam" },
  { state: "worked", name: "Worked: dust and cracks" },
  { state: "opening", name: "Opening: it sinks" },
];

/** The shift's timed interact, as the server times it (`MysteryWallDuration`, FS-36KZS §C R20), s. */
const SHIFT_S = 5;
/** The worked card's loop: one whole timed interact, then a pause on the seam. */
export const WORKED_LOOP_MS = SHIFT_S * 1000 + 800;
/** The opening card's loop: the seam a beat, then the open, the sink and the empty wall row. */
export const OPENING_LOOP_MS = 2600;
/** How long the opening card's wall stands shut at the start of each loop. */
const OPENING_SHUT_MS = 700;

/**
 * What a card's wall is fed at `tMs`: whether it is listed (detected), open, the player's shift on
 * it, whether its own wall pieces still stand (the re-sent map takes them once it opens), and which
 * loop it is in (a new loop is a wall found afresh).
 */
export interface CardFeed {
  listed: boolean;
  open: boolean;
  worked?: { elapsed: number; duration: number };
  wallStands: boolean;
  cycle: number;
}

export function cardFeed(state: MysteryWallCardState, tMs: number): CardFeed {
  switch (state) {
    case "shut":
      return { listed: false, open: false, wallStands: true, cycle: 0 };
    case "detected":
      return { listed: true, open: false, wallStands: true, cycle: 0 };
    case "worked": {
      const at = tMs % WORKED_LOOP_MS;
      const shut = { listed: true, open: false, wallStands: true, cycle: Math.floor(tMs / WORKED_LOOP_MS) };
      return at < SHIFT_S * 1000 ? { ...shut, worked: { elapsed: at / 1000, duration: SHIFT_S } } : shut;
    }
    case "opening": {
      const open = tMs % OPENING_LOOP_MS >= OPENING_SHUT_MS;
      return { listed: true, open, wallStands: !open, cycle: Math.floor(tMs / OPENING_LOOP_MS) };
    }
  }
}
