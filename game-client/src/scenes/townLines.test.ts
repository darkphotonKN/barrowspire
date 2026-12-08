import { describe, expect, it } from "vitest";
import { HUB_FIXED_RESIDENTS } from "@/render/world/hubInteriors";
import { TOWN_LINES, townLines } from "./townLines";

describe("townLines (FS-B0H2D R27)", () => {
  it.each(["Nobody", "alewife", "", "toString", "constructor"])(
    "should have nothing for %j, which falls back to a resident's line",
    (name) => {
      expect(townLines(name)).toBeUndefined();
    },
  );

  it("should key exactly the fixed residents the server places, by their exact name", () => {
    expect(Object.keys(TOWN_LINES).sort()).toEqual(HUB_FIXED_RESIDENTS.map((r) => r.name).sort());
  });

  it("should keep every passage non-empty and every telling within one to four passages", () => {
    for (const { passages } of Object.values(TOWN_LINES)) {
      expect(passages.length).toBeGreaterThanOrEqual(1);
      expect(passages.length).toBeLessThanOrEqual(4);
      for (const passage of passages) expect(passage.trim()).not.toBe("");
    }
  });

  it("should name the Fen, never the Forest that is gone (FS-T1V3G R39)", () => {
    for (const { passages } of Object.values(TOWN_LINES)) {
      for (const passage of passages) expect(passage).not.toMatch(/forest/i);
    }
  });

  it("should call players players, never delvers", () => {
    for (const { passages } of Object.values(TOWN_LINES)) {
      for (const passage of passages) expect(passage).not.toMatch(/delver/i);
    }
  });
});
