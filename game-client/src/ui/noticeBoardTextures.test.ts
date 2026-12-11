import { describe, expect, it } from "vitest";
import { NoticeArt, noticeArt, paperKey, woodKey, wordsKey, type NoticeTextures } from "./noticeBoardTextures";
import { CANVAS_FONT } from "@/utils/canvasPalette";

/** A stand-in for a game's textures: what was made, and how often. */
function textures() {
  const made = new Map<string, { width: number; height: number }>();
  let creates = 0;
  const written: string[] = [];
  const set = {
    exists: (key: string) => made.has(key),
    getTextureKeys: () => [...made.keys()],
    remove: (key: string) => made.delete(key),
    createCanvas: (key: string, width: number, height: number) => {
      creates++;
      made.set(key, { width, height });
      const ctx = {
        font: "",
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        measureText: (words: string) => ({ width: words.length * 6 }),
        fillText: (words: string) => written.push(words),
        strokeText() {},
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      };
      return { getContext: () => ctx, refresh() {} };
    },
  };
  return { set: set as unknown as NoticeTextures, made, creates: () => creates, written };
}

const BOARD = { width: 120, height: 90 };
const PAPER = { width: 40, height: 46 };
/** A paper wide enough to write on (its words are not painted, only written). */
const WRITTEN = { width: 160, height: 176 };
const notice = (id: string) => ({ id, rarity: "rare" as const, paper: "warm" as const, name: "A Debt", summary: "Pay it." });

describe("the notice board's painted textures (FS-S7HGK W7)", () => {
  it("should key the wood by its size and scale, a paper and its words by their quest too", () => {
    expect(woodKey(BOARD, 2)).toBe("notice-wood:120x90@2");
    expect(paperKey(notice("q1"), PAPER, 1)).toBe("notice-paper:q1:rare:warm:40x46@1");
    expect(wordsKey(notice("q1"), PAPER, 1, true)).toBe("notice-words:q1:rare:40x46@1");
    expect(wordsKey(notice("q1"), PAPER, 1, false)).toBe("notice-words:q1:rare:40x46@1~");
  });

  it("should paint the wood and a paper at the render scale once, and never again on a redraw", () => {
    const t = textures();
    const art = new NoticeArt(t.set);
    expect(art.wood(BOARD, 2)).toBe(woodKey(BOARD, 2));
    expect(t.made.get(woodKey(BOARD, 2))).toEqual({ width: 240, height: 180 });
    art.paper(notice("q1"), PAPER, 2);
    const made = t.creates();
    art.wood(BOARD, 2);
    art.paper(notice("q1"), PAPER, 2);
    expect(t.creates()).toBe(made);
  });

  it("should let go of the old size's textures when the board is painted at another", () => {
    const t = textures();
    const art = new NoticeArt(t.set);
    art.wood(BOARD, 1);
    art.paper(notice("q1"), PAPER, 1);
    art.wood(BOARD, 2);
    art.paper(notice("q1"), PAPER, 2);
    expect([...t.made.keys()].sort()).toEqual([paperKey(notice("q1"), PAPER, 2), woodKey(BOARD, 2)].sort());
  });

  it("should write a notice's words once, and again once the hand has come", () => {
    const t = textures();
    const art = new NoticeArt(t.set);
    const waiting = art.words(notice("q1"), WRITTEN, 1, CANVAS_FONT.notice, false);
    art.words(notice("q1"), WRITTEN, 1, CANVAS_FONT.notice, false);
    expect(t.written).toEqual(["A Debt", "Pay it."]);
    const ready = art.words(notice("q1"), WRITTEN, 1, CANVAS_FONT.notice, true);
    expect(ready).not.toBe(waiting);
    expect(t.made.has(waiting)).toBe(false);
    expect(t.written).toEqual(["A Debt", "Pay it.", "A Debt", "Pay it."]);
  });

  it("should warm what is not yet painted a budget at a time, so no frame paints it all", () => {
    const t = textures();
    const art = new NoticeArt(t.set);
    art.warm(BOARD, PAPER, [notice("q1"), notice("q2")], 1);
    expect(art.pending()).toBe(true);
    // a clock that moves 1 ms a look: a 3 ms budget is a few steps
    let now = 0;
    const clock = () => now++;
    let frames = 0;
    while (art.work(3, clock)) frames++;
    expect(frames).toBeGreaterThan(1);
    expect(art.pending()).toBe(false);
    expect(t.made.size).toBe(3);
    // nothing left to warm once painted
    art.warm(BOARD, PAPER, [notice("q1"), notice("q2")], 1);
    expect(art.pending()).toBe(false);
  });

  it("should finish a warming paper at once when the window asks for it", () => {
    const t = textures();
    const art = new NoticeArt(t.set);
    art.warm(BOARD, PAPER, [notice("q1")], 1);
    art.work(1, (() => {
      let now = 0;
      return () => now++;
    })());
    art.paper(notice("q1"), PAPER, 1);
    expect(t.made.has(paperKey(notice("q1"), PAPER, 1))).toBe(true);
  });

  it("should keep one art for one game's textures", () => {
    const t = textures();
    expect(noticeArt(t.set)).toBe(noticeArt(t.set));
    expect(noticeArt(textures().set)).not.toBe(noticeArt(t.set));
  });
});
