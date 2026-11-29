import { describe, expect, it } from "vitest";
import type { CurrencyPlunder } from "@/types/gameState";
import { GEM_FIND, currencyLine } from "./currencyLines";

const plunder = (over: Partial<CurrencyPlunder> = {}): CurrencyPlunder => ({ taker: "Grimm", gold: 0, yours: false, ...over });

// FS-T60CR §F R27, R31 (I-T60CR-9): a currency_plunder's notice, in the client's words
describe("currencyLine: a currency_plunder's notice (FS-T60CR §F R27, R31)", () => {
  it.each([
    ["the taker's gold", plunder({ gold: 14, yours: true }), "You take 14 gold into your pouch."],
    ["a sharer's share", plunder({ gold: 5 }), "Grimm takes the plunder. Your share: 5 gold."],
    ["the taker's diamond", plunder({ gem: "diamond", yours: true }), "A diamond glints in the dark. It is yours."],
    ["the taker's fulgurite", plunder({ gem: "fulgurite", yours: true }), "Fulgurite, still crackling. It is yours."],
    ["another's diamond", plunder({ gem: "diamond" }), "Grimm has found a diamond."],
    ["another's fulgurite", plunder({ gem: "fulgurite" }), "Grimm has found fulgurite."],
    ["the taker's gold and gem", plunder({ gold: 9, gem: "diamond", yours: true }), "You take 9 gold into your pouch. A diamond glints in the dark. It is yours."],
    ["a share and another's gem", plunder({ gold: 3, gem: "fulgurite" }), "Grimm has found fulgurite. Your share: 3 gold."],
  ])("should word %s in one notice", (_, message, text) => {
    expect(currencyLine(message)?.text).toBe(text);
  });

  it("should name the gem a notice carries, and none for gold alone", () => {
    expect(currencyLine(plunder({ gold: 2, gem: "fulgurite" }))?.gem).toBe("fulgurite");
    expect(currencyLine(plunder({ gold: 2, yours: true }))?.gem).toBeUndefined();
  });

  it("should show nothing for no gold and no gem, a gem this client does not know counting as none", () => {
    expect(currencyLine(plunder({ gold: 0 }))).toBeNull();
    expect(currencyLine(plunder({ gold: 0, yours: true }))).toBeNull();
    expect(currencyLine(plunder({ gold: 0, gem: "ruby" }))).toBeNull();
    expect(currencyLine(plunder({ gold: 4, gem: "ruby", yours: true }))).toEqual({ text: "You take 4 gold into your pouch." });
  });

  it("should never call the pouch a purse", () => {
    const all = [true, false].flatMap((yours) =>
      [undefined, "diamond", "fulgurite"].map((gem) => currencyLine(plunder({ gold: 7, gem, yours }))?.text ?? ""),
    );
    expect(all.join(" ")).not.toMatch(/purse/i);
  });
});

// FS-T60CR §F R28: fulgurite feels rarer than a diamond
describe("GEM_FIND: a gem's own sound and glint (FS-T60CR §F R28)", () => {
  it("should give each gem its own sound", () => {
    expect(GEM_FIND.diamond.effect).not.toBe(GEM_FIND.fulgurite.effect);
  });

  it("should glint fulgurite brighter and longer than a diamond", () => {
    expect(GEM_FIND.fulgurite.glint.peak).toBeGreaterThan(GEM_FIND.diamond.glint.peak);
    expect(GEM_FIND.fulgurite.glint.ms).toBeGreaterThan(GEM_FIND.diamond.glint.ms);
  });
});
