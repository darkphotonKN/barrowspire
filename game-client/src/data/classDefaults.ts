/**
 * The class defaults (FS-KHVYR R10): the race, gender and appearance a character of each class
 * had before the creator offered them, the choices that draw today's figure. The one client source
 * for the creator's starting picks (R29) and for the legacy local import (R31), and the same values
 * character-service's migration backfilled, so nobody's character changes on ship day.
 */

import type { components } from "@/api/generated/schema";
import type { ClassKey } from "./classLore";

export type Appearance = components["schemas"]["Appearance"];
export type Gender = components["schemas"]["Character"]["gender"];

/** What the creator chooses beside the class and the name; fixed once the character is made. */
export interface CharacterChoices {
  race: string;
  gender: Gender;
  appearance: Appearance;
}

/** 0-based picks into FS-4X983's Human lists: hair colour 2 is dark, skin shade 1 today's tone. */
const appearance = (hairstyle: number): Appearance => ({ hairstyle, hairColour: 2, skinShade: 1 });

const CLASS_DEFAULTS: Record<ClassKey, CharacterChoices> = {
  warrior: { race: "human", gender: "male", appearance: appearance(0) },
  mercenary: { race: "human", gender: "male", appearance: appearance(1) },
  archer: { race: "human", gender: "female", appearance: appearance(1) },
  mage: { race: "human", gender: "female", appearance: appearance(2) },
};

/** A class the table does not name gets the backfill's "any other" row: a Human man, 0/2/1. */
const ANY_OTHER: CharacterChoices = { race: "human", gender: "male", appearance: appearance(0) };

/** The class's defaults, a fresh copy, so a caller may change it freely. */
export function classDefaults(className: string): CharacterChoices {
  const d = CLASS_DEFAULTS[className as ClassKey] ?? ANY_OTHER;
  return { ...d, appearance: { ...d.appearance } };
}
