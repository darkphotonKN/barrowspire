import { describe, expect, it } from "vitest";
import { classDefaults } from "@/data/classDefaults";
import { RACE_NAMES } from "@/data/raceNames";
import { CreatorDraft } from "./creatorDraft";
import type { Race } from "./raceSelect";

const race = (id: string, name: string, b: [number, number, number, number]): Race => ({
  id,
  name,
  lore: `${name} lore.`,
  bonus: { strength: b[0], agility: b[1], intelligence: b[2], vitality: b[3] },
  hairstyles: 3,
  hairColours: 4,
  skinShades: 3,
});

/** The seed (FS-KHVYR R4), in its catalogue order. */
const RACES: Race[] = [
  race("human", "Human", [1, 1, 1, 1]),
  race("orc", "Orc", [3, 0, 0, 2]),
  race("dusk_elf", "Dusk Elf", [0, 2, 3, 0]),
  race("erfanthan", "Erfanthan", [0, 3, 0, 2]),
];

describe("CreatorDraft steps (FS-KHVYR R26, R29)", () => {
  it.each(["warrior", "mercenary", "archer", "mage"] as const)(
    "should open step 2 on the %s kept, a Human of the class's old gender and backfill picks",
    (key) => {
      const draft = new CreatorDraft();
      draft.pickClass(key);

      draft.next();

      const { gender, appearance } = classDefaults(key);
      expect(draft).toMatchObject({ step: "race", className: key, race: "human", gender, appearance });
      expect(RACE_NAMES.human[gender]).toContain(draft.name);
    },
  );

  it("should open on the class step with the warrior, and come back to it with the class kept", () => {
    const draft = new CreatorDraft();
    expect(draft).toMatchObject({ step: "class", className: "warrior" });
    draft.pickClass("archer");
    draft.next();

    draft.back();

    expect(draft).toMatchObject({ step: "class", className: "archer" });
  });

  it("should reset an untouched gender to the new class's, and keep one the player picked", () => {
    const untouched = new CreatorDraft();
    untouched.next();
    untouched.back();
    untouched.pickClass("mage");
    untouched.next();
    const picked = new CreatorDraft();
    picked.next();
    picked.pickGender("female");
    picked.back();
    picked.pickClass("mercenary");
    picked.next();

    expect(untouched.gender).toBe("female");
    expect(picked.gender).toBe("female");
  });

  it("should still reset the gender when the player pressed the one already chosen", () => {
    const draft = new CreatorDraft();
    draft.next();
    draft.pickGender("male");
    draft.back();
    draft.pickClass("mage");

    draft.next();

    expect(draft.gender).toBe("female");
  });
});

describe("CreatorDraft name (FS-KHVYR R32, user story 16)", () => {
  /** On step 2, the catalogue read: every race the seed has. */
  function onStep2() {
    const draft = new CreatorDraft();
    draft.catalogueRead(RACES);
    draft.next();
    return draft;
  }

  it("should reroll from the chosen race and gender", () => {
    const draft = onStep2();
    draft.pickRace("orc");
    draft.pickGender("female");

    for (let i = 0; i < 10; i++) {
      draft.reroll();
      expect(RACE_NAMES.orc.female).toContain(draft.name);
    }
  });

  it("should re-roll a rolled name on a race or a gender change", () => {
    const draft = onStep2();

    draft.pickRace("dusk_elf");
    expect(RACE_NAMES.dusk_elf.male).toContain(draft.name);
    draft.pickGender("female");
    expect(RACE_NAMES.dusk_elf.female).toContain(draft.name);
  });

  it("should keep a typed name through a race, a gender and a class change", () => {
    const draft = onStep2();
    draft.typeName("  Brannagh  ");

    draft.pickRace("orc");
    draft.pickGender("female");
    draft.back();
    draft.pickClass("mage");
    draft.next();

    expect(draft.name).toBe("Brannagh");
  });

  it("should keep re-rolling a rolled name when the name prompt is OK'd unchanged (user story 15)", () => {
    const draft = onStep2();

    draft.typeName(` ${draft.name} `);
    draft.pickRace("orc");

    expect(RACE_NAMES.orc.male).toContain(draft.name);
  });

  it("should cut a typed name to 16 and ignore a blank one", () => {
    const draft = onStep2();
    draft.typeName("Abcdefghijklmnopqrst");
    expect(draft.name).toBe("Abcdefghijklmnop");

    draft.typeName("   ");

    expect(draft.name).toBe("Abcdefghijklmnop");
  });

  it("should roll a name again once REROLL is pressed after typing, and follow the race again", () => {
    const draft = onStep2();
    draft.typeName("Brannagh");
    draft.reroll();

    draft.pickRace("erfanthan");

    expect(RACE_NAMES.erfanthan.male).toContain(draft.name);
  });
});

describe("CreatorDraft catalogue (FS-KHVYR R27, R28, Edge States)", () => {
  it("should be loading until the catalogue answers, then hold its races in order with Human chosen", () => {
    const draft = new CreatorDraft();
    expect(draft.catalogue).toBe("loading");

    draft.catalogueRead(RACES);

    expect(draft.catalogue).toBe("ready");
    expect(draft.races.map((r) => r.id)).toEqual(["human", "orc", "dusk_elf", "erfanthan"]);
    expect(draft.chosenRace()?.name).toBe("Human");
  });

  it("should choose the catalogue's first race when it has no Human", () => {
    const draft = new CreatorDraft();

    draft.catalogueRead(RACES.slice(1));

    expect(draft.race).toBe("orc");
  });

  it.each([
    ["failed", (d: CreatorDraft) => d.catalogueFailed()],
    ["answered empty", (d: CreatorDraft) => d.catalogueRead([])],
  ])("should choose no race when the read %s, and be loading again on RETRY", (_l, fail) => {
    const draft = new CreatorDraft();

    fail(draft);

    expect(draft.catalogue).toBe("failed");
    expect(draft.chosenRace()).toBeUndefined();
    draft.retry();
    expect(draft.catalogue).toBe("loading");
  });
});

describe("CreatorDraft appearance pickers (FS-KHVYR R27, R29)", () => {
  function onStep2(key: "warrior" | "mage" = "warrior", races: Race[] = RACES) {
    const draft = new CreatorDraft();
    draft.pickClass(key);
    draft.next();
    draft.catalogueRead(races);
    return draft;
  }

  it("should step each pick through the race's count and wrap, labelled 1-based", () => {
    const draft = onStep2("mage");
    expect(draft.appearance.hairstyle).toBe(2);
    expect(draft.appearanceLabel("hairstyle")).toBe("Hairstyle 3 / 3");

    draft.stepAppearance("hairstyle", 1);
    expect(draft.appearanceLabel("hairstyle")).toBe("Hairstyle 1 / 3");
    draft.stepAppearance("hairstyle", -1);
    draft.stepAppearance("hairColour", 1);
    draft.stepAppearance("hairColour", 1);
    draft.stepAppearance("skinShade", -1);

    expect(draft.appearance).toEqual({ hairstyle: 2, hairColour: 0, skinShade: 0 });
    expect(draft.appearanceLabel("hairColour")).toBe("Hair colour 1 / 4");
    expect(draft.appearanceLabel("skinShade")).toBe("Skin shade 1 / 3");
  });

  it("should hold each pick into the new race's range on a race change, and send the picks", () => {
    const narrow = { ...race("orc", "Orc", [3, 0, 0, 2]), hairstyles: 2, hairColours: 1 };
    const draft = onStep2("mage", [RACES[0], narrow]);
    draft.stepAppearance("skinShade", 1);

    draft.pickRace("orc");

    expect(draft.appearance).toEqual({ hairstyle: 1, hairColour: 0, skinShade: 2 });
    expect(draft.appearanceLabel("hairstyle")).toBe("Hairstyle 2 / 2");
    const sent = draft.confirm();
    expect(sent.kind === "send" && sent.choices.appearance).toEqual(draft.appearance);
  });

  it("should reset untouched picks to the new class's on a class change, and keep the ones picked", () => {
    const draft = onStep2("warrior");
    draft.stepAppearance("skinShade", 1);
    draft.back();
    draft.pickClass("mage");

    draft.next();

    expect(draft.appearance).toEqual({ ...classDefaults("mage").appearance, skinShade: 2 });
  });

  it("should offer no pick until the catalogue is read", () => {
    const draft = new CreatorDraft();
    draft.next();

    draft.stepAppearance("hairstyle", 1);

    expect(draft.appearance).toEqual(classDefaults("warrior").appearance);
    expect(draft.appearanceLabel("hairstyle")).toBe("");
  });
});

describe("CreatorDraft confirm (FS-KHVYR R30, FS-KCQ06 R18)", () => {
  function onStep2(key: "warrior" | "mage" = "warrior") {
    const draft = new CreatorDraft();
    draft.pickClass(key);
    draft.next();
    return draft;
  }

  it("should send the class, the name, the race, the gender and the class's picks", () => {
    const draft = onStep2("mage");
    draft.catalogueRead(RACES);
    draft.pickRace("orc");
    draft.typeName("Uzra");

    expect(draft.confirm()).toEqual({
      kind: "send",
      name: "Uzra",
      className: "mage",
      choices: { race: "orc", gender: "female", appearance: classDefaults("mage").appearance },
    });
  });

  it.each([
    ["loading", () => {}],
    ["failed", (d: CreatorDraft) => d.catalogueFailed()],
  ])("should send nothing while the catalogue is %s", (_l, state) => {
    const draft = onStep2();
    state(draft);

    expect(draft.confirm()).toEqual({ kind: "hold" });
  });

  it("should refuse a spaced name first, before the catalogue is read", () => {
    const draft = onStep2();
    draft.typeName("Dark Knight");

    expect(draft.confirm()).toEqual({ kind: "refuse", line: "A hero's name is one word." });
  });
});
