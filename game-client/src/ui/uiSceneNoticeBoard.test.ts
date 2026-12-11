import { describe, expect, it } from "vitest";
import type { QuestListPayload } from "@/assets/types/client";
import { CAIRN, ORE, STRAYS, TALLOW, WOLVES, boardDefinitions } from "@/data/boardQuests.fixture";
import { questsPort, type QuestSocket } from "@/scenes/questPort";
import { createQuestStore } from "@/stores/questStore";
import type { NoticeBoardView } from "./noticeBoardModel";
import { GameUiBridge, NO_FACTS, type UiRequest, type World, type WorldReport } from "./uiBridge";
import { heardInterfaceSounds } from "./uiSceneSounds.standin";
import {
  NOTICE_PICK_SOUNDS,
  NOTICE_TAKE_SOUND,
  UiNoticeBoardSlot,
  nextNoticePick,
  type NoticeBoardPiece,
  type NoticeBoardWiring,
  type NoticeWarmer,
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

function onSlot(start: QuestListPayload = list(), warmer?: NoticeWarmer) {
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
  // the quest commands over a fake socket and the test's store, as the UI scene composes them over the app's
  const sent: [string, unknown][] = [];
  const socket: QuestSocket = { sendMessage: (action, payload) => void sent.push([action, payload]) };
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
    { store, definitions: boardDefinitions, now: () => clock.now, random: () => random, commands: questsPort(socket, store), warmer },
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
  return { bridge, heard, slot, built, store, asked, clock, openBoard, shown, town, sent, setRandom: (r: number) => (random = r), isTownOpen: () => open };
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

  // owner, 2026-12-12: a time left turns red in its last 30 minutes; the minute's redraw turns it, no list needed
  it("should turn the countdown red at the 30-minute crossing on the minute's redraw, with no new list", () => {
    const t = onSlot();
    // the clock stands 30 s past a whole minute; the daily rollover 31 minutes after that minute
    const minute = t.clock.now - 30_000;
    t.store.getState().apply(list({ board_rollovers: { daily: minute + 31 * MINUTE, weekly: minute + 76 * 60 * MINUTE } }));
    t.openBoard();
    expect(t.shown()).toMatchObject({ countdown: "New notices in 30m", countdownUrgent: false });
    t.clock.now = minute + MINUTE + 1;
    t.slot.sync();
    expect(t.shown()).toMatchObject({ countdown: "New notices in 29m", countdownUrgent: true });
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

// FS-S7HGK §Change: The notice board window W15 (I-S7HGK-20): Accept and Turn in sent from the window through the
// quest commands the card used, held until answered, a refusal's words standing until another notice is chosen or the
// window closes, the window open after a success.
describe("the notice board window's Accept and Turn in (FS-S7HGK W15)", () => {
  const taken = (over: Partial<QuestListPayload> = {}) =>
    list({ held: [...list().held, { quest_id: TALLOW.id, state: "in_progress", progress: [0] }], available: [CAIRN.id], ...over });

  it("should send accept_quest once for the chosen available notice, the store waiting on it, and hold Accept until answered", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.heard();
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    expect(t.sent).toEqual([["accept_quest", { quest_id: TALLOW.id }]]);
    expect(t.store.getState().accepting).toBe(TALLOW.id);
    expect(t.shown().details?.action).toEqual({ command: "accept_quest", label: "Accept", waiting: true });
    // pressed again while it waits: nothing more goes
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    expect(t.sent).toHaveLength(1);
    // nothing sounds as it goes: the paper comes off its pin as the server takes it
    expect(t.heard()).toEqual([]);
  });

  it("should stay open after a successful accept, the notice Taken as the list lands, with the notice taken from its pin", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.heard();
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.store.getState().apply(taken());
    expect(t.slot.isOpen()).toBe(true);
    expect(t.asked).toEqual([]);
    expect(t.shown().chosen).toBe(TALLOW.id);
    expect(t.shown().notices.find((n) => n.id === TALLOW.id)?.state).toBe("taken");
    expect(t.shown().details?.action).toBeNull();
    expect(t.heard()).toEqual([NOTICE_TAKE_SOUND]);
  });

  it("should send turn_in_quest once for a ready notice, held until answered; after it the notice is Done, the window open", () => {
    const t = onSlot();
    t.openBoard();
    t.heard();
    expect(t.shown().details?.action).toEqual({ command: "turn_in_quest", label: "Turn in", waiting: false });
    t.built[0].wiring.act("turn_in_quest", ORE.id);
    t.built[0].wiring.act("turn_in_quest", ORE.id);
    expect(t.sent).toEqual([["turn_in_quest", { quest_id: ORE.id }]]);
    expect(t.shown().details?.action?.waiting).toBe(true);
    expect(t.heard()).toEqual(["dialog_confirm"]);
    t.store.getState().apply(list({ held: [list().held[0]], board_done: [STRAYS.id, ORE.id] }));
    expect(t.slot.isOpen()).toBe(true);
    expect(t.shown().notices.find((n) => n.id === ORE.id)?.state).toBe("done");
    expect(t.shown().details).toMatchObject({ id: ORE.id, action: null });
    expect(t.heard()).toEqual([]);
  });

  it("should send nothing for a notice in progress or done, nor for one not chosen", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(WOLVES.id);
    t.built[0].wiring.act("turn_in_quest", WOLVES.id);
    t.built[0].wiring.act("accept_quest", WOLVES.id);
    t.built[0].wiring.choose(STRAYS.id);
    t.built[0].wiring.act("accept_quest", STRAYS.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    expect(t.sent).toEqual([]);
  });

  it("should stand a log_full refusal's words under Accept, the notice still available, and let Accept go", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.store.getState().refuse({ command: "accept_quest", quest_id: TALLOW.id, message: "Your quest log is full.", reason: "log_full" });
    expect(t.shown().details).toMatchObject({ refusal: "Your quest log is full.", action: { command: "accept_quest", waiting: false } });
    expect(t.shown().notices.find((n) => n.id === TALLOW.id)?.state).toBe("available");
  });

  it("should stand a bag_full refusal's words under Turn in, the notice still ready", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.act("turn_in_quest", ORE.id);
    t.store.getState().refuse({ command: "turn_in_quest", quest_id: ORE.id, message: "Your bag is full.", reason: "bag_full" });
    expect(t.shown().details).toMatchObject({ refusal: "Your bag is full.", action: { command: "turn_in_quest", waiting: false } });
    expect(t.shown().notices.find((n) => n.id === ORE.id)?.state).toBe("ready");
  });

  it("should clear a refusal's words as another notice is chosen, or a tab flipped", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.act("turn_in_quest", ORE.id);
    t.store.getState().refuse({ command: "turn_in_quest", quest_id: ORE.id, message: "Your bag is full.", reason: "bag_full" });
    t.built[0].wiring.choose(TALLOW.id);
    expect(t.store.getState().refusal).toBeNull();
    t.built[0].wiring.choose(ORE.id);
    expect(t.shown().details?.refusal).toBeNull();
    t.store.getState().refuse({ command: "turn_in_quest", quest_id: ORE.id, message: "Your bag is full.", reason: "bag_full" });
    t.built[0].wiring.tab("weekly");
    expect(t.store.getState().refusal).toBeNull();
  });

  it("should clear a refusal's words as the window closes, and leave another piece's refusal alone", () => {
    const t = onSlot();
    t.openBoard();
    t.store.getState().refuse({ command: "accept_quest", quest_id: TALLOW.id, message: "Your quest log is full.", reason: "log_full" });
    t.slot.keys({ e: true, tab: false });
    expect(t.store.getState().refusal).toBeNull();
    t.openBoard();
    const abandon = { command: "abandon_quest" as const, quest_id: WOLVES.id, message: "Not held.", reason: null };
    t.store.getState().refuse(abandon);
    t.built[1].wiring.choose(TALLOW.id);
    t.slot.keys({ e: true, tab: false });
    expect(t.store.getState().refusal).toEqual(abandon);
  });

  it("should keep the action held across another notice chosen while it waits, clearing an old refusal", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.store.getState().refuse({ command: "accept_quest", quest_id: TALLOW.id, message: "Your quest log is full.", reason: "log_full" });
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.built[0].wiring.choose(ORE.id);
    expect(t.shown().details?.action).toEqual({ command: "turn_in_quest", label: "Turn in", waiting: true });
    t.built[0].wiring.act("turn_in_quest", ORE.id);
    expect(t.sent).toEqual([["accept_quest", { quest_id: TALLOW.id }]]);
  });

  it("should let an accept go that the socket dropped on a reconnect, the window's Accept live again", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.store.getState().dropAccept();
    expect(t.shown().details?.action?.waiting).toBe(false);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    expect(t.sent).toHaveLength(2);
  });

  it("should forget a command unanswered as the window closes; the answer still lands in the store", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.slot.keys({ e: true, tab: false });
    t.heard();
    t.store.getState().apply(taken());
    expect(t.heard()).toEqual([]);
    t.openBoard();
    t.built[1].wiring.choose(TALLOW.id);
    expect(t.shown().details?.action).toBeNull();
    t.built[1].wiring.tab("weekly");
    expect(t.shown().details?.action).toEqual({ command: "accept_quest", label: "Accept", waiting: false });
  });

  it("should let the notice simply go when the list withdraws it before an Accept answers, holding Accept until the answer", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    t.store.getState().apply(list({ available: [] }));
    expect(t.shown().notices.some((n) => n.id === TALLOW.id)).toBe(false);
    expect(t.shown().chosen).toBe(ORE.id);
    // the store still waits on the accept (FS-JSMBB R23): a list without it is no answer, so no second accept goes
    expect(t.shown().details?.action?.waiting).toBe(true);
    t.store.getState().refuse({ command: "accept_quest", quest_id: TALLOW.id, message: "That notice is gone.", reason: "not_available" });
    expect(t.shown().details?.action?.waiting).toBe(false);
    // the refusal was for the notice that left, never shown under another's button
    expect(t.shown().details?.refusal).toBeNull();
  });

  it("should send no second accept while a rollover's list lands between an accept and its answer", () => {
    const t = onSlot();
    t.openBoard();
    t.built[0].wiring.choose(TALLOW.id);
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    // the rollover's push, the posting still standing, lands before the accept's answer
    t.store.getState().apply(list({ available: [TALLOW.id] }));
    expect(t.shown().details).toMatchObject({ id: TALLOW.id, action: { waiting: true } });
    t.built[0].wiring.act("accept_quest", TALLOW.id);
    expect(t.sent.filter(([action]) => action === "accept_quest")).toHaveLength(1);
  });
});

// owner, 2026-12-12: the painted board and papers are painted ahead, a little a frame, while the window is shut in the town
describe("the notice board's art painted ahead (FS-S7HGK §Change: The notice board window)", () => {
  function warming(start?: QuestListPayload) {
    const wanted: string[][] = [];
    let worked = 0;
    const warmer: NoticeWarmer = { want: (notices) => void wanted.push(notices.map((n) => n.id)), work: () => void worked++ };
    return { t: onSlot(start, warmer), wanted, worked: () => worked };
  }

  it("should want both tabs' notices once while shut in the town, and paint a little each frame", () => {
    const { t, wanted, worked } = warming();
    t.slot.sync();
    t.slot.sync();
    expect(wanted).toEqual([[ORE.id, WOLVES.id, TALLOW.id, STRAYS.id, CAIRN.id]]);
    expect(worked()).toBe(2);
  });

  it("should want them again when the list changes", () => {
    const { t, wanted } = warming();
    t.slot.sync();
    t.store.getState().apply(list({ available: [TALLOW.id] }));
    t.slot.sync();
    expect(wanted.length).toBe(2);
    expect(wanted[1]).not.toContain(CAIRN.id);
  });

  it("should paint nothing ahead while the window is open, nor outside the town", () => {
    const { t, wanted, worked } = warming();
    t.openBoard();
    t.slot.sync();
    expect([wanted.length, worked()]).toEqual([0, 0]);
    t.slot.keys({ e: true, tab: false });
    t.slot.world(t.town("run"));
    t.slot.sync();
    expect([wanted.length, worked()]).toEqual([0, 0]);
  });
});
