import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { viewport } from "@/render/viewport";
import type { AbilityBarView } from "./abilityBarView";
import { abilityBarFrame } from "./abilityBarLayout";
import { ABILITY_ICONS } from "./abilityIcons";
import { GREYED, type KnockoutDeps } from "./knockout";
import type { Rect } from "./hudCornerLayout";

// FS-Q18Q3 §B, §C, §E, §L R41, R44: the bar as the UI scene draws it from the plain view the world hands,
// on a recording stand-in for the scene, with no world and no bridge (the slot's wiring is uiSceneHud's).
// Pixel and colour pins are not kept here: what is kept is which knockouts, plaque words, tooltips, sweeps
// and listeners stand for each state, and that everything goes down with the bar.

/** Every knockout the bar made, what it was made with and how it was last shown; `drawable` false, none stands. */
const knockouts: { deps: KnockoutDeps; shows: { f: Rect; hovered: boolean }[]; destroyed: boolean }[] = [];
let drawable = true;
vi.mock("./knockout", async (importOriginal) => {
  const real = await importOriginal<typeof import("./knockout")>();
  class FakeKnockout {
    private readonly rec: (typeof knockouts)[number];
    constructor(deps: KnockoutDeps) {
      this.rec = { deps, shows: [], destroyed: false };
      knockouts.push(this.rec);
    }
    show(f: Rect, hovered: boolean): boolean {
      this.rec.shows.push({ f, hovered });
      return drawable;
    }
    destroy(): void {
      this.rec.destroyed = true;
    }
  }
  return { ...real, Knockout: FakeKnockout };
});

const { AbilityBar } = await import("./AbilityBar");

interface Op {
  m: string;
  args: unknown[];
}
interface Made {
  kind: "graphics" | "text" | "zone";
  ops: Op[];
  words?: string;
  style?: Record<string, unknown>;
  x?: number;
  y?: number;
  color?: string;
  depth?: number;
  interactive?: boolean;
  rect?: Rect;
  handlers: Record<string, () => void>;
  destroyed: boolean;
}

/** A text's size: 7 px a character, wrapped at its style's width into rows of its font size plus 4. */
function measure(m: Made): { width: number; height: number } {
  const chars = (m.words ?? "").length * 7;
  const wrap = (m.style?.wordWrap as { width: number } | undefined)?.width ?? Infinity;
  const rows = Math.max(1, Math.ceil(chars / wrap));
  return { width: Math.min(chars, wrap), height: rows * (parseInt(String(m.style?.fontSize ?? "12"), 10) + 4) };
}

function fakeScene() {
  const made: Made[] = [];
  /** How the scene's input polls the pointer: "always" while a tooltip is up, so a piece opening over a still pointer takes it. */
  const polls: string[] = [];
  /** The UI scene's clock and its per-frame listeners: `tick` moves the clock and runs one frame. */
  const time = { now: 0 };
  const updates: ((now: number, delta: number) => void)[] = [];
  const tick = (ms: number) => {
    time.now += ms;
    for (const fn of [...updates]) fn(time.now, ms);
  };
  const object = (m: Made) => {
    made.push(m);
    const self: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === "then") return undefined;
          // a text's measure, as a 7 px-wide face wrapping at its style's width would give it
          if (m.kind === "text" && (prop === "width" || prop === "height")) return measure(m)[prop];
          if (prop === "setDepth") return (d: number) => ((m.depth = d), self);
          if (prop === "setScrollFactor") return () => self;
          if (prop === "setInteractive") return () => ((m.interactive = true), self);
          if (prop === "on") return (event: string, fn: () => void) => ((m.handlers[event] = fn), self);
          if (prop === "setText") return (w: string) => ((m.words = w), self);
          if (prop === "setColor") return (c: string) => ((m.color = c), self);
          if (prop === "setOrigin") return () => self;
          if (prop === "setPosition")
            return (x: number, y: number) => {
              m.x = x;
              m.y = y;
              if (m.rect) m.rect = { ...m.rect, x, y };
              return self;
            };
          if (prop === "clear") return () => ((m.ops = []), self);
          if (prop === "destroy") return () => void (m.destroyed = true);
          return (...args: unknown[]) => (m.ops.push({ m: String(prop), args }), self);
        },
      },
    );
    return self;
  };
  const scene = {
    add: {
      graphics: () => object({ kind: "graphics", ops: [], handlers: {}, destroyed: false }),
      text: (x: number, y: number, words: string, style: Record<string, unknown>) =>
        object({ kind: "text", ops: [], x, y, words, style, handlers: {}, destroyed: false }),
      zone: (x: number, y: number, width: number, height: number) =>
        object({ kind: "zone", ops: [], rect: { x, y, width, height }, handlers: {}, destroyed: false }),
    },
    input: {
      setPollAlways: () => void polls.push("always"),
      setPollOnMove: () => void polls.push("onMove"),
    },
    time,
    events: {
      on: (event: string, fn: (now: number, delta: number) => void) => void (event === "update" && updates.push(fn)),
      off: (event: string, fn: (now: number, delta: number) => void) =>
        void (event === "update" && updates.includes(fn) && updates.splice(updates.indexOf(fn), 1)),
    },
  } as unknown as Phaser.Scene;
  const live = () => made.filter((m) => !m.destroyed);
  const texts = () => live().filter((m) => m.kind === "text");
  const zones = () => live().filter((m) => m.kind === "zone");
  /** The tooltip's objects: everything standing in the item-tip band. */
  const tip = () => live().filter((m) => m.depth === 2200);
  const tipTexts = () => tip().filter((m) => m.kind === "text");
  const ops = () => live().filter((m) => m.kind === "graphics").flatMap((g) => g.ops);
  return { scene, made, live, ops, texts, zones, polls, tip, tipTexts, time, updates, tick };
}

const VIEW: AbilityBarView = {
  potion: { count: 2, greyed: false, field: false },
  ability: { icon: "dash", greyed: false, active: false, cost: 25 },
  tree: { locked: true, ability: "earthbreaker", greyed: true, cost: null },
  costChannel: "stamina",
  cooldowns: { ability: null, tree: null },
  pouch: null,
};
/** The squares' grounds, left to right. */
const SQUARE = { potion: 0, ability: 1, tree: 2 } as const;
const view = (fields: Partial<AbilityBarView> = {}): AbilityBarView => ({ ...VIEW, ...fields });

const frame = () => abilityBarFrame(viewport);
/** The text standing at (x, y), as the bar set it there. */
const textAt = (texts: Made[], x: number, y: number) => texts.find((t) => t.x === x && t.y === y);
const plaqueCentre = (r: Rect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
const costCentre = (r: Rect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
/** The knockout standing for `icon`, the last made. */
const knockoutOf = (icon: keyof typeof ABILITY_ICONS) =>
  knockouts.filter((k) => !k.destroyed && k.deps.picture === ABILITY_ICONS[icon].picture).at(-1);

beforeEach(() => {
  knockouts.length = 0;
  drawable = true;
  viewport.set({ width: 1080, height: 720, renderScale: 1 });
});
afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

describe("AbilityBar: the squares' plaques (FS-Q18Q3 §C R14)", () => {
  it("should set the plaque key of the potion square, and blank the right-click's, and the 3 square's", () => {
    const { scene, texts } = fakeScene();
    new AbilityBar(scene).show(VIEW);
    const { squares } = frame();
    const keyAt = (s: "potion" | "ability" | "tree") => textAt(texts(), ...plaqueCentre(squares[s].plaque));
    expect(keyAt("potion")?.words).toBe("1");
    expect(keyAt("ability")?.words).toBe("");
    expect(keyAt("tree")?.words).toBe("3");
  });
});

describe("AbilityBar: the right-click square (FS-Q18Q3 §C R15–R17, §E R22, R23, R27)", () => {
  it("should set the cost under it, and draw no cost for none (a cost of 0, or no resource on the wire)", () => {
    const shown = fakeScene();
    new AbilityBar(shown.scene).show(VIEW);
    expect(textAt(shown.texts(), ...costCentre(frame().squares.ability.cost))?.words).toBe("25");
    const none = fakeScene();
    new AbilityBar(none.scene).show(view({ ability: { ...VIEW.ability, cost: null }, costChannel: null }));
    expect(textAt(none.texts(), ...costCentre(frame().squares.ability.cost))?.words).toBe("");
  });

  it("should make the knockout anew as it greys and lights, the old one taken down", () => {
    const { scene } = fakeScene();
    const bar = new AbilityBar(scene);
    bar.show(VIEW);
    const lit = knockoutOf("dash")!;
    bar.show(view({ ability: { ...VIEW.ability, greyed: true } }));
    expect(lit.destroyed).toBe(true);
    expect(knockoutOf("dash")!.deps.ink).toBe(GREYED);
  });

  it("should draw an empty well with its plaque for a class with no row, and nothing fails (R27)", () => {
    const { scene, texts } = fakeScene();
    new AbilityBar(scene).show(view({ ability: { icon: null, greyed: false, active: false, cost: null } }));
    expect(knockouts.map((k) => k.deps.picture)).toEqual([ABILITY_ICONS.potion.picture, ABILITY_ICONS.locked.picture]);
    expect(textAt(texts(), ...plaqueCentre(frame().squares.ability.plaque))).toBeDefined();
  });
});

describe("AbilityBar: the potion square (FS-Q18Q3 §E R24)", () => {
  it("should stay at 0 with its count and its flask greyed", () => {
    const { scene, texts } = fakeScene();
    new AbilityBar(scene).show(view({ potion: { count: 0, greyed: true, field: false } }));
    const { corner } = frame().squares.potion;
    expect(knockoutOf("potion")!.deps.ink).toBe(GREYED);
    expect(textAt(texts(), corner.x, corner.y)?.words).toBe("0");
  });
});

describe("AbilityBar: the pouch counter (FS-T60CR §F R26)", () => {
  it("should set each pouch line's count left of its icon, bottom-up, and leave the rest blank", () => {
    const { scene, texts } = fakeScene();
    const bar = new AbilityBar(scene);
    bar.show(view({ pouch: [{ kind: "gold", count: 0 }, { kind: "fulgurite", count: 2 }] }));
    const at = (i: number) => {
      const { count } = frame().pouch.lines[i];
      return textAt(texts(), count.x, count.y)?.words;
    };
    expect([at(0), at(1), at(2)]).toEqual(["0", "2", ""]);
    bar.show(view({ pouch: null }));
    expect([at(0), at(1), at(2)]).toEqual(["", "", ""]);
  });
});

describe("AbilityBar: the 3 square, held (FS-Q18Q3 §E R26, §C R15–R17)", () => {
  const HELD: AbilityBarView["tree"] = { locked: false, ability: "earthbreaker", greyed: false, cost: 40 };
  const held = (fields: Partial<AbilityBarView["tree"]> = {}, rest: Partial<AbilityBarView> = {}) =>
    view({ tree: { ...HELD, ...fields }, ...rest });

  it("should draw the class's tree ability as a knockout in its slot, and no padlock", () => {
    const { scene } = fakeScene();
    new AbilityBar(scene).show(held());
    expect(knockoutOf("earthbreaker")!.shows.at(-1)).toEqual({ f: frame().squares.tree.icon, hovered: false });
    expect(knockoutOf("locked")).toBeUndefined();
  });

  it("should set its cost under it, and draw no cost for none", () => {
    const shown = fakeScene();
    new AbilityBar(shown.scene).show(held());
    expect(textAt(shown.texts(), ...costCentre(frame().squares.tree.cost))?.words).toBe("40");
    const none = fakeScene();
    new AbilityBar(none.scene).show(held({ cost: null }));
    expect(textAt(none.texts(), ...costCentre(frame().squares.tree.cost))?.words).toBe("");
  });
});

describe("AbilityBar: the pointer (FS-Q18Q3 §C R17, §H R33)", () => {
  it("should lift a lit square's icon under the pointer, and let it fall as the pointer leaves", () => {
    const { scene, zones } = fakeScene();
    new AbilityBar(scene).show(VIEW);
    zones()[1].handlers.pointerover();
    expect(knockoutOf("dash")!.shows.at(-1)?.hovered).toBe(true);
    zones()[1].handlers.pointerout();
    expect(knockoutOf("dash")!.shows.at(-1)?.hovered).toBe(false);
  });

  it("should never brighten a greyed square under the pointer: its ink is the unavailable one", () => {
    const { scene, zones } = fakeScene();
    new AbilityBar(scene).show(view({ potion: { count: 0, greyed: true, field: false } }));
    zones()[0].handlers.pointerover();
    expect(knockoutOf("potion")!.deps.ink).toBe(GREYED);
  });
});

describe("AbilityBar: shown, down and moved (FS-Q18Q3 §B R10, R12, §L R41)", () => {
  it("should say its top while it stands, and none once it comes down, every object with it", () => {
    const { scene, live } = fakeScene();
    const bar = new AbilityBar(scene);
    expect(bar.top()).toBeNull();
    bar.show(VIEW);
    expect(bar.top()).toBe(frame().top);
    bar.show(null);
    expect(bar.top()).toBeNull();
    expect(live()).toEqual([]);
    expect(knockouts.every((k) => k.destroyed)).toBe(true);
  });
});

describe("AbilityBar: the tooltips (FS-Q18Q3 §F R28, §L R41)", () => {
  /** The bar shown with `v`, the pointer over square `s`. */
  const hovering = (s: keyof typeof SQUARE, v: AbilityBarView = VIEW) => {
    const fake = fakeScene();
    const bar = new AbilityBar(fake.scene);
    bar.show(v);
    fake.zones()[SQUARE[s]].handlers.pointerover();
    return { ...fake, bar };
  };

  it("should show the square's name, and how it works, in the item-tip band", () => {
    const { tipTexts, tip } = hovering("ability");
    expect(tipTexts()[0].words).toBe("Dash");
    expect(tipTexts()).toHaveLength(2);
    for (const m of tip()) expect(m.depth).toBe(2200);
  });

  it("should read the locked 3 square's tree ability, with its third line for the lock", () => {
    const { tipTexts } = hovering("tree");
    expect(tipTexts()[0].words).toBe("Earthbreaker");
    expect(tipTexts()).toHaveLength(3);
  });

  it("should read the held 3 square's tree ability, name and line alone (R28)", () => {
    const { tipTexts } = hovering("tree", view({ tree: { locked: false, ability: "blink", greyed: false, cost: 30 } }));
    expect(tipTexts()[0].words).toBe("Blink");
    expect(tipTexts()).toHaveLength(2);
  });

  it("should go as the pointer leaves, and the next square's show as it enters", () => {
    const { zones, tip, tipTexts } = hovering("potion");
    zones()[SQUARE.potion].handlers.pointerout();
    expect(tip()).toEqual([]);
    zones()[SQUARE.ability].handlers.pointerover();
    expect(tipTexts()[0]?.words).toBe("Dash");
  });

  it("should follow a change under the pointer: the last potion drunk adds the none-worn line", () => {
    const { bar, tipTexts } = hovering("potion");
    expect(tipTexts()).toHaveLength(2);
    bar.show(view({ potion: { count: 0, greyed: true, field: false } }));
    expect(tipTexts()).toHaveLength(3);
  });

  it("should poll the pointer while it shows, so a window or the menu opening over a still pointer takes it", () => {
    const { zones, polls } = hovering("ability");
    expect(polls.at(-1)).toBe("always");
    zones()[SQUARE.ability].handlers.pointerout();
    expect(polls.at(-1)).toBe("onMove");
  });
});

describe("AbilityBar: the cooldown sweep (FS-Q18Q3 §D R18–R21, §L R41)", () => {
  const cooling = (remaining: number, total = 1.2, fields: Partial<AbilityBarView> = {}) =>
    view({ ability: { ...VIEW.ability, greyed: true }, cooldowns: { ability: { remaining, total }, tree: null }, ...fields });
  /** The number of wedges drawn now: each sweep is one `fillPoints` on a graphics. */
  const wedges = (ops: Op[]) => ops.filter((o) => o.m === "fillPoints").length;
  const shown = (v: AbilityBarView, now = 1000) => {
    const fake = fakeScene();
    fake.time.now = now;
    const bar = new AbilityBar(fake.scene);
    bar.show(v);
    return { ...fake, bar };
  };

  it("should sweep a cooling right-click well, and run down with the UI scene's clock, clearing at the end", () => {
    const { ops, tick } = shown(cooling(1.2));
    expect(wedges(ops())).toBe(1);
    tick(600);
    expect(wedges(ops())).toBe(1);
    tick(900);
    expect(wedges(ops())).toBe(0);
  });

  it("should be corrected by the next state, run on from the time it is heard", () => {
    const { ops, bar, tick, time } = shown(cooling(1.2));
    tick(300);
    time.now += 100;
    bar.show(cooling(0.6));
    expect(wedges(ops())).toBe(1);
    tick(300);
    expect(wedges(ops())).toBe(1);
    tick(400);
    expect(wedges(ops())).toBe(0);
  });

  it("should draw no sweep and tick nothing for none (an older server)", () => {
    const { ops, updates, tick } = shown(view({ cooldowns: { ability: null, tree: null } }));
    expect(wedges(ops())).toBe(0);
    expect(updates).toEqual([]);
    tick(16);
    expect(wedges(ops())).toBe(0);
  });

  it("should stop listening to the frames once the sweep is clear, so nothing redraws while nothing runs", () => {
    const { updates, tick, made } = shown(cooling(0.3));
    expect(updates).toHaveLength(1);
    tick(400);
    expect(updates).toEqual([]);
    const count = made.reduce((n, m) => n + m.ops.length, 0);
    tick(16);
    expect(made.reduce((n, m) => n + m.ops.length, 0)).toBe(count);
  });

  // FS-Q18Q3 R26: the held 3 square takes its own sweep, from `tree_ability_cooldown`
  it("should sweep the held 3 square's well and run down with the clock, never below 0", () => {
    const treeCooling = (remaining: number, total = 8) =>
      view({
        tree: { locked: false, ability: "earthbreaker", greyed: true, cost: 40 },
        cooldowns: { ability: null, tree: { remaining, total } },
      });
    const { ops, tick } = shown(treeCooling(4));
    expect(wedges(ops())).toBe(1);
    tick(2000);
    expect(wedges(ops())).toBe(1);
    tick(3000);
    expect(wedges(ops())).toBe(0);
  });

  it("should hold no sweep once the bar is held at a death mid-cooldown, and stop ticking (FS-QPDKN R168)", () => {
    const { ops, bar, updates } = shown(cooling(1.2));
    bar.show(view({ ability: { ...VIEW.ability, greyed: true }, potion: { ...VIEW.potion, greyed: true } }));
    expect(wedges(ops())).toBe(0);
    expect(updates).toEqual([]);
  });

  it("should stop ticking as its world leaves, and a fresh bar starts its sweep fresh", () => {
    const { bar, updates, tick, live } = shown(cooling(1.2));
    bar.destroy();
    expect(updates).toEqual([]);
    tick(16);
    expect(live()).toEqual([]);
    bar.show(cooling(1.2));
    tick(600);
    expect(wedges(live().flatMap((m) => m.ops))).toBe(1);
  });
});

// FS-8RZ51 §Change: A reset at the Confessor, U36: the view after a reset locks the 3 square again (no
// `tree_ability_cooldown` on the wire) and carries no specialization; the bar standing through it draws that
// view as a fresh bar would, with no picture, sweep or tooltip of the ability or the spec left behind.
describe("AbilityBar after a reset at the Confessor (FS-8RZ51 §Change: A reset at the Confessor, U36)", () => {
  /** A Shadow Ranger's bar: Arrow Rain held and cooling, the right-click named as the spec names it. */
  const SPENT = view({
    ability: { icon: "shadow_shot", specialization: "shadow_ranger", greyed: false, active: false, cost: 30 },
    tree: { locked: false, ability: "arrow_rain", greyed: true, cost: 40 },
    costChannel: "stamina",
    cooldowns: { ability: null, tree: { remaining: 4, total: 8 } },
  });
  /** The state after: the same archer with no rank, no ability and no spec. */
  const RESET = view({
    ability: { icon: "shadow_shot", greyed: false, active: false, cost: 30 },
    tree: { locked: true, ability: "arrow_rain", greyed: true, cost: null },
    costChannel: "stamina",
    cooldowns: { ability: null, tree: null },
  });

  it("should lock the 3 square again: its picture gone, the sweep stopped", () => {
    const fake = fakeScene();
    const bar = new AbilityBar(fake.scene);
    bar.show(SPENT);
    expect(knockoutOf("arrow_rain")).toBeDefined();
    expect(fake.updates).toHaveLength(1);

    bar.show(RESET);

    expect(knockoutOf("arrow_rain")).toBeUndefined();
    expect(knockoutOf("locked")!.deps.ink).toBe(GREYED);
    expect(textAt(fake.texts(), ...plaqueCentre(frame().squares.tree.plaque))?.words).toBe("3");
    expect(fake.updates).toEqual([]);
  });

  it("should name the right-click by its class again in a tooltip standing through it", () => {
    const fake = fakeScene();
    const bar = new AbilityBar(fake.scene);
    bar.show(SPENT);
    fake.zones()[SQUARE.ability].handlers.pointerover();
    expect(fake.tipTexts()[0]?.words).toBe("Shadow Shot");

    bar.show(RESET);

    expect(fake.tipTexts().map((t) => t.words)).toContain("Heavy Shot");
    expect(fake.tipTexts().map((t) => t.words)).not.toContain("Shadow Shot");
  });
});
