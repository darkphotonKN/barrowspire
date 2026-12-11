import { describe, expect, it, vi } from "vitest";
import { palette, toCss } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import { showDialogueCard } from "./npcDialogue";

// FS-ZAJMH R12, R13: the NPC card keeps to the bottom-right corner as the logical view widens.

interface Made {
  kind: string;
  x: number;
  y: number;
  name?: string;
  height: number;
  width: number;
  /** A text's words and colour as it was made. */
  text?: unknown;
  color?: string;
  /** The handlers it was given, by event. */
  handlers: Record<string, () => void>;
}

/** Every object is recorded and answers any call; positions are kept as Phaser keeps them. */
function recordingStage() {
  const made: Made[] = [];
  const make = (kind: string, args: unknown[]) => {
    const self: Made & Record<string, unknown> = {
      kind,
      x: typeof args[0] === "number" ? args[0] : 0,
      y: typeof args[1] === "number" ? args[1] : 0,
      height: 18,
      width: 40,
      text: args[2],
      color: (args[3] as { color?: string } | undefined)?.color,
      handlers: {},
    };
    const proxy: unknown = new Proxy(self, {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        if (prop === "then") return undefined;
        if (prop === "setPosition")
          return (x: number, y: number) => (
            (target.x = x),
            (target.y = y),
            proxy
          );
        if (prop === "setName")
          return (n: string) => ((target.name = n), proxy);
        if (prop === "on" || prop === "once")
          return (event: string, fn: () => void) => ((target.handlers[event] = fn), proxy);
        return () => proxy;
      },
    });
    made.push(self);
    return proxy;
  };
  const add = new Proxy(
    {},
    {
      get:
        (_, kind) =>
        (...args: unknown[]) =>
          make(String(kind), args),
    },
  );
  return { scene: { add } as never, made };
}

const tones = {
  panel: BARROW_HEX.charcoal,
  text: BARROW_HEX.vellum,
  dim: BARROW_HEX.vellumDark,
};

describe("the card's rows tell the interface sounds (FS-WDM0X § Change: Menu, dialog and notice sounds, M5, M10)", () => {
  it("should tell a hover on a row that can be picked, and a press on a dimmed one refused", () => {
    const { scene, made } = recordingStage();
    const feedback = { hovered: vi.fn(), refused: vi.fn() };
    const onPick = vi.fn();
    showDialogueCard(scene, {
      name: "The Spire's door",
      line: "The Spire's door stands open.",
      rows: [
        { id: "solo", label: "Challenge the Spire Alone  [1]", colour: BARROW_HEX.amber, onPick, enabled: () => false },
        { id: "enter", label: "Challenge the Spire with Party  [2]", colour: BARROW_HEX.amber, onPick },
      ],
      tones,
      feedback,
    });
    const hit = (id: string) => made.find((m) => m.name === `choice-${id}`)!;

    hit("enter").handlers.pointerover();
    hit("solo").handlers.pointerover();
    hit("solo").handlers.pointerup();

    expect(feedback.hovered).toHaveBeenCalledTimes(1);
    expect(feedback.refused).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  // FS-S7HGK R22: the notice board's done row is faint and takes no press, not a refused one
  it("should tell nothing of a hover or a press on an inert row, and pick nothing", () => {
    const { scene, made } = recordingStage();
    const feedback = { hovered: vi.fn(), refused: vi.fn() };
    const onPick = vi.fn();
    showDialogueCard(scene, {
      name: "Notice Board",
      line: "New notices are pinned at dawn.",
      rows: [{ id: "quest-wolves", label: "Wolves at the Fold (done)", colour: BARROW_HEX.vellumDark, onPick, enabled: () => false, inert: true }],
      tones,
      feedback,
    });
    const hit = made.find((m) => m.name === "choice-quest-wolves")!;

    hit.handlers.pointerover();
    hit.handlers.pointerup();

    expect(feedback.hovered).not.toHaveBeenCalled();
    expect(feedback.refused).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  // inert alone is enough: a caller that gives no `enabled` still gets a faint row that takes no press
  it("should draw an inert row with no enabled flag dim, and send and play nothing on its press", () => {
    const { scene, made } = recordingStage();
    const feedback = { hovered: vi.fn(), refused: vi.fn() };
    const onPick = vi.fn();
    showDialogueCard(scene, {
      name: "Notice Board",
      line: "New notices are pinned at dawn.",
      rows: [{ id: "quest-wolves", label: "Wolves at the Fold (done)", colour: BARROW_HEX.amber, onPick, inert: true }],
      tones,
      feedback,
    });
    const label = made.find((m) => m.kind === "text" && m.text === "Wolves at the Fold (done)")!;
    const hit = made.find((m) => m.name === "choice-quest-wolves")!;

    hit.handlers.pointerover();
    hit.handlers.pointerup();

    expect(label.color).toBe(toCss(tones.dim));
    expect(feedback.hovered).not.toHaveBeenCalled();
    expect(feedback.refused).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });
});

// FS-S7HGK §Change X22, the owner's tabs (2026-12-12): the notice board's Daily and Weekly tabs stand between its
// line and its rows, drawn as the bag's Bag | Quest tabs (FS-JSMBB R15): the one shown bright, the other faint.
describe("the card's tabs (FS-S7HGK §Change X22, owner 2026-12-12)", () => {
  const card = (onPick = vi.fn()) => {
    const stage = recordingStage();
    showDialogueCard(stage.scene, {
      name: "Notice Board",
      line: "New notices are pinned at dawn.",
      rows: [{ id: "leave", label: "Leave  [Esc]", colour: BARROW_HEX.amber, onPick: vi.fn() }],
      tabs: [
        { id: "tab-daily", label: "Daily", chosen: true, onPick },
        { id: "tab-weekly", label: "Weekly", mark: "!", chosen: false, onPick },
      ],
      tones,
    });
    return { ...stage, onPick };
  };

  it("should draw the tab shown bright and the other faint, a tab's mark in the quest mark's amber", () => {
    const { made } = card();
    const text = (words: string) => made.find((m) => m.kind === "text" && m.text === words);
    expect(text("Daily")?.color).toBe(toCss(palette.frameBright));
    expect(text("Weekly")?.color).toBe(toCss(palette.hudFaint));
    expect(text("!")?.color).toBe(toCss(palette.markerFunction));
    expect(text("?")).toBeUndefined();
  });

  it("should stand the tabs below the line and above the rows, each a hit of its own that picks it", () => {
    const { made, onPick } = card();
    const daily = made.find((m) => m.kind === "text" && m.text === "Daily")!;
    const line = made.find((m) => m.kind === "text" && m.text === "New notices are pinned at dawn.")!;
    const leave = made.find((m) => m.name === "choice-leave")!;
    expect(daily.y).toBeGreaterThan(line.y);
    expect(leave.y).toBeGreaterThan(daily.y + daily.height);

    made.find((m) => m.name === "tab-tab-weekly")!.handlers.pointerup();
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("should draw no tabs on a card without them", () => {
    const { scene, made } = recordingStage();
    showDialogueCard(scene, { name: "Elder", line: "Well met.", rows: [], tones });
    expect(made.some((m) => m.name?.startsWith("tab-"))).toBe(false);
  });
});
