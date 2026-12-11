import { describe, expect, it, vi } from "vitest";
import type { DialogueCardSpec } from "./npcDialogue";
import {
  GameUiBridge,
  NO_FACTS,
  answering,
  type DialogueOption,
  type ShownDialogue,
  type UiRequest,
  type WorldReport,
} from "./uiBridge";
import { UiDialogueSlot, handKeys, nextTab } from "./uiSceneDialogue";

// FS-TQZ5J Amendment A2 R29–R32 (I-TQZ5J-7): the town's NPC dialogue card is the UI scene's, drawn
// from the plain data the town hands over (speaker, text, options with their register and whether
// they can be picked now); a row picked, by the pointer or its key, is the id handed back as a
// request; the same card again retones in place, any other replaces it; it goes with its world.

/** The town as it reports itself, and the requests it was asked. */
function aTown() {
  const asked: UiRequest[] = [];
  const report: WorldReport = {
    world: "hub",
    windows: () => ({ letter: false, party: false, inventory: false, character: false }),
    blockers: () => ({ dialogue: true }),
    facts: () => NO_FACTS,
    answer: (request) => void asked.push(request),
  };
  return { report, asked };
}

/** A drawn card, as `showDialogueCard` would answer for it. */
interface Drawn {
  spec: DialogueCardSpec;
  retones: number;
  relayouts: number;
  destroyed: boolean;
}

/** The UI scene's dialogue slot on the game's bridge, drawing on a recording card. */
function onBridge() {
  const bridge = new GameUiBridge();
  const drawn: Drawn[] = [];
  const slot = new UiDialogueSlot(bridge, (spec) => {
    const d: Drawn = { spec, retones: 0, relayouts: 0, destroyed: false };
    drawn.push(d);
    return {
      container: { destroy: () => void (d.destroyed = true) },
      retone: () => void d.retones++,
      relayout: () => void d.relayouts++,
    };
  });
  const live = () => drawn.filter((d) => !d.destroyed);
  const shown = () => live()[0];
  /** A press on a drawn row, as its hit area answers it: only while it can be picked (menuOption). */
  const press = (id: string) => {
    const row = shown()!.spec.rows.find((r) => r.id === id)!;
    if (row.enabled?.() ?? true) row.onPick();
  };
  const key = (pressed: Partial<{ confirm: boolean; numbered: number; tab: boolean }>) =>
    slot.keys({ confirm: false, numbered: -1, tab: false, ...pressed });
  return { bridge, slot, drawn, live, shown, press, key };
}

const option = (id: string, label: string, extra: Partial<DialogueOption> = {}): DialogueOption => ({
  id,
  label,
  register: "actionable",
  enabled: true,
  ...extra,
});

/** The Spire's door, as the town hands it over to a player in no party: three ways and Not yet
 * (FS-BJNYC §Change: Plainer door choices, P1, P2); `waiting` held back. */
function door(waiting?: string, text = "The Spire's door stands open."): ShownDialogue {
  return {
    speaker: { name: "The Spire's door" },
    text,
    options: [
      option("solo", "Challenge the Spire Alone", { enabled: waiting !== "solo" }),
      option("enter", "Challenge the Spire with Party", { enabled: waiting !== "enter" }),
      option("queue", "Challenge the Spire with Randoms [Two Player]", { enabled: waiting !== "queue" }),
      option("dismiss", "Not yet", { register: "cancel" }),
    ],
  };
}

describe("the dialogue card drawn from the town's data (FS-TQZ5J A2 R29, R32)", () => {
  it("should draw nothing while no world is reported", () => {
    const t = onBridge();

    t.slot.show(door());

    expect(t.drawn).toEqual([]);
    expect(t.slot.isOpen()).toBe(false);
  });

  it("should retone in place a card with the same speaker, text and option ids, now with the second enabled", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(door("queue"));

    t.slot.show(door());

    expect(t.drawn).toHaveLength(1);
    expect(t.shown()!.retones).toBe(1);
    expect(t.shown()!.spec.rows.map((r) => r.enabled?.() ?? true)).toEqual([true, true, true, true]);
  });

  it("should replace a card with another text (a refusal said by the door, a page turned)", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(door());

    t.slot.show(door(undefined, "Form a party first."));

    expect(t.drawn).toHaveLength(2);
    expect(t.drawn[0].destroyed).toBe(true);
    expect(t.shown()!.spec.line).toBe("Form a party first.");
  });

  it("should replace a card with other options or another speaker", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(door());

    t.slot.show({ ...door(), options: door().options.slice(1) });
    t.slot.show({ ...door(), options: door().options.slice(1), speaker: { name: "Wren" } });

    expect(t.drawn).toHaveLength(3);
    expect(t.live()).toHaveLength(1);
  });

  it("should take the card down on the town's close, and on a close with none shown do nothing", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(null);
    t.slot.show(door());

    t.slot.show(null);

    expect(t.live()).toEqual([]);
    expect(t.slot.isOpen()).toBe(false);
  });

});

describe("the dialogue card's answers, requests to the town (FS-TQZ5J A2 R30)", () => {
  it("should send pickDialogue with the id of a row pressed, and nothing for a dimmed one", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door("queue"));

    t.press("solo");
    t.press("queue");

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "solo" }]);
  });

  it("should send the cancel row's id when it is pressed: the town closes it as today", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door());

    t.press("dismiss");

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "dismiss" }]);
  });

  it("should keep the card and send its picks on while its town reports a change", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door());
    t.bridge.changed();
    t.slot.sync();

    t.press("solo");

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "solo" }]);
  });
});

describe("the dialogue card's keys, the UI scene's while it is shown (FS-TQZ5J A2 R31)", () => {
  it("should pick an actionable row by its number, the second the second id", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door());

    t.key({ numbered: 1 });

    // the door's second row is Party (FS-BJNYC §Change: Plainer door choices, P2)
    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "enter" }]);
  });

  // the owner's quests browser check (I-VHYYH-19, 2026-12-11): three quests and "Go on", each its number
  it("should say a number on each of four actionable rows, Esc on the cancel row, and pick the fourth by its number", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show({
      speaker: { name: "Elder" },
      text: "There is work for a steady hand.",
      options: [option("a", "Rats"), option("b", "Bell"), option("c", "Lantern"), option("on", "Go on"), option("bye", "Farewell", { register: "cancel" })],
    });

    expect(t.shown()!.spec.rows.map((r) => r.label)).toEqual([
      "Rats  [1]",
      "Bell  [2]",
      "Lantern  [3]",
      "Go on  [4]",
      "Farewell  [Esc]",
    ]);
    t.key({ numbered: 3 });
    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "on" }]);
  });

  it("should send nothing for a number on a dimmed row, or past the actionable rows", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door("enter"));

    t.key({ numbered: 1 });
    t.slot.show({ ...door(), options: door().options.slice(0, 1).concat(door().options.slice(3)) });
    t.key({ numbered: 2 });

    expect(town.asked).toEqual([]);
  });

  it("should pick the first actionable row on E or Enter, and nothing while it is dimmed", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door());

    t.key({ confirm: true });
    t.slot.show(door("solo"));
    t.key({ confirm: true });

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "solo" }]);
  });

  it("should close a card with nothing to confirm on E or Enter, as Esc does", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show({
      speaker: { name: "The Spire's door" },
      text: "The delve is gathering. Wait, or leave the queue.",
      options: [option("dismiss", "I'll wait", { register: "cancel" })],
    });

    t.key({ confirm: true });

    expect(town.asked).toEqual([{ kind: "close", window: "dialogue" }]);
  });

  it("should act on no key with no card shown", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);

    t.key({ confirm: true });
    t.key({ numbered: 0 });

    expect(town.asked).toEqual([]);
  });
});

// FS-S7HGK R22: the notice board's done rows are faint, take no press and send nothing
describe("a faint row on the dialogue card (FS-S7HGK R22)", () => {
  /** The board's card with a done row between an offer and Leave. */
  const board = (rows: DialogueOption[]): ShownDialogue => ({
    speaker: { name: "Notice Board" },
    text: "New notices are pinned at dawn.",
    options: rows,
  });
  const done = option("quest-wolves", "Wolves at the Fold (done)", { register: "faint", enabled: false });
  const leave = option("leave", "Leave", { register: "cancel" });

  it("should draw a faint row dim and inert, with no key on its label, numbering only the actionable rows", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(board([option("a", "Rats"), done, option("b", "Bell"), leave]));

    const rows = t.shown()!.spec.rows;
    expect(rows.map((r) => r.label)).toEqual(["Rats  [1]", "Wolves at the Fold (done)", "Bell  [2]", "Leave  [Esc]"]);
    expect(rows[1].colour).toBe(t.shown()!.spec.tones.dim);
    expect(rows[1].enabled?.()).toBe(false);
    expect(rows[1].inert).toBe(true);
    expect(rows[0].inert).toBeFalsy();
  });

  it("should send nothing and sound nothing for a press on a faint row", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    const play = vi.spyOn(t.bridge, "play");
    t.slot.show(board([done, leave]));

    t.shown()!.spec.rows[0].onPick();

    expect(town.asked).toEqual([]);
    expect(play).not.toHaveBeenCalled();
  });

  it("should skip a faint row for its keys: a number the next actionable row, E with none a close", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(board([done, option("b", "Bell"), leave]));
    t.key({ numbered: 0 });
    t.slot.show(board([done, leave]));
    t.key({ confirm: true });

    expect(town.asked).toEqual([
      { kind: "pickDialogue", id: "b" },
      { kind: "close", window: "dialogue" },
    ]);
  });
});

// FS-S7HGK §Change X22, the owner's tabs (2026-12-12): the board's Daily and Weekly tabs stand between its line
// and its rows; a press on one not shown, or Tab, sends its id; no sound, as the bag's Bag | Quest tabs make none
describe("the dialogue card's tabs (FS-S7HGK §Change X22, owner 2026-12-12)", () => {
  const tab = (id: string, label: string, chosen: boolean, mark?: "?" | "!") => ({ id, label, chosen, ...(mark ? { mark } : {}) });
  const board = (chosen: "daily" | "weekly", weeklyMark?: "?" | "!"): ShownDialogue => ({
    speaker: { name: "Notice Board" },
    text: "New notices are pinned at dawn.",
    options: [option("quest-wolves", "Wolves at the Fold"), option("leave", "Leave", { register: "cancel" })],
    tabs: [tab("tab-daily", "Daily", chosen === "daily"), tab("tab-weekly", "Weekly", chosen === "weekly", weeklyMark)],
  });

  it("should draw the tabs with their marks, the one shown chosen, and number only the rows", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(board("daily", "!"));

    const spec = t.shown()!.spec;
    expect(spec.tabs?.map((x) => [x.id, x.label, x.mark, x.chosen])).toEqual([
      ["tab-daily", "Daily", undefined, true],
      ["tab-weekly", "Weekly", "!", false],
    ]);
    expect(spec.rows.map((r) => r.label)).toEqual(["Wolves at the Fold  [E]", "Leave  [Esc]"]);
    expect(t.drawn).toHaveLength(1);
    t.slot.show(door());
    expect(t.shown()!.spec.tabs).toBeUndefined();
  });

  it("should send a tab's id when one not shown is pressed, silently, and nothing for the one shown", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    const play = vi.spyOn(t.bridge, "play");
    t.slot.show(board("daily"));

    t.shown()!.spec.tabs![0].onPick();
    t.shown()!.spec.tabs![1].onPick();

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "tab-weekly" }]);
    expect(play).not.toHaveBeenCalled();
  });

  it("should flip to the other tab on Tab, and do nothing on Tab for a card with no tabs", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(board("weekly"));
    t.key({ tab: true });
    t.slot.show(door());
    t.key({ tab: true });

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "tab-daily" }]);
  });

  it("should hand Tab to the card from the UI scene's keys", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(board("daily"));

    handKeys({ esc: false, enter: false, e: false, numbered: -1, tab: true }, t.slot, undefined);

    expect(town.asked).toEqual([{ kind: "pickDialogue", id: "tab-weekly" }]);
  });

  it("should draw the card again when only a tab's mark or the tab shown changes", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(board("daily"));

    t.slot.show(board("daily", "?"));
    expect(t.drawn).toHaveLength(2);
    expect(t.shown()!.spec.tabs![1].mark).toBe("?");

    t.slot.show(board("daily", "?"));
    expect(t.drawn).toHaveLength(2);
    expect(t.shown()!.retones).toBe(1);
  });

  it("should name the tab after the one shown, round to the first, and none without two tabs", () => {
    expect(nextTab([tab("a", "A", true), tab("b", "B", false)])).toBe("b");
    expect(nextTab([tab("a", "A", false), tab("b", "B", true)])).toBe("a");
    expect(nextTab([tab("a", "A", true)])).toBeUndefined();
    expect(nextTab(undefined)).toBeUndefined();
  });
});

describe("the dialogue card goes with its world (FS-TQZ5J A2 R32)", () => {
  it("should close, sending nothing, as its world leaves", () => {
    const t = onBridge();
    const town = aTown();
    t.bridge.report(town.report);
    t.slot.show(door());

    t.bridge.left("hub");
    t.slot.sync();

    expect(t.live()).toEqual([]);
    expect(town.asked).toEqual([]);
  });

  it("should close as another world reports, and keep standing while its own world reports a change", () => {
    const t = onBridge();
    t.bridge.report(aTown().report);
    t.slot.show(door());
    t.bridge.changed();
    t.slot.sync();
    expect(t.live()).toHaveLength(1);

    t.bridge.report(aTown().report);
    t.slot.sync();

    expect(t.live()).toEqual([]);
  });
});

describe("the town's answers to the card, by id (FS-TQZ5J A2 R30)", () => {
  it("should hand pickDialogue to the world's own answer for it, with the id", () => {
    const picked: string[] = [];
    const answer = answering({ pickDialogue: (id) => void picked.push(id) });

    answer({ kind: "pickDialogue", id: "solo" });
    answering({})({ kind: "pickDialogue", id: "solo" });

    expect(picked).toEqual(["solo"]);
  });
});
