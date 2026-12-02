/**
 * The tutorial card catalogue (FS-PG5A4 §A R1, §E R30–R36): every card the client knows, as data, drawn by
 * the one piece (`TutorialCard.ts`). A new card is a new entry here and a picture in `tutorialPictures.ts`,
 * never a new piece. Every word is a starting value, in the barrow voice (§F R37): no card says "tutorial".
 *
 * Which cards an account has seen is the server's (§D, ADR-0111); the ids here are the ones it keeps.
 */

import { RUN_ACTIONS } from "@/scenes/runActions";
import { revealKeyPicture, spirePicture, type TutorialPicture } from "./tutorialPictures";

/** The tutorial cards the client knows (FS-PG5A4 R30): each one's id, as the account's seen set keeps it. */
export type TutorialCardId = "reveal_key" | "welcome";

/** One card: its title, its picture, its words (a line per paragraph) and its one button's label. */
export interface TutorialCard {
  readonly id: TutorialCardId;
  readonly title: string;
  readonly picture: TutorialPicture;
  readonly words: readonly string[];
  readonly button: string;
}

/** Every card the client knows, by id. */
export const TUTORIAL_CARDS: Readonly<Record<TutorialCardId, TutorialCard>> = {
  // the Left Alt card (R32, R33): the key's name read off the run's binding, never typed again
  reveal_key: {
    id: "reveal_key",
    title: "Look closer",
    picture: revealKeyPicture,
    words: [
      `Hold ${RUN_ACTIONS.reveal.label} to observe your surroundings. Objects of interest are outlined for as long as you hold it.`,
    ],
    button: "So be it",
  },
  // the welcome (R35, R36): the landing page's tale and the Elder's, told again, the Lich Lord unnamed
  welcome: {
    id: "welcome",
    title: "The Spire",
    picture: spirePicture,
    words: [
      "One grey morning the town woke to a tower on the old barrow field. Nobody heard it rise, and its door was already open. Some who went in came back with gold. Most never came back.",
      "The roads east and west lead out to the fields. The Spire's door stands at the north of town. Go up when you choose.",
    ],
    button: "So be it",
  },
};
