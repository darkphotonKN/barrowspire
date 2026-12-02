import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  EquipmentSlot,
  EquippedItems,
  ItemState,
} from "@/types/gameState";
import type { ItemInstance } from "@/items/loadoutItem";
import { nothingWorn } from "./EquipmentHud";
import { ApiError } from "@/utils/apiError";
import { BAG_FULL_NOTICE } from "./bag";
import { NOT_GEAR_NOTICE } from "./forge";
import {
  IN_RUN_NOTICE,
  LISTED_DESTROY_NOTICE,
  LISTED_NOTICE,
  NOT_FREE_NOTICE,
  SETTLING_NOTICE,
  STASH_FULL_NOTICE,
  type ItemLocation,
} from "./stash";
import {
  GEAR_BUSY,
  GEAR_CHANGE_FAILED,
  GEAR_LOADING,
  GEAR_LOAD_FAILED,
  HubGear,
  backendSlot,
  gearAsCharacter,
  loadHubGear,
  type HubGearApi,
  type HubGearPanel,
} from "./HubGear";

const instance = (
  id: string,
  extra: Partial<ItemInstance> = {},
): ItemInstance =>
  ({
    id,
    name: id,
    template_id: `t-${id}`,
    affixes: [],
    ...extra,
  }) as ItemInstance;

/** A promise the test settles by hand, so what is in flight can be looked at. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The REST calls as the hub makes them: instances, loadout, rarities, and the slot update. */
function fakeApi(
  instances: ItemInstance[] = [],
  loadout: Record<string, string> = {},
  rarities: { id: string; name: string }[] = [],
) {
  const api = {
    getItemInstances: vi.fn(async () => ({ result: { items: instances } })),
    getLoadout: vi.fn(async () => ({ result: loadout })),
    getItemRarities: vi.fn(async () => ({ result: rarities })),
    updateLoadout: vi.fn(async (_slot: string, _id: string | null) => ({
      result: {},
    })),
    moveItemInstance: vi.fn(
      async (
        id: string,
        location: ItemLocation,
      ): Promise<{ result: object }> => ({
        result: { id, location },
      }),
    ),
    destroyItemInstance: vi.fn(async (_id: string): Promise<void> => {}),
  };
  return api as typeof api & HubGearApi;
}

const ids = (items: readonly ItemState[]) => items.map((i) => i.entity_id);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("gearAsCharacter (FS-50MTX R37)", () => {
  function rest() {
    return {
      getItemInstances: vi.fn(async (_character: string) => ({ result: { items: [] } })),
      getLoadout: vi.fn(async (_character: string) => ({ result: {} })),
      getItemRarities: vi.fn(async () => ({ result: [] })),
      updateLoadout: vi.fn(
        async (_character: string, _slot: string, _id: string | null) => ({}),
      ),
      moveItemInstance: vi.fn(
        async (_character: string, _id: string, _to: ItemLocation) => ({}),
      ),
      destroyItemInstance: vi.fn(async (_character: string, _id: string) => {}),
    };
  }

  it("should make every gear call as the active character", async () => {
    const api = rest();
    const gear = gearAsCharacter(api, () => "ash");

    await gear.getItemInstances();
    await gear.getLoadout();
    await gear.updateLoadout("chest", "cloak");
    await gear.moveItemInstance("sword", "stash");

    expect(api.getItemInstances).toHaveBeenCalledWith("ash");
    expect(api.getLoadout).toHaveBeenCalledWith("ash");
    expect(api.updateLoadout).toHaveBeenCalledWith("ash", "chest", "cloak");
    expect(api.moveItemInstance).toHaveBeenCalledWith("ash", "sword", "stash");
  });

  it("should destroy as the active character (FS-DQ0VV R29)", async () => {
    const api = rest();
    await gearAsCharacter(api, () => "ash").destroyItemInstance("junk");
    expect(api.destroyItemInstance).toHaveBeenCalledWith("ash", "junk");
  });

  it("should read the active character at each call, so a changed character shows its own gear", async () => {
    const api = rest();
    let active = "ash";
    const gear = gearAsCharacter(api, () => active);

    await gear.getLoadout();
    active = "ember";
    await gear.getLoadout();

    expect(api.getLoadout.mock.calls.map(([c]) => c)).toEqual(["ash", "ember"]);
  });

  it("should leave the rarities alone, which belong to no character", async () => {
    const api = rest();
    await gearAsCharacter(api, () => null).getItemRarities();
    expect(api.getItemRarities).toHaveBeenCalledTimes(1);
  });

  it("should refuse, sending nothing, with no active character", async () => {
    const api = rest();
    const gear = gearAsCharacter(api, () => null);

    await expect(gear.getLoadout()).rejects.toThrow();
    await expect(gear.moveItemInstance("sword", "bag")).rejects.toThrow();
    expect(api.getLoadout).not.toHaveBeenCalled();
    expect(api.moveItemInstance).not.toHaveBeenCalled();
  });
});

describe("loadHubGear (FS-HRH2J R41)", () => {
  it("should put the loadout's ids in their slots and every other instance in the bag, in REST order", async () => {
    const api = fakeApi(
      [
        instance("ring"),
        instance("sword"),
        instance("cloak"),
        instance("helm"),
        instance("potion"),
      ],
      { weaponId: "sword", headId: "helm", chestId: "cloak", ring2Id: "ring" },
    );

    const { equipped, bag } = await loadHubGear(api);

    expect(equipped.weapon?.entity_id).toBe("sword");
    expect(equipped.head?.entity_id).toBe("helm");
    expect(equipped.body?.entity_id).toBe("cloak");
    expect(equipped.ring_2?.entity_id).toBe("ring");
    expect(equipped.ring_1).toBeNull();
    expect(ids(bag)).toEqual(["potion"]);
  });

  it("should put bag items not worn in the bag and stash items not worn in the stash, in REST order (FS-VPD8Y R27)", async () => {
    const api = fakeApi(
      [
        instance("s1", { location: "stash" }),
        instance("b1", { location: "bag" }),
        instance("sword", { location: "stash" }),
        instance("s2", { location: "stash" }),
        instance("helm", { location: "bag" }),
        instance("b2", { location: "bag" }),
      ],
      { weaponId: "sword", headId: "helm" },
    );

    const { equipped, bag, stash } = await loadHubGear(api);

    expect(equipped.weapon?.entity_id).toBe("sword");
    expect(equipped.head?.entity_id).toBe("helm");
    expect(ids(bag)).toEqual(["b1", "b2"]);
    expect(ids(stash)).toEqual(["s1", "s2"]);
  });

  it("should put an instance with no location in the bag, as an older gateway sends it (FS-VPD8Y R28)", async () => {
    const api = fakeApi([
      instance("old"),
      instance("s1", { location: "stash" }),
      instance("b1", { location: "bag" }),
    ]);

    const { bag, stash } = await loadHubGear(api);

    expect(ids(bag)).toEqual(["old", "b1"]);
    expect(ids(stash)).toEqual(["s1"]);
  });

  it("should map every backend slot name to its overlay slot", async () => {
    const names = [
      "weapon",
      "head",
      "chest",
      "gloves",
      "legs",
      "ring1",
      "ring2",
      "c1",
      "c2",
      "c3",
    ];
    const api = fakeApi(
      names.map((n) => instance(n)),
      {
        weaponId: "weapon",
        headId: "head",
        chestId: "chest",
        glovesId: "gloves",
        legsId: "legs",
        ring1Id: "ring1",
        ring2Id: "ring2",
        consumable1Id: "c1",
        consumable2Id: "c2",
        consumable3Id: "c3",
      },
    );

    const { equipped, bag } = await loadHubGear(api);

    const worn = Object.fromEntries(
      Object.entries(equipped).map(([slot, item]) => [slot, item?.entity_id]),
    );
    expect(worn).toEqual({
      weapon: "weapon",
      head: "head",
      body: "chest",
      hands: "gloves",
      feet: "legs",
      ring_1: "ring1",
      ring_2: "ring2",
      consumable_1: "c1",
      consumable_2: "c2",
      consumable_3: "c3",
    });
    expect(bag).toEqual([]);
  });

  it("should keep every unworn item past 30, dropping none (R23, R44)", async () => {
    const owned = Array.from({ length: 34 }, (_, i) => instance(`i${i}`));
    const { bag } = await loadHubGear(fakeApi(owned));
    expect(ids(bag)).toEqual(owned.map((o) => o.id));
  });

  it("should name rarities when they come, and load without them when they fail", async () => {
    const api = fakeApi([instance("sword", { rarity_id: "r1" })], {}, [
      { id: "r1", name: "rare" },
    ]);
    expect((await loadHubGear(api)).bag[0].rarity).toBe("rare");

    api.getItemRarities.mockRejectedValueOnce(new Error("down"));
    const { bag } = await loadHubGear(api);
    expect(ids(bag)).toEqual(["sword"]);
    expect(bag[0].rarity).toBeUndefined();
  });

  it("should ignore a loadout id the instances do not hold", async () => {
    const { equipped, bag } = await loadHubGear(
      fakeApi([instance("sword")], { weaponId: "gone" }),
    );
    expect(equipped.weapon).toBeNull();
    expect(ids(bag)).toEqual(["sword"]);
  });
});

describe("backendSlot (FS-HRH2J R42)", () => {
  it.each([
    ["body", "chest"],
    ["hands", "gloves"],
    ["feet", "legs"],
    ["weapon", "weapon"],
    ["ring_2", "ring_2"],
    ["consumable_3", "consumable_3"],
  ] as [EquipmentSlot, string][])("should send %s as %s", (slot, backend) => {
    expect(backendSlot(slot)).toBe(backend);
  });
});

/** The overlay as the hub drives it: what it was handed, and its open state. */
function fakePanel() {
  const panel = {
    /** The inventory (the right panel) is open. */
    visible: false,
    /** The character panel (the left) is open (FS-HRH2J § Change C1). */
    character: false,
    /** Open at the stash chest: the left panel is the stash (FS-VPD8Y R35). */
    stashMode: false,
    /** Open from the Smith's card: the left panel is the forge (FS-3R0CV R4). */
    forgeMode: false,
    stash: [] as ItemState[],
    status: undefined as string | undefined,
    statuses: [] as (string | undefined)[],
    inventory: [] as ItemState[],
    equipped: nothingWorn() as EquippedItems,
    onEquip: undefined as HubGearPanel["onEquip"],
    onUnequip: undefined as HubGearPanel["onUnequip"],
    mayEquip: undefined as HubGearPanel["mayEquip"],
    mayUnequip: undefined as HubGearPanel["mayUnequip"],
    onMove: undefined as HubGearPanel["onMove"],
    mayMove: undefined as HubGearPanel["mayMove"],
    mayLay: undefined as HubGearPanel["mayLay"],
    mayDestroy: undefined as HubGearPanel["mayDestroy"],
    toggle: vi.fn(() => {
      panel.visible = !panel.visible;
      panel.stashMode = false;
      panel.forgeMode = false;
    }),
    toggleCharacter: vi.fn(() => {
      if (panel.stashMode || panel.forgeMode) return;
      panel.character = !panel.character;
    }),
    hide: vi.fn(() => {
      panel.visible = false;
      panel.character = false;
      panel.stashMode = false;
      panel.forgeMode = false;
    }),
    openForge: vi.fn(() => {
      if (panel.visible) return;
      panel.character = false;
      panel.visible = true;
      panel.forgeMode = true;
    }),
    isForgeOpen: () => panel.visible && panel.forgeMode,
    openStash: vi.fn(() => {
      if (panel.visible) return;
      panel.character = false;
      panel.visible = true;
      panel.stashMode = true;
      panel.stash = [];
    }),
    isStashOpen: () => panel.visible && panel.stashMode,
    updateStash: vi.fn((items: ItemState[]) => {
      panel.stash = [...items];
    }),
    isVisible: () => panel.visible || panel.character,
    isInventoryOpen: () => panel.visible,
    isCharacterOpen: () => panel.character,
    /** The panels cover the left half of the screen, in this stand-in. */
    covers: (x: number) => panel.visible && x < 100,
    handleEquipKey: vi.fn(),
    updateInventory: vi.fn((items: ItemState[]) => {
      panel.inventory = [...items];
    }),
    updateEquipment: vi.fn((worn: EquippedItems) => {
      panel.equipped = { ...worn };
    }),
    setCharacterLevel: vi.fn(),
    updateCharacter: vi.fn(),
    setStatus: vi.fn((line: string | undefined) => {
      panel.status = line;
      panel.statuses.push(line);
    }),
    /** The bag items drawn faint, their destroy pending (FS-DQ0VV R22). */
    destroying: new Set<string>(),
    clearDestroying: vi.fn((id?: string) => {
      if (id === undefined) panel.destroying.clear();
      else panel.destroying.delete(id);
    }),
  };
  return panel;
}

/** `count` unworn bag items, b0, b1, ... */
const bagOf = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    instance(`b${i}`, { location: "bag" }),
  );

/**
 * An unequip as the overlay makes it: asked first, then drawn and handed on; whether it went
 * ahead. The fake panel does not draw, so it is only the hand-off here.
 */
function unequip(
  panel: ReturnType<typeof fakePanel>,
  slot: EquipmentSlot,
): boolean {
  const item = panel.equipped[slot] as ItemState;
  if (panel.mayUnequip && !panel.mayUnequip(item)) return false;
  panel.onUnequip?.(item, slot);
  return true;
}

/** An equip as the overlay makes it: asked first, then drawn and handed on; whether it went ahead. */
function equip(
  panel: ReturnType<typeof fakePanel>,
  item: ItemState,
  slot: EquipmentSlot,
): boolean {
  if (panel.mayEquip && !panel.mayEquip(item, slot)) return false;
  panel.onEquip?.(item, slot);
  return true;
}

/**
 * A move as the overlay makes it in stash mode: asked first, then drawn and handed on; whether
 * it went ahead (FS-VPD8Y R38–39).
 */
function moveItem(
  panel: ReturnType<typeof fakePanel>,
  item: ItemState,
  to: ItemLocation,
): boolean {
  if (panel.mayMove && !panel.mayMove(item, to)) return false;
  panel.onMove?.(item, to);
  return true;
}

/** Lets every settled promise's callbacks run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

function hubGearOnStage(
  instances: ItemInstance[] = [],
  loadout: Record<string, string> = {},
) {
  const panel = fakePanel();
  const api = fakeApi(instances, loadout);
  const notice = vi.fn();
  const gearChanged = vi.fn();
  // a refused load or change is logged; the test reads what the player sees
  vi.spyOn(console, "error").mockImplementation(() => {});
  const gear = new HubGear(panel, api, { notice, gearChanged });
  return { panel, api, notice, gearChanged, gear };
}

describe("HubGear (FS-HRH2J §E R40–44)", () => {
  it("should open at once with a loading line, then fill the gear and bag from REST", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [instance("sword"), instance("helm")],
      { weaponId: "sword" },
    );
    const instances = deferred<{ result: { items: ItemInstance[] } }>();
    api.getItemInstances.mockReturnValueOnce(instances.promise);

    gear.toggle();

    expect(gear.isOpen()).toBe(true);
    expect(panel.status).toBe(GEAR_LOADING);
    instances.resolve({
      result: { items: [instance("sword"), instance("helm")] },
    });
    await settle();
    expect(panel.status).toBeUndefined();
    expect(panel.equipped.weapon?.entity_id).toBe("sword");
    expect(ids(panel.inventory)).toEqual(["helm"]);
  });

  it.each([
    ["the inventory", (gear: HubGear) => gear.toggle()],
    ["the character panel", (gear: HubGear) => gear.toggleCharacter()],
  ])(
    "should keep what was last worn on show while %s reloads, so From gear never flashes Nothing worn",
    async (_panel, open) => {
      const { gear, panel, api } = hubGearOnStage([instance("sword")], {
        weaponId: "sword",
      });
      open(gear);
      await settle();
      open(gear);
      expect(panel.equipped.weapon?.entity_id).toBe("sword");

      // opened again: REST is asked anew (R41) and has not answered yet
      const instances = deferred<{ result: { items: ItemInstance[] } }>();
      api.getItemInstances.mockReturnValueOnce(instances.promise);
      open(gear);

      expect(panel.status).toBe(GEAR_LOADING);
      expect(panel.equipped.weapon?.entity_id).toBe("sword");
      instances.resolve({ result: { items: [instance("sword")] } });
      await settle();
      expect(panel.equipped.weapon?.entity_id).toBe("sword");
    },
  );

  /** Closes the overlay and opens it again with REST not answering yet; the answer to give it. */
  function reopenPending(
    gear: HubGear,
    api: ReturnType<typeof fakeApi>,
    open: (gear: HubGear) => void = (g) => g.toggle(),
  ) {
    gear.hide();
    const instances = deferred<{ result: { items: ItemInstance[] } }>();
    api.getItemInstances.mockReturnValueOnce(instances.promise);
    open(gear);
    return (items: ItemInstance[]) => instances.resolve({ result: { items } });
  }

  it("should keep the last bag on show while the inventory reloads, so it never flashes empty, then take REST's answer", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [instance("sword"), instance("helm"), instance("ring")],
      { weaponId: "sword" },
    );
    gear.toggle();
    // the first open knows nothing yet: the bag is empty until REST answers
    expect(ids(panel.inventory)).toEqual([]);
    await settle();

    const answer = reopenPending(gear, api);

    expect(panel.status).toBe(GEAR_LOADING);
    expect(ids(panel.inventory)).toEqual(["helm", "ring"]);
    answer([instance("sword"), instance("helm"), instance("boots")]);
    await settle();
    expect(panel.status).toBeUndefined();
    expect(ids(panel.inventory)).toEqual(["helm", "boots"]);
  });

  it("should keep the last stash and bag on show while the stash chest reloads, then take REST's answer", async () => {
    const { gear, panel, api } = hubGearOnStage([
      instance("b1", { location: "bag" }),
      instance("s1", { location: "stash" }),
    ]);
    gear.openStash();
    await settle();

    const answer = reopenPending(gear, api, (g) => g.openStash());

    expect(panel.status).toBe(GEAR_LOADING);
    expect(ids(panel.stash)).toEqual(["s1"]);
    expect(ids(panel.inventory)).toEqual(["b1"]);
    answer([
      instance("b1", { location: "bag" }),
      instance("s1", { location: "stash" }),
      instance("s2", { location: "stash" }),
    ]);
    await settle();
    expect(ids(panel.stash)).toEqual(["s1", "s2"]);
  });

  it("should keep the bag in step with an equip and an unequip, as the overlay drew them, for the next open", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [instance("sword"), instance("helm"), instance("ring")],
      { weaponId: "sword" },
    );
    gear.toggle();
    await settle();
    expect(equip(panel, panel.inventory[0], "head")).toBe(true);
    await settle();
    expect(unequip(panel, "weapon")).toBe(true);
    await settle();

    reopenPending(gear, api);

    // the helm left the bag for its slot; the sword came off to the end of the bag
    expect(ids(panel.inventory)).toEqual(["ring", "sword"]);
    expect(panel.equipped.head?.entity_id).toBe("helm");
    expect(panel.equipped.weapon).toBeNull();
  });

  it("should keep the bag in step with a swap, what was worn going to the end of the bag", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [instance("sword"), instance("axe"), instance("ring")],
      { weaponId: "sword" },
    );
    gear.toggle();
    await settle();
    expect(equip(panel, panel.inventory[0], "weapon")).toBe(true);
    await settle();

    reopenPending(gear, api);

    expect(ids(panel.inventory)).toEqual(["ring", "sword"]);
    expect(panel.equipped.weapon?.entity_id).toBe("axe");
  });

  it("should keep the bag and stash in step with a move, to the end of the other side, for the next open", async () => {
    const { gear, panel, api } = hubGearOnStage([
      instance("b1", { location: "bag" }),
      instance("b2", { location: "bag" }),
      instance("s1", { location: "stash" }),
    ]);
    gear.openStash();
    await settle();
    expect(moveItem(panel, panel.inventory[0], "stash")).toBe(true);
    await settle();
    expect(moveItem(panel, panel.stash[0], "bag")).toBe(true);
    await settle();

    reopenPending(gear, api, (g) => g.openStash());

    expect(ids(panel.inventory)).toEqual(["b2", "s1"]);
    expect(ids(panel.stash)).toEqual(["b1"]);
  });

  it("should load again on every open (R41)", async () => {
    const { gear, api } = hubGearOnStage();
    gear.toggle();
    await settle();
    gear.toggle();
    gear.toggle();
    await settle();
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(api.getLoadout).toHaveBeenCalledTimes(2);
  });

  it("should show an error line when the load fails, and try again on the next open (R43)", async () => {
    const { gear, panel, api } = hubGearOnStage([instance("sword")]);
    api.getLoadout.mockRejectedValueOnce(new Error("down"));

    gear.toggle();
    await settle();
    expect(panel.status).toBe(GEAR_LOAD_FAILED);

    gear.toggle();
    gear.toggle();
    await settle();
    expect(panel.status).toBeUndefined();
    expect(ids(panel.inventory)).toEqual(["sword"]);
  });

  it("should send an equip as updateLoadout with the backend slot, busy until it answers (R42)", async () => {
    const { gear, panel, api } = hubGearOnStage([instance("cloak")]);
    gear.toggle();
    await settle();
    const call = deferred<{ result: object }>();
    api.updateLoadout.mockReturnValueOnce(call.promise);

    const cloak = panel.inventory[0];
    panel.onEquip?.(cloak, "body");

    expect(api.updateLoadout).toHaveBeenCalledWith("chest", "cloak");
    expect(panel.status).toBe(GEAR_BUSY);
    call.resolve({ result: {} });
    await settle();
    expect(panel.status).toBeUndefined();
    // optimistic: no reload after a change the server took
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
  });

  it("should send an unequip as updateLoadout with no id while the bag has room (R42)", async () => {
    const owned = bagOf(29);
    const { gear, panel, api, notice } = hubGearOnStage(
      [...owned, instance("helm", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    expect(unequip(panel, "head")).toBe(true);

    expect(api.updateLoadout).toHaveBeenCalledWith("head", null);
    expect(notice).not.toHaveBeenCalled();
  });

  it.each([30, 31])(
    "should send no unequip and say the bag is full with %i in the bag (FS-VPD8Y R29)",
    async (count) => {
      const { gear, panel, api, notice } = hubGearOnStage(
        [...bagOf(count), instance("helm", { location: "bag" })],
        { headId: "helm" },
      );
      gear.toggle();
      await settle();

      expect(unequip(panel, "head")).toBe(false);

      expect(api.updateLoadout).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
      expect(panel.status).toBeUndefined();
    },
  );

  it("should not count stash items toward a full bag (FS-VPD8Y R29)", async () => {
    const stashed = Array.from({ length: 40 }, (_, i) =>
      instance(`s${i}`, { location: "stash" }),
    );
    const { gear, panel, api } = hubGearOnStage(
      [...stashed, instance("helm", { location: "stash" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    expect(unequip(panel, "head")).toBe(true);
    expect(api.updateLoadout).toHaveBeenCalledWith("head", null);
  });

  it("should always send a swap, even with a full bag (FS-VPD8Y R29)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage(
      [...bagOf(30), instance("helm", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    panel.onEquip?.(panel.inventory[0], "head");

    expect(api.updateLoadout).toHaveBeenCalledWith("head", "b0");
    expect(notice).not.toHaveBeenCalled();
  });

  it("should count the bag as the changes it sent leave it (FS-VPD8Y R29)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage(
      [
        ...bagOf(29),
        instance("helm", { location: "bag" }),
        instance("ring", { location: "bag" }),
      ],
      { headId: "helm", ring1Id: "ring" },
    );
    gear.toggle();
    await settle();

    expect(unequip(panel, "head")).toBe(true);
    await settle();
    expect(unequip(panel, "ring_1")).toBe(false);
    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);

    // an equip into an empty slot takes one out of the bag, so there is room again
    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();
    expect(unequip(panel, "ring_1")).toBe(true);
    expect(api.updateLoadout).toHaveBeenCalledTimes(3);
  });

  it("should send one change at a time, ignoring a second while the first is in flight", async () => {
    const { gear, panel, api } = hubGearOnStage([instance("a"), instance("b")]);
    gear.toggle();
    await settle();
    api.updateLoadout.mockReturnValueOnce(
      deferred<{ result: object }>().promise,
    );

    panel.onEquip?.(panel.inventory[0], "weapon");
    panel.onEquip?.(panel.inventory[1], "head");

    expect(api.updateLoadout).toHaveBeenCalledTimes(1);
  });

  it("should say so and reload from REST when a change fails (R43)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([instance("sword")]);
    gear.toggle();
    await settle();
    api.updateLoadout.mockRejectedValueOnce(new Error("refused"));

    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();

    expect(notice).toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(panel.equipped.weapon).toBeNull();
    expect(ids(panel.inventory)).toEqual(["sword"]);
  });

  it("should say the bag is full and reload when the server refuses with BAG_FULL (FS-VPD8Y R29)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage(
      [instance("helm", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();
    api.updateLoadout.mockRejectedValueOnce(
      new ApiError({
        code: "BAG_FULL",
        status: 400,
        detail: "bag full",
        errors: [],
      }),
    );

    expect(unequip(panel, "head")).toBe(true);
    await settle();

    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
    expect(notice).not.toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(panel.equipped.head?.entity_id).toBe("helm");
  });

  it("should say the item is not free and reload when the server refuses an equip with ITEM_NOT_AVAILABLE (FS-18Z5F story 14)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([instance("sword")]);
    gear.toggle();
    await settle();
    api.updateLoadout.mockRejectedValueOnce(
      new ApiError({
        code: "ITEM_NOT_AVAILABLE",
        status: 409,
        detail: "listed",
        errors: [],
      }),
    );

    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();

    expect(notice).toHaveBeenCalledWith(NOT_FREE_NOTICE);
    expect(notice).not.toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(panel.equipped.weapon).toBeNull();
    expect(ids(panel.inventory)).toEqual(["sword"]);
  });

  it("should say the item is not free and reload the real bag and stash when the server refuses an equip with NOT_FOUND (FS-50MTX R15)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([instance("sword")]);
    gear.toggle();
    await settle();
    api.updateLoadout.mockRejectedValueOnce(
      new ApiError({ code: "NOT_FOUND", status: 404, detail: "gone", errors: [] }),
    );

    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();

    expect(notice).toHaveBeenCalledWith(NOT_FREE_NOTICE);
    expect(notice).not.toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(panel.equipped.weapon).toBeNull();
    expect(ids(panel.inventory)).toEqual(["sword"]);
  });

  it("should keep the generic words for any other coded refusal (FS-HRH2J R43)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([instance("sword")]);
    gear.toggle();
    await settle();
    api.updateLoadout.mockRejectedValueOnce(
      new ApiError({
        code: "SERVICE_UNAVAILABLE",
        status: 503,
        detail: "down",
        errors: [],
      }),
    );

    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();

    expect(notice).toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
  });

  it("should let a change finish after the overlay closes, and reload after it on the next open (edge state)", async () => {
    const { gear, panel, api } = hubGearOnStage([instance("sword")]);
    gear.toggle();
    await settle();
    const call = deferred<{ result: object }>();
    api.updateLoadout.mockReturnValueOnce(call.promise);
    panel.onEquip?.(panel.inventory[0], "weapon");

    expect(gear.hide()).toBe(true);
    gear.toggle();
    // the load waits for the change, so it never reads gear from before it
    await settle();
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(panel.status).toBe(GEAR_BUSY);

    call.resolve({ result: {} });
    await settle();
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(panel.status).toBeUndefined();
  });

  it("should drop a load that lands after the overlay was closed and opened again", async () => {
    const { gear, panel, api } = hubGearOnStage();
    const stale = deferred<{ result: { items: ItemInstance[] } }>();
    api.getItemInstances.mockReturnValueOnce(stale.promise);
    gear.toggle();
    gear.toggle();
    api.getItemInstances.mockResolvedValueOnce({
      result: { items: [instance("fresh")] },
    });
    gear.toggle();
    await settle();

    stale.resolve({ result: { items: [instance("stale")] } });
    await settle();
    expect(ids(panel.inventory)).toEqual(["fresh"]);
  });

  it("should hand E to the panel only while open", () => {
    const { gear, panel } = hubGearOnStage();
    expect(gear.equipKey()).toBe(false);
    gear.toggle();
    expect(gear.equipKey()).toBe(true);
    expect(panel.handleEquipKey).toHaveBeenCalledTimes(1);
  });

  it("should close only when open, saying whether it did", () => {
    const { gear } = hubGearOnStage();
    expect(gear.hide()).toBe(false);
    gear.toggle();
    expect(gear.hide()).toBe(true);
    expect(gear.isOpen()).toBe(false);
  });

  it("should hand the player's state and level to the stats panel (R24)", () => {
    const { gear, panel } = hubGearOnStage();
    const me = { username: "Ignis", class: "mage", level: 4 };
    gear.updateCharacter(me);
    gear.setCharacterLevel(4);
    expect(panel.updateCharacter).toHaveBeenCalledWith(me);
    expect(panel.setCharacterLevel).toHaveBeenCalledWith(4);
  });

  it("should cover a point over the open overlay's panels only, never while closed (R8)", () => {
    const { gear } = hubGearOnStage();
    expect(gear.covers(10, 10)).toBe(false);
    gear.toggle();
    expect(gear.covers(10, 10)).toBe(true);
    expect(gear.covers(400, 10)).toBe(false);
  });
});

describe("HubGear at the stash chest (FS-VPD8Y §F R35–37)", () => {
  const stocked = [
    instance("sword", { location: "bag" }),
    instance("s1", { location: "stash" }),
    instance("b1", { location: "bag" }),
    instance("s2", { location: "stash" }),
  ];

  it("should open the overlay in stash mode and fill the stash, the bag and the gear from REST", async () => {
    const { gear, panel } = hubGearOnStage(stocked, { weaponId: "sword" });

    expect(gear.openStash()).toBe(true);

    expect(gear.isOpen()).toBe(true);
    expect(gear.stashOpen()).toBe(true);
    expect(panel.status).toBe(GEAR_LOADING);
    await settle();
    expect(panel.status).toBeUndefined();
    expect(ids(panel.stash)).toEqual(["s1", "s2"]);
    expect(ids(panel.inventory)).toEqual(["b1"]);
    expect(panel.equipped.weapon?.entity_id).toBe("sword");
  });

  it("should leave an open overlay as it is, loading nothing (R34: E stays the overlay's)", async () => {
    const { gear, api } = hubGearOnStage(stocked);
    gear.toggle();
    await settle();

    expect(gear.openStash()).toBe(false);
    await settle();
    expect(gear.stashOpen()).toBe(false);
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
  });

  it("should show the error line when the stash's load fails, and retry on reopening (edge state)", async () => {
    const { gear, panel, api } = hubGearOnStage(stocked);
    api.getItemInstances.mockRejectedValueOnce(new Error("down"));

    gear.openStash();
    await settle();
    expect(panel.status).toBe(GEAR_LOAD_FAILED);

    gear.hide();
    gear.openStash();
    await settle();
    expect(panel.status).toBeUndefined();
    expect(ids(panel.stash)).toEqual(["s1", "s2"]);
  });

  it("should end stash mode on closing, the next I or B a plain open (R37)", async () => {
    const { gear } = hubGearOnStage(stocked);
    gear.openStash();
    await settle();
    gear.toggle();
    expect(gear.stashOpen()).toBe(false);
    gear.toggle();
    expect(gear.isOpen()).toBe(true);
    expect(gear.stashOpen()).toBe(false);
  });

  it("should count the bag without the stash, so a full-bag pre-check reads the bag alone (FS-VPD8Y R29)", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [
        instance("helm", { location: "bag" }),
        ...Array.from({ length: 40 }, (_, i) =>
          instance(`s${i}`, { location: "stash" }),
        ),
      ],
      { headId: "helm" },
    );
    gear.openStash();
    await settle();
    expect(unequip(panel, "head")).toBe(true);
    expect(api.updateLoadout).toHaveBeenCalledWith("head", null);
  });
});

// FS-3R0CV §B R4–R5 (I-3R0CV-1): the Smith's forge opens the overlay as the stash chest does, its
// load and its purse read the same, and draws no stash
describe("HubGear at the Smith's forge (FS-3R0CV R4–R5)", () => {
  const stocked = [
    instance("sword", { location: "bag" }),
    instance("s1", { location: "stash" }),
    instance("b1", { location: "bag" }),
  ];

  it("should open the overlay in forge mode, loading the gear and the bag from REST and reading the purse, the stash not drawn", async () => {
    const panel = fakePanel();
    const api = fakeApi(stocked, { weaponId: "sword" });
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const gear = new HubGear(panel, api, { notice: vi.fn() }, purse);

    expect(gear.openForge()).toBe(true);
    expect(gear.isOpen()).toBe(true);
    expect(gear.forgeOpen()).toBe(true);
    expect(gear.stashOpen()).toBe(false);
    expect(panel.status).toBe(GEAR_LOADING);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    await settle();
    expect(panel.status).toBeUndefined();
    expect(ids(panel.inventory)).toEqual(["b1"]);
    expect(panel.equipped.weapon?.entity_id).toBe("sword");
    expect(panel.stashMode).toBe(false);
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(api.getLoadout).toHaveBeenCalledTimes(1);
  });

  it("should leave an open inventory as it is, loading nothing and reading no purse (R4: only from closed)", async () => {
    const panel = fakePanel();
    const api = fakeApi(stocked);
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const gear = new HubGear(panel, api, { notice: vi.fn() }, purse);
    gear.toggle();
    await settle();

    expect(gear.openForge()).toBe(false);
    await settle();
    expect(gear.forgeOpen()).toBe(false);
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
  });

  // FS-3R0CV §C R10–R13 (I-3R0CV-2): the overlay asks before laying; a refusal is the hub's notice,
  // and nothing of laying reaches REST
  it.each([
    ["a sword", instance("blade", { location: "bag", status: "AVAILABLE", item_type: "weapon" }), undefined],
    ["an item above the character's level", instance("great", { location: "bag", status: "AVAILABLE", item_type: "weapon", required_level: 40 }), undefined],
    ["a potion", instance("draught", { location: "bag", status: "AVAILABLE", item_type: "consumable" }), NOT_GEAR_NOTICE],
    ["a listed sword", instance("blade", { location: "bag", status: "LISTED", item_type: "weapon" }), LISTED_NOTICE],
    ["a settling sword", instance("blade", { location: "bag", status: "PENDING_SETTLEMENT", item_type: "weapon" }), SETTLING_NOTICE],
    ["a sword still in a delve", instance("blade", { location: "bag", status: "IN_RUN", item_type: "weapon" }), IN_RUN_NOTICE],
  ] as const)("should answer a lay of %s, any refusal in the notice, sending nothing (R10, R12, R13)", async (_what, held, words) => {
    const { gear, panel, api, notice } = hubGearOnStage([held]);
    gear.openForge();
    await settle();

    expect(panel.mayLay?.(panel.inventory[0])).toBe(words === undefined);

    if (words === undefined) expect(notice).not.toHaveBeenCalled();
    else expect(notice).toHaveBeenCalledWith(words);
    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(api.moveItemInstance).not.toHaveBeenCalled();
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(panel.status).toBeUndefined();
  });

  it("should refuse the character panel while the forge is open, and end forge mode on closing (R4, R16)", async () => {
    const { gear } = hubGearOnStage(stocked);
    gear.openForge();
    await settle();
    expect(gear.toggleCharacter()).toBe(false);
    gear.hide();
    expect(gear.forgeOpen()).toBe(false);
    gear.toggle();
    expect(gear.forgeOpen()).toBe(false);
  });
});

describe("HubGear moving items between bag and stash (FS-VPD8Y §F R38–42)", () => {
  const stashOf = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      instance(`s${i}`, { location: "stash" }),
    );

  async function stashOpen(
    instances: ItemInstance[],
    loadout: Record<string, string> = {},
  ) {
    const stage = hubGearOnStage(instances, loadout);
    stage.gear.openStash();
    await settle();
    return stage;
  }

  it("should send a bag item to the stash as one moveItemInstance, busy until it answers (R38, R41)", async () => {
    const { panel, api, notice } = await stashOpen([
      instance("b1", { location: "bag" }),
    ]);
    const pending = deferred<{ result: object }>();
    api.moveItemInstance.mockReturnValueOnce(pending.promise);

    expect(moveItem(panel, panel.inventory[0], "stash")).toBe(true);

    expect(api.moveItemInstance).toHaveBeenCalledTimes(1);
    expect(api.moveItemInstance).toHaveBeenCalledWith("b1", "stash");
    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(panel.status).toBe(GEAR_BUSY);
    pending.resolve({ result: {} });
    await settle();
    expect(panel.status).toBeUndefined();
    expect(notice).not.toHaveBeenCalled();
  });

  // the town holds its walk keys while stash mode is reported (§ Change: Opening the stash holds the
  // player still, R45), so a move in flight must not end it: only closing the overlay does (R50)
  it("should stay in stash mode while a move is in flight and after it answers (R50)", async () => {
    const { gear, panel, api } = await stashOpen([
      instance("b1", { location: "bag" }),
    ]);
    const pending = deferred<{ result: object }>();
    api.moveItemInstance.mockReturnValueOnce(pending.promise);

    expect(moveItem(panel, panel.inventory[0], "stash")).toBe(true);
    expect(panel.status).toBe(GEAR_BUSY);
    expect(gear.stashOpen()).toBe(true);
    pending.resolve({ result: {} });
    await settle();
    expect(panel.status).toBeUndefined();
    expect(gear.stashOpen()).toBe(true);
  });

  it("should send a stash item to the bag (R38)", async () => {
    const { panel, api } = await stashOpen([
      instance("s1", { location: "stash" }),
    ]);

    expect(moveItem(panel, panel.stash[0], "bag")).toBe(true);

    expect(api.moveItemInstance).toHaveBeenCalledWith("s1", "bag");
  });

  it("should not send a move into a bag of 30, saying the bag is full (R39)", async () => {
    const { panel, api, notice } = await stashOpen([
      ...bagOf(30),
      instance("s1", { location: "stash" }),
    ]);

    expect(moveItem(panel, panel.stash[0], "bag")).toBe(false);

    expect(notice).toHaveBeenCalledWith(BAG_FULL_NOTICE);
    expect(api.moveItemInstance).not.toHaveBeenCalled();
  });

  it("should not send a move into a stash of 60, saying the stash is full (R39)", async () => {
    const { panel, api, notice } = await stashOpen([
      ...stashOf(60),
      instance("b1", { location: "bag" }),
    ]);

    expect(moveItem(panel, panel.inventory[0], "stash")).toBe(false);

    expect(notice).toHaveBeenCalledWith(STASH_FULL_NOTICE);
    expect(api.moveItemInstance).not.toHaveBeenCalled();
  });

  it("should let a move out of an over-full stash go (user story 21)", async () => {
    const { panel, api } = await stashOpen(stashOf(64));

    expect(moveItem(panel, panel.stash[0], "bag")).toBe(true);
    expect(api.moveItemInstance).toHaveBeenCalledWith("s0", "bag");
  });

  // FS-GTNP8 R12 amends R39's words for a listed or settling item
  it.each([
    ["LISTED", "stash", LISTED_NOTICE],
    ["PENDING_SETTLEMENT", "bag", SETTLING_NOTICE],
    ["IN_ESCROW", "stash", NOT_FREE_NOTICE],
  ] as const)(
    "should not send a move of a %s item from the %s, saying why (R39, FS-GTNP8 R12)",
    async (status, from, words) => {
      const { panel, api, notice } = await stashOpen([
        instance("x", { location: from, status }),
      ]);
      const item = from === "bag" ? panel.inventory[0] : panel.stash[0];

      expect(moveItem(panel, item, from === "bag" ? "stash" : "bag")).toBe(
        false,
      );

      expect(notice).toHaveBeenCalledWith(words);
      expect(notice).toHaveBeenCalledTimes(1);
      expect(api.moveItemInstance).not.toHaveBeenCalled();
    },
  );

  it("should send one move at a time, ignoring a second while the first is in flight (R41)", async () => {
    const { panel, api } = await stashOpen([
      instance("b1", { location: "bag" }),
      instance("b2", { location: "bag" }),
    ]);
    api.moveItemInstance.mockReturnValueOnce(
      deferred<{ result: object }>().promise,
    );

    moveItem(panel, panel.inventory[0], "stash");
    moveItem(panel, panel.inventory[1], "stash");
    unequip(panel, "head");

    expect(api.moveItemInstance).toHaveBeenCalledTimes(1);
    expect(api.updateLoadout).not.toHaveBeenCalled();
  });

  it("should count the bag and the stash as the moves it sent leave them (R39)", async () => {
    const { panel, api, notice } = await stashOpen(
      [...bagOf(30), instance("helm", { location: "bag" }), ...stashOf(59)],
      { headId: "helm" },
    );
    // the bag is full: nothing comes off
    expect(unequip(panel, "head")).toBe(false);

    // one bag item into the stash leaves room in the bag and fills the stash
    expect(moveItem(panel, panel.inventory[0], "stash")).toBe(true);
    await settle();
    expect(moveItem(panel, panel.inventory[1], "stash")).toBe(false);
    expect(notice).toHaveBeenLastCalledWith(STASH_FULL_NOTICE);
    expect(unequip(panel, "head")).toBe(true);
    await settle();

    // the bag is full again, so nothing comes out of the stash
    expect(moveItem(panel, panel.stash[0], "bag")).toBe(false);
    expect(notice).toHaveBeenLastCalledWith(BAG_FULL_NOTICE);
    expect(api.moveItemInstance).toHaveBeenCalledTimes(1);
    expect(api.updateLoadout).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["BAG_FULL", BAG_FULL_NOTICE],
    ["STASH_FULL", STASH_FULL_NOTICE],
    ["ITEM_NOT_AVAILABLE", NOT_FREE_NOTICE],
    ["ITEM_WORN", NOT_FREE_NOTICE],
    ["NOT_FOUND", NOT_FREE_NOTICE],
    ["SERVICE_UNAVAILABLE", GEAR_CHANGE_FAILED],
    ["UNKNOWN_ERROR", GEAR_CHANGE_FAILED],
  ])(
    "should show the notice for a %s refusal and reload gear, bag and stash (R42)",
    async (code, words) => {
      const { panel, api, notice } = await stashOpen([
        instance("b1", { location: "bag" }),
        instance("s1", { location: "stash" }),
      ]);
      api.moveItemInstance.mockRejectedValueOnce(
        new ApiError({ code, status: 400, detail: "refused", errors: [] }),
      );

      moveItem(panel, panel.inventory[0], "stash");
      await settle();

      expect(notice).toHaveBeenCalledTimes(1);
      expect(notice).toHaveBeenCalledWith(words);
      expect(api.getItemInstances).toHaveBeenCalledTimes(2);
      expect(ids(panel.inventory)).toEqual(["b1"]);
      expect(ids(panel.stash)).toEqual(["s1"]);
      expect(gearStashStillOpen(panel)).toBe(true);
    },
  );

  it("should show the generic notice for a refusal that is not an ApiError (R42)", async () => {
    const { panel, api, notice } = await stashOpen([
      instance("b1", { location: "bag" }),
    ]);
    api.moveItemInstance.mockRejectedValueOnce(new Error("offline"));

    moveItem(panel, panel.inventory[0], "stash");
    await settle();

    expect(notice).toHaveBeenCalledWith(GEAR_CHANGE_FAILED);
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
  });

  it("should let a move finish after the overlay closes, the next open reloading after it (edge state: in flight on close)", async () => {
    const { gear, panel, api } = await stashOpen([
      instance("b1", { location: "bag" }),
    ]);
    const pending = deferred<{ result: object }>();
    api.moveItemInstance.mockReturnValueOnce(pending.promise);
    moveItem(panel, panel.inventory[0], "stash");

    gear.hide();
    gear.openStash();
    await settle();
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    pending.resolve({ result: {} });
    await settle();
    expect(api.getItemInstances).toHaveBeenCalledTimes(2);
  });
});

/** Whether the fake overlay is still open in stash mode. */
function gearStashStillOpen(panel: ReturnType<typeof fakePanel>): boolean {
  return panel.isStashOpen();
}

describe("HubGear with items still in a delve (FS-18Z5F R38)", () => {
  const inDelve = (id: string, location: "bag" | "stash" = "bag") =>
    instance(id, { location, status: "IN_RUN" });

  it("should send no equip for an IN_RUN bag item, saying it is still in a delve", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([inDelve("cloak")]);
    gear.toggle();
    await settle();

    expect(equip(panel, panel.inventory[0], "body")).toBe(false);

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith(IN_RUN_NOTICE);
    expect(panel.status).toBeUndefined();
  });

  it("should send no unequip for a worn IN_RUN item", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([inDelve("helm")], {
      headId: "helm",
    });
    gear.toggle();
    await settle();

    expect(unequip(panel, "head")).toBe(false);

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith(IN_RUN_NOTICE);
  });

  it("should send no equip that would take a worn IN_RUN item off", async () => {
    const { gear, panel, api, notice } = hubGearOnStage(
      [inDelve("helm"), instance("cap", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    expect(equip(panel, panel.inventory[0], "head")).toBe(false);

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith(IN_RUN_NOTICE);
  });

  it("should still send an equip of a free item into an empty slot", async () => {
    const { gear, panel, api } = hubGearOnStage(
      [inDelve("helm"), instance("cloak", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    expect(equip(panel, panel.inventory[0], "body")).toBe(true);

    expect(api.updateLoadout).toHaveBeenCalledWith("chest", "cloak");
  });

  it.each([
    ["bag", "stash"],
    ["stash", "bag"],
  ] as const)(
    "should send no move of an IN_RUN %s item, saying it is still in a delve",
    async (from, to) => {
      const { gear, panel, api, notice } = hubGearOnStage([
        inDelve("relic", from),
      ]);
      gear.openStash();
      await settle();
      const relic = from === "bag" ? panel.inventory[0] : panel.stash[0];

      expect(moveItem(panel, relic, to)).toBe(false);

      expect(api.moveItemInstance).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(IN_RUN_NOTICE);
    },
  );
});

describe("HubGear, a drop on the trash (FS-DQ0VV R11)", () => {
  it.each([
    ["a free sword", "AVAILABLE", undefined],
    ["a listed sword", "LISTED", LISTED_DESTROY_NOTICE],
    ["a settling sword", "PENDING_SETTLEMENT", LISTED_DESTROY_NOTICE],
    ["a sword still in a delve", "IN_RUN", IN_RUN_NOTICE],
  ] as const)("should answer a drop of %s, any refusal in the notice, sending nothing", async (_what, status, words) => {
    const { gear, panel, api, notice } = hubGearOnStage([instance("blade", { location: "bag", status, item_type: "weapon" })]);
    gear.toggle();
    await settle();

    expect(panel.mayDestroy?.(panel.inventory[0])).toBe(words === undefined);

    if (words === undefined) expect(notice).not.toHaveBeenCalled();
    else expect(notice).toHaveBeenCalledWith(words);
    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(api.moveItemInstance).not.toHaveBeenCalled();
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(panel.status).toBeUndefined();
  });
});

// FS-DQ0VV §D (I-DQ0VV-5): the confirm's Destroy, sent as one REST delete; the item leaves only on the answer
describe("HubGear, Destroy in town (FS-DQ0VV R29–R30, R22)", () => {
  /** The inventory opened on `instances`, `id` dropped on the trash and marked faint as the confirm does. */
  async function destroyed(instances: ItemInstance[], id = instances[0].id!) {
    const stage = hubGearOnStage(instances);
    stage.gear.toggle();
    await settle();
    const item = stage.panel.inventory.find((i) => i.entity_id === id)!;
    stage.panel.destroying.add(id);
    stage.gear.destroy(item);
    return { ...stage, item };
  }

  it("should send the delete once and, on 204, take the item out of the bag with no reload and no notice", async () => {
    const { panel, api, notice } = await destroyed([instance("junk", { location: "bag" }), instance("keep", { location: "bag" })]);

    expect(api.destroyItemInstance).toHaveBeenCalledTimes(1);
    expect(api.destroyItemInstance).toHaveBeenCalledWith("junk");
    await settle();

    expect(ids(panel.inventory)).toEqual(["keep"]);
    expect(panel.destroying.has("junk")).toBe(false);
    expect(api.getItemInstances).toHaveBeenCalledTimes(1);
    expect(notice).not.toHaveBeenCalled();
    expect(panel.status).toBeUndefined();
  });

  it("should leave the item in the bag, faint, while the delete is in flight, and take no other change meanwhile (R22, R29)", async () => {
    const stage = hubGearOnStage([instance("junk", { location: "bag" }), instance("sword", { location: "bag" })]);
    stage.gear.toggle();
    await settle();
    const answer = deferred<void>();
    stage.api.destroyItemInstance.mockReturnValueOnce(answer.promise);
    stage.panel.destroying.add("junk");

    stage.gear.destroy(stage.panel.inventory[0]);
    expect(equip(stage.panel, stage.panel.inventory[1], "weapon")).toBe(true);

    expect(stage.panel.status).toBe(GEAR_BUSY);
    expect(ids(stage.panel.inventory)).toEqual(["junk", "sword"]);
    expect(stage.panel.destroying.has("junk")).toBe(true);
    expect(stage.api.updateLoadout).not.toHaveBeenCalled();
    answer.resolve();
    await settle();
    expect(ids(stage.panel.inventory)).toEqual(["sword"]);
    expect(stage.panel.status).toBeUndefined();
  });

  it("should play no item_swap for a destroy (FS-AND39 R7 is for wear, take-off and move)", async () => {
    const { gearChanged } = await destroyed([instance("junk", { location: "bag" })]);
    await settle();
    expect(gearChanged).not.toHaveBeenCalled();
  });

  it.each<[string, unknown, string | undefined]>([
    ["404 NOT_FOUND (gone from another tab)", new ApiError({ code: "NOT_FOUND", status: 404, detail: "gone", errors: [] }), undefined],
    ["400 ITEM_NOT_AVAILABLE (listed from another tab)", new ApiError({ code: "ITEM_NOT_AVAILABLE", status: 400, detail: "listed", errors: [] }), LISTED_DESTROY_NOTICE],
    ["400 ITEM_WORN", new ApiError({ code: "ITEM_WORN", status: 400, detail: "worn", errors: [] }), GEAR_CHANGE_FAILED],
    ["a 500", new ApiError({ code: "INTERNAL", status: 500, detail: "boom", errors: [] }), GEAR_CHANGE_FAILED],
    ["a network failure", new Error("offline"), GEAR_CHANGE_FAILED],
  ])("should answer %s by its code: drawn as before, its words if any, and the gear reloaded (R30)", async (_what, err, words) => {
    const stage = hubGearOnStage([instance("junk", { location: "bag" })]);
    stage.api.destroyItemInstance.mockRejectedValueOnce(err);
    stage.gear.toggle();
    await settle();
    stage.panel.destroying.add("junk");

    stage.gear.destroy(stage.panel.inventory[0]);
    await settle();

    expect(stage.panel.destroying.has("junk")).toBe(false);
    if (words === undefined) expect(stage.notice).not.toHaveBeenCalled();
    else expect(stage.notice.mock.calls).toEqual([[words]]);
    expect(stage.api.getItemInstances).toHaveBeenCalledTimes(2);
    expect(ids(stage.panel.inventory)).toEqual(["junk"]);
    expect(stage.panel.status).toBeUndefined();
  });

  it("should take a laid item out of the bag the forge draws, so the anvil empties, silently (Edge States, FS-3R0CV R19)", async () => {
    const stage = hubGearOnStage([instance("blade", { location: "bag", item_type: "weapon" }), instance("b1", { location: "bag" })]);
    stage.gear.openForge();
    await settle();
    expect(stage.panel.mayLay?.(stage.panel.inventory[0])).toBe(true);

    stage.gear.destroy(stage.panel.inventory[0]);
    await settle();

    expect(stage.panel.updateInventory).toHaveBeenLastCalledWith([expect.objectContaining({ entity_id: "b1" })]);
    expect(stage.gear.forgeOpen()).toBe(true);
    expect(stage.notice).not.toHaveBeenCalled();
  });

  it("should send nothing while a status line shows, drawing the item as before at once", async () => {
    const stage = hubGearOnStage([instance("junk", { location: "bag" })]);
    stage.gear.toggle();
    await settle();
    stage.api.updateLoadout.mockReturnValueOnce(deferred<{ result: object }>().promise);
    equip(stage.panel, stage.panel.inventory[0], "weapon");
    stage.panel.destroying.add("other");

    stage.gear.destroy({ entity_id: "other", name: "other" } as ItemState);

    expect(stage.api.destroyItemInstance).not.toHaveBeenCalled();
    expect(stage.panel.destroying.has("other")).toBe(false);
  });

  it("should hand the bag of every REST load to the port, so an open confirm hears an item gone (Edge States)", async () => {
    const panel = fakePanel();
    const api = fakeApi([instance("b1", { location: "bag" }), instance("s1", { location: "stash" })]);
    const loaded = vi.fn();
    const gear = new HubGear(panel, api, { notice: vi.fn(), loaded });

    gear.openStash();
    await settle();

    expect(loaded).toHaveBeenCalledTimes(1);
    expect(ids(loaded.mock.calls[0][0])).toEqual(["b1"]);
  });
});

describe("HubGear purse line (FS-7TGZ3 §C R8–9)", () => {
  function withPurse() {
    const panel = fakePanel();
    const api = fakeApi();
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    const gear = new HubGear(panel, api, { notice: vi.fn() }, purse);
    return { panel, gear, purse };
  }

  it("should read the purse on every open, and not on closing (R8)", () => {
    const { gear, purse } = withPurse();
    gear.toggle();
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    gear.toggle();
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    gear.toggle();
    expect(purse.refresh).toHaveBeenCalledTimes(2);
  });

  it("should read the purse when it opens at the stash chest (R8, stash mode)", () => {
    const { gear, purse } = withPurse();
    expect(gear.openStash()).toBe(true);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    // an open overlay is left as it is: no second open, no second read
    expect(gear.openStash()).toBe(false);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
  });

  it("should read the purse again when asked after a Take, open or closed (R9)", () => {
    const { gear, purse } = withPurse();
    gear.refreshPurse();
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    gear.toggle();
    gear.refreshPurse();
    expect(purse.refresh).toHaveBeenCalledTimes(3);
  });

  it("should let a purse read in flight go on release", () => {
    const { gear, purse } = withPurse();
    gear.toggle();
    gear.release();
    expect(purse.forget).toHaveBeenCalledTimes(1);
  });

  it("should open and load as before without a purse", async () => {
    const panel = fakePanel();
    const gear = new HubGear(panel, fakeApi([instance("sword")]), {
      notice: vi.fn(),
    });
    gear.toggle();
    gear.refreshPurse();
    await settle();
    expect(panel.inventory.map((i) => i.entity_id)).toEqual(["sword"]);
  });
});

describe("HubGear with items on the Bazaar (FS-GTNP8 §D)", () => {
  const listed = (id: string, location: "bag" | "stash" = "bag") =>
    instance(id, { location, status: "LISTED" });
  const settling = (id: string, location: "bag" | "stash" = "bag") =>
    instance(id, { location, status: "PENDING_SETTLEMENT" });

  it("should word the refusals plainly (R10)", () => {
    expect(LISTED_NOTICE).toBe("Listed on the Bazaar: withdraw it to use it.");
    expect(SETTLING_NOTICE).toBe("That item's sale is settling.");
    expect(IN_RUN_NOTICE).toBe("That item is still in a delve.");
  });

  it.each([
    ["listed", listed, LISTED_NOTICE],
    ["settling", settling, SETTLING_NOTICE],
  ] as const)(
    "should send no equip for a %s bag item, saying why (R10–R11)",
    async (_kind, make, words) => {
      const { gear, panel, api, notice } = hubGearOnStage([make("cloak")]);
      gear.toggle();
      await settle();

      expect(equip(panel, panel.inventory[0], "body")).toBe(false);

      expect(api.updateLoadout).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(words);
      expect(panel.status).toBeUndefined();
    },
  );

  it.each([
    ["listed", listed, LISTED_NOTICE],
    ["settling", settling, SETTLING_NOTICE],
  ] as const)(
    "should send no unequip for a worn %s item (R10, edge state: a worn listed item)",
    async (_kind, make, words) => {
      const { gear, panel, api, notice } = hubGearOnStage([make("helm")], {
        headId: "helm",
      });
      gear.toggle();
      await settle();

      expect(unequip(panel, "head")).toBe(false);

      expect(api.updateLoadout).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(words);
    },
  );

  it("should send no equip that would take a worn listed item off (R10, edge state: swap)", async () => {
    const { gear, panel, api, notice } = hubGearOnStage(
      [listed("helm"), instance("cap", { location: "bag" })],
      { headId: "helm" },
    );
    gear.toggle();
    await settle();

    expect(equip(panel, panel.inventory[0], "head")).toBe(false);

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith(LISTED_NOTICE);
  });

  it("should still send an equip of a free item beside a listed one", async () => {
    const { gear, panel, api, notice } = hubGearOnStage([
      listed("helm"),
      instance("cloak", { location: "bag" }),
    ]);
    gear.toggle();
    await settle();

    expect(equip(panel, panel.inventory[1], "body")).toBe(true);

    expect(api.updateLoadout).toHaveBeenCalledWith("chest", "cloak");
    expect(notice).not.toHaveBeenCalled();
  });

  it.each([
    ["bag", "stash", listed, LISTED_NOTICE],
    ["stash", "bag", listed, LISTED_NOTICE],
    ["bag", "stash", settling, SETTLING_NOTICE],
    ["stash", "bag", settling, SETTLING_NOTICE],
  ] as const)(
    "should send no move of a Bazaar item from the %s to the %s, saying why (R10, R12)",
    async (from, to, make, words) => {
      const { gear, panel, api, notice } = hubGearOnStage([
        make("relic", from),
      ]);
      gear.openStash();
      await settle();
      const relic = from === "bag" ? panel.inventory[0] : panel.stash[0];

      expect(moveItem(panel, relic, to)).toBe(false);

      expect(api.moveItemInstance).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith(words);
      expect(notice).toHaveBeenCalledTimes(1);
    },
  );
});

// FS-HRH2J § Change: Character and inventory apart (C1, C7–C10). I-3EBCA-4.
describe("HubGear, the character panel apart (FS-HRH2J § Change C1, C7–C10)", () => {
  function withPurse(
    instances: ItemInstance[] = [instance("sword"), instance("helm")],
    loadout: Record<string, string> = { weaponId: "sword" },
  ) {
    const panel = fakePanel();
    const api = fakeApi(instances, loadout);
    const purse = { refresh: vi.fn(), forget: vi.fn() };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const gear = new HubGear(panel, api, { notice: vi.fn() }, purse);
    return { panel, api, gear, purse };
  }

  it("should open the character panel alone, loading what is worn for its From gear and reading no purse (C8, C10)", async () => {
    const { gear, panel, api, purse } = withPurse();
    expect(gear.toggleCharacter()).toBe(true);
    expect(panel.toggleCharacter).toHaveBeenCalledTimes(1);
    expect(panel.toggle).not.toHaveBeenCalled();
    expect(gear.isOpen()).toBe(true);
    await settle();
    expect(api.getLoadout).toHaveBeenCalledTimes(1);
    expect(panel.equipped.weapon?.entity_id).toBe("sword");
    expect(purse.refresh).not.toHaveBeenCalled();

    expect(gear.toggleCharacter()).toBe(false);
    expect(gear.isOpen()).toBe(false);
  });

  it("should load nothing more when the character panel opens over an open inventory (C8)", async () => {
    const { gear, api } = withPurse();
    gear.toggle();
    await settle();
    gear.toggleCharacter();
    await settle();
    expect(api.getLoadout).toHaveBeenCalledTimes(1);
  });

  it("should load and read the purse when the inventory opens beside an open character panel, as every inventory open does (C8, C10)", async () => {
    const { gear, api, purse } = withPurse();
    gear.toggleCharacter();
    await settle();
    expect(gear.toggle()).toBe(true);
    await settle();
    expect(api.getLoadout).toHaveBeenCalledTimes(2);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    // closing the inventory with the character panel still up reads nothing
    expect(gear.toggle()).toBe(false);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    expect(gear.isOpen()).toBe(true);
  });

  it("should give E to the overlay only while the inventory is open (C7)", () => {
    const { gear, panel } = withPurse();
    gear.toggleCharacter();
    expect(gear.equipKey()).toBe(false);
    expect(panel.handleEquipKey).not.toHaveBeenCalled();
  });

  it("should open the stash over a character panel alone, which closes, and refuse the character panel while the stash is open (C9)", () => {
    const { gear, panel, purse } = withPurse();
    gear.toggleCharacter();
    expect(gear.openStash()).toBe(true);
    expect(panel.character).toBe(false);
    expect(gear.stashOpen()).toBe(true);
    expect(purse.refresh).toHaveBeenCalledTimes(1);
    expect(gear.toggleCharacter()).toBe(false);
    expect(panel.character).toBe(false);
  });

  it("should close both on hide, saying it closed something (C3)", () => {
    const { gear, panel } = withPurse();
    gear.toggleCharacter();
    expect(gear.hide()).toBe(true);
    expect(panel.character).toBe(false);
    expect(gear.hide()).toBe(false);
  });

  // the scene's window state for the interface sounds (FS-WDM0X S8): the stash view is the inventory's
  it("should say which of the two is open, each apart, the stash view as the inventory", () => {
    const { gear } = withPurse();
    const open = () => [gear.isInventoryOpen(), gear.isCharacterOpen()];
    expect(open()).toEqual([false, false]);
    gear.toggleCharacter();
    expect(open()).toEqual([false, true]);
    gear.toggle();
    expect(open()).toEqual([true, true]);
    gear.hide();
    gear.openStash();
    expect(open()).toEqual([true, false]);
    gear.hide();
    expect(open()).toEqual([false, false]);
  });
});

// FS-AND39 R7: item_swap plays as each change the player makes is sent, one per change; a change
// HubGear drops before sending, or one the overlay never hands on, plays nothing
describe("HubGear gear change sound (FS-AND39 R7)", () => {
  async function opened(
    instances: ItemInstance[],
    loadout: Record<string, string> = {},
    stash = false,
  ) {
    const stage = hubGearOnStage(instances, loadout);
    if (stash) stage.gear.openStash();
    else stage.gear.toggle();
    await settle();
    return stage;
  }

  it("should say a change was made as an equip is sent", async () => {
    const { panel, api, gearChanged } = await opened([instance("sword")]);

    expect(equip(panel, panel.inventory[0], "weapon")).toBe(true);

    expect(api.updateLoadout).toHaveBeenCalledTimes(1);
    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say it once for a swap, though the worn item goes back to the bag", async () => {
    const { panel, gearChanged } = await opened(
      [instance("old"), instance("sword")],
      { weaponId: "old" },
    );

    equip(panel, panel.inventory[0], "weapon");

    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say a change was made as an unequip is sent", async () => {
    const { panel, gearChanged } = await opened([instance("helm")], {
      headId: "helm",
    });

    expect(unequip(panel, "head")).toBe(true);

    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it.each<[string, ItemLocation, ItemInstance]>([
    ["bag to stash", "stash", instance("b1", { location: "bag" })],
    ["stash to bag", "bag", instance("s1", { location: "stash" })],
  ])(
    "should say a change was made as a move from %s is sent",
    async (_way, to, moved) => {
      const { panel, api, gearChanged } = await opened([moved], {}, true);
      const item = to === "stash" ? panel.inventory[0] : panel.stash[0];

      expect(moveItem(panel, item, to)).toBe(true);

      expect(api.moveItemInstance).toHaveBeenCalledTimes(1);
      expect(gearChanged).toHaveBeenCalledTimes(1);
    },
  );

  it("should say nothing for a change dropped while one is in flight", async () => {
    const { panel, api, gearChanged } = await opened([
      instance("a"),
      instance("b"),
    ]);
    api.updateLoadout.mockReturnValueOnce(
      deferred<{ result: object }>().promise,
    );

    panel.onEquip?.(panel.inventory[0], "weapon");
    panel.onEquip?.(panel.inventory[1], "head");

    expect(api.updateLoadout).toHaveBeenCalledTimes(1);
    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say nothing for a move dropped while one is in flight", async () => {
    const { panel, api, gearChanged } = await opened(
      [instance("b1", { location: "bag" }), instance("b2", { location: "bag" })],
      {},
      true,
    );
    api.moveItemInstance.mockReturnValueOnce(
      deferred<{ result: object }>().promise,
    );

    panel.onMove?.(panel.inventory[0], "stash");
    panel.onMove?.(panel.inventory[1], "stash");

    expect(api.moveItemInstance).toHaveBeenCalledTimes(1);
    expect(gearChanged).toHaveBeenCalledTimes(1);
  });

  it("should say nothing for a change made while a status line shows", async () => {
    const { gear, panel, api, gearChanged } = hubGearOnStage([instance("a")]);
    api.getItemInstances.mockReturnValueOnce(
      deferred<{ result: { items: ItemInstance[] } }>().promise,
    );
    gear.toggle();
    expect(panel.status).toBe(GEAR_LOADING);

    panel.onUnequip?.({ entity_id: "a", name: "a" } as ItemState, "weapon");

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(gearChanged).not.toHaveBeenCalled();
  });

  it("should say nothing for an unequip refused for room", async () => {
    const { panel, api, gearChanged } = await opened(
      [...bagOf(30), instance("helm", { location: "bag" })],
      { headId: "helm" },
    );

    expect(unequip(panel, "head")).toBe(false);

    expect(api.updateLoadout).not.toHaveBeenCalled();
    expect(gearChanged).not.toHaveBeenCalled();
  });

  it("should say nothing more when the server refuses a change after it was sent", async () => {
    const { panel, api, gearChanged } = await opened([instance("sword")]);
    api.updateLoadout.mockRejectedValueOnce(new Error("refused"));

    panel.onEquip?.(panel.inventory[0], "weapon");
    await settle();

    expect(gearChanged).toHaveBeenCalledTimes(1);
  });
});
