import { describe, expect, it, vi } from "vitest";
import { ActionType } from "@/assets/types/client";
import type { EquipmentState, ItemState } from "@/types/gameState";
import { EquipmentHud, type HudPanel } from "./EquipmentHud";
import { BAG_CAPACITY, BAG_FULL_NOTICE } from "./bag";
import { carriedKeys } from "./keyCells";

const item = (id: string, extra: Partial<ItemState> = {}) => ({ entity_id: id, name: id, ...extra }) as ItemState;

const NOTHING_WORN: EquipmentState = {
  weapon: null,
  head: null,
  chest: null,
  gloves: null,
  legs: null,
  ring_1: null,
  ring_2: null,
  consumable_1: null,
  consumable_2: null,
  consumable_3: null,
};

/** The run's equipment panel as a recording stand-in. */
function panel() {
  let inventory = false;
  let character = false;
  const p = {
    onEquip: undefined as HudPanel["onEquip"],
    onUnequip: undefined as HudPanel["onUnequip"],
    onDrink: undefined as HudPanel["onDrink"],
    mayUnequip: undefined as HudPanel["mayUnequip"],
    covers: vi.fn((x: number) => x > 500),
    toggle: vi.fn(() => void (inventory = !inventory)),
    toggleCharacter: vi.fn(() => void (character = !character)),
    hide: vi.fn(() => void ((inventory = false), (character = false))),
    isVisible: () => inventory || character,
    isInventoryOpen: () => inventory,
    isCharacterOpen: () => character,
    handleEquipKey: vi.fn(),
    updateInventory: vi.fn(),
    updateKeys: vi.fn(),
    updateEquipment: vi.fn(),
    setCharacterLevel: vi.fn(),
    updateCharacter: vi.fn(),
    clearDestroying: vi.fn(),
  };
  return p;
}

function hud(now = () => 5000) {
  const p = panel();
  const send = vi.fn();
  const notice = vi.fn();
  const gearChanged = vi.fn();
  const equipment = new EquipmentHud(p, { send, notice, gearChanged }, now);
  return { p, send, notice, gearChanged, equipment };
}

describe("EquipmentHud (FS-X2F2H §Requirements 56: the run's equip HUD, shared)", () => {
  it("should send the run's equip message and wear the item at once", () => {
    const { p, send, equipment } = hud();
    const sword = item("sword");
    equipment.sync({ inventory: [sword], equipment: NOTHING_WORN });

    p.onEquip?.(sword, "weapon");

    expect(send.mock.calls).toEqual([[ActionType.Equip, { item_entity_id: "sword" }]]);
    expect(equipment.equipped.weapon).toBe(sword);
    expect(equipment.inventory).toEqual([]);
  });

  // FS-9JV5K §F R24 (I-9JV5K-5)
  it("should hand a drunk antidote to the port's drink, moving nothing: the next state takes it away", () => {
    const p = panel();
    const drink = vi.fn();
    const equipment = new EquipmentHud(p, { send: vi.fn(), notice: vi.fn(), drink }, () => 5000);
    const antidote = item("antidote-1", { name: "Antidote" });
    equipment.sync({ inventory: [antidote], equipment: NOTHING_WORN });
    p.onDrink?.(antidote);
    expect(drink.mock.calls).toEqual([["antidote-1"]]);
    expect(equipment.inventory).toEqual([antidote]);
  });

  it("should leave the panel without a drink where its port has none", () => {
    const { p } = hud();
    expect(p.onDrink).toBeUndefined();
  });

  it("should send the run's unequip message and put the item back in the inventory", () => {
    const { p, send, equipment } = hud();
    const helm = item("helm");
    equipment.sync({ inventory: [], equipment: { ...NOTHING_WORN, head: helm } });

    p.onUnequip?.(helm, "head");

    expect(send.mock.calls).toEqual([[ActionType.Unequip, { item_entity_id: "helm" }]]);
    expect(equipment.equipped.head).toBeNull();
    expect(equipment.inventory).toEqual([helm]);
  });

  it("should map the server's chest, gloves and legs onto the panel's body, hands and feet", () => {
    const { equipment } = hud();
    const [chest, gloves, legs] = [item("chest"), item("gloves"), item("legs")];

    equipment.sync({ equipment: { ...NOTHING_WORN, chest, gloves, legs } });

    expect(equipment.equipped).toMatchObject({ body: chest, hands: gloves, feet: legs });
  });

  it("should fill the panel with the inventory and the worn gear when it opens, and only then", () => {
    const { p, equipment } = hud();
    const ring = item("ring");
    equipment.sync({ inventory: [ring], equipment: NOTHING_WORN });
    expect(p.updateInventory).not.toHaveBeenCalled();

    equipment.toggle();

    expect(equipment.isOpen()).toBe(true);
    expect(p.updateInventory).toHaveBeenLastCalledWith([ring]);
    expect(p.updateEquipment).toHaveBeenCalled();

    equipment.sync({ inventory: [], equipment: NOTHING_WORN });
    expect(p.updateInventory).toHaveBeenLastCalledWith([]);
  });

  it("should hold an item taken but not yet in the server's inventory while its loot is pending", () => {
    let now = 5000;
    const { equipment } = hud(() => now);
    const coin = item("coin");

    equipment.taken(coin);
    equipment.sync({ inventory: [] });
    expect(equipment.inventory.map((i) => i.entity_id)).toEqual(["coin"]);

    now = 6001;
    equipment.sync({ inventory: [] });
    expect(equipment.inventory).toEqual([]);
  });

  it("should take the server's copy of a pending item once the server has it", () => {
    const { equipment } = hud();
    equipment.taken(item("coin"));

    equipment.sync({ inventory: [item("coin", { quantity: 3 })] });

    expect(equipment.inventory).toEqual([{ ...item("coin", { quantity: 3 }), lootedAt: undefined }]);
  });

  it("should give E to the panel only while it is open", () => {
    const { p, equipment } = hud();

    expect(equipment.equipKey()).toBe(false);
    expect(p.handleEquipKey).not.toHaveBeenCalled();

    equipment.toggle();
    expect(equipment.equipKey()).toBe(true);
    expect(p.handleEquipKey).toHaveBeenCalledTimes(1);
  });

  it("should close on hide, and forget everything on reset", () => {
    const { p, equipment } = hud();
    equipment.sync({ inventory: [item("a")], equipment: { ...NOTHING_WORN, head: item("h") } });
    equipment.toggle();

    expect(equipment.hide()).toBe(true);
    expect(equipment.hide()).toBe(false);
    expect(p.hide).toHaveBeenCalled();

    equipment.reset();
    expect(equipment.inventory).toEqual([]);
    expect(equipment.equipped.head).toBeNull();
  });

  it("should put the item an equip swaps out at the end of the bag (FS-HRH2J R16)", () => {
    const { p, equipment } = hud();
    const [old, a, b] = [item("old"), item("a"), item("b")];
    equipment.sync({ inventory: [a, b], equipment: { ...NOTHING_WORN, weapon: old } });

    p.onEquip?.(a, "weapon");

    expect(equipment.inventory.map((i) => i.entity_id)).toEqual(["b", "old"]);
    expect(equipment.equipped.weapon).toBe(a);
  });

  it("should send no point over a closed overlay to it, and every point over an open panel (FS-HRH2J R8)", () => {
    const { equipment } = hud();
    expect(equipment.covers(600, 10)).toBe(false);

    equipment.toggle();
    expect(equipment.covers(600, 10)).toBe(true);
    expect(equipment.covers(100, 10)).toBe(false);
  });
});

describe("EquipmentHud character (FS-HRH2J R24, R30: the stats panel reads the world state)", () => {
  it("should hand every state's player to the panel, open or closed, so it opens on the latest", () => {
    const { p, equipment } = hud();
    const me = { username: "Ignis", class: "mage", level: 3, current_health: 60, max_health: 100 };

    equipment.updateCharacter(me);

    expect(p.updateCharacter).toHaveBeenLastCalledWith(me);
  });
});

describe("EquipmentHud full bag (FS-HRH2J R20–22; edge states: Bag exactly full, Pending pickups)", () => {
  const bag = (n: number) => Array.from({ length: n }, (_, i) => item(`i${i}`));

  it("should refuse an unequip into a full bag with the notice, and send nothing", () => {
    const { p, send, notice, equipment } = hud();
    equipment.sync({ inventory: bag(BAG_CAPACITY), equipment: { ...NOTHING_WORN, head: item("helm") } });

    expect(p.mayUnequip?.(item("helm"))).toBe(false);
    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
    expect(send).not.toHaveBeenCalled();
  });

  it("should allow an unequip with room, and say nothing", () => {
    const { p, notice, equipment } = hud();
    equipment.sync({ inventory: bag(BAG_CAPACITY - 1), equipment: NOTHING_WORN });

    expect(p.mayUnequip?.(item("helm"))).toBe(true);
    expect(notice).not.toHaveBeenCalled();
  });

  it("should still send an equip swap at full: it is net-zero", () => {
    const { p, send, equipment } = hud();
    const full = bag(BAG_CAPACITY);
    equipment.sync({ inventory: full, equipment: { ...NOTHING_WORN, weapon: item("old") } });

    p.onEquip?.(full[0], "weapon");

    expect(send).toHaveBeenCalledWith(ActionType.Equip, { item_entity_id: "i0" });
    expect(equipment.inventory).toHaveLength(BAG_CAPACITY);
  });

  it("should count pending pickups, so two quick takes at 29 allow one", () => {
    const { notice, equipment } = hud();
    equipment.sync({ inventory: bag(BAG_CAPACITY - 1) });

    expect(equipment.roomForOne()).toBe(true);
    equipment.taken(item("first"));
    expect(equipment.roomForOne()).toBe(false);
    expect(notice).toHaveBeenCalledTimes(1);
    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
  });
});

// FS-310T5 §B R11, R15: a carried party key takes a bag space, as game-service counts it (§F R30)
describe("EquipmentHud carried keys (FS-310T5 §B R9–R15)", () => {
  const bag = (n: number) => Array.from({ length: n }, (_, i) => item(`i${i}`));
  const stair = carriedKeys({ seal: { key_carried: true } });

  it("should count a key toward the bag: 29 items and a key refuse an unequip and a take", () => {
    const { p, send, notice, equipment } = hud();
    equipment.sync({ inventory: bag(BAG_CAPACITY - 1), equipment: { ...NOTHING_WORN, head: item("helm") }, keys: stair });

    expect(p.mayUnequip?.(item("helm"))).toBe(false);
    expect(equipment.roomForOne()).toBe(false);
    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
    expect(send).not.toHaveBeenCalled();
  });

  it("should free the space on the state whose flag clears, and keep the keys a state without them leaves", () => {
    const { equipment } = hud();
    equipment.sync({ inventory: bag(BAG_CAPACITY - 1), keys: stair });
    equipment.sync({ inventory: bag(BAG_CAPACITY - 1) });
    expect(equipment.roomForOne()).toBe(false);

    equipment.sync({ inventory: bag(BAG_CAPACITY - 1), keys: [] });
    expect(equipment.roomForOne()).toBe(true);
  });

  it("should hand the open inventory its keys, on opening and on each change", () => {
    const { p, equipment } = hud();
    equipment.sync({ keys: stair });
    equipment.toggle();
    expect(p.updateKeys).toHaveBeenLastCalledWith(stair);

    equipment.sync({ keys: [] });
    expect(p.updateKeys).toHaveBeenLastCalledWith([]);
  });
});

// FS-AND39 R7: item_swap plays as each change the player makes is sent, one per change
describe("EquipmentHud gear change sound (FS-AND39 R7)", () => {
  it("should say a change was made as an equip is sent", () => {
    const { p, send, gearChanged, equipment } = hud();
    const sword = item("sword");
    equipment.sync({ inventory: [sword], equipment: NOTHING_WORN });

    p.onEquip?.(sword, "weapon");

    expect(send).toHaveBeenCalledTimes(1);
    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say it once for a swap, though the worn item goes back to the bag", () => {
    const { p, gearChanged, equipment } = hud();
    const sword = item("sword");
    equipment.sync({ inventory: [sword], equipment: { ...NOTHING_WORN, weapon: item("old") } });

    p.onEquip?.(sword, "weapon");

    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say a change was made as an unequip is sent", () => {
    const { p, send, gearChanged, equipment } = hud();
    const helm = item("helm");
    equipment.sync({ inventory: [], equipment: { ...NOTHING_WORN, head: helm } });

    p.onUnequip?.(helm, "head");

    expect(send).toHaveBeenCalledTimes(1);
    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say nothing for an unequip refused for room, which the panel never hands on", () => {
    const { p, send, gearChanged, equipment } = hud();
    const helm = item("helm");
    equipment.sync({
      inventory: Array.from({ length: BAG_CAPACITY }, (_, i) => item(`i${i}`)),
      equipment: { ...NOTHING_WORN, head: helm },
    });

    // the overlay asks first and hands on only what may go
    if (p.mayUnequip?.(helm)) p.onUnequip?.(helm, "head");

    expect(send).not.toHaveBeenCalled();
    expect(gearChanged).not.toHaveBeenCalled();
  });

  it("should still send with no sound hook", () => {
    const p = panel();
    const send = vi.fn();
    new EquipmentHud(p, { send, notice: vi.fn() });

    p.onEquip?.(item("sword"), "weapon");

    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("EquipmentHud purse line (FS-7TGZ3 §C R8: every open reads the purse, in a run and a field)", () => {
  it("should read the purse each time the overlay opens, and not on closing", () => {
    const p = panel();
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const equipment = new EquipmentHud(p, { send: vi.fn(), notice: vi.fn() }, () => 0, purse);

    equipment.toggle();
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    equipment.toggle();
    expect(equipment.hide()).toBe(false);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    equipment.toggle();
    expect(purse.refresh).toHaveBeenCalledTimes(2);
  });

  it("should let a purse read in flight go on release, so its answer draws nothing", () => {
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const equipment = new EquipmentHud(panel(), { send: vi.fn(), notice: vi.fn() }, () => 0, purse);
    equipment.toggle();

    equipment.release();

    expect(purse.forget).toHaveBeenCalledTimes(1);
  });

  it("should release without a purse", () => {
    const equipment = new EquipmentHud(panel(), { send: vi.fn(), notice: vi.fn() });
    expect(() => equipment.release()).not.toThrow();
  });
});

// FS-HRH2J § Change: Character and inventory apart (C1–C3, C5, C7, C10). I-3EBCA-4.
describe("EquipmentHud, the character panel apart (FS-HRH2J § Change C1–C10)", () => {
  it("should open the character panel alone with the worn gear for its From gear, reading no purse (C1, C10)", () => {
    const p = panel();
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const equipment = new EquipmentHud(p, { send: vi.fn(), notice: vi.fn() }, () => 0, purse);
    const helm = item("helm");
    equipment.sync({ inventory: [], equipment: { ...NOTHING_WORN, head: helm } });

    expect(equipment.toggleCharacter()).toBe(true);
    expect(p.toggleCharacter).toHaveBeenCalledTimes(1);
    expect(p.toggle).not.toHaveBeenCalled();
    expect(p.updateEquipment).toHaveBeenLastCalledWith(expect.objectContaining({ head: helm }));
    expect(purse.refresh).not.toHaveBeenCalled();
    expect(equipment.isOpen()).toBe(true);

    expect(equipment.toggleCharacter()).toBe(false);
    expect(equipment.isOpen()).toBe(false);
  });

  it("should say whether the inventory opened, and read the purse only then, the character panel open or not (C10)", () => {
    const p = panel();
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const equipment = new EquipmentHud(p, { send: vi.fn(), notice: vi.fn() }, () => 0, purse);
    equipment.toggleCharacter();

    expect(equipment.toggle()).toBe(true);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    // closing the inventory with the character panel still up is no open
    expect(equipment.toggle()).toBe(false);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    expect(equipment.isOpen()).toBe(true);
  });

  it("should give E to the panel only while the inventory is open, never to the character panel alone (C7)", () => {
    const { p, equipment } = hud();
    equipment.toggleCharacter();
    expect(equipment.equipKey()).toBe(false);
    expect(p.handleEquipKey).not.toHaveBeenCalled();
    equipment.toggle();
    expect(equipment.equipKey()).toBe(true);
  });

  it("should close both on hide and say it closed something (C3)", () => {
    const { p, equipment } = hud();
    equipment.toggleCharacter();
    expect(equipment.hide()).toBe(true);
    expect(p.isVisible()).toBe(false);
    expect(equipment.hide()).toBe(false);
  });

  // the scene's window state for the interface sounds (FS-WDM0X S8): which panel, not only whether either
  it("should say which of the two is open, each apart", () => {
    const { equipment } = hud();
    const open = () => [equipment.isInventoryOpen(), equipment.isCharacterOpen()];
    expect(open()).toEqual([false, false]);
    equipment.toggleCharacter();
    expect(open()).toEqual([false, true]);
    equipment.toggle();
    expect(open()).toEqual([true, true]);
    equipment.toggleCharacter();
    expect(open()).toEqual([true, false]);
    equipment.hide();
    expect(open()).toEqual([false, false]);
  });
});

// FS-DQ0VV §E R31, §C R22 (I-DQ0VV-6): the confirm's Destroy in a run or a field (the owner's override of R36)
describe("EquipmentHud destroy (FS-DQ0VV R31)", () => {
  const sword = item("sword-1");
  const shield = item("shield-1");

  function destroying() {
    const p = panel();
    const send = vi.fn();
    const destroy = vi.fn();
    const gearChanged = vi.fn();
    const equipment = new EquipmentHud(p, { send, notice: vi.fn(), gearChanged, destroy }, () => 5000);
    equipment.sync({ inventory: [sword, shield], equipment: NOTHING_WORN });
    return { p, send, destroy, gearChanged, equipment };
  }

  it("should send one destroy by the item's entity id, keep it in the bag faint, and tell no gear change", () => {
    const { p, send, destroy, gearChanged, equipment } = destroying();
    equipment.destroy(sword);
    expect(destroy.mock.calls).toEqual([["sword-1"]]);
    expect(send).not.toHaveBeenCalled();
    expect(gearChanged).not.toHaveBeenCalled();
    expect(equipment.inventory).toEqual([sword, shield]);
    expect(p.clearDestroying).not.toHaveBeenCalled();
  });

  it("should keep the mark through a state that still holds the item, and end it on one without it", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.sync({ inventory: [sword, shield] });
    expect(p.clearDestroying).not.toHaveBeenCalled();
    equipment.sync({ inventory: [shield] });
    expect(p.clearDestroying.mock.calls).toEqual([["sword-1"]]);
    expect(equipment.inventory).toEqual([shield]);
  });

  it("should draw the item as before on a refusal, and leave it faint on a success", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.destroyAnswered("sword-1", true);
    expect(p.clearDestroying).not.toHaveBeenCalled();
    equipment.destroy(shield);
    equipment.destroyAnswered("shield-1", false);
    expect(p.clearDestroying.mock.calls).toEqual([["shield-1"]]);
  });

  it("should answer two destroys in flight by the item each reply names, whatever the order", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.destroy(shield);
    equipment.destroyAnswered("shield-1", false);
    equipment.destroyAnswered("sword-1", true);
    expect(p.clearDestroying.mock.calls).toEqual([["shield-1"]]);
  });

  // review S1: a lost reply must not shift every later reply onto the wrong item
  it("should clear the item a later refusal names when an earlier reply was lost", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.destroy(shield);
    // sword-1's reply never comes
    equipment.destroyAnswered("shield-1", false);
    expect(p.clearDestroying.mock.calls).toEqual([["shield-1"]]);
    // the state without the sword still ends its mark
    equipment.sync({ inventory: [shield] });
    expect(p.clearDestroying.mock.calls).toEqual([["shield-1"], ["sword-1"]]);
  });

  it("should take a reply after a state already took the item away as answering nothing more", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.sync({ inventory: [shield] });
    equipment.destroy(shield);
    equipment.destroyAnswered("sword-1", true);
    equipment.destroyAnswered("shield-1", false);
    expect(p.clearDestroying.mock.calls).toEqual([["sword-1"], ["shield-1"]]);
  });

  it("should ignore a reply for an item with no destroy in flight", () => {
    const { p, equipment } = destroying();
    equipment.destroyAnswered("sword-1", false);
    equipment.destroy(shield);
    equipment.destroyAnswered("sword-1", false);
    expect(p.clearDestroying).not.toHaveBeenCalled();
  });

  it("should end a destroy's mark once only, a refusal after the state took it answering nothing", () => {
    const { p, equipment } = destroying();
    equipment.destroy(sword);
    equipment.sync({ inventory: [shield] });
    equipment.sync({ inventory: [shield] });
    equipment.destroyAnswered("sword-1", false);
    expect(p.clearDestroying.mock.calls).toEqual([["sword-1"]]);
  });

  // FS-DQ0VV Edge States "Destroy pressed on a pending pickup" (review nit): the take is still drawn, so
  // its mark stays until the refusal names it
  it("should keep a pending take's mark through a state that has not reported it, and end it on the refusal", () => {
    const { p, equipment } = destroying();
    const coin = item("coin-1");
    equipment.taken(coin);
    equipment.destroy(coin);
    equipment.sync({ inventory: [sword, shield] });
    expect(equipment.inventory.map((i) => i.entity_id)).toContain("coin-1");
    expect(p.clearDestroying).not.toHaveBeenCalled();
    equipment.destroyAnswered("coin-1", false);
    expect(p.clearDestroying.mock.calls).toEqual([["coin-1"]]);
  });

  it("should draw the item as before at once where no world sends a destroy", () => {
    const p = panel();
    const equipment = new EquipmentHud(p, { send: vi.fn(), notice: vi.fn() }, () => 5000);
    equipment.destroy(sword);
    expect(p.clearDestroying.mock.calls).toEqual([["sword-1"]]);
  });
});
