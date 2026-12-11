import { describe, expect, it } from "vitest";
import { boardCountdown, msUntilTimeLeftChanges, timeLeft, timeLeftLabel, timeLeftSpan } from "./boardTimeLeft";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("timeLeft (FS-S7HGK §Change X20)", () => {
  it.each([
    ["a day or more: days and hours", 3 * DAY + 4 * HOUR + 59 * MINUTE + 59_000, "3d 4h"],
    ["exactly a day", DAY, "1d 0h"],
    ["an hour or more: hours and minutes", 3 * HOUR + 12 * MINUTE + 30_000, "3h 12m"],
    ["exactly an hour", HOUR, "1h 0m"],
    ["a minute or more: minutes", 12 * MINUTE + 59_000, "12m"],
    ["exactly a minute", MINUTE, "1m"],
    ["below a minute", 59_000, "<1m"],
    ["the moment itself", 0, "<1m"],
    ["past, before the fresh list", -5 * MINUTE, "<1m"],
  ])("%s", (_case, ms, want) => {
    expect(timeLeft(ms)).toBe(want);
  });
});

describe("timeLeftLabel (X19, X20)", () => {
  const rollovers = { daily: 10 * HOUR, weekly: 3 * DAY + 4 * HOUR };
  const now = 6 * HOUR + 48 * MINUTE;

  it.each([
    ["a daily quest in progress", "daily", "in_progress", "Daily · 3h 12m left"],
    ["a daily quest ready", "daily", "ready_to_turn_in", "Daily · 3h 12m left"],
    ["a weekly quest in progress", "weekly", "in_progress", "Weekly · 2d 21h left"],
    ["a weekly quest ready", "weekly", "ready_to_turn_in", "Weekly · 2d 21h left"],
  ] as const)("%s: its cadence and the time to that cadence's rollover", (_case, cadence, state, want) => {
    expect(timeLeftLabel({ cadence }, state, rollovers, now)).toBe(want);
  });

  it("is none for a quest paying out", () => {
    expect(timeLeftLabel({ cadence: "daily" }, "paying_out", rollovers, now)).toBeNull();
  });

  it("is none for a quest the board does not give", () => {
    expect(timeLeftLabel({ cadence: "" }, "in_progress", rollovers, now)).toBeNull();
  });

  it("is none without board_rollovers", () => {
    expect(timeLeftLabel({ cadence: "daily" }, "in_progress", null, now)).toBeNull();
    expect(timeLeftLabel({ cadence: "weekly" }, "ready_to_turn_in", undefined, now)).toBeNull();
  });

  it("reads <1m once the rollover has passed and no fresh list has come (Edge States: the client's clock)", () => {
    expect(timeLeftLabel({ cadence: "daily" }, "in_progress", rollovers, 11 * HOUR)).toBe("Daily · <1m left");
  });
});

describe("boardCountdown (X21)", () => {
  it("counts to the moment in the label's format", () => {
    expect(boardCountdown(10 * HOUR, 6 * HOUR + 48 * MINUTE)).toBe("New notices in 3h 12m");
    expect(boardCountdown(10 * HOUR, 11 * HOUR)).toBe("New notices in <1m");
  });
});

describe("when a time left next reads differently", () => {
  it("is just past each whole minute: a span runs from just past one to the next, inclusive", () => {
    expect(timeLeftSpan(5 * MINUTE + 1)).toBe(timeLeftSpan(6 * MINUTE));
    expect(timeLeftSpan(6 * MINUTE + 1)).toBe(timeLeftSpan(6 * MINUTE) + 1);
    // over one span, a countdown to a whole minute reads the same; just past it, one less
    const rollover = 20 * MINUTE;
    expect(timeLeft(rollover - (5 * MINUTE + 1))).toBe(timeLeft(rollover - 6 * MINUTE));
    expect(timeLeft(rollover - (6 * MINUTE + 1))).not.toBe(timeLeft(rollover - 6 * MINUTE));
  });

  it("waits from now to the next span's start, never 0 and at most a minute", () => {
    expect(msUntilTimeLeftChanges(5 * MINUTE)).toBe(1);
    expect(msUntilTimeLeftChanges(5 * MINUTE + 1)).toBe(MINUTE);
    expect(msUntilTimeLeftChanges(5 * MINUTE + 30_000)).toBe(30_001);
  });
});
