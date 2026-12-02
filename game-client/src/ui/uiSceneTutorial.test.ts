import { describe, expect, it } from "vitest";
import { GameUiBridge, NO_FACTS, type UiState, type World, type WorldBlockers } from "./uiBridge";
import type { TutorialCardId } from "./tutorialCards";
import {
  TUTORIAL_BEAT_MS,
  TUTORIAL_FADE_IN_MS,
  TUTORIAL_FADE_OUT_MS,
  UiTutorialSlot,
  type TutorialCardSpec,
} from "./uiSceneTutorial";

// FS-PG5A4 §A R6–R8, §B R10, R14, §C R18–R20 (I-PG5A4-3): the tutorial card on the UI scene. A due card is
// queued, first come first shown, never stacked; it opens when the screen is free, owns the screen while
// it stands, takes no press until it is fully in, and goes only by its button or Enter.

function onSlot(admit: (id: TutorialCardId) => boolean = () => true) {
  const bridge = new GameUiBridge();
  const played: string[] = [];
  bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
  let blockers: WorldBlockers = { dialogue: false };
  const heard: UiState[] = [];
  const report = (world: World) =>
    bridge.report({
      world,
      windows: () => ({ letter: false }),
      blockers: () => blockers,
      facts: () => NO_FACTS,
      heardUi: (ui) => void heard.push(ui),
      answer: () => {},
    });
  report("hub");
  const clock = { now: 0 };
  const shown: { spec: TutorialCardSpec; closed: boolean; destroyed: boolean; relaid: number }[] = [];
  const pressed: TutorialCardId[] = [];
  const slot = new UiTutorialSlot(
    bridge,
    (spec) => {
      const view = { spec, closed: false, destroyed: false, relaid: 0 };
      shown.push(view);
      return {
        relayout: () => void (view.relaid += 1),
        close: () => void (view.closed = true),
        destroy: () => void (view.destroyed = true),
      };
    },
    { now: () => clock.now, onPressed: (id) => void pressed.push(id), admit },
  );
  /** Time passes, and a frame runs. */
  const after = (ms: number) => {
    clock.now += ms;
    slot.frame();
  };
  const block = (next: WorldBlockers) => {
    blockers = next;
  };
  const standing = () => shown.filter((v) => !v.closed && !v.destroyed).map((v) => v.spec.card.id);
  return { bridge, slot, played, heard, shown, pressed, after, block, report, standing };
}

describe("a due card opens (FS-PG5A4 R6, R8, R10)", () => {
  it("should draw the card on the next frame, report it owning the screen and play dialog_open", () => {
    const t = onSlot();
    t.slot.due("welcome");
    expect(t.shown).toHaveLength(0);
    t.after(16);
    expect(t.standing()).toEqual(["welcome"]);
    expect(t.shown[0].spec.card.title).toBe("The Spire");
    expect(t.slot.isOpen()).toBe(true);
    expect(t.bridge.ui.tutorial).toBe(true);
    expect(t.heard.at(-1)?.tutorial).toBe(true);
    expect(t.played).toEqual(["dialog_open"]);
  });
});

describe("the gate: only a card the account still owes is queued (FS-PG5A4 R16, R17)", () => {
  it("should queue a card only once the gate admits it, and not ask the gate for one already queued", () => {
    const asked: TutorialCardId[] = [];
    let owed = false;
    const t = onSlot((id) => {
      asked.push(id);
      return owed;
    });

    t.slot.due("welcome");
    t.after(16);
    expect(t.standing()).toEqual([]);

    owed = true;
    t.slot.due("welcome");
    t.slot.due("welcome");
    t.after(16);
    expect(t.standing()).toEqual(["welcome"]);
    expect(asked).toEqual(["welcome", "welcome"]);
  });

  it("should not build without a gate: a trigger asking on every state would queue a pressed card again", () => {
    const view = { relayout: () => {}, close: () => {}, destroy: () => {} };
    // @ts-expect-error the gate is required: no slot is built that owes every card it is asked for
    const ungated = () => new UiTutorialSlot(new GameUiBridge(), () => view, { now: () => 0 });
    expect(ungated).toBeTypeOf("function");
  });
});

describe("the card's button (FS-PG5A4 R6, R7, R8, R14)", () => {
  it("should take no press until the card is fully in", () => {
    const t = onSlot();
    t.slot.due("reveal_key");
    t.after(16);
    t.after(TUTORIAL_FADE_IN_MS - 1);
    t.shown[0].spec.press();
    expect(t.slot.keys({ enter: true })).toBe(true);
    expect(t.standing()).toEqual(["reveal_key"]);
    expect(t.pressed).toEqual([]);
  });

  it("should close the card on a press once it is in: the screen handed back, dialog_confirm, onPressed told its id", () => {
    const t = onSlot();
    t.slot.due("reveal_key");
    t.after(16);
    t.after(TUTORIAL_FADE_IN_MS);
    t.shown[0].spec.press();
    expect(t.shown[0].closed).toBe(true);
    expect(t.slot.isOpen()).toBe(false);
    expect(t.bridge.ui.tutorial).toBe(false);
    expect(t.played).toEqual(["dialog_open", "dialog_confirm"]);
    expect(t.pressed).toEqual(["reveal_key"]);
    // a second press on the closing card is nothing
    t.shown[0].spec.press();
    expect(t.pressed).toEqual(["reveal_key"]);
  });

  it("should press on Enter, take every key while it stands, and Esc do nothing", () => {
    const t = onSlot();
    expect(t.slot.keys({ enter: true })).toBe(false);
    t.slot.due("welcome");
    t.after(16);
    t.after(TUTORIAL_FADE_IN_MS);
    // Esc, or any other key: taken, and the card stays
    expect(t.slot.keys({ enter: false })).toBe(true);
    expect(t.standing()).toEqual(["welcome"]);
    expect(t.slot.keys({ enter: true })).toBe(true);
    expect(t.pressed).toEqual(["welcome"]);
  });

  it("should play menu_hover as the pointer comes onto the button", () => {
    const t = onSlot();
    t.slot.due("welcome");
    t.after(16);
    t.shown[0].spec.hovered();
    expect(t.played).toEqual(["dialog_open", "menu_hover"]);
  });
});

describe("cards due together (FS-PG5A4 R18)", () => {
  it("should show one, then the next a beat after the first's press, each held once", () => {
    const t = onSlot();
    t.slot.due("welcome");
    t.slot.due("reveal_key");
    t.slot.due("welcome");
    t.after(16);
    t.slot.due("welcome");
    expect(t.standing()).toEqual(["welcome"]);
    t.after(TUTORIAL_FADE_IN_MS);
    t.slot.keys({ enter: true });
    t.after(TUTORIAL_FADE_OUT_MS + TUTORIAL_BEAT_MS - 1);
    expect(t.standing()).toEqual([]);
    t.after(1);
    expect(t.standing()).toEqual(["reveal_key"]);
    t.after(TUTORIAL_FADE_IN_MS);
    t.slot.keys({ enter: true });
    t.after(1000);
    expect(t.shown.map((v) => v.spec.card.id)).toEqual(["welcome", "reveal_key"]);
  });
});

describe("a due card waits for the screen (FS-PG5A4 R19)", () => {
  it.each([
    ["the menu's slot is filled", { menuOpen: true }],
    ["the destroy confirm is open", { destroyConfirm: true }],
    ["the player is typing", { typing: true }],
  ] as [string, Partial<UiState>][])("should wait while %s, and open on the first frame after", (_why, held) => {
    const t = onSlot();
    t.bridge.reportUi(held);
    t.slot.due("welcome");
    t.after(500);
    expect(t.standing()).toEqual([]);
    t.bridge.reportUi({ menuOpen: false, destroyConfirm: false, typing: false });
    t.after(16);
    expect(t.standing()).toEqual(["welcome"]);
  });

  it("should wait while the world holds cards back (its arrival card), and while no world is up", () => {
    const t = onSlot();
    t.block({ dialogue: false, tutorial: true });
    t.slot.due("welcome");
    t.after(500);
    expect(t.standing()).toEqual([]);
    t.bridge.left("hub");
    t.block({ dialogue: false });
    t.after(500);
    expect(t.standing()).toEqual([]);
    t.report("field");
    t.after(16);
    expect(t.standing()).toEqual(["welcome"]);
  });
});

describe("a card and a world switch (FS-PG5A4 R20)", () => {
  it("should leave a standing card standing, owning the screen, as one world leaves and the next comes up", () => {
    const t = onSlot();
    t.slot.due("reveal_key");
    t.after(16);
    t.bridge.left("hub");
    t.report("run");
    t.after(16);
    expect(t.standing()).toEqual(["reveal_key"]);
    expect(t.bridge.ui.tutorial).toBe(true);
    t.after(TUTORIAL_FADE_IN_MS);
    t.slot.keys({ enter: true });
    expect(t.pressed).toEqual(["reveal_key"]);
  });
});

describe("the card with the UI scene (FS-PG5A4 Edge States)", () => {
  it("should stand at the view's centre again as the view changes", () => {
    const t = onSlot();
    t.slot.relayout();
    t.slot.due("welcome");
    t.after(16);
    t.slot.relayout();
    expect(t.shown[0].relaid).toBe(1);
  });

  it("should take the card down at once and drop the queue as the UI scene ends, owning nothing", () => {
    const t = onSlot();
    t.slot.due("welcome");
    t.slot.due("reveal_key");
    t.after(16);
    t.slot.clear();
    expect(t.shown[0].destroyed).toBe(true);
    expect(t.bridge.ui.tutorial).toBe(false);
    t.after(5000);
    expect(t.shown).toHaveLength(1);
    expect(t.pressed).toEqual([]);
  });
});
