import { describe, expect, it } from "vitest";
import golden from "./quests.golden.json";
import { PLAIN_ICONS } from "../render/art/itemIcons";
import { QUESTS, questDefinition, questGoldenFaults } from "./quests";

// FS-VHYYH R8, R59: the client's copy of the quest definitions is the golden file the Go test writes;
// this test holds the file to its shape, so a server change the client has not caught up with fails here.

/**
 * FS-JSMBB §A R5: a well-formed delivery item on the_fever_broke (its talk objective delivers it) and a
 * collected item on thin_the_dead (its kill objective collects it), the way the server writes them. No
 * shipped quest has quest items yet (slice 6 adds them), so the tests give two quests some.
 */
function withQuestItems(f: any) {
  f.quests[1].quest_items = [{ id: "letter", name: "Sealed Letter", description: "The wax is unbroken.", icon: "scroll" }];
  f.quests[1].objectives[0].delivers = "letter";
  f.quests[3].quest_items = [{ id: "hide", name: "Boar Hide", description: "Coarse and stinking.", icon: "hide" }];
  Object.assign(f.quests[3].objectives[0], { label: "Boar Hide", collects: "hide", source: "Dropped by boars in the Gentle Meadows." });
}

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

  it("should carry the sample quests: cut to four at the browser check, then the story's second part (R61; owner, 2026-12-11)", () => {
    expect(QUESTS.map((q) => q.id)).toEqual(["the_bell_at_night", "the_fever_broke", "the_first_stair", "thin_the_dead", "who_held_the_rope"]);
  });

  it.each<[string, (file: any) => void, string]>([
    ["no quest list", (f) => delete f.quests, "quests"],
    ["a quest list that is not a list", (f) => (f.quests = {}), "quests"],
    ["a quest with no id", (f) => delete f.quests[0].id, "quests[0].id"],
    ["an empty name", (f) => (f.quests[0].name = ""), "quests[0].name"],
    ["a duplicate id", (f) => (f.quests[1].id = f.quests[0].id), "quests[1].id"],
    ["a giver that is not a string", (f) => (f.quests[0].giver = 7), "quests[0].giver"],
    ["no turn-in NPC", (f) => delete f.quests[0].turn_in, "quests[0].turn_in"],
    ["prerequisite quests that are not ids", (f) => (f.quests[1].prerequisites.quests = [1]), "quests[1].prerequisites.quests"],
    ["a negative minimum level", (f) => (f.quests[0].prerequisites.min_level = -1), "quests[0].prerequisites.min_level"],
    ["no objective", (f) => (f.quests[0].objectives = []), "quests[0].objectives"],
    ["no in-order flag", (f) => delete f.quests[0].in_order, "quests[0].in_order"],
    ["an in-order flag that is not true or false", (f) => (f.quests[4].in_order = "yes"), "quests[4].in_order"],
    ["an objective with no label", (f) => delete f.quests[0].objectives[0].label, "quests[0].objectives[0].label"],
    ["an objective with no journal note", (f) => delete f.quests[0].objectives[0].note, "quests[0].objectives[0].note"],
    ["an empty journal note", (f) => (f.quests[4].objectives[1].note = ""), "quests[4].objectives[1].note"],
    ["a count below 1", (f) => (f.quests[2].objectives[0].count = 0), "quests[2].objectives[0].count"],
    ["a fractional count", (f) => (f.quests[2].objectives[0].count = 1.5), "quests[2].objectives[0].count"],
    ["a filter value that is not a string", (f) => (f.quests[2].objectives[0].filter.monster = 3), "quests[2].objectives[0].filter"],
    ["negative gold", (f) => (f.quests[0].rewards.gold = -5), "quests[0].rewards.gold"],
    ["no experience", (f) => delete f.quests[0].rewards.experience, "quests[0].rewards.experience"],
    ["an item with no quantity", (f) => delete f.quests[3].rewards.items[0].quantity, "quests[3].rewards.items[0].quantity"],
    ["an item with no name", (f) => (f.quests[3].rewards.items[0].name = ""), "quests[3].rewards.items[0].name"],
    ["no offer line", (f) => delete f.quests[0].quest_lines.offer, "quests[0].quest_lines.offer"],
    ["an empty turn-in line", (f) => (f.quests[0].quest_lines.turn_in = ""), "quests[0].quest_lines.turn_in"],
    ["a turn-in line that is one string, not its pages", (f) => (f.quests[0].quest_lines.turn_in = "Good."), "quests[0].quest_lines.turn_in"],
    ["an offer line of no pages", (f) => (f.quests[0].quest_lines.offer = []), "quests[0].quest_lines.offer"],
    ["an empty page in an offer line", (f) => (f.quests[2].quest_lines.offer = ["Three strokes.", ""]), "quests[2].quest_lines.offer"],
    ["a page that is not a string", (f) => (f.quests[2].quest_lines.turn_in = ["Moving.", 7]), "quests[2].quest_lines.turn_in"],
    ["an empty in-progress line", (f) => (f.quests[2].quest_lines.in_progress = ""), "quests[2].quest_lines.in_progress"],
    ["an in-progress line of no pages", (f) => (f.quests[2].quest_lines.in_progress = []), "quests[2].quest_lines.in_progress"],
    ["a field the client does not know", (f) => (f.quests[0].repeatable = true), "quests[0].repeatable"],
    ["an empty objective line", (f) => (f.quests[0].objectives[0].line = ""), "quests[0].objectives[0].line"],
    ["an objective line that is not pages", (f) => (f.quests[0].objectives[0].line = 7), "quests[0].objectives[0].line"],
    ["an objective line that is one string", (f) => (f.quests[0].objectives[0].line = "Your name."), "quests[0].objectives[0].line"],
    ["an objective line of no pages", (f) => (f.quests[0].objectives[0].line = []), "quests[0].objectives[0].line"],
    ["an empty page in an objective line", (f) => (f.quests[2].objectives[0].line = ["", "It wasn't."]), "quests[2].objectives[0].line"],
    ["an objective field the client does not know", (f) => (f.quests[0].objectives[0].optional = true), "quests[0].objectives[0].optional"],
    // FS-JSMBB §A R5: quest items
    ["no quest item list", (f) => delete f.quests[0].quest_items, "quests[0].quest_items"],
    ["a quest item list that is not a list", (f) => (f.quests[0].quest_items = {}), "quests[0].quest_items"],
    ["a quest item that is not an object", (f) => (withQuestItems(f), (f.quests[1].quest_items[0] = "letter")), "quests[1].quest_items[0]"],
    ["a quest item with no id", (f) => (withQuestItems(f), delete f.quests[1].quest_items[0].id), "quests[1].quest_items[0].id"],
    ["a quest item with an empty name", (f) => (withQuestItems(f), (f.quests[1].quest_items[0].name = "")), "quests[1].quest_items[0].name"],
    ["a quest item with no description", (f) => (withQuestItems(f), delete f.quests[3].quest_items[0].description), "quests[3].quest_items[0].description"],
    ["a quest item with an icon that is not a string", (f) => (withQuestItems(f), (f.quests[3].quest_items[0].icon = 3)), "quests[3].quest_items[0].icon"],
    ["a quest item field the client does not know", (f) => (withQuestItems(f), (f.quests[1].quest_items[0].weight = 1)), "quests[1].quest_items[0].weight"],
    ["two quest items with one id", (f) => (withQuestItems(f), f.quests[1].quest_items.push({ ...f.quests[1].quest_items[0] })), "quests[1].quest_items[1].id"],
    ["delivers naming no quest item of the quest", (f) => (withQuestItems(f), (f.quests[1].objectives[0].delivers = "hide")), "quests[1].objectives[0].delivers"],
    ["collects naming no quest item of the quest", (f) => (withQuestItems(f), (f.quests[3].objectives[0].collects = "hyde")), "quests[3].objectives[0].collects"],
    ["an empty delivers", (f) => (withQuestItems(f), (f.quests[1].objectives[0].delivers = "")), "quests[1].objectives[0].delivers"],
    ["a collecting objective with no source line", (f) => (withQuestItems(f), delete f.quests[3].objectives[0].source), "quests[3].objectives[0].source"],
    ["an empty source line", (f) => (withQuestItems(f), (f.quests[3].objectives[0].source = "")), "quests[3].objectives[0].source"],
    ["a source line on an objective that collects nothing", (f) => (f.quests[2].objectives[0].source = "Somewhere."), "quests[2].objectives[0].source"],
    ["a collect chance, which the client never reads", (f) => (withQuestItems(f), (f.quests[3].objectives[0].chance = 0.6)), "quests[3].objectives[0].chance"],
  ])("should find a fault in a file with %s", (_, change, where) => {
    const faults = questGoldenFaults(malformed(change));
    expect(faults.some((fault) => fault.startsWith(where)), faults.join("; ")).toBe(true);
  });

  it("should accept quest items, delivers, collects and a source line, as the server writes them (FS-JSMBB R5)", () => {
    expect(questGoldenFaults(malformed(withQuestItems))).toEqual([]);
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
