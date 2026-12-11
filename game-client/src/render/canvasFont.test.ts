import { describe, expect, it, vi } from "vitest";
import { canvasFontLoaded, canvasFontReady, type FontSet } from "./canvasFont";

const fonts = (over: Partial<FontSet> = {}): FontSet => ({
  check: vi.fn(() => true),
  load: vi.fn(async () => [{} as FontFace]),
  ...over,
});

describe("a canvas's web font (the notice hand)", () => {
  it("should count a face as there without a document to ask", async () => {
    expect(canvasFontLoaded("'Hand', serif", undefined)).toBe(true);
    await expect(canvasFontReady("'Hand', serif", undefined)).resolves.toBe(true);
  });

  it("should ask the document whether the face is there now", () => {
    const set = fonts({ check: vi.fn(() => false) });
    expect(canvasFontLoaded("'Hand', serif", set)).toBe(false);
    expect(set.check).toHaveBeenCalledWith("16px 'Hand', serif");
  });

  it("should count a face it cannot ask about as there", () => {
    expect(canvasFontLoaded("bad", fonts({ check: vi.fn(() => { throw new SyntaxError("bad"); }) }))).toBe(true);
  });

  it("should ask for a face once, settling true once it has come", async () => {
    const set = fonts();
    const first = canvasFontReady("'Hand', serif", set);
    const again = canvasFontReady("'Hand', serif", set);
    expect(again).toBe(first);
    await expect(first).resolves.toBe(true);
    expect(set.load).toHaveBeenCalledTimes(1);
  });

  it("should settle false when the face cannot be had, the fallback drawn then", async () => {
    await expect(canvasFontReady("'None', serif", fonts({ load: vi.fn(async () => []) }))).resolves.toBe(false);
    await expect(canvasFontReady("'Gone', serif", fonts({ load: vi.fn(async () => Promise.reject(new Error("net"))) }))).resolves.toBe(false);
  });
});
