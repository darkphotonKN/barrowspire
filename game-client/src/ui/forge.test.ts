import { describe, expect, it } from "vitest";
import type { ItemState } from "@/types/gameState";
import {
  IN_RUN_NOTICE,
  LISTED_NOTICE,
  NOT_FREE_NOTICE,
  SETTLING_NOTICE,
} from "./stash";
import {
  ANVIL_EMPTY_LINE,
  NOT_GEAR_NOTICE,
  anvilAfterPress,
  keepLaid,
  mayLay,
  ENCHANT_LABEL,
  FORGE_COLD_LINE,
  FORGE_HINT,
  FORGE_OFFER,
  FORGE_TITLE,
} from "./forge";

// FS-3R0CV R1, R4, R6, R7, R9: the forge's words, as the spec and the charter's default give them
describe("the forge's words (FS-3R0CV §A, §B)", () => {
  it("should say what the spec says, word for word", () => {
    expect(FORGE_OFFER).toBe("Show me the forge");
    expect(FORGE_TITLE).toBe("FORGE");
    expect(ANVIL_EMPTY_LINE).toBe("Lay an item on the anvil.");
    expect(ENCHANT_LABEL).toBe("Enchant");
    expect(FORGE_COLD_LINE).toBe("The forge is not yet hot.");
    expect(FORGE_HINT).toBe(
      "Double-click, right-click or E: lay it on the anvil, or take it back  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close",
    );
  });
});

// FS-3R0CV §C R10, R12, R14, R15, §D R19 (I-3R0CV-2): what may go on the anvil, and what it holds
// after a press or a load
describe("the anvil's rules (FS-3R0CV §C, §D)", () => {
  const item = (id: string, extra: Partial<ItemState> = {}) =>
    ({ entity_id: id, name: id, ...extra }) as ItemState;
  const sword = item("sword", {
    weapon_type: "sword",
    attack_power: 10,
    status: "AVAILABLE",
  });
  const helm = item("helm", {
    armor_slot: "head",
    defense_rating: 3,
    status: "AVAILABLE",
  });
  const ring = item("ring", { item_type: "ring", status: "AVAILABLE" });
  const potion = item("potion", { healing_amount: 20, status: "AVAILABLE" });

  it("should word the gear refusal plainly (R12)", () => {
    expect(NOT_GEAR_NOTICE).toBe("Only gear can go on the anvil.");
  });

  it.each([
    ["a weapon", sword],
    ["an armour piece", helm],
    ["a ring", ring],
    [
      "an item from an older gateway, with no status",
      item("old", { weapon_type: "axe", attack_power: 4 }),
    ],
    [
      "an item above the character's level, since laying it is not wearing it",
      item("big", {
        weapon_type: "sword",
        attack_power: 90,
        required_level: 40,
        status: "AVAILABLE",
      }),
    ],
  ])("should let %s be laid (R10, R12)", (_what, thing) => {
    expect(mayLay(thing)).toEqual({ ok: true });
  });

  it.each([
    ["a consumable", potion, NOT_GEAR_NOTICE],
    [
      "an item of no known kind",
      item("odd", { item_type: "relic", status: "AVAILABLE" }),
      NOT_GEAR_NOTICE,
    ],
    ["a listed sword", { ...sword, status: "LISTED" }, LISTED_NOTICE],
    [
      "a settling sword",
      { ...sword, status: "PENDING_SETTLEMENT" },
      SETTLING_NOTICE,
    ],
    ["a sword still in a delve", { ...sword, status: "IN_RUN" }, IN_RUN_NOTICE],
    [
      "a sword in any other standing",
      { ...sword, status: "DESTROYED" },
      NOT_FREE_NOTICE,
    ],
    [
      "a listed potion, by what it is first",
      { ...potion, status: "LISTED" },
      NOT_GEAR_NOTICE,
    ],
  ])("should refuse %s with its words (R10, R12)", (_what, thing, notice) => {
    expect(mayLay(thing)).toEqual({ ok: false, notice });
  });

  it("should lay a pressed item, swap for a second, and take back the one laid (R14, R15)", () => {
    const laid = anvilAfterPress(undefined, sword);
    expect(laid).toBe("sword");
    expect(anvilAfterPress(laid, helm)).toBe("helm");
    expect(anvilAfterPress("helm", helm)).toBeUndefined();
  });

  it("should keep a laid item through a load only while the bag still holds it free (R19)", () => {
    expect(keepLaid("sword", [helm, sword])).toBe("sword");
    expect(keepLaid("sword", [helm])).toBeUndefined();
    expect(keepLaid("sword", [{ ...sword, status: "LISTED" }])).toBeUndefined();
    expect(keepLaid(undefined, [sword])).toBeUndefined();
  });
});
