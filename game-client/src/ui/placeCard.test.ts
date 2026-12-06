import { describe, expect, it } from "vitest";
import type { FieldId } from "@/assets/types/client";
import { FIELD_IDS, FIELD_NAMES, type FieldDestination } from "@/scenes/hubGates";
import { floorCard } from "./floor";
import { PLACE_CARDS, placeCard, type CardWords } from "./placeCard";

// FS-PQ2TW §C R19, R23; ADR-0075 Decision 5. I-PQ2TW-1: the arrival card's words, one table.

describe("placeCard (FS-PQ2TW R19, R23)", () => {
  it("should give a climbed floor the words the climb has today", () => {
    for (const floor of [2, 3, 10, 12])
      for (const top of [false, true])
        expect(placeCard({ world: "run", floor, top })).toEqual(floorCard({ floor, top }));
  });

  // I-PQ2TW-3: the owner's own line for floor 1 (R19), whatever the run's height (R21)
  it.each([false, true])("should give floor 1 its own words, on the top floor %s", (top) => {
    expect(placeCard({ world: "run", floor: 1, top })).toEqual({
      title: "The First Floor",
      line: "The barrow takes you in.",
    });
  });

  it("should name the town by the screen's word for the hub", () => {
    expect(placeCard({ world: "hub" })).toEqual({
      title: "The Town",
      line: "The Spire's shadow lies on every roof.",
    });
  });

  it.each<[FieldId, string, string]>([
    ["gentle_meadows", "Gentle Meadows", "The grass is soft, and the Spire is far."],
    ["forlorn_fen", "The Forlorn Fen", "The fen took the village. Its dead walk the planks."],
    // FS-RSRDG §E R37's name
    ["ashmar_sands", "The Ashmar Sands", "Sand to every edge of the sky, and old kings asleep under it."],
    // FS-94CK3 §J R49's name
    ["greywold_barrens", "The Greywold Barrens", "Ash on the wind, and a castle whose dead still keep their oath."],
    // FS-94CK3 §J R49's names, tuned to fit the map-name plate (FS-56CKV E3)
    ["varnhold_hall", "Varnhold's Great Hall", "The feast is laid, and the guests have stood at their posts a long time."],
    ["varnhold_galleries", "Varnhold's Galleries", "Lord after lord looks down, and every one of them is waiting."],
    ["varnhold_quarters", "Varnhold's Royal Quarters", "The beds are made. No one has slept in them since oath-day."],
    ["varnhold_keep", "Varnhold's Keep", "At the top of the stair, the oath is still being kept."],
    // FS-RSRDG §E R37's names, the lower halls' tuned as Castle Varnhold's floors' are: "Tomb of the …, Lower
    // Hall" overflows the minimap's map-name plate (FS-56CKV §Change: Map name, E3), which wears this title too
    ["tomb_veiled_queen", "Tomb of the Veiled Queen", "She would not be seen in life. The dark keeps her wish."],
    ["tomb_scribe_priest_1", "Tomb of the Scribe-Priest", "Every name on these walls was written by one hand."],
    ["tomb_scribe_priest_2", "Scribe-Priest, Lower Hall", "Deeper down the ink is fresher. Someone is still writing."],
    ["tomb_nine_kings_1", "Tomb of the Nine Kings", "Nine kings swore to share one dark. The dark remembers."],
    ["tomb_nine_kings_2", "Nine Kings, Lower Hall", "The deepest dark under the sand, and the First of the Nine awake in it."],
    ["dev_test_room", "Dev Test Room", "Nothing here is kept."],
    // the dev cellar under the room (FS-JMQ16 §H R37)
    ["dev_cellar_1", "The Cellar", "Damp stone, and the dark close about you."],
    ["dev_cellar_2", "The Deep Cellar", "The stairs went down further than they should."],
  ])("should give the field %s its name and its line", (field, title, line) => {
    expect(placeCard({ world: "field", field })).toEqual({ title, line });
  });

  it("should title each field as its gate's signpost names it", () => {
    for (const [gate, id] of Object.entries(FIELD_IDS) as [FieldDestination, FieldId][])
      expect(PLACE_CARDS.field[id].title).toBe(FIELD_NAMES[gate]);
  });

  it("should not compile a table that leaves a field out", () => {
    const words: CardWords = { title: "A Place", line: "A line." };
    // @ts-expect-error a field id with no entry does not build (R23): the forest is missing
    const short: typeof PLACE_CARDS.field = { gentle_meadows: words, dev_test_room: words };
    expect(Object.keys(short)).toHaveLength(2);
  });

  it("should speak in the lore voice, never the sci-fi register", () => {
    const all = [PLACE_CARDS.hub, ...Object.values(PLACE_CARDS.field), PLACE_CARDS.firstFloor];
    for (const { title, line } of all)
      expect(`${title} ${line}`).not.toMatch(/sector|level|deploy|extraction|operator|uplink|void/i);
  });
});
