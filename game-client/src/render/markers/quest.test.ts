import { describe, expect, it } from "vitest";
import type { QuestDef } from "@/data/quests";
import type { QuestListView } from "@/stores/questStore";
import { palette } from "@/utils/canvasPalette";
import { sigilPoints } from "./npc";
import { QUEST_MARK_H, paintMarkerShapes, questMarkKind, questMarkShapes, type MarkerPainter } from "./quest";

// FS-VHYYH §G R54: the mark over an NPC with something for this player, ready over available, none for a
// quest in progress; drawn as the function marker is (FS-MRZH7 req 4).

const quest = (id: string, giver: string, turnIn = giver): QuestDef => ({
  id,
  name: id,
  description: "",
  giver,
  turn_in: turnIn,
  prerequisites: { quests: [], min_level: 0 },
  objectives: [{ label: "x", count: 1, kind: "npc_talked", filter: {} }],
  rewards: { gold: 0, experience: 0, items: [] },
  quest_lines: { offer: ["o"], turn_in: ["t"] },
});

const defs: Record<string, QuestDef> = {
  offered: quest("offered", "warden"),
  handed: quest("handed", "smith", "warden"),
  other: quest("other", "smith"),
};
const definitions = (id: string) => defs[id];

const view = (over: Partial<QuestListView> = {}): QuestListView => ({ held: [], available: [], ...over });

describe("questMarkKind (FS-VHYYH R54)", () => {
  it("should mark the giver of an available quest, and nobody else", () => {
    const v = view({ available: ["offered"] });
    expect(questMarkKind(v, "warden", definitions)).toBe("available");
    expect(questMarkKind(v, "smith", definitions)).toBeNull();
  });

  it("should mark the turn-in NPC of a ready quest, not its giver", () => {
    const v = view({ held: [{ quest_id: "handed", state: "ready_to_turn_in", progress: [1] }] });
    expect(questMarkKind(v, "warden", definitions)).toBe("ready");
    expect(questMarkKind(v, "smith", definitions)).toBeNull();
  });

  it("should let ready win over available on the same NPC", () => {
    const v = view({ available: ["offered"], held: [{ quest_id: "handed", state: "ready_to_turn_in", progress: [1] }] });
    expect(questMarkKind(v, "warden", definitions)).toBe("ready");
  });

  it.each(["in_progress", "paying_out"] as const)("should show no mark for a held quest %s", (state) => {
    const v = view({ held: [{ quest_id: "handed", state, progress: [0] }] });
    expect(questMarkKind(v, "warden", definitions)).toBeNull();
    expect(questMarkKind(v, "smith", definitions)).toBeNull();
  });

  it("should show no mark for a quest not available, nor one the golden lacks (R9, R31)", () => {
    expect(questMarkKind(view(), "warden", definitions)).toBeNull();
    expect(questMarkKind(view({ available: ["void"] }), "warden", definitions)).toBeNull();
  });

  it("should show no mark over an NPC without an id", () => {
    expect(questMarkKind(view({ available: ["offered"] }), "", definitions)).toBeNull();
    expect(questMarkKind(view({ available: ["offered"] }), undefined, definitions)).toBeNull();
  });

  it("should read the golden's definitions by default", () => {
    expect(questMarkKind(view({ available: ["thin_the_dead"] }), "warden")).toBe("available");
  });
});

describe("questMarkShapes (FS-VHYYH R54)", () => {
  it.each(["available", "ready"] as const)("should stand the %s mark on its foot, centred, within its height", (kind) => {
    const shapes = questMarkShapes(kind, 100, 50);
    expect(shapes.length).toBeGreaterThan(1);
    const points = shapes.flat();
    expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(50);
    expect(Math.min(...points.map((p) => p.y))).toBeGreaterThanOrEqual(50 - QUEST_MARK_H - 1e-9);
    const xs = points.map((p) => p.x);
    expect(Math.max(...xs) - 100).toBeCloseTo(100 - Math.min(...xs), 0);
  });

  it("should draw the two marks differently", () => {
    expect(questMarkShapes("available", 0, 0)).not.toEqual(questMarkShapes("ready", 0, 0));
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
    expect(calls.map((c) => c[0])).toEqual(["fillStyle", "fillPoints", "fillPoints", "lineStyle", "strokePoints", "strokePoints"]);
  });
});
