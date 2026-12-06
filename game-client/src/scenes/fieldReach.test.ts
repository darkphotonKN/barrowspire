import { describe, expect, it, vi } from "vitest";
import type { Point } from "@/render/iso";
import { reachInField } from "./fieldReach";

// FS-6J5F3 §A R7, §B R15: the field's E reaches for the nearest thing in reach, piles, lore objects and
// residents alike.

const at = (x: number, y: number) => ({ position: { x, y } });

function field(pile?: { position: Point }, lore?: { position: Point }) {
  return {
    piles: { nearest: vi.fn(() => pile), interact: vi.fn(() => true) },
    lore: { nearest: vi.fn(() => lore), read: vi.fn() },
  };
}

describe("reachInField (FS-6J5F3 R7)", () => {
  const me = { x: 100, y: 100 };

  it("should reach the nearer of a pile and a lore object, each within its own range", () => {
    const loreNearer = field(at(140, 100), at(120, 100));
    expect(reachInField(me, loreNearer)).toBe(true);
    expect(loreNearer.lore.read).toHaveBeenCalledWith(at(120, 100));
    expect(loreNearer.piles.interact).not.toHaveBeenCalled();

    const pileNearer = field(at(110, 100), at(150, 100));
    expect(reachInField(me, pileNearer)).toBe(true);
    expect(pileNearer.piles.interact).toHaveBeenCalledWith(me);
    expect(pileNearer.lore.read).not.toHaveBeenCalled();
  });

  it("should reach the one in reach when only one is", () => {
    const loreOnly = field(undefined, at(150, 100));
    reachInField(me, loreOnly);
    expect(loreOnly.lore.read).toHaveBeenCalledOnce();

    const pileOnly = field(at(150, 100), undefined);
    reachInField(me, pileOnly);
    expect(pileOnly.piles.interact).toHaveBeenCalledOnce();
  });

  it("should do nothing with nothing in reach, and say so", () => {
    const empty = field();
    expect(reachInField(me, empty)).toBe(false);
    expect(empty.piles.interact).not.toHaveBeenCalled();
    expect(empty.lore.read).not.toHaveBeenCalled();
  });

  it("should reach a resident nearest of all, talking to them and sending nothing itself", () => {
    const resident = { position: { x: 115, y: 100 }, name: "Old Mosswick" };
    const pieces = { ...field(at(130, 100), at(120, 100)), residents: { nearest: vi.fn(() => resident), talk: vi.fn() } };
    expect(reachInField(me, pieces)).toBe(true);
    expect(pieces.residents.talk).toHaveBeenCalledWith(resident);
    expect(pieces.lore.read).not.toHaveBeenCalled();
    expect(pieces.piles.interact).not.toHaveBeenCalled();

    const loreNearer = { ...field(undefined, at(105, 100)), residents: { nearest: vi.fn(() => resident), talk: vi.fn() } };
    reachInField(me, loreNearer);
    expect(loreNearer.lore.read).toHaveBeenCalledOnce();
    expect(loreNearer.residents.talk).not.toHaveBeenCalled();
  });
});
