import { describe, expect, it, vi } from "vitest";
import { RevealKey } from "./revealKey";
import { RUN_ACTIONS } from "./runActions";

// FS-0CQS4 §F R31, R37: Left Alt held shows the outlines, letting go hides them; Right Alt does nothing;
// the browser's own Alt is stopped; a clear holds until a fresh press

/** A keyboard that records the handlers bound, and a press or release of a key by its code. */
function keyboard() {
  const handlers: Record<string, (event?: KeyboardEvent) => void> = {};
  const fire = (type: "keydown" | "keyup", code: string, repeat = false) => {
    const event = { code, repeat, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    handlers[`${type}-${RUN_ACTIONS.reveal.key}`]?.(event);
    return event;
  };
  return {
    on: (event: string, fn: (event?: KeyboardEvent) => void) => (handlers[event] = fn),
    down: (code = "AltLeft", repeat = false) => fire("keydown", code, repeat),
    up: (code = "AltLeft") => fire("keyup", code),
  };
}

function bound(allowed = () => true) {
  const keys = keyboard();
  const reveal = new RevealKey();
  reveal.bind(keys, allowed);
  return { keys, reveal };
}

describe("RevealKey (FS-0CQS4 R31, R37)", () => {
  it("should be held from a Left Alt press until its release, the browser's Alt stopped both ways", () => {
    const { keys, reveal } = bound();
    expect(reveal.held).toBe(false);
    const down = keys.down();
    expect(reveal.held).toBe(true);
    const up = keys.up();
    expect(reveal.held).toBe(false);
    expect(down.preventDefault).toHaveBeenCalled();
    expect(up.preventDefault).toHaveBeenCalled();
  });

  it("should do nothing on Right Alt, and leave its default alone", () => {
    const { keys, reveal } = bound();
    const down = keys.down("AltRight");
    expect(reveal.held).toBe(false);
    expect(down.preventDefault).not.toHaveBeenCalled();
    keys.down();
    keys.up("AltRight");
    expect(reveal.held).toBe(true);
  });

  it("should stay clear after a clear until a fresh press, the held key's repeats showing nothing", () => {
    const { keys, reveal } = bound();
    keys.down();
    reveal.clear();
    expect(reveal.held).toBe(false);
    keys.down("AltLeft", true);
    expect(reveal.held).toBe(false);
    keys.up();
    keys.down();
    expect(reveal.held).toBe(true);
  });

  it("should not show on a press the run holds back (the menu open, chat typing)", () => {
    let allowed = false;
    const { keys, reveal } = bound(() => allowed);
    const down = keys.down();
    expect(reveal.held).toBe(false);
    expect(down.preventDefault).toHaveBeenCalled();
    allowed = true;
    keys.up();
    keys.down();
    expect(reveal.held).toBe(true);
  });
});
