import { describe, expect, it, vi } from "vitest";
import type { KeyValueStore } from "@/characters/roster";
import type { ItemState } from "@/types/gameState";
import { BAG_SORT_KEY, readBagSort, rememberBagSort, shownItems } from "./bagSort";

// FS-HRH2J § Change: Sort by type (S11–S13, S28): the order, the shown list and the remembered choice

const item = (id: string, extra: Partial<ItemState> = {}) => ({ entity_id: id, name: id, ...extra }) as ItemState;
const ids = (items: readonly ItemState[]) => items.map((i) => i.entity_id);

const potion = item("potion", { item_type: "consumable", rarity: "normal" });
const ring = item("ring", { item_type: "ring", rarity: "normal" });
const rareSword = item("rareSword", { item_type: "weapon", rarity: "rare" });
const normalSword = item("normalSword", { item_type: "weapon", rarity: "normal" });
const helm = item("helm", { item_type: "armor", armor_slot: "head", rarity: "normal" });

describe("the bag's shown list (FS-HRH2J § Change: Sort by type, S11, S13)", () => {
  it("should put weapons first, the rarer first, then armour, rings and consumables, leaving its input as it was", () => {
    const bag = [potion, ring, rareSword, normalSword, helm];
    const before = [...bag];
    const shown = shownItems(bag, true);
    expect(ids(shown)).toEqual(["rareSword", "normalSword", "helm", "ring", "potion"]);
    expect(bag).toEqual(before);
    expect(shown).not.toBe(bag);
  });

  it("should show the list in its own order while sorting is off (S11)", () => {
    const bag = [potion, ring, rareSword, normalSword, helm];
    expect(ids(shownItems(bag, false))).toEqual(ids(bag));
  });

  it("should order the types weapon, armour, ring, consumable, then unknown (S13.1)", () => {
    const odd = item("odd", { item_type: "trinket" });
    expect(ids(shownItems([odd, potion, ring, helm, normalSword], true))).toEqual(["normalSword", "helm", "ring", "potion", "odd"]);
  });

  it("should order armour head, chest, gloves, legs, then a piece naming no slot or an unknown one (S13.2)", () => {
    const armour = (id: string, slot?: string) => item(id, { item_type: "armor", armor_slot: slot, rarity: "fabled" });
    const bare = item("bare", { item_type: "armor", rarity: "fabled" });
    const cape = armour("cape", "back");
    const pieces = [bare, armour("legs", "legs"), cape, armour("gloves", "gloves"), armour("chest", "chest"), armour("head", "head")];
    // the two with no known slot keep their own order
    expect(ids(shownItems(pieces, true))).toEqual(["head", "chest", "gloves", "legs", "bare", "cape"]);
  });

  it("should put the slot before rarity for armour: a normal helm before a fabled chest piece (S13.2, S13.3)", () => {
    const chest = item("chest", { item_type: "armor", armor_slot: "chest", rarity: "fabled" });
    expect(ids(shownItems([chest, helm], true))).toEqual(["helm", "chest"]);
  });

  it("should put the higher rarity first, an unknown or absent tier last (S13.3)", () => {
    const blade = (id: string, rarity?: string) => item(id, { item_type: "weapon", rarity });
    const blades = [blade("none"), blade("normal", "normal"), blade("odd", "mythic"), blade("fabled", "fabled"), blade("runed", "RUNED"), blade("rare", "rare"), blade("uncommon", "uncommon")];
    expect(ids(shownItems(blades, true))).toEqual(["fabled", "runed", "rare", "uncommon", "normal", "none", "odd"]);
  });

  it("should count a sized potion as normal, whatever rarity the wire carries (S13.3)", () => {
    const sized = item("sized", { name: "Greater Heal Potion", item_type: "consumable", rarity: "fabled" });
    const uncommonTonic = item("tonic", { name: "Tonic", item_type: "consumable", rarity: "uncommon" });
    const normalBrew = item("brew", { name: "Brew", item_type: "consumable", rarity: "normal" });
    // uncommon first; then the two normals by name: "Brew" before "Greater Heal Potion"
    expect(ids(shownItems([sized, normalBrew, uncommonTonic], true))).toEqual(["tonic", "brew", "sized"]);
  });

  it("should order by name A to Z, letter case ignored, then by the list's own order (S13.4, S13.5)", () => {
    const named = (id: string, name: string) => item(id, { name, item_type: "consumable", rarity: "normal" });
    const bag = [named("z", "zeal tonic"), named("b1", "Balm"), named("a", "antidote"), named("b2", "balm"), named("b3", "BALM")];
    expect(ids(shownItems(bag, true))).toEqual(["a", "b1", "b2", "b3", "z"]);
  });

  it("should not order by quantity, level, durability or standing (S14)", () => {
    const one = item("one", { name: "Balm", item_type: "consumable", rarity: "normal", quantity: 1, status: "LISTED" } as Partial<ItemState>);
    const many = item("many", { name: "Balm", item_type: "consumable", rarity: "normal", quantity: 9, item_level: 40 } as Partial<ItemState>);
    expect(ids(shownItems([one, many], true))).toEqual(["one", "many"]);
    expect(ids(shownItems([many, one], true))).toEqual(["many", "one"]);
  });

  it("should give back an empty list for an empty one", () => {
    expect(shownItems([], true)).toEqual([]);
  });
});

/** A browser store holding `held` under the choice's key. */
function storeWith(held: string | null): KeyValueStore & { set: string[] } {
  const set: string[] = [];
  return {
    set,
    getItem: (key) => (key === BAG_SORT_KEY ? held : null),
    setItem: (key, value) => {
      if (key === BAG_SORT_KEY) set.push(value);
    },
    removeItem: vi.fn(),
  };
}

const throwing = (): KeyValueStore => ({
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
});

describe("the remembered sort choice (FS-HRH2J § Change: Sort by type, S12)", () => {
  it("should read \"type\" under barrowspire_bag_sort as on", () => {
    expect(BAG_SORT_KEY).toBe("barrowspire_bag_sort");
    expect(readBagSort(() => storeWith("type"))).toBe(true);
  });

  it.each([
    ["nothing stored", null],
    ["another value", "name"],
    ["a cased value", "Type"],
    ["an older true", "true"],
    ["an empty string", ""],
  ])("should read %s as off", (_, held) => {
    expect(readBagSort(() => storeWith(held))).toBe(false);
  });

  it("should write \"type\" for on and something that reads off for off", () => {
    const store = storeWith(null);
    rememberBagSort(() => store, true);
    rememberBagSort(() => store, false);
    expect(store.set[0]).toBe("type");
    expect(store.set).toHaveLength(2);
    expect(readBagSort(() => storeWith(store.set[1]))).toBe(false);
  });

  it("should read off and swallow the write where storage throws, is blocked or is not there", () => {
    expect(readBagSort(throwing)).toBe(false);
    expect(() => rememberBagSort(throwing, true)).not.toThrow();
    const blocked = () => {
      throw new Error("SecurityError");
    };
    expect(readBagSort(blocked)).toBe(false);
    expect(() => rememberBagSort(blocked, true)).not.toThrow();
    expect(readBagSort(() => null)).toBe(false);
    expect(() => rememberBagSort(() => null, true)).not.toThrow();
  });
});
