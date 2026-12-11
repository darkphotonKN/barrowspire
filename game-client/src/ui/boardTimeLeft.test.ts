import { describe, expect, it } from "vitest";
import { boardCountdown, boardCountdownUrgent, timeLeft, timeLeftLabel, timeLeftSpan, timeLeftUrgent, urgentTimeLeft } from "./boardTimeLeft";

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
});

// Owner, 2026-12-12: 「加提醒 剩30分鐘倒數變紅」 — a time left turns red in its last 30 minutes, "<1m" included.
describe("urgentTimeLeft", () => {
  it.each([
    ["30m00s left: urgent", 30 * MINUTE, true],
    ["30m01s left: not yet", 30 * MINUTE + 1000, false],
    ["a millisecond over 30m: not yet", 30 * MINUTE + 1, false],
    ["29m59s left", 29 * MINUTE + 59_000, true],
    ["the moment itself", 0, true],
    ["past, before the fresh list", -5 * MINUTE, true],
    ["a day left", DAY, false],
  ])("%s", (_case, ms, want) => {
    expect(urgentTimeLeft(ms)).toBe(want);
  });
});

describe("timeLeftUrgent and boardCountdownUrgent", () => {
  const rollovers = { daily: 10 * HOUR, weekly: 3 * DAY };

  it("is urgent for a held quest in its cadence's last 30 minutes, and only where it wears a label", () => {
    expect(timeLeftUrgent({ cadence: "daily" }, "in_progress", rollovers, 10 * HOUR - 30 * MINUTE)).toBe(true);
    expect(timeLeftUrgent({ cadence: "daily" }, "ready_to_turn_in", rollovers, 10 * HOUR - 30 * MINUTE - 1000)).toBe(false);
    expect(timeLeftUrgent({ cadence: "daily" }, "in_progress", rollovers, 11 * HOUR)).toBe(true);
    expect(timeLeftUrgent({ cadence: "weekly" }, "in_progress", rollovers, 10 * HOUR)).toBe(false);
    expect(timeLeftUrgent({ cadence: "daily" }, "paying_out", rollovers, 10 * HOUR)).toBe(false);
    expect(timeLeftUrgent({ cadence: "" }, "in_progress", rollovers, 10 * HOUR)).toBe(false);
    expect(timeLeftUrgent({ cadence: "daily" }, "in_progress", null, 10 * HOUR)).toBe(false);
  });

  it("is urgent for the board's countdown in its last 30 minutes", () => {
    expect(boardCountdownUrgent(10 * HOUR, 10 * HOUR - 30 * MINUTE)).toBe(true);
    expect(boardCountdownUrgent(10 * HOUR, 10 * HOUR - 31 * MINUTE)).toBe(false);
    expect(boardCountdownUrgent(10 * HOUR, 11 * HOUR)).toBe(true);
  });
});
