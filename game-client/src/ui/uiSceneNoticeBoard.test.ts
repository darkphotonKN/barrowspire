import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { CAIRN, ORE, STRAYS, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import { createQuestStore } from "@/stores/questStore";
import type { NoticeBoardView } from "./noticeBoardModel";
import { GameUiBridge, NO_FACTS, type UiRequest, type World, type WorldReport } from "./uiBridge";
import { heardInterfaceSounds } from "./uiSceneSounds.standin";
import {
  NOTICE_PICK_SOUNDS,
  UiNoticeBoardSlot,
  nextNoticePick,
  type NoticeBoardPiece,
  type NoticeBoardWiring,
} from "./uiSceneNoticeBoard";

// FS-S7HGK §Change: The notice board window W6, W9, W13, W16, W17 (I-S7HGK-19): the window on the UI scene, opened
// and closed by the town, reading the quest store itself; its tabs, its chosen notice with a paper rustle (owner,
// 2026-12-12), its countdown kept on the minute, its E, Tab and × keys.

const MINUTE = 60_000;

const list = (over: Partial<QuestListPayload> = {}): QuestListPayload => ({
  held: [
    { quest_id: WOLVES.id, state: "in_progress", progress: [1] },
    { quest_id: ORE.id, state: "ready_to_turn_in", progress: [4] },
  ],
  available: [TALLOW.id, CAIRN.id],
  board_done: [STRAYS.id],
  cap: 20,
  ...over,
});

interface BuiltBoard extends NoticeBoardPiece {
  wiring: NoticeBoardWiring;
  open_: boolean;
  shown: NoticeBoardView[];
  destroyed: boolean;
}

function onSlot(start: QuestListPayload = list()) {
  // the town's side: it owns whether the window is open, and answers the window's close by taking it down
  let open = false;
  const asked: UiRequest[] = [];
  const clock = { now: Date.UTC(2026, 11, 11, 12, 48, 30) };
  const store = createQuestStore();
  store.getState().apply(start);
  const town = (world: World = "hub"): WorldReport => ({
    world,
    windows: () => ({ letter: false, board: open }),
    blockers: () => ({ dialogue: false }),
    facts: () => NO_FACTS,
    answer: (request) => {
      asked.push(request);
      if (request.kind === "close" && request.window === "board" && open) {
        open = false;
        slot.hear({ kind: "close" });
      }
    },
  });
  const { bridge, heard } = heardInterfaceSounds(new GameUiBridge());
  const built: BuiltBoard[] = [];
  let random = 0;
  const slot = new UiNoticeBoardSlot(
    bridge,
    (wiring) => {
      const piece: BuiltBoard = {
        wiring,
        open_: false,
        shown: [],
        destroyed: false,
        isOpen: () => piece.open_,
        open: () => void (piece.open_ = true),
        close: () => void (piece.open_ = false),
        show: (view) => void piece.shown.push(view),
        pointerMove: () => {},
        pointerDown: () => piece.open_,
        pointerWheel: () => piece.open_,
        owns: () => false,
        relayout: () => {},
        destroy: () => void (piece.destroyed = true),
      };
      built.push(piece);
      return piece;
    },
    { store, definitions: boardDefinitions, now: () => clock.now, random: () => random },
  );
  bridge.report(town());
  slot.world(bridge.world);
  /** The town's E at the board: it opens the window inside its act, as HubScene does. */
  const openBoard = () =>
    bridge.act(() => {
      open = true;
      slot.hear({ kind: "open" });
    });
  const shown = () => built.at(-1)!.shown.at(-1)!;
  return { bridge, heard, slot, built, store, asked, clock, openBoard, shown, town, setRandom: (r: number) => (random = r), isTownOpen: () => open };
}

describe("the notice board window's open and close (FS-S7HGK W6, W16)", () => {
  it("should open on Daily with its first notice chosen, with the windows' open sound", () => {
    const t = onSlot();
    t.heard();
    t.openBoard();
    expect(t.slot.isOpen()).toBe(true);
    expect(t.shown()).toMatchObject({ tab: "daily", chosen: ORE.id });
    expect(t.shown().notices.map((n) => n.id)).toEqual([ORE.id, WOLVES.id, TALLOW.id, STRAYS.id]);
    expect(t.heard()).toEqual(["character_open"]);
  });

  it("should ask the town to close it on its ×, with the windows' close sound", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    t.built[0].wiring.dismiss();
    expect(t.asked).toEqual([{ kind: "close", window: "board" }]);
    expect(t.slot.isOpen()).toBe(false);
    expect(t.built[0].destroyed).toBe(true);
    expect(t.heard()).toEqual(["character_close"]);
  });

  it("should ask the town to close it on E, and flip its tabs on Tab", () => {
    const t = onSlot();
    t.openBoard();
    t.slot.keys({ e: false, tab: true });
    expect(t.shown()).toMatchObject({ tab: "weekly", chosen: CAIRN.id });
    t.slot.keys({ e: false, tab: true });
    expect(t.shown().tab).toBe("daily");
    t.slot.keys({ e: true, tab: false });
    expect(t.asked).toEqual([{ kind: "close", window: "board" }]);
    expect(t.slot.isOpen()).toBe(false);
  });

  it("should do nothing with its keys while closed", () => {
    const t = onSlot();
    t.slot.keys({ e: true, tab: true });
    expect(t.asked).toEqual([]);
    expect(t.built).toEqual([]);
  });

  it("should open on Daily again after a close, its first notice chosen", () => {
    const t = onSlot();
    t.openBoard();
    t.slot.keys({ e: false, tab: true });
    t.built[0].wiring.choose(CAIRN.id);
    t.slot.keys({ e: true, tab: false });
    t.openBoard();
    expect(t.shown()).toMatchObject({ tab: "daily", chosen: ORE.id });
  });

  it("should go, sending nothing and playing nothing, as the town leaves", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    t.bridge.left("hub");
    t.slot.world(null);
    expect(t.slot.isOpen()).toBe(false);
    expect(t.built[0].destroyed).toBe(true);
    expect(t.asked).toEqual([]);
    expect(t.heard()).toEqual([]);
  });

  it("should open in no world but the town", () => {
    const t = onSlot();
    t.slot.world(t.town("run"));
    t.slot.hear({ kind: "open" });
    expect(t.built).toEqual([]);
  });
});

describe("the notice board window's tabs and chosen notice (FS-S7HGK W9, W13; owner 2026-12-12)", () => {
  it("should show a tab pressed silently, sending nothing, its first notice chosen", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    t.built[0].wiring.tab("weekly");
    expect(t.shown()).toMatchObject({ tab: "weekly", chosen: CAIRN.id });
    expect(t.heard()).toEqual([]);
    expect(t.asked).toEqual([]);
    const drawn = t.built[0].shown.length;
    t.built[0].wiring.tab("weekly");
    expect(t.built[0].shown).toHaveLength(drawn);
  });

  it("should choose a notice pressed with a paper rustle, sending nothing", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    t.built[0].wiring.choose(TALLOW.id);
    expect(t.shown().chosen).toBe(TALLOW.id);
    expect(NOTICE_PICK_SOUNDS).toContain(t.heard()[0]);
    expect(t.asked).toEqual([]);
  });

  it("should play nothing for the notice already chosen, nor for one not on the tab", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    t.built[0].wiring.choose(ORE.id);
    t.built[0].wiring.choose(CAIRN.id);
    expect(t.heard()).toEqual([]);
    expect(t.shown().chosen).toBe(ORE.id);
  });

  it("should never play the same rustle twice running", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    const played: string[] = [];
    const ids = [TALLOW.id, WOLVES.id, STRAYS.id, ORE.id, TALLOW.id, WOLVES.id];
    ids.forEach((id, i) => {
      t.setRandom([0, 0.99, 0.5, 0, 0.2, 0.7][i]);
      t.built[0].wiring.choose(id);
      played.push(...t.heard());
    });
    expect(played).toHaveLength(ids.length);
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });

  it("should keep the chosen notice across a fresh list, and give way to the first once it leaves (W13, W17)", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.store.getState().apply(list({ board_done: [] }));
    expect(t.shown().chosen).toBe(TALLOW.id);
    expect(t.shown().notices.map((n) => n.id)).toEqual([ORE.id, WOLVES.id, TALLOW.id]);
    t.store.getState().apply(list({ available: [CAIRN.id] }));
    expect(t.shown().chosen).toBe(ORE.id);
  });

  it("should keep the tab shown when a fresh list lands, its marks redrawn", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.tab("weekly");
    t.store.getState().apply(list({ held: [{ quest_id: CAIRN.id, state: "ready_to_turn_in", progress: [4] }], available: [] }));
    expect(t.shown().tab).toBe("weekly");
    expect(t.shown().tabs.map((x) => x.mark)).toEqual([undefined, "?"]);
  });

  it("should stop redrawing from the store once it closes", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.dismiss();
    const drawn = t.built[0].shown.length;
    t.store.getState().apply(list({ available: [] }));
    expect(t.built[0].shown).toHaveLength(drawn);
  });
});

describe("the notice board window's countdown (FS-S7HGK W9)", () => {
  const rollovers = (now: number) => ({ daily: now - 30_000 + 3 * 60 * MINUTE + 12 * MINUTE, weekly: now - 30_000 + 76 * 60 * MINUTE });

  it("should stand the shown tab's countdown, redrawn just past each whole minute while open", () => {
    const t = onSlot();
    t.store.getState().apply(list({ board_rollovers: rollovers(t.clock.now) }));
    t.openBoard();
    expect(t.shown().countdown).toBe("New notices in 3h 11m");
    const drawn = t.built[0].shown.length;
    t.clock.now += 29_000;
    t.slot.sync();
    expect(t.built[0].shown).toHaveLength(drawn);
    t.clock.now += 1_001;
    t.slot.sync();
    expect(t.shown().countdown).toBe("New notices in 3h 10m");
    t.slot.keys({ e: false, tab: true });
    expect(t.shown().countdown).toBe("New notices in 3d 3h");
  });

  it("should stand none without board_rollovers", () => {
    const t = onSlot();
    t.openBoard();
    expect(t.shown().countdown).toBeNull();
  });
});

describe("nextNoticePick (owner 2026-12-12)", () => {
  it("should pick one of the three with none last, and one of the other two after one", () => {
    expect(nextNoticePick(null, 0)).toBe("notice_pick_1");
    expect(nextNoticePick(null, 0.99)).toBe("notice_pick_3");
    expect(nextNoticePick("notice_pick_1", 0)).toBe("notice_pick_2");
    expect(nextNoticePick("notice_pick_1", 0.99)).toBe("notice_pick_3");
    expect(nextNoticePick("notice_pick_2", 0.5)).toBe("notice_pick_3");
  });
});
