import { describe, expect, it } from "vitest";
import { ActionType } from "@/assets/types/client";
import {
  currencyName,
  currencySlots,
  entryKey,
  isCurrencySlot,
  takeCurrencyMessage,
} from "./containerCurrency";

// FS-T60CR §F R29a: an open container's held currency as the container view shows it.

describe("currencySlots", () => {
  it("should lay the gold out first, then the gem, each keyed by its container", () => {
    expect(currencySlots({ gold: 14, gem: "diamond" }, "pile-1")).toEqual([
      { key: "pile-1:gold", part: "gold", kind: "gold", gold: 14 },
      { key: "pile-1:gem", part: "gem", kind: "diamond" },
    ]);
  });

  it("should give fulgurite its own icon", () => {
    expect(currencySlots({ gem: "fulgurite" }, "c")).toEqual([{ key: "c:gem", part: "gem", kind: "fulgurite" }]);
  });

  it("should show nothing for a container that holds none, or a gold key of 0", () => {
    expect(currencySlots(undefined, "c")).toEqual([]);
    expect(currencySlots({}, "c")).toEqual([]);
    expect(currencySlots({ gold: 0 }, "c")).toEqual([]);
  });

  it("should ignore a gem this client does not know", () => {
    expect(currencySlots({ gem: "ruby" } as never, "c")).toEqual([]);
  });
});

describe("currencyName", () => {
  it("should name each slot as its hover says it", () => {
    const [gold, diamond] = currencySlots({ gold: 14, gem: "diamond" }, "c");
    const [fulgurite] = currencySlots({ gem: "fulgurite" }, "c");
    expect(currencyName(gold)).toBe("14 gold");
    expect(currencyName(diamond)).toBe("A diamond");
    expect(currencyName(fulgurite)).toBe("Fulgurite");
  });
});

describe("takeCurrencyMessage", () => {
  it("should be an interact on the container naming the part taken", () => {
    expect(takeCurrencyMessage("pile-1", "gem")).toStrictEqual({
      action: ActionType.Interact,
      payload: { entity_id: "pile-1", currency: "gem" },
    });
  });
});

describe("entryKey", () => {
  it("should key a currency slot by its key and an item by its entity id", () => {
    const [gold] = currencySlots({ gold: 3 }, "c");
    const item = { item_id: "i", entity_id: "e-1", name: "Iron Sword", quantity: 1 };
    expect(isCurrencySlot(gold)).toBe(true);
    expect(isCurrencySlot(item)).toBe(false);
    expect(entryKey(gold)).toBe("c:gold");
    expect(entryKey(item)).toBe("e-1");
  });
});
