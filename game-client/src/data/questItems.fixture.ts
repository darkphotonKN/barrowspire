/**
 * Test fixture: quest definitions with quest items (FS-JSMBB), for the tests of what the client draws from
 * them while no shipped quest has any. Shaped as the golden carries them: a collecting objective's label is
 * its item's name, with its source line; no collect chance.
 */

import { questDefinition, type QuestDef } from "./quests";

const quest = (over: Partial<QuestDef> & Pick<QuestDef, "id" | "name" | "objectives" | "quest_items">): QuestDef => ({
  description: "A quest of the fixture.",
  giver: "herbwife",
  turn_in: "herbwife",
  poster: "",
  cadence: "",
  rarity: "",
  summary: "",
  prerequisites: { quests: [], min_level: 0, max_level: 0 },
  in_order: false,
  rewards: { gold: 40, experience: 0, items: [] },
  quest_lines: { offer: ["Take this."], turn_in: ["Good."] },
  ...over,
});

/** A delivery quest done in order: carry the letter to the Confessor (its delivering step), then return. */
export const LETTER_QUEST = quest({
  id: "fixture_letter",
  name: "A Sealed Letter",
  in_order: true,
  objectives: [
    {
      label: "Carry the letter to the Confessor",
      count: 1,
      kind: "npc_talked",
      filter: { npc: "confessor" },
      line: ["A letter? From her?"],
      note: "The Confessor took the letter.",
      delivers: "sealed_letter",
    },
    { label: "Return to the Herbwife", count: 1, kind: "npc_talked", filter: { npc: "herbwife" }, line: ["He took it?"], note: "Done." },
  ],
  quest_items: [{ id: "sealed_letter", name: "Sealed Letter", description: "Wax over the fold, unbroken.", icon: "scroll" }],
});

/** A delivery quest whose one objective delivers: handing it over makes the quest ready. */
export const PARCEL_QUEST = quest({
  id: "fixture_parcel",
  name: "The Herb Parcel",
  objectives: [
    {
      label: "Bring the parcel to the Ploughman",
      count: 1,
      kind: "npc_talked",
      filter: { npc: "ploughman" },
      line: ["Herbs. For the boy."],
      note: "The Ploughman has his herbs.",
      delivers: "herb_parcel",
    },
  ],
  quest_items: [{ id: "herb_parcel", name: "Herb Parcel", description: "Bitter leaves in cloth.", icon: "pouch" }],
});

/** A collection quest: 5 Boar Hides, and a talk beside it that carries nothing. */
export const HIDES_QUEST = quest({
  id: "fixture_hides",
  name: "Hides for the Ploughman",
  giver: "ploughman",
  turn_in: "ploughman",
  objectives: [
    {
      label: "Boar Hide",
      count: 5,
      kind: "monster_killed",
      filter: { monster: "boar", place: "gentle_meadows" },
      note: "Five hides, stiff with blood.",
      collects: "boar_hide",
      source: "Dropped by boars in the Gentle Meadows.",
    },
    { label: "Tell the Herbwife", count: 1, kind: "npc_talked", filter: { npc: "herbwife" }, line: ["Hides?"], note: "She knows." },
  ],
  quest_items: [{ id: "boar_hide", name: "Boar Hide", description: "Coarse and rank.", icon: "hide" }],
});

/** Two items in one quest, in the definition's order: a collected one listed before a delivered one. */
export const TWO_ITEMS_QUEST = quest({
  id: "fixture_two_items",
  name: "Fangs and a Key",
  objectives: [
    { label: "Give the Confessor the key", count: 1, kind: "npc_talked", filter: { npc: "confessor" }, line: ["The key."], note: "Key given.", delivers: "old_key" },
    {
      label: "Wolf Fang",
      count: 3,
      kind: "monster_killed",
      filter: { monster: "wolf" },
      note: "Three fangs.",
      collects: "wolf_fang",
      source: "Pulled from wolves on the Wayfarers' Road.",
    },
  ],
  quest_items: [
    { id: "wolf_fang", name: "Wolf Fang", description: "Yellow and cracked.", icon: "generic" },
    { id: "old_key", name: "Old Key", description: "Iron, rust at the bit.", icon: "key" },
  ],
});

export const QUEST_ITEM_FIXTURES: readonly QuestDef[] = [LETTER_QUEST, PARCEL_QUEST, HIDES_QUEST, TWO_ITEMS_QUEST];

const BY_ID = new Map(QUEST_ITEM_FIXTURES.map((q) => [q.id, q]));

/** The fixture's quests, then the golden's: a selector's `definitions` in a test. */
export function fixtureDefinitions(id: string): QuestDef | undefined {
  return BY_ID.get(id) ?? questDefinition(id);
}
