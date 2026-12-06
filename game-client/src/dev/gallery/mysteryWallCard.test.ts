import { describe, expect, it } from "vitest";
import { MYSTERY_WALL_CARDS, OPENING_LOOP_MS, WORKED_LOOP_MS, cardFeed } from "./mysteryWallCard";

// FS-36KZS §F R37 (I-36KZS-6): the mystery wall card shows it shut, detected, worked and opening
describe("the mystery wall card", () => {
  it("should show the four states, each named", () => {
    expect(MYSTERY_WALL_CARDS.map((c) => c.state)).toEqual(["shut", "detected", "worked", "opening"]);
    for (const c of MYSTERY_WALL_CARDS) expect(c.name.length).toBeGreaterThan(0);
  });

  it("should send nothing for the shut wall, which stands as rock, and the seam's wall listed shut", () => {
    expect(cardFeed("shut", 1234)).toEqual({ listed: false, open: false, wallStands: true, cycle: 0 });
    expect(cardFeed("detected", 1234)).toEqual({ listed: true, open: false, wallStands: true, cycle: 0 });
  });

  it("should work the wall through a whole 5 s timed interact, pause on the seam, and work it again", () => {
    expect(cardFeed("worked", 0).worked).toEqual({ elapsed: 0, duration: 5 });
    expect(cardFeed("worked", 2500).worked).toEqual({ elapsed: 2.5, duration: 5 });
    expect(cardFeed("worked", WORKED_LOOP_MS - 1).worked).toBeUndefined();
    expect(cardFeed("worked", WORKED_LOOP_MS + 1000)).toMatchObject({ listed: true, open: false, worked: { elapsed: 1 } });
  });

  it("should open the wall a beat after each loop starts, its own pieces gone with the open as the re-sent map takes them", () => {
    expect(cardFeed("opening", 100)).toEqual({ listed: true, open: false, wallStands: true, cycle: 0 });
    expect(cardFeed("opening", OPENING_LOOP_MS - 1)).toEqual({ listed: true, open: true, wallStands: false, cycle: 0 });
    // a new loop is a new wall: found again, shut, its pieces standing
    expect(cardFeed("opening", OPENING_LOOP_MS + 100)).toEqual({ listed: true, open: false, wallStands: true, cycle: 1 });
  });
});
