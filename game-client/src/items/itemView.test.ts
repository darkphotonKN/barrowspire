import { describe, expect, it } from "vitest";
import type { ItemState } from "@/types/gameState";
import { itemView, statusStanding } from "./itemView";

const item = (fields: Partial<ItemState> & { name: string }): ItemState => ({
  item_id: `id-${fields.name}`,
  entity_id: `e-${fields.name}`,
  quantity: 1,
  ...fields,
});

describe("itemView", () => {
  it("should give a Runed item its rarity token, one line per affix in order, and a too-high requirement", () => {
    const view = itemView(
      item({
        name: "Runed Barrow Blade",
        weapon_type: "sword",
        attack_power: 14,
        critical_rate: 0.12,
        rarity: "runed",
        item_level: 15,
        required_level: 13,
        affixes: [
          { stat: "strength", tier: 3, value: 5 },
          { stat: "attack_speed", tier: 2, value: 4 },
          { stat: "crit_chance", tier: 1, value: 1 },
          { stat: "flat_damage", tier: 3, value: 3 },
        ],
        description: "Notched on old bones.",
      }),
      10,
    );

    expect(view.name).toBe("Runed Barrow Blade");
    expect(view.kind).toBe("weapon");
    expect(view.rarity?.token).toBe("epic");
    expect(view.lines.affixes).toHaveLength(4);
    expect(view.lines.requirement.tooHigh).toBe(true);
    expect(view.lines.uniqueEffect).toBeUndefined();
    expect(view.lore).toBe("Notched on old bones.");
  });

  it("should give a unique its fixed affixes, read like rolled ones, its effect and its lore", () => {
    const view = itemView(
      item({
        name: "Lantern of the Drowned",
        rarity: "fabled",
        item_level: 12,
        required_level: 9,
        affixes: [
          { stat: "intelligence", tier: 0, value: 3 },
          { stat: "max_mana", tier: 0, value: 12 },
          { stat: "magic_resistance", tier: 0, value: 2 },
        ],
        unique_effect: "Your projectiles pierce one extra target.",
        description: "It still drips.",
      }),
      9,
    );

    expect(view.kind).toBe("ring");
    expect(view.rarity?.token).toBe("legendary");
    expect(view.stats).toEqual([]);
    expect(view.lines.affixes).toHaveLength(3);
    expect(view.lines.requirement.tooHigh).toBe(false);
    expect(view.lines.uniqueEffect).toBe("Your projectiles pierce one extra target.");
    expect(view.lore).toBe("It still drips.");
  });

  it("should read a legacy item with no rarity badge and no affix lines, never failing", () => {
    const view = itemView(item({ name: "Wooden Helm", armor_slot: "head", defense_rating: 3 }));

    expect(view.name).toBe("Wooden Helm");
    expect(view.kind).toBe("armor");
    expect(view.rarity).toBeNull();
    expect(view.lines.affixes).toEqual([]);
    expect(view.lines.uniqueEffect).toBeUndefined();
    expect(view.lore).toBeUndefined();
  });

  it("should list an armour piece's magic resistance among its base stats", () => {
    const stats = itemView(
      item({ name: "Hollow Crown", armor_slot: "head", defense_rating: 2, magic_resistance: 5 }),
    ).stats;
    expect(stats.map((s) => s.value)).toContain("5");
  });

  it.each([
    [12, true],
    [13, false],
    [14, false],
  ])("should highlight a requirement of 13 only below that level: at character level %s, too high is %s", (level, tooHigh) => {
    const view = itemView(item({ name: "Greaves", armor_slot: "legs", required_level: 13 }), level);
    expect(view.lines.requirement.tooHigh).toBe(tooHigh);
  });

  it("should not highlight a requirement while the character's level is unknown", () => {
    expect(
      itemView(item({ name: "Greaves", armor_slot: "legs", required_level: 13 })).lines.requirement.tooHigh,
    ).toBe(false);
  });

  it("should give a rarity tier it does not know the common token", () => {
    expect(itemView(item({ name: "Odd Thing", rarity: "cursed" })).rarity?.token).toBe("common");
  });

  // FS-P9G8R §Change: Potion sizes S16–S17: shown by size, never by the rarity the wire carries
  it("should show a sized potion with no rarity, and its share of max health as its only stat", () => {
    const view = itemView(item({ name: "Greater Heal Potion", rarity: "rare", healing_amount: 30 }));
    expect(view.rarity).toBeNull();
    expect(view.stats).toHaveLength(1);
  });
});

describe("itemView standing (FS-18Z5F §H)", () => {
  const find = item({ name: "Bone Charm", unsafe: true });

  it("should mark an unsafe find in a run, with its tip note (R36)", () => {
    expect(itemView(find, undefined, "run").standing?.kind).toBe("unsafeFind");
  });

  it("should not mark a safe item in a run (R36)", () => {
    expect(itemView(item({ name: "Old Sword" }), undefined, "run").standing).toBeUndefined();
  });

  it.each([["field" as const], ["hub" as const], [undefined]])(
    "should not mark an unsafe find in world %s (R37, the container view passes none)",
    (world) => {
      expect(itemView(find, undefined, world).standing).toBeUndefined();
    },
  );

  it("should mark an IN_RUN item as in a delve (R38)", () => {
    expect(itemView(item({ name: "Helm", status: "IN_RUN" }), undefined, "hub").standing?.kind).toBe("inRun");
  });

  it.each([["AVAILABLE"], ["LISTED"], [undefined]])(
    "should not mark an item of status %s as in a delve",
    (status) => {
      expect(itemView(item({ name: "Helm", status }), undefined, "hub").standing?.kind).not.toBe("inRun");
    },
  );
});

describe("itemView listed and settling standing (FS-GTNP8 §A)", () => {
  it("should mark a LISTED item as listed (R1)", () => {
    expect(itemView(item({ name: "Helm", status: "LISTED" }), undefined, "hub").standing?.kind).toBe("listed");
  });

  it("should mark a PENDING_SETTLEMENT item as settling (R1)", () => {
    expect(
      itemView(item({ name: "Helm", status: "PENDING_SETTLEMENT" }), undefined, "hub").standing?.kind,
    ).toBe("settling");
  });

  it.each([["hub" as const], ["run" as const], ["field" as const], [undefined]])(
    "should read listed and settling from the status alone, in world %s, as in-run is (R1)",
    (world) => {
      const listed = item({ name: "Ring", status: "LISTED", unsafe: true });
      const settling = item({ name: "Ring", status: "PENDING_SETTLEMENT" });
      expect(itemView(listed, undefined, world).standing?.kind).toBe("listed");
      expect(itemView(settling, undefined, world).standing?.kind).toBe("settling");
    },
  );

  it.each([["AVAILABLE"], ["IN_ESCROW"], [undefined]])(
    "should give an item of status %s no standing in the hub (R8)",
    (status) => {
      expect(itemView(item({ name: "Helm", status }), undefined, "hub").standing).toBeUndefined();
    },
  );
});

describe("statusStanding (FS-GTNP8 R2: the one place a status locks an item)", () => {
  it.each([
    ["IN_RUN", "inRun"],
    ["LISTED", "listed"],
    ["PENDING_SETTLEMENT", "settling"],
    ["AVAILABLE", undefined],
    ["IN_ESCROW", undefined],
    [undefined, undefined],
  ])("should read status %s as standing %s", (status, kind) => {
    expect(statusStanding(item({ name: "x", status }))?.kind).toBe(kind);
  });

  it("should agree with the view's standing", () => {
    const listed = item({ name: "x", status: "LISTED" });
    expect(statusStanding(listed)).toEqual(itemView(listed, undefined, "hub").standing);
  });
});
