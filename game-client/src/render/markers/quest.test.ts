import { describe, expect, it } from "vitest";
import type { QuestDef } from "@/data/quests";
import { ASH, CAIRN, ORE, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import type { QuestListView } from "@/stores/questStore";
import { palette } from "@/utils/canvasPalette";
import { sigilPoints } from "./npc";
import { FIELD_MARKER_OUTLINE } from "./markers";
import {
  FIELD_QUEST_MARK_STROKE,
  QUEST_MARK_H,
  paintMarkerShapes,
  questMarkKind,
  questMarkShapes,
  type MarkerPainter,
} from "./quest";

// FS-VHYYH §G R54: the mark over an NPC with something for this player, ready over available, none for a
// quest in progress; drawn as the function marker is (FS-MRZH7 req 4).

const quest = (id: string, giver: string, turnIn = giver): QuestDef => ({
  id,
  name: id,
  description: "",
  giver,
  turn_in: turnIn,
  poster: "",
  cadence: giver === "notice_board" ? "daily" : "",
  rarity: giver === "notice_board" ? "common" : "",
  summary: giver === "notice_board" ? "A notice of the test." : "",
  prerequisites: { quests: [], min_level: 0, max_level: 0 },
  in_order: false,
  objectives: [
    { label: "x", count: 1, kind: "npc_talked", filter: {}, note: "x" },
  ],
  rewards: { gold: 0, experience: 0, items: [] },
  quest_items: [],
  quest_lines: { offer: ["o"], turn_in: ["t"] },
});

/** A quest given and taken by the warden that asks the player to talk to the bellringer, who has words for it. */
const asking: QuestDef = {
  ...quest("asking", "warden"),
  objectives: [
    {
      label: "Ask the Bellringer",
      count: 1,
      kind: "npc_talked",
      filter: { npc: "bellringer" },
      line: ["Well?"],
      note: "Asked.",
    },
  ],
};

const defs: Record<string, QuestDef> = {
  asking,
  offered: quest("offered", "warden"),
  handed: quest("handed", "smith", "warden"),
  other: quest("other", "smith"),
};
const definitions = (id: string) => defs[id];

const view = (over: Partial<QuestListView> = {}): QuestListView => ({
  held: [],
  available: [],
  ...over,
});

describe("questMarkKind (FS-VHYYH R54)", () => {
  it("should mark the giver of an available quest, and nobody else", () => {
    const v = view({ available: ["offered"] });
    expect(questMarkKind(v, "warden", definitions)).toBe("available");
    expect(questMarkKind(v, "smith", definitions)).toBeNull();
  });

  it("should mark the turn-in NPC of a ready quest, not its giver", () => {
    const v = view({
      held: [{ quest_id: "handed", state: "ready_to_turn_in", progress: [1] }],
    });
    expect(questMarkKind(v, "warden", definitions)).toBe("ready");
    expect(questMarkKind(v, "smith", definitions)).toBeNull();
  });

  it("should let ready win over available on the same NPC", () => {
    const v = view({
      available: ["offered"],
      held: [{ quest_id: "handed", state: "ready_to_turn_in", progress: [1] }],
    });
    expect(questMarkKind(v, "warden", definitions)).toBe("ready");
  });

  // owner, 2026-12-11, at the browser check: the NPC a held quest sends the player to wears a question mark
  it("should mark the NPC a quest in progress still asks the player to talk to, and not once that talk is done", () => {
    const held = (progress: number) =>
      view({
        held: [
          { quest_id: "asking", state: "in_progress", progress: [progress] },
        ],
      });
    expect(questMarkKind(held(0), "bellringer", definitions)).toBe("talk");
    expect(questMarkKind(held(0), "warden", definitions)).toBeNull();
    expect(questMarkKind(held(1), "bellringer", definitions)).toBeNull();
    expect(
      questMarkKind(view({ available: ["asking"] }), "bellringer", definitions),
    ).toBeNull();
  });

  it("should let ready win over a talk, and a talk over available, on the same NPC", () => {
    const talking = {
      quest_id: "asking",
      state: "in_progress" as const,
      progress: [0],
    };
    const ready = { ...quest("back", "smith", "bellringer"), id: "back" };
    const offered = quest("given", "bellringer");
    const more = (id: string) => ({ ...defs, back: ready, given: offered })[id];
    expect(
      questMarkKind(
        view({ held: [talking], available: ["given"] }),
        "bellringer",
        more,
      ),
    ).toBe("talk");
    expect(
      questMarkKind(
        view({
          held: [
            talking,
            { quest_id: "back", state: "ready_to_turn_in", progress: [1] },
          ],
        }),
        "bellringer",
        more,
      ),
    ).toBe("ready");
  });

  it.each(["in_progress", "paying_out"] as const)(
    "should show no mark for a held quest %s",
    (state) => {
      const v = view({ held: [{ quest_id: "handed", state, progress: [0] }] });
      expect(questMarkKind(v, "warden", definitions)).toBeNull();
      expect(questMarkKind(v, "smith", definitions)).toBeNull();
    },
  );

  it("should show no mark for a quest not available, nor one the golden lacks (R9, R31)", () => {
    expect(questMarkKind(view(), "warden", definitions)).toBeNull();
    expect(
      questMarkKind(view({ available: ["void"] }), "warden", definitions),
    ).toBeNull();
  });

  it("should show no mark over an NPC without an id", () => {
    expect(
      questMarkKind(view({ available: ["offered"] }), "", definitions),
    ).toBeNull();
    expect(
      questMarkKind(view({ available: ["offered"] }), undefined, definitions),
    ).toBeNull();
  });

  it("should read the golden's definitions by default", () => {
    expect(
      questMarkKind(view({ available: ["thin_the_dead"] }), "warden"),
    ).toBe("available");
  });
});

// FS-S7HGK R20: the board's mark follows R54 from the player's own list: a question mark for a ready board
// quest, which wins, else an exclamation mark for an available posting, else none
describe("the notice board's quest mark (FS-S7HGK R20)", () => {
  const board = (over: Partial<QuestListView> & { board_done?: string[] } = {}) => questMarkKind(view(over), "notice_board", boardDefinitions);

  it("should be a question mark for a ready board quest, winning over an available posting", () => {
    expect(board({ held: [{ quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] }], available: [TALLOW.id] })).toBe("ready");
  });

  it("should be an exclamation mark for an available posting", () => {
    expect(board({ available: [TALLOW.id] })).toBe("available");
    expect(board({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [1] }], available: [TALLOW.id] })).toBe("available");
  });

  it("should be none with only quests held in progress, paying out or done (Edge States: every posting done today)", () => {
    expect(
      board({
        held: [
          { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
          { quest_id: ORE.id, state: "paying_out", progress: [4] },
        ],
        board_done: [TALLOW.id],
      }),
    ).toBeNull();
    expect(board()).toBeNull();
  });

  // FS-S7HGK §Change X23: the same rule over both cadences
  it("should be a question mark for a ready weekly quest, winning over an available daily one", () => {
    expect(board({ held: [{ quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] }], available: [TALLOW.id] })).toBe("ready");
  });

  it("should be an exclamation mark for an available weekly quest with no daily one available", () => {
    expect(board({ available: [CAIRN.id], board_done: [TALLOW.id] })).toBe("available");
    expect(board({ held: [{ quest_id: WOLVES.id, state: "in_progress", progress: [1] }], available: [CAIRN.id] })).toBe("available");
  });

  it("should be none with weekly quests only held in progress or done", () => {
    expect(board({ held: [{ quest_id: CAIRN.id, state: "in_progress", progress: [1] }], board_done: [ASH.id] })).toBeNull();
  });
});

describe("questMarkShapes (FS-VHYYH R54)", () => {
  it.each(["available", "ready"] as const)(
    "should stand the %s mark on its foot, centred, within its height",
    (kind) => {
      const shapes = questMarkShapes(kind, 100, 50);
      expect(shapes.length).toBeGreaterThan(1);
      const points = shapes.flat();
      expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(50);
      expect(Math.min(...points.map((p) => p.y))).toBeGreaterThanOrEqual(
        50 - QUEST_MARK_H - 1e-9,
      );
      const xs = points.map((p) => p.x);
      expect(Math.max(...xs) - 100).toBeCloseTo(100 - Math.min(...xs), 0);
    },
  );

  it("should draw the two marks differently", () => {
    expect(questMarkShapes("available", 0, 0)).not.toEqual(
      questMarkShapes("ready", 0, 0),
    );
  });

  it("should draw a talk's mark as the question mark (owner, 2026-12-11)", () => {
    expect(questMarkShapes("talk", 100, 50)).toEqual(
      questMarkShapes("ready", 100, 50),
    );
  });
});

describe("paintMarkerShapes (FS-MRZH7 req 4)", () => {
  function recorder() {
    const calls: unknown[][] = [];
    const g: MarkerPainter = {
      fillStyle: (...a) => calls.push(["fillStyle", ...a]),
      fillPoints: (...a) => calls.push(["fillPoints", ...a]),
      lineStyle: (...a) => calls.push(["lineStyle", ...a]),
      strokePoints: (...a) => calls.push(["strokePoints", ...a]),
    };
    return { g, calls };
  }

  it("should paint one shape exactly as the sigil always was: amber, then the marker stroke at 1.5", () => {
    const { g, calls } = recorder();
    const points = sigilPoints(0, 0);
    paintMarkerShapes(g, [points]);
    expect(calls).toEqual([
      ["fillStyle", palette.markerFunction, 1],
      ["fillPoints", points, true],
      ["lineStyle", 1.5, palette.markerStroke, 1],
      ["strokePoints", points, true],
    ]);
  });

  it("should fill every shape before outlining any", () => {
    const { g, calls } = recorder();
    paintMarkerShapes(g, questMarkShapes("available", 0, 0));
    expect(calls.map((c) => c[0])).toEqual([
      "fillStyle",
      "fillPoints",
      "fillPoints",
      "lineStyle",
      "strokePoints",
      "strokePoints",
    ]);
  });
});

// The owner's quests browser check (I-VHYYH-19, 2026-12-11): in a field the quest mark wore the field's
// 3 px outline, and a stroke is centred on the shape's edge, so on a stem 3 px wide it left no amber.
describe("a field's quest mark outline (FS-X2F2H R54; I-VHYYH-19)", () => {
  /** The narrowest amber run of each mark: the width across its stem's foot, where it is thinnest. */
  const stemFoot = (kind: "available" | "ready") => {
    const [stem] = questMarkShapes(kind, 0, 0);
    const foot = Math.max(...stem.map((p) => p.y));
    const xs = stem.filter((p) => Math.abs(p.y - foot) < 1e-9).map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  };

  it("should be thinner than the outline the field's names wear", () => {
    expect(FIELD_QUEST_MARK_STROKE).toBeLessThan(
      FIELD_MARKER_OUTLINE.thickness,
    );
    expect(FIELD_QUEST_MARK_STROKE).toBeGreaterThan(0);
  });

  it.each(["available", "ready"] as const)(
    "should leave the %s mark's stem at least as much amber as outline",
    (kind) => {
      // half the stroke falls inside each edge
      expect(stemFoot(kind) - FIELD_QUEST_MARK_STROKE).toBeGreaterThanOrEqual(
        FIELD_QUEST_MARK_STROKE,
      );
    },
  );
});
