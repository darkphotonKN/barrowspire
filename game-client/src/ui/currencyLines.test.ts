import { describe, expect, it } from "vitest";
import type { CurrencyPlunder } from "@/types/gameState";
import { GEM_FIND, currencyLine } from "./currencyLines";

const plunder = (over: Partial<CurrencyPlunder> = {}): CurrencyPlunder => ({ taker: "Grimm", gold: 0, yours: false, ...over });

// FS-T60CR §F R27, R31 (I-T60CR-9): a currency_plunder's notice, in the client's words
describe("currencyLine: a currency_plunder's notice (FS-T60CR §F R27, R31)", () => {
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

});
