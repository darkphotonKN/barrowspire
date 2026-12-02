import { describe, expect, it } from "vitest";
import type { CornerIconSpec } from "./HudCorner";
import type { CornerIcon } from "./hudCornerLayout";
import { UiCornerRow, type CornerRow } from "./uiSceneCorner";
import { NO_FACTS, type UiRequest, type World, type WorldReport, type WorldWindows } from "./uiBridge";
import { heardInterfaceSounds } from "./uiSceneSounds.standin";

// FS-TQZ5J §C R13–R15 (I-TQZ5J-3, I-TQZ5J-4): the corner row is the UI scene's, built from the world's
// report and rebuilt as the world changes; its Inventory and Character the UI scene's own gear overlay
// (§ Change: Phase 3, R55), its Party its party panel, its Menu its menu slot, each inside the UI scene's
// act, so a press plays the rule once; the refusals read the report and the UI's state (the slot filled).

/** What the row was built with, and what was done to it since. */
interface BuiltRow {
  icons: CornerIconSpec[];
  relayouts: number;
  destroyed: boolean;
  /** The tree icon's marker as last set (FS-8RZ51 R33). */
  marked?: boolean;
}

/** A world as it reports itself: its windows and its dialogue, as they are now; what it was asked. */
function aWorld(world: World) {
  const windows: { -readonly [K in keyof WorldWindows]: boolean } = { letter: false };
  const state = { dialogue: false };
  const asked: UiRequest[] = [];
  const report: WorldReport = {
    world,
    windows: () => ({ ...windows }),
    blockers: () => ({ dialogue: state.dialogue }),
    facts: () => NO_FACTS,
    answer: (request) => void asked.push(request),
  };
  return { report, windows, state, asked };
}

/**
 * The UI scene's gear overlay as the row reaches it (§ Change: Phase 3, R55): each panel open or shut,
 * and refused while `refused` says so, as the gear slot is by the menu and `blockers().gear`.
 */
function aGear() {
  const gear = { inventory: false, character: false, refused: false, toggles: [] as string[] };
  return Object.assign(gear, {
    isInventoryOpen: () => gear.inventory,
    isCharacterOpen: () => gear.character,
    toggle: (window: "inventory" | "character") => {
      gear.toggles.push(window);
      if (!gear.refused) gear[window] = !gear[window];
    },
  });
}

/**
 * The UI scene's party panel as the row reaches it (§ Change: Phase 2: the party, R39): open or shut,
 * and refused while `refused` says so, as `PartyPanel.toggle` is by its `blocked`.
 */
function aPartyPanel() {
  const party = { open: false, refused: false, toggles: 0 };
  return Object.assign(party, {
    isOpen: () => party.open,
    toggle: () => {
      party.toggles++;
      if (!party.refused) party.open = !party.open;
    },
  });
}

/**
 * The UI scene's row on the game's bridge, with the UI scene's sounds lent, built on a recording row;
 * its Menu handed to a stand-in for the UI scene's menu slot, which fills and empties the slot as the
 * slot reports it (R10); its Party the UI scene's own party panel.
 */
/** The UI scene's passive tree as the row reaches it (FS-8RZ51 R32): open or shut, refused while `refused` says so. */
function aTree() {
  const tree = { open: false, refused: false, toggles: 0 };
  return Object.assign(tree, {
    isOpen: () => tree.open,
    toggle: () => {
      tree.toggles++;
      if (!tree.refused) tree.open = !tree.open;
    },
  });
}

function onBridge() {
  const party = aPartyPanel();
  const gear = aGear();
  const tree = aTree();
  // the UI scene's class book as the row reaches it (FS-X2CMM R36), as the tree is
  const book = aTree();
  const { bridge, heard } = heardInterfaceSounds(undefined, {
    party: () => party.isOpen(),
    inventory: () => gear.inventory,
    character: () => gear.character,
    tree: () => tree.open,
    book: () => book.open,
  });
  const built: BuiltRow[] = [];
  const menuPresses: number[] = [];
  const menu = () => {
    menuPresses.push(1);
    bridge.reportUi({ menuOpen: !bridge.ui.menuOpen });
  };
  const row = new UiCornerRow(
    bridge,
    (icons): CornerRow => {
      const b: BuiltRow = { icons, relayouts: 0, destroyed: false };
      built.push(b);
      return {
        relayout: () => void b.relayouts++,
        destroy: () => void (b.destroyed = true),
        covers: (_x, _y, icon) => icon === "menu",
        mark: (on) => void (b.marked = on),
      };
    },
    menu,
    party,
    gear,
    tree,
    book,
  );
  const live = () => built.filter((b) => !b.destroyed);
  const press = (icon: CornerIcon) => live()[0].icons.find((spec) => spec.icon === icon)!.press?.();
  return { bridge, heard, row, built, live, press, menuPresses, party, gear, tree, book };
}

const shape = (icons: CornerIconSpec[]) => icons.map(({ icon, greyed }) => (greyed ? `${icon} (greyed)` : icon));

describe("the UI scene's corner row, built from the world's report (FS-TQZ5J R13)", () => {
  it("should build the town's Menu, Inventory, Character and Party, its Mailbox slot left to the town's envelope", () => {
    const { bridge, row, live } = onBridge();
    bridge.report(aWorld("hub").report);

    row.show(bridge.world);

    expect(live()).toHaveLength(1);
    // the class book's greyed outside a run (FS-X2CMM R36)
    expect(shape(live()[0].icons)).toEqual(["menu", "inventory", "character", "party", "tree", "book (greyed)"]);
  });

  it.each([
    ["field", "book (greyed)"],
    ["run", "book"],
  ] as const)("should build the same in the %s, the book as %s, and the greyed Mailbox", (world, book) => {
    const { bridge, row, live } = onBridge();
    bridge.report(aWorld(world).report);

    row.show(bridge.world);

    expect(shape(live()[0].icons)).toEqual(["menu", "inventory", "character", "party", "tree", book, "mail (greyed)"]);
    expect(live()[0].icons.at(-1)!.press).toBeUndefined();
  });

  it("should build nothing while no world is reported", () => {
    const { row, built } = onBridge();

    row.show(null);

    expect(built).toEqual([]);
  });

  it("should take the row down as the world leaves, and build it anew for the next world: town, run, the town again", () => {
    const { bridge, row, built, live } = onBridge();
    for (const world of ["hub", "run", "hub"] as const) {
      bridge.report(aWorld(world).report);
      row.show(bridge.world);
      bridge.left(world);
      row.show(null);
    }
    expect(built).toHaveLength(3);
    expect(live()).toEqual([]);
    expect(built.map((b) => shape(b.icons).length)).toEqual([6, 7, 6]);
  });

  it("should rebuild on a report of another world, and keep the row standing on a report of the same one", () => {
    const { bridge, row, built, live } = onBridge();
    bridge.report(aWorld("field").report);
    row.show(bridge.world);
    row.show(bridge.world);
    expect(built).toHaveLength(1);

    bridge.report(aWorld("hub").report);
    row.show(bridge.world);

    expect(built).toHaveLength(2);
    expect(built[0].destroyed).toBe(true);
    expect(shape(live()[0].icons)).toHaveLength(6);
  });

  it("should relay the row out on a new view, and take it down with the UI scene", () => {
    const { bridge, row, built } = onBridge();
    bridge.report(aWorld("run").report);
    row.show(bridge.world);

    row.relayout();
    row.destroy();

    expect(built[0].relayouts).toBe(1);
    expect(built[0].destroyed).toBe(true);
  });
});

// FS-8RZ51 R32, R33 (I-8RZ51-7): the tree icon toggles the UI scene's tree inside the scene's act, and
// carries the marker set on the standing row
describe("the UI scene's corner row's tree icon (FS-8RZ51 R32, R33)", () => {
  it("should toggle the UI scene's tree inside its act, the character panel's sounds playing (R36, v1)", () => {
    const { bridge, heard, row, press, tree } = onBridge();
    bridge.report(aWorld("run").report);
    row.show(bridge.world);

    press("tree");
    expect(tree.open).toBe(true);
    expect(heard()).toEqual(["character_open"]);
    press("tree");
    expect(tree.open).toBe(false);
    expect(heard()).toEqual(["character_close"]);
  });

  // FS-DQ0VV R18 (I-DQ0VV-4): under the destroy confirm every icon, Menu too, is refused, silently
  it("should refuse every icon, Menu too, while the destroy confirm is open, and play nothing", () => {
    const { bridge, heard, row, press, tree } = onBridge();
    bridge.report(aWorld("run").report);
    row.show(bridge.world);
    bridge.reportUi({ destroyConfirm: true });
    for (const icon of ["menu", "inventory", "character", "party", "tree", "book", "mail"] as const) press(icon);
    expect(tree.toggles).toBe(0);
    expect(heard()).toEqual([]);
    expect(bridge.ui).toMatchObject({ menuOpen: false, destroyConfirm: true });
  });

  it("should refuse the tree icon while the menu slot is filled, and play the refusal for a toggle that changes nothing", () => {
    const { bridge, heard, row, press, tree } = onBridge();
    bridge.report(aWorld("hub").report);
    row.show(bridge.world);
    bridge.reportUi({ menuOpen: true });

    press("tree");
    expect(tree.toggles).toBe(0);
    expect(heard()).toEqual(["menu_error"]);

    bridge.reportUi({ menuOpen: false });
    tree.refused = true;
    press("tree");
    expect(heard()).toEqual(["menu_error"]);
  });

  it("should set the marker on the standing row without rebuilding it, and on each row built after", () => {
    const { bridge, row, built } = onBridge();
    bridge.report(aWorld("hub").report);
    row.show(bridge.world);

    row.mark(true);
    expect(built).toHaveLength(1);
    expect(built[0].marked).toBe(true);
    bridge.left("hub");
    row.show(null);
    bridge.report(aWorld("run").report);
    row.show(bridge.world);
    expect(built[1].marked).toBe(true);
    row.mark(false);
    expect(built[1].marked).toBe(false);
  });
});

// FS-X2CMM R36 (I-X2CMM-10): the book icon toggles the UI scene's class book inside the scene's act, in a
// run; greyed elsewhere, where its press plays the refusal alone
describe("the UI scene's corner row's book icon (FS-X2CMM R36)", () => {
  it("should toggle the UI scene's book inside its act in a run, the character panel's sounds playing (v1)", () => {
    const { bridge, heard, row, press, book } = onBridge();
    bridge.report(aWorld("run").report);
    row.show(bridge.world);

    press("book");
    expect(book.open).toBe(true);
    expect(heard()).toEqual(["character_open"]);
    press("book");
    expect(book.open).toBe(false);
    expect(heard()).toEqual(["character_close"]);
  });

  it.each(["hub", "field"] as const)("should grey the book in the %s: no press, no hover, its refusal's menu_error alone", (world) => {
    const { bridge, heard, row, live, book } = onBridge();
    bridge.report(aWorld(world).report);
    row.show(bridge.world);
    const spec = live()[0].icons.find((s) => s.icon === "book")!;

    expect(spec.greyed).toBe(true);
    expect(spec.press).toBeUndefined();
    expect(spec.hovered).toBeUndefined();
    spec.refused?.();
    expect(heard()).toEqual(["menu_error"]);
    expect(book.toggles).toBe(0);
  });

  it("should refuse the book icon while the menu slot is filled, and play the refusal for a toggle that changes nothing", () => {
    const { bridge, heard, row, press, book } = onBridge();
    bridge.report(aWorld("run").report);
    row.show(bridge.world);
    bridge.reportUi({ menuOpen: true });

    press("book");
    expect(book.toggles).toBe(0);
    expect(heard()).toEqual(["menu_error"]);

    bridge.reportUi({ menuOpen: false });
    book.refused = true;
    press("book");
    expect(heard()).toEqual(["menu_error"]);
  });
});

describe("the UI scene's corner row's presses (FS-TQZ5J R11, R14, R22)", () => {
  it("should hand Menu to the UI scene's menu slot, asking the world nothing (R14, R16)", () => {
    const { bridge, row, press, menuPresses } = onBridge();
    const world = aWorld("field");
    bridge.report(world.report);
    row.show(bridge.world);

    press("menu");

    expect(menuPresses).toHaveLength(1);
    expect(world.asked).toEqual([]);
  });

  it("should play the slot's own sound for Menu, inside the UI scene's act (R22; FS-WDM0X S3)", () => {
    const { bridge, heard, row, press } = onBridge();
    bridge.report(aWorld("hub").report);
    row.show(bridge.world);

    press("menu");
    expect(heard()).toEqual(["settings_open"]);
    press("menu");
    expect(heard()).toEqual(["settings_close"]);
  });

  it("should say whether a point lies on Menu's plate, for the open menu's blocker (FS-3EBCA R18)", () => {
    const { bridge, row } = onBridge();
    expect(row.covers(1, 1, "menu")).toBe(false);
    bridge.report(aWorld("run").report);
    row.show(bridge.world);

    expect(row.covers(1, 1, "menu")).toBe(true);
    expect(row.covers(1, 1, "party")).toBe(false);
  });

  it("should toggle the UI scene's own party panel on Party, asking the world nothing (§ Change: Phase 2: the party, R39)", () => {
    const { bridge, row, press, party } = onBridge();
    const world = aWorld("field");
    bridge.report(world.report);
    row.show(bridge.world);

    press("party");
    expect(party.open).toBe(true);
    press("party");

    expect(party.open).toBe(false);
    expect(world.asked).toEqual([]);
  });

  it.each(["inventory", "character"] as const)(
    "should toggle the UI scene's own gear overlay on %s, asking the world nothing (§ Change: Phase 3, R55)",
    (icon) => {
      const { bridge, row, press, gear } = onBridge();
      const world = aWorld("field");
      bridge.report(world.report);
      row.show(bridge.world);

      press(icon);

      expect(gear.toggles).toEqual([icon]);
      expect(gear[icon]).toBe(true);
      expect(world.asked).toEqual([]);
    },
  );

  it("should send each press inside the UI scene's act: one sound for the press, the world's answer joined to it", () => {
    const { bridge, heard, row, press } = onBridge();
    const world = aWorld("hub");
    bridge.report(world.report);
    row.show(bridge.world);

    press("inventory");
    expect(heard()).toEqual(["inventory_open"]);
    press("party");
    expect(heard()).toEqual(["party_open"]);
    press("inventory");
    expect(heard()).toEqual(["inventory_close"]);
  });

  it("should refuse Party while the world reports a dialogue open, and still hand Inventory to the gear and Menu on (R14)", () => {
    const { bridge, row, press, menuPresses, party, gear } = onBridge();
    const world = aWorld("hub");
    bridge.report(world.report);
    row.show(bridge.world);
    world.state.dialogue = true;

    press("party");
    press("inventory");
    press("menu");

    expect(party.toggles).toBe(0);
    expect(gear.toggles).toEqual(["inventory"]);
    expect(menuPresses).toHaveLength(1);
  });
});

// While the UI scene's menu slot is filled, every window icon is refused and only Menu answers
// (FS-3EBCA R18: 「menu開啟時其他都不能按」): the slot's blocker, in the same scene and over the row,
// takes their hovers and presses. Under the town's dialogue the card, in the same scene since
// I-TQZ5J-7, stands over the row at the popup band and takes its rows' presses by depth, so the row
// holds nothing for it either (FS-TQZ5J A2 R32): what answers under it is what the town refuses (R14).
describe("the UI scene's corner row where the UI's menu or the world keeps the screen (FS-3EBCA R18; FS-TQZ5J R14, A2 R32)", () => {
  it("should send nothing on Inventory, Character or Party while the UI's menu slot is filled, and still hand on Menu", () => {
    const { bridge, row, press, menuPresses, party, gear } = onBridge();
    const world = aWorld("run");
    bridge.report(world.report);
    row.show(bridge.world);
    bridge.reportUi({ menuOpen: true });

    for (const icon of ["inventory", "character", "party"] as const) press(icon);
    press("menu");

    expect(world.asked).toEqual([]);
    expect(gear.toggles).toEqual([]);
    expect(party.toggles).toBe(0);
    expect(menuPresses).toHaveLength(1);
    expect(bridge.ui.menuOpen).toBe(false);
  });

  it("should hold no icon under the town's dialogue: Inventory and Character handed to the gear, Party refused, Menu handed on (A2 R32)", () => {
    const { bridge, row, press, menuPresses, gear } = onBridge();
    const world = aWorld("hub");
    bridge.report(world.report);
    row.show(bridge.world);
    world.state.dialogue = true;

    press("inventory");
    press("character");
    press("party");
    press("menu");

    expect(gear.toggles).toEqual(["inventory", "character"]);
    expect(menuPresses).toHaveLength(1);
    expect("sync" in row).toBe(false);
  });
});

describe("the corner row's hover and refusal sounds (FS-WDM0X § Change: Menu, dialog and notice sounds, M5, M10)", () => {
  /** The world reported and the row built for it, its windows answered as the world answers them. */
  function standing(world: World) {
    const t = onBridge();
    const w = aWorld(world);
    t.bridge.report(w.report);
    t.row.show(t.bridge.world);
    const spec = (icon: CornerIcon) => t.live()[0].icons.find((s) => s.icon === icon)!;
    return { ...t, w, spec };
  }

  it("should play menu_hover for a hover on Menu, Inventory, Character and Party, in each world", () => {
    for (const world of ["hub", "field", "run"] as const) {
      const t = standing(world);
      for (const icon of ["menu", "inventory", "character", "party"] as const) t.spec(icon).hovered?.();
      expect(t.heard()).toEqual(["menu_hover", "menu_hover", "menu_hover", "menu_hover"]);
    }
  });

  it("should give the greyed Mailbox no hover, and play menu_error for its press, outside the town", () => {
    const t = standing("field");
    const mail = t.spec("mail");

    expect(mail.hovered).toBeUndefined();
    mail.refused?.();

    expect(t.heard()).toEqual(["menu_error"]);
  });

  it("should play menu_error for Party under the town's dialogue, and Inventory's own open", () => {
    const t = standing("hub");
    t.w.state.dialogue = true;

    t.press("party");
    t.press("inventory");

    expect(t.heard()).toEqual(["menu_error", "inventory_open"]);
  });

  it("should play menu_error for a window icon turned away: its press changed no window", () => {
    const t = standing("run");
    // the gear refused (the town's dialogue would, § Change: Phase 3, R55), and Party with a chest open
    // (the panel's refusal reads it, § Change: Phase 2: the party, R38)
    t.gear.refused = true;
    t.party.refused = true;

    t.press("inventory");
    t.press("party");

    expect(t.gear.toggles).toEqual(["inventory"]);
    expect(t.party.toggles).toBe(1);
    expect(t.heard()).toEqual(["menu_error", "menu_error"]);
  });

  it("should play one sound for a press that changes a window, never menu_error beside it", () => {
    const t = standing("field");

    t.press("character");
    t.press("character");

    expect(t.heard()).toEqual(["character_open", "character_close"]);
  });
});
