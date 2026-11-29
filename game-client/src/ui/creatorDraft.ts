/**
 * The hero being forged, across the creator's two steps (FS-KHVYR §F R26-R30, §G R32): the class
 * picked on step 1, then on step 2 the race, the gender, the appearance and the name. Phaser-free;
 * `CharacterCreationScene` draws it and feeds it presses.
 */

import type { ClassKey } from "@/data/classLore";
import {
  classDefaults,
  type Appearance,
  type CharacterChoices,
  type Gender,
} from "@/data/classDefaults";
import { randomName } from "@/data/raceNames";
import type { Race } from "./raceSelect";

export type CreatorStep = "class" | "race";

/** The race catalogue's read: on its way, answered, or failed or empty (Edge States). */
export type CatalogueState = "loading" | "ready" | "failed";

/** What CONFIRM CREATION does: send the hero, show why not, or hold for the catalogue. */
export type ConfirmOutcome =
  | { kind: "send"; name: string; className: ClassKey; choices: CharacterChoices }
  | { kind: "refuse"; line: string }
  | { kind: "hold" };

/** One of the three appearance pickers (R27), by its member of `Appearance`. */
export type AppearancePick = keyof Appearance;

/** The pickers in the order step 2 shows them, each with its label and its race's count. */
export const APPEARANCE_PICKS: readonly AppearancePick[] = ["hairstyle", "hairColour", "skinShade"];

const PICK_WORDS: Record<AppearancePick, string> = {
  hairstyle: "Hairstyle",
  hairColour: "Hair colour",
  skinShade: "Skin shade",
};

const PICK_COUNTS: Record<AppearancePick, keyof Pick<Race, "hairstyles" | "hairColours" | "skinShades">> = {
  hairstyle: "hairstyles",
  hairColour: "hairColours",
  skinShade: "skinShades",
};

/** A name is one word, so a whisper's "@Name" finds all of it (FS-KCQ06 R18). */
export const NAME_ONE_WORD = "A hero's name is one word.";

/** Any whitespace, as the server's `unicode.IsSpace` counts it (U+3000, NBSP and U+0085 too). */
const WHITESPACE = /[\s\u0085]/;

/** The cut the creator makes to a typed name (FS-KCQ06). */
const NAME_MAX = 16;

export class CreatorDraft {
  step: CreatorStep = "class";
  className: ClassKey = "warrior";
  race = "human";
  gender: Gender;
  appearance: Appearance;
  name = "";
  /** The race catalogue, in its order, once read (R28). */
  races: Race[] = [];
  catalogue: CatalogueState = "loading";
  /** The player chose the gender: a class change no longer resets it (R29). */
  private genderChosen = false;
  /** The picks the player stepped: a class change no longer resets them (R29). */
  private picksChosen = new Set<AppearancePick>();
  /** The player typed the name: a race or gender change no longer re-rolls it (R32). */
  private nameTyped = false;

  constructor(private readonly roll: () => number = Math.random) {
    const start = classDefaults(this.className);
    this.gender = start.gender;
    this.appearance = start.appearance;
  }

  pickClass(key: ClassKey): void {
    this.className = key;
  }

  /** Step 1's NEXT: step 2, starting from the class's own picks (R29). */
  next(): void {
    const start = classDefaults(this.className);
    const gender = this.genderChosen ? this.gender : start.gender;
    const regender = gender !== this.gender;
    this.gender = gender;
    for (const pick of APPEARANCE_PICKS) {
      if (!this.picksChosen.has(pick)) this.appearance[pick] = start.appearance[pick];
    }
    this.holdPicks();
    this.step = "race";
    // the first name step 2 shows, or a rolled one the class's gender no longer fits
    if (!this.name || regender) this.rollIfRolled();
  }

  /** Step 2's BACK: the class step, the class kept. */
  back(): void {
    this.step = "class";
  }

  /** The catalogue answered: its races in its order; Human chosen, or its first race. */
  catalogueRead(races: Race[]): void {
    this.races = races;
    if (races.length === 0) return this.catalogueFailed();
    this.catalogue = "ready";
    if (!races.some((r) => r.id === this.race)) {
      this.race = (races.find((r) => r.id === "human") ?? races[0]).id;
      if (this.name) this.rollIfRolled();
    }
    this.holdPicks();
  }

  catalogueFailed(): void {
    this.catalogue = "failed";
  }

  /** RETRY: the catalogue is read again. */
  retry(): void {
    this.catalogue = "loading";
  }

  /** The chosen race's catalogue entry; none until the catalogue is read. */
  chosenRace(): Race | undefined {
    return this.catalogue === "ready" ? this.races.find((r) => r.id === this.race) : undefined;
  }

  pickRace(id: string): void {
    if (id === this.race || !this.races.some((r) => r.id === id)) return;
    this.race = id;
    this.holdPicks();
    this.rollIfRolled();
  }

  /** A picker's press: the next or the previous of the chosen race's count, wrapping (R27). */
  stepAppearance(pick: AppearancePick, by: 1 | -1): void {
    const count = this.pickCount(pick);
    if (!count) return;
    this.picksChosen.add(pick);
    this.appearance[pick] = (((this.appearance[pick] + by) % count) + count) % count;
  }

  /** "Hairstyle 2 / 3": 1-based, of the chosen race's count; "" until the catalogue is read. */
  appearanceLabel(pick: AppearancePick): string {
    const count = this.pickCount(pick);
    return count ? `${PICK_WORDS[pick]} ${this.appearance[pick] + 1} / ${count}` : "";
  }

  /** A change of gender is the player's choice; pressing the one already chosen is none. */
  pickGender(gender: Gender): void {
    if (gender === this.gender) return;
    this.genderChosen = true;
    this.gender = gender;
    this.rollIfRolled();
  }

  /**
   * A name the player typed: trimmed and cut, and kept from then on. A blank one is ignored, and so
   * is the name already shown (the prompt OK'd as it opened): a rolled name stays a rolled one.
   */
  typeName(text: string): void {
    const name = text.trim().substring(0, NAME_MAX);
    if (!name || name === this.name) return;
    this.name = name;
    this.nameTyped = true;
  }

  /** REROLL: a name from the chosen race's and gender's list, a rolled one again. */
  reroll(): void {
    this.nameTyped = false;
    this.name = randomName(this.race, this.gender, this.roll);
  }

  /** CONFIRM CREATION: the spaced-name check first, as today; then only with the catalogue read. */
  confirm(): ConfirmOutcome {
    if (WHITESPACE.test(this.name)) return { kind: "refuse", line: NAME_ONE_WORD };
    if (!this.chosenRace()) return { kind: "hold" };
    return {
      kind: "send",
      name: this.name,
      className: this.className,
      choices: { race: this.race, gender: this.gender, appearance: { ...this.appearance } },
    };
  }

  /** The chosen race's count for a pick; 0 until the catalogue is read. */
  private pickCount(pick: AppearancePick): number {
    return this.chosenRace()?.[PICK_COUNTS[pick]] ?? 0;
  }

  /** Each pick held into the chosen race's range: kept where it fits, else its last (R29). */
  private holdPicks(): void {
    for (const pick of APPEARANCE_PICKS) {
      const count = this.pickCount(pick);
      if (count) this.appearance[pick] = Math.min(this.appearance[pick], count - 1);
    }
  }

  private rollIfRolled(): void {
    if (!this.nameTyped) this.reroll();
  }
}
