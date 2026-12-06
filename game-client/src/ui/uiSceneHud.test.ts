import { describe, expect, it } from "vitest";
import type { AbilityBarView } from "./abilityBarView";
import { RESOURCE_HUD_AT } from "./ResourceHud";
import { STATUS_MARKS_AT } from "./statusMarks";
import { GameUiBridge, NO_FACTS, type World, type WorldReport } from "./uiBridge";
import { HUD_PLACES, UiHudSlot, type HudBuild, type HudKind, type HudMessage } from "./uiSceneHud";

// FS-TQZ5J § Change: Batch 5, R67–R69, R73: the UI scene's HUD slot builds each piece for the world
// reported, at its place there, on the first message that shows it; takes them all down as the world
// leaves; builds them anew for the next

interface Built {
  kind: HudKind;
  at: unknown;
  shown: unknown[];
  relayouts: number;
  destroyed: boolean;
  /** What the level bar was last told of the ability bar's top. */
  cueOver?: number | null;
}

/** The ability bar's top in the fake: where it stands while up. */
const BAR_TOP = 612;

function onHud() {
  const bridge = new GameUiBridge();
  const built: Built[] = [];
  const piece = (kind: HudKind) => (at?: unknown) => {
    const b: Built = { kind, at, shown: [], relayouts: 0, destroyed: false };
    built.push(b);
    return {
      show: (view: unknown) => void b.shown.push(view),
      relayout: () => void b.relayouts++,
      destroy: () => void (b.destroyed = true),
      top: () => (b.shown.at(-1) ? BAR_TOP : null),
      cueOver: (top: number | null) => void (b.cueOver = top),
    };
  };
  const build: HudBuild = {
    bar: piece("bar"),
    bars: piece("bars"),
    progress: piece("progress"),
    window: piece("window"),
    statusMarks: piece("statusMarks"),
    contract: piece("contract"),
    roll: piece("roll"),
  };
  const slot = new UiHudSlot(bridge, build);
  const report = (world: World): WorldReport => {
    const r: WorldReport = {
      world,
      windows: () => ({ letter: false }),
      blockers: () => ({ dialogue: false }),
      facts: () => NO_FACTS,
      answer: () => {},
    };
    bridge.report(r);
    slot.world(r);
    return r;
  };
  const leave = (world: World) => {
    bridge.left(world);
    slot.world(null);
  };
  const standing = () => built.filter((b) => !b.destroyed);
  return { bridge, slot, built, report, leave, standing };
}

type HudData = HudMessage extends infer M ? (M extends HudMessage ? Omit<M, "world"> : never) : never;
const VIEW: AbilityBarView = {
  potion: { count: 2, greyed: false, field: false },
  ability: { icon: "dash", greyed: false, active: false, cost: 25 },
  tree: { locked: true, ability: "earthbreaker", greyed: true, cost: null },
  costChannel: "stamina",
  cooldowns: { ability: null, tree: null },
  pouch: null,
};
const BAR: HudData = { kind: "bar", bar: VIEW };
const BARS: HudData = { kind: "bars", bars: [{ channel: "health", label: "Health:", fill: 1 }] };
const PROGRESS: HudData = {
  kind: "progress",
  progress: { level: 2, experience: 150, level_floor: 100, next_level_at: 230 },
};
/** A HUD message as `world` sends it (FS-TQZ5J § Change: Batch 6, R137). */
const from = (world: World, data: HudData) => ({ ...data, world }) as HudMessage;

describe("the UI scene's HUD slot (FS-TQZ5J § Change: Batch 5, R67–R69)", () => {
  // FS-77DVN §A, §C.13, §E.17: the level bar in every world, placing itself along the bottom middle;
  // the run's bars in the very top left, as a field's; FS-Q18Q3 R29, R34, R35: the ability bar in a run
  // and a field, placing itself, never in the hub; no card and no potion cell anywhere
  it("should stand each piece where its world stands it (R69; FS-77DVN; FS-Q18Q3 R29)", () => {
    expect(HUD_PLACES.hub).toEqual({ progress: true });
    expect(HUD_PLACES.field).toEqual({ progress: true, bars: RESOURCE_HUD_AT.field, bar: true, roll: true });
    expect(RESOURCE_HUD_AT.run).toEqual(RESOURCE_HUD_AT.field);
    // FS-5FZ4J §J R53: a sealed floor's Braziers window counts down in a run alone
    // FS-5FZ4J §J R55: the status marks beside the run's own health bar, a run's alone
    expect(HUD_PLACES.run).toEqual({ progress: true, bars: RESOURCE_HUD_AT.run, bar: true, window: true, statusMarks: STATUS_MARKS_AT, contract: true, roll: true });
  });

  it.each([
    ["field", BAR, undefined],
    ["run", BAR, undefined],
    ["field", BARS, RESOURCE_HUD_AT.field],
    ["run", BARS, RESOURCE_HUD_AT.run],
    ["hub", PROGRESS, undefined],
    ["field", PROGRESS, undefined],
    ["run", PROGRESS, undefined],
  ] as const)("should build the piece in a %s at its place on the first message, and hand it each one after", (world, message, at) => {
    const { slot, built, report } = onHud();
    report(world);
    expect(built).toEqual([]);
    slot.hear(from(world, message));
    slot.hear(from(world, message));
    expect(built).toHaveLength(1);
    expect(built[0]).toMatchObject({ kind: message.kind, at });
    expect(built[0].shown).toHaveLength(2);
  });

  it("should hand the bar none as it comes down, the piece kept (FS-Q18Q3 R30)", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear(from("run", BAR));
    slot.hear({ world: "run", kind: "bar", bar: null });
    expect(built).toHaveLength(1);
    expect(built[0].shown.at(-1)).toBeNull();
    expect(built[0].destroyed).toBe(false);
  });

  it.each([
    ["hub", BAR],
    ["hub", BARS],
  ] as const)("should draw nothing in a %s for a piece it has no place for (R69)", (world, message) => {
    const { slot, built, report } = onHud();
    report(world);
    slot.hear(from(world, message));
    expect(built).toEqual([]);
  });

  // FS-5FZ4J §J R53: the Braziers window's countdown, a run's alone, built on the first window
  it("should build the window's countdown in a run on its first window, hand it none between, and never in a field", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear({ world: "run", kind: "window", window: null });
    expect(built).toEqual([]);
    slot.hear({ world: "run", kind: "window", window: { seconds: 12, fraction: 0.6 } });
    slot.hear({ world: "run", kind: "window", window: null });
    expect(built).toHaveLength(1);
    expect(built[0].shown).toEqual([{ seconds: 12, fraction: 0.6 }, null]);
    const field = onHud();
    field.report("field");
    field.slot.hear({ world: "field", kind: "window", window: { seconds: 3, fraction: 0.1 } });
    expect(field.built).toEqual([]);
  });

  // FS-5FZ4J §J R55 (I-5FZ4J-11): the status marks, a run's alone, beside its own health bar
  it("should build the status marks in a run, at their place, on the first marks, hand them none after, and never in a field", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear({ world: "run", kind: "statusMarks", marks: [] });
    expect(built).toEqual([]);
    slot.hear({ world: "run", kind: "statusMarks", marks: ["blessed"] });
    slot.hear({ world: "run", kind: "statusMarks", marks: [] });
    expect(built).toHaveLength(1);
    expect(built[0].at).toEqual(STATUS_MARKS_AT);
    expect(built[0].shown).toEqual([["blessed"], []]);
    const field = onHud();
    field.report("field");
    field.slot.hear({ world: "field", kind: "statusMarks", marks: ["blessed"] });
    expect(field.built).toEqual([]);
  });

  // FS-4EC7Z §G R34 (I-4EC7Z-6): the contract's heading line under the notices, a run's alone
  it("should build the contract's line in a run on its first line, hand it none after, and never in a field", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear({ world: "run", kind: "contract", line: null });
    expect(built).toEqual([]);
    slot.hear({ world: "run", kind: "contract", line: "Mark: last seen to the east" });
    slot.hear({ world: "run", kind: "contract", line: null });
    expect(built).toHaveLength(1);
    expect(built[0].shown).toEqual(["Mark: last seen to the east", null]);
    const field = onHud();
    field.report("field");
    field.slot.hear({ world: "field", kind: "contract", line: "Mark: last seen to the east" });
    expect(field.built).toEqual([]);
  });

  // FS-7P736 R16 (I-7P736-2): the roll pip beside the ability bar, a run's alone
  it("should build the roll pip in a run on its first pip, hand it each one after, in a field too, and never in the hub", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear({ world: "run", kind: "roll", roll: null });
    expect(built).toEqual([]);
    const ready = { label: "Space", ready: true, cooldown: null };
    const cooling = { label: "Space", ready: false, cooldown: { remaining: 2, total: 3 } };
    slot.hear({ world: "run", kind: "roll", roll: ready });
    slot.hear({ world: "run", kind: "roll", roll: cooling });
    expect(built).toHaveLength(1);
    expect(built[0]).toMatchObject({ kind: "roll", shown: [ready, cooling] });
    const field = onHud();
    field.report("field");
    field.slot.hear({ world: "field", kind: "roll", roll: ready });
    expect(field.built).toHaveLength(1);
    const hub = onHud();
    hub.report("hub");
    hub.slot.hear({ world: "hub", kind: "roll", roll: ready });
    expect(hub.built).toEqual([]);
  });

  it("should draw nothing with no world reported", () => {
    const { slot, built } = onHud();
    slot.hear(from("run", BAR));
    slot.hear(from("hub", PROGRESS));
    expect(built).toEqual([]);
  });

  // FS-TQZ5J § Change: Batch 6, R137: a message names the world it came from; one from a world whose
  // pieces no longer stand (sent late, after its leave) draws nothing on the next world's
  it("should draw nothing for a late message from a world that has left", () => {
    const { slot, built, report, leave } = onHud();
    report("run");
    leave("run");
    report("hub");
    slot.hear(from("run", PROGRESS));
    slot.hear(from("run", BAR));
    expect(built).toEqual([]);
    slot.hear(from("hub", PROGRESS));
    expect(built).toHaveLength(1);
  });

  it("should take every piece down as its world leaves, and build anew for the next (R67)", () => {
    const { slot, built, report, leave, standing } = onHud();
    report("run");
    slot.hear(from("run", BAR));
    slot.hear(from("run", BARS));
    slot.hear(from("run", PROGRESS));
    expect(standing()).toHaveLength(3);
    leave("run");
    expect(standing()).toEqual([]);
    slot.hear(from("run", PROGRESS));
    expect(built).toHaveLength(3);
    report("run");
    slot.hear(from("run", PROGRESS));
    expect(standing()).toHaveLength(1);
    expect(built).toHaveLength(4);
  });

  it("should take the old world's pieces down on another world's report, with no leave between", () => {
    const { slot, report, standing } = onHud();
    report("hub");
    slot.hear(from("hub", PROGRESS));
    report("run");
    expect(standing()).toEqual([]);
  });

  it("should keep its pieces when the same world reports again (a changed report)", () => {
    const { slot, bridge, report, standing } = onHud();
    const run = report("run");
    slot.hear(from("run", BAR));
    bridge.changed();
    slot.world(run);
    expect(standing()).toHaveLength(1);
  });

  it("should send each standing piece back to its anchor on a new view, and take them all down with the scene", () => {
    const { slot, built, report, standing } = onHud();
    report("run");
    slot.hear(from("run", BAR));
    slot.hear(from("run", BARS));
    slot.relayout();
    expect(built.map((b) => b.relayouts)).toEqual([1, 1]);
    slot.destroy();
    expect(standing()).toEqual([]);
  });
});

// FS-Q18Q3 §B R12, §L R43: the level bar and the ability bar both stand in the slot, so the slot tells the
// level bar where the ability bar's top stands while it is up, and nothing crosses the bridge for it
describe("the level-up cue over the ability bar (FS-Q18Q3 R12, R43)", () => {
  const cue = (built: Built[]) => built.find((b) => b.kind === "progress")?.cueOver;

  it("should tell the level bar the ability bar's top while the bar is up, and none once it comes down", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear(from("run", PROGRESS));
    expect(cue(built)).toBeNull();
    slot.hear(from("run", BAR));
    expect(cue(built)).toBe(BAR_TOP);
    slot.hear({ world: "run", kind: "bar", bar: null });
    expect(cue(built)).toBeNull();
  });

  it("should tell a level bar built after the ability bar where it stands", () => {
    const { slot, built, report } = onHud();
    report("field");
    slot.hear(from("field", BAR));
    slot.hear(from("field", PROGRESS));
    expect(cue(built)).toBe(BAR_TOP);
  });

  it("should tell the level bar none in the hub, where no ability bar stands", () => {
    const { slot, built, report } = onHud();
    report("hub");
    slot.hear(from("hub", PROGRESS));
    slot.hear(from("hub", BAR));
    expect(built.map((b) => b.kind)).toEqual(["progress"]);
    expect(cue(built)).toBeNull();
  });

  it("should tell it again on a new view", () => {
    const { slot, built, report } = onHud();
    report("run");
    slot.hear(from("run", PROGRESS));
    slot.hear(from("run", BAR));
    built.find((b) => b.kind === "progress")!.cueOver = undefined;
    slot.relayout();
    expect(cue(built)).toBe(BAR_TOP);
  });
});

describe("the UI bridge's HUD (FS-TQZ5J § Change: Batch 5, R68)", () => {
  it("should tell the UI scene each HUD message as the world says it, as plain data", () => {
    const bridge = new GameUiBridge();
    const told: HudMessage[] = [];
    const stop = bridge.onScreen({ hud: (message) => void told.push(message) });
    bridge.hud(from("run", BAR));
    stop();
    bridge.hud(from("run", BARS));
    expect(told).toEqual([from("run", BAR)]);
    expect(JSON.parse(JSON.stringify(told))).toEqual(told);
  });
});

describe("the HUD slot's wiring, shared (FS-TQZ5J § Change: Batch 6, R138)", () => {
  it("should keep no test-only accessor of its pieces: what is built is the builder's to read", () => {
    expect("piece" in UiHudSlot.prototype).toBe(false);
  });

});
