import { describe, expect, it } from "vitest";
import type { ItemState, TransferAltarState } from "@/types/gameState";
import { AltarPick, type PickPlayer, type PickRefusal } from "./offering";

const item = (id: string, over: Partial<ItemState> = {}): ItemState => ({
  item_id: `def-${id}`,
  entity_id: id,
  name: id,
  quantity: 1,
  ...over,
});

/** A bag of a safe sword brought in, two finds (a Rare ring, a potion), and a safe draught. */
const bag = (): ItemState[] => [
  item("sword", { name: "Iron Sword", attack_power: 9, rarity: "rare" }),
  item("ring", { name: "Bone Ring", item_type: "ring", rarity: "runed", unsafe: true }),
  item("draught", { name: "Restoring Draught", item_type: "consumable" }),
  item("potion", { name: "Greater Heal Potion", item_type: "consumable", healing_amount: 30, rarity: "normal", unsafe: true }),
];

const altar = (over: Partial<TransferAltarState> = {}): TransferAltarState => ({ entity_id: "transfer-1", position: { x: 640, y: 320 }, ...over });

// FS-544VP §E R28, R29 (I-544VP-7)
describe("AltarPick: the pick at the Altar of Transferring Light (FS-544VP §E R28, R29)", () => {
  it("should open listing exactly the bag's unsafe items, in bag order, each with its icon, its name and its rarity", () => {
    const pick = new AltarPick();
    const opened = pick.open("transfer-1", { inventory: bag() });
    expect(opened.kind).toBe("show");
    if (opened.kind !== "show") return;
    expect(opened.pick.altarId).toBe("transfer-1");
    expect(opened.pick.rows.map((r) => [r.item, r.name, r.rarity])).toEqual([
      ["ring", "Bone Ring", "epic"],
      // a sized potion wears no rarity, as its tip does not (FS-P9G8R S16)
      ["potion", "Greater Heal Potion", null],
    ]);
    expect(opened.pick.rows[0].icon).toMatch(/^icon_ring/);
    expect(opened.pick.rows[1].tip.entity_id).toBe("potion");
    expect(pick.openFor).toBe("transfer-1");
  });

  it.each<[string, PickPlayer, PickRefusal]>([
    ["sent_home set", { sent_home: true, inventory: bag() }, "already_sent"],
    // already sent outranks an empty bag: the light has carried something already
    ["sent_home set and nothing unsafe", { sent_home: true, inventory: [] }, "already_sent"],
    ["no unsafe item in the bag", { inventory: [item("sword")] }, "nothing_to_send"],
    ["no bag at all", {}, "nothing_to_send"],
  ])("should open nothing, and name its line, with %s", (_, me, reason) => {
    const pick = new AltarPick();
    expect(pick.open("transfer-1", me)).toEqual({ kind: "refused", reason });
    expect(pick.openFor).toBeUndefined();
  });

  it("should send the open altar's interact naming the chosen item by its entity id, and close", () => {
    const pick = new AltarPick();
    pick.open("transfer-1", { inventory: bag() });
    expect(pick.send("ring")).toEqual({ entity_id: "transfer-1", item_id: "ring" });
    expect(pick.openFor).toBeUndefined();
    // closed: a second Send sends nothing
    expect(pick.send("potion")).toBeNull();
  });

  it("should send nothing for an item it does not list, nor with the pick shut", () => {
    const pick = new AltarPick();
    expect(pick.send("ring")).toBeNull();
    pick.open("transfer-1", { inventory: bag() });
    expect(pick.send("sword")).toBeNull();
    expect(pick.openFor).toBe("transfer-1");
  });

  it("should follow the bag while open, and close once the altar goes, the player leaves its reach or play, or nothing is left to send", () => {
    const opened = () => {
      const pick = new AltarPick();
      pick.open("transfer-1", { inventory: bag() });
      return pick;
    };
    const less = { inventory: bag().filter((i) => i.entity_id !== "ring") };
    expect(opened().follow(altar(), less, true, true)).toMatchObject({ kind: "show", pick: { rows: [{ item: "potion" }] } });
    expect(opened().follow(undefined, less, true, true)).toEqual({ kind: "close" });
    expect(opened().follow(altar({ entity_id: "transfer-2" }), less, true, true)).toEqual({ kind: "close" });
    expect(opened().follow(altar(), less, false, true)).toEqual({ kind: "close" });
    expect(opened().follow(altar(), less, true, false)).toEqual({ kind: "close" });
    expect(opened().follow(altar(), { inventory: [item("sword")] }, true, true)).toEqual({ kind: "close" });
    expect(opened().follow(altar(), { sent_home: true, inventory: bag() }, true, true)).toEqual({ kind: "close" });
    // shut, it follows nothing
    expect(new AltarPick().follow(altar(), less, true, true)).toBeNull();
  });
});
