import { describe, expect, it } from "vitest";
import { StatusWatch } from "./statusLines";

// FS-5FZ4J §J R53 (I-5FZ4J-10): a player's own statuses, read off the state; lore lines, poison in
// dread and the Blessing in hope (FS-310T5 §A R1, R4, R6)
const POISONED = { text: "Poison in the blood. It burns as it climbs.", tone: "dread" };
const BLESSED = { text: "The altar's grace settles on you.", tone: "hope" };

describe("StatusWatch: the player's statuses off the state (FS-5FZ4J §I R47–R48, §J R53)", () => {
  it("should say the poison when poisoned_for appears, in dread, and not again while it runs down", () => {
    const watch = new StatusWatch();
    expect(watch.see({})).toEqual([]);
    expect(watch.see({ poisoned_for: 6 })).toEqual([POISONED]);
    expect(watch.see({ poisoned_for: 5.5 })).toEqual([]);
  });

  it("should say it again on a fresh poisoning after the last one ran out", () => {
    const watch = new StatusWatch();
    watch.see({ poisoned_for: 2 });
    watch.see({});
    expect(watch.see({ poisoned_for: 6 })).toEqual([POISONED]);
  });

  it("should say nothing on a first broadcast that finds the player already poisoned, nor after a reset", () => {
    const watch = new StatusWatch();
    expect(watch.see({ poisoned_for: 4 })).toEqual([]);
    watch.reset();
    expect(watch.see({ poisoned_for: 3 })).toEqual([]);
  });

  it("should say nothing for no player (escaped, or out of the delve), and take the next broadcast after as a first", () => {
    const watch = new StatusWatch();
    watch.see({});
    expect(watch.see(null)).toEqual([]);
    expect(watch.see({ poisoned_for: 1 })).toEqual([]);
  });

  // FS-5FZ4J §J R53 (I-5FZ4J-11)
  it("should say the Blessing when blessed turns true, in hope, and not again while it holds", () => {
    const watch = new StatusWatch();
    watch.see({});
    expect(watch.see({ blessed: true })).toEqual([BLESSED]);
    expect(watch.see({ blessed: true })).toEqual([]);
  });

  it("should say nothing on a first broadcast that finds the player already blessed (a reconnect)", () => {
    const watch = new StatusWatch();
    expect(watch.see({ blessed: true })).toEqual([]);
    expect(watch.see({ blessed: true })).toEqual([]);
  });

  it("should say both, poison first, when both come on one broadcast", () => {
    const watch = new StatusWatch();
    watch.see({});
    expect(watch.see({ poisoned_for: 6, blessed: true })).toEqual([POISONED, BLESSED]);
  });
});

