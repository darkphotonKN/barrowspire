import { describe, expect, it } from "vitest";
import { carriedKeys } from "./keyCells";

// FS-310T5 §B R9, R14, R15: the party's carried keys, read off the state's flags, in R9's order.

describe("carriedKeys", () => {
  it("should give the stair key then the reliquary key, whatever order the flags come in", () => {
    const keys = carriedKeys({ reliquary_key_carried: true, seal: { key_carried: true } });
    expect(keys.map((k) => k.kind)).toEqual(["stair", "reliquary"]);
  });

  it("should give all three in R9's order, stair, reliquary, cage", () => {
    const keys = carriedKeys({ cage_key_carried: true, reliquary_key_carried: true, seal: { key_carried: true } });
    expect(keys.map((k) => k.kind)).toEqual(["stair", "reliquary", "cage"]);
  });

  it("should give none when no flag is set or a flag is false (the hub, a field, a key used)", () => {
    expect(carriedKeys({})).toEqual([]);
    expect(carriedKeys({ seal: { key_carried: false }, cage_key_carried: false })).toEqual([]);
  });

  it("should give each key R14's name, what it opens, and that it stays in the barrow", () => {
    const [cage] = carriedKeys({ cage_key_carried: true });
    expect(cage).toEqual({
      kind: "cage",
      name: "Cage Key",
      opens: "Opens the captives' cage on this floor.",
      stays: "Bound to the barrow. It will not leave with you.",
    });
  });
});
