import { describe, expect, it } from "vitest";
import { INK_LEAST, NAME_MARGIN, NAME_PX, SUMMARY_MARGIN, SUMMARY_PX, handLines, wrapWords, writeHand, type HandContext } from "./noticeHand";
import { NOTICE_HAND_MIN_PX } from "@/utils/canvasPalette";

/** A measure of the hand: 0.4 px a letter per px of its size. */
const measure = (words: string, px: number) => words.length * px * 0.4;
const INKS = { name: 1, edge: 2, summary: 3 };
const WIDTH = 160;
const notice = (over: Partial<{ id: string; name: string; summary: string }> = {}) => ({
  id: "board_the_cottars_wolves",
  name: "The Cottar's Wolves",
  summary: "Kill five wolves in the Gentle Meadows, then come back to the board.",
  ...over,
});

// owner, 2026-12-12: 「字體可以符合古代一點 像是寫在紙上的質感 現在就像印在上面的」
describe("a notice's words in the notice hand (FS-S7HGK W8; design-guideline: The notice hand)", () => {
  it("should write nothing under the hand's least size", () => {
    expect(NOTICE_HAND_MIN_PX).toBeGreaterThanOrEqual(12);
    expect(NAME_PX).toBeGreaterThanOrEqual(NOTICE_HAND_MIN_PX);
    expect(SUMMARY_PX).toBeGreaterThanOrEqual(NOTICE_HAND_MIN_PX);
    const long = notice({ name: "Three Times Past the Third Floor of the Spire and Back Again" });
    for (const line of handLines(long, WIDTH, INKS, measure, 1)) expect(line.px).toBeGreaterThanOrEqual(NOTICE_HAND_MIN_PX);
  });

  it("should write the name first in its rarity's ink with a dark edge, then the summary in its ink under it", () => {
    const [name, ...summary] = handLines(notice(), WIDTH, INKS, measure, 1);
    expect(name).toMatchObject({ words: "The Cottar's Wolves", px: NAME_PX, ink: INKS.name, edge: INKS.edge, alpha: 1 });
    expect(summary.length).toBeGreaterThan(1);
    for (const line of summary) {
      expect(line).toMatchObject({ px: SUMMARY_PX, ink: INKS.summary });
      expect(line.edge).toBeUndefined();
      expect(line.y).toBeGreaterThan(name.y + NAME_PX);
    }
    expect(summary.map((l) => l.words).join(" ")).toBe(notice().summary);
  });

  it("should wrap the summary within the paper, a word at a time", () => {
    const summary = handLines(notice(), WIDTH, INKS, measure, 1).slice(1);
    for (const line of summary) expect(measure(line.words, SUMMARY_PX)).toBeLessThanOrEqual(WIDTH - 2 * SUMMARY_MARGIN);
    expect(wrapWords("a b c", 10, 1000, measure)).toEqual(["a b c"]);
    expect(wrapWords("unbreakable", 10, 5, measure)).toEqual(["unbreakable"]);
    expect(wrapWords("  ", 10, 100, measure)).toEqual([]);
  });

  it("should fit a long name to the paper: a smaller hand first, then cut with an ellipsis", () => {
    const room = WIDTH - 2 * NAME_MARGIN;
    const smaller = handLines(notice({ name: "The Bellringer's Long Debt" }), WIDTH, INKS, measure, 1)[0];
    expect(smaller.px).toBeLessThan(NAME_PX);
    expect(smaller.words).toBe("The Bellringer's Long Debt");
    expect(measure(smaller.words, smaller.px)).toBeLessThanOrEqual(room);
    const cut = handLines(notice({ name: "Three Times Past the Third Floor of the Spire and Back Again" }), WIDTH, INKS, measure, 1)[0];
    expect(cut.px).toBe(NOTICE_HAND_MIN_PX);
    expect(cut.words.endsWith("…")).toBe(true);
    expect(measure(cut.words, cut.px)).toBeLessThanOrEqual(room);
  });

  it("should let each summary line wander a little, its ink never under its least, the same for the same quest", () => {
    const lines = handLines(notice(), WIDTH, INKS, measure, 7).slice(1);
    for (const line of lines) {
      expect(line.alpha).toBeGreaterThanOrEqual(INK_LEAST);
      expect(line.alpha).toBeLessThanOrEqual(1);
      expect(Math.abs(line.angle)).toBeLessThan(0.02);
      expect(Math.abs(line.x)).toBeLessThanOrEqual(1.2);
    }
    expect(new Set(lines.map((l) => l.angle)).size).toBe(lines.length);
    expect(handLines(notice(), WIDTH, INKS, measure, 7)).toEqual(handLines(notice(), WIDTH, INKS, measure, 7));
    expect(handLines(notice(), WIDTH, INKS, measure, 8)).not.toEqual(handLines(notice(), WIDTH, INKS, measure, 7));
  });

  it("should write each line in the hand at its size and strength, a name's edge under its ink", () => {
    const calls: string[] = [];
    const ctx = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      globalAlpha: 1,
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale(x: number) {
        calls.push(`scale ${x}`);
      },
      fillText(words: string) {
        calls.push(`fill ${words} ${ctx.font} ${ctx.fillStyle} ${ctx.globalAlpha}`);
      },
      strokeText(words: string) {
        calls.push(`stroke ${words} ${ctx.font} ${ctx.strokeStyle}`);
      },
    };
    const lines = handLines(notice({ summary: "Kill five." }), WIDTH, INKS, measure, 1);
    writeHand(ctx as unknown as HandContext, lines, WIDTH, 2, "Hand", (c) => `ink${c}`);
    expect(calls).toEqual([
      "scale 2",
      "stroke The Cottar's Wolves 17px Hand ink2",
      "fill The Cottar's Wolves 17px Hand ink1 1",
      `fill Kill five. 14px Hand ink3 ${lines[1].alpha}`,
    ]);
  });
});
