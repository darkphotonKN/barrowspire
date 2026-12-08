import { describe, expect, it } from "vitest";
import {
  PARTY_ENTER_REFUSALS,
  PARTY_NOTICE_COPY,
  partyEnterDoorText,
  partyNoticeText,
  readyCheckCancelText,
} from "./partyNotice";

// FS-R82NV §Requirements R31, R36, as amended by FS-NCC9J R29: every party_notice code has words.

describe("partyNoticeText (FS-R82NV R36, FS-NCC9J R29)", () => {
  it.each(Object.keys(PARTY_NOTICE_COPY))("should word the %s code, so nothing unworded is shown", (code) => {
    expect(partyNoticeText({ code, name: "Wren" })).toEqual(expect.any(String));
  });

  it("should word every code that refuses a party_enter (FS-BJNYC R5)", () => {
    for (const code of PARTY_ENTER_REFUSALS) expect(Object.hasOwn(PARTY_NOTICE_COPY, code)).toBe(true);
  });

  it("should fall back to a bare subject when a named code arrives without its name", () => {
    expect(partyNoticeText({ code: "declined" })).toBe("Someone declines.");
  });

  it("should return null for a code it has no copy for, so nothing unworded is shown", () => {
    expect(partyNoticeText({ code: "brand_new" })).toBeNull();
  });
});

// FS-BJNYC R22, §Copy: party_enter's not_in_town names every member not in the town, and still reads
// with no names.
describe("partyNoticeText for party_enter's refusals (FS-BJNYC R22, §Copy)", () => {
  it("should still read when not_in_town arrives with no names", () => {
    expect(partyNoticeText({ code: "not_in_town" })).toBe("Someone is not in the town.");
    expect(partyNoticeText({ code: "not_in_town", names: [" ", ""] })).toBe("Someone is not in the town.");
  });
});

// FS-BJNYC R22, §Copy door rows: the door keys its words by the action pressed, so every door code has words.
describe("partyEnterDoorText (FS-BJNYC R22, §Copy door rows)", () => {
  it.each(["not_member", "not_leader", "too_few", "locked", "checking", "not_at_gate", "not_in_town", "unavailable"])(
    "should word the %s door refusal",
    (code) => {
      expect(partyEnterDoorText({ code, names: ["Wren"] })).toEqual(expect.any(String));
    },
  );

  it("should leave the chat's words for the shared codes as they are", () => {
    expect(partyNoticeText({ code: "not_member" })).toBe("They are not in your party.");
    expect(partyNoticeText({ code: "not_leader" })).toBe("Only the leader may do that.");
  });

  it("should return null for a code with no words, so the door says nothing unworded", () => {
    expect(partyEnterDoorText({ code: "brand_new" })).toBeNull();
  });
});

// FS-BJNYC R22, R26, §Copy (cancelled rows). I-BJNYC-5: why a ready check was cancelled.
describe("readyCheckCancelText (FS-BJNYC §Copy: a cancelled ready check, in words)", () => {
  it("should word every named reason, and say nothing for a reason it has no words for", () => {
    expect(readyCheckCancelText("declined", ["Wren"])).toEqual(expect.any(String));
    expect(readyCheckCancelText("bored", ["Wren"])).toBeNull();
    expect(readyCheckCancelText(undefined, [])).toBeNull();
  });

  it("should fall back to a bare subject when the names are blank", () => {
    expect(readyCheckCancelText("failed", ["  "])).toBe(readyCheckCancelText("failed", []));
  });
});
