import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import { HIDES_QUEST, LETTER_QUEST, TWO_ITEMS_QUEST, fixtureDefinitions } from "@/data/questItems.fixture";
import { PLAIN_ICONS } from "@/render/art/itemIcons";
import { carriedQuestItems, createQuestStore, type CarriedQuestItem } from "@/stores/questStore";
import {
  INVENTORY_TABS,
  InventoryTabs,
  QUEST_ITEM_ICONS,
  QUEST_TAB_EMPTY,
  questItemIcon,
  questItemsFrom,
  questStackLabel,
  questTabCells,
  sameQuestCells,
} from "./questItemsTab";

// FS-JSMBB §C R15–R22: the inventory panel's Quest tab, as a model the panel only draws.

const carried = (held: { quest_id: string; progress: number[] }[]): CarriedQuestItem[] =>
  carriedQuestItems({ held: held.map((h) => ({ ...h, state: "in_progress" as const })) }, fixtureDefinitions);

describe("InventoryTabs (R15–R17)", () => {
  it("should label the two tabs with the words Bag and Quest, Bag first (R15)", () => {
    expect(INVENTORY_TABS.map((t) => t.label)).toEqual(["Bag", "Quest"]);
  });

  it("should open on Bag every time, whatever was chosen before (R16)", () => {
    const tabs = new InventoryTabs();
    tabs.open("plain");
    expect(tabs.shown).toBe("bag");
    expect(tabs.press("quest")).toBe(true);
    expect(tabs.shown).toBe("quest");
    tabs.open("plain");
    expect(tabs.shown).toBe("bag");
  });

  it("should show both tabs in the plain inventory, the shown one active (R15)", () => {
    const tabs = new InventoryTabs();
    tabs.open("plain");
    tabs.press("quest");
    expect(tabs.tabs).toEqual([
      { tab: "bag", label: "Bag", active: false },
      { tab: "quest", label: "Quest", active: true },
    ]);
  });

  it.each(["stash", "forge"] as const)("should show no tabs and the bag alone in %s mode, a press changing nothing (R17)", (mode) => {
    const tabs = new InventoryTabs();
    tabs.open(mode);
    expect(tabs.tabs).toEqual([]);
    expect(tabs.press("quest")).toBe(false);
    expect(tabs.shown).toBe("bag");
  });

  it.each(["stash", "forge"] as const)("should turn back to Bag when %s mode opens while Quest is shown (R17)", (mode) => {
    const tabs = new InventoryTabs();
    tabs.open("plain");
    tabs.press("quest");
    tabs.open(mode);
    expect(tabs.shown).toBe("bag");
    // and the next plain inventory opens on Bag too (R16)
    tabs.open("plain");
    expect(tabs.shown).toBe("bag");
  });

  it("should tell a press on the tab already shown as no change", () => {
    const tabs = new InventoryTabs();
    tabs.open("plain");
    expect(tabs.press("bag")).toBe(false);
  });
});

describe("questTabCells (R18, R19)", () => {
  it("should give one cell per carried item, in the log's order of quests and each quest's order of items (R18)", () => {
    const cells = questTabCells(
      carried([
        { quest_id: TWO_ITEMS_QUEST.id, progress: [0, 2] },
        { quest_id: LETTER_QUEST.id, progress: [0, 0] },
      ]),
    );
    expect(cells.map((c) => c.tip.name)).toEqual(["Wolf Fang", "Old Key", "Sealed Letter"]);
  });

  it("should stack a collected item's count as the bag's stacks read, ×N from 2, and none for 1 (R18, edge state)", () => {
    expect(questStackLabel(1)).toBe("");
    expect(questStackLabel(2)).toBe("×2");
    expect(questStackLabel(5)).toBe("×5");
    const [one] = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [1, 0] }]));
    expect(one.stack).toBe("");
    const [three] = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [3, 0] }]));
    expect(three.stack).toBe("×3");
  });

  it("should give a delivery item's tip its name, the quest line and its description, and no source line (R19)", () => {
    const [letter] = questTabCells(carried([{ quest_id: LETTER_QUEST.id, progress: [0, 0] }]));
    expect(letter.tip).toEqual({
      name: "Sealed Letter",
      quest: "Quest item · A Sealed Letter",
      description: "Wax over the fold, unbroken.",
      source: undefined,
    });
    expect(letter.stack).toBe("");
  });

  it("should end a collected item's tip with its objective's source line (R19)", () => {
    const [hide] = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [2, 0] }]));
    expect(hide.tip).toEqual({
      name: "Boar Hide",
      quest: "Quest item · Hides for the Ploughman",
      description: "Coarse and rank.",
      source: "Dropped by boars in the Gentle Meadows.",
    });
  });

  it("should give no cell when nothing is carried (R21)", () => {
    expect(questTabCells([])).toEqual([]);
    expect(QUEST_TAB_EMPTY).toBe("You carry nothing for a quest.");
  });

  it("should key each cell by its quest and item, so two quests' items never share a key", () => {
    const cells = questTabCells(
      carried([
        { quest_id: TWO_ITEMS_QUEST.id, progress: [0, 2] },
        { quest_id: HIDES_QUEST.id, progress: [2, 0] },
      ]),
    );
    expect(new Set(cells.map((c) => c.key)).size).toBe(cells.length);
  });
});

describe("questItemIcon (R29, edge state: an unknown icon key)", () => {
  it("should keep every icon of the quest-item set, each a baked plain icon", () => {
    for (const icon of QUEST_ITEM_ICONS) {
      expect(PLAIN_ICONS).toContain(icon);
      expect(questItemIcon(icon)).toBe(icon);
    }
    expect([...QUEST_ITEM_ICONS].sort()).toEqual(["gem", "generic", "hide", "key", "pouch", "scroll", "skull"]);
  });

  it.each(["lantern", "", "coins", "potion_health"])("should draw %j, outside the quest-item set, as generic", (key) => {
    expect(questItemIcon(key)).toBe("generic");
  });

  it("should put the fallback on the cell", () => {
    const [cell] = questTabCells([{ ...carried([{ quest_id: LETTER_QUEST.id, progress: [0, 0] }])[0], item: { ...LETTER_QUEST.quest_items[0], icon: "lantern" } }]);
    expect(cell.icon).toBe("generic");
  });
});

describe("sameQuestCells", () => {
  it("should tell cells that draw the same from cells that do not", () => {
    const two = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [2, 0] }]));
    const again = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [2, 0] }]));
    const three = questTabCells(carried([{ quest_id: HIDES_QUEST.id, progress: [3, 0] }]));
    expect(sameQuestCells(two, again)).toBe(true);
    expect(sameQuestCells(two, three)).toBe(false);
    expect(sameQuestCells(two, [])).toBe(false);
  });
});

describe("questItemsFrom (R22)", () => {
  it("should read the carried items from the store's quest list", () => {
    const store = createQuestStore();
    const source = questItemsFrom(store, fixtureDefinitions);
    expect(source.read()).toEqual([]);
    store.getState().apply({ held: [{ quest_id: HIDES_QUEST.id, state: "in_progress", progress: [2, 0] }], available: [], cap: 10 });
    expect(source.read().map((i) => [i.item.name, i.count])).toEqual([["Boar Hide", 2]]);
  });

  it("should tell its listener as the held quests change, and not on a refusal; stopped, never again", () => {
    const store = createQuestStore();
    const source = questItemsFrom(store, fixtureDefinitions);
    const heard = vi.fn();
    const stop = source.subscribe(heard);
    store.getState().apply({ held: [{ quest_id: HIDES_QUEST.id, state: "in_progress", progress: [0, 0] }], available: [], cap: 10 });
    expect(heard).toHaveBeenCalledTimes(1);
    store.getState().progress({ quest_id: HIDES_QUEST.id, objective: 0, progress: 1, state: "in_progress" });
    expect(heard).toHaveBeenCalledTimes(2);
    store.getState().refuse({ command: ActionType.AbandonQuest, quest_id: "x", message: "no", reason: null });
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    store.getState().progress({ quest_id: HIDES_QUEST.id, objective: 0, progress: 2, state: "in_progress" });
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
