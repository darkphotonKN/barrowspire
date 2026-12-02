import { describe, expect, it, vi } from "vitest";
import type { ContainerKind, ItemState } from "@/types/gameState";
import {
  GameUiBridge,
  NO_FACTS,
  type UiRequest,
  type UiState,
  type World,
  type WorldBlockers,
  type WorldFacts,
  type WorldReport,
} from "./uiBridge";
import {
  UiGearSlot,
  equipmentPiece,
  hubGearPiece,
  type ContainerPiece,
  type EquipmentSource,
  type GearPiece,
  type GearWiring,
  type HubGearSource,
} from "./uiSceneGear";
import { UiDestroyConfirm, type DestroyConfirmSpec } from "./uiSceneDestroy";

// FS-TQZ5J § Change: Phase 3 (I-TQZ5J-14): the gear overlay and the container view are the UI scene's,
// built for each world reported and taken down as it leaves (R50); fed the world's data (R52); their open
// state the UI's (R53, R55); their sends and a take requests (R54); their keys moved with them (R56); and
// the run's end clears them (R58).

/** A world as it reports itself: its blockers and facts as they are now, and what it was asked and heard. */
function aWorld(world: World, start: Partial<WorldBlockers> = {}) {
  const blockers: { -readonly [K in keyof WorldBlockers]: WorldBlockers[K] } = { dialogue: false, ...start };
  const facts: { -readonly [K in keyof WorldFacts]: WorldFacts[K] } = { ...NO_FACTS };
  const asked: UiRequest[] = [];
  const heard: UiState[] = [];
  const report: WorldReport = {
    world,
    windows: () => ({ letter: false }),
    blockers: () => ({ ...blockers }),
    facts: () => ({ ...facts }),
    heardUi: (ui) => void heard.push(ui),
    answer: (request) => void asked.push(request),
  };
  return { report, blockers, facts, asked, heard };
}

const sword = { entity_id: "sword-1", name: "Sword" } as ItemState;

/** A gear piece as the slot keeps it, recording what it was handed. */
interface BuiltGear extends GearPiece {
  world: World;
  inventory: boolean;
  character: boolean;
  stash: boolean;
  forge: boolean;
  room: boolean;
  log: string[];
  released: boolean;
}

/** A container view as the slot keeps it. */
interface BuiltContainer extends ContainerPiece {
  open_: string | undefined;
  log: string[];
  destroyed: boolean;
  ground: object;
}

function onSlot() {
  const bridge = new GameUiBridge();
  const played: string[] = [];
  bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
  /** The destroy confirms drawn, each as it was asked, and whether it was taken down. */
  const confirms: { spec: DestroyConfirmSpec; down: boolean }[] = [];
  const confirm = new UiDestroyConfirm(bridge, (spec) => {
    const drawn = { spec, down: false };
    confirms.push(drawn);
    return { relayout: () => {}, destroy: () => void (drawn.down = true) };
  });
  /** What each world's overlay was told by the confirm, and what its gear's destroy was handed. */
  const overlayLog: string[] = [];
  const destroyed: string[] = [];
  const gears: BuiltGear[] = [];
  const containers: BuiltContainer[] = [];
  const wirings: GearWiring[] = [];
  const opened: string[] = [];
  const linked: string[] = [];
  /** Where the UI scene's chat shows its text field now; null while hidden. */
  const field: { at: { x: number; y: number; width: number; height: number } | null } = { at: null };
  const slot = new UiGearSlot(bridge, (world, wiring) => {
    wirings.push(wiring);
    const gear: BuiltGear = {
      world,
      inventory: false,
      character: false,
      stash: false,
      forge: false,
      room: true,
      log: [],
      released: false,
      isInventoryOpen: () => gear.inventory,
      isCharacterOpen: () => gear.character,
      stashOpen: () => gear.stash,
      forgeOpen: () => gear.forge,
      toggle: () => {
        gear.inventory = !gear.inventory;
        if (!gear.inventory) gear.stash = gear.forge = false;
        return gear.inventory;
      },
      toggleCharacter: () => {
        if (gear.stash || gear.forge) return false;
        gear.character = !gear.character;
        return gear.character;
      },
      hide: () => {
        const was = gear.inventory || gear.character;
        gear.inventory = gear.character = gear.stash = gear.forge = false;
        return was;
      },
      equipKey: () => {
        if (!gear.inventory) return false;
        gear.log.push("E");
        return true;
      },
      openStash: () => {
        if (gear.inventory) return false;
        gear.inventory = gear.stash = true;
        gear.character = false;
        return true;
      },
      openForge: () => {
        if (gear.inventory) return false;
        gear.inventory = gear.forge = true;
        gear.character = false;
        return true;
      },
      seen: (carried, character) => void gear.log.push(`seen ${JSON.stringify([carried, character])}`),
      setCharacterLevel: (level) => void gear.log.push(`level ${level}`),
      taken: (item) => void gear.log.push(`taken ${item.entity_id}`),
      roomForOne: () => gear.room,
      release: () => void (gear.released = true),
      destroy: (item) => void destroyed.push(`${world} ${item.entity_id}`),
      destroyAnswered: (item, success) => void gear.log.push(`destroyAnswered ${item} ${success}`),
    };
    gears.push(gear);
    const overlay = {
      setInert: (on: boolean) => void overlayLog.push(`${world} inert ${on}`),
      markDestroying: (id: string) => void overlayLog.push(`${world} mark ${id}`),
      clearDestroying: (id?: string) => void overlayLog.push(`${world} clear ${id}`),
    };
    if (world === "hub") return { gear, overlay };
    const container: BuiltContainer = {
      open_: undefined,
      log: [],
      destroyed: false,
      ground: {},
      get isOpen() {
        return container.open_ !== undefined;
      },
      get entityId() {
        return container.open_;
      },
      open: (id: string, kind: ContainerKind) => {
        container.open_ = id;
        container.log.push(`open ${id} ${kind}`);
      },
      close: () => {
        container.open_ = undefined;
        container.log.push("close");
      },
      closeNow: () => {
        container.open_ = undefined;
        container.log.push("closeNow");
      },
      setItems: (items, currency) =>
        void container.log.push(`items ${items.length}${currency?.gold ? ` gold ${currency.gold}` : ""}`),
      lootFirst: () => void container.log.push("F"),
      pointerMove: (x, y) => void container.log.push(`move ${x},${y}`),
      pointerDown: (x, y, primary) => (container.log.push(`down ${x},${y} ${primary}`), true),
      owns: (obj) => obj === container.ground,
      relayout: () => void container.log.push("relayout"),
      destroy: () => void (container.destroyed = true),
    };
    containers.push(container);
    return { gear, container, overlay };
  }, undefined, () => void opened.push("opened"), (item) => void linked.push(item.name), () => field.at, confirm);
  const enter = (world: World, blockers: Partial<WorldBlockers> = {}) => {
    const w = aWorld(world, blockers);
    bridge.report(w.report);
    slot.show(w.report);
    return w;
  };
  return { bridge, slot, gears, containers, wirings, enter, opened, linked, field, confirms, overlayLog, destroyed, played };
}

// FS-KBA4Q review (round 1): the overlay's tips keep clear of the chat's text field, which the UI scene knows
describe("the gear slot's place for tips to keep clear of, read from the UI scene (FS-KBA4Q)", () => {
  it.each(["hub", "field", "run"] as const)("should let the %s's gear read where the chat's text field is shown, as it is now", (world) => {
    const { enter, wirings, field } = onSlot();
    enter(world);
    expect(wirings[0].tipsAvoid()).toBeNull();
    field.at = { x: 109, y: 665, width: 232, height: 30 };
    expect(wirings[0].tipsAvoid()).toEqual({ x: 109, y: 665, width: 232, height: 30 });
  });
});

// FS-KBA4Q §A (I-KBA4Q-6): a link press on the overlay is told to the UI scene, which hands it to the chat
describe("the gear slot's link press, told to the UI scene (FS-KBA4Q R1–R3)", () => {
  const blade = { entity_id: "e-1", name: "Rusty Blade" } as ItemState;

  it.each(["hub", "field", "run"] as const)("should hand the %s's gear a link that reaches the UI scene", (world) => {
    const { enter, wirings, linked } = onSlot();
    enter(world);
    wirings[0].link(blade);
    expect(linked).toEqual(["Rusty Blade"]);
  });
});

// FS-8RZ51 R36 (I-8RZ51-7): a gear panel opening closes the passive tree, told through `opened`
describe("the gear slot's opening, told to the UI scene (FS-8RZ51 R36)", () => {
  it("should tell each gear panel opening, the stash's too, and no close or stay", () => {
    const { slot, enter, opened } = onSlot();
    enter("hub");
    slot.toggle("inventory");
    slot.toggle("character");
    slot.toggle("character");
    slot.close();
    expect(opened).toEqual(["opened", "opened"]);
    slot.hear({ kind: "openStash" });
    expect(opened).toHaveLength(3);
  });
});

describe("the UI scene's gear slot, built for each world reported (FS-TQZ5J § Change: Phase 3, R50)", () => {
  it("should build the gear in every world and a container view in a field and the run, and take them down as the world leaves", () => {
    const { bridge, slot, gears, containers, enter } = onSlot();
    enter("hub");
    expect(gears.map((g) => g.world)).toEqual(["hub"]);
    expect(containers).toEqual([]);

    bridge.left("hub");
    slot.show(null);
    enter("run");

    expect(gears[0].released).toBe(true);
    expect(gears.map((g) => g.world)).toEqual(["hub", "run"]);
    expect(containers.map((c) => c.destroyed)).toEqual([false]);
  });

  it("should keep the pieces for a report of the world they stand for, and build anew for another", () => {
    const { slot, gears, enter } = onSlot();
    const w = enter("field");
    slot.show(w.report);
    expect(gears).toHaveLength(1);
    enter("run");
    expect(gears).toHaveLength(2);
    expect(gears[0].released).toBe(true);
  });

  it("should take an open gear down silently with its world, reporting it shut", () => {
    const { bridge, slot, gears, enter } = onSlot();
    enter("hub");
    slot.toggle("inventory");
    expect(bridge.ui.inventory).toBe(true);

    slot.show(null);

    expect(gears[0].inventory).toBe(false);
    expect(bridge.ui.inventory).toBe(false);
  });

  it("should say a gear notice of a world gone nothing", () => {
    const { bridge, slot, wirings, enter } = onSlot();
    const said: string[] = [];
    bridge.onScreen({ notice: (n) => void said.push(n.text) });
    enter("hub");
    wirings[0].notice("Your bag is full.");
    slot.show(null);
    wirings[0].notice("Could not change your gear.");
    expect(said).toEqual(["Your bag is full."]);
  });

  it("should say each world's gear notice in that world's look: the town's line, the field's, the run's refused tone", () => {
    const { bridge, wirings, enter } = onSlot();
    const looks: unknown[] = [];
    bridge.onScreen({ notice: (n) => void looks.push(n.look) });
    enter("hub");
    wirings[0].notice("a");
    enter("field");
    wirings[1].notice("b");
    enter("run");
    wirings[2].notice("c");
    expect(looks.map((l) => (l as { world: string }).world)).toEqual(["hub", "field", "run"]);
    expect((looks[2] as { backing?: number }).backing).toBeTypeOf("number");
  });
});

describe("the gear's open state is the UI scene's (FS-TQZ5J § Change: Phase 3, R53, R55)", () => {
  it("should toggle the inventory and the character panel, reporting the UI's state to the world each time", () => {
    const { bridge, slot, enter } = onSlot();
    const w = enter("field");

    slot.toggle("inventory");
    slot.toggle("character");

    expect(bridge.ui).toMatchObject({ inventory: true, character: true, stash: false });
    expect(w.heard.at(-1)).toMatchObject({ inventory: true, character: true });
    expect(slot.isOpen()).toBe(true);
    slot.close();
    expect(bridge.ui).toMatchObject({ inventory: false, character: false });
    expect(slot.isOpen()).toBe(false);
  });

  it("should refuse a toggle while the menu slot is filled or the world turns the gear away, the press changing nothing", () => {
    const { bridge, slot, gears, enter } = onSlot();
    const w = enter("hub", { gear: true });
    slot.toggle("inventory");
    expect(gears[0].inventory).toBe(false);

    w.blockers.gear = false;
    bridge.reportUi({ menuOpen: true });
    slot.toggle("character");
    expect(gears[0].character).toBe(false);

    bridge.reportUi({ menuOpen: false });
    slot.toggle("inventory");
    expect(gears[0].inventory).toBe(true);
  });

  it("should ask the world to close its letter panel as a panel opens, and not as one closes (FS-3EBCA R16)", () => {
    const { slot, enter } = onSlot();
    const w = enter("hub");
    slot.toggle("inventory");
    slot.toggle("inventory");
    slot.toggle("character");
    expect(w.asked).toEqual([
      { kind: "close", window: "letter" },
      { kind: "close", window: "letter" },
    ]);
  });

  it("should open the stash on the town's word, reporting it, and close the gear on the world's word", () => {
    const { bridge, slot, enter } = onSlot();
    enter("hub");
    slot.hear({ kind: "openStash" });
    expect(bridge.ui).toMatchObject({ inventory: true, stash: true });
    slot.hear({ kind: "close" });
    expect(bridge.ui).toMatchObject({ inventory: false, stash: false });
  });

  // the owner, 2026-11-14 (「按倉庫就顯示倉庫的聲音」; FS-WDM0X S2 as amended): the chest's lid is the E's one
  // sound, asked of the UI scene's player inside the town's act; a refused open asks for nothing
  it("should ask for stash_open as the stash opens on the town's word, and nothing as it refuses", () => {
    const { bridge, slot, enter, gears } = onSlot();
    const played: string[] = [];
    bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
    enter("hub");
    slot.hear({ kind: "openStash" });
    expect(played).toEqual(["stash_open"]);
    expect(gears[0].stash).toBe(true);
    slot.hear({ kind: "openStash" });
    expect(played).toEqual(["stash_open"]);
  });

  // FS-HRH2J § Change: Sort by type, S6 (I-HRH2J-6): the sort button's turn plays the interface's own
  // toggle sounds on the UI scene's player, as the ESC menu's toggles do
  it("should play menu_toggle_on as the sort button turns sorting on, and menu_toggle_off as it turns it off", () => {
    const { enter, wirings, played } = onSlot();
    enter("hub");
    wirings[0].sortToggled(true);
    wirings[0].sortToggled(false);
    expect(played).toEqual(["menu_toggle_on", "menu_toggle_off"]);
  });

  // FS-3R0CV R3–R4 (I-3R0CV-1): the Smith's card opens the forge; the pick's own sound is the press's
  // one sound, so the open asks for none
  it("should open the forge on the town's word, reporting it and asking for no sound, and close it on the world's word", () => {
    const { bridge, slot, enter, gears } = onSlot();
    const played: string[] = [];
    bridge.lendSounds({ act: (run) => run(), play: (effect) => void played.push(effect) });
    enter("hub");
    slot.hear({ kind: "openForge" });
    expect(gears[0].forge).toBe(true);
    expect(bridge.ui).toMatchObject({ inventory: true, forge: true, stash: false });
    // refused while open: an open inventory keeps its mode
    slot.hear({ kind: "openForge" });
    expect(played).toEqual([]);
    slot.hear({ kind: "close" });
    expect(bridge.ui).toMatchObject({ inventory: false, forge: false });
  });

  it("should report a close the overlay made on its own (its ×), through the wrapper it was handed", () => {
    const { bridge, gears, wirings, enter } = onSlot();
    enter("run");
    wirings[0].wrapper.act(() => void (gears[0].inventory = true));
    expect(bridge.ui.inventory).toBe(true);
    wirings[0].wrapper.act(() => void (gears[0].inventory = false));
    expect(bridge.ui.inventory).toBe(false);
  });
});

describe("the gear's data from the world (FS-TQZ5J § Change: Phase 3, R52)", () => {
  it("should hand the gear each state tick, the level and an item taken", () => {
    const { slot, gears, enter } = onSlot();
    enter("run");
    const me = { level: 4, inventory: [sword] } as never;
    slot.hear({ kind: "seen", carried: me, character: me });
    slot.hear({ kind: "level", level: 4 });
    slot.hear({ kind: "taken", item: sword });
    expect(gears[0].log).toEqual([`seen ${JSON.stringify([me, me])}`, "level 4", "taken sword-1"]);
    expect(slot.level()).toBe(4);
  });

  it("should hand nothing to a gear with no world reported", () => {
    const { slot } = onSlot();
    expect(() => slot.hear({ kind: "close" })).not.toThrow();
    expect(() => slot.hearContainer({ kind: "close" })).not.toThrow();
  });
});

describe("the gear's sends and a take are requests (FS-TQZ5J § Change: Phase 3, R54)", () => {
  it("should ask the world to equip and unequip by the item's entity id", () => {
    const { wirings, enter } = onSlot();
    const w = enter("field");
    wirings[0].send("equip", "sword-1");
    wirings[0].send("unequip", "helm-1");
    expect(w.asked).toEqual([
      { kind: "equip", item: "sword-1" },
      { kind: "unequip", item: "helm-1" },
    ]);
  });

  // FS-9JV5K §F R24 (I-9JV5K-5)
  it("should ask the world to drink a bag item by its entity id", () => {
    const { wirings, enter } = onSlot();
    const w = enter("run");
    wirings[0].drink("antidote-1");
    expect(w.asked).toEqual([{ kind: "drink", item: "antidote-1" }]);
  });

  // FS-DQ0VV §E R31 (I-DQ0VV-6): the run's and a field's destroy is world play, asked as equip is
  it.each(["run", "field"] as const)("should ask the %s to destroy a bag item by its entity id", (world) => {
    const { wirings, enter } = onSlot();
    const w = enter(world);
    wirings[0].destroy("sword-1");
    expect(w.asked).toEqual([{ kind: "destroy", item: "sword-1" }]);
  });

  it("should ask the world to take an item from the container", () => {
    const { wirings, enter } = onSlot();
    const w = enter("run");
    wirings[0].take(sword);
    expect(w.asked).toEqual([{ kind: "take", item: sword }]);
  });

  // FS-T60CR §F R29a
  it("should ask the world to take a part of a container's held currency", () => {
    const { wirings, enter } = onSlot();
    const w = enter("run");
    wirings[0].takeCurrency("pile-1", "gem");
    expect(w.asked).toEqual([{ kind: "takeCurrency", entityId: "pile-1", part: "gem" }]);
  });
});

describe("the container view's state and data (FS-TQZ5J § Change: Phase 3, R52, R53)", () => {
  it("should open, fill and close it on the world's word, reporting the container it is open for", () => {
    const { bridge, slot, containers, enter } = onSlot();
    const w = enter("run");
    slot.hearContainer({ kind: "open", entityId: "chest-1", container: "chest" });
    expect(bridge.ui.container).toBe("chest-1");
    slot.hearContainer({ kind: "items", items: [sword] });
    // the currency it still holds rides with its items (FS-T60CR §F R29a)
    slot.hearContainer({ kind: "items", items: [], currency: { gold: 14 } });
    slot.hearContainer({ kind: "close" });
    expect(bridge.ui.container).toBeUndefined();
    slot.hearContainer({ kind: "open", entityId: "pile-2", container: "drop_pile" });
    slot.hearContainer({ kind: "close", now: true });
    expect(containers[0].log).toEqual(["open chest-1 chest", "items 1", "items 0 gold 14", "close", "open pile-2 drop_pile", "closeNow"]);
    expect(w.heard.map((u) => u.container)).toEqual(["chest-1", undefined, "pile-2", undefined]);
  });

  it("should hand the container view the pointer unless another UI piece is over it, and a press only on its own ground", () => {
    const { slot, containers, enter } = onSlot();
    enter("field");
    const c = containers[0];
    const other = {};
    slot.pointerMove(10, 20, []);
    slot.pointerMove(11, 21, [c.ground]);
    slot.pointerMove(12, 22, [other]);
    expect(slot.pointerDown(13, 23, true, [c.ground])).toBe(true);
    expect(slot.pointerDown(14, 24, true, [other])).toBe(false);
    expect(slot.pointerDown(15, 25, true, [])).toBe(false);
    expect(c.log).toEqual(["move 10,20", "move 11,21", "move -1,-1", "down 13,23 true"]);
  });
});

describe("the gear's and the container's keys (FS-TQZ5J § Change: Phase 3, R56)", () => {
  it("should toggle on I and C, refused under the menu and after the run's end", () => {
    const { bridge, slot, gears, enter } = onSlot();
    const w = enter("run");
    slot.key("inventory");
    slot.key("character");
    expect([gears[0].inventory, gears[0].character]).toEqual([true, true]);
    slot.key("inventory");
    bridge.reportUi({ menuOpen: true });
    slot.key("inventory");
    expect(gears[0].inventory).toBe(false);
    bridge.reportUi({ menuOpen: false });
    w.facts.ended = true;
    slot.key("inventory");
    expect(gears[0].inventory).toBe(false);
    // the corner icons still work after the end (FS-WDM0X: the run's icons)
    slot.toggle("inventory");
    expect(gears[0].inventory).toBe(true);
  });

  it("should close the gear on Q, and in the run the container view after it, one step a press; in a field the gear only", () => {
    const { slot, gears, containers, enter } = onSlot();
    enter("run");
    slot.toggle("inventory");
    slot.hearContainer({ kind: "open", entityId: "chest-1", container: "chest" });
    slot.key("close");
    expect(gears[0].inventory).toBe(false);
    expect(containers[0].isOpen).toBe(true);
    slot.key("close");
    expect(containers[0].isOpen).toBe(false);

    enter("field");
    slot.hearContainer({ kind: "open", entityId: "pile-1", container: "drop_pile" });
    slot.key("close");
    expect(containers[1].isOpen).toBe(true);
  });

  it("should give E to the open inventory alone, and F to the container view, not under the menu", () => {
    const { bridge, slot, gears, containers, enter } = onSlot();
    enter("field");
    slot.key("equip");
    expect(gears[0].log).toEqual([]);
    slot.toggle("inventory");
    slot.key("equip");
    slot.key("take");
    bridge.reportUi({ menuOpen: true });
    slot.key("equip");
    slot.key("take");
    expect(gears[0].log).toEqual(["E"]);
    expect(containers[0].log).toEqual(["F"]);
  });
});

describe("the run's end clears the moved windows (FS-TQZ5J § Change: Phase 3, R58)", () => {
  it("should close the gear and the container view, reporting them shut", () => {
    const { bridge, slot, gears, containers, enter } = onSlot();
    enter("run");
    slot.toggle("character");
    slot.hearContainer({ kind: "open", entityId: "chest-1", container: "chest" });

    slot.endPopped();

    expect(gears[0].character).toBe(false);
    expect(containers[0].isOpen).toBe(false);
    expect(bridge.ui).toMatchObject({ character: false, container: undefined });
  });
});

// FS-DQ0VV §C (I-DQ0VV-4): the destroy confirm, asked as the overlay hands on an item dropped on the trash
describe("the gear slot's destroy confirm (FS-DQ0VV R16–R25)", () => {
  const hurt = (current: number) => ({ kind: "seen", character: { current_health: current, max_health: 100 } }) as never;

  /** `world` entered, its inventory open and `sword` dropped on the trash. */
  function asked(world: World) {
    const t = onSlot();
    const w = t.enter(world);
    t.slot.toggle("inventory");
    t.slot.hear(hurt(80));
    t.wirings.at(-1)!.askDestroy(sword);
    return { ...t, w };
  }

  it.each(["hub", "field", "run"] as const)("should open the confirm in the %s over its overlay, reporting it, and hand Destroy to its gear's destroy", (world) => {
    const t = asked(world);
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].spec.item).toBe(sword);
    expect(t.bridge.ui.destroyConfirm).toBe(true);
    expect(t.overlayLog).toEqual([`${world} mark sword-1`, `${world} inert true`]);
    t.confirms[0].spec.destroy();
    expect(t.destroyed).toEqual([`${world} sword-1`]);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.played).toEqual(["dialog_open", "dialog_confirm_heavy"]);
  });

  it("should refuse every gear key and toggle while it is open, the bag staying open", () => {
    const t = asked("run");
    for (const key of ["inventory", "character", "close", "equip", "take"] as const) t.slot.key(key);
    t.slot.toggle("inventory");
    t.slot.toggle("character");
    expect(t.gears[0]).toMatchObject({ inventory: true, character: false, log: expect.not.arrayContaining(["E"]) });
    expect(t.containers[0].log).toEqual([]);
    expect(t.confirms[0].down).toBe(false);
  });

  it.each(["run", "field"] as const)("should close as Keep, silently, on a state in the %s that cost the player health", (world) => {
    const t = asked(world);
    t.slot.hear(hurt(70));
    expect(t.confirms[0].down).toBe(true);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.destroyed).toEqual([]);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should close as Keep, silently, on a state whose bag no longer holds the item", () => {
    const t = asked("run");
    t.slot.hear({ kind: "seen", carried: { inventory: [] } });
    expect(t.confirms[0].down).toBe(true);
    expect(t.played).toEqual(["dialog_open"]);
  });

  // FS-DQ0VV Edge States "Destroy pressed on a pending pickup" (review nit): the bag as drawn is the
  // judge, so a just-taken item the server has not reported yet keeps the confirm open
  it("should stay open on a state without the item while the bag still draws it as a pending take", () => {
    const t = asked("run");
    t.gears[0].shownBag = () => [sword];
    t.slot.hear({ kind: "seen", carried: { inventory: [] } });
    expect(t.confirms[0].down).toBe(false);
    t.gears[0].shownBag = () => [];
    t.slot.hear({ kind: "seen", carried: { inventory: [] } });
    expect(t.confirms[0].down).toBe(true);
  });

  it("should not judge the bag on a state that carries none", () => {
    const t = asked("run");
    t.gears[0].shownBag = () => [];
    t.slot.hear({ kind: "seen", character: undefined });
    expect(t.confirms[0].down).toBe(false);
  });

  it.each<[string, (t: ReturnType<typeof asked>) => void]>([
    ["its world leaving", (t) => t.slot.show(null)],
    ["another world reported", (t) => t.enter("hub")],
    ["the run's end", (t) => t.slot.endPopped()],
    ["the world closing the gear", (t) => t.slot.hear({ kind: "close" })],
  ])("should close as Keep, silently, on %s", (_what, leave) => {
    const t = asked("run");
    leave(t);
    expect(t.confirms[0].down).toBe(true);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.destroyed).toEqual([]);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should judge no hit against the health of a world left", () => {
    const t = asked("run");
    t.confirms[0].spec.keep();
    t.enter("field");
    t.slot.toggle("inventory");
    t.wirings.at(-1)!.askDestroy(sword);
    t.slot.hear(hurt(20));
    expect(t.confirms[1].down).toBe(false);
  });

  // FS-DQ0VV §D (I-DQ0VV-5): a town REST load is the hub's state; one without the item closes the confirm
  it("should close as Keep, silently, when a town load no longer holds the item", () => {
    const t = asked("hub");
    t.wirings.at(-1)!.bagLoaded([sword]);
    expect(t.confirms[0].down).toBe(false);
    t.wirings.at(-1)!.bagLoaded([]);
    expect(t.confirms[0].down).toBe(true);
    expect(t.bridge.ui.destroyConfirm).toBe(false);
    expect(t.overlayLog.at(-1)).toBe("hub clear sword-1");
    expect(t.destroyed).toEqual([]);
    expect(t.played).toEqual(["dialog_open"]);
  });

  it("should hear no load of a world left", () => {
    const t = asked("hub");
    const old = t.wirings.at(-1)!;
    t.confirms[0].spec.keep();
    t.enter("run");
    t.slot.toggle("inventory");
    t.wirings.at(-1)!.askDestroy(sword);
    old.bagLoaded([]);
    expect(t.confirms[1].down).toBe(false);
  });

  // FS-DQ0VV §E R31 (I-DQ0VV-6)
  it("should hand the world's destroy_item answer to the gear standing", () => {
    const t = onSlot();
    t.enter("run");
    t.slot.hear({ kind: "destroyAnswered", item: "sword-1", success: false });
    t.slot.hear({ kind: "destroyAnswered", item: "shield-1", success: true });
    expect(t.gears[0].log).toEqual(["destroyAnswered sword-1 false", "destroyAnswered shield-1 true"]);
  });

  it("should draw every item pending its destroy as before at the run's end", () => {
    const t = asked("run");
    t.confirms[0].spec.destroy();
    t.overlayLog.length = 0;
    t.slot.endPopped();
    expect(t.overlayLog).toContain("run clear undefined");
  });

  it("should open no confirm while the menu slot is filled", () => {
    const t = onSlot();
    t.enter("run");
    t.bridge.reportUi({ menuOpen: true });
    t.wirings.at(-1)!.askDestroy(sword);
    expect(t.confirms).toHaveLength(0);
  });
});

// FS-DQ0VV §D (I-DQ0VV-5): the town's gear piece hands the confirm's Destroy to HubGear's REST delete
describe("the town's gear piece (FS-DQ0VV R22, R29)", () => {
  it("should hand Destroy to the hub gear's destroy", () => {
    const destroy = vi.fn();
    const piece = hubGearPiece({ destroy } as unknown as HubGearSource);
    piece.destroy?.(sword);
    expect(destroy).toHaveBeenCalledWith(sword);
  });
});

// FS-DQ0VV §E R31 (I-DQ0VV-6): a field's and the run's gear piece hands Destroy and its answer to EquipmentHud
describe("a field's and the run's gear piece (FS-DQ0VV R22, R31)", () => {
  it("should hand Destroy and the world's answer to the equipment HUD", () => {
    const destroy = vi.fn();
    const destroyAnswered = vi.fn();
    const piece = equipmentPiece({ destroy, destroyAnswered } as unknown as EquipmentSource);
    piece.destroy?.(sword);
    piece.destroyAnswered?.("sword-1", false);
    expect(destroy).toHaveBeenCalledWith(sword);
    expect(destroyAnswered).toHaveBeenCalledWith("sword-1", false);
  });

  it("should show the bag as the equipment HUD draws it, pending takes included", () => {
    const piece = equipmentPiece({ inventory: [sword] } as unknown as EquipmentSource);
    expect(piece.shownBag?.()).toEqual([sword]);
  });
});
