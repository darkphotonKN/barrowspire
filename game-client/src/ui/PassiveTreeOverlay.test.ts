import { afterEach, describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { palette } from "@/utils/canvasPalette";
import { LIT_PLATE_ALPHA, LOCK_DEPTH, NO_TREE, PassiveTreeOverlay, TREE_DEPTH, drawUnknownGlyph, haloDiscAlpha } from "./PassiveTreeOverlay";
import { PICTURE_MARGIN } from "./passiveIcons";
import { treeLayout } from "./passiveTreeLayout";
import { treeView, type TreeSource } from "./passiveTreeModel";
import type { World } from "./uiBridge";

// FS-8RZ51 §G R34, R36, R37, R41, R42 (I-8RZ51-7) and §Change: Tree v2 V23–V25, V27 (I-8RZ51-14,
// I-8RZ51-17): the overlay on a recording stand-in for the UI scene: its frame, title, header, the graph's
// links and plates, its lock marks and footer; its ground between the gear overlay and the party panel;
// its tooltips in the item tips' band; its × and its redraws; the side ask.

interface Made {
  kind: "text" | "graphics" | "zone" | "container";
  words?: string;
  depth?: number;
  rect?: number[];
  interactive?: boolean;
  children?: Made[];
  x?: number;
  y?: number;
  ops: string[];
  inks: number[];
  /** Each fill's colour and alpha, in order. */
  fills?: [number, number][];
  /** Each path point drawn (`moveTo`, `lineTo`). */
  pts?: [number, number][];
  /** Each filled circle's centre and radius, with the fill it was drawn in. */
  circles?: { x: number; y: number; r: number; fill?: [number, number] }[];
  destroyed: boolean;
}

function stage() {
  const made: Made[] = [];
  const recOf = new Map<unknown, Made>();
  /** Each zone as the scene handed it back. */
  const zones: unknown[] = [];
  const chain = (rec: Made, extra: Record<string, unknown> = {}) => {
    const self: Record<string, unknown> = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "setDepth") return (d: number) => ((rec.depth = d), self);
        if (prop === "setPosition") return (x: number, y: number) => ((rec.x = x), (rec.y = y), self);
        if (prop === "setInteractive") return () => ((rec.interactive = true), self);
        // a container takes its children down with it, as Phaser's does
        if (prop === "destroy") return () => [rec, ...(rec.children ?? [])].forEach((m) => (m.destroyed = true));
        if (prop === "lineStyle") return (_w: number, ink: number) => (rec.inks.push(ink), rec.ops.push(prop), self);
        if (prop === "fillStyle") return (ink: number, alpha = 1) => ((rec.fills ??= []).push([ink, alpha]), rec.ops.push(prop), self);
        if (prop === "fillCircle")
          return (x: number, y: number, r: number) => ((rec.circles ??= []).push({ x, y, r, fill: rec.fills?.at(-1) }), rec.ops.push(prop), self);
        if (prop === "moveTo" || prop === "lineTo") return (x: number, y: number) => ((rec.pts ??= []).push([x, y]), rec.ops.push(prop), self);
        return () => (rec.ops.push(prop), self);
      },
    });
    recOf.set(self, rec);
    made.push(rec);
    return self;
  };
  const scene = {
    add: {
      graphics: () => chain({ kind: "graphics", ops: [], inks: [], destroyed: false }),
      text: (x: number, y: number, words: string) =>
        chain({ kind: "text", words, x, y, ops: [], inks: [], destroyed: false }, { width: words.length * 6, height: 14 }),
      zone: (x: number, y: number, w: number, h: number) => {
        const zone = chain({ kind: "zone", rect: [x, y, w, h], ops: [], inks: [], destroyed: false });
        zones.push(zone);
        return zone;
      },
      container: (_x: number, _y: number, children: unknown[] = []) =>
        chain({ kind: "container", children: children.map((c) => recOf.get(c)!).filter(Boolean), ops: [], inks: [], destroyed: false }),
    },
  };
  const live = () => made.filter((m) => !m.destroyed);
  const words = () => live().filter((m) => m.kind === "text").map((m) => m.words!);
  const depthOf = (word: string) => live().find((c) => c.kind === "container" && c.children?.some((t) => t.words === word))?.depth;
  return { scene: scene as never, made, live, words, depthOf, zones };
}

const warrior = (ranks: Record<string, number> = {}, points = 3, level = 8): TreeSource => ({ class: "warrior", level, passive_ranks: ranks, passive_points: points });
const held = (slots: string[]) => Object.fromEntries(slots.map((s) => [`warrior.${s}`, 1]));
/** The trunk and the upper side a's first node: Heavy Hand open, the upper side b locked. */
const TRUNK = held(["r1", "r2", "ua1"]);
/** The path to the specializations. */
const TO_M4 = held(["r1", "r2", "ua1", "m1", "m2", "t3", "m3", "la1", "m4"]);

function opened(world: World = "hub", source: TreeSource | undefined = warrior()) {
  const env = stage();
  const dismiss = vi.fn();
  const sent: [string, number][] = [];
  const overlay = new PassiveTreeOverlay(env.scene, { world, dismiss, spend: (id, rank) => (sent.push([id, rank]), true) });
  overlay.show(source);
  overlay.open();
  const view = treeView(source ?? { class: "" });
  const layout = treeLayout(viewport, view.nodes, view.links);
  /** The middle of a node's plate, by its slot. */
  const at = (slot: string) => {
    const p = layout.plates.find((q) => q.id === `${source?.class}.${slot}`)!.rect;
    return { x: p.x + p.width / 2, y: p.y + p.height / 2 };
  };
  /** A press on the plate of the node in `slot`. */
  const click = (slot: string) => {
    const p = at(slot);
    return overlay.pointerDown(p.x, p.y);
  };
  const hover = (slot: string) => {
    const p = at(slot);
    overlay.pointerMove(p.x, p.y);
  };
  const press = (box: { x: number; y: number }) => overlay.pointerDown(box.x + 2, box.y + 2);
  return { ...env, overlay, dismiss, layout, sent, click, hover, press };
}

describe("the passive tree overlay's panel (FS-8RZ51 R34, R35)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it("should draw nothing until it opens, and its title, header and every node's rank once open, with no tier", () => {
    const env = stage();
    const overlay = new PassiveTreeOverlay(env.scene, { world: "hub", dismiss: () => {}, spend: () => true });
    overlay.show(warrior({ ...TRUNK, "warrior.t2a": 2 }));
    expect(env.made).toEqual([]);
    overlay.open();
    const words = env.words();
    expect(words).toContain("PASSIVE TREE");
    expect(words).toContain("Warrior · 3 points");
    expect(words.filter((w) => /^\d \/ \d$/.test(w))).toHaveLength(31);
    expect(words).toContain("2 / 3");
    // the old tier rows' "or" and gate column are gone (I-8RZ51-17)
    expect(words).not.toContain("or");
    expect(words.some((w) => /tier|spent|gate/i.test(w))).toBe(false);
  });

  it("should say points are spent in town outside the town, and nothing of it in the town (R38)", () => {
    expect(opened("hub").words()).not.toContain("Points are spent in town.");
    expect(opened("field").words()).toContain("Points are spent in town.");
    expect(opened("run").words()).toContain("Points are spent in town.");
  });

  it("should draw a class the client does not know as its header and a line, never throwing (R42)", () => {
    const { words } = opened("hub", { class: "necromancer", passive_points: 1 });
    expect(words()).toContain("Necromancer · 1 point");
    expect(words()).toContain(NO_TREE);
    expect(words().some((w) => w.startsWith("TIER"))).toBe(false);
  });

  // FS-8RZ51 § Change: A reset at the Confessor, U37 (I-8RZ51-29): only the Confessor resets
  it("should offer no reset control in town with ranks held: no word of one, and nothing to send but a spend (U37)", () => {
    const { words, live } = opened("hub", warrior(TO_M4, 2, 20));
    expect(words().some((w) => /reset|unlearn|respec|refund/i.test(w))).toBe(false);
    // its one hit is its ×; the plates are hit by pointerDown, which only spends
    expect(live().filter((m) => m.kind === "zone" && m.interactive)).toHaveLength(1);
  });

  it("should take everything down as it closes", () => {
    const { overlay, live } = opened();
    overlay.close();
    expect(live()).toEqual([]);
    expect(overlay.isOpen()).toBe(false);
  });
});

describe("the passive tree overlay's graph (FS-8RZ51 V23–V25, I-8RZ51-17)", () => {
  /** The content's graphics, in the order drawn: the links, then the plates. */
  const pens = (env: ReturnType<typeof opened>) => {
    const content = env.live().find((m) => m.kind === "container" && m.depth === TREE_DEPTH + 1)!;
    return content.children!.filter((c) => c.kind === "graphics");
  };

  it("should fit every picture inside its plate less the margin (V29)", () => {
    const env = opened("hub", warrior(TRUNK));
    const plates = env.layout.plates;
    for (const [x, y] of pens(env)[1].pts!) {
      const home = plates.find(({ rect }) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height);
      expect(home, `${x},${y} on no plate`).toBeDefined();
      const { rect, round } = home!;
      const [cx, cy, room] = [rect.x + rect.width / 2, rect.y + rect.height / 2, rect.width / 2 - PICTURE_MARGIN + 0.01];
      if (round) expect(Math.hypot(x - cx, y - cy)).toBeLessThanOrEqual(room);
      else expect(Math.max(Math.abs(x - cx), Math.abs(y - cy))).toBeLessThanOrEqual(room);
    }
  });
});

describe("the passive tree overlay's redraws (FS-8RZ51 R41)", () => {
  it("should redraw as the ranks or the points change, and not on a tick that changes nothing", () => {
    const { overlay, made, words } = opened("hub", warrior({}, 3));
    const count = made.length;
    overlay.show(warrior({}, 3));
    expect(made.length).toBe(count);
    overlay.show(warrior({ "warrior.r1": 1 }, 2));
    expect(words()).toContain("Warrior · 2 points");
    expect(words()).toContain("1 / 1");
  });

  it("should redraw its header with the spec name as the specialization arrives, ranks and points unchanged (FS-E1ZDG §Change: The specialization name replaces the class name, N3)", () => {
    const { overlay, words } = opened("hub", warrior({}, 3));
    expect(words()).toContain("Warrior · 3 points");
    overlay.show({ ...warrior({}, 3), specialization: "berserker" });
    expect(words()).toContain("Berserker · 3 points");
    expect(words()).not.toContain("Warrior · 3 points");
  });

  it("should draw the last state it was handed as it opens", () => {
    const env = stage();
    const overlay = new PassiveTreeOverlay(env.scene, { world: "run", dismiss: () => {}, spend: () => true });
    overlay.show(warrior({}, 5));
    overlay.close();
    overlay.open();
    expect(env.words()).toContain("Warrior · 5 points");
  });
});

describe("the passive tree overlay's tooltips and presses (FS-8RZ51 R37)", () => {
  it("should show a hovered node's tooltip in the item tips' band, and take it down off every node", () => {
    const { overlay, layout, live, hover } = opened("hub", warrior(TRUNK));
    hover("t2a");
    const tip = live().filter((m) => m.kind === "text" && m.words?.includes("Heavy Hand"));
    expect(tip).toHaveLength(1);
    expect(live().some((m) => m.words?.includes("Rank 3 kicker:"))).toBe(true);
    overlay.pointerMove(layout.panel.x + 2, layout.panel.y + 60);
    expect(live().some((m) => m.words === "Heavy Hand")).toBe(false);
  });

  it("should mark the held ranks in its tooltip", () => {
    const { live, hover } = opened("hub", warrior({ ...TRUNK, "warrior.t2a": 1 }));
    hover("t2a");
    const lines = live().filter((m) => m.kind === "text").map((m) => m.words!);
    expect(lines).toContain("• Rank 1: +6% slash damage");
    expect(lines).toContain("  Rank 2: +6% slash damage");
  });

  it.each([
    ["a closed node what it needs", warrior(), "m1", "Not reachable yet: take Haste or Fleetness first."],
    ["a locked node the side chosen", warrior(TRUNK), "ub1", "Locked: you chose Heavy Hand."],
  ])("should say on %s (V25, V26)", (_what, source, slot, words) => {
    const { live, hover } = opened("hub", source);
    hover(slot);
    expect(live().some((m) => m.words === words)).toBe(true);
  });

  it("should close on its ×, take a press anywhere on its panel, and none off it", () => {
    const { overlay, dismiss, layout } = opened();
    const { panel } = layout;
    expect(overlay.pointerDown(panel.x + 10, panel.y + panel.height - 10)).toBe(true);
    expect(dismiss).not.toHaveBeenCalled();
    expect(overlay.pointerDown(panel.x - 10, panel.y)).toBe(false);
    // the × box: the frame's padding in from the top right
    expect(overlay.pointerDown(panel.x + panel.width - 12 - 12, panel.y + 12 + 12)).toBe(true);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("should own its ground and nothing else, and no ground once closed", () => {
    const { overlay, zones } = opened();
    expect(overlay.owns(zones[0])).toBe(true);
    expect(overlay.owns({})).toBe(false);
    overlay.close();
    expect(overlay.owns(zones[0])).toBe(false);
  });
});

describe("the passive tree overlay's spends (FS-8RZ51 R38)", () => {
  it("should send an available node's next rank once in town, and nothing on a second click", () => {
    const { click, sent } = opened("hub", warrior({ ...TRUNK, "warrior.t2a": 1 }));
    expect(click("t2a")).toBe(true);
    expect(click("t2a")).toBe(true);
    expect(sent).toEqual([["warrior.t2a", 2]]);
  });

  it("should take a click on the node again once the state shows the rank", () => {
    const { overlay, click, sent } = opened("hub", warrior(TRUNK));
    click("t2a");
    overlay.show(warrior({ ...TRUNK, "warrior.t2a": 1 }, 2));
    click("t2a");
    expect(sent).toEqual([
      ["warrior.t2a", 1],
      ["warrior.t2a", 2],
    ]);
  });

  it.each(["field", "run"] as const)("should take no node click in %s, its footer saying points are spent in town", (world) => {
    const { click, sent, words } = opened(world, warrior());
    expect(click("r1")).toBe(true);
    expect(sent).toEqual([]);
    expect(words()).toContain("Points are spent in town.");
  });

  it("should send nothing for a closed or a locked node", () => {
    const { click, sent } = opened("hub", warrior());
    click("r2");
    expect(sent).toEqual([]);
    const locked = opened("hub", warrior(TRUNK));
    locked.click("ub1");
    expect(locked.sent).toEqual([]);
  });

  it("should ask once in the panel on a specialization click, and send nothing on No", () => {
    const { click, press, sent, words, layout } = opened("hub", warrior(TO_M4, 2, 20));
    click("t6a");
    expect(sent).toEqual([]);
    expect(words()).toContain("Choose Guardian? Berserker is gone for good.");
    expect(words()).toEqual(expect.arrayContaining(["Yes", "No"]));
    expect(press(layout.answers.no)).toBe(true);
    expect(sent).toEqual([]);
    expect(words()).not.toContain("Choose Guardian? Berserker is gone for good.");
    expect(words()).not.toContain("Yes");
  });

  it("should send the specialization on Yes", () => {
    const { click, press, sent, layout } = opened("hub", warrior(TO_M4, 2, 20));
    click("t6b");
    press(layout.answers.yes);
    expect(sent).toEqual([["warrior.t6b", 1]]);
  });

  it("should ask once in the panel on the first node of a side, send it on Yes, and nothing on No (V27)", () => {
    const fork = warrior(held(["r1", "r2"]));
    const no = opened("hub", fork);
    no.click("ua1");
    expect(no.words()).toContain("Take Haste? Thick Skin's side is gone for good.");
    no.press(no.layout.answers.no);
    expect(no.sent).toEqual([]);
    const yes = opened("hub", fork);
    yes.click("ub1");
    expect(yes.words()).toContain("Take Fleetness? Heavy Hand's side is gone for good.");
    yes.press(yes.layout.answers.yes);
    expect(yes.sent).toEqual([["warrior.ub1", 1]]);
  });

  it("should show a refusal's reason in the panel until the next click, and until it closes", () => {
    const { overlay, click, words } = opened("hub", warrior());
    click("r1");
    overlay.refused("Leave the queue to spend points.");
    expect(words()).toContain("Leave the queue to spend points.");
    click("r1");
    expect(words()).not.toContain("Leave the queue to spend points.");
    overlay.refused("No points to spend.");
    overlay.close();
    overlay.open();
    expect(words()).not.toContain("No points to spend.");
  });

  it("should hear a refusal while closed without drawing, and not show it as it opens", () => {
    const { overlay, live, words } = opened("hub", warrior());
    overlay.close();
    overlay.refused("Unknown node.");
    expect(live()).toEqual([]);
    overlay.open();
    expect(words()).not.toContain("Unknown node.");
  });
});

describe("the fallback glyph (FS-8RZ51 R42)", () => {
  it("should draw a node the copy lacks in lines, nothing filled", () => {
    const calls: string[] = [];
    const inks: number[] = [];
    const g = new Proxy(
      {},
      {
        get: (_t, prop: string) => (...args: number[]) => {
          calls.push(prop);
          if (prop === "lineStyle") inks.push(args[1]);
        },
      },
    );
    drawUnknownGlyph(g as never, 0, 0, palette.frame, 1);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.some((c) => c.startsWith("fill"))).toBe(false);
    expect(inks).toEqual([palette.frame]);
  });
});

/** The stand-in scene given what the game's has to make a knockout: each texture's tint and alpha recorded. */
function texturing() {
  const env = stage();
  const images: { tints: number[]; alpha?: number; depth?: number }[] = [];
  const chain = (rec: { tints: number[]; alpha?: number; depth?: number }, extra: Record<string, unknown> = {}): unknown => {
    const self: unknown = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "setTint") return (...tints: number[]) => ((rec.tints = tints), self);
        if (prop === "setAlpha") return (a: number) => ((rec.alpha = a), self);
        if (prop === "setDepth") return (d: number) => ((rec.depth = d), self);
        return () => self;
      },
    });
    return self;
  };
  const scene = env.scene as unknown as Record<string, Record<string, unknown>>;
  scene.make = { graphics: () => chain({ tints: [] }) };
  scene.add.renderTexture = (_x: number, _y: number, width: number, height: number) => {
    const rec = { tints: [] as number[] };
    images.push(rec);
    return chain(rec, { width, height, texture: {} });
  };
  scene.add.image = () => chain({ tints: [] });
  scene.children = { moveBelow: () => {} };
  return { ...env, images };
}

describe("the node pictures through the one renderer (FS-8RZ51 R40, I-8RZ51-10, I-8RZ51-11)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // the path to the specializations, and Guardian: Berserker is locked
  const GUARDIAN = { ...TO_M4, "warrior.t6a": 1 };

  it.each([
    ["a fresh warrior", warrior()],
    ["a warrior who took Guardian", warrior(GUARDIAN)],
    ["a mage", { class: "mage", level: 8, passive_ranks: {}, passive_points: 3 } as TreeSource],
    ["an archer", { class: "archer", level: 8, passive_ranks: {}, passive_points: 3 } as TreeSource],
    ["a mercenary", { class: "mercenary", level: 8, passive_ranks: {}, passive_points: 3 } as TreeSource],
  ])("should draw every node of %s as its knockout, none falling back to lines", (_who, source) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = texturing();
    const overlay = new PassiveTreeOverlay(env.scene, { world: "hub", dismiss: () => {}, spend: () => true });
    overlay.show(source);
    overlay.open();
    // a knockout for every plate, and one for each locked node's padlock
    expect(env.images).toHaveLength(31 + treeView(source).nodes.filter((n) => n.state === "locked").length);
    expect(warn).not.toHaveBeenCalled();
  });
});
// FS-8RZ51 §Change: A reset at the Confessor, U36 and §Edge States (the tree opened at once): a reset
// arrives as one state with every rank and the specialization gone and every point back. The tree, open
// through it or opened after it, draws that state as a fresh one would: no lit plate, glow, lock or held
// mark is left of the state before.
describe("the passive tree overlay after a reset at the Confessor (FS-8RZ51 §Change: A reset at the Confessor, U36)", () => {
  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  /** A Guardian at level 20: the path to the specializations, Heavy Hand at max, the ability and the pick held. */
  const BEFORE: TreeSource = {
    ...warrior({ ...TO_M4, "warrior.t2a": 3, "warrior.t6a": 1 }, 0, 20),
    specialization: "guardian",
  };
  /** The next state: no ranks, the 13 points back, no specialization. */
  const AFTER: TreeSource = warrior({}, 13, 20);

  /** What stands drawn, by what it is and how it was drawn: two overlays drawing one state alike match. */
  const drawn = (env: ReturnType<typeof stage>) =>
    env.live().map(({ kind, words, depth, ops, inks, fills, circles, pts }) => ({ kind, words, depth, ops, inks, fills, circles, pts }));
  const halos = (env: ReturnType<typeof stage>) =>
    env.live().flatMap((m) => m.circles ?? []).filter((c) => c.fill?.[1] === haloDiscAlpha());
  const lockMarks = (env: ReturnType<typeof stage>) => env.live().find((m) => m.kind === "graphics" && m.depth === LOCK_DEPTH)!;
  const litPlates = (env: ReturnType<typeof stage>) =>
    env.live().flatMap((m) => m.fills ?? []).filter(([c, a]) => a === LIT_PLATE_ALPHA && (c === palette.frame || c === palette.frameBright));

  it("should redraw live, while open, as the state after a fresh tree on it draws it", () => {
    const env = opened("hub", BEFORE);
    expect(env.words()).toContain("Guardian · 0 points");
    expect(halos(env).length).toBeGreaterThan(0);
    expect(lockMarks(env).ops).toContain("fillCircle");
    const old = env.live();

    env.overlay.show(AFTER);

    expect(old.every((m) => m.destroyed)).toBe(true);
    expect(drawn(env)).toEqual(drawn(opened("hub", AFTER)));
  });

  it("should head it with the class and every point, every node at 0 rank, no glow, lit plate or lock left", () => {
    const env = opened("hub", BEFORE);
    env.overlay.show(AFTER);
    const words = env.words();
    expect(words).toContain("Warrior · 13 points");
    expect(words).not.toContain("Guardian · 0 points");
    expect(words.filter((w) => /^\d \/ \d$/.test(w)).every((w) => w.startsWith("0 /"))).toBe(true);
    expect(halos(env)).toEqual([]);
    expect(litPlates(env)).toEqual([]);
    expect(lockMarks(env).ops).not.toContain("fillCircle");
  });

  it("should draw the state after as it opens again, when the reset landed while it was closed", () => {
    const env = opened("hub", BEFORE);
    env.overlay.close();
    env.overlay.show(AFTER);
    expect(env.live()).toEqual([]);
    env.overlay.open();
    expect(drawn(env)).toEqual(drawn(opened("hub", AFTER)));
  });

  it("should redraw a tooltip standing over a held node with no rank marked held", () => {
    const env = opened("hub", BEFORE);
    env.hover("t2a");
    expect(env.words()).toContain("• Rank 3: +6% slash damage");
    env.overlay.show(AFTER);
    expect(env.words()).toContain("  Rank 1: +6% slash damage");
    expect(env.words().filter((w) => w.startsWith("• "))).toEqual([]);
  });
});
