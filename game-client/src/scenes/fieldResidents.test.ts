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
});
