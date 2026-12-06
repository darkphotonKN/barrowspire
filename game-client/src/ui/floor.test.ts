import { describe, expect, it } from "vitest";
import {
  CONTAINER_GUARDED,
  floorCard,
  floorChanged,
  floorLabel,
  isTopFloor,
  lateFrame,
  sameFloorChange,
  refusesContainer,
  showsFloorLine,
} from "./floor";

describe("floorLabel (FS-M8CSE R7)", () => {
  it.each([1, 3, 4, 10])("should read floor %i with no total", (floor) => {
    expect(floorLabel({ floor })).toBe(`Floor ${floor}`);
  });

  it("should have nothing to show in the hub, where there is no floor", () => {
    expect(floorLabel({})).toBeNull();
  });
});

// FS-56CKV §Change: Map name, E9 as amended 2026-11-12 (owner: "地城樓層顯示兩次 拿掉下面的")
describe("showsFloorLine (FS-56CKV §Change: Map name, E9)", () => {
  it.each<[string, number | undefined, number | undefined, boolean]>([
    ["floor 1 with its map name up", 1, 1, false],
    ["floor 3 with its map name up", 3, 3, false],
    ["a floor with no map name (no regions, or its map not yet in)", 2, undefined, true],
    ["a floor another floor's name still names", 2, 1, true],
    ["no floor at all (the hub)", undefined, undefined, false],
  ])("should answer %s: %s named %s → %s", (_what, floor, named, shown) => {
    expect(showsFloorLine(floor, named)).toBe(shown);
  });
});

describe("a guarded chest's refusal (FS-KE075 §J R60)", () => {
  const guarded = { success: false, message: "its guards still stand", reason: CONTAINER_GUARDED };

  // its words are a lore line now (FS-XWHZP R16, loreCopy.test.ts)
  it("should close the chest only on that refusal", () => {
    expect(refusesContainer(guarded)).toBe(true);
    expect(refusesContainer({ success: false, message: "too far away to interact" })).toBe(false);
    expect(refusesContainer({ success: true, message: "", reason: CONTAINER_GUARDED })).toBe(false);
    expect(refusesContainer({ success: false, message: "", reason: "party_not_gathered" })).toBe(false);
  });
});

// FS-2A6D8 §G R38 (I-2A6D8-4): a floor change is a later `floor_change` count, either way; an older server's,
// which sends no floor_change, is a higher floor (FS-F6F88 req 28)
describe("floorChanged (FS-2A6D8 §G R38, FS-F6F88 req 28, 32)", () => {
  it.each([
    ["a later floor change on a higher floor", { floor: 2, floor_change: 1 }, { floor: 3, floor_change: 2 }, true],
    ["a later floor change on a lower floor (the stairs down)", { floor: 3, floor_change: 2 }, { floor: 2, floor_change: 3 }, true],
    ["the same floor change", { floor: 2, floor_change: 3 }, { floor: 2, floor_change: 3 }, false],
    ["an earlier floor change, whatever its floor", { floor: 2, floor_change: 3 }, { floor: 3, floor_change: 2 }, false],
    ["an older server's higher floor", { floor: 1 }, { floor: 2 }, true],
    ["an older server's same floor", { floor: 2 }, { floor: 2 }, false],
    ["an older server's lower floor", { floor: 3 }, { floor: 1 }, false],
    ["a broadcast with no floor (the hub)", { floor: 2, floor_change: 1 }, {}, false],
  ])("should answer %s", (_what, held, incoming, changed) => {
    expect(floorChanged(held, incoming)).toBe(changed);
  });

  it("should take the first broadcast after a (re)connect as the baseline, not a change", () => {
    expect(floorChanged(undefined, { floor: 2, floor_change: 4 })).toBe(false);
    expect(floorChanged(undefined, { floor: 3 })).toBe(false);
  });
});

describe("lateFrame (FS-2A6D8 §G R38, FS-KE075 §H.40–§H.41)", () => {
  it.each([
    ["an earlier floor change on a lower floor", { floor: 3, floor_change: 2 }, { floor: 2, floor_change: 1 }, true],
    ["an earlier floor change on a higher floor (from before the stairs down)", { floor: 2, floor_change: 3 }, { floor: 3, floor_change: 2 }, true],
    ["the same floor change", { floor: 2, floor_change: 3 }, { floor: 2, floor_change: 3 }, false],
    ["a later floor change on a lower floor", { floor: 3, floor_change: 2 }, { floor: 2, floor_change: 3 }, false],
    ["an older server's lower floor", { floor: 2 }, { floor: 1 }, true],
    ["an older server's higher floor", { floor: 2 }, { floor: 3 }, false],
    ["a broadcast with no floor (the hub)", { floor: 2 }, {}, false],
  ])("should answer %s", (_what, held, incoming, late) => {
    expect(lateFrame(held, incoming)).toBe(late);
  });

  it("should hold nothing late before anything is held", () => {
    expect(lateFrame(undefined, { floor: 1, floor_change: 1 })).toBe(false);
  });
});

describe("sameFloorChange (FS-2A6D8 §F R35)", () => {
  it("should fit a map to a state of its own floor change, and not to an earlier visit's on the same floor", () => {
    expect(sameFloorChange({ floor: 2, floor_change: 3 }, { floor: 2, floor_change: 3 })).toBe(true);
    expect(sameFloorChange({ floor: 2, floor_change: 1 }, { floor: 2, floor_change: 3 })).toBe(false);
  });

  it("should fit by the floor alone where either side has no floor_change (an older server)", () => {
    expect(sameFloorChange({ floor: 2 }, { floor: 2, floor_change: 3 })).toBe(true);
    expect(sameFloorChange({ floor: 2 }, { floor: 3 })).toBe(false);
    expect(sameFloorChange({ floor: 2 }, {})).toBe(false);
  });
});

describe("isTopFloor (FS-M8CSE R8)", () => {
  it("should read an empty stairs list as the top floor", () => {
    expect(isTopFloor({ stairs: [] })).toBe(true);
  });

  it("should not read a floor with a stair as the top", () => {
    expect(isTopFloor({ stairs: [{ entity_id: "st", position: { x: 1, y: 2 } }] })).toBe(false);
  });

  it("should not read an absent list as the top: the hub has no stairs at all", () => {
    expect(isTopFloor({})).toBe(false);
  });
});

describe("floorCard (FS-F6F88 req 32, FS-M8CSE R9)", () => {
  it("should name the floor the party has climbed to in words", () => {
    expect(floorCard({ floor: 2, top: false }).title).toBe("The Second Floor");
    expect(floorCard({ floor: 3, top: true }).title).toBe("The Third Floor");
  });

  it("should warn of worse to come below the top", () => {
    expect(floorCard({ floor: 3, top: false }).line).toBe("The dead walk heavier here.");
  });

  it("should say the stair ends at the top, on whichever floor that is", () => {
    for (const floor of [3, 7, 10])
      expect(floorCard({ floor, top: true }).line).toBe(
        "No stair climbs higher. Only the way out remains.",
      );
  });

  it("should fall back to the number past the floors it has words for", () => {
    expect(floorCard({ floor: 12, top: true }).title).toBe("Floor 12");
  });

  it("should read floor 10 as any top floor (R10)", () => {
    expect(floorCard({ floor: 10, top: true })).toEqual({
      title: "The Tenth Floor",
      line: floorCard({ floor: 3, top: true }).line,
    });
  });

  it("should speak in the lore voice, never the sci-fi register", () => {
    for (const floor of [1, 2, 3])
      for (const top of [false, true]) {
        const { title, line } = floorCard({ floor, top });
        expect(`${title} ${line}`).not.toMatch(/sector|level|deploy|extraction|operator/i);
      }
  });
});
