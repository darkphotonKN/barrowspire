/**
 * Random names per race and gender (FS-KHVYR R32): what the creator's REROLL and first name draw
 * from. Every name is one word of at most 16 characters (FS-KCQ06; the creator's cut).
 */

import type { Gender } from "./classDefaults";

type NameLists = Record<Gender, readonly string[]>;

export const RACE_NAMES: Record<string, NameLists> = {
  // the barrow-folk: plain names off the old field
  human: {
    male: ["Gareth", "Osric", "Tharon", "Ulric", "Corvane", "Aldric"],
    female: ["Maelis", "Fallon", "Hild", "Isolde", "Wenna", "Elsabet"],
  },
  // clan-reavers out of the burnt hills
  orc: {
    male: ["Thrag", "Brannoch", "Hask", "Urzog", "Krull", "Morgash"],
    female: ["Vesh", "Grisha", "Uzra", "Sharog", "Yagra", "Murza"],
  },
  // high-born of the twilight court
  dusk_elf: {
    male: ["Kaelen", "Sylvan", "Aelthir", "Vaelor", "Caelith", "Ithrandel"],
    female: ["Lirael", "Sereth", "Ysolde", "Nimariel", "Vespera", "Evaine"],
  },
  // up from the deep places, grey as the Spire's stone
  erfanthan: {
    male: ["Mordaunt", "Orvek", "Thessal", "Gaunvar", "Skeld", "Ivarn"],
    female: ["Ashka", "Veyl", "Sorrin", "Ilvenne", "Quessa", "Dravh"],
  },
};

/** A name from the race's list for that gender; a race with no list draws from Human's. */
export function randomName(race: string, gender: Gender, roll: () => number = Math.random): string {
  const names = (RACE_NAMES[race] ?? RACE_NAMES.human)[gender];
  return names[Math.floor(roll() * names.length)];
}
