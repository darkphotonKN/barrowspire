import { describe, expect, it } from "vitest";
import type { BarrierState } from "@/types/gameState";
import { WINCH_WINDOW_LINE, WinchWindowClock } from "./winchWindow";

// FS-9TR4A §F R42 (I-9TR4A-6): while a portcullis carries `closes_in`, the shared countdown (FS-B3NDZ)
// says the portcullis holds, with the whole seconds left, draining from the first value seen.

const portcullis = (
  closes_in?: number,
  open = closes_in !== undefined,
): BarrierState => ({
  entity_id: "portcullis-1",
  kind: "portcullis",
  cells: [{ x: 4, y: 7 }],
  open,
  closes_in,
});
const gate: BarrierState = {
  entity_id: "gate-1",
  kind: "gate",
  cells: [{ x: 9, y: 2 }],
  open: false,
};

describe("the winch window's countdown (FS-9TR4A §F R42)", () => {
  it("should drain from the window's first sight, the whole seconds rounded up, under the portcullis's line", () => {
    const clock = new WinchWindowClock();
    expect(clock.see([gate, portcullis(19)]).view).toEqual({
      seconds: 19,
      fraction: 1,
      line: WINCH_WINDOW_LINE,
    });
    expect(clock.see([gate, portcullis(9.5)]).view).toEqual({
      seconds: 10,
      fraction: 0.5,
      line: WINCH_WINDOW_LINE,
    });
  });

  it("should show nothing while no portcullis carries a window: none sent, held after it, or lifted for good", () => {
    const clock = new WinchWindowClock();
    expect(clock.see(undefined).view).toBeNull();
    expect(clock.see([gate, portcullis()]).view).toBeNull();
    clock.see([portcullis(19)]);
    // Heave mid-window: lifted for good, and the countdown goes
    expect(clock.see([portcullis(undefined, true)])).toEqual({
      view: null,
      changed: true,
    });
  });

  // a pull while the window runs restarts it, sized for who is in play then (R22)
  it("should take a restarted window's length afresh when its seconds rise", () => {
    const clock = new WinchWindowClock();
    clock.see([portcullis(19)]);
    clock.see([portcullis(4)]);
    expect(clock.see([portcullis(28.5)]).view).toEqual({
      seconds: 29,
      fraction: 1,
      line: WINCH_WINDOW_LINE,
    });
    expect(clock.see([portcullis(14.25)]).view?.fraction).toBe(0.5);
  });

  it("should say the portcullis holds", () => {
    expect(WINCH_WINDOW_LINE).toBe("The portcullis holds.");
  });
});
