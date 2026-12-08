import { describe, expect, it } from "vitest";
import { personalLook, SPENT_PERSONAL_ALPHA } from "./personalContainer";

describe("personalLook (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9)", () => {
  it("should draw a spent one faint", () => {
    expect(personalLook("urn", true, true).alpha).toBe(SPENT_PERSONAL_ALPHA);
    expect(personalLook("sarcophagus", true, true).alpha).toBe(SPENT_PERSONAL_ALPHA);
    expect(SPENT_PERSONAL_ALPHA).toBeLessThan(1);
  });
});
