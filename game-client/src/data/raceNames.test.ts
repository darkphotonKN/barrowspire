import { describe, expect, it } from "vitest";
import { RACE_NAMES, randomName } from "./raceNames";

describe("randomName (FS-KHVYR R32)", () => {
  it("should draw from the race and gender's own list", () => {
    for (let i = 0; i < 20; i++) expect(RACE_NAMES.orc.female).toContain(randomName("orc", "female"));
  });

  it("should reach every name on the list", () => {
    const list = RACE_NAMES.dusk_elf.male;
    const drawn = list.map((_, i) => randomName("dusk_elf", "male", () => i / list.length));
    expect(drawn).toEqual(list);
  });

  it("should fall back to Human's list for that gender on a race with no list", () => {
    for (let i = 0; i < 20; i++) expect(RACE_NAMES.human.female).toContain(randomName("drowned_folk", "female"));
  });
});

describe("RACE_NAMES (FS-KHVYR R32, FS-KCQ06)", () => {
  it("should list the four races, both genders, none empty", () => {
    expect(Object.keys(RACE_NAMES).sort()).toEqual(["dusk_elf", "erfanthan", "human", "orc"]);
    for (const [race, lists] of Object.entries(RACE_NAMES))
      for (const gender of ["male", "female"] as const) expect(lists[gender].length, `${race} ${gender}`).toBeGreaterThan(0);
  });

  it("should hold only one-word names of at most 16 characters", () => {
    for (const lists of Object.values(RACE_NAMES))
      for (const name of [...lists.male, ...lists.female]) {
        expect(name, name).toMatch(/^\S+$/u);
        expect(name.length, name).toBeLessThanOrEqual(16);
      }
  });
});
