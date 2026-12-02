import { describe, expect, it } from "vitest";
import { FAMILIES } from "./families";

describe("tracked families (FS-1819Q R3)", () => {
  it("should list exactly effects, item icons, the tree's colours (FS-8RZ51 L13) the page roundels (FS-X2CMM R46) the open tome (FS-X2CMM §Change: the open tome), the resource bars, the tutorial cards (FS-PG5A4 R9) and the run's map marks (FS-310T5 R27)", () => {
    expect([...FAMILIES]).toEqual(["effects", "item-icons", "tree-colours", "page-roundels", "open-tome", "resource-bars", "tutorial-cards", "map-marks"]);
  });
});
