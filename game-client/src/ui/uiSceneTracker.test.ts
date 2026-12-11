import { describe, expect, it } from "vitest";
import { viewport } from "@/render/viewport";
import { createQuestStore } from "@/stores/questStore";
import { createQuestTrackStore } from "@/stores/questTrackStore";
import type { QuestListPayload } from "@/assets/types/client";
import type { Rect } from "./hudCornerLayout";
import { questTrackerFrame } from "./questTrackerLayout";
import type { QuestTrackerView } from "./questTrackerModel";
import { topRightCorner } from "./topRightColumn";
import { GameUiBridge, NO_FACTS, type World, type WorldReport } from "./uiBridge";
import { heardInterfaceSounds } from "./uiSceneSounds.standin";
import { UiQuestTrackerSlot, type QuestTrackerPiece, type QuestTrackerWiring } from "./uiSceneTracker";

// FS-VHYYH §G (owner 2026-12-11, at the browser check): the quest tracker on the UI scene, built for each
// world reported, fed the quest store and the tracked quests, standing under the world's top-right column.

function aWorld(world: World, column: { bottom?: number } = {}): WorldReport {
  return {
    world,
    windows: () => ({ letter: false }),
    blockers: () => ({ dialogue: false }),
    facts: () => NO_FACTS,
    answer: () => {},
    topRightBottom: column.bottom === undefined ? undefined : () => column.bottom!,
  };
}

interface Built extends QuestTrackerPiece {
  world: World;
  wiring: QuestTrackerWiring;
  shown: { view: QuestTrackerView | null; frame: Rect }[];
  destroyed: boolean;
}

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [
    { quest_id: "thin_the_dead", state: "in_progress", progress: [3] },
    { quest_id: "the_first_stair", state: "paying_out", progress: [1] },
  ],
  available: [],
  cap: 20,
  ...over,
});

function onSlot(clock: { now: number } = { now: 0 }) {
  const { bridge, heard } = heardInterfaceSounds(new GameUiBridge(), {});
  const store = createQuestStore();
  const tracking = createQuestTrackStore({ storage: () => null, character: () => "c1" });
  const built: Built[] = [];
  const revealed: string[] = [];
  const ground = {};
  const slot = new UiQuestTrackerSlot(
    bridge,
    (world, wiring) => {
      const piece: Built = {
        world,
        wiring,
        shown: [],
        destroyed: false,
        show: (view, frame) => void piece.shown.push({ view, frame }),
        pointerMove: () => {},
        pointerDown: () => true,
        owns: (o) => o === ground,
        destroy: () => void (piece.destroyed = true),
      };
      built.push(piece);
      return piece;
    },
    { store, tracking, reveal: (id) => void revealed.push(id), now: () => clock.now },
  );
  return { bridge, heard, slot, store, tracking, built, revealed, ground };
}

describe("the quest tracker slot (FS-VHYYH, owner 2026-12-11)", () => {
  it("should track the quests the list brings while fewer than three are, and none before the first list", () => {
    const t = onSlot();
    expect(t.tracking.getState().tracked).toEqual([]);
    t.store.getState().apply(list());
    expect(t.tracking.getState().tracked).toEqual(["thin_the_dead", "the_first_stair"]);
    // a cleared store (a change of character) says nothing of the tracked quests
    t.store.getState().clear();
    expect(t.tracking.getState().tracked).toEqual(["thin_the_dead", "the_first_stair"]);
    t.store.getState().apply(list({ held: [list().held[1]] }));
    expect(t.tracking.getState().tracked).toEqual(["the_first_stair"]);
  });

  it("should build the tracker for each world and draw it under that world's column, following it", () => {
    const t = onSlot();
    t.store.getState().apply(list());
    const column = { bottom: 180 };
    t.bridge.report(aWorld("hub", column));
    t.slot.show(t.bridge.world);
    expect(t.built[0].shown.at(-1)?.view?.quests.map((q) => q.id)).toEqual(["thin_the_dead", "the_first_stair"]);
    expect(t.built[0].shown.at(-1)?.frame).toEqual(questTrackerFrame(viewport, 180));

    column.bottom = 300;
    t.slot.sync();
    expect(t.built[0].shown.at(-1)?.frame).toEqual(questTrackerFrame(viewport, 300));

    t.bridge.report(aWorld("run"));
    t.slot.show(t.bridge.world);
    expect(t.built[0].destroyed).toBe(true);
    expect(t.built[1].shown.at(-1)?.frame).toEqual(questTrackerFrame(viewport, topRightCorner(viewport, null).below));
  });

  it("should draw it again as the quests or the tracked ones change", () => {
    const t = onSlot();
    t.bridge.report(aWorld("field", { bottom: 100 }));
    t.slot.show(t.bridge.world);
    expect(t.built[0].shown.at(-1)?.view).toBeNull();
    t.store.getState().apply(list());
    t.tracking.getState().toggle("thin_the_dead");
    expect(t.built[0].shown.at(-1)?.view?.quests.map((q) => q.id)).toEqual(["the_first_stair"]);
  });

  it("should fold on its header with a click, and open the log on a name", () => {
    const t = onSlot();
    t.store.getState().apply(list());
    t.bridge.report(aWorld("hub", { bottom: 100 }));
    t.slot.show(t.bridge.world);
    t.heard();
    t.built[0].wiring.fold();
    expect(t.tracking.getState().folded).toBe(true);
    expect(t.built[0].shown.at(-1)?.view?.folded).toBe(true);
    expect(t.heard()).toEqual(["menu_click"]);
    t.built[0].wiring.fold();
    t.built[0].wiring.reveal("the_first_stair");
    expect(t.revealed).toEqual(["the_first_stair"]);
  });

  it("should take a press only on its own grounds", () => {
    const t = onSlot();
    t.bridge.report(aWorld("hub", { bottom: 100 }));
    t.slot.show(t.bridge.world);
    expect(t.slot.pointerDown(1, 1, [t.ground])).toBe(true);
    expect(t.slot.pointerDown(1, 1, [{}])).toBe(false);
    expect(t.slot.pointerDown(1, 1, [])).toBe(false);
  });
});

describe("the tracker's time left on the UI scene (FS-S7HGK §Change X20)", () => {
  it("should redraw a board quest's time left by the clock, each frame, as it reads differently", () => {
    const MINUTE = 60_000;
    const clock = { now: 1_765_400_000_000 };
    const t = onSlot(clock);
    t.store.getState().apply(
      list({
        held: [{ quest_id: "board_the_cottars_wolves", state: "in_progress", progress: [0] }],
        board_rollovers: { daily: clock.now + 13 * MINUTE, weekly: clock.now + 3 * 24 * 60 * MINUTE },
      }),
    );
    t.slot.show(aWorld("hub"));
    const timeLeft = () => t.built[0].shown.at(-1)!.view!.quests[0].timeLeft;
    expect(timeLeft()).toBe("Daily · 13m left");
    clock.now += MINUTE;
    t.slot.sync();
    expect(timeLeft()).toBe("Daily · 12m left");
  });
});
