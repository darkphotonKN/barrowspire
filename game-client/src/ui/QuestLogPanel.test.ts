import { describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { palette, toCss } from "@/utils/canvasPalette";
import { QUEST_LOG_DEPTH, QuestLogPanel } from "./QuestLogPanel";
import { DETAIL_STEP, questLogFrame } from "./questLogLayout";
import { ABANDON, ABANDON_ASK, KEEP, NO_QUESTS, PAYING_MARK, READY_MARK, TRACK, TRACK_FULL, questLogView, type QuestLogView } from "./questLogModel";
import type { QuestLogWiring } from "./uiSceneQuests";
import type { HeldQuestPayload } from "@/assets/types/client";
import { fixtureDefinitions } from "@/data/questItems.fixture";
import { TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";

// FS-VHYYH §G R49–R51 (I-VHYYH-13; owner 2026-12-11): the quest log's window on a recording stand-in for the
// UI scene: the list of titles with their marks, paged past what fits; the chosen quest beside it with every
// item of R49, clipped to its pane and scrolled by the wheel; the empty state; the abandon control and its
// confirm, no control on a quest paying out; the ×, and its ground in the windows' band.

interface Made {
  kind: "text" | "graphics" | "zone" | "container" | "layer";
  words?: string;
  /** A text's type size, from its style. */
  px?: number;
  /** A text's colour, from its style. */
  color?: string;
  x?: number;
  y?: number;
  visible: boolean;
  depth?: number;
  interactive?: boolean;
  children?: Made[];
  /** Graphics: each filled rect, in its own space. */
  fills?: { x: number; y: number; width: number; height: number }[];
  destroyed: boolean;
}

/** Each text's measure: 6 px a letter, one 14 px line. */
const LINE = 14;

function stage() {
  const made: Made[] = [];
  const recOf = new Map<unknown, Made>();
  const chain = (rec: Made, extra: Record<string, unknown> = {}) => {
    const self: Record<string, unknown> = new Proxy(extra, {
      get: (t, prop: string) => {
        if (prop in t) return t[prop];
        if (prop === "setDepth") return (d: number) => ((rec.depth = d), self);
        if (prop === "setInteractive") return () => ((rec.interactive = true), self);
        if (prop === "setY") return (y: number) => ((rec.y = y), self);
        if (prop === "setPosition") return (x: number, y: number) => ((rec.x = x), (rec.y = y), self);
        if (prop === "setVisible") return (v: boolean) => ((rec.visible = v), self);
        if (prop === "setText")
          return (w: string) => {
            rec.words = w;
            t.width = w.length * 6;
            return self;
          };
        if (prop === "add")
          return (child: unknown) => {
            const c = recOf.get(child);
            if (c) (rec.children ??= []).push(c);
            return self;
          };
        if (prop === "clear") return () => ((rec.fills = []), self);
        if (prop === "fillRect" || prop === "fillRoundedRect")
          return (x: number, y: number, width: number, height: number) => ((rec.fills ??= []).push({ x, y, width, height }), self);
        if (prop === "destroy") return () => [rec, ...(rec.children ?? [])].forEach((m) => (m.destroyed = true));
        return () => self;
      },
    });
    recOf.set(self, rec);
    made.push(rec);
    return self;
  };
  const scene = {
    add: {
      graphics: () => chain({ kind: "graphics", visible: true, destroyed: false }),
      text: (x: number, y: number, words: string, style?: { fontSize?: string; color?: string }) =>
        chain(
          { kind: "text", words, x, y, px: style?.fontSize ? parseFloat(style.fontSize) : undefined, color: style?.color, visible: true, destroyed: false },
          { width: words.length * 6, height: words.split("\n").length * LINE },
        ),
      zone: () => chain({ kind: "zone", visible: true, destroyed: false }),
      container: (_x: number, _y: number, children: unknown[] = []) =>
        chain({ kind: "container", visible: true, children: children.map((c) => recOf.get(c)!).filter(Boolean), destroyed: false }),
      // no filters: the canvas renderer's branch of `maskInView`, a geometry mask
      layer: () => chain({ kind: "layer", visible: true, children: [], destroyed: false }, { filters: null }),
    },
    make: { graphics: () => chain({ kind: "graphics", visible: true, destroyed: false }) },
    cameras: { main: { originX: 0, originY: 0 } },
  };
  const live = () => made.filter((m) => !m.destroyed);
  const words = () => live().filter((m) => m.kind === "text" && m.visible && m.words).map((m) => m.words!);
  const text = (words: string) => live().find((m) => m.kind === "text" && m.words === words);
  /** What the chosen quest's pane holds: the words in its masked layer. */
  const pane = () =>
    live()
      .filter((m) => m.kind === "layer")
      .flatMap((m) => m.children ?? [])
      .filter((m) => m.kind === "text" && !m.destroyed)
      .map((m) => m.words!);
  return { scene: scene as never, live, words, text, pane };
}

const source = (held: HeldQuestPayload[]) => ({ held, available: [], cap: 20, refusal: null });

const THREE: HeldQuestPayload[] = [
  { quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [15] },
  { quest_id: "the_bell_at_night", state: "in_progress", progress: [0] },
  { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
];

function wired(): QuestLogWiring {
  return { dismiss: vi.fn(), ask: vi.fn(), answer: vi.fn(), select: vi.fn(), track: vi.fn(), paged: vi.fn(), hovered: vi.fn() };
}

function opened(view: QuestLogView) {
  const env = stage();
  const wiring = wired();
  const panel = new QuestLogPanel(env.scene, wiring);
  panel.open();
  panel.show(view);
  const frame = questLogFrame(viewport);
  /** The middle of the control labelled `words`. */
  const at = (words: string) => {
    const t = env.text(words)!;
    return { x: t.x!, y: t.y! };
  };
  return { ...env, panel, wiring, frame, at };
}

describe("the quest log's window (FS-VHYYH R49)", () => {
  it("should draw nothing until it opens", () => {
    const env = stage();
    const panel = new QuestLogPanel(env.scene, wired());
    panel.show(questLogView(source([])));
    expect(env.live()).toEqual([]);
  });

  it("should list each held quest by its title alone, with the short mark of one ready or paying out", () => {
    const { words, pane } = opened(questLogView(source(THREE), null, "the_bell_at_night"));
    expect(words()).toEqual(expect.arrayContaining(["QUEST LOG", "×", "Held 3 / 20", "Thin the Dead", "The Bell at Night", "The First Stair", READY_MARK, PAYING_MARK]));
    // the other quests' words are nowhere: only the chosen one's stand in the pane
    expect(words()).not.toContain("Spire monsters put down");
    expect(pane()).not.toContain("Thin the Dead");
  });

  it("should show the chosen quest beside the list: its name, description, objectives as n / count, rewards and Abandon", () => {
    const { pane } = opened(questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }])));
    expect(pane()).toEqual(
      expect.arrayContaining(["Thin the Dead", "Spire monsters put down", "3 / 15", "Rewards: 150 gold · Superior Heal Potion", ABANDON]),
    );
    expect(pane().some((w) => w.startsWith("The Spire's halls are thick with the dead"))).toBe(true);
    // the Abandon at the foot of the quest's words
    const order = pane();
    expect(order.indexOf(ABANDON)).toBeGreaterThan(order.indexOf("Rewards: 150 gold · Superior Heal Potion"));
  });

  // owner, 2026-12-11, at the browser check: each stage reached adds its words to the log
  it("should show the quest's notes under the description, one for each met objective, before the objectives", () => {
    const rope = (progress: number[]) => opened(questLogView(source([{ quest_id: "who_held_the_rope", state: "in_progress", progress }]))).pane();
    const at = (words: string[], start: string) => words.findIndex((w) => w.startsWith(start));
    expect(at(rope([0, 0]), "The Pilgrim saw")).toBe(-1);
    const words = rope([1, 1]);
    const description = at(words, "The Bellringer swears no one was at the rope");
    const pilgrim = at(words, "The Pilgrim saw");
    const confessor = at(words, "The Confessor's book");
    expect(description).toBeGreaterThanOrEqual(0);
    expect(pilgrim).toBeGreaterThan(description);
    expect(confessor).toBeGreaterThan(pilgrim);
    expect(words.indexOf("Ask the Pilgrim what he saw")).toBeGreaterThan(confessor);
  });

  // FS-JSMBB R27: a collecting objective is its item's name, with where the item comes from under it
  it("should show a collecting objective's source line under it, in smaller type, until it is met", () => {
    const hides = (progress: number[]) =>
      opened(questLogView(source([{ quest_id: "fixture_hides", state: "in_progress", progress }]), null, null, [], fixtureDefinitions));
    const SOURCE = "Dropped by boars in the Gentle Meadows.";
    const { pane, text } = hides([3, 0]);
    const words = pane();
    expect(words).toEqual(expect.arrayContaining(["Boar Hide", "3 / 5", SOURCE]));
    expect(words.indexOf(SOURCE)).toBe(words.indexOf("Boar Hide") + 1);
    expect(words.indexOf(SOURCE)).toBeLessThan(words.indexOf("Tell the Herbwife"));
    expect(text(SOURCE)!.y!).toBeGreaterThan(text("Boar Hide")!.y!);
    expect(text(SOURCE)!.px!).toBeLessThan(text("Boar Hide")!.px!);
    expect(hides([5, 0]).pane()).not.toContain(SOURCE);
  });

  it("should mark a chosen ready quest with its turn-in NPC, and keep its abandon control", () => {
    const { pane } = opened(questLogView(source(THREE), null, "thin_the_dead"));
    expect(pane()).toEqual(expect.arrayContaining(["Ready to turn in. Return to the Elder.", "15 / 15", ABANDON]));
  });

  it("should say a chosen paying-out quest's rewards are on their way, with no controls", () => {
    const { pane } = opened(questLogView(source(THREE), null, "the_first_stair"));
    expect(pane()).toContain("Its rewards are on their way.");
    expect(pane()).not.toContain(ABANDON);
  });

  // FS-S7HGK R21: a board quest with a poster names it under its name; a plain notice does not
  it("should show a board quest's Posted by line right under its name, and none for a plain notice", () => {
    const board = (questId: string) =>
      opened(questLogView(source([{ quest_id: questId, state: "in_progress", progress: [0] }]), null, null, [], boardDefinitions)).pane();
    const words = board(WOLVES.id);
    expect(words.indexOf("Posted by the Cottar")).toBe(words.indexOf(WOLVES.name) + 1);
    expect(board(TALLOW.id).some((w) => w.startsWith("Posted by"))).toBe(false);
  });

  // FS-S7HGK §Change X20: a board quest's time left, under its name, after its Posted by line
  it("should show a board quest's time left after its Posted by line, or under its name for a plain notice", () => {
    const now = 1_765_400_000_000;
    const board = (questId: string) =>
      opened(
        questLogView(
          { ...source([{ quest_id: questId, state: "in_progress", progress: [0] }]), board_rollovers: { daily: now + 12 * 60_000, weekly: now + 3_600_000 } },
          null,
          null,
          [],
          boardDefinitions,
          undefined,
          now,
        ),
      ).pane();
    const posted = board(WOLVES.id);
    expect(posted.indexOf("Daily · 12m left")).toBe(posted.indexOf("Posted by the Cottar") + 1);
    const plain = board(TALLOW.id);
    expect(plain.indexOf("Daily · 12m left")).toBe(plain.indexOf(TALLOW.name) + 1);
  });

  // owner, 2026-12-12: a time left turns red in its last 30 minutes
  it("should draw a board quest's time left red in its last 30 minutes, in the label's tone before", () => {
    const now = 1_765_400_000_000;
    const colour = (left: number, words: string) => {
      const env = opened(
        questLogView(
          { ...source([{ quest_id: WOLVES.id, state: "in_progress", progress: [0] }]), board_rollovers: { daily: now + left, weekly: now + 3_600_000 } },
          null,
          null,
          [],
          boardDefinitions,
          undefined,
          now,
        ),
      );
      return env.live().find((m) => m.kind === "text" && m.words === words)?.color;
    };
    expect(colour(31 * 60_000, "Daily · 31m left")).toBe(toCss(palette.hudLabel));
    expect(colour(30 * 60_000, "Daily · 30m left")).toBe(toCss(palette.timeLeftUrgent));
  });

  it("should say so in the list with no quest held, and leave the pane blank", () => {
    const { words, pane } = opened(questLogView(source([])));
    expect(words()).toEqual(expect.arrayContaining([NO_QUESTS, "Held 0 / 20"]));
    expect(pane()).toEqual([]);
  });

  it("should clip the pane's words to the pane", () => {
    const { live, frame } = opened(questLogView(source(THREE)));
    const shape = live().find((m) => m.kind === "graphics" && (m.fills?.length ?? 0) > 0 && m.fills!.every((f) => f.x >= frame.detail.x - 1));
    expect(shape?.fills?.[0]).toMatchObject({ x: frame.detail.x, y: frame.detail.y });
  });

  it("should stand its interactive ground in the windows' band, so a press on it never reaches the world (R51)", () => {
    const { live } = opened(questLogView(source([])));
    const ground = live().find((m) => m.kind === "zone")!;
    expect(ground.interactive).toBe(true);
    expect(ground.depth).toBe(QUEST_LOG_DEPTH);
    expect(QUEST_LOG_DEPTH).toBeGreaterThanOrEqual(1100);
    expect(QUEST_LOG_DEPTH).toBeLessThan(1600);
  });
});

describe("the quest log's list (FS-VHYYH R49, owner 2026-12-11)", () => {
  it("should choose a quest pressed in the list", () => {
    const env = opened(questLogView(source(THREE)));
    const row = env.at("The First Stair");
    expect(env.panel.pointerDown(row.x + 2, row.y)).toBe(true);
    expect(env.wiring.select).toHaveBeenCalledWith("the_first_stair");
  });

  /** `n` quests, each named for its place. */
  function many(n: number, selected = "q0"): QuestLogView {
    const one = questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }])).entries[0];
    const entries = Array.from({ length: n }, (_, i) => ({ ...one, id: `q${i}`, name: `Quest ${i}` }));
    return { held: `Held ${n} / 20`, empty: null, asking: null, refusal: null, trackFull: null, selected, entries };
  }

  it("should show the titles that fit and turn to the rest at the foot", () => {
    const env = opened(many(20));
    const listed = () => env.live().filter((m) => m.kind === "text" && m.visible && /^Quest \d+$/.test(m.words!) && m.x! < env.frame.rule.x).map((m) => m.words);
    const first = listed();
    expect(first[0]).toBe("Quest 0");
    expect(first.length).toBe(env.frame.rows.length);
    expect(env.words()).not.toContain("‹");

    const next = env.at("›");
    env.panel.pointerDown(next.x, next.y);
    expect(env.wiring.paged).toHaveBeenCalledOnce();
    expect(listed()[0]).toBe(`Quest ${first.length}`);
    expect(env.words()).toContain("‹");
  });

  it("should open on the page the chosen quest stands on", () => {
    const env = opened(many(20, "q19"));
    expect(env.words()).toContain("‹");
    expect(env.live().some((m) => m.kind === "text" && m.visible && m.words === "Quest 19" && m.x! < env.frame.rule.x)).toBe(true);
  });
});

describe("the quest log's pane scrolls (FS-VHYYH R49, owner 2026-12-11)", () => {
  /** A quest whose description runs far past the pane. */
  function long(): QuestLogView {
    const view = questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }]));
    const [one] = view.entries;
    const description = Array.from({ length: 60 }, () => "word").join("\n");
    return { ...view, entries: [{ ...one, description }, { ...one, id: "q2", name: "Another" }] };
  }
  const nameY = (env: ReturnType<typeof opened>) => env.live().find((m) => m.kind === "text" && m.words === "Thin the Dead" && m.x! > env.frame.rule.x)!.y!;
  const mid = (env: ReturnType<typeof opened>) => ({ x: env.frame.detail.x + 20, y: env.frame.detail.y + 20 });

  it("should scroll the pane with the wheel over it, no higher than its top", () => {
    const env = opened(long());
    const top = nameY(env);
    expect(env.panel.pointerWheel(mid(env).x, mid(env).y, -100)).toBe(true);
    expect(nameY(env)).toBe(top);
    env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    expect(nameY(env)).toBe(top - DETAIL_STEP);
  });

  it("should scroll no further than the quest's foot, and show a scroll mark while there is more", () => {
    const env = opened(long());
    const top = nameY(env);
    for (let i = 0; i < 200; i++) env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    const bottom = nameY(env);
    env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    expect(nameY(env)).toBe(bottom);
    expect(bottom).toBeLessThan(top);
    const thumb = env.live().find((m) => m.kind === "graphics" && m.fills?.some((f) => f.x === env.frame.track.x && f.height < env.frame.track.height));
    expect(thumb).toBeDefined();
  });

  it("should take the wheel over the list without scrolling the pane, and leave the wheel off the panel alone", () => {
    const env = opened(long());
    const top = nameY(env);
    expect(env.panel.pointerWheel(env.frame.list.x + 4, env.frame.list.y + 4, 100)).toBe(true);
    expect(nameY(env)).toBe(top);
    expect(env.panel.pointerWheel(env.frame.panel.x - 10, env.frame.panel.y, 100)).toBe(false);
  });

  it("should go back to the top as another quest is chosen", () => {
    const env = opened(long());
    const top = nameY(env);
    env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    env.panel.show({ ...long(), selected: "q2" });
    env.panel.show(long());
    expect(nameY(env)).toBe(top);
  });

  it("should keep its scroll as the store redraws the same quest", () => {
    const env = opened(long());
    const top = nameY(env);
    env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    env.panel.show({ ...long(), held: "Held 2 / 21" });
    expect(nameY(env)).toBe(top - DETAIL_STEP);
  });

  it("should take no press on a control scrolled out of the pane", () => {
    const view = long();
    const env = opened(view);
    for (let i = 0; i < 200; i++) env.panel.pointerWheel(mid(env).x, mid(env).y, 100);
    // the name has scrolled up out of the pane, and the Abandon is in view at the foot
    const abandon = env.at(ABANDON);
    expect(abandon.y).toBeLessThanOrEqual(env.frame.detail.y + env.frame.detail.height);
    env.panel.pointerDown(abandon.x, abandon.y);
    expect(env.wiring.ask).toHaveBeenCalledWith("thin_the_dead");
    // scrolled back to the top, the Abandon is far below the pane: a press there is not it
    for (let i = 0; i < 200; i++) env.panel.pointerWheel(mid(env).x, mid(env).y, -100);
    const hidden = env.at(ABANDON);
    expect(hidden.y).toBeGreaterThan(env.frame.detail.y + env.frame.detail.height);
  });
});

describe("the quest log's Track control (FS-VHYYH, owner 2026-12-11)", () => {
  it("should tick the chosen quest into the tracker, paying out or not", () => {
    for (const id of ["thin_the_dead", "the_first_stair"]) {
      const env = opened(questLogView(source(THREE), null, id));
      expect(env.pane()).toContain(TRACK);
      const track = env.at(TRACK);
      env.panel.pointerDown(track.x, track.y);
      expect(env.wiring.track).toHaveBeenCalledWith(id);
    }
  });

  it("should hold an untracked quest's Track while three are tracked, with its hint, and leave a tracked one's free", () => {
    const three = ["thin_the_dead", "the_bell_at_night", "the_first_stair"];
    const free = opened(questLogView(source(THREE), null, "the_first_stair", three));
    expect(free.pane()).not.toContain(TRACK_FULL);
    const view = questLogView(source(THREE), null, "the_first_stair", three);
    const held = opened({ ...view, entries: view.entries.map((e) => (e.id === "the_first_stair" ? { ...e, tracked: false } : e)) });
    expect(held.pane()).toContain(TRACK_FULL);
    const track = held.at(TRACK);
    held.panel.pointerDown(track.x, track.y);
    expect(held.wiring.track).not.toHaveBeenCalled();
  });
});

describe("the quest log's presses (FS-VHYYH R50)", () => {
  const held = source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }]);

  it("should ask for the quest under its Abandon, and take every press on the panel", () => {
    const env = opened(questLogView(held));
    const abandon = env.at(ABANDON);
    expect(env.panel.pointerDown(abandon.x, abandon.y)).toBe(true);
    expect(env.wiring.ask).toHaveBeenCalledWith("thin_the_dead");
    expect(env.panel.pointerDown(env.frame.panel.x + 4, env.frame.panel.y + env.frame.panel.height - 4)).toBe(true);
    expect(env.panel.pointerDown(env.frame.panel.x - 10, env.frame.panel.y)).toBe(false);
  });

  it("should show the confirm in the chosen quest, and answer it with Abandon or Keep", () => {
    const env = opened(questLogView(held, "thin_the_dead"));
    expect(env.pane()).toEqual(expect.arrayContaining([ABANDON_ASK, ABANDON, KEEP]));
    const keep = env.at(KEEP);
    env.panel.pointerDown(keep.x, keep.y);
    expect(env.wiring.answer).toHaveBeenCalledWith(false);
    const yes = env.at(ABANDON);
    env.panel.pointerDown(yes.x, yes.y);
    expect(env.wiring.answer).toHaveBeenCalledWith(true);
  });

  it("should close on its ×", () => {
    const env = opened(questLogView(held));
    const close = env.at("×");
    env.panel.pointerDown(close.x, close.y);
    expect(env.wiring.dismiss).toHaveBeenCalledOnce();
  });

  it("should sound a control's hover once as the pointer comes onto it", () => {
    const env = opened(questLogView(held));
    const abandon = env.at(ABANDON);
    env.panel.pointerMove(abandon.x, abandon.y);
    env.panel.pointerMove(abandon.x + 1, abandon.y);
    expect(env.wiring.hovered).toHaveBeenCalledOnce();
  });
});
