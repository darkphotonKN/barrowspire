import { describe, expect, it } from "vitest";
import { FIELD_IDS, FIELD_NAMES, type FieldDestination } from "@/scenes/hubGates";
import type { FieldId } from "@/assets/types/client";
import { floorCard } from "./floor";
import { PLACE_CARDS, placeCard } from "./placeCard";

// FS-PQ2TW §C R19, R23; ADR-0075 Decision 5. I-PQ2TW-1: the arrival card's words, one table.

describe("placeCard (FS-PQ2TW R19, R23)", () => {
  it("should give a climbed floor the words the climb has today", () => {
    for (const floor of [2, 3, 10, 12])
      for (const top of [false, true])
        expect(placeCard({ world: "run", floor, top })).toEqual(floorCard({ floor, top }));
  });

  it("should give every field a title and a line", () => {
    for (const field of Object.values(FIELD_IDS) as FieldId[]) {
      const card = placeCard({ world: "field", field });
      expect(card.title).not.toBe("");
      expect(card.line).not.toBe("");
    }
  });

  it("should title each field as its gate's signpost names it", () => {
    for (const [gate, id] of Object.entries(FIELD_IDS) as [FieldDestination, FieldId][])
      expect(PLACE_CARDS.field[id].title).toBe(FIELD_NAMES[gate]);
  });

  it("should name Ain Veshan for its spring, and never say how it runs (FS-R1SG7 §G R28)", () => {
    expect(placeCard({ world: "field", field: "ain_veshan" })).toEqual({
      title: "Ain Veshan",
      line: "Veshani's spring. It has never once run dry.",
    });
  });
});
