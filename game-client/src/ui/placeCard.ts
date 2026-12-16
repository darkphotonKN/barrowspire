/**
 * The arrival card's words (FS-PQ2TW §C R19, R23; ADR-0075 Decision 5): one table, total over the
 * places a player can arrive in. A place gets no card code of its own, only its entry here, and a
 * field id with no entry does not compile. Pure, so the copy is tested without a canvas.
 *
 * A run's floor 1 has its own row (R21); every floor above it is worked out from the floor by
 * `floorCard`, the climb's words (R22).
 */

import type { FieldId } from "@/assets/types/client";
import { floorCard } from "./floor";

/** What an arrival card says: the place's name, and one line under it in the lore voice. */
export interface CardWords {
  title: string;
  line: string;
}

/** A place a player arrives in: the town, a field, or a floor of a run. */
export type Place =
  | { world: "hub" }
  | { world: "field"; field: FieldId }
  | { world: "run"; floor: number; top: boolean };

/**
 * The town's, each field's and a run's first floor's words. The titles are the names the screen
 * already uses; floor 1's line is the owner's.
 */
export const PLACE_CARDS: { hub: CardWords; field: Record<FieldId, CardWords>; firstFloor: CardWords } = {
  hub: { title: "The Town", line: "The Spire's shadow lies on every roof." },
  field: {
    gentle_meadows: { title: "Gentle Meadows", line: "The grass is soft, and the Spire is far." },
    forlorn_fen: { title: "The Forlorn Fen", line: "The fen took the village. Its dead walk the planks." },
    // FS-W7RM2 §F R33
    wayfarers_road: { title: "The Wayfarers' Road", line: "Many walked this road. Fewer walk it now." },
    // FS-RSRDG §E R37's name
    ashmar_sands: { title: "The Ashmar Sands", line: "Sand to every edge of the sky, and old kings asleep under it." },
    // FS-R1SG7 §G R28: the Sands' hidden cleft gate wears this title too, though it is never drawn (§H R38)
    ain_veshan: { title: "Ain Veshan", line: "Veshani's spring. It has never once run dry." },
    // FS-94CK3 §J R49's name
    greywold_barrens: { title: "The Greywold Barrens", line: "Ash on the wind, and a castle whose dead still keep their oath." },
    // FS-94CK3 §J R49's names, tuned (its copy is a starting value): "Castle Varnhold: the …" overflows
    // the minimap's map-name plate (FS-56CKV §Change: Map name, E3), which wears this title too
    varnhold_hall: { title: "Varnhold's Great Hall", line: "The feast is laid, and the guests have stood at their posts a long time." },
    varnhold_galleries: { title: "Varnhold's Galleries", line: "Lord after lord looks down, and every one of them is waiting." },
    varnhold_quarters: { title: "Varnhold's Royal Quarters", line: "The beds are made. No one has slept in them since oath-day." },
    varnhold_keep: { title: "Varnhold's Keep", line: "At the top of the stair, the oath is still being kept." },
    // FS-RSRDG §E R37's names, the lower halls' tuned as Castle Varnhold's floors' are: "Tomb of the …, Lower
    // Hall" overflows the minimap's map-name plate (FS-56CKV §Change: Map name, E3), which wears this title too
    tomb_veiled_queen: { title: "Tomb of the Veiled Queen", line: "She would not be seen in life. The dark keeps her wish." },
    tomb_scribe_priest_1: { title: "Tomb of the Scribe-Priest", line: "Every name on these walls was written by one hand." },
    tomb_scribe_priest_2: { title: "Scribe-Priest, Lower Hall", line: "Deeper down the ink is fresher. Someone is still writing." },
    tomb_nine_kings_1: { title: "Tomb of the Nine Kings", line: "Nine kings swore to share one dark. The dark remembers." },
    tomb_nine_kings_2: { title: "Nine Kings, Lower Hall", line: "The deepest dark under the sand, and the First of the Nine awake in it." },
    dev_test_room: { title: "Dev Test Room", line: "Nothing here is kept." },
    // the dev cellar under the dev test room (FS-JMQ16 §H R37)
    dev_cellar_1: { title: "The Cellar", line: "Damp stone, and the dark close about you." },
    dev_cellar_2: { title: "The Deep Cellar", line: "The stairs went down further than they should." },
  },
  firstFloor: { title: "The First Floor", line: "The barrow takes you in." },
};

/**
 * What the screen calls a field (FS-JMQ16 D2, §H R33): its card's title, so the card, the map
 * name and a signpost naming the field never disagree. Field ids themselves never reach the screen.
 */
export function fieldName(field: FieldId): string {
  return PLACE_CARDS.field[field].title;
}

/** The words of the card an arrival in `place` plays. */
export function placeCard(place: Place): CardWords {
  switch (place.world) {
    case "hub":
      return PLACE_CARDS.hub;
    case "field":
      return PLACE_CARDS.field[place.field];
    case "run":
      // floor 1 is never climbed to, whatever the run's height (R21): arrived on, or come back down to
      // by the stairs down (FS-2A6D8 §G R38), it keeps its own words
      return place.floor === 1 ? PLACE_CARDS.firstFloor : floorCard(place);
  }
}
