import { describe, expect, it } from "vitest";
import golden from "./quests.golden.json";
import { PLAIN_ICONS } from "../render/art/itemIcons";
import { QUESTS, questDefinition, questGoldenFaults } from "./quests";

// FS-VHYYH R8, R59: the client's copy of the quest definitions is the golden file the Go test writes;
// this test holds the file to its shape, so a server change the client has not caught up with fails here.

/** A shipped quest's place in the golden's list, found by its id: the faults name a quest by its place. */
function placeOf(id: string): number {
  const at = golden.quests.findIndex((q) => q.id === id);
  if (at < 0) throw new Error(`no quest ${id} in the golden`);
  return at;
}
/** The shipped quests the quest-item faults are made on: one that delivers, one that collects, one with no item. */
const LETTER_AT = placeOf("the_sealed_letter");
const HIDES_AT = placeOf("hides_for_the_ploughman");
const STAIR_AT = placeOf("the_first_stair");
/** The shipped quests a fault is made on by its in-order steps or its reward item. */
const ROPE_AT = placeOf("who_held_the_rope");
const THIN_AT = placeOf("thin_the_dead");

/** The golden, deep-copied, with one change made to it. */
function malformed(change: (file: any) => void): unknown {
  const copy = structuredClone(golden) as any;
  change(copy);
  return copy;
}

describe("the quest golden file (FS-VHYYH R8)", () => {
  it("should hold the shape the client reads", () => {
    expect(questGoldenFaults(golden)).toEqual([]);
  });

  it("should carry the sample quests: cut to four at the browser check, then the story's second part (R61; owner, 2026-12-11), then the two quest-item samples (FS-JSMBB §F), then the notice board's tier one and tier two (FS-S7HGK §F R26, R27), then its weekly pool (§Change X24)", () => {
    expect(QUESTS.map((q) => q.id)).toEqual([
      "board_a_marked_one",
      "board_boar_tusks_for_the_smith",
      "board_bone_shards_for_the_pilgrim",
      "board_past_the_first_floor",
      "board_past_the_second_floor",
      "board_the_bellringers_debt",
      "board_the_chandlers_parcel",
      "board_the_cottars_wolves",
      "board_the_drovers_wager",
      "board_the_penitents_confession",
      "board_the_third_floor",
      "board_the_widowers_question",
      "board_weekly_ash_for_the_confessor",
      "board_weekly_bristle_for_the_goodwife",
      "board_weekly_fifty_on_the_third_floor",
      "board_weekly_the_alewifes_feast",
      "board_weekly_three_times_past_the_third",
      "board_weekly_wolves_at_the_fold",
      "hides_for_the_ploughman",
      "the_bell_at_night",
      "the_fever_broke",
      "the_first_stair",
      "the_sealed_letter",
      "thin_the_dead",
      "who_held_the_rope",
    ]);
  });

  it.each<[string, (file: any) => void, string]>([
    ["no quest list", (f) => delete f.quests, "quests"],
    ["a quest list that is not a list", (f) => (f.quests = {}), "quests"],
    ["a quest with no id", (f) => delete f.quests[1].id, "quests[1].id"],
    ["an empty name", (f) => (f.quests[1].name = ""), "quests[1].name"],
    ["a duplicate id", (f) => (f.quests[2].id = f.quests[1].id), "quests[2].id"],
    ["a giver that is not a string", (f) => (f.quests[1].giver = 7), "quests[1].giver"],
    ["no turn-in NPC", (f) => delete f.quests[1].turn_in, "quests[1].turn_in"],
    ["prerequisite quests that are not ids", (f) => (f.quests[2].prerequisites.quests = [1]), "quests[2].prerequisites.quests"],
    ["a negative minimum level", (f) => (f.quests[1].prerequisites.min_level = -1), "quests[1].prerequisites.min_level"],
    ["no objective", (f) => (f.quests[1].objectives = []), "quests[1].objectives"],
    ["no in-order flag", (f) => delete f.quests[1].in_order, "quests[1].in_order"],
    ["an in-order flag that is not true or false", (f) => (f.quests[ROPE_AT].in_order = "yes"), `quests[${ROPE_AT}].in_order`],
    ["an objective with no label", (f) => delete f.quests[1].objectives[0].label, "quests[1].objectives[0].label"],
    ["an objective with no journal note", (f) => delete f.quests[1].objectives[0].note, "quests[1].objectives[0].note"],
    ["an empty journal note", (f) => (f.quests[ROPE_AT].objectives[1].note = ""), `quests[${ROPE_AT}].objectives[1].note`],
    ["a count below 1", (f) => (f.quests[3].objectives[0].count = 0), "quests[3].objectives[0].count"],
    ["a fractional count", (f) => (f.quests[3].objectives[0].count = 1.5), "quests[3].objectives[0].count"],
    ["a filter value that is not a string", (f) => (f.quests[3].objectives[0].filter.monster = 3), "quests[3].objectives[0].filter"],
    ["negative gold", (f) => (f.quests[1].rewards.gold = -5), "quests[1].rewards.gold"],
    ["no experience", (f) => delete f.quests[1].rewards.experience, "quests[1].rewards.experience"],
    ["an item with no quantity", (f) => delete f.quests[THIN_AT].rewards.items[0].quantity, `quests[${THIN_AT}].rewards.items[0].quantity`],
    ["an item with no name", (f) => (f.quests[THIN_AT].rewards.items[0].name = ""), `quests[${THIN_AT}].rewards.items[0].name`],
    ["no offer line", (f) => delete f.quests[1].quest_lines.offer, "quests[1].quest_lines.offer"],
    ["an empty turn-in line", (f) => (f.quests[1].quest_lines.turn_in = ""), "quests[1].quest_lines.turn_in"],
    ["a turn-in line that is one string, not its pages", (f) => (f.quests[1].quest_lines.turn_in = "Good."), "quests[1].quest_lines.turn_in"],
    ["an offer line of no pages", (f) => (f.quests[1].quest_lines.offer = []), "quests[1].quest_lines.offer"],
    ["an empty page in an offer line", (f) => (f.quests[3].quest_lines.offer = ["Three strokes.", ""]), "quests[3].quest_lines.offer"],
    ["a page that is not a string", (f) => (f.quests[3].quest_lines.turn_in = ["Moving.", 7]), "quests[3].quest_lines.turn_in"],
    ["an empty in-progress line", (f) => (f.quests[3].quest_lines.in_progress = ""), "quests[3].quest_lines.in_progress"],
    ["an in-progress line of no pages", (f) => (f.quests[3].quest_lines.in_progress = []), "quests[3].quest_lines.in_progress"],
    ["a field the client does not know", (f) => (f.quests[1].repeatable = true), "quests[1].repeatable"],
    ["an empty objective line", (f) => (f.quests[1].objectives[0].line = ""), "quests[1].objectives[0].line"],
    ["an objective line that is not pages", (f) => (f.quests[1].objectives[0].line = 7), "quests[1].objectives[0].line"],
    ["an objective line that is one string", (f) => (f.quests[1].objectives[0].line = "Your name."), "quests[1].objectives[0].line"],
    ["an objective line of no pages", (f) => (f.quests[1].objectives[0].line = []), "quests[1].objectives[0].line"],
    ["an empty page in an objective line", (f) => (f.quests[3].objectives[0].line = ["", "It wasn't."]), "quests[3].objectives[0].line"],
    ["an objective field the client does not know", (f) => (f.quests[1].objectives[0].optional = true), "quests[1].objectives[0].optional"],
    // FS-JSMBB §A R5: quest items
    ["no quest item list", (f) => delete f.quests[HIDES_AT].quest_items, `quests[${HIDES_AT}].quest_items`],
    ["a quest item list that is not a list", (f) => (f.quests[HIDES_AT].quest_items = {}), `quests[${HIDES_AT}].quest_items`],
    ["a quest item that is not an object", (f) => (f.quests[LETTER_AT].quest_items[0] = "letter"), `quests[${LETTER_AT}].quest_items[0]`],
    ["a quest item with no id", (f) => delete f.quests[LETTER_AT].quest_items[0].id, `quests[${LETTER_AT}].quest_items[0].id`],
    ["a quest item with an empty name", (f) => (f.quests[LETTER_AT].quest_items[0].name = ""), `quests[${LETTER_AT}].quest_items[0].name`],
    ["a quest item with no description", (f) => delete f.quests[HIDES_AT].quest_items[0].description, `quests[${HIDES_AT}].quest_items[0].description`],
    ["a quest item with an icon that is not a string", (f) => (f.quests[HIDES_AT].quest_items[0].icon = 3), `quests[${HIDES_AT}].quest_items[0].icon`],
    ["a quest item field the client does not know", (f) => (f.quests[LETTER_AT].quest_items[0].weight = 1), `quests[${LETTER_AT}].quest_items[0].weight`],
    ["two quest items with one id", (f) => (f.quests[LETTER_AT].quest_items.push({ ...f.quests[LETTER_AT].quest_items[0] })), `quests[${LETTER_AT}].quest_items[1].id`],
    ["delivers naming no quest item of the quest", (f) => (f.quests[LETTER_AT].objectives[0].delivers = "hide"), `quests[${LETTER_AT}].objectives[0].delivers`],
    ["collects naming no quest item of the quest", (f) => (f.quests[HIDES_AT].objectives[0].collects = "hyde"), `quests[${HIDES_AT}].objectives[0].collects`],
    ["an empty delivers", (f) => (f.quests[LETTER_AT].objectives[0].delivers = ""), `quests[${LETTER_AT}].objectives[0].delivers`],
    ["a collecting objective with no source line", (f) => delete f.quests[HIDES_AT].objectives[0].source, `quests[${HIDES_AT}].objectives[0].source`],
    ["an empty source line", (f) => (f.quests[HIDES_AT].objectives[0].source = ""), `quests[${HIDES_AT}].objectives[0].source`],
    ["a source line on an objective that collects nothing", (f) => (f.quests[STAIR_AT].objectives[0].source = "Somewhere."), `quests[${STAIR_AT}].objectives[0].source`],
    ["a collect chance, which the client never reads", (f) => (f.quests[HIDES_AT].objectives[0].chance = 0.6), `quests[${HIDES_AT}].objectives[0].chance`],
    // FS-S7HGK §B R6, R7: the level range's top and the poster
    ["no maximum level", (f) => delete f.quests[1].prerequisites.max_level, "quests[1].prerequisites.max_level"],
    ["a negative maximum level", (f) => (f.quests[1].prerequisites.max_level = -1), "quests[1].prerequisites.max_level"],
    ["a fractional maximum level", (f) => (f.quests[1].prerequisites.max_level = 2.5), "quests[1].prerequisites.max_level"],
    ["no poster", (f) => delete f.quests[1].poster, "quests[1].poster"],
    ["a poster that is not a string", (f) => (f.quests[1].poster = 3), "quests[1].poster"],
    // FS-S7HGK §Change X6, X18: a board quest's cadence
    ["no cadence", (f) => delete f.quests[1].cadence, "quests[1].cadence"],
    ["a cadence neither daily nor weekly", (f) => (f.quests[1].cadence = "monthly"), "quests[1].cadence"],
    ["a cadence that is not a string", (f) => (f.quests[1].cadence = 7), "quests[1].cadence"],
    // FS-S7HGK §Change W4: a board quest's rarity and summary
    ["no rarity", (f) => delete f.quests[1].rarity, "quests[1].rarity"],
    ["a rarity outside the five", (f) => (f.quests[1].rarity = "mythic"), "quests[1].rarity"],
    ["a rarity named as an item's rarity tier", (f) => (f.quests[1].rarity = "fabled"), "quests[1].rarity"],
    ["a rarity that is not a string", (f) => (f.quests[1].rarity = 3), "quests[1].rarity"],
    ["no summary", (f) => delete f.quests[1].summary, "quests[1].summary"],
    ["a summary that is not a string", (f) => (f.quests[1].summary = 7), "quests[1].summary"],
  ])("should find a fault in a file with %s", (_, change, where) => {
    const faults = questGoldenFaults(malformed(change));
    expect(faults.some((fault) => fault.startsWith(where)), faults.join("; ")).toBe(true);
  });

  it("should read the shipped quest items, delivers, collects and a source line, as the server writes them (FS-JSMBB R5, R31, R32)", () => {
    const letter = questDefinition("the_sealed_letter")!;
    expect(letter.quest_items).toEqual([{ id: "letter", name: "Sealed Letter", description: expect.any(String), icon: "scroll" }]);
    expect(letter.objectives).toEqual([expect.objectContaining({ kind: "npc_talked", filter: { npc: "confessor" }, delivers: "letter" })]);
    const hides = questDefinition("hides_for_the_ploughman")!;
    expect(hides.quest_items).toEqual([{ id: "hide", name: "Boar Hide", description: expect.any(String), icon: "hide" }]);
    expect(hides.objectives).toEqual([
      {
        label: "Boar Hide",
        count: 5,
        kind: "monster_killed",
        filter: { monster: "boar", place: "gentle_meadows" },
        note: expect.any(String),
        collects: "hide",
        source: "Dropped by boars in the Gentle Meadows.",
      },
    ]);
  });

  it("should read a quest's maximum level and poster, 0 and empty when it has none (FS-S7HGK §B R6, R7)", () => {
    for (const quest of QUESTS.filter((q) => q.giver !== "notice_board")) {
      expect(quest.prerequisites.max_level, quest.id).toBe(0);
      expect(quest.poster, quest.id).toBe("");
    }
    // FS-S7HGK §F R26, R27: the board's tier one, levels 1 to 4, each pinned by one of the town folk; its tier two,
    // level 5 and up, the marked one a plain notice with no poster; then the weekly pool's three per tier (§Change X24)
    const board = QUESTS.filter((q) => q.giver === "notice_board");
    expect(board.map((q) => [q.id, q.poster, q.prerequisites.min_level, q.prerequisites.max_level])).toEqual([
      ["board_a_marked_one", "", 5, 0],
      ["board_boar_tusks_for_the_smith", "smith", 0, 4],
      ["board_bone_shards_for_the_pilgrim", "pilgrim", 5, 0],
      ["board_past_the_first_floor", "veteran", 0, 4],
      ["board_past_the_second_floor", "veteran", 5, 0],
      ["board_the_bellringers_debt", "bellringer", 5, 0],
      ["board_the_chandlers_parcel", "chandler", 0, 4],
      ["board_the_cottars_wolves", "cottar", 0, 4],
      ["board_the_drovers_wager", "drover", 0, 4],
      ["board_the_penitents_confession", "penitent", 5, 0],
      ["board_the_third_floor", "gravedigger", 5, 0],
      ["board_the_widowers_question", "widower", 0, 4],
      ["board_weekly_ash_for_the_confessor", "confessor", 5, 0],
      ["board_weekly_bristle_for_the_goodwife", "goodwife", 0, 4],
      ["board_weekly_fifty_on_the_third_floor", "gravedigger", 5, 0],
      ["board_weekly_the_alewifes_feast", "alewife", 0, 4],
      ["board_weekly_three_times_past_the_third", "veteran", 5, 0],
      ["board_weekly_wolves_at_the_fold", "drover", 0, 4],
    ]);
  });

  it("should accept a board quest's poster and level range (FS-S7HGK §B R6, R7)", () => {
    const board = malformed((f) => {
      f.quests[1].giver = "notice_board";
      f.quests[1].turn_in = "notice_board";
      f.quests[1].poster = "cottar";
      f.quests[1].prerequisites = { quests: [], min_level: 1, max_level: 4 };
    });
    expect(questGoldenFaults(board)).toEqual([]);
  });

  it("should read a board quest's cadence, weekly for the weekly pool, daily for the rest of the shipped pool, and none for every other quest (FS-S7HGK §Change X1, X6, X18, X24)", () => {
    const cadenceOf = (quest: (typeof QUESTS)[number]) =>
      quest.giver !== "notice_board" ? "" : quest.id.startsWith("board_weekly_") ? "weekly" : "daily";
    for (const quest of QUESTS) expect(quest.cadence, quest.id).toBe(cadenceOf(quest));
    expect(QUESTS.filter((q) => q.cadence === "weekly")).toHaveLength(6);
  });

  it("should accept a weekly board quest (FS-S7HGK §Change X18)", () => {
    const weekly = malformed((f) => {
      const at = f.quests.findIndex((q: any) => q.giver === "notice_board");
      f.quests[at].cadence = "weekly";
    });
    expect(questGoldenFaults(weekly)).toEqual([]);
  });

  it("should read a board quest's rarity and summary, and both empty on every other quest (FS-S7HGK §Change W4, W20)", () => {
    for (const quest of QUESTS) {
      if (quest.giver === "notice_board") {
        expect(quest.rarity, quest.id).not.toBe("");
        expect(quest.summary, quest.id).not.toBe("");
      } else {
        expect(quest.rarity, quest.id).toBe("");
        expect(quest.summary, quest.id).toBe("");
      }
    }
    expect(questDefinition("board_the_bellringers_debt")).toMatchObject({
      rarity: "rare",
      summary: "Hear the Bellringer out, then put down ten on floor two.",
    });
  });

  it.each(["common", "uncommon", "rare", "epic", "legendary"])("should accept a board quest of rarity %s (FS-S7HGK §Change W1, W4)", (rarity) => {
    const graded = malformed((f) => {
      const at = f.quests.findIndex((q: any) => q.giver === "notice_board");
      f.quests[at].rarity = rarity;
    });
    expect(questGoldenFaults(graded)).toEqual([]);
  });

  it("should find a fault in a file that is not an object", () => {
    expect(questGoldenFaults(null)).not.toEqual([]);
    expect(questGoldenFaults([])).not.toEqual([]);
  });
});

describe("quest item icons (FS-JSMBB §E R29)", () => {
  it("should draw every shipped quest item with a baked plain item icon", () => {
    const icons = QUESTS.flatMap((q) => q.quest_items.map((item) => [`${q.id}/${item.id}`, item.icon] as const));
    for (const [where, icon] of icons) expect(PLAIN_ICONS, `${where} icon ${icon}`).toContain(icon);
  });
});

describe("questDefinition (FS-VHYYH R8, R9)", () => {
  it("should read a floor_passed objective as it reads any other (R11, R61; owner 2026-12-11)", () => {
    const quest = questDefinition("the_first_stair")!;
    expect(quest.giver).toBe("warden");
    expect(quest.objectives).toEqual([{ label: "Climb past the first floor", count: 1, kind: "floor_passed", filter: { floor: "1" }, note: expect.any(String) }]);
    expect(quest.rewards).toEqual({ gold: 75, experience: 0, items: [] });
  });


  it("should read a quest's name, objectives, rewards and lines from the golden", () => {
    const quest = questDefinition("thin_the_dead")!;
    expect(quest.name).toBe("Thin the Dead");
    expect(quest.objectives).toEqual([{ label: "Spire monsters put down", count: 15, kind: "monster_killed", filter: { place: "spire" }, note: expect.stringContaining("Fifteen") }]);
    expect(quest.rewards.items).toEqual([{ template_id: "aa900000-0000-0000-0000-000000000003", name: "Superior Heal Potion", quantity: 1 }]);
    expect(quest.quest_lines.in_progress).toEqual([expect.any(String)]);
  });

  it("should read each quest line as its pages, in order (R2)", () => {
    const bell = questDefinition("the_bell_at_night")!;
    expect(bell.quest_lines.offer).toEqual([
      "Three strokes in the dark, and no one's dead. Not yet.",
      "Ask the Bellringer who was at the rope. He won't tell me.",
    ]);
    expect(bell.quest_lines.turn_in).toHaveLength(2);
    expect(bell.objectives[0].line).toHaveLength(3);
    expect(questDefinition("thin_the_dead")!.quest_lines.offer).toHaveLength(2);
    expect(questDefinition("the_fever_broke")!.quest_lines.offer).toHaveLength(2);
  });

  it("should read a talk objective's line, what its NPC says about the quest (R55)", () => {
    const [objective] = questDefinition("the_fever_broke")!.objectives;
    expect(objective).toMatchObject({ kind: "npc_talked", filter: { npc: "cottar" } });
    expect(objective.line).toEqual([expect.any(String), expect.any(String), expect.any(String)]);
    expect(questDefinition("thin_the_dead")!.objectives[0].line).toBeUndefined();
  });

  it("should have no definition for an id the golden lacks, or a name off the object", () => {
    expect(questDefinition("slay_the_lich_lord")).toBeUndefined();
    expect(questDefinition("toString")).toBeUndefined();
  });
});
