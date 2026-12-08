import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { drawPanelFrame, drawPanelTitle } from "./panelFrame";

// The party panel's outer frame, one drawing for every panel (FS-G4VMQ § Change; FS-HRH2J § Change C16).
// I-3EBCA-6.
describe("panelFrame (FS-R6EYZ R9)", () => {
  // The disconnect notice wears the frame but has one way out, its button: a frame told
  // `{ close: false }` draws no ×; every other window, untold, keeps its ×.
  function framed(options?: { close: false }) {
    const words: string[] = [];
    const g = new Proxy({}, { get: () => () => g }) as Phaser.GameObjects.Graphics;
    const scene = {
      add: {
        text: (_x: number, _y: number, w: string) => {
          words.push(w);
          const self: Record<string, unknown> = { setOrigin: () => self };
          return self;
        },
      },
    } as unknown as Pick<Phaser.Scene, "add">;
    const panel = { x: 0, y: 0, width: 200, height: 100 };
    const drawn = options ? drawPanelFrame(scene, g, panel, options) : drawPanelFrame(scene, g, panel);
    return { words, drawn };
  }

  it("should draw no × when told close: false", () => {
    const { words, drawn } = framed({ close: false });
    expect(words).toEqual([]);
    expect(drawn).toBeUndefined();
  });

  it("should still give every other window its ×, untold", () => {
    const { words, drawn } = framed();
    expect(words).toEqual(["×"]);
    expect(drawn?.close).toBeDefined();
  });
});

// One title drawing every window calls (FS-3EBCA R20, R21). I-3EBCA-9.
describe("drawPanelTitle (FS-3EBCA R20)", () => {
  it("should put the words in capitals itself, so no caller can forget", () => {
    const made: string[] = [];
    const scene = {
      add: {
        text: (_x: number, _y: number, w: string) => {
          made.push(w);
          const self: Record<string, unknown> = { setOrigin: () => self };
          return self;
        },
      },
    } as unknown as Pick<Phaser.Scene, "add">;
    drawPanelTitle(scene, { x: 0, y: 0, width: 300 }, "Party (2/4)");
    expect(made).toEqual(["PARTY (2/4)"]);
  });
});
