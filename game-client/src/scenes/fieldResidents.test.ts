import { describe, expect, it } from "vitest";
import { FIELD_RESIDENTS, SILENT_RESIDENT, fieldResident } from "./fieldResidents";

// FS-6J5F3 §B R14, R17, §E R33: a field resident's lines, keyed by the exact name the server gives them.

describe("fieldResident (FS-6J5F3 R14, R17)", () => {
  // FS-94CK3 OR12, §I R47, R48: the Barrens' Gatewarden's shade speaks at most two lines a passage
  it("should keep the Gatewarden's passages to two lines each, with no em dash and nothing that says his lord is dead", () => {
    const warden = fieldResident("Gatewarden");
    expect(warden.lines.passages.length).toBeGreaterThanOrEqual(1);
    for (const passage of warden.lines.passages) {
      expect(passage.split("\n").length, passage).toBeLessThanOrEqual(2);
      expect(passage, passage).not.toMatch(/—|\bdead\b|\bdied\b|\bshut\b/i);
    }
  });

  it("should give a resident with no entry the silent lines", () => {
    expect(fieldResident("Nobody Known").lines).toBe(SILENT_RESIDENT);
    expect(SILENT_RESIDENT.passages).toHaveLength(1);
  });

  it("should key by exact name, never by a prototype's keys", () => {
    expect(fieldResident("old mosswick").lines).toBe(SILENT_RESIDENT);
    expect(fieldResident("toString").lines).toBe(SILENT_RESIDENT);
  });

  it("should hold one to six passages for every resident in the table", () => {
    for (const [name, entry] of Object.entries(FIELD_RESIDENTS)) {
      expect(entry.passages.length, name).toBeGreaterThanOrEqual(1);
      expect(entry.passages.length, name).toBeLessThanOrEqual(6);
    }
  });

  // FS-R1SG7 §F R22: Ain Veshan's five, keyed by the names `ain_veshan_map.go` gives them
  it.each([
    ["Tamsa", "Keeper of the Spring", "w", 6],
    ["Kemmat", "Well-digger", "w", 5],
    ["Master Ferrand", "Map-maker", "w", 6],
    ["Old Yessa", "Eldest of Ain Veshan", "e", 5],
    ["Nim", "Child of the spring", "n", 4],
  ] as const)("should give %s of Ain Veshan the role %s, facing %s, and %i passages (FS-R1SG7 R22)", (name, role, facing, count) => {
    const resident = fieldResident(name);
    expect(resident.lines.role).toBe(role);
    expect(resident.facing).toBe(facing);
    expect(resident.lines.passages).toHaveLength(count);
  });

  // FS-R1SG7 §F R23: Ishra's one hint at the town closes her sixth passage, never a seventh (R17's cap)
  it("should close Ishra's sixth passage on the hint at water where the dunes stand tallest, and keep her six", () => {
    const ishra = fieldResident("Ishra").lines.passages;
    expect(ishra).toHaveLength(6);
    expect(ishra[5]).toBe(
      "North is the Road and the cold country. South is only sand, and sand forgets everything. Some say there is water where the dunes stand tallest. Some say a great many things.",
    );
  });

  // FS-R1SG7 §G R31: a child at an adult's height reads wrong in the wrong way
  it("should draw Nim at 0.72 and leave every other resident at its baked size", () => {
    expect(fieldResident("Nim").scale).toBe(0.72);
    for (const name of Object.keys(FIELD_RESIDENTS).filter((n) => n !== "Nim")) {
      expect(fieldResident(name).scale, name).toBeUndefined();
    }
  });
});
