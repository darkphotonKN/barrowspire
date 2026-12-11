/**
 * What one Esc press does, in every world (FS-R82NV § Change C2, extending FS-HRH2J R5, FS-1GZGD
 * R40 and FS-G4VMQ R1–R3): the one thing on top closes, the letter panel first, then an open
 * menu, then the quest log (over the class book and every window under it, FS-VHYYH R51), then the class
 * book (over the party panel, the tree and the gear overlay, FS-X2CMM R36), then
 * the party panel (drawn over the gear overlay, § Change C8), then the passive tree (over
 * the gear overlay, under the party panel, FS-8RZ51 R36), then the gear overlay;
 * with nothing open the menu opens. The UI scene asks it (FS-TQZ5J R17), after an open dialogue,
 * which its Esc dismisses first. The menu opens only with no window open, so it opens over none (FS-3EBCA R17); the corner
 * row's Menu icon does not step through this order but opens the menu at once, closing them (R6).
 * The run's controls panel comes before the whole order (FS-84N1G R17): any other window opening
 * closes it (R16), so nothing it covers opened after it. An armed page's disarm stands before the
 * whole order while a page is armed (FS-X2CMM R44a): the run's to answer, it closes nothing.
 * The run's wares panel comes after the letter panel, over the UI scene's own windows: the world
 * opened it last (FS-9JV5K §F R22). The run's pick at the Altar of Transferring Light stands where it
 * does, for the same reason (FS-544VP §E R29). The town's notice board window stands with them, after the
 * letter panel (FS-S7HGK W16): the town opened it by E, and nothing of the UI scene's opens over it.
 */

export interface EscapeOpen {
  /** The town's letter panel; absent elsewhere. */
  letter?: boolean;
  menu: boolean;
  gear: boolean;
  party: boolean;
  /** The passive tree (FS-8RZ51 R36); absent where none stands. */
  tree?: boolean;
  /** The run's controls panel; absent elsewhere. */
  controls?: boolean;
  /** The class book (FS-X2CMM R36); absent where none stands. */
  book?: boolean;
  /** The quest log (FS-VHYYH R51); absent where none stands. */
  quests?: boolean;
  /** A class book page armed in the run (FS-X2CMM R41); absent elsewhere. */
  armed?: boolean;
  /** The run's wares panel (FS-9JV5K §F R22), opened by E on the merchant; absent elsewhere. */
  wares?: boolean;
  /** The run's pick at the Altar of Transferring Light (FS-544VP §E R29), opened by E on it; absent elsewhere. */
  pick?: boolean;
  /** The town's notice board window (FS-S7HGK W16), opened by E at the board; absent elsewhere. */
  board?: boolean;
}

export type EscapeStep = "disarm" | "controls" | "letter" | "board" | "wares" | "pick" | "close-menu" | "quests" | "book" | "gear" | "party" | "tree" | "open-menu";

export function escapeStep(open: EscapeOpen): EscapeStep {
  if (open.armed) return "disarm";
  if (open.controls) return "controls";
  if (open.letter) return "letter";
  if (open.board) return "board";
  if (open.wares) return "wares";
  if (open.pick) return "pick";
  if (open.menu) return "close-menu";
  if (open.quests) return "quests";
  if (open.book) return "book";
  if (open.party) return "party";
  if (open.tree) return "tree";
  if (open.gear) return "gear";
  return "open-menu";
}
