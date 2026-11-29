import { afterEach, describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { placedKind, type ContainerKind, type ItemState } from "@/types/gameState";
import { ActionType } from "@/assets/types/client";
import { iconSheet, itemIcon } from "@/render/art/itemIcons";
import type { ArtLibrary } from "@/render/art/library";
import {
  ContainerContents,
  ContainerView,
  FACES,
  SATCHEL_INTERIOR,
  containerFace,
  itemAt,
  lootMessage,
  satchelLayout,
  satchelIcon,
} from "./ContainerView";
import { BONE_HEAP_KEY } from "./boneHeap";
import { currencySlots } from "./containerCurrency";
import { COFFER_KEY } from "./coffer";
import { BODY_H, FLAP_H, FLAP_HINGE_Y, SATCHEL_BODY_KEY } from "./satchel";

const item = (fields: Partial<ItemState> & { name: string }): ItemState => ({
  item_id: `id-${fields.name}`,
  entity_id: `e-${fields.name}`,
  quantity: 1,
  ...fields,
});

describe("containerFace (FS-1D6BX §Requirements 15, D2)", () => {
  it.each([
    ["chest", "coffer"],
    ["sack", "satchel"],
    ["drop_pile", "bone_heap"],
    // opened as a sack is (FS-0CQS4 §G R40)
    ["hidden_cache", "satchel"],
  ] as const)("should open a %s into the %s", (kind, face) => {
    expect(containerFace(kind)).toBe(face);
  });

  it("should open a kind this client does not know into the coffer, as a chest", () => {
    expect(containerFace(placedKind({ kind: "reliquary" }))).toBe("coffer");
  });

  it("should give only the satchel an opening animation", () => {
    expect(Object.fromEntries(Object.entries(FACES).map(([face, f]) => [face, f.animatesOpen]))).toEqual({
      satchel: true,
      coffer: false,
      bone_heap: false,
    });
  });
});

describe("itemIcon", () => {
  it.each([
    [
      "an iron sword",
      item({ name: "Iron Sword", weapon_type: "sword", attack_power: 10 }),
      "sword_t1",
    ],
    [
      "an elven bow",
      item({ name: "Elven Bow", weapon_type: "bow", attack_power: 45 }),
      "bow_t1",
    ],
    [
      "a dagger",
      item({ name: "Grave Knife", weapon_type: "dagger", attack_power: 8 }),
      "dagger_t1",
    ],
    [
      "a staff",
      item({ name: "Ash Staff", weapon_type: "staff", attack_power: 12 }),
      "staff_t1",
    ],
    [
      "a helm",
      item({ name: "Wooden Helm", armor_slot: "head", defense_rating: 15 }),
      "helm_t1",
    ],
    [
      "body armour",
      item({ name: "Leather Armor", armor_slot: "chest", defense_rating: 20 }),
      "cuirass_t1",
    ],
    [
      "gloves",
      item({ name: "Iron Gloves", armor_slot: "gloves", defense_rating: 6 }),
      "gauntlets_t1",
    ],
    [
      "leggings",
      item({ name: "Chain Leggings", armor_slot: "legs", defense_rating: 30 }),
      "greaves_t1",
    ],
    [
      "a ring slot",
      item({ name: "Band", armor_slot: "ring_1", defense_rating: 2 }),
      "ring_t1",
    ],
    [
      "a health potion",
      item({ name: "Health Potion", healing_amount: 50 }),
      "potion_health",
    ],
    [
      "a mana potion",
      item({ name: "Mana Potion", mana_amount: 50 }),
      "potion_mana",
    ],
    [
      "an elixir of both",
      item({
        name: "Elixir of Restoration",
        healing_amount: 500,
        mana_amount: 500,
      }),
      "vial_tonic",
    ],
    ["a scroll by name", item({ name: "Attack buff scroll" }), "scroll"],
    ["coin by name", item({ name: "Grave-gold", quantity: 37 }), "coins"],
    ["a gem by name", item({ name: "Lich-glass Gem" }), "gem"],
    ["a signet by name", item({ name: "Signet of the Spire" }), "ring_t1"],
    ["a skull by name", item({ name: "Wight Skull" }), "skull"],
  ])("should map %s to its baked icon", (_label, it_, icon) => {
    expect(itemIcon(it_)).toBe(icon);
  });

  it.each([
    [
      "a shield (no shield icon is baked)",
      item({ name: "Tower Shield", armor_slot: "shield", defense_rating: 50 }),
    ],
    ["an item nothing recognises", item({ name: "Something Strange" })],
  ])("should fall back to the generic icon for %s", (_label, it_) => {
    expect(itemIcon(it_)).toBe("generic");
  });

  it("should name the manifest sheet the icon is baked under", () => {
    expect(iconSheet("potion_health")).toBe("icon_potion_health");
    expect(iconSheet(itemIcon(item({ name: "Something Strange" })))).toBe(
      "icon_generic",
    );
  });
});

describe("lootMessage", () => {
  it("should be exactly the message the chest item UI sent to loot that item", () => {
    const sword = item({
      name: "Iron Sword",
      weapon_type: "sword",
      attack_power: 10,
      quantity: 2,
      lootedAt: 5,
    });
    // What BarrowspireScene sent before the satchel (pickupSingleItemFromChest):
    //   socketManager.sendMessage(ActionType.Interact, { entity_id: item.entity_id })
    const before = {
      action: ActionType.Interact,
      payload: { entity_id: sword.entity_id },
    };

    expect(lootMessage(sword)).toStrictEqual(before);
    expect(lootMessage(sword).action).toBe("interact");
  });
});

describe("ContainerContents", () => {
  const PENDING = 1000;
  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const potion = item({ name: "Health Potion", healing_amount: 50 });
  const gem = item({ name: "Lich-glass Gem" });

  it("should show the server's items in the server's order", () => {
    const contents = new ContainerContents(PENDING);
    expect(contents.sync([sword, potion, gem], 0)).toBe(true);
    expect(contents.items.map((i) => i.name)).toEqual([
      "Iron Sword",
      "Health Potion",
      "Lich-glass Gem",
    ]);
  });

  it("should report no change when the same items arrive again, so the view does not rebuild", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion], 0);
    expect(contents.sync([{ ...sword }, { ...potion }], 33)).toBe(false);
  });

  it("should take an item, remove it at once, and hold it back while the loot is pending", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion], 0);

    expect(contents.take(sword.entity_id, 100)).toEqual(sword);
    expect(contents.items).toEqual([potion]);
    // the server has not confirmed yet: it still lists the sword
    expect(contents.sync([sword, potion], 500)).toBe(false);
    expect(contents.items).toEqual([potion]);
  });

  it("should ignore a take while that item's loot is pending, as the item UI did", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion], 0);
    contents.take(sword.entity_id, 100);

    expect(contents.take(sword.entity_id, 150)).toBeNull();
    contents.sync([sword, potion], 400);
    expect(contents.take(sword.entity_id, 450)).toBeNull();
  });

  it("should show the item again once the pending window passes and the server still has it", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion], 0);
    contents.take(sword.entity_id, 100);

    expect(contents.sync([sword, potion], 100 + PENDING)).toBe(true);
    expect(contents.items).toEqual([sword, potion]);
    expect(contents.take(sword.entity_id, 100 + PENDING + 1)).toEqual(sword);
  });

  it("should hold a taken item's place while its loot is pending, so a second click there does nothing", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion, gem], 0);
    const { slots } = satchelLayout(contents.laidOut);

    contents.take(potion.entity_id, 100);
    contents.sync([sword, potion, gem], 200); // not confirmed yet

    expect(contents.laidOut).toEqual([sword, potion, gem]);
    expect(contents.at(slots[1].x, slots[1].y)).toBeUndefined();
    expect(contents.at(slots[2].x, slots[2].y)).toEqual(gem);
  });

  it("should close the gap once the server confirms the loot", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion, gem], 0);
    contents.take(potion.entity_id, 100);

    expect(contents.sync([sword, gem], 250)).toBe(true);
    expect(contents.laidOut).toEqual([sword, gem]);
    const { slots } = satchelLayout(contents.laidOut);
    expect(contents.at(slots[1].x, slots[1].y)).toEqual(gem);
  });

  it("should call a satchel whose every item is pending picked clean", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([potion], 0);
    contents.take(potion.entity_id, 10);
    expect(contents.state).toBe("empty");
  });

  it("should refuse an item that is not in the satchel", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([potion], 0);
    expect(contents.take(sword.entity_id, 10)).toBeNull();
  });

  it("should take the first item for the F key", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([gem, sword], 0);
    expect(contents.takeFirst(10)).toEqual(gem);
    expect(contents.takeFirst(20)).toEqual(sword);
    expect(contents.takeFirst(30)).toBeNull();
  });

  it("should keep pending loots across a close and reopen, as the item UI did", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword, potion], 0);
    contents.take(sword.entity_id, 100);
    contents.clear();

    expect(contents.items).toEqual([]);
    contents.sync([sword, potion], 300);
    expect(contents.items).toEqual([potion]);
  });

  it("should say it is rummaging until the first sync, then empty or full", () => {
    const contents = new ContainerContents(PENDING);
    expect(contents.state).toBe("rummaging");
    contents.sync([], 0);
    expect(contents.state).toBe("empty");
    contents.sync([potion], 10);
    expect(contents.state).toBe("items");
    contents.clear();
    expect(contents.state).toBe("rummaging");
  });
});

describe("ContainerContents held currency (FS-T60CR §F R29a)", () => {
  const PENDING = 1000;
  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const [gold, diamond] = currencySlots({ gold: 14, gem: "diamond" }, "pile-1");

  it("should lay the currency out before the items, in the shared slots", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword], 0, [gold, diamond]);

    expect(contents.laidOut).toEqual([gold, diamond, sword]);
    const { slots } = satchelLayout(contents.laidOut);
    expect(contents.at(slots[0].x, slots[0].y)).toEqual(gold);
    expect(contents.at(slots[2].x, slots[2].y)).toEqual(sword);
  });

  it("should hold a taken slot back while its take is pending, and let it go once the state no longer lists it", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([sword], 0, [gold, diamond]);

    expect(contents.takeCurrency(gold.key, 100)).toEqual(gold);
    expect(contents.currency).toEqual([diamond]);
    expect(contents.takeCurrency(gold.key, 150)).toBeNull();
    expect(contents.sync([sword], 400, [gold, diamond])).toBe(false);
    expect(contents.takeCurrency(gold.key, 450)).toBeNull();

    expect(contents.sync([sword], 500, [diamond])).toBe(true);
    expect(contents.laidOut).toEqual([diamond, sword]);
  });

  it("should make a slot takeable again once the pending window passes and the state still lists it", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([], 0, [gold]);
    contents.takeCurrency(gold.key, 100);

    expect(contents.sync([], 100 + PENDING, [gold])).toBe(true);
    expect(contents.takeCurrency(gold.key, 100 + PENDING + 1)).toEqual(gold);
  });

  it("should rebuild when the gold's amount changes", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([], 0, [gold]);
    expect(contents.sync([], 10, currencySlots({ gold: 20 }, "pile-1"))).toBe(true);
  });

  it("should not call a pile holding only currency picked clean, nor take currency on F", () => {
    const contents = new ContainerContents(PENDING);
    contents.sync([], 0, [gold]);
    expect(contents.state).toBe("items");
    expect(contents.takeFirst(10)).toBeNull();

    contents.takeCurrency(gold.key, 20);
    expect(contents.state).toBe("empty");
  });
});

describe("satchelLayout", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => item({ name: `Relic ${i}` }));
  const boxes = (n: number) => {
    const { slots, hit } = satchelLayout(many(n));
    return slots.map((s) => ({
      l: s.x - hit / 2,
      r: s.x + hit / 2,
      t: s.y - hit / 2,
      b: s.y + hit / 2,
    }));
  };

  it.each([1, 4, 12, 13, 30])(
    "should keep every one of %i icons inside the satchel",
    (n) => {
      const all = boxes(n);
      expect(all).toHaveLength(n);
      for (const b of all) {
        expect(b.l).toBeGreaterThanOrEqual(SATCHEL_INTERIOR.left);
        expect(b.r).toBeLessThanOrEqual(SATCHEL_INTERIOR.right);
        expect(b.t).toBeGreaterThanOrEqual(SATCHEL_INTERIOR.top);
        expect(b.b).toBeLessThanOrEqual(SATCHEL_INTERIOR.bottom);
      }
    },
  );

  it.each([5, 12, 13, 30])(
    "should never let two of %i icons share a click target",
    (n) => {
      const all = boxes(n);
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i],
            b = all[j];
          const overlap = a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
          expect(overlap, `icons ${i} and ${j}`).toBe(false);
        }
    },
  );

  it("should reach every one of the 16 icons in the dev test room's armor chest (FS-BDRTJ R12)", () => {
    const items = many(16);
    const { slots } = satchelLayout(items);
    expect(slots.map((s) => itemAt(items, s.x, s.y))).toEqual(items);
  });

  it("should draw full size while a coffer's plunder fits, and shrink only when it does not", () => {
    expect(satchelLayout(many(12)).scale).toBe(1);
    expect(satchelLayout(many(13)).scale).toBeLessThan(1);
  });

  it("should place an item in the same spot every time, so a rebuild does not shuffle the bag", () => {
    const items = many(6);
    expect(satchelLayout(items)).toEqual(
      satchelLayout(items.map((i) => ({ ...i }))),
    );
  });
});

describe("itemAt", () => {
  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const potion = item({ name: "Health Potion", healing_amount: 50 });

  it("should find the item under a point on its icon", () => {
    const items = [sword, potion];
    const { slots } = satchelLayout(items);
    expect(itemAt(items, slots[0].x, slots[0].y)).toBe(sword);
    expect(itemAt(items, slots[1].x + 10, slots[1].y - 10)).toBe(potion);
  });

  it("should find nothing on bare leather or outside the satchel", () => {
    const items = [sword];
    expect(
      itemAt(items, SATCHEL_INTERIOR.right - 1, SATCHEL_INTERIOR.bottom - 1),
    ).toBeUndefined();
    expect(itemAt(items, 0, -500)).toBeUndefined();
  });
});

describe("satchelIcon", () => {
  // The room's template ids match no catalogue row and its bands no catalogue name (FS-BDRTJ R11).
  it.each([
    { name: "Blackiron Sword", item_type: "weapon", weapon_type: "sword", icon: "sword_t1" },
    { name: "Grave Seax", item_type: "weapon", weapon_type: "knife", icon: "dagger_t1" },
    { name: "Blackiron Mace", item_type: "weapon", weapon_type: "mace", icon: "mace_t1" },
    { name: "Partisan", item_type: "weapon", weapon_type: "spear", icon: "spear_t1" },
    { name: "Dane Axe", item_type: "weapon", weapon_type: "axe", icon: "axe_t1" },
    { name: "Blackiron Cestus", item_type: "weapon", weapon_type: "fist", icon: "generic" },
    { name: "Scale Coif", item_type: "armor", armor_slot: "head", icon: "helm_t1" },
    { name: "Scale Tunic", item_type: "armor", armor_slot: "chest", icon: "cuirass_t1" },
    { name: "Scale Leggings", item_type: "armor", armor_slot: "legs", icon: "greaves_t1" },
    { name: "Scale Gauntlets", item_type: "armor", armor_slot: "gloves", icon: "gauntlets_t1" },
    { name: "Barrow-gold Band of Might", item_type: "ring", icon: "ring_t1" },
    { name: "Barrow-gold Band of Haste", item_type: "ring", icon: "ring_t1" },
    { name: "Barrow-gold Band of Wits", item_type: "ring", icon: "ring_t1" },
    { name: "Barrow-gold Band of Warding", item_type: "ring", icon: "ring_t1" },
    { name: "Lantern of the Drowned", item_type: "ring", icon: "ring_t1" },
  ])("should draw the dev test room's $name with the $icon icon", ({ icon, ...fields }) => {
    expect(satchelIcon(item(fields as Partial<ItemState> & { name: string }))).toBe(`icon_${icon}`);
  });

  it("should draw a ring with the ring icon though the run names no item type (FS-4R9M9 R60)", () => {
    expect(
      satchelIcon(
        item({
          name: "Lantern of the Drowned",
          affixes: [{ stat: "intelligence", tier: 0, value: 3 }],
        }),
      ),
    ).toBe(iconSheet("ring_t1"));
  });

  it("should draw any other item with its own icon", () => {
    expect(
      satchelIcon(
        item({ name: "Iron Sword", weapon_type: "sword", attack_power: 10 }),
      ),
    ).toBe(iconSheet("sword_t1"));
    expect(
      satchelIcon(item({ name: "Health Potion", healing_amount: 50 })),
    ).toBe(iconSheet("potion_health"));
  });
});

describe("ContainerView full bag (FS-HRH2J R21; edge state: Pending pickups)", () => {
  /** Every Phaser surface the view draws on answers anything; positions read 0, scales and alpha 1. */
  const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
  const stub: unknown = new Proxy(function () {}, {
    get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : typeof key === "string" && key in numbers ? numbers[key] : stub),
    apply: () => stub,
  });
  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const potion = item({ name: "Health Potion", healing_amount: 50 });

  function satchel(room: boolean) {
    const onLoot = vi.fn();
    const mayTake = vi.fn(() => room);
    const view = new ContainerView(stub as Phaser.Scene, stub as ArtLibrary, { onLoot, mayTake, now: () => 0 });
    view.open("coffer", "chest");
    view.setItems([sword, potion]);
    return { view, onLoot, mayTake };
  }

  it("should take nothing on F into a full bag: nothing sent, the item stays takeable", () => {
    const { view, onLoot, mayTake } = satchel(false);
    view.lootFirst();
    expect(mayTake).toHaveBeenCalledTimes(1);
    expect(onLoot).not.toHaveBeenCalled();

    mayTake.mockReturnValue(true);
    view.lootFirst();
    expect(onLoot).toHaveBeenCalledWith(sword);
  });

  it("should take nothing on a click into a full bag, though the click is still the satchel's", () => {
    const { view, onLoot } = satchel(false);
    const { slots } = satchelLayout([sword, potion]);
    expect(view.pointerDown(slots[1].x, slots[1].y, true)).toBe(true);
    expect(onLoot).not.toHaveBeenCalled();
  });

  it("should take on a click with room", () => {
    const { view, onLoot } = satchel(true);
    const { slots } = satchelLayout([sword, potion]);
    view.pointerDown(slots[1].x, slots[1].y, true);
    expect(onLoot).toHaveBeenCalledWith(potion);
  });

  it("should not ask about the bag when there is nothing to take", () => {
    const { view, mayTake } = satchel(true);
    view.setItems([]);
    view.lootFirst();
    expect(mayTake).not.toHaveBeenCalled();
  });
});

describe("ContainerView held currency (FS-T60CR §F R29a)", () => {
  /** Every Phaser surface the view draws on answers anything; positions read 0, scales and alpha 1. */
  const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
  const stub: unknown = new Proxy(function () {}, {
    get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : typeof key === "string" && key in numbers ? numbers[key] : stub),
    apply: () => stub,
  });
  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const shown = [...currencySlots({ gold: 14, gem: "diamond" }, "pile-1"), sword];
  const { slots } = satchelLayout(shown);

  function pile(kind: ContainerKind = "drop_pile") {
    const onLoot = vi.fn();
    const onTakeCurrency = vi.fn();
    // a full bag: an item's take is refused, the currency's never asks
    const mayTake = vi.fn(() => false);
    const view = new ContainerView(stub as Phaser.Scene, stub as ArtLibrary, { onLoot, onTakeCurrency, mayTake, now: () => 0 });
    view.open("pile-1", kind);
    view.setItems([sword], { gold: 14, gem: "diamond" });
    return { view, onLoot, onTakeCurrency, mayTake };
  }

  it.each<ContainerKind>(["drop_pile", "chest", "sack", "hidden_cache"])(
    "should send a %s's gold take on a click on its slot, before the items, the bag never asked",
    (kind) => {
      const { view, onLoot, onTakeCurrency, mayTake } = pile(kind);
      expect(view.pointerDown(slots[0].x, slots[0].y, true)).toBe(true);
      expect(onTakeCurrency.mock.calls).toEqual([["pile-1", "gold"]]);
      expect(mayTake).not.toHaveBeenCalled();
      expect(onLoot).not.toHaveBeenCalled();
    },
  );

  it("should send the gem's take from its own slot", () => {
    const { view, onTakeCurrency } = pile();
    view.pointerDown(slots[1].x, slots[1].y, true);
    expect(onTakeCurrency.mock.calls).toEqual([["pile-1", "gem"]]);
  });

  it("should not send a take again while it is pending, though the state still lists it", () => {
    const { view, onTakeCurrency } = pile();
    view.pointerDown(slots[0].x, slots[0].y, true);
    view.setItems([sword], { gold: 14, gem: "diamond" });
    view.pointerDown(slots[0].x, slots[0].y, true);
    expect(onTakeCurrency).toHaveBeenCalledTimes(1);
  });
});

describe("ContainerView faces (FS-1D6BX §Requirements 15, 16, D8, D9)", () => {
  /**
   * A Phaser stand-in that answers anything and records every call by the name it was reached
   * through. Positions read 0 and scales 1. Alpha is honoured: `setAlpha` sets what the object's
   * `alpha` reads (1 until then), and a `set…` call returns its object, as Phaser's chaining does.
   * Tweens never run on their own; `finishTweens` lands every recorded tween's alpha.
   */
  function recordingScene() {
    const calls: { name: string; args: unknown[] }[] = [];
    const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
    interface Stand { proxy: unknown; alpha?: number }
    const node = (name: string, owner?: Stand): unknown => {
      const self: Stand = { proxy: undefined };
      self.proxy = new Proxy(function () {}, {
        get: (_t, key) => {
          if (key === Symbol.toPrimitive) return () => 0;
          if (typeof key !== "string") return undefined;
          if (key === "alpha" && self.alpha !== undefined) return self.alpha;
          return key in numbers ? numbers[key] : node(key, self);
        },
        apply: (_t, _this, args: unknown[]) => {
          calls.push({ name, args });
          if (owner && name.startsWith("set")) {
            if (name === "setAlpha") owner.alpha = args[0] as number;
            return owner.proxy;
          }
          return node(name);
        },
      });
      return self.proxy;
    };
    const said = () => calls.filter((c) => c.name === "setText").map((c) => c.args[0]);
    const tweens = () =>
      calls
        .filter((c) => c.name === "add" && typeof c.args[0] === "object" && c.args[0] !== null && "duration" in c.args[0])
        .map((c) => c.args[0] as Record<string, unknown>);
    const finishTweens = () => {
      for (const t of tweens())
        if (typeof t.alpha === "number")
          for (const target of [t.targets].flat() as { setAlpha(a: number): unknown }[]) target.setAlpha(t.alpha);
    };
    return { scene: node("scene") as Phaser.Scene, art: node("art") as ArtLibrary, calls, said, tweens, finishTweens };
  }

  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const potion = item({ name: "Health Potion", healing_amount: 50 });
  const kinds: ContainerKind[] = ["chest", "sack", "drop_pile"];

  function opened(kind: ContainerKind) {
    const rec = recordingScene();
    const onLoot = vi.fn();
    const view = new ContainerView(rec.scene, rec.art, { onLoot, now: () => 0 });
    rec.calls.length = 0;
    view.open("c1", kind);
    return { ...rec, view, onLoot };
  }

  it.each(kinds)("should lift a flap only when a %s opens into the satchel", (kind) => {
    const { tweens } = opened(kind);
    const flapTweens = tweens().filter((t) => "scaleY" in t);
    expect(flapTweens.length > 0).toBe(containerFace(kind) === "satchel");
  });

  it.each(kinds)("should pop a %s's face in, as every face does", (kind) => {
    const { tweens } = opened(kind);
    expect(tweens().some((t) => t.alpha === 1 && t.scale === 1)).toBe(true);
  });

  it.each(kinds)("should never lift a flap when a %s's view closes, unless it is the satchel", (kind) => {
    const { view, tweens, calls } = opened(kind);
    calls.length = 0;
    view.close();
    expect(tweens().some((t) => "scaleY" in t)).toBe(containerFace(kind) === "satchel");
  });

  // A scene's end (FieldPiles.release) closes the view at once: the tween manager has let every
  // tween go already, and one added now would play on this view in the next visit (review 2026-11-06).
  it.each(kinds)("should close a %s at once on closeNow: hidden, emptied, no tween asked for", (kind) => {
    const { view, calls } = opened(kind);
    calls.length = 0;

    view.closeNow();

    expect(view.entityId).toBeUndefined();
    expect(calls.filter((c) => c.name === "add" || c.name === "killTweensOf")).toEqual([]);
    expect(calls.some((c) => c.name === "setVisible" && c.args[0] === false)).toBe(true);
  });

  // FS-TQZ5J § Change: Phase 3 (I-TQZ5J-14, R59): in the UI scene the view stands an interactive ground
  // over its panel, a child of its root, so it pops, moves and hides with it; Phaser stops a press there.
  it("should stand an interactive ground over its panel in its root, and own only that", () => {
    const rec = recordingScene();
    const view = new ContainerView(rec.scene, rec.art, { onLoot: vi.fn() });
    const zone = rec.calls.find((c) => c.name === "zone");
    // the band `onPanel` claims: the body's width, from the lifted flap's top to under the hint
    const [x, y, w, h] = zone?.args as number[];
    expect([x, w]).toEqual([-180, 360]);
    expect(y).toBeCloseTo(-215.84);
    expect(h).toBeCloseTo(401.84);
    const root = rec.calls.find((c) => c.name === "container" && Array.isArray(c.args[2]));
    const children = root?.args[2] as unknown[];
    expect(rec.calls.some((c) => c.name === "setInteractive")).toBe(true);
    expect(view.owns(children.at(-1))).toBe(true);
    expect(view.owns(children[0])).toBe(false);
    expect(view.owns(undefined)).toBe(false);
  });

  // the review of phase 3 (LOW-2): the root stays visible through the close's fade, so its ground would
  // take a press there for some 320 ms; it stops taking presses the moment the view starts to close, so
  // a press then goes where it did before (an attack), and takes them again as it next opens
  it.each(kinds)("should stop its ground taking presses as a %s's view starts to close, and take them again on the next open", (kind) => {
    const { view, calls } = opened(kind);
    expect(calls.some((c) => c.name === "disableInteractive")).toBe(false);
    calls.length = 0;

    view.close();
    expect(calls.some((c) => c.name === "disableInteractive")).toBe(true);

    calls.length = 0;
    view.open("c2", kind);
    expect(calls.some((c) => c.name === "setInteractive")).toBe(true);
  });

  it("should let go of everything it drew on destroy, its tweens first", () => {
    const rec = recordingScene();
    const view = new ContainerView(rec.scene, rec.art, { onLoot: vi.fn() });
    view.open("c1", "chest");
    rec.calls.length = 0;
    view.destroy();
    expect(rec.calls.map((c) => c.name)).toContain("killTweensOf");
    expect(rec.calls.at(-1)?.name).toBe("destroy");
    expect(view.isOpen).toBe(false);
  });

  it.each(kinds)("should say Rummaging... until a %s's contents arrive, then (Picked clean) when empty", (kind) => {
    const { view, said } = opened(kind);
    expect(said().at(-1)).toBe("Rummaging...");
    view.setItems([]);
    expect(said().at(-1)).toBe("(Picked clean)");
  });

  it.each(kinds)("should loot a %s's item from its satchel slot, once, under the pending guard", (kind) => {
    const { view, onLoot, finishTweens } = opened(kind);
    view.setItems([sword, potion]);
    finishTweens(); // the satchel's icons have dropped in
    const { slots } = satchelLayout([sword, potion]);

    expect(view.pointerDown(slots[1].x, slots[1].y, true)).toBe(true);
    expect(onLoot).toHaveBeenCalledWith(potion);
    view.pointerDown(slots[1].x, slots[1].y, true);
    view.setItems([sword, potion]); // the server has not confirmed yet
    view.pointerDown(slots[1].x, slots[1].y, true);
    expect(onLoot).toHaveBeenCalledTimes(1);

    view.lootFirst();
    expect(onLoot).toHaveBeenLastCalledWith(sword);
  });

  it.each(kinds)("should send exactly the run's loot message for a %s's item", (kind) => {
    const { view, onLoot } = opened(kind);
    view.setItems([sword]);
    view.lootFirst(); // F takes the first item whether or not its icon has dropped in
    expect(lootMessage(onLoot.mock.calls[0][0])).toStrictEqual(lootMessage(sword));
  });

  it.each(kinds)("should claim the satchel's whole click band for a %s, lifted flap and all (D8)", (kind) => {
    const { view } = opened(kind);
    const flapTop = FLAP_HINGE_Y + FLAP_H * -0.42;
    expect(view.pointerDown(0, -BODY_H / 2 - 20, true)).toBe(true);
    expect(view.pointerDown(0, flapTop + 1, true)).toBe(true);
    expect(view.pointerDown(0, flapTop - 1, true)).toBe(false);
    expect(view.pointerDown(0, 0, true)).toBe(true);
  });

  it.each(kinds)("should make a %s's icon takeable once it is shown: at once, or after the satchel's drop-in", (kind) => {
    const { view, onLoot, finishTweens } = opened(kind);
    view.setItems([sword]);
    const [slot] = satchelLayout([sword]).slots;
    const lifts = FACES[containerFace(kind)].animatesOpen;

    view.pointerDown(slot.x, slot.y, true);
    expect(onLoot).toHaveBeenCalledTimes(lifts ? 0 : 1);

    finishTweens();
    view.pointerDown(slot.x, slot.y, true);
    expect(onLoot).toHaveBeenCalledTimes(1);
    expect(onLoot).toHaveBeenCalledWith(sword);
  });

  it("should draw each face with its own body, never a previous open's", () => {
    const rec = recordingScene();
    const view = new ContainerView(rec.scene, rec.art, { onLoot: vi.fn(), now: () => 0 });
    const bodies = () => rec.calls.filter((c) => c.name === "setTexture").map((c) => c.args[0]);
    view.open("a", "chest");
    view.open("b", "drop_pile");
    view.open("c", "sack");
    expect(bodies()).toEqual([COFFER_KEY, BONE_HEAP_KEY, SATCHEL_BODY_KEY]);
  });
});

describe("ContainerView at another logical width (FS-ZAJMH R12, R13, R15)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  /** As the full-bag stub, but the view's root keeps where it is put, so a click must find it. */
  function placedScene() {
    const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
    const stub: unknown = new Proxy(function () {}, {
      get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : typeof key === "string" && key in numbers ? numbers[key] : stub),
      apply: () => stub,
    });
    const root: Record<string, unknown> = new Proxy(
      { x: 0, y: 0, scaleX: 1, scaleY: 1 } as Record<string, unknown>,
      {
        get: (t, key) => {
          if (key === "setPosition")
            return (x: number, y: number) => ((t.x = x), (t.y = y), root);
          if (typeof key === "string" && key in t) return t[key];
          return () => root;
        },
      },
    );
    const scene = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) =>
        key === "add"
          ? new Proxy({}, { get: (_a, kind) => (kind === "container" ? () => root : stub) })
          : stub,
    });
    return { scene: scene as unknown as Phaser.Scene, art: stub as ArtLibrary, root };
  }

  const sword = item({ name: "Iron Sword", weapon_type: "sword" });
  const potion = item({ name: "Health Potion", healing_amount: 50 });

  it("should stand an open view at the centre again once the view widens, and take a click there", () => {
    const { scene, art, root } = placedScene();
    const onLoot = vi.fn();
    const view = new ContainerView(scene, art, { onLoot, mayTake: () => true, now: () => 0 });
    view.open("coffer", "chest");
    view.setItems([sword, potion]);
    expect([root.x, root.y]).toEqual([540, 376]);

    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    view.relayout();
    expect([root.x, root.y]).toEqual([640, 376]);
    const { slots } = satchelLayout([sword, potion]);
    view.pointerDown(640 + slots[1].x, 376 + slots[1].y, true);
    expect(onLoot).toHaveBeenCalledWith(potion);
  });

  it("should leave a closed view where it is", () => {
    const { scene, art, root } = placedScene();
    const view = new ContainerView(scene, art, { onLoot: vi.fn(), mayTake: () => true, now: () => 0 });
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    view.relayout();
    expect([root.x, root.y]).toEqual([0, 0]);
  });
});

describe("ContainerView open hook (FS-AND39 R5)", () => {
  const numbers: Record<string, number> = { x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, width: 64, height: 64, now: 0 };
  const stub: unknown = new Proxy(function () {}, {
    get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : typeof key === "string" && key in numbers ? numbers[key] : stub),
    apply: () => stub,
  });
  function hooked() {
    const onOpen = vi.fn();
    const view = new ContainerView(stub as Phaser.Scene, stub as ArtLibrary, { onLoot: vi.fn(), onOpen, now: () => 0 });
    return { view, onOpen };
  }

  it.each<ContainerKind>(["chest", "sack", "drop_pile"])("should call the hook once as a %s opens, with its kind", (kind) => {
    const { view, onOpen } = hooked();
    view.open("c1", kind);
    expect(onOpen.mock.calls).toEqual([[kind]]);
  });

  it("should call it again for each fresh open: after a close, or for another container", () => {
    const { view, onOpen } = hooked();
    view.open("c1", "chest");
    view.close();
    view.open("c1", "chest");
    view.open("p1", "drop_pile");
    expect(onOpen.mock.calls).toEqual([["chest"], ["chest"], ["drop_pile"]]);
  });

  it("should not call it when the container it is open for is shown again, or for a refill or a close", () => {
    const { view, onOpen } = hooked();
    view.open("c1", "sack");
    view.open("c1", "sack");
    view.setItems([item({ name: "Iron Sword" })]);
    view.close();
    view.closeNow();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("should open with no hook given", () => {
    const view = new ContainerView(stub as Phaser.Scene, stub as ArtLibrary, { onLoot: vi.fn(), now: () => 0 });
    expect(() => view.open("c1", "chest")).not.toThrow();
    expect(view.entityId).toBe("c1");
  });
});
