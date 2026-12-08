import { describe, expect, it } from "vitest";
import { characterTitle, nameplateTitle, roleName, specializationOf } from "./specializations";

describe("roleName: the one name a role is shown by (FS-E1ZDG §Change: The specialization name replaces the class name, N1)", () => {
  it("should name a character by its class before the pick (N5)", () => {
    expect(roleName("warrior", undefined)).toBe("Warrior");
    expect(roleName("Archer", undefined)).toBe("Archer");
  });

  it("should name a character by its class for an id it does not know (§Edge States)", () => {
    expect(roleName("warrior", "paladin")).toBe("Warrior");
    expect(roleName("warrior", "toString")).toBe("Warrior");
  });

  it("should name a character by its class for a spec of another class (§Edge States)", () => {
    expect(roleName("warrior", "pyromancer")).toBe("Warrior");
  });

  it("should name a class it does not know by its key in title case", () => {
    expect(roleName("bard", undefined)).toBe("Bard");
  });
});

describe("characterTitle: the spec name alone, once specialized (N2)", () => {
  it("should give no title before the pick", () => {
    expect(characterTitle("warrior", undefined)).toBeUndefined();
  });

  it("should give no title for an id it does not know (§Edge States)", () => {
    expect(characterTitle("warrior", "paladin")).toBeUndefined();
    expect(characterTitle("warrior", "toString")).toBeUndefined();
  });

  it("should give no title for a spec of another class (§Edge States)", () => {
    expect(characterTitle("warrior", "pyromancer")).toBeUndefined();
  });
});

describe("nameplateTitle (FS-E1ZDG §K.41, N3: one rule for the three worlds)", () => {
  it("should give the player's title line, the spec name alone, from the world state", () => {
    expect(nameplateTitle({ class: "warrior", specialization: "berserker" })).toBe("Berserker");
    expect(nameplateTitle({ class: "Archer", specialization: "shadow_ranger" })).toBe("Shadow Ranger");
  });

  it("should give no line before the pick, for an unknown id, or for another class's", () => {
    expect(nameplateTitle({ class: "warrior" })).toBeUndefined();
    expect(nameplateTitle({ class: "warrior", specialization: "paladin" })).toBeUndefined();
    expect(nameplateTitle({ class: "warrior", specialization: "pyromancer" })).toBeUndefined();
  });
});

describe("specializationOf (FS-E1ZDG §Edge States)", () => {
  it("should name a spec of the class", () => {
    expect(specializationOf("archer", "shadow_ranger")).toBe("shadow_ranger");
    expect(specializationOf("ARCHER", "hunter")).toBe("hunter");
  });

  it("should name none for no spec, an unknown id, or another class's", () => {
    expect(specializationOf("archer", undefined)).toBeUndefined();
    expect(specializationOf("archer", "constructor")).toBeUndefined();
    expect(specializationOf("archer", "berserker")).toBeUndefined();
  });
});
