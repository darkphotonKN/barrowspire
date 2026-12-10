import { describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { QUEST_LOG_DEPTH, QuestLogPanel } from "./QuestLogPanel";
import { questLogFrame } from "./questLogLayout";
import { ABANDON, ABANDON_ASK, KEEP, NO_QUESTS, questLogView, type QuestLogView } from "./questLogModel";
import type { QuestLogWiring } from "./uiSceneQuests";
import type { HeldQuestPayload } from "@/assets/types/client";

// FS-VHYYH §G R49–R51 (I-VHYYH-13): the quest log's window on a recording stand-in for the UI scene:
// every item of R49 and its empty state, the abandon control and its confirm, no control on a quest paying
// out, the ×, its ground in the windows' band, and pages past what fits.

interface Made {
  kind: "text" | "graphics" | "zone" | "container";
  words?: string;
  x?: number;
  y?: number;
  visible: boolean;
  depth?: number;
  interactive?: boolean;
  children?: Made[];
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
        if (prop === "setVisible") return (v: boolean) => ((rec.visible = v), self);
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
      text: (x: number, y: number, words: string) =>
        chain({ kind: "text", words, x, y, visible: true, destroyed: false }, { width: words.length * 6, height: LINE }),
      zone: () => chain({ kind: "zone", visible: true, destroyed: false }),
      container: (_x: number, _y: number, children: unknown[] = []) =>
        chain({ kind: "container", visible: true, children: children.map((c) => recOf.get(c)!).filter(Boolean), destroyed: false }),
    },
  };
  const live = () => made.filter((m) => !m.destroyed);
  const words = () => live().filter((m) => m.kind === "text" && m.visible && m.words).map((m) => m.words!);
  const text = (words: string) => live().find((m) => m.kind === "text" && m.words === words);
  return { scene: scene as never, live, words, text };
}

const source = (held: HeldQuestPayload[]) => ({ held, available: [], cap: 20, refusal: null });

function opened(view: QuestLogView) {
  const env = stage();
  const wiring: QuestLogWiring = { dismiss: vi.fn(), ask: vi.fn(), answer: vi.fn(), paged: vi.fn(), hovered: vi.fn() };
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
    const panel = new QuestLogPanel(env.scene, { dismiss: () => {}, ask: () => {}, answer: () => {}, paged: () => {}, hovered: () => {} });
    panel.show(questLogView(source([])));
    expect(env.live()).toEqual([]);
  });

  it("should show each held quest's name, description, objectives as n / count and rewards, held / cap, and its ×", () => {
    const { words } = opened(questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }])));
    expect(words()).toEqual(
      expect.arrayContaining([
        "QUEST LOG",
        "×",
        "Held 1 / 20",
        "Thin the Dead",
        "Bone Archers put down",
        "3 / 10",
        "Rewards: 150 gold · 300 experience · Superior Heal Potion",
        ABANDON,
      ]),
    );
    expect(words().some((w) => w.startsWith("Bone Archers hold the Spire's lower halls"))).toBe(true);
  });

  it("should mark a ready quest with its turn-in NPC, and keep its abandon control", () => {
    const { words } = opened(questLogView(source([{ quest_id: "thin_the_dead", state: "ready_to_turn_in", progress: [10] }])));
    expect(words()).toEqual(expect.arrayContaining(["Ready to turn in. Return to the Elder.", "10 / 10", ABANDON]));
  });

  it("should say a paying-out quest's rewards are on their way, with no controls", () => {
    const { words } = opened(questLogView(source([{ quest_id: "come_back_alive", state: "paying_out", progress: [1] }])));
    expect(words()).toContain("Its rewards are on their way.");
    expect(words()).not.toContain(ABANDON);
  });

  it("should say so with no quest held", () => {
    const { words } = opened(questLogView(source([])));
    expect(words()).toEqual(expect.arrayContaining([NO_QUESTS, "Held 0 / 20"]));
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

  it("should show the confirm under the asked quest, and answer it with Abandon or Keep", () => {
    const env = opened(questLogView(held, "thin_the_dead"));
    expect(env.words()).toEqual(expect.arrayContaining([ABANDON_ASK, ABANDON, KEEP]));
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

describe("the quest log's pages (FS-VHYYH R49, the cap of 20)", () => {
  /** `n` quests, each named for its place. */
  function many(n: number): QuestLogView {
    const one = questLogView(source([{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }])).entries[0];
    return { held: `Held ${n} / 20`, empty: null, asking: null, refusal: null, entries: Array.from({ length: n }, (_, i) => ({ ...one, id: `q${i}`, name: `Quest ${i}` })) };
  }

  it("should show the quests that fit and turn to the rest at the foot", () => {
    const env = opened(many(20));
    const shown = () => env.words().filter((w) => w.startsWith("Quest "));
    const first = shown();
    expect(first[0]).toBe("Quest 0");
    expect(first.length).toBeLessThan(20);
    expect(env.words()).not.toContain("‹");

    const next = env.at("›");
    env.panel.pointerDown(next.x, next.y);
    expect(env.wiring.paged).toHaveBeenCalledOnce();
    expect(shown()[0]).toBe(`Quest ${first.length}`);
    expect(env.words()).toContain("‹");
  });

  it("should keep every quest inside the body on its page", () => {
    const env = opened(many(20));
    const { body } = env.frame;
    for (const m of env.live().filter((t) => t.kind === "text" && t.visible && t.words?.startsWith("Quest "))) {
      expect(m.y!).toBeGreaterThanOrEqual(body.y);
      expect(m.y! + LINE).toBeLessThanOrEqual(body.y + body.height);
    }
  });
});
