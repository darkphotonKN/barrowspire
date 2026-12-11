import { describe, expect, it, vi } from "vitest";
import type { HeldQuestPayload } from "@/assets/types/client";
import { QUEST_TRACKER_DEPTH, QuestTracker, TRACKER_LINE_INDENT } from "./QuestTracker";
import { TRACKER_FOLD_OPEN, TRACKER_FOLD_SHUT, TRACKER_TITLE, questTrackerView, returnLine } from "./questTrackerModel";
import type { QuestTrackerWiring } from "./uiSceneTracker";
import { WOLVES } from "@/data/boardQuests.fixture";
import { palette, toCss } from "@/utils/canvasPalette";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): the quest tracker on a recording stand-in for the UI
// scene: the tracked quests right-aligned under the column, its header folding it, a name opening the log,
// its grounds only over what takes a press.

interface Made {
  kind: "text" | "graphics" | "zone";
  words?: string;
  style?: { color?: string };
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  depth?: number;
  destroyed: boolean;
}

const LINE = 14;

function stage() {
  const made: Made[] = [];
  const rules: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const chain = (rec: Made, extra: Record<string, unknown> = {}) => {
    const self: Record<string, unknown> = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "setDepth") return (d: number) => ((rec.depth = d), self);
        if (prop === "setX") return (x: number) => ((rec.x = x), self);
        if (prop === "setY") return (y: number) => ((rec.y = y), self);
        if (prop === "setText")
          return (w: string) => {
            rec.words = w;
            t.width = w.length * 6;
            return self;
          };
        if (prop === "destroy") return () => void (rec.destroyed = true);
        return () => self;
      },
    });
    made.push(rec);
    return self;
  };
  const scene = {
    add: {
      graphics: () =>
        chain(
          { kind: "graphics", destroyed: false },
          { lineBetween: (x1: number, y1: number, x2: number, y2: number) => void rules.push({ x1, y1, x2, y2 }) },
        ),
      text: (x: number, y: number, words: string, style?: { color?: string }) =>
        chain({ kind: "text", words, style, x, y, destroyed: false }, { width: words.length * 6, height: LINE }),
      zone: (x: number, y: number, width: number, height: number) => chain({ kind: "zone", x, y, width, height, destroyed: false }),
    },
  };
  const live = () => made.filter((m) => !m.destroyed);
  const words = () => live().filter((m) => m.kind === "text").map((m) => m.words!);
  const zones = () => live().filter((m) => m.kind === "zone");
  return { scene: scene as never, live, words, zones, rules };
}

const THREE: HeldQuestPayload[] = [
  { quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] },
  { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
  { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
];
const ALL = ["thin_the_dead", "the_bell_at_night", "the_first_stair"];
const source = { held: THREE, available: [], cap: 20 };
const FRAME = { x: 830, y: 220, width: 240, height: 300 };

function drawn(folded = false, frame = FRAME) {
  const env = stage();
  const wiring: QuestTrackerWiring = { reveal: vi.fn(), fold: vi.fn() };
  const tracker = new QuestTracker(env.scene, wiring);
  tracker.show(questTrackerView(source, ALL, folded), frame);
  const middle = (z: Made) => ({ x: z.x! + z.width! / 2, y: z.y! + z.height! / 2 });
  return { ...env, tracker, wiring, middle };
}

describe("the quest tracker (FS-VHYYH, owner 2026-12-11)", () => {
  it("should draw nothing with nothing tracked", () => {
    const env = stage();
    const tracker = new QuestTracker(env.scene, { reveal: () => {}, fold: () => {} });
    tracker.show(null, FRAME);
    expect(env.live()).toEqual([]);
  });

  it("should show its header and each tracked quest's name and lines, left-aligned in a block against the column's edge", () => {
    const { words, live } = drawn();
    expect(words()).toEqual([
      TRACKER_TITLE,
      TRACKER_FOLD_OPEN,
      "Thin the Dead",
      returnLine("the Elder"),
      "The Bell at Night",
      "Ask the Bellringer about the bell 0 / 1",
      "The First Stair",
      "Its rewards are on their way.",
    ]);
    const all = live().filter((m) => m.kind === "text");
    const mark = all[1];
    const texts = all.filter((t) => t !== mark);
    // one left edge for the header and the names, each quest's lines indented under its name (owner, 2026-12-11)
    const left = texts[0].x!;
    expect(texts.map((t) => t.x! - left)).toEqual([0, 0, TRACKER_LINE_INDENT, 0, TRACKER_LINE_INDENT, 0, TRACKER_LINE_INDENT]);
    // the fold mark at the header's far right, on the block's edge (owner, 2026-12-11)
    expect(mark.x! + mark.words!.length * 6).toBe(FRAME.x + FRAME.width - 6);
    expect(mark.y).toBe(texts[0].y);
    // the block holds its width whatever its quests say: its words start at the frame's left, the padding in
    // (owner, 2026-12-11, at the browser check: the tracker's width is fixed)
    expect(left).toBe(FRAME.x + 6);
    for (const t of texts) expect(t.y!).toBeGreaterThanOrEqual(FRAME.y);
  });

  it("should set the quests apart: a wider gap between one quest and the next, a thin rule across its middle", () => {
    const { live, rules } = drawn();
    const texts = live().filter((m) => m.kind === "text");
    const at = (w: string) => texts.find((t) => t.words === w)!.y!;
    const inside = at("Ask the Bellringer about the bell 0 / 1") - (at("The Bell at Night") + LINE);
    const between = at("The Bell at Night") - (at(returnLine("the Elder")) + LINE);
    const firstUnderHeader = at("Thin the Dead") - (at(TRACKER_TITLE) + LINE);
    expect(between).toBeGreaterThan(firstUnderHeader);
    expect(between).toBeGreaterThanOrEqual(10);
    expect(inside).toBe(0);
    // one rule between each two quests, none over the first: across the block, in the gap's middle (owner, 2026-12-11)
    expect(rules).toHaveLength(2);
    const firstGapTop = at(returnLine("the Elder")) + LINE;
    expect(rules[0].y1).toBe(rules[0].y2);
    expect(rules[0].y1).toBe(firstGapTop + between / 2);
    expect(rules[0].x1).toBe(FRAME.x + 6);
    expect(rules[0].x2).toBe(FRAME.x + FRAME.width - 6);
  });

  it("should hold its width whatever its quests say, folded or not", () => {
    for (const folded of [false, true]) {
      const { live } = drawn(folded);
      const texts = live().filter((m) => m.kind === "text");
      expect(texts[0].x).toBe(FRAME.x + 6);
    }
  });

  it("should fold to its header", () => {
    const { words } = drawn(true);
    expect(words()).toEqual([TRACKER_TITLE, TRACKER_FOLD_SHUT]);
  });

  it("should take presses only on its header and the names, at the HUD's depth", () => {
    const { zones, middle, tracker, wiring } = drawn();
    expect(zones()).toHaveLength(4);
    for (const z of zones()) expect(z.depth).toBe(QUEST_TRACKER_DEPTH);
    const [header, first, , third] = zones();
    expect(tracker.pointerDown(middle(header).x, middle(header).y)).toBe(true);
    expect(wiring.fold).toHaveBeenCalledOnce();
    tracker.pointerDown(middle(first).x, middle(first).y);
    tracker.pointerDown(middle(third).x, middle(third).y);
    expect(wiring.reveal).toHaveBeenNthCalledWith(1, "thin_the_dead");
    expect(wiring.reveal).toHaveBeenNthCalledWith(2, "the_first_stair");
    expect(tracker.pointerDown(FRAME.x - 50, FRAME.y)).toBe(false);
  });

  it("should drop, whole, the lines past the room it has", () => {
    const { words } = drawn(false, { ...FRAME, height: 4 * 18 });
    expect(words().length).toBeLessThan(7);
    expect(words().slice(0, 2)).toEqual([TRACKER_TITLE, TRACKER_FOLD_OPEN]);
  });

  it("should cut a name too long for its width", () => {
    const env = stage();
    const tracker = new QuestTracker(env.scene, { reveal: () => {}, fold: () => {} });
    tracker.show({ title: TRACKER_TITLE, folded: false, quests: [{ id: "q", name: "A".repeat(80), timeLeft: null, timeLeftUrgent: false, lines: [] }] }, FRAME);
    const name = env.words()[2];
    expect(name.endsWith("…")).toBe(true);
    expect(name.length * 6).toBeLessThanOrEqual(FRAME.width);
  });

  // FS-S7HGK §Change X20: a board quest's time left, under its name, redrawn as it reads differently
  it("should show a board quest's time left under its name, over its lines, and redraw as it changes", () => {
    const env = stage();
    const tracker = new QuestTracker(env.scene, { reveal: () => {}, fold: () => {} });
    const quest = (timeLeft: string) => ({ id: WOLVES.id, name: WOLVES.name, timeLeft, timeLeftUrgent: false, lines: [{ text: "Wolves put down 1 / 4", met: false }] });
    tracker.show({ title: TRACKER_TITLE, folded: false, quests: [quest("Daily · 3h 12m left")] }, FRAME);
    expect(env.words()).toEqual([TRACKER_TITLE, TRACKER_FOLD_OPEN, WOLVES.name, "Daily · 3h 12m left", "Wolves put down 1 / 4"]);
    const texts = env.live().filter((m) => m.kind === "text");
    expect(texts[3].x).toBe(texts[2].x);
    expect(texts[3].y).toBe(texts[2].y! + LINE);
    // presses only on the header and the name: the label takes none
    expect(env.zones()).toHaveLength(2);
    tracker.show({ title: TRACKER_TITLE, folded: false, quests: [quest("Daily · 3h 11m left")] }, FRAME);
    expect(env.words()).toContain("Daily · 3h 11m left");
    expect(env.words()).not.toContain("Daily · 3h 12m left");
  });

  // owner, 2026-12-12: a time left turns red in its last 30 minutes
  it("should draw a time left red in its last 30 minutes, and in its label's tone before", () => {
    const env = stage();
    const tracker = new QuestTracker(env.scene, { reveal: () => {}, fold: () => {} });
    const quest = (timeLeft: string, timeLeftUrgent = false) => ({ id: WOLVES.id, name: WOLVES.name, timeLeft, timeLeftUrgent, lines: [] });
    const colour = (words: string) => env.live().find((m) => m.kind === "text" && m.words === words)?.style?.color;
    tracker.show({ title: TRACKER_TITLE, folded: false, quests: [quest("Daily · 31m left")] }, FRAME);
    expect(colour("Daily · 31m left")).toBe(toCss(palette.hudLabel));
    tracker.show({ title: TRACKER_TITLE, folded: false, quests: [quest("Daily · 29m left", true)] }, FRAME);
    expect(colour("Daily · 29m left")).toBe(toCss(palette.timeLeftUrgent));
  });

  it("should take everything down as it is destroyed", () => {
    const { tracker, live } = drawn();
    tracker.destroy();
    expect(live()).toEqual([]);
  });
});
