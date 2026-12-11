import { describe, expect, it } from "vitest";
import { createQuestStore } from "@/stores/questStore";
import { createQuestTrackStore } from "@/stores/questTrackStore";
import type { QuestListPayload } from "@/assets/types/client";
import type { QuestLogView } from "./questLogModel";
import { questLogCommands } from "./questLogCommands";
import { GameUiBridge, NO_FACTS, type UiRequest, type World, type WorldBlockers, type WorldFacts, type WorldReport } from "./uiBridge";
import { heardInterfaceSounds } from "./uiSceneSounds.standin";
import { UiQuestLogSlot, type QuestLogPiece, type QuestLogWiring } from "./uiSceneQuests";

// FS-VHYYH §G R48–R51 (I-VHYYH-13): the quest log on the UI scene, built for each world reported, fed the
// quest store, toggled by J and the corner icon under the passive tree's refusals, abandoning behind a
// confirm through its own commands.

function aWorld(world: World, start: Partial<WorldBlockers> = {}) {
  const blockers: { -readonly [K in keyof WorldBlockers]: WorldBlockers[K] } = { dialogue: false, ...start };
  const facts: { -readonly [K in keyof WorldFacts]: WorldFacts[K] } = { ...NO_FACTS };
  const asked: UiRequest[] = [];
  const report: WorldReport = {
    world,
    windows: () => ({ letter: false }),
    blockers: () => ({ ...blockers }),
    facts: () => ({ ...facts }),
    answer: (request) => void asked.push(request),
  };
  return { report, blockers, facts, asked };
}

interface BuiltLog extends QuestLogPiece {
  world: World;
  wiring: QuestLogWiring;
  open_: boolean;
  shown: QuestLogView[];
  wheeled: number[];
  destroyed: boolean;
}

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }],
  available: [],
  cap: 20,
  ...over,
});

function onSlot(clock: { now: number } = { now: 0 }) {
  const windows = { inventory: false, party: false, tree: false, book: false };
  const closes = { gear: 0, tree: 0, book: 0 };
  const { bridge, heard } = heardInterfaceSounds(new GameUiBridge(), {
    inventory: () => windows.inventory,
    quests: () => built.at(-1)?.open_ ?? false,
  });
  const built: BuiltLog[] = [];
  const sent: [string, unknown][] = [];
  const marks: boolean[] = [];
  const store = createQuestStore();
  const tracking = createQuestTrackStore({ storage: () => null, character: () => "c1" });
  const ground = {};
  const shut = (key: "inventory" | "tree" | "book", count: keyof typeof closes) => ({
    close: () => {
      closes[count]++;
      const was = windows[key];
      windows[key] = false;
      return was;
    },
  });
  const slot = new UiQuestLogSlot(
    bridge,
    (world, wiring) => {
      const piece: BuiltLog = {
        world,
        wiring,
        open_: false,
        shown: [],
        wheeled: [],
        destroyed: false,
        isOpen: () => piece.open_,
        open: () => void (piece.open_ = true),
        close: () => void (piece.open_ = false),
        show: (view) => void piece.shown.push(view),
        pointerMove: () => {},
        pointerDown: () => piece.open_,
        pointerWheel: (_x, _y, dy) => {
          piece.wheeled.push(dy);
          return piece.open_;
        },
        owns: (object) => object === ground,
        relayout: () => {},
        destroy: () => void (piece.destroyed = true),
      };
      built.push(piece);
      return piece;
    },
    {
      gear: shut("inventory", "gear"),
      tree: shut("tree", "tree"),
      book: shut("book", "book"),
      others: () => ({ ...windows }),
      store,
      tracking,
      commands: questLogCommands({ sendMessage: (action, payload) => void sent.push([action, payload]) }),
      marker: (on) => void marks.push(on),
      now: () => clock.now,
    },
  );
  return { bridge, heard, slot, built, windows, closes, sent, store, tracking, ground, marks };
}

describe("the quest log slot's toggle (FS-VHYYH R48)", () => {
  it("should refuse its toggle under a dialogue card, as the tree's is refused", () => {
    const t = onSlot();
    t.bridge.report(aWorld("hub", { dialogue: true, gear: true }).report);
    t.slot.show(t.bridge.world);

    t.slot.key();
    t.slot.toggle();
    expect(t.slot.isOpen()).toBe(false);
  });

  it("should open on J's toggle in the hub, a field and a run, report it in the UI's state, and close on a second", () => {
    for (const world of ["hub", "field", "run"] as const) {
      const t = onSlot();
      t.bridge.report(aWorld(world).report);
      t.slot.show(t.bridge.world);

      t.slot.key();
      expect(t.slot.isOpen(), world).toBe(true);
      expect(t.bridge.ui.quests, world).toBe(true);
      t.slot.key();
      expect(t.slot.isOpen(), world).toBe(false);
      expect(t.bridge.ui.quests, world).toBe(false);
    }
  });

  it("should be refused while the menu slot is filled, the destroy confirm is open or a tutorial card stands", () => {
    for (const ui of [{ menuOpen: true }, { destroyConfirm: true }, { tutorial: true }]) {
      const t = onSlot();
      t.bridge.report(aWorld("field").report);
      t.slot.show(t.bridge.world);
      t.bridge.reportUi(ui);

      t.slot.key();
      t.slot.toggle();
      expect(t.slot.isOpen()).toBe(false);
    }
  });

  it("should take no J after the run's end, and close silently as the end pops up", () => {
    const t = onSlot();
    const run = aWorld("run");
    t.bridge.report(run.report);
    t.slot.show(t.bridge.world);
    t.slot.key();
    t.heard();

    t.slot.endPopped();
    expect(t.slot.isOpen()).toBe(false);
    expect(t.heard()).toEqual([]);
    run.facts.ended = true;
    t.slot.key();
    expect(t.slot.isOpen()).toBe(false);
  });

  it("should close the gear overlay, the tree and the book and ask the world to close its letter panel as it opens", () => {
    const t = onSlot();
    const town = aWorld("hub");
    t.bridge.report(town.report);
    t.slot.show(t.bridge.world);
    t.windows.inventory = true;

    t.slot.key();
    expect(t.windows.inventory).toBe(false);
    expect(t.closes).toEqual({ gear: 1, tree: 1, book: 1 });
    expect(town.asked).toEqual([{ kind: "close", window: "letter" }]);
  });

  it("should play the tree's panel sounds: the character panel's open as it opens, its close as it shuts (R51)", () => {
    const t = onSlot();
    t.bridge.report(aWorld("field").report);
    t.slot.show(t.bridge.world);

    t.slot.key();
    expect(t.heard()).toEqual(["character_open"]);
    t.slot.key();
    expect(t.heard()).toEqual(["character_close"]);
  });

  it("should close and report it, and say whether it was open", () => {
    const t = onSlot();
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();

    expect(t.slot.close()).toBe(true);
    expect(t.bridge.ui.quests).toBe(false);
    expect(t.slot.close()).toBe(false);
  });

  it("should step aside, silently, when another window opens after it", () => {
    const t = onSlot();
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.key();
    t.heard();

    t.slot.sync();
    expect(t.slot.isOpen()).toBe(true);
    t.windows.party = true;
    t.slot.sync();
    expect(t.slot.isOpen()).toBe(false);
    expect(t.bridge.ui.quests).toBe(false);
    expect(t.heard()).toEqual([]);
  });
});

describe("the quest log slot's worlds and store (FS-VHYYH R48, R49, R58)", () => {
  it("should build the log for each world reported and let it go as the world leaves", () => {
    const t = onSlot();
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    t.bridge.left("hub");
    t.slot.show(null);
    expect(t.built[0].destroyed).toBe(true);
    expect(t.bridge.ui.quests).toBe(false);

    t.bridge.report(aWorld("run").report);
    t.slot.show(t.bridge.world);
    t.slot.show(t.bridge.world);
    expect(t.built.map((b) => b.world)).toEqual(["hub", "run"]);
  });

  it("should draw the store's quests as it opens, and again as the store changes while open", () => {
    const t = onSlot();
    t.store.getState().apply(list());
    t.bridge.report(aWorld("field").report);
    t.slot.show(t.bridge.world);

    t.slot.toggle();
    expect(t.built[0].shown.at(-1)?.entries.map((e) => e.objectives[0].progress)).toEqual(["3 / 15"]);
    t.store.getState().progress({ quest_id: "thin_the_dead", objective: 0, progress: 4, state: "in_progress" });
    expect(t.built[0].shown.at(-1)?.entries.map((e) => e.objectives[0].progress)).toEqual(["4 / 15"]);
  });

  it("should draw nothing while shut, whatever the store does", () => {
    const t = onSlot();
    t.bridge.report(aWorld("field").report);
    t.slot.show(t.bridge.world);

    t.store.getState().apply(list());
    expect(t.built[0].shown).toEqual([]);
  });

  it("should stop hearing the store once destroyed", () => {
    const t = onSlot();
    t.bridge.report(aWorld("field").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    const drawn = t.built[0].shown.length;

    t.slot.destroy();
    t.store.getState().apply(list());
    expect(t.built[0].shown.length).toBe(drawn);
  });
});

describe("the quest log's abandon (FS-VHYYH R50)", () => {
  function opened() {
    const t = onSlot();
    t.store.getState().apply(list());
    t.bridge.report(aWorld("run").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    t.heard();
    return t;
  }

  it("should ask first, sending nothing", () => {
    const t = opened();
    t.built[0].wiring.ask("thin_the_dead");
    expect(t.built[0].shown.at(-1)?.asking).toBe("thin_the_dead");
    expect(t.sent).toEqual([]);
    expect(t.heard()).toEqual(["dialog_open"]);
  });

  it("should send the abandon through its own commands on Abandon, and the quest leaves the log when the list returns", () => {
    const t = opened();
    t.built[0].wiring.ask("thin_the_dead");
    t.heard();

    t.built[0].wiring.answer(true);
    expect(t.sent).toEqual([["abandon_quest", { quest_id: "thin_the_dead" }]]);
    expect(t.heard()).toEqual(["dialog_confirm_heavy"]);
    expect(t.built[0].shown.at(-1)?.asking).toBeNull();
    expect(t.built[0].shown.at(-1)?.entries).toHaveLength(1);

    t.store.getState().apply(list({ held: [], available: ["thin_the_dead"] }));
    expect(t.built[0].shown.at(-1)?.entries).toEqual([]);
    expect(t.built[0].shown.at(-1)?.empty).not.toBeNull();
  });

  it("should send nothing on Keep, and drop the ask", () => {
    const t = opened();
    t.built[0].wiring.ask("thin_the_dead");
    t.heard();

    t.built[0].wiring.answer(false);
    expect(t.sent).toEqual([]);
    expect(t.heard()).toEqual(["dialog_cancel"]);
    expect(t.built[0].shown.at(-1)?.asking).toBeNull();
  });

  it("should never ask for a quest paying out, which has no controls", () => {
    const t = onSlot();
    t.store.getState().apply(list({ held: [{ quest_id: "the_first_stair", state: "paying_out", progress: [1] }] }));
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    t.heard();

    t.built[0].wiring.ask("the_first_stair");
    t.built[0].wiring.answer(true);
    expect(t.sent).toEqual([]);
    expect(t.heard()).toEqual([]);
  });

  it("should forget the ask, and an abandon's refusal, as it closes", () => {
    const t = opened();
    t.built[0].wiring.ask("thin_the_dead");
    t.store.getState().refuse({ command: "abandon_quest", quest_id: "thin_the_dead", message: "One thing at a time.", reason: "busy" });
    expect(t.built[0].shown.at(-1)?.refusal).toBe("One thing at a time.");

    t.slot.close();
    expect(t.store.getState().refusal).toBeNull();
    t.slot.toggle();
    expect(t.built[0].shown.at(-1)?.asking).toBeNull();
    expect(t.built[0].shown.at(-1)?.refusal).toBeNull();
  });

  it("should leave another command's refusal for the card that sent it as it closes", () => {
    const t = opened();
    t.store.getState().refuse({ command: "accept_quest", quest_id: "thin_the_dead", message: "Your quest log is full.", reason: "log_full" });
    t.slot.close();
    expect(t.store.getState().refusal?.command).toBe("accept_quest");
  });
});

describe("the quest log's mark (FS-VHYYH R53)", () => {
  it("should set the corner mark exactly while a held quest is ready to turn in, from the store, open or not", () => {
    const t = onSlot();
    t.store.getState().apply(list());
    t.store.getState().progress({ quest_id: "thin_the_dead", objective: 0, progress: 15, state: "ready_to_turn_in" });
    t.store.getState().progress({ quest_id: "thin_the_dead", objective: 0, progress: 15, state: "ready_to_turn_in" });
    t.store.getState().apply(list({ held: [{ quest_id: "thin_the_dead", state: "paying_out", progress: [15] }] }));
    expect(t.marks).toEqual([false, true, false]);
  });

  it("should set the mark as it is made, from what the store already holds", () => {
    const store = createQuestStore();
    store.getState().apply(list({ held: [{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] }] }));
    const marks: boolean[] = [];
    new UiQuestLogSlot(new GameUiBridge(), () => ({}) as never, { store, marker: (on) => void marks.push(on) });
    expect(marks).toEqual([true]);
  });
});

describe("the quest log's chosen quest (FS-VHYYH R49, owner 2026-12-11)", () => {
  const three = list({
    held: [
      { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
      { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
    ],
  });
  function opened() {
    const t = onSlot();
    t.store.getState().apply(three);
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    t.heard();
    return t;
  }
  const shown = (t: ReturnType<typeof onSlot>) => t.built[0].shown.at(-1)!;

  it("should show the first held quest as it first opens", () => {
    expect(shown(opened()).selected).toBe("thin_the_dead");
  });

  it("should show a title pressed beside the list, with the click a list choice plays, and send nothing", () => {
    const t = opened();
    t.built[0].wiring.select("the_first_stair");
    expect(shown(t).selected).toBe("the_first_stair");
    expect(t.heard()).toEqual(["menu_click"]);
    expect(t.sent).toEqual([]);
    // the chosen quest pressed again changes nothing and plays nothing
    t.built[0].wiring.select("the_first_stair");
    expect(t.heard()).toEqual([]);
  });

  it("should drop an abandon's ask as another quest is chosen", () => {
    const t = opened();
    t.built[0].wiring.ask("thin_the_dead");
    t.built[0].wiring.select("the_bell_at_night");
    expect(shown(t).asking).toBeNull();
  });

  it("should keep the chosen quest across a close and an open while it is held", () => {
    const t = opened();
    t.built[0].wiring.select("the_bell_at_night");
    t.slot.close();
    t.slot.toggle();
    expect(shown(t).selected).toBe("the_bell_at_night");
  });

  it("should choose the first remaining quest as the chosen one leaves the log", () => {
    const t = opened();
    t.built[0].wiring.select("the_bell_at_night");
    t.store.getState().apply(list({ held: [three.held[0], three.held[2]] }));
    expect(shown(t).selected).toBe("thin_the_dead");
    // and it stays on that one should the quest come back
    t.store.getState().apply(three);
    expect(shown(t).selected).toBe("thin_the_dead");
  });

  it("should hand the wheel to the open log, and not while another piece is on top or the log is shut", () => {
    const t = opened();
    expect(t.slot.pointerWheel(10, 10, 100, [t.ground])).toBe(true);
    expect(t.slot.pointerWheel(10, 10, 100, [{}])).toBe(false);
    t.slot.close();
    expect(t.slot.pointerWheel(10, 10, 100, [t.ground])).toBe(false);
    expect(t.built[0].wheeled).toEqual([100]);
  });
});

describe("the quest log's Track and the tracker's way in (FS-VHYYH, owner 2026-12-11)", () => {
  const two = list({
    held: [
      { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
      { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
    ],
  });
  function opened() {
    const t = onSlot();
    t.store.getState().apply(two);
    t.tracking.getState().sync(["thin_the_dead", "the_first_stair"]);
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.toggle();
    t.heard();
    return t;
  }
  const shown = (t: ReturnType<typeof onSlot>) => t.built[0].shown.at(-1)!;

  it("should show which quests are tracked, and let one go on its Track with a click, sending nothing", () => {
    const t = opened();
    expect(shown(t).entries.map((e) => e.tracked)).toEqual([true, true]);
    t.built[0].wiring.track("the_first_stair");
    expect(t.tracking.getState().tracked).toEqual(["thin_the_dead"]);
    expect(shown(t).entries.map((e) => e.tracked)).toEqual([true, false]);
    expect(t.heard()).toEqual(["menu_click"]);
    expect(t.sent).toEqual([]);
  });

  it("should open on the quest a tracker's name was pressed for, under J's refusals", () => {
    const t = onSlot();
    t.store.getState().apply(two);
    const world = aWorld("hub");
    t.bridge.report(world.report);
    t.slot.show(t.bridge.world);
    t.slot.reveal("the_first_stair");
    expect(t.slot.isOpen()).toBe(true);
    expect(shown(t).selected).toBe("the_first_stair");

    // open already: the quest is shown, the log stays
    t.slot.reveal("thin_the_dead");
    expect(t.slot.isOpen()).toBe(true);
    expect(shown(t).selected).toBe("thin_the_dead");

    // refused under a dialogue card, as J is
    t.slot.close();
    world.blockers.dialogue = true;
    world.blockers.gear = true;
    t.slot.reveal("the_first_stair");
    expect(t.slot.isOpen()).toBe(false);
  });
});

// FS-S7HGK §Change X20: a shown time left is redrawn as the clock passes a whole minute, never on every frame
describe("the quest log slot's time left (FS-S7HGK §Change X20)", () => {
  const MINUTE = 60_000;

  /** A whole minute of unix time, as every rollover is. */
  const BASE = 1_765_399_980_000;

  function withBoardQuest() {
    const clock = { now: BASE + 30_000 };
    const t = onSlot(clock);
    t.store.getState().apply({
      held: [{ quest_id: "board_the_cottars_wolves", state: "in_progress", progress: [0] }],
      available: [],
      cap: 20,
      board_rollovers: { daily: BASE + 13 * MINUTE, weekly: BASE + 3 * 24 * 60 * MINUTE },
    });
    t.bridge.report(aWorld("hub").report);
    t.slot.show(t.bridge.world);
    t.slot.key();
    const log = t.built.at(-1)!;
    return { ...t, clock, log, timeLeft: () => log.shown.at(-1)!.entries[0].timeLeft };
  }

  it("should show the time left by the clock it is handed", () => {
    expect(withBoardQuest().timeLeft()).toBe("Daily · 12m left");
  });

  it("should redraw the open log as the clock passes a whole minute, and not on the frames between", () => {
    const t = withBoardQuest();
    const draws = t.log.shown.length;
    t.clock.now += 10_000;
    t.slot.sync();
    expect(t.log.shown.length).toBe(draws);
    t.clock.now += 20_000; // the whole minute: 12m left still
    t.slot.sync();
    expect(t.log.shown.length).toBe(draws);
    t.clock.now += 1; // just past it
    t.slot.sync();
    expect(t.log.shown.length).toBe(draws + 1);
    expect(t.timeLeft()).toBe("Daily · 11m left");
    t.slot.sync();
    expect(t.log.shown.length).toBe(draws + 1);
  });

  // owner, 2026-12-12: a time left turns red in its last 30 minutes; the minute's redraw turns it, no list needed
  it("should turn the time left red at the 30-minute crossing on the minute's redraw, with no new list", () => {
    const t = withBoardQuest();
    expect(t.log.shown.at(-1)!.entries[0].timeLeftUrgent).toBe(true);
    const clock = { now: BASE + 30_000 };
    const late = onSlot(clock);
    late.store.getState().apply({
      held: [{ quest_id: "board_the_cottars_wolves", state: "in_progress", progress: [0] }],
      available: [],
      cap: 20,
      board_rollovers: { daily: BASE + 31 * MINUTE, weekly: BASE + 3 * 24 * 60 * MINUTE },
    });
    late.bridge.report(aWorld("hub").report);
    late.slot.show(late.bridge.world);
    late.slot.key();
    const log = late.built.at(-1)!;
    expect(log.shown.at(-1)!.entries[0]).toMatchObject({ timeLeft: "Daily · 30m left", timeLeftUrgent: false });
    clock.now = BASE + MINUTE + 1;
    late.slot.sync();
    expect(log.shown.at(-1)!.entries[0]).toMatchObject({ timeLeft: "Daily · 29m left", timeLeftUrgent: true });
  });

  it("should not redraw a closed log as the clock passes a minute", () => {
    const t = withBoardQuest();
    t.slot.key();
    const draws = t.log.shown.length;
    t.clock.now += MINUTE;
    t.slot.sync();
    expect(t.log.shown.length).toBe(draws);
  });
});
