import { describe, expect, it } from "vitest";
import { personalLook, SPENT_PERSONAL_ALPHA } from "./personalContainer";

describe("personalLook (FS-RSRDG §Change: Tomb loot 2026-12-06 TL9)", () => {
  it("should draw the urn on the tomb kit's urn sheet, closed until opened, as a sack is", () => {
    expect(personalLook("urn", false, false)).toEqual({ sheet: "tomb_urn", frame: "closed", fallback: "sack_closed", alpha: 1 });
    expect(personalLook("urn", true, false)).toMatchObject({ sheet: "tomb_urn", frame: "open", alpha: 1 });
  });

  it("should draw the sarcophagus open, as the dressing it stands in place of, opened or not", () => {
    expect(personalLook("sarcophagus", false, false)).toMatchObject({ sheet: "sarcophagus", frame: "open", alpha: 1 });
    expect(personalLook("sarcophagus", true, false).frame).toBe("open");
  });

  it("should draw a spent one faint", () => {
    expect(personalLook("urn", true, true).alpha).toBe(SPENT_PERSONAL_ALPHA);
    expect(personalLook("sarcophagus", true, true).alpha).toBe(SPENT_PERSONAL_ALPHA);
    expect(SPENT_PERSONAL_ALPHA).toBeLessThan(1);
  });
});
