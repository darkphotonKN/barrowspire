import { afterEach, describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { EventEmitter } from "eventemitter3";
import type { EquippedItems, ItemState } from "@/types/gameState";
import type { WorldType } from "@/assets/types/client";
import {
  IN_RUN_NOTE,
  LISTED_NOTE,
  SETTLING_NOTE,
  UNSAFE_FIND_NOTE,
} from "@/items/itemView";
import { itemView } from "@/items/itemView";
import type { ArtLibrary } from "@/render/art/library";
import { palette, toCss } from "@/utils/canvasPalette";
import { BARROW_HEX } from "@/utils/theme";
import {
  DRAG_THRESHOLD,
  DRINK_HINT,
  GEAR_HINT,
  GEAR_OVERLAY_DEPTH,
  GearOverlay,
  STASH_HINT,
  TRASH_LABEL,
  UNAVAILABLE_ALPHA,
} from "./GearOverlay";
import { BRONZE } from "./knockout";
import { BAG_CAPACITY } from "./bag";
import { STASH_CAPACITY } from "./stash";
import { ANVIL_EMPTY_LINE, ENCHANT_LABEL, FORGE_COLD_LINE, FORGE_HINT, FORGE_TITLE } from "./forge";
import { buildItemTip } from "./itemTip";
import { drawPanelFrame, drawPanelTitle } from "./panelFrame";

// The party panel's frame is one drawing, which this surface must call, not copy (owner
// 2026-11-12: "menu跟道具欄跟角色欄的ui調整成跟party一樣外框"). I-3EBCA-6.
vi.mock("./panelFrame", async (importOriginal) => {
  const real = await importOriginal<typeof import("./panelFrame")>();
  return { ...real, drawPanelFrame: vi.fn(real.drawPanelFrame), drawPanelTitle: vi.fn(real.drawPanelTitle) };
});
import {
  gearPanelLayout,
  itemTipRow,
  listedMark,
  forgePanelLayout,
  overlayLayout,
  panelClose,
  stashPanelLayout,
  statsPanelArea,
} from "./gearOverlayLayout";

const item = (id: string, extra: Partial<ItemState> = {}) =>
  ({ entity_id: id, name: id, ...extra }) as ItemState;
const sword = item("sword", { weapon_type: "sword", attack_power: 10 });
const axe = item("axe", { weapon_type: "sword", attack_power: 12 });
const helm = item("helm", { armor_slot: "head", defense_rating: 3 });

/** The modifier keys a press's DOM event reports. */
type PressKeys = { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; shiftKey?: boolean };
const CTRL_ALT: PressKeys = { ctrlKey: true, altKey: true };
const META_ALT: PressKeys = { metaKey: true, altKey: true };

function worn(over: Partial<EquippedItems> = {}): EquippedItems {
  return {
    weapon: null,
    head: null,
    body: null,
    hands: null,
    feet: null,
    ring_1: null,
    ring_2: null,
    consumable_1: null,
    consumable_2: null,
    consumable_3: null,
    ...over,
  };
}

/**
 * The part of Phaser's scene keyboard the overlay reads, as Phaser keeps it: a key exists only
 * once added, adding a key that exists hands back that same key, a removed key hears no more
 * presses, a press reaches a key only while the keyboard is enabled, and `resetKeys` (on blur,
 * and as the chat input opens) lets every key go without an event. SHIFT is there from the
 * start, as every scene's `createCursorKeys()` adds it before the overlay ever opens.
 */
function recordingKeyboard() {
  const keys = new Map<string, { isDown: boolean }>([
    ["SHIFT", { isDown: false }],
  ]);
  /** The keys added with capture on: their browser default would be stopped. */
  const captured: string[] = [];
  const keyboard = {
    enabled: true,
    addKey(code: string, enableCapture = true) {
      if (enableCapture) captured.push(code);
      const key = keys.get(code) ?? { isDown: false };
      keys.set(code, key);
      return key;
    },
    removeKey(key: { isDown: boolean } | string) {
      for (const [code, k] of keys)
        if (k === key || code === key) keys.delete(code);
    },
    resetKeys() {
      keys.forEach((k) => (k.isDown = false));
    },
  };
  /** A press or release of `code`, as the keyboard plugin hands it to its key. */
  const key = (code: string, down: boolean) => {
    const k = keys.get(code);
    if (k && keyboard.enabled) k.isDown = down;
  };
  return { keyboard, keys, captured, key };
}

/**
 * A scene that records what the overlay draws (text, fills, depths) and the pointer, wheel,
 * resize and frame handlers it hangs on; every other call is accepted and ignored.
 */
function recordingScene(width = 1080, height = 720, renderScale = 1) {
  // the overlay lays out in the logical view, read from the viewport (FS-ZAJMH R2)
  viewport.set({ width, height, renderScale });
  const texts: {
    content: string;
    destroyed: boolean;
    x: number;
    y: number;
    size: number;
    /** The CSS colour it is drawn in. */
    color: string | undefined;
  }[] = [];
  const fills = new Set<number>();
  /** Every line colour drawn (borders, edges). */
  const strokes = new Set<number>();
  /** Every icon sprite drawn, with the alpha it was given (1 unless dimmed). */
  const sprites: { x: number; y: number; alpha: number; seq: number; destroyed?: boolean; depth?: number }[] = [];
  /**
   * Every filled triangle, in the fill colour it was drawn in, and the creation order (`seq`) of
   * its graphics, which is its place in the draw order beside the sprites.
   */
  const triangles: {
    color: number;
    points: number[];
    seq: number;
    destroyed: boolean;
  }[] = [];
  let seq = 0;
  const depths = new Set<number>();
  const keys = recordingKeyboard();
  const input = Object.assign(new EventEmitter(), {
    keyboard: keys.keyboard,
  });
  const scale = new EventEmitter();
  const events = new EventEmitter();
  /** The game's own events: its window losing focus (`blur`). */
  const gameEvents = new EventEmitter();
  const camera = { width, height };

  const chain = (
    extra: Record<string, unknown> = {},
  ): Record<string, unknown> => {
    const self: Record<string, unknown> = new Proxy(extra, {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        if (prop === "frame") return { width: 64, height: 64 };
        if (prop === "width" || prop === "height") return 10;
        return () => self;
      },
    });
    return self;
  };
  /** How many Graphics objects were made: each is its own draw, so their count is a cost. */
  const made = { graphics: 0 };
  const graphics = () => {
    made.graphics++;
    const at = seq++;
    let fill = -1;
    const own: (typeof triangles)[number][] = [];
    const g: Record<string, unknown> = chain({
      fillStyle: (c: number) => (fills.add(c), (fill = c), g),
      lineStyle: (_w: number, c: number) => (strokes.add(c), g),
      fillTriangle: (...points: number[]) => {
        const t = { color: fill, points, seq: at, destroyed: false };
        triangles.push(t);
        own.push(t);
        return g;
      },
      destroy: () => own.forEach((t) => (t.destroyed = true)),
    });
    return g;
  };
  const text = (
    x: number,
    y: number,
    content: string,
    style: { fontSize?: string; color?: string } = {},
  ) => {
    const t = {
      content,
      destroyed: false,
      x,
      y,
      size: parseInt(style.fontSize ?? "0", 10),
      color: style.color,
    };
    texts.push(t);
    const self: Record<string, unknown> = chain({
      destroy: () => void (t.destroyed = true),
      setColor: (c: string) => ((t.color = c), self),
      setText: (c: string) => ((t.content = c), self),
    });
    return self;
  };
  /** Every zone made, with its rect, whether it asked for the hand cursor, and whether it is gone. */
  const zones: {
    x: number;
    y: number;
    w: number;
    h: number;
    hand: boolean;
    destroyed: boolean;
    interactive: boolean;
    depth?: number;
    /** The zone itself, as Phaser hands it in a pointer event's `over` list. */
    obj: Record<string, unknown>;
  }[] = [];
  const zone = (x: number, y: number, w: number, h: number) => {
    const z = { x, y, w, h, hand: false, destroyed: false, interactive: false } as (typeof zones)[number];
    zones.push(z);
    const self: Record<string, unknown> = chain({
      setInteractive: (opts?: { useHandCursor?: boolean }) => (
        (z.interactive = true), (z.hand = opts?.useHandCursor ?? false), self
      ),
      setDepth: (d: number) => ((z.depth = d), self),
      destroy: () => void (z.destroyed = true),
    });
    z.obj = self;
    return self;
  };
  /** Where each container made stands now, and its depth: a tip is one in the tips' band. */
  const holders: { x: number; y: number; depth: number; destroyed: boolean }[] = [];
  // as Phaser's, a container's destroy destroys what it holds
  const container = (
    _x = 0,
    _y = 0,
    children: { destroy?: () => void }[] = [],
  ) => {
    const held = { x: _x, y: _y, depth: 0, destroyed: false };
    holders.push(held);
    const self: Record<string, unknown> = chain({
      setDepth: (d: number) => (depths.add(d), (held.depth = d), self),
      setPosition: (x: number, y: number) => ((held.x = x), (held.y = y), self),
      destroy: () => ((held.destroyed = true), children.forEach((c) => c.destroy?.())),
    });
    return self;
  };

  const scene = {
    add: {
      graphics,
      text,
      container,
      zone,
      sprite: (x: number, y: number) => {
        const s: (typeof sprites)[number] = { x, y, alpha: 1, seq: seq++ };
        sprites.push(s);
        const self: Record<string, unknown> = chain({
          setAlpha: (a: number) => ((s.alpha = a), self),
          setPosition: (x: number, y: number) => ((s.x = x), (s.y = y), self),
          setDepth: (d: number) => ((s.depth = d), self),
          destroy: () => void (s.destroyed = true),
        });
        return self;
      },
    },
    cameras: { main: camera },
    input,
    scale,
    events,
    game: { events: gameEvents },
    time: { delayedCall: () => undefined },
  } as unknown as Phaser.Scene;
  const art = {
    resolve: () => ({
      placeholder: true,
      texture: "icon",
      anchor: { x: 0.5, y: 0.5 },
    }),
  } as unknown as ArtLibrary;

  const shown = () => texts.filter((t) => !t.destroyed).map((t) => t.content);
  /** A pointer at logical (x, y): Phaser's `pointer.x/y` are backing px, so × the render scale. */
  const pointer = (x: number, y: number, button = 0, event?: PressKeys) => ({
    x: x * renderScale,
    y: y * renderScale,
    button,
    event,
  });
  /**
   * What Phaser lists under the pointer at (x, y), top first (`topOnly`): the last-made live
   * interactive zone over it, as the UI scene's input hands its scene-wide events (FS-TQZ5J § Change:
   * Phase 3, R60). `over` given, that instead.
   */
  const under = (x: number, y: number) => {
    const hit = zones.filter((z) => z.interactive && !z.destroyed && x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
    const top = [...hit].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0)).at(-1);
    return top ? [top.obj] : [];
  };
  const move = (x: number, y: number, over: unknown[] = under(x, y)) =>
    input.emit("pointermove", pointer(x, y), over);
  const press = (x: number, y: number, button: number, over: unknown[] = under(x, y)) =>
    input.emit("pointerdown", pointer(x, y, button), over);
  /** A press with modifier keys held, as the press's own DOM event carries them (FS-KBA4Q R1). */
  const pressWith = (keys: PressKeys, x: number, y: number, button = 0, over: unknown[] = under(x, y)) =>
    input.emit("pointerdown", pointer(x, y, button, keys), over);
  /** The left button let go at (x, y) over the canvas, or off it; another `button` given, that one. */
  const release = (x: number, y: number, over: unknown[] = under(x, y), button = 0) =>
    input.emit("pointerup", pointer(x, y, button), over);
  const releaseOutside = (x: number, y: number) => input.emit("pointerupoutside", pointer(x, y, 0));
  const wheel = (x: number, y: number, dy: number, over: unknown[] = under(x, y)) =>
    input.emit("wheel", pointer(x, y), over, 0, dy);
  /** One game step: the scene's update, after the keyboard has handed its keys their events. */
  const frame = () => events.emit("update");
  /** Shift pressed or released, then a frame. */
  const shift = (down: boolean) => {
    keys.key("SHIFT", down);
    frame();
  };
  return {
    scene,
    art,
    camera,
    input,
    scale,
    events,
    texts,
    zones,
    shown,
    fills,
    strokes,
    sprites,
    triangles,
    depths,
    move,
    press,
    pressWith,
    release,
    releaseOutside,
    gameEvents,
    wheel,
    frame,
    shift,
    keyboard: keys.keyboard,
    keys: keys.keys,
    captured: keys.captured,
    made,
    /** Where the tips showing now stand. */
    tipPlaces: () => holders.filter((h) => !h.destroyed && h.depth === TIP_DEPTH).map(({ x, y }) => ({ x, y })),
  };
}

afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

function overlayOnStage(
  bag: ItemState[] = [],
  gear: EquippedItems = worn(),
  world?: WorldType,
  renderScale = 1,
) {
  const s = recordingScene(1080, 720, renderScale);
  const overlay = new GearOverlay(s.scene, s.art, world);
  const onEquip = vi.fn();
  const onUnequip = vi.fn();
  overlay.onEquip = onEquip;
  overlay.onUnequip = onUnequip;
  overlay.updateInventory(bag);
  overlay.updateEquipment(gear);
  overlay.show();
  const right = overlayLayout(s.camera.width, s.camera.height).right;
  const layout = (count: number) => gearPanelLayout(right, count);
  const centre = (r: { x: number; y: number; w: number; h: number }) =>
    [r.x + r.w / 2, r.y + r.h / 2] as const;
  const cell = (index: number) => centre(layout(bag.length).cells[index].rect);
  const slot = (name: keyof EquippedItems) =>
    centre(layout(bag.length).slots[name]);
  return { ...s, overlay, onEquip, onUnequip, cell, slot };
}

describe("GearOverlay (FS-HRH2J §A, §B)", () => {
  it("should cover the two panels while open, and nothing in the middle band or while closed (R8)", () => {
    const { overlay, camera } = overlayOnStage();
    overlay.toggleCharacter();
    const { left, right, band } = overlayLayout(camera.width, camera.height);
    expect(overlay.covers(left.x + 10, left.y + 10)).toBe(true);
    expect(overlay.covers(right.x + 10, right.y + 10)).toBe(true);
    expect(overlay.covers(band.x + band.w / 2, camera.height / 2)).toBe(false);

    overlay.hide();
    expect(overlay.covers(right.x + 10, right.y + 10)).toBe(false);
  });

  it("should draw the stats panel on the left and the gear and bag on the right, above the HUD", () => {
    const { overlay, shown, depths } = overlayOnStage([sword]);
    overlay.toggleCharacter();
    expect(shown()).toEqual(
      expect.arrayContaining(["CHARACTER", "INVENTORY", "BAG", "1 / 30"]),
    );
    expect(Math.min(...depths)).toBeGreaterThanOrEqual(GEAR_OVERLAY_DEPTH);
    expect(GEAR_OVERLAY_DEPTH).toBeGreaterThan(1000);
  });

  it("should name every empty gear slot, and count an empty bag 0 / 30 (edge state: Empty bag)", () => {
    const { shown } = overlayOnStage();
    expect(shown()).toEqual(
      expect.arrayContaining([
        "WEAPON",
        "HEAD",
        "BODY",
        "HANDS",
        "FEET",
        "RING 1",
        "RING 2",
        "CONS 1",
        "CONS 2",
        "CONS 3",
        "0 / 30",
      ]),
    );
  });

  it("should draw in the game palette, never the menus' Bone & Soot (R3)", () => {
    const { fills, strokes } = overlayOnStage([sword], worn({ head: helm }));
    const menu = Object.values(palette.menu);
    for (const c of fills) expect(menu).not.toContain(c);
    // the ground is the party panel's carved frame, in the game palette (FS-HRH2J § Change C16)
    expect(strokes).toContain(BARROW_HEX.brass);
  });

  // Each Graphics is its own draw, and a well between two icons breaks the icons' batch: a bag of
  // 28 items, a Graphics a well, halved the frame rate at render scale 2 (seen 2026-11-22: 75 fps
  // open against 144 closed; the wells in one Graphics, 144 open). The wells are one drawing.
  it("should draw every well of the slots and the bag in one Graphics, however full the bag", () => {
    const full = Array.from({ length: 28 }, (_, i) => item(`i${i}`, { weapon_type: "sword" }));
    const { made } = overlayOnStage(full, worn({ weapon: sword, head: helm }));
    const wells = BAG_CAPACITY + 10;
    // the frame, its title rule, the divider, the hover ring and the wells: a handful, never one a well
    expect(made.graphics).toBeLessThan(wells / 4);
  });

  it("should show the item tip on hover (R15)", () => {
    const { move, cell, shown } = overlayOnStage([sword]);
    move(...cell(0));
    expect(shown()).toContain("sword");
  });

  it("should wear a hovered bag item on right-click, the worn one going to the end of the bag (R16)", () => {
    const { overlay, move, press, cell, onEquip, shown } = overlayOnStage(
      [axe, helm],
      worn({ weapon: sword }),
    );
    move(...cell(0));
    press(...cell(0), 2);
    expect(onEquip).toHaveBeenCalledWith(axe, "weapon");
    expect(shown()).toContain("2 / 30");
    // the bag is now [helm, sword]: E over the second cell wears the sword again
    move(...cell(1));
    overlay.handleEquipKey();
    expect(onEquip).toHaveBeenLastCalledWith(sword, "weapon");
  });

  // FS-9JV5K §F R24 (I-9JV5K-5): an antidote in the bag is drunk, never worn
  it("should drink a hovered antidote on right-click or E, wearing nothing and leaving it in the bag for the server", () => {
    const antidote = item("antidote-1", { name: "Antidote", item_type: "consumable" });
    const { overlay, move, press, cell, onEquip, shown } = overlayOnStage([antidote]);
    const onDrink = vi.fn();
    overlay.onDrink = onDrink;
    move(...cell(0));
    press(...cell(0), 2);
    overlay.handleEquipKey();
    expect(onDrink.mock.calls).toEqual([[antidote], [antidote]]);
    expect(onEquip).not.toHaveBeenCalled();
    expect(shown()).toContain("1 / 30");
  });

  // FS-9JV5K §F R24: the screen names the gesture over a drinkable antidote
  it("should hint Right-click or E: drink over a bagged antidote it drinks, and wear or take off again off it", () => {
    const antidote = item("antidote-1", { name: "Antidote", item_type: "consumable" });
    const sword = item("sword-1", { item_type: "weapon" });
    const { overlay, move, cell, shown } = overlayOnStage([antidote, sword]);
    overlay.onDrink = vi.fn();
    move(...cell(0));
    expect(shown()).toContain(DRINK_HINT);
    expect(shown()).not.toContain(GEAR_HINT);
    move(...cell(1));
    expect(shown()).toContain(GEAR_HINT);
    expect(shown()).not.toContain(DRINK_HINT);
    expect(DRINK_HINT).toBe("Right-click or E: drink  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close");
  });

  // FS-9JV5K §Change: The Restoring Draught D6 (I-9JV5K-7): Drink on a draught in the bag, as on an antidote
  it("should drink a hovered Restoring Draught on right-click or E, hinting drink over it and wearing nothing", () => {
    const draught = item("draught-1", { name: "Restoring Draught", item_type: "consumable" });
    const { overlay, move, press, cell, onEquip, shown } = overlayOnStage([draught]);
    const onDrink = vi.fn();
    overlay.onDrink = onDrink;
    move(...cell(0));
    expect(shown()).toContain(DRINK_HINT);
    press(...cell(0), 2);
    overlay.handleEquipKey();
    expect(onDrink.mock.calls).toEqual([[draught], [draught]]);
    expect(onEquip).not.toHaveBeenCalled();
  });

  it("should keep wear or take off over an antidote where nothing drinks it", () => {
    const antidote = item("antidote-1", { name: "Antidote", item_type: "consumable" });
    const { move, cell, shown } = overlayOnStage([antidote]);
    move(...cell(0));
    expect(shown()).toContain(GEAR_HINT);
    expect(shown()).not.toContain(DRINK_HINT);
  });

  it("should wear an antidote as any consumable where nothing drinks it (the town's gear)", () => {
    const antidote = item("antidote-1", { name: "Antidote", item_type: "consumable" });
    const { move, press, cell, onEquip } = overlayOnStage([antidote]);
    move(...cell(0));
    press(...cell(0), 2);
    expect(onEquip).toHaveBeenCalledWith(antidote, "consumable_1");
  });

  it.each([1, 1.5, 2])(
    "should land a right-click on the item under the cursor at render scale %s (FS-ZAJMH R15)",
    (rs) => {
      const { move, press, cell, onEquip } = overlayOnStage(
        [axe, helm],
        worn({ weapon: sword }),
        undefined,
        rs,
      );
      move(...cell(1));
      press(...cell(1), 2);
      expect(onEquip).toHaveBeenCalledWith(helm, "head");
    },
  );

  it("should do nothing on a left-click (R18), nor on E with nothing hovered (R10)", () => {
    const { overlay, move, press, cell, onEquip, onUnequip, camera } =
      overlayOnStage([axe]);
    move(...cell(0));
    press(...cell(0), 0);
    move(camera.width / 2, camera.height / 2);
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
    expect(onUnequip).not.toHaveBeenCalled();
  });

  it("should take off a hovered worn item on E or right-click to the end of the bag (R17)", () => {
    const { overlay, move, press, slot, onUnequip, shown } = overlayOnStage(
      [sword],
      worn({ head: helm }),
    );
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(onUnequip).toHaveBeenCalledWith(helm, "head");
    expect(shown()).toContain("2 / 30");
    press(...slot("head"), 2);
    expect(onUnequip).toHaveBeenCalledTimes(1);
  });

  it("should leave a worn item worn when the bag has no room (R20)", () => {
    const { overlay, move, slot, onUnequip, shown } = overlayOnStage(
      [],
      worn({ head: helm }),
    );
    overlay.mayUnequip = () => false;
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(onUnequip).not.toHaveBeenCalled();
    expect(shown()).toContain("0 / 30");
  });

  it("should show a status line and take no change while it is set (FS-HRH2J R42–43)", () => {
    const { overlay, move, press, cell, slot, onEquip, onUnequip, shown } =
      overlayOnStage([axe], worn({ head: helm }));
    overlay.setStatus("Changing your gear...");
    expect(shown()).toContain("Changing your gear...");

    move(...cell(0));
    press(...cell(0), 2);
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
    expect(onUnequip).not.toHaveBeenCalled();
    // the tip still reads while locked
    expect(shown()).toContain("helm");

    overlay.setStatus(undefined);
    expect(shown()).not.toContain("Changing your gear...");
    overlay.handleEquipKey();
    expect(onUnequip).toHaveBeenCalledWith(helm, "head");
  });

  it("should keep a status set while closed for the next open", () => {
    const { overlay, shown } = overlayOnStage();
    overlay.hide();
    overlay.setStatus("Fetching your gear...");
    overlay.show();
    expect(shown()).toContain("Fetching your gear...");
  });

  it("should read an over-capacity bag as over, every item kept (R23)", () => {
    const bag = Array.from({ length: BAG_CAPACITY + 4 }, (_, i) =>
      item(`i${i}`),
    );
    const { shown } = overlayOnStage(bag);
    expect(shown()).toContain("34 / 30");
  });

  it("should lay itself out again when the canvas is resized while open (R2)", () => {
    const { overlay, scale } = overlayOnStage();
    viewport.set({ width: 1600, height: 900, renderScale: 1 });
    scale.emit("resize");
    const { right } = overlayLayout(1600, 900);
    expect(overlay.covers(right.x + 2, right.y + 2)).toBe(true);
    expect(overlay.covers(1600 / 2, 450)).toBe(false);
  });

  it("should close and let go of its handlers when its scene shuts down (edge state: World switch while open)", () => {
    const { overlay, events, input, scale } = overlayOnStage();
    events.emit("shutdown");
    expect(overlay.isVisible()).toBe(false);
    expect(input.listenerCount("pointerdown")).toBe(0);
    expect(scale.listenerCount("resize")).toBe(0);
  });
});

describe("GearOverlay stats panel (FS-HRH2J §C R24–30)", () => {
  const ignis = {
    username: "Ignis",
    class: "mage",
    level: 3,
    experience: 150,
    level_floor: 100,
    next_level_at: 230,
    current_health: 72,
    max_health: 100,
    resource: {
      kind: "mana" as const,
      current: 40,
      max: 150,
      ability_cost: 20,
    },
  };

  function statsOnStage(
    gear: EquippedItems = worn({ weapon: sword }),
    width = 1080,
    height = 720,
  ) {
    const s = recordingScene(width, height);
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.updateEquipment(gear);
    overlay.updateCharacter(ignis);
    // the character panel, alone (FS-HRH2J § Change C1)
    overlay.toggleCharacter();
    return { ...s, overlay };
  }

  it("should show the class, the name, the level, experience, health, the resource, the class card and gear, with no fetch", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const { shown } = statsOnStage();

    expect(shown()).toEqual(
      expect.arrayContaining([
        "MAGE",
        "Ignis",
        "Level 3",
        "50 / 130",
        "Health",
        "72 / 100",
        "Mana",
        "40 / 150",
        "CLASS",
        "HP",
        "Range",
        "FROM GEAR",
        "Attack",
        "10",
      ]),
    );
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it("should read Max level at the cap", () => {
    const { overlay, shown } = statsOnStage();
    overlay.updateCharacter({ ...ignis, level: 20, next_level_at: undefined });
    expect(shown()).toEqual(expect.arrayContaining(["Level 20", "Max level"]));
  });

  it("should hide the rows the state does not carry (edge state: Hub with no resource or current_health)", () => {
    const { overlay, shown } = statsOnStage();
    overlay.updateCharacter({ username: "Ignis", class: "mage", level: 3 });
    expect(shown()).not.toContain("Health");
    expect(shown()).not.toContain("Mana");
    expect(shown()).toContain("Level 3");
  });

  // FS-E1ZDG §K.41: the header's class line is the title, from the character the world hands it
  it("should head the panel with the character's title, the class name alone before the pick", () => {
    const { overlay, shown } = statsOnStage();
    overlay.updateCharacter({ ...ignis, level: 20, specialization: "pyromancer" });
    expect(shown()).toContain("PYROMANCER");
    expect(shown()).not.toContain("MAGE");
    overlay.updateCharacter(ignis);
    expect(shown()).toContain("MAGE");
  });

  it("should say Nothing worn when nothing is (edge state: Empty bag / nothing worn)", () => {
    const { shown } = statsOnStage(worn());
    expect(shown()).toContain("Nothing worn");
  });

  it("should list the passive tree's bonuses and the kickers held under Passives, None yet with none (FS-8RZ51 R44)", () => {
    const { overlay, shown } = statsOnStage();
    expect(shown()).toEqual(expect.arrayContaining(["PASSIVES", "None yet"]));

    overlay.updateCharacter({
      ...ignis,
      passive_ranks: { "mage.t2b": 2, "mage.t2a": 3 },
    });
    expect(shown()).toEqual(
      expect.arrayContaining([
        "PASSIVES",
        "+30 max mana",
        "+18% fireball damage",
        "Kindling",
      ]),
    );
    expect(shown()).not.toContain("None yet");
  });

  it("should redraw the Passives group while open as passive_ranks change (FS-8RZ51 R41, R44)", () => {
    const { overlay, shown } = statsOnStage();
    overlay.updateCharacter({ ...ignis, passive_ranks: { "mage.t2b": 1 } });
    expect(shown()).toContain("+15 max mana");

    overlay.updateCharacter({ ...ignis, passive_ranks: { "mage.t2b": 2 } });
    expect(shown()).toContain("+30 max mana");
    expect(shown()).not.toContain("+15 max mana");
  });

  // FS-8RZ51 §Change: A reset at the Confessor, U36: every rank and the specialization go in one state
  it.each([
    ["empty", {}],
    ["absent", undefined],
  ])("should empty the Passives group and drop the title while open, from one state to the next after a reset (ranks %s)", (_how, ranks) => {
    const { overlay, shown } = statsOnStage();
    overlay.updateCharacter({ ...ignis, level: 20, specialization: "pyromancer", passive_ranks: { "mage.t2b": 2, "mage.t2a": 3, "mage.t6b": 1 } });
    expect(shown()).toEqual(expect.arrayContaining(["PYROMANCER", "+30 max mana", "Kindling"]));

    overlay.updateCharacter({ ...ignis, level: 20, passive_points: 6, passive_ranks: ranks });

    expect(shown()).toEqual(expect.arrayContaining(["MAGE", "PASSIVES", "None yet"]));
    for (const gone of ["PYROMANCER", "+30 max mana", "+18% fireball damage", "Kindling"]) expect(shown()).not.toContain(gone);
  });

  it("should update while open as health, the resource and worn gear change (R30)", () => {
    const { overlay, shown } = statsOnStage();

    overlay.updateCharacter({ ...ignis, current_health: 31 });
    expect(shown()).toContain("31 / 100");
    expect(shown()).not.toContain("72 / 100");

    overlay.updateEquipment(worn({ weapon: axe }));
    expect(shown()).toContain("12");
    expect(shown()).not.toContain("10");
  });

  it("should not draw again for a state that changes nothing it shows", () => {
    const { overlay, texts } = statsOnStage();
    const drawn = texts.length;

    overlay.updateCharacter({
      ...ignis,
      position: { x: 4, y: 9 },
    } as typeof ignis);

    expect(texts.length).toBe(drawn);
  });

  /** The stats rows drawn now (the panel's title aside), and the area they must keep inside. */
  function statsRowsShown(s: ReturnType<typeof statsOnStage>) {
    const { left } = overlayLayout(s.camera.width, s.camera.height);
    const area = statsPanelArea(left);
    const rows = s.texts.filter(
      (t) =>
        !t.destroyed &&
        t.x <= left.x + left.w &&
        t.content !== "CHARACTER" &&
        // the panel's × stands level with its title (FS-HRH2J § Change C4)
        t.content !== "×",
    );
    return { area, rows, left };
  }

  it("should keep every row, the header too, inside the panel on a short window (edge state: Small window)", () => {
    // the panels now stop 70 px above the bottom (FS-HRH2J § Change C12): a 200 px view is short
    const s = statsOnStage(worn({ weapon: sword }), 640, 200);
    const { area, rows } = statsRowsShown(s);

    expect(rows.map((r) => r.content)).toContain("MAGE");
    for (const r of rows) {
      expect(r.y).toBeGreaterThanOrEqual(area.y);
      expect(r.y + r.size).toBeLessThanOrEqual(area.y + area.h);
    }
  });

  it("should scroll its rows with the wheel when they do not fit, every row reachable (edge state: Small window)", () => {
    const s = statsOnStage(worn({ weapon: sword }), 640, 300);
    const { area, left } = statsRowsShown(s);
    const overStats = [left.x + left.w / 2, area.y + area.h / 2] as const;
    expect(s.shown()).toContain("MAGE");
    expect(s.shown()).not.toContain("FROM GEAR");

    // the wheel in the clear middle band scrolls nothing
    s.wheel(s.camera.width / 2, area.y + 10, 1);
    expect(s.shown()).toContain("MAGE");

    for (let i = 0; i < 40; i++) s.wheel(...overStats, 1);
    expect(s.shown()).toEqual(
      expect.arrayContaining(["FROM GEAR", "Attack", "10"]),
    );
    expect(s.shown()).not.toContain("MAGE");
    for (const r of statsRowsShown(s).rows) {
      expect(r.y).toBeGreaterThanOrEqual(area.y);
      expect(r.y + r.size).toBeLessThanOrEqual(area.y + area.h);
    }

    for (let i = 0; i < 40; i++) s.wheel(...overStats, -1);
    expect(s.shown()).toContain("MAGE");
  });
});

describe("GearOverlay stash mode (FS-VPD8Y §F R35–37)", () => {
  const ignis = { username: "Ignis", class: "mage", level: 3 };

  /** The overlay opened at the stash chest, the bag, gear and stash then loaded into it. */
  function stashOnStage(
    stash: ItemState[] = [],
    bag: ItemState[] = [],
    gear: EquippedItems = worn(),
  ) {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    const onEquip = vi.fn();
    const onUnequip = vi.fn();
    const onMove = vi.fn();
    overlay.onEquip = onEquip;
    overlay.onUnequip = onUnequip;
    overlay.onMove = onMove;
    overlay.updateCharacter(ignis);
    overlay.openStash();
    overlay.updateInventory(bag);
    overlay.updateEquipment(gear);
    overlay.updateStash(stash);
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const centre = (r: { x: number; y: number; w: number; h: number }) =>
      [r.x + r.w / 2, r.y + r.h / 2] as const;
    const stashCell = (index: number, scroll = 0) =>
      centre(
        stashPanelLayout(left, stash.length, scroll).cells.find(
          (c) => c.index === index,
        )!.rect,
      );
    const bagCell = (index: number, count = bag.length) =>
      centre(gearPanelLayout(right, count).cells[index].rect);
    const slot = (name: keyof EquippedItems) =>
      centre(gearPanelLayout(right, bag.length).slots[name]);
    return {
      ...s,
      overlay,
      onEquip,
      onUnequip,
      onMove,
      left,
      stashCell,
      bagCell,
      slot,
    };
  }

  it("should open with the stash grid in the left panel instead of the stats, the gear and bag unchanged (R35)", () => {
    const { overlay, shown } = stashOnStage([axe], [sword]);
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.isStashOpen()).toBe(true);
    expect(shown()).toEqual(
      expect.arrayContaining(["STASH", "1 / 60", "INVENTORY", "BAG", "1 / 30"]),
    );
    expect(shown()).not.toContain("CHARACTER");
    expect(shown()).not.toContain("Ignis");
  });

  it("should count an empty stash 0 / 60 (edge state: Empty stash)", () => {
    const { shown } = stashOnStage();
    expect(shown()).toContain("0 / 60");
  });

  it("should keep the stats panel away while the player's state updates in stash mode", () => {
    const { overlay, shown } = stashOnStage();
    overlay.updateCharacter({ ...ignis, level: 4 });
    expect(shown()).not.toContain("Ignis");
    expect(shown()).toContain("STASH");
  });

  it("should show a hovered stash item's tip (R35)", () => {
    const { move, stashCell, shown } = stashOnStage([axe]);
    move(...stashCell(0));
    expect(shown()).toContain("axe");
  });

  it("should read a stash over 60 as over, its extra rows tinted and every item reachable by the wheel (R36)", () => {
    const stash = Array.from({ length: STASH_CAPACITY + 4 }, (_, i) =>
      item(`s${i}`),
    );
    const { shown, fills, wheel, move, stashCell, left } = stashOnStage(stash);
    expect(shown()).toContain("64 / 60");
    const first = stashPanelLayout(left, stash.length);
    expect(first.visibleRows).toBeLessThan(first.rows);

    for (let i = 0; i < 5; i++) wheel(...stashCell(0), 1);
    expect(fills).toContain(palette.damage);
    move(...stashCell(63, first.rows));
    expect(shown()).toContain("s63");
  });

  it("should move a hovered bag item to the end of the stash on right-click or E (R38, R41)", () => {
    const { overlay, move, press, bagCell, stashCell, onMove, onEquip, shown } =
      stashOnStage([helm], [sword, axe]);
    move(...bagCell(0));
    press(...bagCell(0), 2);
    expect(onMove).toHaveBeenCalledWith(sword, "stash");
    expect(shown()).toEqual(expect.arrayContaining(["1 / 30", "2 / 60"]));
    // the stash is now [helm, sword]
    move(...stashCell(1));
    expect(shown()).toContain("sword");

    move(...bagCell(0, 1));
    overlay.handleEquipKey();
    expect(onMove).toHaveBeenLastCalledWith(axe, "stash");
    expect(shown()).toEqual(expect.arrayContaining(["0 / 30", "3 / 60"]));
    expect(onEquip).not.toHaveBeenCalled();
  });

  it("should move a hovered stash item to the end of the bag on right-click or E (R38, R41)", () => {
    const { overlay, move, press, stashCell, bagCell, onMove, shown } =
      stashOnStage([axe, helm], [sword]);
    move(...stashCell(0));
    press(...stashCell(0), 2);
    expect(onMove).toHaveBeenCalledWith(axe, "bag");
    expect(shown()).toEqual(expect.arrayContaining(["2 / 30", "1 / 60"]));
    move(...bagCell(1, 2));
    expect(shown()).toContain("axe");

    move(...stashCell(0));
    overlay.handleEquipKey();
    expect(onMove).toHaveBeenLastCalledWith(helm, "bag");
    expect(shown()).toEqual(expect.arrayContaining(["3 / 30", "0 / 60"]));
  });

  it("should leave an item where it is when the move is not allowed (R39)", () => {
    const { overlay, move, bagCell, onMove, shown } = stashOnStage([], [sword]);
    const mayMove = vi.fn(() => false);
    overlay.mayMove = mayMove;
    move(...bagCell(0));
    overlay.handleEquipKey();
    expect(mayMove).toHaveBeenCalledWith(sword, "stash");
    expect(onMove).not.toHaveBeenCalled();
    expect(shown()).toEqual(expect.arrayContaining(["1 / 30", "0 / 60"]));
  });

  it("should take no move while a status is set (R41: one request at a time)", () => {
    const { overlay, move, press, bagCell, onMove } = stashOnStage([], [sword]);
    overlay.setStatus("Changing your gear...");
    move(...bagCell(0));
    press(...bagCell(0), 2);
    overlay.handleEquipKey();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("should do nothing on a left-click in stash mode (R38)", () => {
    const { move, press, bagCell, stashCell, onMove } = stashOnStage(
      [axe],
      [sword],
    );
    move(...bagCell(0));
    press(...bagCell(0), 0);
    move(...stashCell(0));
    press(...stashCell(0), 0);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("should dim an item that is not AVAILABLE in the bag and the stash (R40)", () => {
    const listed = item("listed", { status: "LISTED" });
    const settling = item("settling", { status: "PENDING_SETTLEMENT" });
    const free = item("free", { status: "AVAILABLE" });
    const { sprites, stashCell, bagCell } = stashOnStage(
      [listed, free],
      [settling],
    );
    const alphaAt = ([x, y]: readonly [number, number]) =>
      sprites.filter((s) => s.x === x && s.y === y).at(-1)?.alpha;
    expect(alphaAt(stashCell(0))).toBe(UNAVAILABLE_ALPHA);
    expect(alphaAt(stashCell(1))).toBe(1);
    expect(alphaAt(bagCell(0))).toBe(UNAVAILABLE_ALPHA);
    expect(UNAVAILABLE_ALPHA).toBeLessThan(1);
  });

  it("should hint at moving between bag and stash (R38)", () => {
    const { shown } = stashOnStage();
    expect(shown()).toContain(STASH_HINT);
    expect(STASH_HINT).toMatch(/stash/i);
  });

  it("should never wear a bag or stash item in stash mode (R37/R38: equip is not offered)", () => {
    const { overlay, move, press, stashCell, bagCell, onEquip } = stashOnStage(
      [axe],
      [sword],
    );
    move(...bagCell(0));
    press(...bagCell(0), 2);
    overlay.handleEquipKey();
    move(...stashCell(0));
    press(...stashCell(0), 2);
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
  });

  it("should still take off a worn item to the bag in stash mode (R38)", () => {
    const { overlay, move, slot, onUnequip, shown } = stashOnStage(
      [],
      [],
      worn({ head: helm }),
    );
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(onUnequip).toHaveBeenCalledWith(helm, "head");
    expect(shown()).toContain("1 / 30");
  });

  it("should show a status line over the stash as well as the bag (edge state: REST load fails in stash mode)", () => {
    const { overlay, shown } = stashOnStage();
    overlay.setStatus("Could not fetch your gear.");
    expect(
      shown().filter((t) => t === "Could not fetch your gear."),
    ).toHaveLength(2);
  });

  it("should end stash mode on closing, the next open the inventory alone (R37; FS-HRH2J § Change C9)", () => {
    const { overlay, shown } = stashOnStage([axe]);
    overlay.hide();
    expect(overlay.isStashOpen()).toBe(false);
    overlay.show();
    expect(shown()).toContain("INVENTORY");
    expect(shown()).not.toContain("Ignis");
    expect(shown()).not.toContain("STASH");
    expect(shown()).not.toContain("1 / 60");
  });

  it("should end stash mode when its scene shuts down (edge state: World switch while the stash is open)", () => {
    const { overlay, events } = stashOnStage();
    events.emit("shutdown");
    expect(overlay.isStashOpen()).toBe(false);
  });

  it("should not turn an open overlay into stash mode", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.show();
    overlay.openStash();
    expect(overlay.isStashOpen()).toBe(false);
    expect(s.shown()).toContain("INVENTORY");
  });
});

// FS-3R0CV §B R4–R9, §C R16 (I-3R0CV-1): the enchanting panel, the gear overlay opened at the Smith's
// forge, modelled on stash mode. Laying an item on the anvil and taking it back (§C R10–R15, §D
// R18–R19) is I-3R0CV-2, below.
describe("GearOverlay forge mode (FS-3R0CV §B R4–R9, R16)", () => {
  const ignis = { username: "Ignis", class: "mage", level: 3 };

  /** The overlay opened from the Smith's card, the bag and gear then loaded into it. */
  function forgeOnStage(bag: ItemState[] = [sword], gear: EquippedItems = worn({ head: helm })) {
    const s = recordingScene();
    const wrapper = { act: vi.fn((run: () => void) => run()) };
    const overlay = new GearOverlay(s.scene, s.art, "hub", wrapper);
    const onEquip = vi.fn();
    const onUnequip = vi.fn();
    const onMove = vi.fn();
    const onLink = vi.fn();
    Object.assign(overlay, { onEquip, onUnequip, onMove, onLink });
    overlay.updateCharacter(ignis);
    overlay.openForge();
    overlay.updateInventory(bag);
    overlay.updateEquipment(gear);
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const centre = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
    const forge = forgePanelLayout(left);
    /** What the left panel shows, top to bottom, past its ×. */
    const leftShown = () =>
      s.texts
        .filter((t) => !t.destroyed && t.content !== "×" && t.x >= left.x && t.x <= left.x + left.w)
        .sort((a, b) => a.y - b.y)
        .map((t) => t.content);
    const bagCell = (index: number) => centre(gearPanelLayout(right, bag.length).cells[index].rect);
    const slot = (name: keyof EquippedItems) => centre(gearPanelLayout(right, bag.length).slots[name]);
    /** The icon standing in the anvil now, if any. */
    const anvilIcon = () =>
      s.sprites.filter(
        (sp) =>
          !sp.destroyed &&
          sp.x >= forge.anvil.x &&
          sp.x <= forge.anvil.x + forge.anvil.w &&
          sp.y >= forge.anvil.y &&
          sp.y <= forge.anvil.y + forge.anvil.h,
      );
    /** The alpha a bag cell's icon is drawn at now. */
    const bagAlpha = (index: number) => {
      const [x, y] = bagCell(index);
      return s.sprites.filter((sp) => !sp.destroyed && sp.x === x && sp.y === y).at(-1)?.alpha;
    };
    return { ...s, overlay, wrapper, onEquip, onUnequip, onMove, onLink, left, right, centre, forge, leftShown, bagCell, slot, anvilIcon, bagAlpha };
  }

  it("should open with the inventory on the right and the forge in the left panel: the anvil's line, a disabled Enchant and the cold line, no diamonds (R4, R6–R8)", () => {
    const { overlay, shown, leftShown, sprites, forge } = forgeOnStage();
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.isForgeOpen()).toBe(true);
    expect(overlay.isStashOpen()).toBe(false);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(shown()).toEqual(expect.arrayContaining(["INVENTORY", "BAG", "1 / 30"]));
    // the title, the empty anvil's line, the button's label and the line under it, and nothing else:
    // no stats, no stash count, no diamond count or price
    expect(leftShown()).toEqual([FORGE_TITLE, ANVIL_EMPTY_LINE, ENCHANT_LABEL, FORGE_COLD_LINE]);
    // the anvil is empty: no icon stands in it
    const inAnvil = sprites.filter(
      (sp) => sp.x >= forge.anvil.x && sp.x <= forge.anvil.x + forge.anvil.w && sp.y >= forge.anvil.y && sp.y <= forge.anvil.y + forge.anvil.h,
    );
    expect(inAnvil).toEqual([]);
  });

  it("should do nothing on a press of Enchant, either button: nothing sent, nothing said, nothing played (R7)", () => {
    const { overlay, press, move, forge, centre, shown, wrapper, onEquip, onUnequip, onMove, onLink } = forgeOnStage();
    const before = shown();
    move(...centre(forge.button));
    press(...centre(forge.button), 0);
    press(...centre(forge.button), 2);
    overlay.handleEquipKey();
    expect(overlay.isForgeOpen()).toBe(true);
    expect(shown()).toEqual(before);
    for (const call of [onEquip, onUnequip, onMove, onLink, wrapper.act]) expect(call).not.toHaveBeenCalled();
  });

  it("should give the hint R9 says, whatever is hovered (R9)", () => {
    const { shown, move, bagCell, slot } = forgeOnStage();
    expect(shown()).toContain(FORGE_HINT);
    move(...bagCell(0));
    expect(shown()).toContain(FORGE_HINT);
    move(...slot("head"));
    expect(shown()).toContain(FORGE_HINT);
  });

  it("should wear nothing from the bag in forge mode, a worn item still coming off, one unequip (R4; R11)", () => {
    const { overlay, move, press, bagCell, slot, onEquip, onUnequip } = forgeOnStage();
    move(...bagCell(0));
    press(...bagCell(0), 2);
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(onUnequip).toHaveBeenCalledWith(helm, "head");
  });

  it("should refuse the character panel while open (R4; FS-HRH2J § Change C9)", () => {
    const { overlay, leftShown } = forgeOnStage();
    overlay.toggleCharacter();
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(overlay.isForgeOpen()).toBe(true);
    expect(leftShown()[0]).toBe(FORGE_TITLE);
  });

  it("should end forge mode on closing, by the inventory's key or either ×, the next open the inventory alone (R16)", () => {
    for (const close of [
      (t: ReturnType<typeof forgeOnStage>) => t.overlay.toggle(),
      (t: ReturnType<typeof forgeOnStage>) => t.overlay.hide(),
      (t: ReturnType<typeof forgeOnStage>) => t.press(...t.centre(panelClose(t.left)), 0),
      (t: ReturnType<typeof forgeOnStage>) => t.press(...t.centre(panelClose(t.right)), 0),
    ]) {
      const t = forgeOnStage();
      close(t);
      expect(t.overlay.isVisible()).toBe(false);
      expect(t.overlay.isForgeOpen()).toBe(false);
      t.overlay.show();
      expect(t.overlay.isForgeOpen()).toBe(false);
      expect(t.shown()).not.toContain(FORGE_TITLE);
      expect(t.shown()).not.toContain(FORGE_HINT);
    }
  });

  it("should open only from closed, an open inventory keeping its mode, and close an open character panel (R4)", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.show();
    overlay.openForge();
    expect(overlay.isForgeOpen()).toBe(false);
    expect(s.shown()).not.toContain(FORGE_TITLE);

    overlay.hide();
    overlay.updateCharacter(ignis);
    overlay.toggleCharacter();
    overlay.openForge();
    expect(overlay.isForgeOpen()).toBe(true);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(s.shown()).not.toContain("Ignis");
  });

  it("should end forge mode when its scene shuts down (edge state: leaving the hub with it open)", () => {
    const { overlay, events } = forgeOnStage();
    events.emit("shutdown");
    expect(overlay.isForgeOpen()).toBe(false);
  });

  describe("laying an item on the anvil (FS-3R0CV §C R10–R15, §D R18–R19)", () => {
    const blade = item("blade", { weapon_type: "sword", attack_power: 10, rarity: "rare", status: "AVAILABLE" });
    const band = item("band", { item_type: "ring", status: "AVAILABLE" });

    it("should lay a bag item by right-click: its icon in the anvil, its name in its rarity colour under it, its bag cell kept and faint (R6, R10, R13)", () => {
      const t = forgeOnStage([band, blade]);
      expect(t.bagAlpha(1)).toBe(1);
      t.move(...t.bagCell(1));
      t.press(...t.bagCell(1), 2);
      // off the panels, so no tip stands among the words
      t.move(540, 10);

      expect(t.anvilIcon()).toHaveLength(1);
      expect(t.leftShown()).toEqual([FORGE_TITLE, "blade", ENCHANT_LABEL, FORGE_COLD_LINE]);
      const name = t.texts.find((x) => !x.destroyed && x.content === "blade" && x.x <= t.left.x + t.left.w);
      expect(name?.color).toBe(toCss(palette.rarity.rare));
      // the bag is as it was: the same count, the same order, the laid item's cell drawn faint
      expect(t.shown()).toContain("2 / 30");
      expect(t.bagAlpha(0)).toBe(1);
      expect(t.bagAlpha(1)).toBe(UNAVAILABLE_ALPHA);
      for (const call of [t.onEquip, t.onUnequip, t.onMove, t.onLink]) expect(call).not.toHaveBeenCalled();
    });

    it("should lay by E as by right-click, and show the laid item's tip over the anvil (R6, R10)", () => {
      const t = forgeOnStage([blade]);
      t.move(...t.bagCell(0));
      t.overlay.handleEquipKey();
      expect(t.anvilIcon()).toHaveLength(1);
      t.move(...t.centre(t.forge.anvil));
      expect(t.tipPlaces()).toHaveLength(1);
    });

    it("should ask before laying, laying nothing when refused (R12)", () => {
      const t = forgeOnStage([blade]);
      const mayLay = vi.fn((_item: ItemState) => false);
      t.overlay.mayLay = mayLay;
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      expect(mayLay).toHaveBeenCalledWith(blade);
      expect(t.anvilIcon()).toEqual([]);
      expect(t.leftShown()).toContain(ANVIL_EMPTY_LINE);
      expect(t.bagAlpha(0)).toBe(1);
    });

    it("should swap on a second lay, the first plain in the bag again (R14)", () => {
      const t = forgeOnStage([blade, band]);
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      t.move(...t.bagCell(1));
      t.press(...t.bagCell(1), 2);
      expect(t.anvilIcon()).toHaveLength(1);
      expect(t.leftShown()).toContain("band");
      expect(t.bagAlpha(0)).toBe(1);
      expect(t.bagAlpha(1)).toBe(UNAVAILABLE_ALPHA);
    });

    it.each([
      ["right-click on the anvil", (t: ReturnType<typeof forgeOnStage>) => (t.move(...t.centre(t.forge.anvil)), t.press(...t.centre(t.forge.anvil), 2))],
      ["E on the anvil", (t: ReturnType<typeof forgeOnStage>) => (t.move(...t.centre(t.forge.anvil)), t.overlay.handleEquipKey())],
      ["right-click on the faint cell", (t: ReturnType<typeof forgeOnStage>) => (t.move(...t.bagCell(0)), t.press(...t.bagCell(0), 2))],
      ["E on the faint cell", (t: ReturnType<typeof forgeOnStage>) => (t.move(...t.bagCell(0)), t.overlay.handleEquipKey())],
    ])("should take the laid item back by %s (R15)", (_how, takeBack) => {
      const t = forgeOnStage([blade]);
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      takeBack(t);
      expect(t.anvilIcon()).toEqual([]);
      expect(t.leftShown()).toContain(ANVIL_EMPTY_LINE);
      expect(t.bagAlpha(0)).toBe(1);
    });

    it("should hold a lay while a status line is set (edge states: the load in flight, a take-off in flight)", () => {
      const t = forgeOnStage([blade]);
      t.overlay.setStatus("Fetching your gear...");
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      expect(t.anvilIcon()).toEqual([]);
    });

    it("should empty the anvil on closing, the next forge open showing it empty (R16)", () => {
      const t = forgeOnStage([blade]);
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      t.overlay.hide();
      t.overlay.openForge();
      expect(t.anvilIcon()).toEqual([]);
      expect(t.leftShown()).toContain(ANVIL_EMPTY_LINE);
      expect(t.bagAlpha(0)).toBe(1);
    });

    it("should keep the laid item through a load that still holds it free, and empty the anvil when it does not (R19)", () => {
      const t = forgeOnStage([blade, band]);
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      t.overlay.updateInventory([{ ...blade }, band]);
      expect(t.anvilIcon()).toHaveLength(1);
      expect(t.bagAlpha(0)).toBe(UNAVAILABLE_ALPHA);

      // listed elsewhere: the same ids, so only the anvil's emptying redraws
      t.overlay.updateInventory([{ ...blade, status: "LISTED" }, band]);
      expect(t.anvilIcon()).toEqual([]);
      expect(t.leftShown()).toContain(ANVIL_EMPTY_LINE);
    });

    it("should link a bag item or a worn slot as today, a link press on the anvil doing nothing (R18)", () => {
      const t = forgeOnStage([blade]);
      t.move(...t.bagCell(0));
      t.press(...t.bagCell(0), 2);
      t.pressWith(CTRL_ALT, ...t.centre(t.forge.anvil));
      expect(t.onLink).not.toHaveBeenCalled();
      t.pressWith(CTRL_ALT, ...t.bagCell(0));
      expect(t.onLink).toHaveBeenCalledWith(blade);
      t.pressWith(CTRL_ALT, ...t.slot("head"));
      expect(t.onLink).toHaveBeenLastCalledWith(helm);
      expect(t.anvilIcon()).toHaveLength(1);
    });
  });
});

describe("GearOverlay item standing (FS-18Z5F §H)", () => {
  const charm = item("charm", { rarity: "rare", unsafe: true });
  const ringFind = item("band", { rarity: "rare", unsafe: true });
  const oldRing = item("old-band", { rarity: "rare" });

  it("should edge an unsafe find in oxblood in a bag cell and a worn slot in a run, the rarity edge kept (R36)", () => {
    const inBag = overlayOnStage([charm], worn(), "run");
    expect(inBag.strokes).toContain(palette.unsafeFind);
    expect(inBag.fills).toContain(palette.rarity.rare);

    const wornFind = overlayOnStage([], worn({ ring_1: ringFind }), "run");
    expect(wornFind.strokes).toContain(palette.unsafeFind);
    expect(wornFind.fills).toContain(palette.rarity.rare);
  });

  it("should not edge a safe item in a run (R36)", () => {
    const { strokes, fills } = overlayOnStage(
      [oldRing],
      worn({ ring_1: oldRing }),
      "run",
    );
    expect(strokes).not.toContain(palette.unsafeFind);
    expect(fills).toContain(palette.rarity.rare);
  });

  it("should add the unsafe note to an unsafe find's tip in a run (R36)", () => {
    const { move, cell, slot, shown } = overlayOnStage(
      [charm],
      worn({ ring_1: ringFind }),
      "run",
    );
    move(...cell(0));
    expect(shown()).toContain(UNSAFE_FIND_NOTE);
    move(...slot("ring_1"));
    expect(shown()).toContain(UNSAFE_FIND_NOTE);
  });

  it.each([["field" as const], ["hub" as const]])(
    "should mark nothing on an unsafe find in a %s world (R37)",
    (world) => {
      const { strokes, move, cell, shown } = overlayOnStage(
        [charm],
        worn({ ring_1: ringFind }),
        world,
      );
      expect(strokes).not.toContain(palette.unsafeFind);
      move(...cell(0));
      expect(shown()).not.toContain(UNSAFE_FIND_NOTE);
    },
  );

  it("should dim an IN_RUN item worn or in the bag in the hub, its tip saying it is still in a delve (R38)", () => {
    const helmInRun = item("helm-in-run", {
      armor_slot: "head",
      status: "IN_RUN",
    });
    const bagInRun = item("bag-in-run", { status: "IN_RUN" });
    const { sprites, move, cell, slot, shown } = overlayOnStage(
      [bagInRun],
      worn({ head: helmInRun }),
      "hub",
    );
    const alphaAt = ([x, y]: readonly [number, number]) =>
      sprites.filter((sp) => sp.x === x && sp.y === y).at(-1)?.alpha;
    expect(alphaAt(cell(0))).toBe(UNAVAILABLE_ALPHA);
    expect(alphaAt(slot("head"))).toBe(UNAVAILABLE_ALPHA);
    move(...cell(0));
    expect(shown()).toContain(IN_RUN_NOTE);
    move(...slot("head"));
    expect(shown()).toContain(IN_RUN_NOTE);
  });

  it("should ask before an equip is drawn, leaving everything where it was when refused", () => {
    const { overlay, move, press, cell, onEquip, shown } = overlayOnStage(
      [axe],
      worn({ weapon: sword }),
      "hub",
    );
    const mayEquip = vi.fn(() => false);
    overlay.mayEquip = mayEquip;
    move(...cell(0));
    press(...cell(0), 2);
    expect(mayEquip).toHaveBeenCalledWith(axe, "weapon");
    expect(onEquip).not.toHaveBeenCalled();
    expect(shown()).toContain("1 / 30");
  });

  it("should ask about the very item before an unequip", () => {
    const { overlay, move, slot, onUnequip } = overlayOnStage(
      [],
      worn({ head: helm }),
      "hub",
    );
    const mayUnequip = vi.fn(() => false);
    overlay.mayUnequip = mayUnequip;
    move(...slot("head"));
    overlay.handleEquipKey();
    expect(mayUnequip).toHaveBeenCalledWith(helm);
    expect(onUnequip).not.toHaveBeenCalled();
  });
});

describe("GearOverlay compare (FS-NV54P)", () => {
  /** The "Worn" captions drawn now (upper-cased as the badge is, R14). */
  const captions = (shown: () => string[]) =>
    shown().filter((t) => t === "WORN");

  it("should show the worn weapon's tip captioned Worn while Shift is held over a bag weapon, and take it away on release (R1–2, R14)", () => {
    const { move, cell, shift, shown } = overlayOnStage(
      [sword],
      worn({ weapon: axe }),
    );
    move(...cell(0));
    expect(shown()).toContain("sword");
    expect(shown()).not.toContain("axe");

    shift(true);
    expect(shown()).toEqual(expect.arrayContaining(["sword", "axe", "WORN"]));
    expect(captions(shown)).toHaveLength(1);

    shift(false);
    expect(shown()).toContain("sword");
    expect(shown()).not.toContain("axe");
    expect(captions(shown)).toHaveLength(0);
  });

  it.each([
    ["head", "head"],
    ["chest", "body"],
    ["gloves", "hands"],
    ["legs", "feet"],
  ] as const)(
    "should compare a bag %s piece with what is worn in %s, and add nothing with it empty (R8, R10)",
    (armorSlot, slot) => {
      const piece = item("new-piece", { armor_slot: armorSlot });
      const old = item("old-piece", { armor_slot: armorSlot });
      const wearing = overlayOnStage([piece], worn({ [slot]: old }));
      wearing.move(...wearing.cell(0));
      wearing.shift(true);
      expect(wearing.shown()).toContain("old-piece");
      expect(captions(wearing.shown)).toHaveLength(1);

      const bare = overlayOnStage([piece]);
      bare.move(...bare.cell(0));
      bare.shift(true);
      expect(bare.shown()).toContain("new-piece");
      expect(captions(bare.shown)).toHaveLength(0);
    },
  );

  it("should compare when Shift is already held as the pointer reaches the item (R3)", () => {
    const { move, cell, shift, shown } = overlayOnStage(
      [sword],
      worn({ weapon: axe }),
    );
    shift(true);
    expect(captions(shown)).toHaveLength(0);
    move(...cell(0));
    expect(shown()).toEqual(expect.arrayContaining(["sword", "axe", "WORN"]));
  });

  it.each([
    ["a consumable", item("draught", { healing_amount: 20 })],
    ["armour with no slot", item("plate", { defense_rating: 4 })],
    ["an item of unknown kind", item("relic", { item_type: "relic" })],
  ])("should never compare %s (R9)", (_name, bagItem) => {
    const { move, cell, shift, shown } = overlayOnStage(
      [bagItem],
      worn({
        weapon: axe,
        head: helm,
        consumable_1: item("old-draught", { healing_amount: 10 }),
      }),
    );
    move(...cell(0));
    shift(true);
    expect(shown()).toContain(bagItem.name);
    expect(captions(shown)).toHaveLength(0);
  });

  it("should add nothing under Shift over a worn slot, an empty cell or outside the cells (R7)", () => {
    const { move, cell, slot, shift, shown, camera } = overlayOnStage(
      [sword],
      worn({ weapon: axe }),
    );
    shift(true);
    move(...slot("weapon"));
    expect(shown()).toContain("axe");
    expect(captions(shown)).toHaveLength(0);
    move(...cell(1));
    expect(captions(shown)).toHaveLength(0);
    move(camera.width / 2, camera.height / 2);
    expect(captions(shown)).toHaveLength(0);
  });

  it("should read Shift only while open, leave the scene's own Shift key working after closing, and never capture it (R4–5, R23)", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.updateInventory([sword]);
    overlay.updateEquipment(worn({ weapon: axe }));
    const scenesShift = s.keys.get("SHIFT");
    expect(s.events.listenerCount("update")).toBe(0);

    overlay.show();
    expect(s.events.listenerCount("update")).toBe(1);
    overlay.hide();
    expect(s.events.listenerCount("update")).toBe(0);
    // the key is the scene's (its cursor keys' shift), not the overlay's to take off
    expect(s.keys.get("SHIFT")).toBe(scenesShift);

    s.shift(true);
    expect(scenesShift?.isDown).toBe(true);
    expect(s.shown()).toHaveLength(0);
    s.shift(false);
    expect(scenesShift?.isDown).toBe(false);
    expect(s.captured).toEqual([]);
  });

  it("should compare when the overlay opens under a Shift already held, on the first open and on a reopen (R3)", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.updateInventory([sword]);
    overlay.updateEquipment(worn({ weapon: axe }));
    const { right } = overlayLayout(s.camera.width, s.camera.height);
    const r = gearPanelLayout(right, 1).cells[0].rect;
    const overBag = () => s.move(r.x + r.w / 2, r.y + r.h / 2);

    s.shift(true);
    overlay.show();
    s.frame();
    overBag();
    expect(captions(s.shown)).toHaveLength(1);

    // closed and opened again, Shift never let go
    overlay.hide();
    s.frame();
    overlay.show();
    s.frame();
    overBag();
    expect(captions(s.shown)).toHaveLength(1);
  });

  it("should let go of the worn tips when the keyboard lets go of its keys: on blur, and as the chat input opens (R6)", () => {
    const { move, cell, shift, frame, keyboard, shown } = overlayOnStage(
      [sword],
      worn({ weapon: axe }),
    );
    move(...cell(0));
    shift(true);
    expect(captions(shown)).toHaveLength(1);

    // Phaser's blur reset
    keyboard.resetKeys();
    frame();
    expect(captions(shown)).toHaveLength(0);
    expect(shown()).toContain("sword");

    // the chat input opening: keys let go, the keyboard off, so Shift typed in chat never compares
    shift(true);
    keyboard.resetKeys();
    keyboard.enabled = false;
    frame();
    expect(captions(shown)).toHaveLength(0);
    shift(true);
    expect(captions(shown)).toHaveLength(0);
  });

  it("should compare a bag item in stash mode, and never a stash item (R7, R11)", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    overlay.openStash();
    overlay.updateInventory([sword]);
    overlay.updateEquipment(worn({ weapon: axe }));
    overlay.updateStash([item("spare", { weapon_type: "sword" })]);
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const centre = (r: { x: number; y: number; w: number; h: number }) =>
      [r.x + r.w / 2, r.y + r.h / 2] as const;

    s.shift(true);
    s.move(...centre(gearPanelLayout(right, 1).cells[0].rect));
    expect(s.shown()).toEqual(expect.arrayContaining(["sword", "axe", "WORN"]));

    s.move(...centre(stashPanelLayout(left, 1).cells[0].rect));
    expect(s.shown()).toContain("spare");
    expect(captions(s.shown)).toHaveLength(0);
  });

  it("should build the worn tip from the same view as the worn item's own tip, only the caption added, no delta drawn (R13–16)", () => {
    const find = item("charm-blade", {
      weapon_type: "sword",
      attack_power: 9,
      rarity: "rare",
      unsafe: true,
      required_level: 9,
    });
    const s = overlayOnStage([sword], worn({ weapon: find }), "run");
    s.overlay.setCharacterLevel(3);
    /** The tip texts drawn now: everything shown less the panels' own words. */
    const panels = s.shown();
    const tipTexts = () => {
      const left = [...panels];
      return s.shown().filter((t) => {
        const i = left.indexOf(t);
        if (i < 0) return true;
        left.splice(i, 1);
        return false;
      });
    };

    s.move(...s.slot("weapon"));
    const ownTip = tipTexts();
    expect(ownTip).toContain(UNSAFE_FIND_NOTE);

    s.move(...s.cell(0));
    const itemTip = tipTexts();
    expect(itemTip).not.toContain("WORN");

    s.shift(true);
    expect(tipTexts().sort()).toEqual([...itemTip, "WORN", ...ownTip].sort());
    expect(s.fills).toContain(palette.rarity.rare);
  });

  it("should take the worn tips away on moving to another cell, closing and the scene shutting down (R21)", () => {
    const { overlay, move, cell, shift, shown, events } = overlayOnStage(
      [sword, item("trinket")],
      worn({ weapon: axe }),
    );
    shift(true);
    move(...cell(0));
    expect(captions(shown)).toHaveLength(1);
    move(...cell(1));
    expect(shown()).not.toContain("axe");
    expect(captions(shown)).toHaveLength(0);

    move(...cell(0));
    overlay.hide();
    expect(captions(shown)).toHaveLength(0);
    expect(shown()).toHaveLength(0);

    overlay.show();
    shift(true);
    move(...cell(0));
    expect(captions(shown)).toHaveLength(1);
    events.emit("shutdown");
    expect(shown()).toHaveLength(0);
  });

  it("should rebuild the worn tips from what is worn now on a redraw: a state, a resize, an equip with Shift held (R21–22)", () => {
    const { overlay, move, press, cell, shift, shown, scale, onEquip } =
      overlayOnStage([sword], worn({ weapon: axe }));
    move(...cell(0));
    shift(true);
    expect(shown()).toContain("axe");

    const blade = item("blade", { weapon_type: "sword" });
    overlay.updateEquipment(worn({ weapon: blade }));
    expect(shown()).not.toContain("axe");
    expect(shown()).toContain("blade");
    expect(captions(shown)).toHaveLength(1);

    scale.emit("resize");
    expect(captions(shown)).toHaveLength(1);

    // the sword is worn now and the blade back in the bag, under the pointer: it compares with the sword
    press(...cell(0), 2);
    expect(onEquip).toHaveBeenCalledWith(sword, "weapon");
    expect(shown()).toEqual(expect.arrayContaining(["blade", "sword", "WORN"]));
    expect(captions(shown)).toHaveLength(1);
  });

  it.each([
    ["above the character's level", { required_level: 12 }, undefined],
    ["not available", { status: "LISTED" }, undefined],
    ["under a status line", {}, "Changing your gear..."],
  ] as const)(
    "should still compare a bag item %s (R12)",
    (_name, extra, status) => {
      const s = overlayOnStage(
        [item("great-sword", { weapon_type: "sword", ...extra })],
        worn({ weapon: axe }),
        "hub",
      );
      s.overlay.setCharacterLevel(3);
      if (status) s.overlay.setStatus(status);
      s.move(...s.cell(0));
      s.shift(true);
      expect(s.shown()).toEqual(expect.arrayContaining(["great-sword", "axe"]));
      expect(captions(s.shown)).toHaveLength(1);
    },
  );

  describe("a bag ring (R8, R10, R14, R17)", () => {
    const band = item("band", { item_type: "ring" });
    const leftRing = item("left-ring", { item_type: "ring" });
    const rightRing = item("right-ring", { item_type: "ring" });
    const RING_1 = "WORN · RING 1";
    const RING_2 = "WORN · RING 2";
    /** The ring captions and worn rings drawn now, in the order their tips stand in the row. */
    const ringTexts = (shown: () => string[]) =>
      shown().filter((t) =>
        [RING_1, RING_2, "left-ring", "right-ring", "WORN"].includes(t),
      );

    it.each([
      {
        name: "both rings worn: Ring 1's tip, then Ring 2's",
        gear: { ring_1: leftRing, ring_2: rightRing },
        want: [RING_1, "left-ring", RING_2, "right-ring"],
      },
      {
        name: "only ring_1 worn: its tip alone, its own caption",
        gear: { ring_1: leftRing },
        want: [RING_1, "left-ring"],
      },
      {
        name: "only ring_2 worn: its tip alone, its own caption",
        gear: { ring_2: rightRing },
        want: [RING_2, "right-ring"],
      },
      {
        name: "no ring worn: the hovered ring's tip alone",
        gear: {},
        want: [],
      },
    ])("should compare with what is worn: $name", ({ gear, want }) => {
      const { move, cell, shift, shown } = overlayOnStage(
        [band],
        worn({ weapon: axe, ...gear }),
      );
      move(...cell(0));
      shift(true);
      expect(shown()[shown().indexOf("band") - 1]).not.toMatch(/^WORN/);
      expect(shown().indexOf("band")).toBeLessThan(
        Math.min(...want.map((t) => shown().indexOf(t))),
      );
      expect(ringTexts(shown)).toEqual(want);
      expect(shown()).not.toContain("axe");
    });

    it("should keep the plain Worn caption for a weapon or armour", () => {
      const { move, cell, shift, shown } = overlayOnStage(
        [sword],
        worn({ weapon: axe, ring_1: leftRing, ring_2: rightRing }),
      );
      move(...cell(0));
      shift(true);
      expect(ringTexts(shown)).toEqual(["WORN"]);
    });

    it.each(["ring_1", "ring_2"] as const)(
      "should add nothing under Shift over the worn %s slot (R7)",
      (ringSlot) => {
        const { move, slot, shift, shown } = overlayOnStage(
          [band],
          worn({ ring_1: leftRing, ring_2: rightRing }),
        );
        shift(true);
        move(...slot(ringSlot));
        expect(shown().filter((t) => t.startsWith("WORN"))).toEqual([]);
      },
    );
  });

  it("should hint at Shift: compare between the gesture and the link part, the close part last (R24; FS-KBA4Q R8)", () => {
    expect(GEAR_HINT).toBe(
      "Right-click or E: wear or take off  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close",
    );
    expect(STASH_HINT).toBe(
      "Right-click or E: move between bag and stash, or take off  //  Shift: compare  //  Ctrl+Alt+click: link in chat  //  I, B or Esc: close",
    );
    expect(overlayOnStage().shown()).toContain(GEAR_HINT);
  });
});

describe("GearOverlay purse line (FS-7TGZ3 §A, §B)", () => {
  const TIP = "Available 1,300 · Held in bids 200";

  /** An overlay with the art's resolve recorded, so which icon the line asks for is seen. */
  function purseOnStage(bag: ItemState[] = []) {
    const s = recordingScene(1080, 720);
    const resolve = vi.spyOn(s.art, "resolve");
    const overlay = new GearOverlay(s.scene, s.art);
    const onEquip = vi.fn();
    const onUnequip = vi.fn();
    overlay.onEquip = onEquip;
    overlay.onUnequip = onUnequip;
    overlay.updateInventory(bag);
    const g = gearPanelLayout(overlayLayout(1080, 720).right, bag.length);
    const line = [g.purse.x + 30, g.purse.y + g.purse.h / 2] as const;
    return { ...s, overlay, resolve, onEquip, onUnequip, g, line };
  }

  it("should show the dash under the bag before any purse is known (R10, R12)", () => {
    const { overlay, shown } = purseOnStage();
    overlay.show();
    expect(shown()).toContain("—");
  });

  it("should draw the total beside the coins icon, under the bag grid (R1–3)", () => {
    const { overlay, shown, resolve, texts, sprites, g } = purseOnStage();
    overlay.setPurse({ amount: "1,500", tip: TIP });
    overlay.show();
    expect(shown()).toContain("1,500");
    expect(resolve.mock.calls.map((c) => c[0])).toContain("icon_coins");
    const amount = texts.find((t) => t.content === "1,500" && !t.destroyed)!;
    expect(amount.y).toBeGreaterThanOrEqual(g.purse.y);
    expect(amount.y).toBeLessThanOrEqual(g.purse.y + g.purse.h);
    expect(amount.size).toBe(12);
    const coin = sprites.find(
      (sp) => sp.y >= g.purse.y && sp.y <= g.purse.y + g.purse.h,
    );
    expect(coin).toBeDefined();
    expect(coin!.x).toBeLessThan(amount.x);
  });

  it("should draw a purse set while open at once, and keep it across closing", () => {
    const { overlay, shown } = purseOnStage();
    overlay.show();
    overlay.setPurse({ amount: "42", tip: "Available 42 · Held in bids 0" });
    expect(shown()).toContain("42");
    // the total's dash is gone; the two left are the gem counts', still unread (FS-T60CR R29)
    expect(shown().filter((t) => t === "—")).toHaveLength(2);
    overlay.hide();
    overlay.show();
    expect(shown()).toContain("42");
  });

  it("should show the split on hover and hide it as the pointer leaves (R5–6)", () => {
    const { overlay, shown, move, line } = purseOnStage();
    overlay.setPurse({ amount: "1,500", tip: TIP });
    overlay.show();
    move(...line);
    expect(shown()).toContain(TIP);
    move(540, 360);
    expect(shown()).not.toContain(TIP);
  });

  it("should show no tip over the dash (R7)", () => {
    const { overlay, shown, move, line, texts } = purseOnStage();
    overlay.show();
    const before = texts.length;
    move(...line);
    expect(texts.length).toBe(before);
    expect(shown()).toContain("—");
  });

  it("should take no right-click and no E over the line (R6)", () => {
    const { overlay, move, press, line, onEquip, onUnequip } = purseOnStage([
      sword,
    ]);
    overlay.setPurse({ amount: "1,500", tip: TIP });
    overlay.show();
    move(...line);
    press(...line, 2);
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
    expect(onUnequip).not.toHaveBeenCalled();
  });

  // FS-T60CR §F R29–R30
  it("should show the banked diamonds and fulgurite beside the total, each with its icon, dashes until read", () => {
    const { overlay, texts, fills, g } = purseOnStage();
    const inRow = () =>
      texts.filter(
        (t) => !t.destroyed && t.y >= g.purse.y && t.y <= g.purse.y + g.purse.h,
      );
    overlay.show();
    expect(inRow().map((t) => t.content)).toEqual(["—", "—", "—"]);

    overlay.setPurse({ amount: "1,500", tip: TIP });
    overlay.setGems({ diamonds: "2", fulgurite: "0" });

    const [amount, diamonds, fulgurite] = inRow();
    expect([amount, diamonds, fulgurite].map((t) => t.content)).toEqual(["1,500", "2", "0"]);
    for (const t of [diamonds, fulgurite]) {
      expect(t.x).toBeGreaterThanOrEqual(g.gems.x);
      expect(t.x).toBeLessThan(g.gems.x + g.gems.w);
      expect(t.size).toBe(12);
    }
    expect(diamonds.x).toBeLessThan(fulgurite.x);
    expect(fills).toContain(palette.currency.diamondBody);
    expect(fills).toContain(palette.currency.fulguriteBody);
  });

  it("should show the line in stash mode too (R4)", () => {
    const { overlay, shown } = purseOnStage();
    overlay.setPurse({ amount: "7", tip: "Available 7 · Held in bids 0" });
    overlay.openStash();
    expect(shown()).toEqual(expect.arrayContaining(["STASH", "7"]));
  });
});

describe("GearOverlay listed and settling items (FS-GTNP8)", () => {
  const listedHelm = item("listed-helm", {
    armor_slot: "head",
    status: "LISTED",
  });
  const listedRing = item("listed-ring", { rarity: "rare", status: "LISTED" });
  const settlingAxe = item("settling-axe", {
    weapon_type: "sword",
    status: "PENDING_SETTLEMENT",
  });

  /** The overlay in the hub at the stash chest: `stash` on the left, `bag` and `gear` on the right. */
  function hubOnStage(
    bag: ItemState[] = [],
    gear: EquippedItems = worn(),
    stash?: ItemState[],
    renderScale = 1,
  ) {
    const s = recordingScene(1080, 720, renderScale);
    const overlay = new GearOverlay(s.scene, s.art, "hub");
    if (stash) overlay.openStash();
    overlay.updateInventory(bag);
    overlay.updateEquipment(gear);
    if (stash) overlay.updateStash(stash);
    else overlay.show();
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const gearLayout = gearPanelLayout(right, bag.length);
    const centre = (r: { x: number; y: number; w: number; h: number }) =>
      [r.x + r.w / 2, r.y + r.h / 2] as const;
    const cellRect = (i: number) => gearLayout.cells[i].rect;
    const slotRect = (name: keyof EquippedItems) => gearLayout.slots[name];
    const stashRect = (i: number) =>
      stashPanelLayout(left, stash?.length ?? 0, 0).cells.find(
        (c) => c.index === i,
      )!.rect;
    /** The listed marks drawn, as their corner points. */
    const marks = () =>
      s.triangles
        .filter((t) => !t.destroyed && t.color === palette.listed)
        .map((t) => t.points);
    /** The colour the live text `words` is drawn in. */
    const colorOf = (words: string) =>
      s.texts.filter((t) => !t.destroyed && t.content === words).at(-1)?.color;
    return {
      ...s,
      overlay,
      cellRect,
      slotRect,
      stashRect,
      cell: (i: number) => centre(cellRect(i)),
      slot: (name: keyof EquippedItems) => centre(slotRect(name)),
      stashCell: (i: number) => centre(stashRect(i)),
      marks,
      colorOf,
    };
  }

  it("should draw the listed red from the palette's danger channel, the unsafe edge's lifted oxblood (R4)", () => {
    expect(palette.listed).toBe(palette.unsafeFind);
  });

  it("should mark a listed bag item, a listed worn item and a settling stash item in its well's top-right corner (R5)", () => {
    const { marks, cellRect, slotRect, stashRect } = hubOnStage(
      [listedRing],
      worn({ head: listedHelm }),
      [settlingAxe],
    );
    expect(marks()).toEqual(
      expect.arrayContaining([
        [...listedMark(cellRect(0))],
        [...listedMark(slotRect("head"))],
        [...listedMark(stashRect(0))],
      ]),
    );
    expect(marks()).toHaveLength(3);
  });

  it("should draw the mark over the faint icon, so the fading never hides it (R5, R9)", () => {
    const { triangles, sprites, cellRect } = hubOnStage([listedRing]);
    const r = cellRect(0);
    const icon = sprites.find(
      (sp) => sp.x === r.x + r.w / 2 && sp.y === r.y + r.h / 2,
    )!;
    const mark = triangles.find((t) => t.color === palette.listed)!;
    expect(icon.alpha).toBe(UNAVAILABLE_ALPHA);
    expect(mark.seq).toBeGreaterThan(icon.seq);
  });

  it("should keep the rarity edge beside the mark (R6)", () => {
    const { fills, marks } = hubOnStage([listedRing]);
    expect(marks()).toHaveLength(1);
    expect(fills).toContain(palette.rarity.rare);
  });

  it("should mark the same wells at render scale 2, in logical units (R7)", () => {
    const { marks, cellRect } = hubOnStage([listedRing], worn(), undefined, 2);
    expect(marks()).toEqual([[...listedMark(cellRect(0))]]);
  });

  it("should mark no free, in-delve or status-less item in the hub (R8)", () => {
    const { marks } = hubOnStage(
      [
        item("free", { status: "AVAILABLE" }),
        item("old"),
        item("away", { status: "IN_RUN" }),
      ],
      worn({ head: item("held", { armor_slot: "head", status: "IN_ESCROW" }) }),
      [item("stored", { status: "AVAILABLE" })],
    );
    expect(marks()).toEqual([]);
  });

  it("should mark no unsafe find in a run (R8)", () => {
    const { triangles } = overlayOnStage(
      [item("charm", { unsafe: true })],
      worn(),
      "run",
    );
    expect(triangles.filter((t) => t.color === palette.listed)).toEqual([]);
  });

  it("should say a listed item is on the Bazaar, in red, in a bag, worn and stash tip (R4)", () => {
    const { move, cell, slot, stashCell, shown, colorOf } = hubOnStage(
      [listedRing],
      worn({ head: listedHelm }),
      [item("listed-cloak", { armor_slot: "chest", status: "LISTED" })],
    );
    for (const at of [cell(0), slot("head"), stashCell(0)]) {
      move(...at);
      expect(shown()).toContain(LISTED_NOTE);
      expect(colorOf(LISTED_NOTE)).toBe(toCss(palette.listed));
    }
  });

  it("should say a settling item's sale is settling, in red (R4)", () => {
    const { move, cell, shown, colorOf } = hubOnStage([settlingAxe]);
    move(...cell(0));
    expect(shown()).toContain(SETTLING_NOTE);
    expect(colorOf(SETTLING_NOTE)).toBe(toCss(palette.listed));
  });

  it("should keep the in-delve note in the label tone (R4)", () => {
    const { move, cell, colorOf } = hubOnStage([
      item("away", { status: "IN_RUN" }),
    ]);
    move(...cell(0));
    expect(colorOf(IN_RUN_NOTE)).toBe(toCss(palette.hudLabel));
  });

  it("should carry the note on a listed worn item's Shift-compare tip (R14)", () => {
    const listedSword = item("listed-sword", {
      weapon_type: "sword",
      status: "LISTED",
    });
    const { move, cell, shift, shown } = hubOnStage(
      [axe],
      worn({ weapon: listedSword }),
    );
    move(...cell(0));
    shift(true);
    expect(shown()).toContain(LISTED_NOTE);
  });
});

// FS-HRH2J § Change: Character and inventory apart (owner 2026-11-12: "道具欄跟角色面板拆開顯示 角色面板維持快捷鍵C
// 道具欄是I", "這兩個右上角都要多加X關閉按鈕"). I-3EBCA-4.
describe("GearOverlay, the inventory and the character panel apart (FS-HRH2J § Change C1–C9, C14)", () => {
  const ignis = { username: "Ignis", class: "mage", level: 3 };

  function apartOnStage(bag: ItemState[] = [sword], gear = worn({ head: helm })) {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    const onEquip = vi.fn();
    const onMove = vi.fn();
    overlay.onEquip = onEquip;
    overlay.onMove = onMove;
    overlay.updateCharacter(ignis);
    overlay.updateInventory(bag);
    overlay.updateEquipment(gear);
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const centre = (r: { x: number; y: number; w: number; h: number }) =>
      [r.x + r.w / 2, r.y + r.h / 2] as const;
    const closeOf = (panel: typeof left) => centre(panelClose(panel));
    return { ...s, overlay, onEquip, onMove, left, right, centre, closeOf };
  }

  it("should open the inventory alone: the slots, the bag and its title, no stats (C1, C14)", () => {
    const { overlay, shown, left, right } = apartOnStage();
    overlay.show();
    expect(shown()).toEqual(expect.arrayContaining(["INVENTORY", "BAG", "1 / 30"]));
    expect(shown()).not.toContain("CHARACTER");
    expect(shown()).not.toContain("Ignis");
    expect(shown()).not.toContain("GEAR");
    expect(overlay.isInventoryOpen()).toBe(true);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(overlay.covers(right.x + 10, right.y + 10)).toBe(true);
    expect(overlay.covers(left.x + 10, left.y + 10)).toBe(false);
  });

  it("should open the character panel alone: the stats, no slots and no bag (C1)", () => {
    const { overlay, shown, left, right } = apartOnStage();
    overlay.toggleCharacter();
    expect(shown()).toEqual(expect.arrayContaining(["CHARACTER", "Ignis", "FROM GEAR"]));
    expect(shown()).not.toContain("INVENTORY");
    expect(shown()).not.toContain("BAG");
    expect(shown()).not.toContain("HEAD");
    expect(overlay.isVisible()).toBe(true);
    expect(overlay.isInventoryOpen()).toBe(false);
    expect(overlay.isCharacterOpen()).toBe(true);
    expect(overlay.covers(left.x + 10, left.y + 10)).toBe(true);
    expect(overlay.covers(right.x + 10, right.y + 10)).toBe(false);
  });

  it("should open either with the other, and close each on its own toggle, keeping its handlers until both are closed (C1)", () => {
    const { overlay, shown, input } = apartOnStage();
    overlay.show();
    overlay.toggleCharacter();
    expect(shown()).toEqual(expect.arrayContaining(["INVENTORY", "CHARACTER", "Ignis", "BAG"]));
    expect(input.listenerCount("pointerdown")).toBe(1);

    overlay.toggle();
    expect(overlay.isInventoryOpen()).toBe(false);
    expect(shown()).toContain("Ignis");
    expect(shown()).not.toContain("BAG");
    expect(input.listenerCount("pointerdown")).toBe(1);

    overlay.toggleCharacter();
    expect(overlay.isVisible()).toBe(false);
    expect(shown()).not.toContain("Ignis");
    expect(input.listenerCount("pointerdown")).toBe(0);
  });

  it("should close both on hide, as Esc and Q do (C3)", () => {
    const { overlay, input, scale } = apartOnStage();
    overlay.show();
    overlay.toggleCharacter();
    overlay.hide();
    expect(overlay.isInventoryOpen()).toBe(false);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(input.listenerCount("pointerdown")).toBe(0);
    expect(scale.listenerCount("resize")).toBe(0);
  });

  // the bone hand over it, no cursor of its own: the owner, 2026-11-14, 「所有hover鼠標都要維持骨手」
  // (FS-KYPQ9 § Change: Every hover keeps the bone hand)
  it("should draw an × at each open panel's top right, amber under the bone hand, brighter under the pointer (C4)", () => {
    const { overlay, texts, zones, move, left, right, closeOf } = apartOnStage();
    overlay.show();
    overlay.toggleCharacter();
    const crosses = () => texts.filter((t) => t.content === "×" && !t.destroyed);
    expect(crosses()).toHaveLength(2);
    for (const panel of [left, right]) {
      const box = panelClose(panel);
      expect(box).toEqual({ x: panel.x + panel.w - 12 - 24, y: panel.y + 12, w: 24, h: 24 });
      expect(crosses().some((t) => t.x === box.x + 12 && t.y === box.y + 12 && t.size === 22)).toBe(true);
      expect(zones.some((z) => !z.destroyed && z.hand === false && z.x === box.x && z.y === box.y)).toBe(true);
    }
    expect(crosses().every((t) => t.color === toCss(palette.interactable))).toBe(true);

    move(...closeOf(right));
    const lit = crosses().filter((t) => t.color === toCss(palette.interactableBright));
    expect(lit).toHaveLength(1);
    expect(lit[0].x).toBe(panelClose(right).x + 12);
  });

  it("should close only the inventory on its × and only the character panel on its own (C4)", () => {
    const { overlay, press, left, right, closeOf, zones } = apartOnStage();
    overlay.show();
    overlay.toggleCharacter();
    press(...closeOf(right), 0);
    expect(overlay.isInventoryOpen()).toBe(false);
    expect(overlay.isCharacterOpen()).toBe(true);
    // the closed panel's × goes with it
    expect(zones.filter((z) => !z.destroyed && z.x === panelClose(right).x)).toHaveLength(0);

    overlay.show();
    press(...closeOf(left), 0);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(overlay.isInventoryOpen()).toBe(true);

    press(...closeOf(right), 0);
    expect(overlay.isVisible()).toBe(false);
    expect(zones.every((z) => z.destroyed)).toBe(true);
  });

  it("should take no right-press over the character panel as an equip, and no E while only it is open (C7)", () => {
    const { overlay, onEquip, press, move, left } = apartOnStage();
    overlay.toggleCharacter();
    move(left.x + left.w / 2, left.y + left.h / 2);
    press(left.x + left.w / 2, left.y + left.h / 2, 2);
    overlay.handleEquipKey();
    expect(onEquip).not.toHaveBeenCalled();
  });

  it("should still wear a hovered bag item on right-click and E with both open (§B R16 unchanged)", () => {
    const { overlay, onEquip, press, move, right } = apartOnStage();
    overlay.toggleCharacter();
    overlay.show();
    const cell = gearPanelLayout(right, 1).cells[0].rect;
    move(cell.x + 4, cell.y + 4);
    press(cell.x + 4, cell.y + 4, 2);
    expect(onEquip).toHaveBeenCalledWith(sword, "weapon");
  });

  it("should close an open character panel as the stash opens, and refuse it while the stash is open (C9)", () => {
    const { overlay, shown } = apartOnStage();
    overlay.toggleCharacter();
    overlay.openStash();
    expect(overlay.isStashOpen()).toBe(true);
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(shown()).toContain("STASH");
    expect(shown()).not.toContain("CHARACTER");
    expect(shown()).not.toContain("Ignis");

    overlay.toggleCharacter();
    expect(overlay.isCharacterOpen()).toBe(false);
    expect(shown()).not.toContain("Ignis");
  });

  it("should not open the stash over an open inventory, as before", () => {
    const { overlay } = apartOnStage();
    overlay.show();
    overlay.openStash();
    expect(overlay.isStashOpen()).toBe(false);
  });

  it("should end stash mode on either ×, the next open the inventory alone (C9, FS-VPD8Y R37)", () => {
    for (const side of ["left", "right"] as const) {
      const s = apartOnStage();
      s.overlay.openStash();
      s.press(...s.closeOf(s[side]), 0);
      expect(s.overlay.isVisible()).toBe(false);
      expect(s.overlay.isStashOpen()).toBe(false);
      s.overlay.show();
      expect(s.shown()).toContain("INVENTORY");
      expect(s.shown()).not.toContain("STASH");
      expect(s.shown()).not.toContain("Ignis");
    }
  });

  it("should lay out both again on a resize, and close both when the scene shuts down", () => {
    const { overlay, scale, events } = apartOnStage();
    overlay.show();
    overlay.toggleCharacter();
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    scale.emit("resize");
    const { left, right } = overlayLayout(1280, 720);
    expect(overlay.covers(left.x + 2, left.y + 2)).toBe(true);
    expect(overlay.covers(right.x + 2, right.y + 2)).toBe(true);
    events.emit("shutdown");
    expect(overlay.isVisible()).toBe(false);
  });

  // FS-WDM0X S9: the panels' × is the overlay's own input, so it runs through the scene's wrapper,
  // which reads the windows before and after it; nothing the scene asks of the overlay does
  it("should run each panel's × through the wrapper it was given, and nothing the scene asks (FS-WDM0X S9)", () => {
    const s = recordingScene();
    const seen: string[] = [];
    let overlay: GearOverlay | undefined;
    const panels = () => `${overlay?.isInventoryOpen()}/${overlay?.isCharacterOpen()}`;
    const wrapper = {
      act: vi.fn((run: () => void) => {
        seen.push(`before ${panels()}`);
        run();
        seen.push(`after ${panels()}`);
      }),
    };
    overlay = new GearOverlay(s.scene, s.art, undefined, wrapper);
    const { left, right } = overlayLayout(s.camera.width, s.camera.height);
    const closeOf = (panel: typeof left) => {
      const r = panelClose(panel);
      return [r.x + r.w / 2, r.y + r.h / 2] as const;
    };
    overlay.show();
    overlay.toggleCharacter();

    s.press(...closeOf(right), 0);
    s.press(...closeOf(left), 0);

    expect(seen).toEqual(["before true/true", "after false/true", "before false/true", "after false/false"]);
    overlay.toggle();
    overlay.toggleCharacter();
    overlay.hide();
    expect(wrapper.act).toHaveBeenCalledTimes(2);
  });
});

describe("GearOverlay in the party panel's frame (FS-HRH2J § Change C16)", () => {
  it("should draw each open panel, the stash's too, with the party panel's frame drawing", () => {
    const frame = vi.mocked(drawPanelFrame);
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    const { left, right } = overlayLayout(1080, 720);
    const asFrame = (r: typeof left) => ({ x: r.x, y: r.y, width: r.w, height: r.h });
    frame.mockClear();
    overlay.show();
    expect(frame.mock.calls.map((c) => c[2])).toEqual([asFrame(right)]);
    frame.mockClear();
    overlay.toggleCharacter();
    expect(frame.mock.calls.map((c) => c[2])).toEqual([asFrame(left), asFrame(right)]);
    overlay.hide();
    frame.mockClear();
    overlay.openStash();
    expect(frame.mock.calls.map((c) => c[2])).toEqual([asFrame(left), asFrame(right)]);
  });
});

// The owner, 2026-11-12: "每個ui視窗的標題都不同位置 都統一放在中間的樣式好了 大小顏色也一樣", "全大寫也統一":
// the inventory's, the character panel's and the stash's titles through the shared drawing
// (FS-3EBCA R20, R22). I-3EBCA-9.
describe("GearOverlay's titles, shared (FS-3EBCA R20, R22)", () => {
  it("should title each open panel, the stash's too, with the one title drawing over that panel", () => {
    const title = vi.mocked(drawPanelTitle);
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    const { left, right } = overlayLayout(1080, 720);
    const asFrame = (r: typeof left) => ({ x: r.x, y: r.y, width: r.w, height: r.h });
    const calls = () => title.mock.calls.map((c) => [c[1], c[2]]);
    title.mockClear();
    overlay.show();
    expect(calls()).toEqual([[asFrame(right), "INVENTORY"]]);
    title.mockClear();
    overlay.toggleCharacter();
    expect(calls()).toEqual([
      [asFrame(left), "CHARACTER"],
      [asFrame(right), "INVENTORY"],
    ]);
    overlay.hide();
    title.mockClear();
    overlay.openStash();
    expect(calls()).toEqual([
      [asFrame(left), "STASH"],
      [asFrame(right), "INVENTORY"],
    ]);
  });
});

// FS-3EBCA R8 (owner 2026-11-12: "開道具欄跟角色欄時開不了隊伍"): the party panel opens over the open
// inventory and character panel. Both are the UI scene's now (FS-TQZ5J § Change: Phase 3, R59, R60): the
// overlay stands a ground under each open panel, and acts on a move, a press or the wheel only when no
// other UI piece is the top object under the pointer (Phaser's `over`).
describe("GearOverlay's grounds and its own top object (FS-3EBCA R8; FS-TQZ5J § Change: Phase 3, R59, R60)", () => {
  /** Another UI piece's object, as Phaser lists one over the overlay. */
  const other = { name: "party-panel-ground" };

  it("should stand an interactive ground at 1100 over each open panel, none over the clear band, no hand cursor", () => {
    const env = overlayOnStage([axe]);
    env.overlay.toggleCharacter();
    const layout = overlayLayout(1080, 720);
    const grounds = env.zones.filter((z) => !z.destroyed && z.interactive && z.depth === 1100);
    expect(grounds.map((z) => [z.x, z.y, z.w, z.h]).sort()).toEqual(
      [
        [layout.left.x, layout.left.y, layout.left.w, layout.left.h],
        [layout.right.x, layout.right.y, layout.right.w, layout.right.h],
      ].sort(),
    );
    expect(grounds.every((z) => !z.hand)).toBe(true);

    env.overlay.toggleCharacter();
    expect(env.zones.filter((z) => !z.destroyed && z.depth === 1100)).toHaveLength(1);
    env.overlay.hide();
    expect(env.zones.filter((z) => !z.destroyed && z.depth === 1100)).toEqual([]);
  });

  it("should neither light nor tip a bag item on a move while another UI piece is over it", () => {
    const env = overlayOnStage([axe], worn(), "field");
    env.move(...env.cell(0), [other]);
    expect(env.shown()).not.toContain("axe");
    // over its own ground the same move tips it, and over nothing of the UI scene's (a world press) too
    env.move(...env.cell(0));
    expect(env.shown()).toContain("axe");
    env.move(...env.cell(0), [other]);
    env.move(...env.cell(0), []);
    expect(env.shown()).toContain("axe");
  });

  it("should not take E for the item under another UI piece the pointer moved onto", () => {
    const env = overlayOnStage([axe], worn(), "field");
    env.move(...env.cell(0), [other]);
    env.overlay.handleEquipKey();
    expect(env.onEquip).not.toHaveBeenCalled();
  });

  it("should act on a press only on its own: a right-press on its ground wears the item, one under another piece nothing", () => {
    const env = overlayOnStage([axe], worn(), "field");
    env.press(...env.cell(0), 2, [other]);
    env.press(...env.cell(0), 2, []);
    expect(env.onEquip).not.toHaveBeenCalled();
    env.press(...env.cell(0), 2);
    expect(env.onEquip).toHaveBeenCalledTimes(1);

    const box = panelClose(overlayLayout(1080, 720).right);
    env.press(box.x + box.w / 2, box.y + box.h / 2, 0, [other]);
    expect(env.overlay.isInventoryOpen()).toBe(true);
    env.press(box.x + box.w / 2, box.y + box.h / 2, 0);
    expect(env.overlay.isInventoryOpen()).toBe(false);
  });
});

describe("GearOverlay link press (FS-KBA4Q §A R1–R6)", () => {
  function linking(bag: ItemState[] = [sword, axe], gear: EquippedItems = worn({ head: helm })) {
    const s = overlayOnStage(bag, gear);
    const onLink = vi.fn();
    s.overlay.onLink = onLink;
    return { ...s, onLink };
  }

  it.each([
    ["Ctrl+Alt", CTRL_ALT],
    ["Meta+Alt", META_ALT],
    ["Ctrl+Alt+Shift", { ...CTRL_ALT, shiftKey: true }],
    ["Ctrl+Meta+Alt", { ...CTRL_ALT, metaKey: true }],
  ])("should link the bag item under a %s left-press, and wear nothing (R1, R5)", (_name, keys) => {
    const { pressWith, cell, onLink, onEquip, onUnequip, overlay } = linking();
    pressWith(keys, ...cell(1));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(onLink).toHaveBeenCalledWith(axe);
    expect(onEquip).not.toHaveBeenCalled();
    expect(onUnequip).not.toHaveBeenCalled();
    expect(overlay.isInventoryOpen()).toBe(true);
  });

  it("should link a worn item and take nothing off (R2, R5)", () => {
    const { pressWith, slot, onLink, onUnequip } = linking();
    pressWith(CTRL_ALT, ...slot("head"));
    expect(onLink).toHaveBeenCalledWith(helm);
    expect(onUnequip).not.toHaveBeenCalled();
  });

  it.each([
    ["Ctrl alone", { ctrlKey: true }],
    ["Alt alone", { altKey: true }],
    ["Meta alone", { metaKey: true }],
    ["Ctrl+Meta", { ctrlKey: true, metaKey: true }],
    ["Shift alone", { shiftKey: true }],
    ["nothing", {}],
  ])("should link nothing on a left-press with %s held: a plain left-press still does nothing (R5)", (_name, keys) => {
    const { pressWith, press, cell, onLink, onEquip } = linking();
    pressWith(keys, ...cell(0));
    press(...cell(0), 0);
    expect(onLink).not.toHaveBeenCalled();
    expect(onEquip).not.toHaveBeenCalled();
  });

  it.each([
    ["Ctrl+Alt", CTRL_ALT],
    ["Meta+Alt", META_ALT],
  ])("should neither link nor wear or take off on a right-press with %s held (R6)", (_name, keys) => {
    const { pressWith, cell, slot, onLink, onEquip, onUnequip } = linking();
    pressWith(keys, ...cell(0), 2);
    pressWith(keys, ...slot("head"), 2);
    expect(onLink).not.toHaveBeenCalled();
    expect(onEquip).not.toHaveBeenCalled();
    expect(onUnequip).not.toHaveBeenCalled();
  });

  it("should still wear on a plain right-press and on one with only Ctrl held", () => {
    const { pressWith, press, cell, onEquip, onLink } = linking();
    pressWith({ ctrlKey: true }, ...cell(0), 2);
    expect(onEquip).toHaveBeenCalledTimes(1);
    press(...cell(0), 2);
    expect(onEquip).toHaveBeenCalledTimes(2);
    expect(onLink).not.toHaveBeenCalled();
  });

  it("should do nothing on a link press on an empty cell, an empty slot or the panel's ground (R5)", () => {
    const { pressWith, cell, slot, onLink, overlay } = linking([sword]);
    const right = overlayLayout(1080, 720).right;
    const empty = gearPanelLayout(right, 1).cells[5].rect;
    pressWith(CTRL_ALT, empty.x + empty.w / 2, empty.y + empty.h / 2);
    pressWith(CTRL_ALT, ...slot("weapon"));
    pressWith(CTRL_ALT, right.x + 3, right.y + right.h - 3);
    expect(onLink).not.toHaveBeenCalled();
    expect(overlay.isInventoryOpen()).toBe(true);
    // and the item beside them still links
    pressWith(CTRL_ALT, ...cell(0));
    expect(onLink).toHaveBeenCalledWith(sword);
  });

  it("should close nothing on a link press on the ×, which a plain left-press still closes (R5)", () => {
    const { pressWith, press, onLink, overlay } = linking();
    const box = panelClose(overlayLayout(1080, 720).right);
    pressWith(CTRL_ALT, box.x + box.w / 2, box.y + box.h / 2);
    pressWith(META_ALT, box.x + box.w / 2, box.y + box.h / 2);
    expect(overlay.isInventoryOpen()).toBe(true);
    expect(onLink).not.toHaveBeenCalled();
    press(box.x + box.w / 2, box.y + box.h / 2, 0);
    expect(overlay.isInventoryOpen()).toBe(false);
  });

  it("should not link an item under another UI piece drawn over the overlay", () => {
    const { pressWith, cell, onLink } = linking();
    pressWith(CTRL_ALT, ...cell(0), 0, [{}]);
    expect(onLink).not.toHaveBeenCalled();
  });

  it("should link while a status line holds the bag's changes, and a dimmed item like any other (R2)", () => {
    const listed = item("listed", { weapon_type: "sword", status: "LISTED" } as Partial<ItemState>);
    const { pressWith, cell, onLink, overlay } = linking([listed]);
    overlay.setStatus("Saving…");
    pressWith(CTRL_ALT, ...cell(0));
    expect(onLink).toHaveBeenCalledWith(listed);
  });

  it("should link a stash item and a bag item in stash mode, and move neither (R2, R5)", () => {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art);
    const onLink = vi.fn();
    const onMove = vi.fn();
    overlay.onLink = onLink;
    overlay.onMove = onMove;
    overlay.openStash();
    overlay.updateInventory([sword]);
    overlay.updateEquipment(worn());
    overlay.updateStash([axe]);
    const { left, right } = overlayLayout(1080, 720);
    const stashed = stashPanelLayout(left, 1, 0).cells[0].rect;
    const bagged = gearPanelLayout(right, 1).cells[0].rect;
    s.pressWith(META_ALT, stashed.x + stashed.w / 2, stashed.y + stashed.h / 2);
    s.pressWith(CTRL_ALT, bagged.x + bagged.w / 2, bagged.y + bagged.h / 2);
    expect(onLink.mock.calls).toEqual([[axe], [sword]]);
    expect(onMove).not.toHaveBeenCalled();
    // with the modifiers held the right button moves nothing either (R6)
    s.pressWith(CTRL_ALT, stashed.x + stashed.w / 2, stashed.y + stashed.h / 2, 2);
    expect(onMove).not.toHaveBeenCalled();
  });
});

// FS-KBA4Q review (round 1): the chat's text field is a browser element, above every canvas tip, and it
// stays shown with the gear open, so the overlay's tips keep clear of where the UI scene says it stands
/** The item tips' band, above every panel. */
const TIP_DEPTH = 2200;

describe("GearOverlay tips keeping clear of the chat's shown text field", () => {
  const tipOf = (item: ItemState, caption?: string) => {
    const { width, height } = buildItemTip(recordingScene().scene, itemView(item), caption ? { caption } : {});
    return { width, height };
  };
  /** A place the tip row at `at` would lie over: across its foot. */
  const across = (at: { x: number; y: number }, size: { height: number }) => ({
    x: at.x + 10,
    y: at.y + size.height - 20,
    width: 100,
    height: 30,
  });

  it("should stand an item tip beside the pointer with no place to keep clear of, and clear of one it is told", () => {
    const s = overlayOnStage([sword]);
    const [x, y] = s.cell(0);
    const size = tipOf(sword);
    s.move(x, y);
    const [beside] = itemTipRow([size], { x, y }, viewport);
    expect(s.tipPlaces()).toEqual([beside]);

    const field = across(beside, size);
    s.overlay.tipsAvoid = () => field;
    s.move(x + 1, y);

    const [clear] = itemTipRow([size], { x: x + 1, y }, viewport, field);
    expect(s.tipPlaces()).toEqual([clear]);
    expect(clear.y + size.height).toBeLessThanOrEqual(field.y);
  });

  it("should stand the tip beside the pointer again once the field is hidden", () => {
    const s = overlayOnStage([sword]);
    const [x, y] = s.cell(0);
    const size = tipOf(sword);
    const [beside] = itemTipRow([size], { x, y }, viewport);
    let field: ReturnType<typeof across> | null = across(beside, size);
    s.overlay.tipsAvoid = () => field;
    s.move(x, y);
    expect(s.tipPlaces()).not.toEqual([beside]);

    field = null;
    s.move(x, y);

    expect(s.tipPlaces()).toEqual([beside]);
  });

  it("should keep the whole compare row clear of it", () => {
    const s = overlayOnStage([sword], worn({ weapon: axe }));
    const [x, y] = s.cell(0);
    s.shift(true);
    s.frame();
    s.move(x, y);
    const unmoved = s.tipPlaces();
    expect(unmoved).toHaveLength(2);
    const field = { x: unmoved[1].x + 10, y: unmoved[1].y + 20, width: 60, height: 30 };
    s.overlay.tipsAvoid = () => field;

    s.move(x + 1, y);

    const row = s.tipPlaces();
    expect(row).toHaveLength(2);
    expect(row[0].y).toBe(row[1].y);
    // raised whole, above the place
    expect(row[0].y).toBeLessThan(unmoved[0].y);
  });
});

describe("GearOverlay trash and drag (FS-DQ0VV §A R1–R6, §B R7–R15)", () => {
  const ring = item("ring", { ring_tier: 1, status: "AVAILABLE" } as Partial<ItemState>);
  const listed = item("listed", { weapon_type: "sword", status: "LISTED" });

  /** The overlay in `world`, opened as `mode` opens it, a bag of `bag`, the destroy hooks recorded. */
  function onStage(world: WorldType | undefined = "hub", bag: ItemState[] = [sword, axe], mode: "plain" | "stash" | "forge" = "plain") {
    const s = recordingScene();
    const overlay = new GearOverlay(s.scene, s.art, world);
    const onDestroyAsk = vi.fn();
    const onEquip = vi.fn();
    const onLink = vi.fn();
    Object.assign(overlay, { onDestroyAsk, onEquip, onLink });
    overlay.updateEquipment(worn({ head: helm }));
    if (mode === "stash") overlay.openStash();
    else if (mode === "forge") overlay.openForge();
    else overlay.show();
    overlay.updateInventory(bag);
    if (mode === "stash") overlay.updateStash([ring]);
    const right = overlayLayout(1080, 720).right;
    const g = () => gearPanelLayout(right, bag.length);
    const centre = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
    const cell = (index: number) => centre(g().cells[index].rect);
    const trash = () => centre(g().trash);
    const live = () => s.sprites.filter((x) => !x.destroyed);
    /** The ghost: the one live icon at the drag's alpha. */
    const ghost = () => live().filter((x) => x.alpha === 0.6);
    /** A left press on `from`, then a move to `to` with the button down. */
    const drag = (from: readonly [number, number], to: readonly [number, number]) => {
      s.press(...from, 0);
      s.move(...to);
    };
    return { ...s, overlay, onDestroyAsk, onEquip, onLink, g, cell, trash, live, ghost, drag, right };
  }
  const past = (at: readonly [number, number], d = DRAG_THRESHOLD + 1) => [at[0] + d, at[1]] as const;

  it.each([
    ["the hub", "hub", "plain"],
    ["a field", "field", "plain"],
    ["stash mode", "hub", "stash"],
    ["forge mode", "hub", "forge"],
    ["a run", "run", "plain"],
  ] as const)("should draw the trash in %s, in bronze, its label on a rest (R1, R3, R5)", (_name, world, mode) => {
    const s = onStage(world, [sword], mode);
    expect(s.strokes).toContain(BRONZE.idle.tint);
    s.move(...s.trash());
    expect(s.shown()).toContain(TRASH_LABEL);
    s.move(...s.cell(0));
    expect(s.shown()).not.toContain(TRASH_LABEL);
  });

  it("should draw the trash in a field world too, and drag to it there (the owner, 2026-12-02, in place of R6)", () => {
    const s = onStage("field");
    expect(s.strokes).toContain(BRONZE.idle.tint);
    s.move(...s.trash());
    expect(s.shown()).toContain(TRASH_LABEL);
    s.drag(s.cell(0), s.trash());
    expect(s.ghost()).toHaveLength(1);
    s.release(...s.trash());
    expect(s.onDestroyAsk).toHaveBeenCalledWith(sword);
  });

  it("should drag a ghost of a bag item once a left press moves past 6 px, its cell faint, tips and ring hidden (R7, R9)", () => {
    const s = onStage();
    s.move(...s.cell(1));
    expect(s.tipPlaces()).toHaveLength(1);
    s.drag(s.cell(1), past(s.cell(1)));
    expect(s.ghost()).toHaveLength(1);
    expect(s.ghost()[0]).toMatchObject({ x: past(s.cell(1))[0], y: past(s.cell(1))[1] });
    expect(s.ghost()[0].depth).toBeGreaterThan(GEAR_OVERLAY_DEPTH + 2);
    const [cx, cy] = s.cell(1);
    expect(s.live().find((x) => x.x === cx && x.y === cy)?.alpha).toBe(UNAVAILABLE_ALPHA);
    expect(s.tipPlaces()).toHaveLength(0);
    // the ghost follows the pointer
    s.move(500, 300);
    expect(s.ghost()[0]).toMatchObject({ x: 500, y: 300 });
    expect(s.tipPlaces()).toHaveLength(0);
  });

  // review nit: only the left button's release ends a drag; a right or middle one while it is on does nothing
  it.each([
    ["right", 2],
    ["middle", 1],
  ])("should keep a drag on through a %s button's release, the left one still ending it (R10, R15)", (_name, button) => {
    const s = onStage();
    s.drag(s.cell(0), s.trash());
    s.release(...s.trash(), undefined, button);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.ghost()).toHaveLength(1);
    s.release(...s.trash());
    expect(s.onDestroyAsk).toHaveBeenCalledWith(sword);
    expect(s.ghost()).toHaveLength(0);
  });

  it("should take a press that moves 6 px or less for a plain left click, which does nothing (R7)", () => {
    const s = onStage();
    s.drag(s.cell(0), past(s.cell(0), DRAG_THRESHOLD));
    expect(s.ghost()).toHaveLength(0);
    s.release(...past(s.cell(0), DRAG_THRESHOLD));
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
    // a move after the release drags nothing
    s.move(...s.trash());
    expect(s.ghost()).toHaveLength(0);
  });

  it("should drag nothing from a worn slot, a stash cell, the anvil or an empty cell (R8)", () => {
    const plain = onStage("hub", [sword]);
    const slot = gearPanelLayout(plain.right, 1).slots.head;
    plain.drag([slot.x + 5, slot.y + 5], plain.trash());
    plain.release(...plain.trash());
    plain.drag(plain.cell(3), plain.trash());
    plain.release(...plain.trash());
    expect(plain.ghost()).toHaveLength(0);
    expect(plain.onDestroyAsk).not.toHaveBeenCalled();

    const stash = onStage("hub", [sword], "stash");
    const stashed = stashPanelLayout(overlayLayout(1080, 720).left, 1).cells[0].rect;
    stash.drag([stashed.x + 5, stashed.y + 5], stash.trash());
    stash.release(...stash.trash());
    expect(stash.onDestroyAsk).not.toHaveBeenCalled();

    const forge = onStage("hub", [sword], "forge");
    forge.press(...forge.cell(0), 2);
    const anvil = forgePanelLayout(overlayLayout(1080, 720).left).anvil;
    forge.drag([anvil.x + 5, anvil.y + 5], forge.trash());
    forge.release(...forge.trash());
    expect(forge.onDestroyAsk).not.toHaveBeenCalled();
  });

  it.each([
    ["Ctrl+Alt", CTRL_ALT],
    ["Meta+Alt", META_ALT],
  ])("should link on a %s press and never drag, even as the pointer then moves (R14)", (_name, keys) => {
    const s = onStage();
    s.pressWith(keys, ...s.cell(0));
    s.move(...s.trash());
    s.release(...s.trash());
    expect(s.onLink).toHaveBeenCalledTimes(1);
    expect(s.ghost()).toHaveLength(0);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it("should light the trash while the dragged item is over it, and rest it off it (R4)", () => {
    const s = onStage();
    s.drag(s.cell(0), past(s.cell(0)));
    s.strokes.clear();
    s.move(...s.trash());
    expect(s.strokes).toContain(palette.interactable);
    expect(s.strokes).toContain(BRONZE.hover.tint);
    expect(s.shown()).not.toContain(TRASH_LABEL);
    s.strokes.clear();
    s.move(...s.cell(4));
    expect(s.strokes).not.toContain(palette.interactable);
    expect(s.strokes).toContain(BRONZE.idle.tint);
  });

  it("should hand a free item dropped on the trash to the hook once, the drag over (R10)", () => {
    const s = onStage();
    s.drag(s.cell(1), s.trash());
    s.release(...s.trash());
    expect(s.onDestroyAsk).toHaveBeenCalledTimes(1);
    expect(s.onDestroyAsk).toHaveBeenCalledWith(axe);
    expect(s.ghost()).toHaveLength(0);
    expect(s.onEquip).not.toHaveBeenCalled();
  });

  it("should ask mayDestroy first, a refusal opening nothing (R11)", () => {
    const s = onStage("hub", [listed]);
    const mayDestroy = vi.fn(() => false);
    s.overlay.mayDestroy = mayDestroy;
    s.drag(s.cell(0), s.trash());
    s.release(...s.trash());
    expect(mayDestroy).toHaveBeenCalledWith(listed);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it.each([
    ["on another cell", (s: ReturnType<typeof onStage>) => s.cell(5)],
    ["on a worn slot", (s: ReturnType<typeof onStage>) => {
      const r = s.g().slots.head;
      return [r.x + 5, r.y + 5] as const;
    }],
    ["over the world", () => [540, 360] as const],
  ])("should do nothing on a release %s: the ghost goes, the cell is drawn as before (R10, R15, R38)", (_name, where) => {
    const s = onStage();
    s.drag(s.cell(0), past(s.cell(0)));
    const at = where(s);
    s.move(...at);
    s.release(...at, []);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.ghost()).toHaveLength(0);
    const [cx, cy] = s.cell(0);
    expect(s.live().find((x) => x.x === cx && x.y === cy)?.alpha).toBe(1);
  });

  it("should end on a release off the canvas, doing nothing", () => {
    const s = onStage();
    s.drag(s.cell(0), s.trash());
    s.releaseOutside(...s.trash());
    expect(s.ghost()).toHaveLength(0);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it.each([
    ["the inventory closes", (s: ReturnType<typeof onStage>) => s.overlay.hide()],
    ["the view relays out", (s: ReturnType<typeof onStage>) => s.scale.emit("resize")],
    ["the item leaves the bag", (s: ReturnType<typeof onStage>) => s.overlay.updateInventory([sword])],
    ["the window loses focus", (s: ReturnType<typeof onStage>) => s.gameEvents.emit("blur")],
    ["a screen-owning piece opens", (s: ReturnType<typeof onStage>) => s.overlay.cancelDrag()],
  ])("should end the drag silently when %s (R13)", (_name, end) => {
    const s = onStage();
    s.drag(s.cell(1), s.trash());
    end(s);
    expect(s.ghost()).toHaveLength(0);
    s.release(...s.trash());
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it("should keep the drag when a state still holds the dragged item", () => {
    const s = onStage();
    s.drag(s.cell(1), s.trash());
    s.overlay.updateInventory([sword, axe]);
    s.release(...s.trash());
    expect(s.onDestroyAsk).toHaveBeenCalledWith(axe);
  });

  it("should start no drag under a status line (R12)", () => {
    const s = onStage();
    s.overlay.setStatus("Loading…");
    s.drag(s.cell(0), s.trash());
    s.release(...s.trash());
    expect(s.ghost()).toHaveLength(0);
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it("should draw an item pending its destroy faint and inert: no drag, no wear, until cleared (R12, R22)", () => {
    const s = onStage();
    s.overlay.markDestroying(sword.entity_id);
    const [cx, cy] = s.cell(0);
    expect(s.live().find((x) => x.x === cx && x.y === cy)?.alpha).toBe(UNAVAILABLE_ALPHA);
    s.drag(s.cell(0), s.trash());
    s.release(...s.trash());
    expect(s.ghost()).toHaveLength(0);
    s.press(...s.cell(0), 2);
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.onDestroyAsk).not.toHaveBeenCalled();

    s.overlay.clearDestroying(sword.entity_id);
    expect(s.live().find((x) => x.x === cx && x.y === cy)?.alpha).toBe(1);
    s.press(...s.cell(0), 2);
    expect(s.onEquip).toHaveBeenCalledTimes(1);
  });

  it("should clear every pending mark at once when no id is named", () => {
    const s = onStage();
    s.overlay.markDestroying(sword.entity_id);
    s.overlay.markDestroying(axe.entity_id);
    s.overlay.clearDestroying();
    expect(s.live().filter((x) => x.alpha === UNAVAILABLE_ALPHA)).toHaveLength(0);
  });

  it("should keep right-click wearing and a plain left click doing nothing (R14)", () => {
    const s = onStage();
    s.press(...s.cell(0), 0);
    s.release(...s.cell(0));
    expect(s.onEquip).not.toHaveBeenCalled();
    s.move(...s.cell(0));
    s.press(...s.cell(0), 2);
    expect(s.onEquip).toHaveBeenCalledWith(sword, "weapon");
  });

  it("should take no press on the trash: a right-press, E or a link press there does nothing (R5)", () => {
    const s = onStage();
    s.move(...s.trash());
    s.press(...s.trash(), 2);
    s.overlay.handleEquipKey();
    s.pressWith(CTRL_ALT, ...s.trash());
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.onLink).not.toHaveBeenCalled();
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  // FS-DQ0VV R20 (I-DQ0VV-4): the bag stays drawn under the destroy confirm, answering nothing
  it("should stay drawn but inert while the destroy confirm stands over it, answering again once it closes", () => {
    const s = onStage();
    s.move(...s.cell(0));
    expect(s.tipPlaces()).toHaveLength(1);
    s.overlay.setInert(true);
    expect(s.tipPlaces()).toHaveLength(0);
    s.move(...s.cell(1));
    expect(s.tipPlaces()).toHaveLength(0);
    s.press(...s.cell(1), 2);
    s.overlay.handleEquipKey();
    s.pressWith(CTRL_ALT, ...s.cell(1));
    s.drag(s.cell(1), s.trash());
    s.release(...s.trash());
    expect(s.ghost()).toHaveLength(0);
    expect(s.onEquip).not.toHaveBeenCalled();
    expect(s.onLink).not.toHaveBeenCalled();
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
    // still drawn: the bag's icons stand
    const [cx, cy] = s.cell(1);
    expect(s.live().some((x) => x.x === cx && x.y === cy)).toBe(true);

    s.overlay.setInert(false);
    s.move(...s.cell(1));
    expect(s.tipPlaces()).toHaveLength(1);
    s.press(...s.cell(1), 2);
    expect(s.onEquip).toHaveBeenCalledTimes(1);
  });

  it("should end a drag in progress as the confirm stands over it", () => {
    const s = onStage();
    s.drag(s.cell(0), past(s.cell(0)));
    expect(s.ghost()).toHaveLength(1);
    s.overlay.setInert(true);
    expect(s.ghost()).toHaveLength(0);
    s.release(...s.trash());
    expect(s.onDestroyAsk).not.toHaveBeenCalled();
  });

  it("should stop hearing the release and the window's focus once closed", () => {
    const s = onStage();
    s.overlay.hide();
    expect(s.input.listenerCount("pointerup")).toBe(0);
    expect(s.input.listenerCount("pointerupoutside")).toBe(0);
    expect(s.gameEvents.listenerCount("blur")).toBe(0);
  });
});
