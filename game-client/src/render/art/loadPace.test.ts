import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paceLoad, type PaceClock } from "./loadPace";

/** The scene's clock, on vitest's fake timers. */
const clock: PaceClock = {
  after: (ms, step) => {
    const id = setTimeout(step, ms);
    return () => clearTimeout(id);
  },
};

/** A paced load recording, in `log`, what happens and when (ms since it started). */
function paced(opts: { fadeIn?: boolean } = {}) {
  const log: string[] = [];
  const at = (what: string) => log.push(`${Date.now()} ${what}`);
  const progress: number[] = [];
  const pace = paceLoad({
    clock,
    curtain: {
      fadeIn: (ms) => at(`fade in ${ms}`),
      fadeOut: (ms) => at(`fade out ${ms}`),
    },
    bar: () => {
      at("bar shown");
      return {
        progress: (v) => progress.push(v),
        destroy: () => at("bar destroyed"),
      };
    },
    enter: () => at("create"),
    fadeIn: opts.fadeIn ?? true,
  });
  return { pace, log, progress };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("paceLoad: a load still running at the show delay (FS-C4JWH A1.1–A1.4)", () => {
  it("should enter once, however often the load says it is done", () => {
    const { pace, log } = paced();

    vi.advanceTimersByTime(400);
    pace.loaded();
    pace.loaded();
    vi.runAllTimers();

    expect(log.filter((l) => l.endsWith("create"))).toHaveLength(1);
  });
});

describe("paceLoad: a stop cancels every step (FS-C4JWH A1.8)", () => {
  it.each([
    ["during the delay", 100, false],
    ["while the bar is up and the load runs", 500, false],
    ["while the bar waits out its 600 ms", 500, true],
    ["during the bar's fade-out", 950, true],
  ])(
    "should leave nothing pending and never enter when the scene stops %s",
    (_when, stopAt, loadedFirst) => {
      const { pace, log } = paced();
      if (loadedFirst) {
        vi.advanceTimersByTime(400);
        pace.loaded();
      }
      vi.advanceTimersByTime(stopAt - Date.now());
      const before = [...log];

      pace.end("shutdown");
      pace.loaded();
      vi.runAllTimers();

      expect(log).toEqual(before);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("should ask the clock nothing on a game destroy, and never enter", () => {
    const cancels: string[] = [];
    const entered = vi.fn();
    const pace = paceLoad({
      clock: { after: () => () => cancels.push("cancelled") },
      curtain: { fadeIn: vi.fn(), fadeOut: vi.fn() },
      bar: () => ({ progress: vi.fn(), destroy: vi.fn() }),
      enter: entered,
      fadeIn: true,
    });

    pace.end("destroy");
    pace.loaded();

    expect(cancels).toEqual([]);
    expect(entered).not.toHaveBeenCalled();
  });
});
