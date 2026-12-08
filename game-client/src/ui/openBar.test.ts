import { describe, expect, it, vi } from "vitest";
import { drawOpenBar, openBarFraction, openBarLabel, openBarOver } from "./openBar";

// FS-MQYEX §Requirements 22, 24. I-MQYEX-4: the open bar's pure half and its drawer.

describe("openBarFraction (FS-MQYEX R22: elapsed / duration, smooth between states, never past full)", () => {
  const open = (elapsed: number, duration = 1.5) => ({ entity_id: "c1", elapsed, duration });

  it.each([
    [0, 0],
    [0.75, 0.5],
    [1.5, 1],
  ])("should be elapsed / duration on the state itself: %s s of 1.5 s", (elapsed, fraction) => {
    expect(openBarFraction(open(elapsed))).toBeCloseTo(fraction);
  });

  it("should advance with the real time since the state that carried it", () => {
    // a third of a second after a state at 0.75 s: 1.05 s of 1.5 s
    expect(openBarFraction(open(0.75), 300)).toBeCloseTo(0.7);
  });

  it("should never pass full, however long the next state takes", () => {
    expect(openBarFraction(open(1.4), 5_000)).toBe(1);
    expect(openBarFraction(open(2))).toBe(1);
  });

  it("should never run backwards from the state's own elapsed", () => {
    expect(openBarFraction(open(0.75), -200)).toBeCloseTo(0.5);
    expect(openBarFraction(open(-1))).toBe(0);
  });

  it.each([0, -1.5, Number.NaN])("should be empty for a duration of %s, never a full bar", (duration) => {
    expect(openBarFraction(open(0.5, duration))).toBe(0);
  });

  it("should be empty when the times are not numbers", () => {
    expect(openBarFraction(open(Number.NaN))).toBe(0);
    expect(openBarFraction(open(0.75), Number.NaN)).toBeCloseTo(0.5);
  });
});

describe("drawOpenBar (FS-MQYEX R24: the countdown bar's look, filling from the left)", () => {
  const brush = () => ({ fillStyle: vi.fn(), fillRect: vi.fn(), lineStyle: vi.fn(), strokeRect: vi.fn() });
  const sprite = { x: 100, y: 200, width: 40, height: 32 };

  it("should draw no fill while empty", () => {
    const g = brush();
    drawOpenBar(g as never, sprite, 0);
    expect(g.fillRect).toHaveBeenCalledTimes(1);
  });
});

// FS-5FZ4J §J R54 (I-5FZ4J-10): the same bar for a search and a prayer, labelled by what it is for.
describe("openBarLabel (FS-5FZ4J §I R49, §J R54; FS-9TR4A §F R41)", () => {
  it.each([["open"], [undefined], ["dig"]])("should leave a container's open bar, and a kind it does not know (%s), unlabelled as before", (kind) =>
    expect(openBarLabel(kind)).toBeNull(),
  );
});

describe("openBarOver (FS-5FZ4J §J R54)", () => {
  it("should stand over one sprite as its own bounds", () => {
    expect(openBarOver([{ x: 10, y: 20, width: 30, height: 40 }])).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it("should stand over a secret door's cracks, one decal per wall piece, as their bounds together", () => {
    expect(
      openBarOver([
        { x: 10, y: 20, width: 30, height: 40 },
        { x: 30, y: 0, width: 30, height: 40 },
      ]),
    ).toEqual({ x: 10, y: 0, width: 50, height: 60 });
  });
});
