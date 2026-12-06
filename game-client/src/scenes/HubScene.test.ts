import { classDefaults } from "@/data/classDefaults";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { viewport } from "@/render/viewport";
import { resetHeldForTests } from "@/audio/sfxSetting";

// node has no window, so an effects level a test sets is held for the module's life: each test starts a new visit
afterEach(() => resetHeldForTests());

/** Phaser's scene events are an eventemitter3 emitter: `once(event, fn, context)`. */
interface Emitter {
  emit(event: string): boolean;
}

/** A keyboard key as the scene polls it: held, or pressed since the last poll. */
interface FakeKey {
  isDown: boolean;
  justDown: boolean;
}

// A Phaser stand-in: the scene base class on Phaser's event emitter, its key poll, math and geometry.
vi.mock("phaser", async () => (await import("./phaser.standin")).phaserStandIn());

// The interiors' drawing is watched through these, called through to the real helpers: which walls
// go to the wall pieces, which props stand where, and which footprints get a placeholder block.
vi.mock("@/render/world", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/render/world")>();
  return {
    ...real,
    addWalls: vi.fn(real.addWalls),
    addBuildings: vi.fn(real.addBuildings),
    addProp: vi.fn(real.addProp),
  };
});
vi.mock("@/render/iso", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/render/iso")>();
  return { ...real, addUprightBlock: vi.fn(real.addUprightBlock) };
});

// The camera's fit, bounds and follow under the render scale are the viewport's (camera.test.ts);
// here the stub camera only records what it was asked to follow.
vi.mock("@/render/viewport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/render/viewport")>()),
  boundCamera: () => {},
  // the world's closer camera and its HUD's are worldView.test.ts's; the stub has one camera
  zoomWorldView: () => {},
  followWith: (cam: { startFollow(target: unknown): void }, target: unknown) => cam.startFollow(target),
}));
const { HubScene, delveChoices, hubMenuChoices, ELDER_TALE } = await import("./HubScene");
const { socketManager } = await import("@/utils/class/SocketManager");
const { ActionType } = await import("@/assets/types/client");
const { palette, rgba, toCss } = await import("@/utils/canvasPalette");
const { BARROW_HEX } = await import("@/utils/theme");
const { usePartyStore } = await import("@/stores/partyStore");
const { useAuthStore } = await import("@/stores/authStore");
const { MARKER_DEPTH } = await import("@/render/markers");
const { HUB_STASH_CHEST, STASH_NAME } = await import("@/render/world/hubStash");
const { HUB_TOWN_GOLDEN } = await import("@/render/world/hubTownGolden");
const { townOutline, townWalls } = await import("@/render/world/hubTown.fixture");
const interiors = await import("@/render/world/hubInteriors");
const walls_ = await import("@/render/world/walls");
const roofs_ = await import("@/render/world/roofs");
const { sceneSystems } = await import("./sceneEnd.standin");
const { recordingStage } = await import("./recordingStage.standin");
type Made = import("./recordingStage.standin").Made;
const { EventEmitter } = await import("eventemitter3");
const { cornerIconFrame } = await import("@/ui/hudCornerLayout");
const { cornerRowOn } = await import("@/ui/uiSceneCorner.standin");
const { gearOver, mailboxOver, menuOver, partyPanelOver, uiSceneOn } = await import("@/ui/uiSceneMenu.standin");
const { hudOver } = await import("@/ui/uiSceneHud.standin");
const { chatWiring } = await import("@/ui/uiSceneChat");
/** Whether the UI scene's chat may take the keys over the town (FS-TQZ5J § Change: Batch 6, R126). */
const chatMayOpen = (hub: object) => chatWiring(uiSceneOn(hub, "hub", { row: false }).bridge).mayOpen();
const { hubGearPiece } = await import("@/ui/uiSceneGear");
const { UiTreeSlot } = await import("@/ui/uiSceneTree");
const { NO_UI } = await import("@/ui/uiBridge");
const { reportWorld } = await import("@/ui/uiBridge");
const { letterPanelState } = await import("@/stores/letterPanelState");
const { useMailboxStore } = await import("@/stores/mailboxStore");

/** The UI scene's menu slot filled over the town (FS-TQZ5J R10), as every guard of the town's reads it. */
const menuUpOver = (hub: object) => void uiSceneOn(hub, "hub", { row: false }).bridge.reportUi({ menuOpen: true });
type UiKey = import("@/ui/uiSceneMenu.standin").UiKey;

interface QueuePanelScene {
  queuePanel?: { active: boolean; setText(text: string): unknown };
  add: { text: (...args: unknown[]) => unknown };
  cameras: { main: { height: number; width?: number } };
  showQueueProgress(current: number, total: number): void;
}

interface FakeText {
  active: boolean;
  x: number;
  y: number;
  width: number;
  setText(text: string): FakeText;
  setScrollFactor(): FakeText;
  setDepth(): FakeText;
  setInteractive(): FakeText;
  setPosition(): FakeText;
  setVisible(): FakeText;
  setColor(): FakeText;
  setOrigin(x: number, y: number): FakeText;
  on(): FakeText;
}

function fakeText(): FakeText {
  const text: FakeText = {
    active: true,
    x: 24,
    y: 556,
    width: 160,
    setText: vi.fn((_text: string) => text),
    setScrollFactor: () => text,
    setDepth: () => text,
    setInteractive: () => text,
    setPosition: () => text,
    setVisible: () => text,
    setColor: () => text,
    setOrigin: vi.fn((_x: number, _y: number) => text),
    on: () => text,
  };
  return text;
}

describe("HubScene queue panel (FS-29KSH §Requirements 25, 27)", () => {
  // Phaser reuses the scene instance when the player comes home from a run. The
  // panel from the first visit was destroyed with that visit, and writing to it
  // shows nothing: the second queue looked like it never started.
  it("should show queue progress on a live panel after the hub was left and re-entered", () => {
    const hub = new HubScene() as unknown as QueuePanelScene;
    const stale = { active: false, setText: vi.fn() };
    const made: FakeText[] = [];
    hub.queuePanel = stale;
    hub.add = {
      text: vi.fn(() => {
        const text = fakeText();
        made.push(text);
        return text;
      }),
    };
    hub.cameras = { main: { height: 600 } };

    hub.showQueueProgress(1, 2);

    expect(stale.setText).not.toHaveBeenCalled();
    expect(hub.queuePanel).toBe(made[0]);
  });

  it("should reuse the panel while it is still on screen", () => {
    const hub = new HubScene() as unknown as QueuePanelScene;
    const live = fakeText();
    hub.queuePanel = live;
    hub.add = { text: vi.fn(() => fakeText()) };
    hub.cameras = { main: { height: 600 } };

    hub.showQueueProgress(2, 2);

    expect(hub.queuePanel).toBe(live);
    expect(live.setText).toHaveBeenCalledWith("Gathering the delve  2/2");
  });

  // At the bottom left it sat under the chat window (FS-WJGFJ): it moved to the top centre, on no
  // ground of its own, an outline keeping it legible over the town. Asked by the user 2026-10-31.
  it("should sit at the top centre with no background", () => {
    const hub = new HubScene() as unknown as QueuePanelScene;
    const made = fakeText();
    const add = vi.fn((..._args: unknown[]) => made);
    hub.add = { text: add };
    hub.cameras = { main: { height: 720, width: 1080 } };

    hub.showQueueProgress(1, 4);

    const [x, y, , style] = add.mock.calls[0] as [number, number, string, Record<string, unknown>];
    expect(x).toBe(540);
    expect(y).toBeLessThan(72);
    expect(made.setOrigin).toHaveBeenCalledWith(0.5, 0);
    expect(style.backgroundColor).toBeUndefined();
    expect(style.stroke).toBeDefined();
  });
});

describe("hubMenuChoices (FS-G4VMQ §Requirements 3; FS-28DDG § Change: Music volume in an Options panel, C1, C2)", () => {
  it("should offer changing character, the options and going back when not queued, as the field's menu does", () => {
    expect(hubMenuChoices({ queued: false }).map((c) => c.id)).toEqual(["change", "options", "back"]);
  });

  it("should offer leaving the queue before the options while queued, so Leave the queue keeps its [2]", () => {
    expect(hubMenuChoices({ queued: true }).map((c) => c.id)).toEqual(["change", "leave", "options", "back"]);
  });

  it("should offer the shared module's Options row, amber, just before Back", () => {
    for (const queued of [false, true]) {
      const choices = hubMenuChoices({ queued });
      expect(choices.at(-2)).toEqual({ id: "options", label: "Options", register: "actionable" });
      expect(choices.at(-1)).toEqual({ id: "back", label: "Back  [Esc]", register: "cancel" });
    }
  });
});


const key = (): FakeKey => ({ isDown: false, justDown: false });

/** Where a press on the queue's Leave lands, as Phaser hands its pointer to the handler. */
const AT_LEAVE = { x: 200, y: 556 };

/**
 * The town's gear as the UI scene drives it (FS-HRH2J §E; FS-TQZ5J § Change: Phase 3, R50): open or not,
 * and what it was handed. A test that sets `open` by hand reports the change through `report`, which
 * `hubOnStage` points at the UI bridge, as the overlay's own × reports through the UI scene's act.
 */
function fakeGear() {
  const state = { open: false, stash: false, forge: false, character: false };
  const fake = {
    /** Told each change a test makes by hand. */
    report: () => {},
    /** The character panel (FS-HRH2J § Change C1). */
    get character() {
      return state.character;
    },
    toggleCharacter: vi.fn(() => {
      if (state.stash || state.forge) return false;
      state.character = !state.character;
      return state.character;
    }),
    get open() {
      return state.open;
    },
    set open(open: boolean) {
      state.open = open;
      if (!open) state.stash = state.forge = false;
      fake.report();
    },
    toggle: vi.fn(() => {
      state.open = !state.open;
      state.stash = state.forge = false;
    }),
    hide: vi.fn(() => {
      const was = state.open || state.character;
      state.open = false;
      state.character = false;
      state.stash = false;
      state.forge = false;
      return was;
    }),
    isOpen: () => state.open || state.character,
    /** Each panel apart, for the scene's window state (FS-WDM0X S8). */
    isInventoryOpen: () => state.open,
    isCharacterOpen: () => state.character,
    /** Opened at the stash chest (FS-VPD8Y R34): only from closed. */
    openStash: vi.fn(() => {
      if (state.open) return false;
      state.character = false;
      state.open = true;
      state.stash = true;
      return true;
    }),
    stashOpen: () => state.open && state.stash,
    /** Opened from the Smith's card (FS-3R0CV R1, R4): only from closed. */
    openForge: vi.fn(() => {
      if (state.open) return false;
      state.character = false;
      state.open = true;
      state.forge = true;
      return true;
    }),
    forgeOpen: () => state.open && state.forge,
    /** While open, the panels are over the screen's left half, where the queue's Leave sits. */
    covers: vi.fn((x: number) => state.open && x < 400),
    equipKey: vi.fn(() => state.open),
    updateCharacter: vi.fn(),
    setCharacterLevel: vi.fn(),
    release: vi.fn(),
  };
  return fake;
}

/**
 * Hands `gear` to the UI scene's gear slot over `hub`'s town (FS-TQZ5J § Change: Phase 3, R50), its hand
 * changes reported to the bridge as the slot reports its own.
 */
function gearOnTown(hub: object, gear: ReturnType<typeof fakeGear>) {
  const side = uiSceneOn(hub, "hub", { row: false });
  gear.report = () =>
    side.bridge.reportUi({
      inventory: gear.isInventoryOpen(),
      character: gear.isCharacterOpen(),
      stash: gear.stashOpen(),
      forge: gear.forgeOpen(),
    });
  gearOver(hub, "hub", () => ({ gear: hubGearPiece(gear as never) }));
  return side.gear;
}

/** The hub as the keyboard and the queue reach it. */
interface MenuHub {
  events: Emitter;
  menu?: Made;
  dialogue?: unknown;
  interactKey?: FakeKey;
  confirmKey?: FakeKey;
  choiceKeys?: FakeKey[];
  keepCameraOn(sprite: unknown): void;
  cameras: { main: { width: number; height: number; startFollow: ReturnType<typeof vi.fn> } };
  cursors: Record<"up" | "down" | "left" | "right", FakeKey>;
  wasd: Record<"up" | "down" | "left" | "right", FakeKey>;
  queuePanel?: Made;
  leaveButton?: Made;
  queued: boolean;
  leavePending: boolean;
  soloPending: boolean;
  enterPending: boolean;
  leavingHub: boolean;
  scene: { start: ReturnType<typeof vi.fn> };
  time: { delayedCall: ReturnType<typeof vi.fn> };
  selfEntityID?: string;
  views: Map<string, unknown>;
  npcs: Map<string, unknown>;
  update(time: number, delta: number): void;
  offerConversation(): void;
  followGates(pos: { x: number; y: number }, gates: unknown[]): void;
  onFieldGate(destination: "fen" | "meadows" | "dev_test_room"): void;
  renderState(state: unknown): void;
  listenForQueue(): void;
  release(end: "shutdown" | "destroy"): void;
}

type Listener = (payload: unknown) => void;

/** The hub with its queue subscriptions up, and the server's replies as the socket would hand them over. */
function queuedHubOnStage() {
  const stage = hubOnStage();
  const listeners = new Map<string, Listener>();
  const errorListeners = new Map<string, Listener>();
  vi.spyOn(socketManager, "on").mockImplementation((action, cb) => {
    listeners.set(action, cb);
  });
  vi.spyOn(socketManager, "onError").mockImplementation((action, cb) => {
    errorListeners.set(action, cb as Listener);
  });
  const off = vi.spyOn(socketManager, "off").mockImplementation(() => {});
  const offError = vi.spyOn(socketManager, "offError").mockImplementation(() => {});
  const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
  // a visit under way: its first frame, which says the body stands still, is behind it
  stage.hub.update(0, 16);
  send.mockClear();
  stage.hub.listenForQueue();
  const reply = (action: string, payload: unknown = {}) => listeners.get(action)?.(payload);
  const refuse = (action: string, message: string, reason?: string, payload?: Record<string, unknown>) =>
    errorListeners.get(action)?.({ action, error: message, message, reason, ...(payload ? { payload } : {}) });
  const button = () => stage.stage.made.find((m) => m.kind === "text" && m.args[2] === "Leave" && !m.destroyed);
  return { ...stage, listeners, reply, refuse, button, send, off, offError };
}

describe("HubScene queue flag and Leave button (FS-G4VMQ §Requirements 11, 15, 16, 19)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should start not queued, and be queued after any queue_status", () => {
    const { hub, reply } = queuedHubOnStage();
    expect(hub.queued).toBe(false);

    reply("queue_status", { current: 1, total: 2 });

    expect(hub.queued).toBe(true);
  });

  it("should be queued after a find_game reply without error", () => {
    const { hub, reply } = queuedHubOnStage();

    reply("find_game", { message: "Successfully joined matchmaking queue" });

    expect(hub.queued).toBe(true);
  });

  // The panel is centred at the top with no ground of its own (asked 2026-10-31, it sat under the
  // chat window): Leave follows it at its right edge, centred on it, the same size, still amber.
  it("should raise an amber Leave button just past the centred panel's right edge, centred on it", () => {
    const { hub, reply, button } = queuedHubOnStage();
    expect(button()).toBeUndefined();

    reply("queue_status", { current: 1, total: 2 });

    const panel = hub.queuePanel as Made;
    const leave = button() as Made;
    expect(leave).toBeDefined();
    expect(leave.depth).toBe(1000);
    expect(leave.x).toBeGreaterThan(panel.x + panel.width / 2);
    expect(leave.y).toBe(panel.y + panel.height / 2);
    const style = leave.args[3] as { color: string; fontSize: string; backgroundColor: string };
    const panelStyle = panel.args[3] as { color: string; fontSize: string };
    expect(style.color).toBe(toCss(BARROW_HEX.amber));
    // see-through like the chat window's panel, not a solid block (asked 2026-10-31)
    expect(style.backgroundColor).toBe(rgba(palette.chatPanel, 0.85));
    expect(style.fontSize).toBe(panelStyle.fontSize);
    expect(hub.leaveButton).toBe(leave);
  });

  it.each([1, 2])(
    "should centre the queue panel, its Leave and the open ESC menu again when the view widens, at render scale %s (FS-ZAJMH R12, R13)",
    (renderScale) => {
      const { hub, keys, ui, press, option, reply } = queuedHubOnStage();
      // the town's HUD, and the UI scene's menu over it (FS-TQZ5J R6, R16)
      const relayout = () => {
        (hub as unknown as { relayoutHud(): void }).relayoutHud();
        ui().menu.relayout();
      };
      Object.assign(hub, { invitePrompt: undefined, readyCheck: undefined, mailbox: undefined });
      viewport.set({ width: 1080, height: 720, renderScale });
      reply("queue_status", { current: 1, total: 2 });
      press(keys.esc);
      const panel = hub.queuePanel as Made;
      const leave = hub.leaveButton as Made;
      const menu = menuOver(hub) as unknown as Made;
      const hit = option("leave") as Made;
      expect([panel.x, menu.x]).toEqual([540, 540]);
      const leaveOffset = leave.x - panel.x;
      const hitOffset = hit.x - menu.x;

      viewport.set({ width: 1280, height: 720, renderScale });
      relayout();
      expect(panel.x).toBe(640);
      expect(leave.x - panel.x).toBe(leaveOffset);
      // moved, so rasterised again at the render scale of now (R5)
      expect(panel.resolution).toBe(renderScale);
      expect(leave.resolution).toBe(renderScale);
      expect(menu.x).toBe(640);
      expect(option("leave")!.x - menu.x).toBe(hitOffset);
      viewport.set({ width: 1080, height: 720, renderScale: 1 });
    },
  );

  it("should show Leave the queue in the ESC menu while queued", () => {
    const { hub, keys, press, option, reply } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });

    press(keys.esc);

    expect(option("leave")).toBeDefined();
    expect(menuOver(hub)?.depth).toBe(2000);
  });

  it("should hide the button while joining the delve, and drop it with the queue when the join fails", () => {
    const { hub, reply, button } = queuedHubOnStage();
    reply("queue_status", { current: 2, total: 2 });
    const leave = button() as Made;

    reply("world_handoff", { addr: "ws://elsewhere", session_id: "run" });
    expect(leave.visible).toBe(false);
    expect(hub.queued).toBe(true);

    reply("world_handoff_failed", { session_id: "run", code: 4002 });
    expect(hub.queued).toBe(false);
    expect(hub.leaveButton).toBeUndefined();
    expect(leave.destroyed).toBe(true);
    expect((hub.queuePanel as Made).args[2]).toBe("The delve could not be joined.");
  });

  it("should forget the button and the flags on release, and build a fresh button on the next visit", () => {
    const { hub, reply, button } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });
    const first = button() as Made;

    hub.release("shutdown");
    expect(hub.queued).toBe(false);
    expect(hub.leaveButton).toBeUndefined();

    // Phaser destroyed the first visit's display list with the scene
    first.active = false;
    reply("queue_status", { current: 1, total: 2 });
    expect(hub.leaveButton).toBeDefined();
    expect(hub.leaveButton).not.toBe(first);
  });
});

// FS-TQZ5J Amendment A2 R33, R34 (I-TQZ5J-8): the town's passing notice is said through the UI bridge
// as plain data and drawn by the UI scene with today's look, place, depth and timing; it goes with the
// town as the town leaves.
describe("the town's notices through the UI bridge (FS-TQZ5J A2 R33, R34)", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("should say a refusal through the bridge as plain data in the town's look", () => {
    const { ui, refuse, reply, button } = queuedHubOnStage();
    const told: unknown[] = [];
    ui().bridge.onScreen({ notice: (n) => void told.push(n) });
    reply("queue_status", { current: 1, total: 2 });
    button()?.handlers.pointerup(AT_LEAVE);

    refuse("leave_queue", "Could not leave the queue, please try again.");

    expect(told).toEqual([{ text: "Could not leave the queue, please try again.", look: { world: "hub" } }]);
  });

  it("should take a notice said just before the town leaves down with it", () => {
    const { hub, stage, refuse } = queuedHubOnStage();
    refuse("find_game", "Walk to the Spire's door first.");
    const line = stage.made.find((m) => m.kind === "text" && m.args[2] === "Walk to the Spire's door first.") as Made;
    expect(line.destroyed).toBe(false);

    hub.events.emit("shutdown");

    expect(line.destroyed).toBe(true);
  });
});

describe("HubScene leaveQueue (FS-G4VMQ §Requirements 12–14, 17, 19)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send leave_queue once from either entry, and nothing more while the reply is pending", () => {
    const { hub, keys, press, option, reply, button, send } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });

    button()?.handlers.pointerup(AT_LEAVE);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ActionType.LeaveQueue, {});
    expect(hub.leavePending).toBe(true);

    button()?.handlers.pointerup(AT_LEAVE);
    press(keys.esc);
    option("leave")?.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(1);
  });

  // a press on Leave under the open gear overlay's panel is the UI scene's: the overlay's ground takes it
  // and the town never hears it (FS-HRH2J R8; FS-TQZ5J § Change: Phase 3, R59), so the town tests no rect
  it("should leave on any press Leave hears, testing no gear overlay's rect: one under the panel never reaches it", () => {
    const { gear, reply, button, send } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });
    const leave = button() as Made;
    gear.open = true;

    leave.handlers.pointerup({ x: leave.x, y: leave.y });

    expect(gear.covers).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(ActionType.LeaveQueue, {});
  });

  it("should take the panel and button down, clear the flags and close the menu on the success reply", () => {
    const { hub, keys, press, option, reply, button } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });
    const panel = hub.queuePanel as Made;
    const leave = button() as Made;
    press(keys.esc);
    option("leave")?.handlers.pointerup();

    reply("leave_queue", { message: "Left the queue", player_id: "p1" });

    expect(panel.destroyed).toBe(true);
    expect(hub.queuePanel).toBeUndefined();
    expect(leave.destroyed).toBe(true);
    expect(hub.leaveButton).toBeUndefined();
    expect(hub.queued).toBe(false);
    expect(hub.leavePending).toBe(false);
    expect(menuOver(hub)).toBeUndefined();

    // the next menu is a fresh one with two choices
    press(keys.esc);
    expect(option("change")).toBeDefined();
    expect(option("leave")).toBeUndefined();
  });

  it("should keep everything and pass on the server's message on the error reply, then send again", () => {
    const { hub, stage, reply, refuse, button, send } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });
    button()?.handlers.pointerup(AT_LEAVE);

    refuse("leave_queue", "Could not leave the queue, please try again.");

    expect(hub.queued).toBe(true);
    expect(hub.leavePending).toBe(false);
    expect((hub.queuePanel as Made).destroyed).toBe(false);
    expect(button()).toBeDefined();
    const notice = stage.made.find(
      (m) => m.kind === "text" && m.args[2] === "Could not leave the queue, please try again.",
    ) as Made;
    expect(notice).toBeDefined();
    expect(notice.depth).toBe(1000);
    expect((notice.args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.vellum));
    // passing: it goes on its own
    expect(hub.time.delayedCall).toHaveBeenCalledTimes(1);
    (hub.time.delayedCall.mock.calls[0][1] as () => void)();
    expect(notice.destroyed).toBe(true);

    button()?.handlers.pointerup(AT_LEAVE);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should let a reply that arrives after the join already failed change nothing", () => {
    const { hub, stage, reply, refuse, button } = queuedHubOnStage();
    reply("queue_status", { current: 2, total: 2 });
    button()?.handlers.pointerup(AT_LEAVE);
    reply("world_handoff_failed", { session_id: "run", code: 4002 });
    const panel = hub.queuePanel as Made;
    const drawn = stage.made.length;

    reply("leave_queue", { message: "Left the queue", player_id: "p1" });
    refuse("leave_queue", "Could not leave the queue, please try again.");

    expect(hub.queuePanel).toBe(panel);
    expect(panel.destroyed).toBe(false);
    expect(panel.args[2]).toBe("The delve could not be joined.");
    expect(stage.made.length).toBe(drawn);
  });

  it("should hand the leave_queue replies back on release, with the queue's other listeners", () => {
    const { hub, off, offError } = queuedHubOnStage();

    hub.release("shutdown");

    expect(off).toHaveBeenCalledWith("leave_queue");
    expect(offError).toHaveBeenCalledWith("leave_queue");
    expect(off).toHaveBeenCalledWith("find_game");
    expect(off).toHaveBeenCalledWith("queue_status");
  });
});

function hubOnStage() {
  const hub = new HubScene() as unknown as MenuHub & Record<string, unknown>;
  const stage = recordingStage();
  const keys = {
    esc: key(),
    e: key(),
    enter: key(),
    w: key(),
    one: key(),
    two: key(),
    three: key(),
    i: key(),
    b: key(),
    c: key(),
    left: key(),
    right: key(),
    a: key(),
    d: key(),
  };
  const gear = fakeGear();
  hub.add = stage.add;
  hub.choiceKeys = [keys.one, keys.two, keys.three];
  hub.cameras = { main: { width: 800, height: 600, startFollow: vi.fn() } };
  hub.scene = { start: vi.fn() };
  hub.time = { delayedCall: vi.fn() };
  hub.input = { setDefaultCursor: vi.fn() };
  hub.interactKey = keys.e;
  hub.confirmKey = keys.enter;
  hub.cursors = { up: key(), down: key(), left: keys.left, right: keys.right };
  hub.wasd = { up: keys.w, down: key(), left: keys.a, right: keys.d };
  /**
   * The UI scene over the town (FS-TQZ5J R16, R17): its menu slot drawn on the town's stage, built on
   * first use, as the UI scene comes up with the town's report.
   */
  const ui = () => uiSceneOn(hub, "hub", { row: false });
  // the keys the UI scene reads too: each scene's keyboard hears every key (FS-TQZ5J § Spike (b))
  const uiKeys: Partial<Record<UiKey, FakeKey>> = {
    esc: keys.esc,
    enter: keys.enter,
    one: keys.one,
    two: keys.two,
    three: keys.three,
    left: keys.left,
    right: keys.right,
    e: keys.e,
    // the town's gear keys, the UI scene's with the gear (FS-TQZ5J § Change: Phase 3, R56)
    i: keys.i,
    b: keys.b,
    c: keys.c,
  };
  // the UI scene comes up with the town's report, before anything there hears a player (FS-TQZ5J R2)
  ui();
  gearOnTown(hub, gear);
  /** The UI scene's name for a key the test presses, if it reads that key. */
  const uiKeyOf = (k: FakeKey) => (Object.keys(uiKeys) as UiKey[]).find((n) => uiKeys[n] === k);
  /** A key pressed since the last frame, then one frame: the UI scene's first, then the town's (Phaser steps the list from the top). */
  const press = (k: FakeKey) => {
    k.justDown = true;
    const name = uiKeyOf(k);
    // Esc is the UI scene's alone: the town binds it no more (FS-TQZ5J R21)
    if (k === keys.esc) k.justDown = false;
    if (name) ui().key(name);
    else ui().frame();
    hub.update(0, 16);
  };
  const option = (id: string) => stage.made.find((m) => m.name === `menu-${id}` && !m.destroyed);
  /** A drawn dialogue choice, by id, while its dialogue is up. */
  const choice = (id: string) => stage.made.find((m) => m.name === `choice-${id}` && !m.destroyed);
  /** The label text of a drawn choice: the choice itself is its camera-fixed hit area. */
  const label = (id: string) =>
    stage.made.find((m) => m.name === `choice-${id}-label` && !m.destroyed)?.children[0] as Made;
  /** Stands the player beside the NPC with this function and presses to talk. */
  const talkTo = (fn: string) => {
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    hub.npcs = new Map([
      [
        fn,
        {
          state: { entity_id: fn, name: fn, function: fn, position: { x: 10, y: 0 } },
          pos: { x: 10, y: 0 },
        },
      ],
    ]);
    answer(keys.e);
  };
  /**
   * A key read by the dialogue alone: the views above are too bare to ease each frame. The UI scene's
   * frame first, which answers a shown card's E, Enter and 1–3 (FS-TQZ5J A2 R31) and Esc's step (R17),
   * then the town's talk, its own keys guarded by its dialogue being open.
   */
  const answer = (k: FakeKey) => {
    if (k === keys.esc) return ui().key("esc");
    k.justDown = true;
    const name = uiKeyOf(k);
    if (name) ui().key(name);
    else ui().frame();
    hub.offerConversation();
  };
  /** Where the server says the player stands, as each hub state reports it. */
  const standAt = (pos: { x: number; y: number }) => hub.followGates(pos, HUB_GATES);
  /** Walks up to the Spire's door from outside it, as the server reports the steps. */
  const atTheDoor = () => {
    standAt(AWAY);
    standAt(SPIRE_GATE.position);
  };
  return { hub, stage, keys, gear, ui, press, option, choice, label, talkTo, answer, standAt, atTheDoor };
}

/**
 * The town's whole `update`, one frame a call, over figures too bare to ease and draw (as `talkTo`
 * leaves them): its drawing passes stubbed, so what a frame sends and talks is what is read.
 */
function bareFrames(hub: object): () => void {
  const drawing = ["easeTowardServerPositions", "updateBuildings", "hideWhoIsElsewhere", "followAuras", "showStashChest", "carryTheTorch"];
  for (const pass of drawing) Object.assign(hub, { [pass]: vi.fn() });
  return () => (hub as MenuHub).update(0, 16);
}

/** The hub's gates as the server sends them (FS-0XMCP §Requirements 2, 6). */
const SPIRE_GATE = {
  entity_id: "spire-gate",
  destination: "spire" as const,
  position: { x: 1000, y: 50 },
  range: 80,
};
const FEN_GATE = {
  entity_id: "forest-gate",
  destination: "fen" as const,
  position: { x: 40, y: 580 },
  range: 80,
};
const MEADOWS_GATE = {
  entity_id: "meadows-gate",
  destination: "meadows" as const,
  position: { x: 1960, y: 360 },
  range: 80,
};
const HUB_GATES = [SPIRE_GATE, FEN_GATE, MEADOWS_GATE];
/** The middle of the hub: at no gate. */
const AWAY = { x: 1000, y: 500 };

describe("delveChoices (FS-NSV3D §Requirements 1, 4; FS-0XMCP §Requirements 9; FS-BJNYC R20, R21)", () => {
  const OPEN_LINE = "The Spire's door stands open. Few return whole,\nand fewer return twice.";
  /** Nothing in flight. */
  const IDLE = { soloPending: false, enterPending: false, queuePending: false, resetHeld: false };

  it("should show only the fact and a dismiss while queued", () => {
    const dialogue = delveChoices({ queued: true, party: "none" });

    expect(dialogue.line).toBe("The delve is gathering. Wait, or leave the queue.");
    expect(dialogue.choices.map((c) => c.id)).toEqual(["dismiss"]);
    expect(dialogue.choices.map((c) => c.register)).toEqual(["cancel"]);
  });

  it.each([
    // Alone, Party, Randoms, Not yet; a party is not offered Randoms
    // (FS-BJNYC §Change: Plainer door choices, P1–P3)
    { party: "leader" as const, ids: ["solo", "enter", "dismiss"] },
    { party: "member" as const, ids: ["solo", "enter", "dismiss"] },
    { party: "none" as const, ids: ["solo", "enter", "queue", "dismiss"] },
  ])("should offer $party the choices $ids, in that order, with the one opening line", ({ party, ids }) => {
    const dialogue = delveChoices({ queued: false, party });
    const label = {
      solo: "Challenge the Spire Alone",
      enter: "Challenge the Spire with Party",
      queue: "Challenge the Spire with Randoms [Two Player]",
      dismiss: "Not yet",
    };

    expect(dialogue.line).toBe(OPEN_LINE);
    expect(dialogue.choices.map((c) => c.id)).toEqual(ids);
    expect(dialogue.choices.map((c) => c.label)).toEqual(ids.map((id) => label[id as keyof typeof label]));
    expect(dialogue.choices.map((c) => c.register)).toEqual([...ids.slice(0, -1).map(() => "actionable"), "cancel"]);
    // none greyed for the player's party standing: with nothing in flight, every choice can be pressed
    for (const choice of dialogue.choices) expect(choice.enabled?.(IDLE) ?? true).toBe(true);
  });

  it.each(["none", "member", "leader"] as const)(
    "should keep the door up after each way in offered to %s, and hold each back only while its own send is unanswered",
    (party) => {
      const byId = Object.fromEntries(delveChoices({ queued: false, party }).choices.map((c) => [c.id, c]));
      // Randoms is offered only outside a party (FS-BJNYC §Change: Plainer door choices, P3)
      const ways = party === "none" ? ["enter", "solo", "queue"] : ["enter", "solo"];

      for (const id of ways) expect(byId[id].stays).toBe(true);
      expect(byId.solo.enabled?.({ ...IDLE, soloPending: true })).toBe(false);
      expect(byId.enter.enabled?.({ ...IDLE, enterPending: true })).toBe(false);
      // one send in flight holds back only its own choice
      expect(byId.solo.enabled?.({ ...IDLE, enterPending: true, queuePending: true })).toBe(true);
      expect(byId.enter.enabled?.({ ...IDLE, soloPending: true, queuePending: true })).toBe(true);
      if (party === "none") {
        expect(byId.queue.enabled?.({ ...IDLE, queuePending: true })).toBe(false);
        expect(byId.queue.enabled?.({ ...IDLE, soloPending: true, enterPending: true })).toBe(true);
      } else {
        expect(byId.queue).toBeUndefined();
      }
      expect(byId.dismiss.enabled).toBeUndefined();
      expect(byId.dismiss.stays).toBeUndefined();
    },
  );

  it("should speak a refusal in place of the opening line, every choice still offered", () => {
    const dialogue = delveChoices({ queued: false, party: "none" }, "Form a party first.");

    expect(dialogue.line).toBe("Form a party first.");
    expect(dialogue.choices.map((c) => c.id)).toEqual(["solo", "enter", "queue", "dismiss"]);
  });
});

describe("HubScene the Spire's door for every party standing (FS-BJNYC §Requirements R20–R22)", () => {
  const AMBER = toCss(BARROW_HEX.amber);
  const OPEN_LINE = "The Spire's door stands open. Few return whole,\nand fewer return twice.";
  const member = (player_id: string, name: string, joined_at: string) => ({
    player_id,
    name,
    class: "warrior",
    joined_at,
    where: "hub",
  });
  /** A party of just its leader, this player: still a party. */
  const PARTY_OF_ONE = {
    party_id: "p1",
    leader_id: "self",
    members: [member("self", "Aldric", "2026-11-02T00:00:00Z")],
    size: 4,
    reason: "created",
    subject_id: "self",
  };
  /** Wren leads; this player is a member. */
  const LED_BY_WREN = {
    ...PARTY_OF_ONE,
    leader_id: "wren",
    members: [member("wren", "Wren", "2026-11-02T00:00:00Z"), member("self", "Aldric", "2026-11-02T00:01:00Z")],
    reason: "joined",
  };
  /** The same two, this player leading now. */
  const LED_BY_SELF = { ...LED_BY_WREN, leader_id: "self", reason: "transferred" };
  // Alone, Party, Randoms, Not yet; a party is not offered Randoms
  // (FS-BJNYC §Change: Plainer door choices, P2, P3)
  const STANDINGS = [
    { standing: "no party", party: null, order: ["solo", "enter", "queue", "dismiss"] },
    { standing: "a member", party: LED_BY_WREN, order: ["solo", "enter", "dismiss"] },
    { standing: "the leader", party: LED_BY_SELF, order: ["solo", "enter", "dismiss"] },
    { standing: "a party of one", party: PARTY_OF_ONE, order: ["solo", "enter", "dismiss"] },
  ];
  /** Whether the door's card says `text` now (a redrawn card's old words are destroyed with it). */
  const says = (stage: { made: Made[] }, text: string) =>
    stage.made.some((m) => m.kind === "text" && !m.destroyed && m.args[2] === text);
  /** Whether `text` passed by as a notice in the hub, off the door's card. */
  const passing = (stage: { made: Made[] }, text: string) =>
    stage.made.some((m) => m.kind === "text" && m.args[2] === text && m.depth === 1000);
  /** A choice's colour as it now shows: retoned since drawn, or as drawn. */
  const toneOf = (label: (id: string) => Made, id: string) => {
    const text = label(id);
    // an unset prop on the stage's proxy answers as a method: no colour set since drawn
    return typeof text.color === "string" ? text.color : (text.args[3] as { color: string }).color;
  };
  /** The drawn choices, top to bottom. */
  const drawnOrder = (choice: (id: string) => Made | undefined) =>
    ["enter", "solo", "queue", "dismiss"]
      .filter((id) => choice(id) !== undefined)
      .map((id) => ({ id, y: (choice(id) as Made).y }))
      .sort((p, q) => p.y - q.y)
      .map((p) => p.id);

  beforeEach(() => {
    useAuthStore.setState({ memberInfo: { id: "self" } as never });
  });
  afterEach(() => {
    usePartyStore.setState({ party: null });
    useAuthStore.setState({ memberInfo: null });
    vi.restoreAllMocks();
  });

  it.each(STANDINGS)("should show $standing the choices $order, the ways in amber, with the one opening line", ({ party, order }) => {
    usePartyStore.setState({ party });
    const { stage, choice, label, atTheDoor } = queuedHubOnStage();

    atTheDoor();

    expect(says(stage, OPEN_LINE)).toBe(true);
    expect(drawnOrder(choice)).toEqual(order);
    for (const id of order.filter((id) => id !== "dismiss")) expect(toneOf(label, id)).toBe(AMBER);
  });

  it.each(STANDINGS)("should send each way in offered to $standing, once while unanswered, the door staying up", ({ party, order }) => {
    usePartyStore.setState({ party });
    const { hub, choice, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();

    for (const id of ["enter", "solo", "queue"]) {
      choice(id)?.handlers.pointerup();
      choice(id)?.handlers.pointerup();
    }

    const sent = [ActionType.PartyEnter, ActionType.StartSolo];
    expect(send.mock.calls.map((c) => c[0])).toEqual(order.includes("queue") ? [...sent, ActionType.Find_Game] : sent);
    expect(hub.dialogue).toBeDefined();
  });

  it("should send the leader's Challenge the Spire with Party on key 2, its place for everyone, and once only (P2)", () => {
    usePartyStore.setState({ party: PARTY_OF_ONE });
    const { atTheDoor, send, keys, answer } = queuedHubOnStage();
    atTheDoor();

    answer(keys.two);
    answer(keys.two);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ActionType.PartyEnter, {});
  });

  it("should press nothing on key 3 in a party, Randoms not being offered there (P2, P3)", () => {
    usePartyStore.setState({ party: LED_BY_WREN });
    const { hub, atTheDoor, send, keys, answer } = queuedHubOnStage();
    atTheDoor();

    answer(keys.three);

    expect(send).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeDefined();
  });

  it("should send Challenge the Spire with Randoms on key 3 for a player in no party (P2)", () => {
    usePartyStore.setState({ party: null });
    const { atTheDoor, send, keys, answer } = queuedHubOnStage();
    atTheDoor();

    answer(keys.three);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(ActionType.Find_Game);
  });

  it.each([
    { standing: "no party", party: null, notice: { code: "not_member" }, words: "Form a party first." },
    { standing: "a member", party: LED_BY_WREN, notice: { code: "not_leader" }, words: "Only your leader can lead the party in." },
    { standing: "a party of one", party: PARTY_OF_ONE, notice: { code: "too_few" }, words: "Your party needs at least two players." },
    { standing: "the leader", party: LED_BY_SELF, notice: { code: "locked" }, words: "Not while delving." },
    { standing: "the leader", party: LED_BY_SELF, notice: { code: "checking" }, words: "Your party is already being asked." },
    { standing: "the leader", party: LED_BY_SELF, notice: { code: "not_at_gate" }, words: "Walk to the Spire's door first." },
    { standing: "the leader", party: LED_BY_SELF, notice: { code: "not_in_town", names: ["Wren"] }, words: "Wren is not in the town." },
    { standing: "the leader", party: LED_BY_SELF, notice: { code: "unavailable" }, words: "The party cannot be changed right now." },
  ])("should say $words in the door's panel when Challenge the Spire with Party is refused $notice.code for $standing", ({ party, notice, words }) => {
    usePartyStore.setState({ party });
    const { hub, stage, choice, label, atTheDoor, send, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();

    reply("party_notice", notice);

    expect(hub.enterPending).toBe(false);
    expect(hub.dialogue).toBeDefined();
    expect(says(stage, words)).toBe(true);
    expect(says(stage, OPEN_LINE)).toBe(false);
    // the door stays, every choice it offers still pressable, so the player can pick another
    // (Randoms only outside a party, FS-BJNYC §Change: Plainer door choices, P3)
    const offered = party === null ? ["enter", "solo", "queue"] : ["enter", "solo"];
    for (const id of offered) expect(toneOf(label, id)).toBe(AMBER);
    expect(choice("queue") !== undefined).toBe(party === null);
    expect(choice("dismiss")).toBeDefined();
    choice("enter")?.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should say the server's words in the door's panel when a member's start_solo is refused", () => {
    usePartyStore.setState({ party: LED_BY_WREN });
    const { hub, stage, choice, label, atTheDoor, send, refuse } = queuedHubOnStage();
    atTheDoor();
    choice("solo")?.handlers.pointerup();

    refuse("start_solo", "Your party enters together.");

    expect(hub.dialogue).toBeDefined();
    expect(says(stage, "Your party enters together.")).toBe(true);
    expect(passing(stage, "Your party enters together.")).toBe(false);
    expect(hub.soloPending).toBe(false);
    expect(hub.queued).toBe(false);
    for (const each of ["enter", "solo"]) expect(toneOf(label, each)).toBe(AMBER);
    choice("solo")?.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(2);
  });

  // FS-BJNYC §Change: Plainer door choices, Edge States: a find_game in flight when the player joins
  it("should drop Randoms on joining a party with a find_game in flight, and say its refusal in the door's panel", () => {
    usePartyStore.setState({ party: null });
    const { hub, stage, choice, atTheDoor, refuse } = queuedHubOnStage();
    atTheDoor();
    choice("queue")?.handlers.pointerup();

    usePartyStore.setState({ party: LED_BY_WREN });
    expect(drawnOrder(choice)).toEqual(["solo", "enter", "dismiss"]);
    refuse("find_game", "Your party enters together.");

    expect(hub.dialogue).toBeDefined();
    expect(says(stage, "Your party enters together.")).toBe(true);
    expect(hub.queuePending).toBe(false);
    expect(hub.queued).toBe(false);
  });

  it("should say an unreadable gear refusal at the door in the client's words", () => {
    const { stage, choice, atTheDoor, refuse } = queuedHubOnStage();
    atTheDoor();
    choice("solo")?.handlers.pointerup();

    refuse("start_solo", "Your gear could not be fetched. Try again shortly.", "loadout_unavailable");

    expect(says(stage, "Your gear cannot be fetched. Try again shortly.")).toBe(true);
  });

  it("should hand the door over to the queue's panel once the queue takes the player", () => {
    const { hub, choice, atTheDoor, reply } = queuedHubOnStage();
    atTheDoor();
    choice("queue")?.handlers.pointerup();

    reply("find_game", { message: "Successfully joined matchmaking queue" });

    expect(hub.queued).toBe(true);
    expect(hub.queuePending).toBe(false);
    expect(hub.dialogue).toBeUndefined();
  });

  it("should keep waiting through a notice that is no answer to the press", () => {
    usePartyStore.setState({ party: LED_BY_SELF });
    const { hub, stage, choice, atTheDoor, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();

    reply("party_notice", { code: "accepted", name: "Mira" });

    expect(hub.enterPending).toBe(true);
    expect(says(stage, OPEN_LINE)).toBe(true);
  });

  it("should leave the door's line alone for a refusal code when no party_enter is unanswered", () => {
    const { stage, atTheDoor, reply } = queuedHubOnStage();
    atTheDoor();

    reply("party_notice", { code: "not_member" });

    expect(says(stage, OPEN_LINE)).toBe(true);
    expect(says(stage, "Form a party first.")).toBe(false);
  });

  it("should stop waiting once the ready check opens", () => {
    usePartyStore.setState({ party: LED_BY_SELF });
    const { hub, choice, atTheDoor, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();

    reply("party_ready_check", { check_id: "c1", outcome: "open", expires_in_ms: 30000, members: [] });

    expect(hub.enterPending).toBe(false);
  });

  it("should leave a party_enter refusal to the chat once the door has closed, drawing nothing at the gate", () => {
    const { hub, stage, choice, atTheDoor, keys, answer, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();
    answer(keys.esc);
    const drawn = stage.made.length;

    reply("party_notice", { code: "not_member" });

    expect(hub.enterPending).toBe(false);
    expect(hub.dialogue).toBeUndefined();
    expect(stage.made.length).toBe(drawn);
  });

  it.each([
    // Randoms is pressed from outside a party: a party is not offered it (P3)
    { id: "solo", action: "start_solo", party: LED_BY_WREN },
    { id: "queue", action: "find_game", party: null },
  ])("should show a $action refusal in passing once the door has closed", ({ id, action, party }) => {
    usePartyStore.setState({ party });
    const { hub, stage, choice, atTheDoor, keys, answer, refuse } = queuedHubOnStage();
    atTheDoor();
    choice(id)?.handlers.pointerup();
    answer(keys.esc);

    refuse(action, "Your party enters together.");

    expect(hub.dialogue).toBeUndefined();
    expect(passing(stage, "Your party enters together.")).toBe(true);
  });

  it("should forget the pending sends with the visit, and hand the replies back", () => {
    // in no party, so the door offers Randoms beside Party (P3)
    usePartyStore.setState({ party: null });
    const { hub, choice, atTheDoor, off } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();
    choice("queue")?.handlers.pointerup();

    hub.release("shutdown");

    expect(hub.enterPending).toBe(false);
    expect(hub.queuePending).toBe(false);
    expect(off).toHaveBeenCalledWith("party_notice");
    expect(off).toHaveBeenCalledWith("party_ready_check");
  });

  it("should redraw the open door when the player's place in the party changes, the opening line back, Randoms only outside a party", () => {
    usePartyStore.setState({ party: LED_BY_WREN });
    const { stage, choice, atTheDoor, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();
    reply("party_notice", { code: "not_leader" });
    expect(drawnOrder(choice)).toEqual(["solo", "enter", "dismiss"]);

    // the lead handed to this player while they stand at the door: the refusal no longer holds
    usePartyStore.setState({ party: LED_BY_SELF });
    expect(drawnOrder(choice)).toEqual(["solo", "enter", "dismiss"]);
    expect(says(stage, OPEN_LINE)).toBe(true);
    expect(says(stage, "Only your leader can lead the party in.")).toBe(false);

    // a change that leaves them leading draws nothing new
    const drawn = stage.made.length;
    usePartyStore.setState({ party: { ...LED_BY_SELF, reason: "presence" } });
    expect(stage.made.length).toBe(drawn);

    // leaving the party adds Randoms back, and joining one takes it away (FS-BJNYC §Change: Plainer
    // door choices, P3)
    usePartyStore.setState({ party: null });
    expect(drawnOrder(choice)).toEqual(["solo", "enter", "queue", "dismiss"]);
    expect(says(stage, OPEN_LINE)).toBe(true);
    usePartyStore.setState({ party: LED_BY_WREN });
    expect(drawnOrder(choice)).toEqual(["solo", "enter", "dismiss"]);
    expect(says(stage, OPEN_LINE)).toBe(true);
  });

  it("should keep Party second each time the door opens, Randoms after it only outside a party (P2, P3)", () => {
    const { choice, atTheDoor, keys, answer } = queuedHubOnStage();

    for (const party of [null, PARTY_OF_ONE, LED_BY_WREN, null]) {
      usePartyStore.setState({ party });
      atTheDoor();
      expect(drawnOrder(choice)).toEqual(party === null ? ["solo", "enter", "queue", "dismiss"] : ["solo", "enter", "dismiss"]);
      answer(keys.esc);
    }
  });

  it("should open on the opening line again after a refusal and walking away", () => {
    const { stage, choice, atTheDoor, keys, answer, reply } = queuedHubOnStage();
    atTheDoor();
    choice("enter")?.handlers.pointerup();
    reply("party_notice", { code: "not_member" });
    answer(keys.esc);

    atTheDoor();

    expect(says(stage, OPEN_LINE)).toBe(true);
    expect(says(stage, "Form a party first.")).toBe(false);
  });

  // A random match called off on the host (FS-988SM R8a) is refused as find_game after queue_status:
  // the match already took the player out of the queue, so the panel comes down (R24).
  const MATCH_FAILED = "The match failed. Queue again.";

  it("should take the queue down and say why when a match is called off, Randoms pressable again", () => {
    const { hub, stage, choice, atTheDoor, reply, refuse, button, send } = queuedHubOnStage();
    reply("find_game", { message: "Successfully joined matchmaking queue" });
    reply("queue_status", { current: 2, total: 2 });
    const panel = hub.queuePanel as Made;
    const leave = button() as Made;

    refuse("find_game", MATCH_FAILED);

    expect(hub.queued).toBe(false);
    expect(panel.destroyed).toBe(true);
    expect(hub.queuePanel).toBeUndefined();
    expect(leave.destroyed).toBe(true);
    expect(hub.leaveButton).toBeUndefined();
    expect(passing(stage, MATCH_FAILED)).toBe(true);

    atTheDoor();
    expect(says(stage, OPEN_LINE)).toBe(true);
    choice("queue")?.handlers.pointerup();
    expect(send).toHaveBeenCalledWith(ActionType.Find_Game, expect.anything());
  });

  it("should redraw an open door's queued line with every choice when a match is called off", () => {
    const { hub, stage, choice, atTheDoor, reply, refuse, send } = queuedHubOnStage();
    reply("queue_status", { current: 2, total: 2 });
    atTheDoor();
    expect(says(stage, "The delve is gathering. Wait, or leave the queue.")).toBe(true);

    refuse("find_game", MATCH_FAILED);

    expect(hub.queued).toBe(false);
    expect(hub.dialogue).toBeDefined();
    expect(says(stage, MATCH_FAILED)).toBe(true);
    expect(says(stage, "The delve is gathering. Wait, or leave the queue.")).toBe(false);
    choice("queue")?.handlers.pointerup();
    expect(send).toHaveBeenCalledWith(ActionType.Find_Game, expect.anything());
  });
});

describe("HubScene the Spire's door panel (FS-NSV3D §Requirements 1–6, FS-0XMCP §Requirements 8, 9)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show Alone, Party, Randoms and Not yet, amber and the cancel register (FS-BJNYC §Change: Plainer door choices, P1, P2)", () => {
    const { hub, stage, choice, label, atTheDoor } = queuedHubOnStage();

    atTheDoor();

    expect(hub.dialogue).toBeDefined();
    // the door speaks, not a keeper: the card letters its name, under no role
    expect(stage.made.some((m) => m.kind === "text" && m.args[2] === "THE SPIRE'S DOOR")).toBe(true);
    expect(stage.made.some((m) => m.kind === "text" && /keeper/i.test(String(m.args[2])))).toBe(false);
    const solo = choice("solo") as Made;
    const queue = choice("queue") as Made;
    const dismiss = choice("dismiss") as Made;
    expect(solo).toBeDefined();
    expect(queue).toBeDefined();
    expect(dismiss).toBeDefined();
    expect((label("solo").args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.amber));
    expect((label("queue").args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.amber));
    expect((label("enter").args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.amber));
    expect((label("dismiss").args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.arcane));
    // top to bottom down the card, in the spec's order: Alone, Party, Randoms, Not yet
    expect(solo.y).toBeLessThan((choice("enter") as Made).y);
    expect((choice("enter") as Made).y).toBeLessThan(queue.y);
    expect(queue.y).toBeLessThan(dismiss.y);
  });

  it("should give the storekeeper one dismiss choice and no Open pack (FS-HRH2J R45)", () => {
    const { hub, stage, choice, talkTo } = queuedHubOnStage();

    talkTo("storekeeper");

    const texts = stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    expect(texts.some((t) => /pack/i.test(t))).toBe(false);
    expect(texts).toContain("Keeper of the stores");
    expect(choice("pack")).toBeUndefined();
    expect(choice("solo")).toBeUndefined();
    expect(choice("farewell")).toBeDefined();
    expect(stage.made.filter((m) => typeof m.name === "string" && m.name.startsWith("choice-") && !m.name.endsWith("-label") && !m.destroyed)).toHaveLength(1);

    choice("farewell")?.handlers.pointerup();
    expect(hub.dialogue).toBeUndefined();
    expect(hub.scene.start).not.toHaveBeenCalled();
  });

  it("should send one find_game on Challenge the Spire with Randoms and keep the door up until it is answered", () => {
    const { hub, choice, label, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();

    choice("queue")?.handlers.pointerup();
    choice("queue")?.handlers.pointerup();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(ActionType.Find_Game);
    expect(hub.queuePending).toBe(true);
    expect(hub.dialogue).toBeDefined();
    expect(label("queue").color).not.toBe(toCss(BARROW_HEX.amber));
  });

  it("should send one start_solo on Challenge the Spire Alone, keep the dialogue open and grey the choice until the reply", () => {
    const { hub, choice, label, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();
    const solo = choice("solo") as Made;

    solo.handlers.pointerup();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ActionType.StartSolo, {});
    expect(hub.soloPending).toBe(true);
    expect(hub.dialogue).toBeDefined();
    expect(solo.destroyed).toBe(false);
    expect(label("solo").color).not.toBe(toCss(BARROW_HEX.amber));

    solo.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should confirm Challenge the Spire Alone on Enter, and once only", () => {
    const { keys, answer, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();

    answer(keys.enter);
    answer(keys.enter);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ActionType.StartSolo, {});
  });

  it("should dismiss on ESC and on Not yet, sending nothing", () => {
    const { hub, keys, answer, choice, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();
    answer(keys.esc);
    expect(hub.dialogue).toBeUndefined();

    atTheDoor();
    choice("dismiss")?.handlers.pointerup();
    expect(hub.dialogue).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it("should show the queued line and a dismiss only while queued", () => {
    const { hub, stage, keys, answer, choice, atTheDoor, send, reply } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });

    atTheDoor();

    expect(hub.dialogue).toBeDefined();
    expect(choice("solo")).toBeUndefined();
    expect(choice("queue")).toBeUndefined();
    expect(choice("dismiss")).toBeDefined();
    expect(
      stage.made.some(
        (m) => m.kind === "text" && m.args[2] === "The delve is gathering. Wait, or leave the queue.",
      ),
    ).toBe(true);

    // nothing to confirm: Enter and E close it like ESC, and nothing is sent
    answer(keys.enter);
    expect(hub.dialogue).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it("should re-enable the choice and say the message in the door's panel when start_solo is refused", () => {
    const { hub, stage, choice, label, atTheDoor, send, refuse } = queuedHubOnStage();
    atTheDoor();
    const solo = choice("solo") as Made;
    solo.handlers.pointerup();

    refuse("start_solo", "Leave the queue first.");

    expect(hub.soloPending).toBe(false);
    expect(hub.dialogue).toBeDefined();
    expect((label("solo").args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.amber));
    expect(stage.made.some((m) => m.kind === "text" && !m.destroyed && m.args[2] === "Leave the queue first.")).toBe(true);
    // said by the door, not in passing
    expect(hub.time.delayedCall).not.toHaveBeenCalled();

    choice("solo")?.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should let a refusal with nothing pending change nothing", () => {
    const { hub, stage, refuse } = queuedHubOnStage();
    const drawn = stage.made.length;

    refuse("start_solo", "Leave the queue first.");

    expect(hub.soloPending).toBe(false);
    expect(stage.made.length).toBe(drawn);
  });

  it("should say a refused find_game in the door's panel, gear in the client's words, and not queue", () => {
    const { hub, stage, choice, atTheDoor, refuse } = queuedHubOnStage();
    atTheDoor();
    choice("queue")?.handlers.pointerup();

    refuse("find_game", "Your gear could not be fetched. Try again shortly.", "loadout_unavailable");

    expect(hub.queued).toBe(false);
    expect(hub.dialogue).toBeDefined();
    expect(
      stage.made.some(
        (m) => m.kind === "text" && !m.destroyed && m.args[2] === "Your gear cannot be fetched. Try again shortly.",
      ),
    ).toBe(true);
  });

  it("should pass on any other refused find_game in the server's words", () => {
    const { stage, refuse } = queuedHubOnStage();

    refuse("find_game", "Walk to the Spire's door first.");

    const notice = stage.made.find(
      (m) => m.kind === "text" && m.args[2] === "Walk to the Spire's door first." && m.depth === 1000,
    );
    expect(notice).toBeDefined();
  });

  it("should hand the find_game refusals back on release", () => {
    const { hub, offError } = queuedHubOnStage();

    hub.release("shutdown");

    expect(offError).toHaveBeenCalledWith("find_game");
  });

  it("should hand the start_solo refusals back and forget the pending send on release", () => {
    const { hub, choice, atTheDoor, offError } = queuedHubOnStage();
    atTheDoor();
    choice("solo")?.handlers.pointerup();

    hub.release("shutdown");

    expect(offError).toHaveBeenCalledWith("start_solo");
    expect(hub.soloPending).toBe(false);
    expect(hub.dialogue).toBeUndefined();
  });
});

describe("HubScene ESC menu (FS-G4VMQ §Requirements 1–5, 19, 20)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should open the menu in the popup band when ESC is pressed with no dialogue open", () => {
    const { hub, keys, press, option } = hubOnStage();

    press(keys.esc);

    expect(menuOver(hub)).toBeDefined();
    expect(menuOver(hub)?.depth).toBe(2000);
    expect(option("change")).toBeDefined();
    expect(option("back")).toBeDefined();
  });

  it("should close the dialogue on ESC while one is open, the UI scene asking the town, and open no menu (FS-TQZ5J R17)", () => {
    const { hub, keys, answer, choice, talkTo } = hubOnStage();
    talkTo("storekeeper");
    const farewell = choice("farewell") as Made;

    answer(keys.esc);

    expect(farewell.destroyed).toBe(true);
    expect(hub.dialogue).toBeUndefined();
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should close the menu on a second ESC, and on Back", () => {
    const { hub, keys, press, option } = hubOnStage();

    press(keys.esc);
    const first = menuOver(hub);
    press(keys.esc);
    expect(menuOver(hub)).toBeUndefined();
    expect(first?.destroyed).toBe(true);

    press(keys.esc);
    option("back")?.handlers.pointerup();
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should send no move for WASD while the menu is open, and stop a stride it interrupts", () => {
    const { hub, keys, press } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});

    keys.w.isDown = true;
    hub.update(0, 16);
    expect(send).toHaveBeenLastCalledWith(ActionType.Move, { vx: 0, vy: -1 });

    press(keys.esc);
    // the body was walking: one stop, so it does not walk on under the menu
    expect(send).toHaveBeenLastCalledWith(ActionType.Move, { vx: 0, vy: 0 });
    const sent = send.mock.calls.length;

    keys.w.isDown = false;
    hub.update(0, 16);
    keys.w.isDown = true;
    hub.update(0, 16);
    expect(send.mock.calls.length).toBe(sent);
  });

  it("should not open a dialogue on E while the menu is open", () => {
    const { hub, stage, keys, press, option } = hubOnStage();
    press(keys.esc);
    // the player stands beside the keeper of the way
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    hub.npcs = new Map([
      [
        "keeper",
        {
          state: { entity_id: "keeper", name: "Keeper", function: "storyteller", position: { x: 10, y: 0 } },
          pos: { x: 10, y: 0 },
        },
      ],
    ]);

    keys.e.justDown = true;
    hub.offerConversation();
    expect(hub.dialogue).toBeUndefined();

    // and with the menu closed the same press talks, so the guard is the menu's
    option("back")?.handlers.pointerup();
    keys.e.justDown = true;
    hub.offerConversation();
    expect(hub.dialogue).toBeDefined();
    // the card sets the speaker's name in capitals
    expect(stage.made.some((m) => m.kind === "text" && m.args[2] === "KEEPER")).toBe(true);
  });

  it("should ask to leave the hub on Change character, and start the main menu once it is left", () => {
    const { hub, keys, press, option, reply, send } = queuedHubOnStage();

    press(keys.esc);
    option("change")?.handlers.pointerup();

    expect(send).toHaveBeenCalledWith("leave_hub", {});
    expect(hub.scene.start).not.toHaveBeenCalled();

    reply("world_left", {});
    expect(hub.scene.start).toHaveBeenCalledWith("MainMenuScene");
  });

  it("should have the menu go as the town stops, so the next visit opens a fresh one (FS-TQZ5J R20)", () => {
    const { hub, keys, press } = hubOnStage();

    press(keys.esc);
    const first = menuOver(hub);
    hub.events.emit("shutdown");
    hub.release("shutdown");

    expect(first?.destroyed).toBe(true);
    expect(menuOver(hub)).toBeUndefined();

    // the next visit's create reports the town again
    (hub as unknown as { ui: unknown }).ui = reportWorld(hub as never, "hub", (hub as unknown as { worldSide(): never }).worldSide());
    press(keys.esc);
    expect(menuOver(hub)).toBeDefined();
    expect(menuOver(hub)).not.toBe(first);
  });
});

// FS-TQZ5J § Change: A conversation holds the player still, R141–R150 (owner, Nick: 「跟npc說話時調整成
// 不能移動 不能做其他事情」): an NPC's card owns the movement keys as the menu does; the Spire door's panel
// does not. I-TQZ5J-60.
describe("HubScene a conversation holds the player still (FS-TQZ5J § Change: A conversation holds the player still, R141–R150)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** An NPC as the server sends it: a resident has no function. */
  const npc = (id: string, name: string, fn: string, x = 10) =>
    [id, { state: { entity_id: id, name, function: fn, position: { x, y: 0 } }, pos: { x, y: 0 }, target: { x, y: 0 } }] as const;

  /** The player at the origin beside `who`, each frame the town's whole `update`, and every `move` it sends. */
  function beside(who: ReturnType<typeof npc>) {
    const env = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    env.hub.selfEntityID = "me";
    env.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    env.hub.npcs = new Map([who]);
    const frame = bareFrames(env.hub);
    const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
    const talk = () => env.answer(env.keys.e);
    /** Walking north: W held, its move sent. */
    const striding = () => {
      env.keys.w.isDown = true;
      frame();
      expect(moves().at(-1)).toEqual({ vx: 0, vy: -1 });
    };
    return { ...env, send, frame, moves, talk, striding };
  }

  /** Every movement key: WASD and the arrows. */
  const movementKeys = (t: ReturnType<typeof beside>) => [
    t.keys.w,
    t.keys.a,
    t.hub.wasd.down,
    t.keys.d,
    t.hub.cursors.up,
    t.hub.cursors.down,
    t.keys.left,
    t.keys.right,
  ];

  it("should send one stop as an NPC's card opens over a stride, and no move while it is up (R141, R142)", () => {
    const t = beside(npc("q", "Quartermaster", "storekeeper"));
    t.striding();

    t.talk();
    expect(t.hub.dialogue).toBeDefined();
    t.frame();
    expect(t.moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 0, vy: 0 },
    ]);

    // pressed, released and pressed again, each key, a frame each
    for (const k of movementKeys(t)) {
      k.isDown = true;
      t.frame();
      k.isDown = false;
      t.frame();
      k.isDown = true;
      t.frame();
    }
    expect(t.moves()).toHaveLength(2);
    expect(t.hub.dialogue).toBeDefined();
  });

  it.each([
    ["a function NPC (the Quartermaster)", npc("q", "Smith", "storekeeper")],
    // the Cottar wanders his region, the Drover stands at his spot (game-service hub_map.go)
    ["a wandering resident (the Cottar)", npc("c", "Cottar", "")],
    ["a fixed resident (the Drover)", npc("d", "Drover", "")],
    ["the chapel's Confessor", npc("f", "Confessor", "confessor")],
  ])("should hold the player under %s's card (R141)", (_who, who) => {
    const t = beside(who);
    t.striding();
    t.talk();
    expect(t.hub.dialogue).toBeDefined();
    t.frame();
    expect(t.moves().at(-1)).toEqual({ vx: 0, vy: 0 });
    const sent = t.moves().length;

    t.keys.d.isDown = true;
    t.frame();
    t.keys.w.isDown = false;
    t.frame();
    expect(t.moves()).toHaveLength(sent);
  });

  it("should send no move across a telling's turned page (R141; Edge States: a page turned)", () => {
    const t = beside(npc("a", "Alewife", ""));
    t.striding();
    t.talk();
    t.frame();
    expect(t.moves().at(-1)).toEqual({ vx: 0, vy: 0 });
    const sent = t.moves().length;

    // Go on: the page turns inside one pick, and the hold never lapses, the keys changed between turns
    expect(t.choice("on")).toBeDefined();
    t.answer(t.keys.e);
    t.keys.w.isDown = false;
    t.keys.d.isDown = true;
    t.frame();
    t.answer(t.keys.e);
    t.frame();
    expect(t.hub.dialogue).toBeDefined();
    expect(t.moves()).toHaveLength(sent);
  });

  it("should send no stop for a still player opening a card, nor any move while it is up (R142)", () => {
    const t = beside(npc("q", "Quartermaster", "storekeeper"));
    // the visit's first frame says the body stands still
    t.frame();
    expect(t.moves()).toEqual([{ vx: 0, vy: 0 }]);

    t.talk();
    t.frame();
    t.keys.w.isDown = true;
    t.frame();
    expect(t.moves()).toEqual([{ vx: 0, vy: 0 }]);
  });

  it.each([
    ["Esc", (t: ReturnType<typeof beside>) => t.answer(t.keys.esc)],
    ["Farewell pressed", (t: ReturnType<typeof beside>) => t.choice("farewell")?.handlers.pointerup()],
    // the Quartermaster's card has no actionable row: E closes it (A2 R31)
    ["E on a card with no actionable row", (t: ReturnType<typeof beside>) => t.answer(t.keys.e)],
  ])("should walk on with W still held as the card closes by %s (R146, R147)", (_way, close) => {
    const t = beside(npc("q", "Quartermaster", "storekeeper"));
    t.striding();
    t.talk();
    t.frame();
    expect(t.moves().at(-1)).toEqual({ vx: 0, vy: 0 });

    close(t);
    expect(t.hub.dialogue).toBeUndefined();
    t.frame();
    expect(t.moves().at(-1)).toEqual({ vx: 0, vy: -1 });
  });

  it("should keep the card up as a wandering resident walks out of talk range (R148)", () => {
    const who = npc("c", "Cottar", "");
    const t = beside(who);
    t.talk();
    expect(t.hub.dialogue).toBeDefined();

    // the server walks him off, far past NPC_TALK_RANGE
    Object.assign(who[1], { pos: { x: 600, y: 400 }, target: { x: 600, y: 400 } });
    t.frame();
    t.frame();
    expect(t.hub.dialogue).toBeDefined();
    expect(t.choice("leave")).toBeDefined();
  });

  it("should keep walking under the Spire door's panel, and close it on walking out (R143; FS-0XMCP R8–R10)", () => {
    const t = beside(npc("q", "Quartermaster", "storekeeper", 400));
    t.striding();

    // the server walks the body into the gate: the door's panel opens over the stride, and no stop is sent
    t.atTheDoor();
    expect(t.choice("solo")).toBeDefined();
    t.frame();
    expect(t.moves()).toEqual([{ vx: 0, vy: -1 }]);

    // the keys still steer under it
    t.keys.w.isDown = false;
    t.keys.d.isDown = true;
    t.frame();
    expect(t.moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 1, vy: 0 },
    ]);

    t.standAt(AWAY);
    expect(t.hub.dialogue).toBeUndefined();
  });

  // R143 through the door's own redraws: a refusal said in it, or a party standing changed, draws it
  // again over itself (FS-BJNYC R20, R22), and the redrawn panel is still the door's
  it.each([
    ["a start_solo refused", (t: ReturnType<typeof queuedHubOnStage>) => t.refuse("start_solo", "Leave the queue first.")],
    [
      "the party standing changed",
      () => usePartyStore.setState({ party: { party_id: "p", leader_id: "me", members: [{ player_id: "me", username: "Ash" }] } as never }),
    ],
  ])("should keep walking under the door's panel redrawn by %s, and close it on walking out (R143)", (_why, redraw) => {
    const t = queuedHubOnStage();
    const frame = bareFrames(t.hub);
    const moves = () => t.send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
    t.keys.w.isDown = true;
    frame();
    t.atTheDoor();
    t.choice("solo")?.handlers.pointerup();
    const panel = t.choice("solo");

    redraw(t);
    expect(t.choice("solo")).toBeDefined();
    expect(t.choice("solo")).not.toBe(panel);
    frame();
    expect(moves()).toEqual([{ vx: 0, vy: -1 }]);

    t.keys.w.isDown = false;
    t.keys.d.isDown = true;
    frame();
    expect(moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 1, vy: 0 },
    ]);

    t.standAt(AWAY);
    expect(t.hub.dialogue).toBeUndefined();
    usePartyStore.setState({ party: null });
  });

  // R144, R145: nothing else either. Every corner icon and toggle key under an NPC's card, the party
  // panel opened before it left as it is
  describe("nothing else answers under an NPC's card, and a window open before it stays (R144, R145)", () => {
    type Plate = "menu" | "inventory" | "character" | "party";
    function talkingInTown() {
      const env = hubOnStage();
      vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const heard = hearOn(env.hub as unknown as Record<string, unknown>);
      const party = partyPanelOver(env.hub, "hub", (w) => partyPanelOn(w.blocked, w.opening, w.wrapper));
      cornerRowOn(env.hub, "hub");
      const mail = mailboxOver(env.hub);
      const side = uiSceneOn(env.hub, "hub");
      // the UI scene's passive tree on the town's bridge, as the UI scene mounts it (FS-8RZ51 R32)
      let treeOpen = false;
      const tree = new UiTreeSlot(side.bridge, () => ({
        isOpen: () => treeOpen,
        open: () => void (treeOpen = true),
        close: () => void (treeOpen = false),
        show: () => {},
        pointerMove: () => {},
        pointerDown: () => false,
        owns: () => false,
        refused: () => {},
        relayout: () => {},
        destroy: () => {},
      }));
      tree.show(side.bridge.world);
      const pressIcon = (icon: Plate) => {
        const f = cornerIconFrame(icon, viewport);
        env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!.handlers.pointerdown();
      };
      // the party panel open first, then the card over it
      party.pressT();
      expect(party.panel.isOpen()).toBe(true);
      env.talkTo("storekeeper");
      expect(env.hub.dialogue).toBeDefined();
      bareFrames(env.hub);
      heard();
      /** Every window and the menu as they stand, the card still up. */
      const screen = () => ({
        menu: menuOver(env.hub) !== undefined,
        inventory: env.gear.open,
        character: env.gear.character,
        party: party.panel.isOpen(),
        tree: tree.isOpen(),
        card: env.choice("farewell") !== undefined,
      });
      return { ...env, heard, party, mail, tree, pressIcon, screen };
    }
    const HELD = { menu: false, inventory: false, character: false, party: true, tree: false, card: true };

    it.each<Plate>(["menu", "inventory", "character", "party"])(
      "should change nothing and play menu_error on the %s icon",
      (icon) => {
        const t = talkingInTown();
        t.pressIcon(icon);
        expect(t.screen()).toEqual(HELD);
        expect(t.heard()).toEqual(["menu_error"]);
      },
    );

    // the envelope's refusal plays menu_error in the envelope (MailboxEnvelope.test), the Tree icon's a
    // toggle that changed nothing (uiSceneCorner.test): the town's part is that each is refused
    it("should refuse the envelope, and the Tree icon's toggle and P", () => {
      const t = talkingInTown();
      expect(t.mail.blocked()).toBe(true);
      t.tree.toggle();
      t.tree.key();
      expect(t.screen()).toEqual(HELD);
    });

    it("should change nothing on I, B, C or T, nor let Enter into chat", () => {
      const t = talkingInTown();
      t.press(t.keys.i);
      t.press(t.keys.b);
      t.press(t.keys.c);
      t.party.pressT();
      expect(t.screen()).toEqual(HELD);
      expect(chatMayOpen(t.hub)).toBe(false);
    });

    it("should leave the party panel's toggle to it once the card closes: T then shuts it", () => {
      const t = talkingInTown();
      t.answer(t.keys.esc);
      expect(t.hub.dialogue).toBeUndefined();
      expect(t.party.panel.isOpen()).toBe(true);
      t.party.pressT();
      expect(t.party.panel.isOpen()).toBe(false);
    });
  });

  // R149: left pressable, by design
  it("should leave the invite prompt and the ready check shown under an NPC's card (R149)", () => {
    const t = beside(npc("q", "Quartermaster", "storekeeper"));
    const side = (t.hub.worldSide as () => import("@/ui/uiBridge").WorldSide)();
    t.talk();
    expect(t.hub.dialogue).toBeDefined();
    expect(side.blockers().popups).toBe(false);
  });

  it("should leave the queue on Leave pressed under an NPC's card (R149; FS-0XMCP story 9)", () => {
    const { reply, button, send, talkTo, hub } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });
    talkTo("storekeeper");
    expect(hub.dialogue).toBeDefined();

    button()?.handlers.pointerup(AT_LEAVE);
    expect(send).toHaveBeenCalledWith(ActionType.LeaveQueue, {});
  });
});

// FS-DQ0VV R18, R19 (I-DQ0VV-4): the destroy confirm holds the player as a conversation does, through the
// UI's state; nothing the town keeps open is closed
describe("HubScene the destroy confirm holds the player still (FS-DQ0VV R18, R19)", () => {
  /** The confirm opened or closed over the town, as the UI scene reports it. */
  const confirmOver = (hub: object, open: boolean) =>
    uiSceneOn(hub, "hub", { row: false }).bridge.reportUi({ destroyConfirm: open });

  function striding() {
    const env = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    env.hub.selfEntityID = "me";
    env.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    const frame = bareFrames(env.hub);
    const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
    env.keys.w.isDown = true;
    frame();
    expect(moves().at(-1)).toEqual({ vx: 0, vy: -1 });
    return { ...env, send, frame, moves };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send one stop as it opens over a stride, nothing while it is up, and walk on with W held as it closes", () => {
    const t = striding();
    confirmOver(t.hub, true);
    t.frame();
    expect(t.moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 0, vy: 0 },
    ]);
    // every movement key pressed, released and pressed again, a frame each
    for (const k of [t.keys.w, t.keys.a, t.hub.wasd.down, t.keys.d, t.hub.cursors.up, t.hub.cursors.down, t.keys.left, t.keys.right]) {
      k.isDown = true;
      t.frame();
      k.isDown = false;
      t.frame();
    }
    expect(t.moves()).toHaveLength(2);

    t.keys.w.isDown = true;
    confirmOver(t.hub, false);
    t.frame();
    expect(t.moves().at(-1)).toEqual({ vx: 0, vy: -1 });
  });

  it("should talk to no one on E and let chat take no keys while it is up, and talk again once it closes", () => {
    const t = striding();
    const at = { x: 10, y: 0 };
    t.hub.npcs = new Map([
      ["q", { state: { entity_id: "q", name: "Quartermaster", function: "storekeeper", position: at }, pos: at, target: at }],
    ]);
    confirmOver(t.hub, true);
    expect(chatMayOpen(t.hub)).toBe(false);
    t.answer(t.keys.e);
    expect(t.hub.dialogue).toBeUndefined();

    confirmOver(t.hub, false);
    expect(chatMayOpen(t.hub)).toBe(true);
    t.answer(t.keys.e);
    expect(t.hub.dialogue).toBeDefined();
  });
});

// FS-PG5A4 §B R10, R11 (I-PG5A4-3): a standing tutorial card holds the town's player through the same guard,
// the UI's state; nothing is paused
describe("HubScene a tutorial card holds the player still (FS-PG5A4 R10)", () => {
  it("should send one stop as a card stands over a stride, talk to no one on E, and walk on as it is pressed", () => {
    const env = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    env.hub.selfEntityID = "me";
    env.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    const at = { x: 10, y: 0 };
    env.hub.npcs = new Map([
      ["q", { state: { entity_id: "q", name: "Quartermaster", function: "storekeeper", position: at }, pos: at, target: at }],
    ]);
    const frame = bareFrames(env.hub);
    const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
    const card = (standing: boolean) => uiSceneOn(env.hub, "hub", { row: false }).bridge.reportUi({ tutorial: standing });
    env.keys.w.isDown = true;
    frame();
    card(true);
    frame();
    frame();
    env.answer(env.keys.e);
    expect(moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 0, vy: 0 },
    ]);
    expect(env.hub.dialogue).toBeUndefined();
    card(false);
    frame();
    expect(moves().at(-1)).toEqual({ vx: 0, vy: -1 });
    vi.restoreAllMocks();
  });
});

// FS-R82NV § Change C2 and FS-3EBCA R6, R7: one Esc press, the Menu icon's, and the Character
// icon's toggle under I's guards. I-3EBCA-1.
describe("HubScene one Esc press and the corner row's presses (FS-R82NV § Change C2; FS-3EBCA R6, R7)", () => {
  function withParty(open = true) {
    const env = hubOnStage();
    const state = { open };
    // the party panel is the UI scene's (FS-TQZ5J § Change: Phase 2: the party, R39)
    partyPanelOver(env.hub, "hub", () => ({
      isOpen: () => state.open,
      close: () => {
        const was = state.open;
        state.open = false;
        return was;
      },
      toggle: vi.fn(),
      relayout: vi.fn(),
      keepsField: () => false,
      destroy: vi.fn(),
    }));
    // one Esc step is the UI scene's (FS-TQZ5J R17)
    const escape = () => env.ui().menu.escape();
    // the corner row's Inventory and Character are the UI scene's gear slot's (FS-TQZ5J § Change: Phase 3, R55)
    const pressing = {
      toggleGear: () => env.ui().gear.toggle("inventory"),
      toggleCharacter: () => env.ui().gear.toggle("character"),
    };
    return { ...env, party: state, pressing, escape };
  }

  it("should close an open party panel on ESC before it opens the menu", () => {
    const { hub, keys, press, party } = withParty();
    press(keys.esc);
    expect(party.open).toBe(false);
    expect(menuOver(hub)).toBeUndefined();
    press(keys.esc);
    expect(menuOver(hub)).toBeDefined();
  });

  // the party panel is drawn over the gear overlay (FS-3EBCA R8; FS-R82NV § Change C2, C8)
  it("should close the party panel, drawn over the gear overlay, before the overlay", () => {
    const { keys, press, party, gear } = withParty();
    gear.toggle();
    gear.toggleCharacter();
    press(keys.esc);
    expect(party.open).toBe(false);
    expect(gear.isOpen()).toBe(true);
    press(keys.esc);
    expect(gear.isOpen()).toBe(false);
  });

  it("should open the menu on one ESC with nothing open, and close it on the next", () => {
    const { hub, escape } = withParty(false);
    escape();
    expect(menuOver(hub)).toBeDefined();
    escape();
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should open no menu on ESC while a dialogue is open: the dialogue goes first", () => {
    const { hub, escape } = withParty(false);
    hub.dialogue = { destroy: vi.fn() };
    escape();
    expect(menuOver(hub)).toBeUndefined();
    expect(hub.dialogue).toBeUndefined();
  });

  // the town's part of the gear's refusal is its dialogue, `blockers().gear` (FS-TQZ5J § Change: Phase 3, R55)
  // the character icon as C does (FS-HRH2J § Change C2)
  it.each([
    { window: "gear overlay", icon: "Inventory", press: "toggleGear", open: (g: { isOpen(): boolean }) => g.isOpen() },
    { window: "character panel", icon: "Character", press: "toggleCharacter", open: (g: { character: boolean }) => g.character },
  ] as const)("should toggle the UI scene's $window on the $icon icon, not while the town's dialogue is open", ({ press, open }) => {
    const { hub, gear, pressing } = withParty(false);
    const isOpen = () => open(gear as never);
    pressing[press]();
    expect(isOpen()).toBe(true);
    pressing[press]();
    expect(isOpen()).toBe(false);
    hub.dialogue = {};
    pressing[press]();
    expect(isOpen()).toBe(false);
  });
});

describe("HubScene changeCharacter leaves the hub (FS-G4VMQ §Requirements 25, 26)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The Change character row's label, whose colour says whether it can be pressed. */
  const changeLabel = (stage: { made: Made[] }) =>
    stage.made.find((m) => m.name === "menu-change-label" && !m.destroyed)?.children[0] as Made;

  it("should send one leave_hub, dim the row and ignore a second press until the reply", () => {
    const { hub, stage, keys, press, option, send } = queuedHubOnStage();

    press(keys.esc);
    option("change")?.handlers.pointerup();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("leave_hub", {});
    expect(hub.leavingHub).toBe(true);
    expect(hub.scene.start).not.toHaveBeenCalled();
    expect(changeLabel(stage).color).toBe(toCss(BARROW_HEX.vellumDark));

    option("change")?.handlers.pointerup();
    press(keys.one);
    press(keys.enter);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should start the main menu on world_left", () => {
    const { hub, keys, press, option, reply } = queuedHubOnStage();
    press(keys.esc);
    option("change")?.handlers.pointerup();

    reply("world_left", {});

    expect(hub.scene.start).toHaveBeenCalledWith("MainMenuScene");
  });

  /** An invite to this player, waiting in the store's prompts. */
  const inviteWaiting = () => {
    usePartyStore.setState({ invites: [] });
    usePartyStore.getState().receiveInvite({
      invite_id: "44444444-4444-4444-8444-444444444444",
      party_id: "55555555-5555-4555-8555-555555555555",
      party_pod_addr: "",
      leader_name: "Wren",
      member_count: 1,
      size: 2,
      expires_at: "2026-11-12T12:01:00Z",
    });
    expect(usePartyStore.getState().invites).toHaveLength(1);
  };

  it("should let go of every invite prompt on world_left, as the roster cannot answer them (FS-NCC9J §Change: Changing character leaves the party, C8)", () => {
    const { keys, press, option, reply } = queuedHubOnStage();
    inviteWaiting();
    press(keys.esc);
    option("change")?.handlers.pointerup();

    reply("world_left", {});

    expect(usePartyStore.getState().invites).toEqual([]);
  });

  it("should keep the invite prompts when the switch is refused", () => {
    const { keys, press, option, refuse } = queuedHubOnStage();
    inviteWaiting();
    press(keys.esc);
    option("change")?.handlers.pointerup();

    refuse("leave_hub", "Not while delving.");

    expect(usePartyStore.getState().invites).toHaveLength(1);
    usePartyStore.setState({ invites: [] });
  });

  it("should stay, re-enable the row and pass on the server's message on the error reply, then send again", () => {
    const { hub, stage, keys, press, option, refuse, send } = queuedHubOnStage();
    press(keys.esc);
    option("change")?.handlers.pointerup();

    refuse("leave_hub", "Leave the queue first.");

    expect(hub.scene.start).not.toHaveBeenCalled();
    expect(hub.leavingHub).toBe(false);
    expect(changeLabel(stage).color).toBe(toCss(BARROW_HEX.amber));
    const notice = stage.made.find((m) => m.kind === "text" && m.args[2] === "Leave the queue first.") as Made;
    expect(notice).toBeDefined();
    expect(notice.depth).toBe(1000);
    expect((notice.args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.vellum));
    // passing: it goes on its own
    expect(hub.time.delayedCall).toHaveBeenCalledTimes(1);
    (hub.time.delayedCall.mock.calls[0][1] as () => void)();
    expect(notice.destroyed).toBe(true);

    option("change")?.handlers.pointerup();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should let a refusal with nothing pending change nothing", () => {
    const { hub, stage, refuse } = queuedHubOnStage();
    const drawn = stage.made.length;

    refuse("leave_hub", "You are not in the hub.");

    expect(hub.leavingHub).toBe(false);
    expect(stage.made.length).toBe(drawn);
  });

  it("should hand both replies back and forget the pending leave on release", () => {
    const { hub, keys, press, option, off, offError } = queuedHubOnStage();
    press(keys.esc);
    option("change")?.handlers.pointerup();
    expect(hub.leavingHub).toBe(true);

    hub.release("shutdown");

    expect(off).toHaveBeenCalledWith("world_left");
    expect(offError).toHaveBeenCalledWith("leave_hub");
    expect(hub.leavingHub).toBe(false);
  });
});

describe("HubScene the Spire gate trigger (FS-0XMCP §Requirements 10, 22)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The door's panel is the one up: its three choices are drawn. */
  const doorIsOpen = (choice: (id: string) => Made | undefined) =>
    choice("solo") !== undefined && choice("queue") !== undefined;

  it("should open the door's panel once on stepping in, and not again while lingering after a dismiss", () => {
    const { hub, keys, answer, choice, standAt, atTheDoor } = hubOnStage();

    atTheDoor();
    expect(doorIsOpen(choice)).toBe(true);

    answer(keys.esc);
    standAt(SPIRE_GATE.position);
    standAt({ x: 1010, y: 60 });
    expect(hub.dialogue).toBeUndefined();
  });

  it("should reopen it on stepping out and back in", () => {
    const { hub, keys, answer, choice, standAt } = hubOnStage();
    standAt(SPIRE_GATE.position);
    answer(keys.esc);

    standAt(AWAY);
    standAt(SPIRE_GATE.position);

    expect(hub.dialogue).toBeDefined();
    expect(doorIsOpen(choice)).toBe(true);
  });

  it("should reopen it on E inside the gate, and E away from it opens nothing", () => {
    const { hub, keys, answer, choice, standAt, atTheDoor } = hubOnStage();
    atTheDoor();
    choice("dismiss")?.handlers.pointerup();

    answer(keys.e);
    expect(doorIsOpen(choice)).toBe(true);

    answer(keys.esc);
    standAt(AWAY);
    answer(keys.e);
    expect(hub.dialogue).toBeUndefined();
  });

  it("should close the panel on walking out, and let a start_solo already sent complete", () => {
    const { hub, choice, standAt, atTheDoor, send } = queuedHubOnStage();
    atTheDoor();
    choice("solo")?.handlers.pointerup();

    standAt(AWAY);

    expect(hub.dialogue).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ActionType.StartSolo, {});
    // the reply is still waited for, and handled as before
    expect(hub.soloPending).toBe(true);
  });

  it("should never queue anyone by walking in, out or past", () => {
    const { standAt, atTheDoor, send } = queuedHubOnStage();

    atTheDoor();
    standAt(AWAY);
    atTheDoor();
    standAt({ x: 1000, y: 140 });

    expect(send).not.toHaveBeenCalled();
  });

  it("should not open over the Esc menu, nor when the menu closes inside the gate", () => {
    const { hub, keys, press, option, choice, standAt, answer } = hubOnStage();
    standAt(AWAY);
    press(keys.esc);

    standAt(SPIRE_GATE.position);
    expect(menuOver(hub)).toBeDefined();
    expect(hub.dialogue).toBeUndefined();

    option("back")?.handlers.pointerup();
    standAt(SPIRE_GATE.position);
    expect(hub.dialogue).toBeUndefined();

    // E is the way in from there
    answer(keys.e);
    expect(doorIsOpen(choice)).toBe(true);
  });

  // An NPC's card holds the player still (FS-TQZ5J § Change: A conversation holds the player still,
  // R141, R148): no key walks the body under it any more. What still moves it is the server: a stride
  // in flight as the card opened, carried until its stop lands (Edge States), or a re-seat. Neither
  // opens the door over the card, nor closes the card.
  it("should not stack over another dialogue, nor close it on walking out", () => {
    const { hub, keys, choice, standAt, talkTo } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const frame = bareFrames(hub);
    standAt(AWAY);
    keys.w.isDown = true;
    frame();
    talkTo("storekeeper");
    frame();
    expect(send).toHaveBeenLastCalledWith(ActionType.Move, { vx: 0, vy: 0 });
    const sent = send.mock.calls.length;

    // the stride in flight carries the body into the gate before its stop lands
    standAt(SPIRE_GATE.position);
    frame();
    expect(choice("farewell")).toBeDefined();
    expect(choice("solo")).toBeUndefined();

    // and the server seats it out again: the card stays, and W, still held, walks nothing
    standAt(AWAY);
    frame();
    expect(hub.dialogue).toBeDefined();
    expect(choice("farewell")).toBeDefined();
    expect(send.mock.calls.length).toBe(sent);
  });

  it("should open nothing at a field gate", () => {
    const { hub, standAt } = hubOnStage();
    standAt(AWAY);

    standAt(FEN_GATE.position);

    expect(hub.dialogue).toBeUndefined();
  });

  it("should show the queued line at the door while queued", () => {
    const { stage, choice, reply, atTheDoor } = queuedHubOnStage();
    reply("queue_status", { current: 1, total: 2 });

    atTheDoor();

    expect(choice("solo")).toBeUndefined();
    expect(
      stage.made.some(
        (m) => m.kind === "text" && m.args[2] === "The delve is gathering. Wait, or leave the queue.",
      ),
    ).toBe(true);
  });

  it("should measure from the server-reported position and the state's gates, not the drawn one", () => {
    const { hub, choice } = hubOnStage();
    Object.assign(hub, {
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
    });
    // the sprite is still easing in from the middle of the hub
    hub.views = new Map([["me", { pos: { ...AWAY } }]]);
    const state = (position: { x: number; y: number }, gates = HUB_GATES) => ({
      world_type: "hub",
      current_player: { entity_id: "me", position },
      other_players: [],
      walls: [],
      gates,
    });

    hub.renderState(state(AWAY));
    hub.renderState(state(SPIRE_GATE.position));
    expect(doorIsOpen(choice)).toBe(true);

    hub.renderState(state(AWAY));
    expect(hub.dialogue).toBeUndefined();

    // a gate the server moved is where the client looks for it
    const moved = { ...SPIRE_GATE, position: { x: 1000, y: 500 } };
    hub.renderState(state(AWAY, [moved]));
    expect(doorIsOpen(choice)).toBe(true);
  });

  it("should forget which gate the player stood in on release", () => {
    const { hub, choice, atTheDoor } = hubOnStage();
    atTheDoor();

    hub.release("shutdown");
    hub.followGates(SPIRE_GATE.position, HUB_GATES);

    // a fresh visit that starts inside the gate steps into it
    expect(doorIsOpen(choice)).toBe(true);
  });
});

// FS-BDRTJ R2, R3, R5 and § Change: Endgame test run, R20, R23; FS-JKGJF §A R3, R6: the dev builds' gates in the town
const DEV_GATE = {
  entity_id: "dev-gate",
  destination: "dev_test_room" as const,
  position: { x: 120, y: 900 },
  range: 80,
};
const ENDGAME_GATE = {
  entity_id: "endgame-gate",
  destination: "dev_endgame_run" as const,
  position: { x: 160, y: 720 },
  range: 80,
};
const TRIAL_GATE = {
  entity_id: "trial-gate",
  destination: "dev_room_trial" as const,
  position: { x: 400, y: 720 },
  range: 80,
};

/** A hub whose states are rendered whole, `gate` beside the town's own, with only the gates left to act on. */
function hubWithGate(gate: typeof DEV_GATE | typeof ENDGAME_GATE | typeof TRIAL_GATE, words: string) {
  const stage = queuedHubOnStage();
  Object.assign(stage.hub, {
    placePlayer: vi.fn(),
    renderStructures: vi.fn(),
    drawScenery: vi.fn(),
    renderNPCs: vi.fn(),
  });
  stage.hub.views = new Map([["me", { pos: { ...AWAY } }]]);
  const render = (position: { x: number; y: number }, gates: unknown[] = [...HUB_GATES, gate]) =>
    stage.hub.renderState({
      world_type: "hub",
      current_player: { entity_id: "me", position },
      other_players: [],
      walls: [],
      gates,
    });
  const texts = () => stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed);
  const label = () => texts().filter((m) => m.args[2] === words);
  const said = (line: string) => texts().some((m) => m.args[2] === line);
  return { ...stage, render, label, texts, said };
}

describe("HubScene the dev builds' gates (FS-BDRTJ R2, R5, R20, R23)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const GATES = [
    { words: "Dev Test Room", gate: DEV_GATE },
    { words: "Endgame Test Run", gate: ENDGAME_GATE },
    { words: "Room Trial", gate: TRIAL_GATE },
  ];

  it.each(GATES)("should stand one plain $words label at the gate's server position while the gate is in the state", ({ words, gate }) => {
    const { render, label } = hubWithGate(gate, words);
    const foot = iso.worldToScreen(gate.position.x, gate.position.y);

    render(AWAY);
    render(AWAY);
    expect(label()).toHaveLength(1);
    expect(label()[0].args.slice(0, 2)).toEqual([foot.x, foot.y]);

    render(AWAY, HUB_GATES);
    expect(label()).toHaveLength(0);
  });

  it.each(GATES)("should neither label the $words gate nor send anything from it in a production build", ({ words, gate }) => {
    vi.stubEnv("NODE_ENV", "production");
    const { render, label, send } = hubWithGate(gate, words);

    render(AWAY);
    render(gate.position);

    expect(label()).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("HubScene the dev test room's gate (FS-BDRTJ §Requirements 2, 3, 5)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const hubWithStates = () => hubWithGate(DEV_GATE, "Dev Test Room");

  it("should send enter_field for the room on stepping in, raising no field-name sign", () => {
    const { render, label, send } = hubWithStates();

    render(AWAY);
    render(DEV_GATE.position);

    expect(send.mock.calls).toEqual([[ActionType.EnterField, { field: "dev_test_room" }]]);
    // the label alone: the sign would stand a second name over the Forest's post
    expect(label()).toHaveLength(1);
  });

  it("should drop the label on release", () => {
    const { hub, render, label } = hubWithStates();

    render(AWAY);
    hub.release("shutdown");

    expect(label()).toHaveLength(0);
  });
});

// FS-BDRTJ §Change: Endgame test run, R20, R21, R23; FS-JKGJF §A R3, R4, R6, R7: the gates that start a dev run
describe.each([
  { name: "endgame test run", gate: ENDGAME_GATE, words: "Endgame Test Run", action: ActionType.StartDevEndgameRun },
  { name: "room trial", gate: TRIAL_GATE, words: "Room Trial", action: ActionType.StartDevRoomTrial },
] as const)("HubScene a dev run's gate: $name", ({ gate, words, action }) => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const hubWithStates = () => hubWithGate(gate, words);

  it("should send its one message with an empty payload on stepping in, and no enter_field or field sign", () => {
    const { hub, render, texts, send } = hubWithStates();

    render(AWAY);
    render(gate.position);

    expect(send.mock.calls).toEqual([[action, {}]]);
    expect(hub.scene.start).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeUndefined();
    // the label alone: no field name over a signpost
    expect(texts().map((m) => m.args[2])).toEqual([words]);
  });

  it("should send nothing more while lingering or stepping in again before the answer", () => {
    const { render, send } = hubWithStates();

    render(AWAY);
    render(gate.position);
    render({ x: gate.position.x + 10, y: gate.position.y });
    render(AWAY);
    render(gate.position);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should say a refusal in the server's words, in passing, and let the next step in ask again", () => {
    const { render, send, refuse, said } = hubWithStates();
    render(AWAY);
    render(gate.position);

    refuse(action, "Walk to the gate first.", "not_at_gate");

    expect(said("Walk to the gate first.")).toBe(true);
    expect(said("not_at_gate")).toBe(false);

    render(AWAY);
    render(gate.position);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should ignore a refusal it did not ask for", () => {
    const { refuse, said } = hubWithStates();

    refuse(action, "Walk to the gate first.", "not_at_gate");

    expect(said("Walk to the gate first.")).toBe(false);
  });

  it("should not start the run while the Esc menu is open", () => {
    const { hub, keys, press, render, send } = hubWithStates();
    render(AWAY);
    // the frame Esc is read on eases no body: the stand-in view has nowhere to ease to
    hub.views.clear();
    press(keys.esc);

    render(gate.position);

    // the menu is the UI scene's (FS-TQZ5J §D; merge with main, 2026-11-14)
    expect(menuOver(hub)).toBeDefined();
    expect(send).not.toHaveBeenCalled();
  });

  it("should drop the label and forget an unanswered start on release", () => {
    const { hub, render, label, send } = hubWithStates();
    render(AWAY);
    render(gate.position);

    hub.release("shutdown");
    expect(label()).toHaveLength(0);

    render(AWAY);
    render(gate.position);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

// FS-JKGJF §Change: Every variant in the trial, R26: a party member's press at the trial's gate is
// answered by party entry, so its ready check or one of its refusals ends the gate's wait too
describe("HubScene the room trial's gate, pressed by a party member", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const pressed = () => {
    const stage = hubWithGate(TRIAL_GATE, "Room Trial");
    stage.render(AWAY);
    stage.render(TRIAL_GATE.position);
    return stage;
  };
  const askAgain = ({ render }: ReturnType<typeof pressed>) => {
    render(AWAY);
    render(TRIAL_GATE.position);
  };
  const trialSends = (send: ReturnType<typeof pressed>["send"]) =>
    send.mock.calls.filter(([action]) => action === ActionType.StartDevRoomTrial);

  it.each([
    { name: "the ready check opening", action: "party_ready_check", payload: { check_id: "c1", outcome: "open", expires_in_ms: 30000, members: [] } },
    { name: "a party-entry refusal", action: "party_notice", payload: { code: "too_few" } },
    { name: "a refusal of a member away", action: "party_notice", payload: { code: "not_in_town", names: ["Kaelen"] } },
  ])("should end the wait on $name, and the next step in asks again", ({ action, payload }) => {
    const stage = pressed();

    stage.reply(action, payload);
    askAgain(stage);

    expect(trialSends(stage.send)).toHaveLength(2);
  });

  it("should keep waiting through a party notice that is no answer to an entry", () => {
    const stage = pressed();

    stage.reply("party_notice", { code: "accepted", name: "Mira" });
    askAgain(stage);

    expect(trialSends(stage.send)).toHaveLength(1);
  });
});

describe("HubScene field gates (FS-0XMCP §Requirements 21, 22)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The destination's name hanging over a signpost, while it is up. */
  const marker = (stage: { made: Made[] }) =>
    stage.made.filter(
      (m) => m.kind === "text" && !m.destroyed && /Forlorn Fen|Gentle Meadows/.test(String(m.args[2])),
    );

  it.each([
    { gate: FEN_GATE, name: "The Forlorn Fen" },
    { gate: MEADOWS_GATE, name: "Gentle Meadows" },
  ])("should name $name over its signpost on stepping in, and drop it on stepping out", ({ gate, name }) => {
    const { stage, standAt } = hubOnStage();
    standAt(AWAY);

    standAt(gate.position);
    const shown = marker(stage);
    expect(shown.map((m) => m.args[2])).toEqual([name]);
    // a marker: amber, for a place to walk into, above the light-map
    expect((shown[0].args[3] as { color: string }).color).toBe(toCss(BARROW_HEX.amber));
    expect(shown[0].depth).toBe(MARKER_DEPTH.name);

    standAt({ x: gate.position.x, y: gate.position.y + 10 });
    expect(marker(stage)).toHaveLength(1);

    standAt(AWAY);
    expect(marker(stage)).toHaveLength(0);
  });

  it("should fire the seam once per entry with the gate's field, not while lingering, and not at the Spire", () => {
    const { hub, standAt, atTheDoor } = hubOnStage();
    const onFieldGate = vi.fn();
    hub.onFieldGate = onFieldGate;

    standAt(AWAY);
    standAt(FEN_GATE.position);
    standAt({ x: 50, y: 410 });
    expect(onFieldGate.mock.calls).toEqual([["fen"]]);

    standAt(AWAY);
    standAt(MEADOWS_GATE.position);
    standAt(AWAY);
    standAt(FEN_GATE.position);
    expect(onFieldGate.mock.calls).toEqual([["fen"], ["meadows"], ["fen"]]);

    atTheDoor();
    expect(onFieldGate).toHaveBeenCalledTimes(3);
  });

  it("should send enter_field for the Fen on stepping into its gate, and leave the switch to world_entered (FS-T1V3G §F R36)", () => {
    const { hub, standAt, send } = queuedHubOnStage();

    standAt(AWAY);
    standAt(FEN_GATE.position);

    expect(send.mock.calls).toEqual([[ActionType.EnterField, { field: "forlorn_fen" }]]);
    expect(hub.scene.start).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeUndefined();
  });

  it("should drop the name on release, so a fresh visit starts without it", () => {
    const { hub, stage, standAt } = hubOnStage();
    standAt(AWAY);
    standAt(FEN_GATE.position);

    hub.release("shutdown");

    expect(marker(stage)).toHaveLength(0);
  });
});

describe("HubScene walking into Gentle Meadows (FS-X2F2H §Requirements 9, 11, 57, 60)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Lines the hub said in passing. */
  const said = (stage: { made: Made[] }, text: string) =>
    stage.made.some((m) => m.kind === "text" && m.args[2] === text);

  it("should send enter_field once on stepping into the Meadows gate, and leave the switch to world_entered", () => {
    const { hub, standAt, send } = queuedHubOnStage();

    standAt(AWAY);
    standAt(MEADOWS_GATE.position);

    expect(send.mock.calls).toEqual([[ActionType.EnterField, { field: "gentle_meadows" }]]);
    expect(hub.scene.start).not.toHaveBeenCalled();
  });

  it("should send nothing more while the first is unanswered, however often the gate is crossed", () => {
    const { standAt, send } = queuedHubOnStage();

    standAt(AWAY);
    standAt(MEADOWS_GATE.position);
    standAt(AWAY);
    standAt(MEADOWS_GATE.position);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("should say why in its own words on a refusal, never the code, and let the next step in ask again", () => {
    const { stage, standAt, send, refuse } = queuedHubOnStage();
    standAt(AWAY);
    standAt(MEADOWS_GATE.position);

    refuse(ActionType.EnterField, "Leave the queue first.", "queued");

    expect(said(stage, "The delve is gathering. Leave the queue first.")).toBe(true);
    expect(stage.made.some((m) => m.kind === "text" && m.args[2] === "queued")).toBe(false);

    standAt(AWAY);
    standAt(MEADOWS_GATE.position);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should not walk out while the Esc menu or a dialogue is open, as the Spire's door does not open", () => {
    const { hub, keys, press, standAt, send, talkTo } = queuedHubOnStage();
    standAt(AWAY);
    press(keys.esc);

    standAt(MEADOWS_GATE.position);
    expect(menuOver(hub)).toBeDefined();
    expect(send).not.toHaveBeenCalled();

    press(keys.esc);
    standAt(AWAY);
    talkTo("storekeeper");
    standAt(MEADOWS_GATE.position);
    expect(send).not.toHaveBeenCalled();
  });

  it("should forget an unanswered entry on release, so a fresh visit can walk out", () => {
    const { hub, standAt, send } = queuedHubOnStage();
    standAt(AWAY);
    standAt(MEADOWS_GATE.position);

    hub.release("shutdown");
    hub.listenForQueue();
    standAt(MEADOWS_GATE.position);

    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("HubScene the Elder tells the story (FS-0XMCP §Requirements 24, 25)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const said = (stage: { made: Made[] }) =>
    stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));

  it("should tell up to three passages", () => {
    expect(ELDER_TALE.length).toBeGreaterThan(0);
    expect(ELDER_TALE.length).toBeLessThanOrEqual(3);
    // the last points a newcomer at the door
    expect(ELDER_TALE[ELDER_TALE.length - 1]).toMatch(/door/);
  });

  it("should go on through the passages, the last offering only Farewell", () => {
    const { hub, stage, keys, answer, choice, talkTo } = hubOnStage();
    talkTo("storyteller");

    ELDER_TALE.forEach((passage, i) => {
      expect(said(stage)).toContain(passage);
      const last = i === ELDER_TALE.length - 1;
      expect(choice("farewell")).toBeDefined();
      expect(choice("on") !== undefined).toBe(!last);
      if (!last) choice("on")?.handlers.pointerup();
    });

    answer(keys.e);
    expect(hub.dialogue).toBeUndefined();
  });

  it("should leave the Warden's old function name unanswered: a stranger with a resident's line", () => {
    const { stage, choice, talkTo } = hubOnStage();
    // the server sends storyteller since I-0XMCP-4; the retired alias is gone (R25)
    talkTo("delve");

    expect(said(stage)).not.toContain(ELDER_TALE[0]);
    expect(choice("on")).toBeUndefined();
  });

  it("should go on with E, close on Farewell, and start again from the first passage", () => {
    const { hub, stage, keys, answer, choice, talkTo } = hubOnStage();
    talkTo("storyteller");
    answer(keys.e);
    expect(said(stage)).toContain(ELDER_TALE[1]);

    choice("farewell")?.handlers.pointerup();
    expect(hub.dialogue).toBeUndefined();

    talkTo("storyteller");
    expect(said(stage)).toContain(ELDER_TALE[0]);
    expect(said(stage)).not.toContain(ELDER_TALE[1]);
    expect(said(stage)).toContain("Go on  [E]");
    expect(said(stage)).toContain("Farewell  [Esc]");
  });

  it.each([false, true])("should offer no queue, solo or leave choice when queued is %s", (queued) => {
    const { choice, talkTo, reply, send } = queuedHubOnStage();
    if (queued) reply("queue_status", { current: 1, total: 2 });

    talkTo("storyteller");
    for (let i = 0; i < ELDER_TALE.length; i++) {
      for (const id of ["solo", "queue", "dismiss", "leave"]) expect(choice(id)).toBeUndefined();
      choice("on")?.handlers.pointerup();
    }

    expect(send).not.toHaveBeenCalled();
  });
});

describe("dialogue choices by mouse and by number (reported 2026-10-29)", () => {
  // Phaser hit-tests a container's child with the child's own scroll factor, not the
  // camera-fixed parent's, so once the camera had followed the player a click on a choice
  // landed beside it. The hit area lives outside the dialogue, camera-fixed, and dies with it.
  it("should press a choice through a camera-fixed hit area outside the dialogue", () => {
    const { hub, stage, choice, atTheDoor } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();

    const queue = choice("queue") as Made & { kind: string; scrollFactor?: number };
    expect(queue.kind).toBe("rectangle");
    expect(queue.scrollFactor).toBe(0);
    expect(hub.dialogue).toBeDefined();
    // the card, the UI scene's at the popup band (FS-TQZ5J A2 R32)
    const dialogue = stage.made.find((m) => m.kind === "container" && m.depth === 2000 && !m.destroyed) as Made;
    expect(dialogue.children.map((c) => c.name)).not.toContain("choice-queue");
    expect(stage.made.filter((m) => m.name === "choice-queue" && !m.destroyed)).toHaveLength(1);

    queue.handlers.pointerup();
    expect(send).toHaveBeenCalledWith("find_game", expect.anything());
    // the door waits for the answer (FS-BJNYC R21); its hit areas go down with it when it closes
    expect(queue.destroyed).toBe(false);
    (choice("dismiss") as Made).handlers.pointerup();
    expect(queue.destroyed).toBe(true);
    send.mockRestore();
  });

  it("should press a menu choice the same way", () => {
    const { hub, keys, press, option } = hubOnStage();
    press(keys.esc);
    const back = option("back") as Made & { kind: string; scrollFactor?: number };
    expect(back.kind).toBe("rectangle");
    expect(back.scrollFactor).toBe(0);
    back.handlers.pointerup();
    expect(menuOver(hub)).toBeUndefined();
    expect(back.destroyed).toBe(true);
  });

  // Randoms (once Wait for company) had no key at all: E and Enter meant the first choice, Alone.
  // Now Alone 1, Party 2, Randoms 3 (FS-BJNYC §Change: Plainer door choices, P2).
  it("should answer Alone on 1 and Randoms on 3, with those keys on the labels", () => {
    const { stage, keys, atTheDoor, answer } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();
    const labels = stage.made
      .filter((m) => m.kind === "text" && !m.destroyed)
      .map((m) => String(m.args[2]));
    expect(labels).toContain("Challenge the Spire Alone  [1]");
    expect(labels).toContain("Challenge the Spire with Party  [2]");
    expect(labels).toContain("Challenge the Spire with Randoms [Two Player]  [3]");
    expect(labels).toContain("Not yet  [Esc]");

    answer(keys.three);
    expect(send).toHaveBeenLastCalledWith("find_game", expect.anything());

    atTheDoor();
    answer(keys.one);
    expect(send).toHaveBeenLastCalledWith("start_solo", expect.anything());
    send.mockRestore();
  });

  it("should keep [E] on a dialogue with one choice, and E still means the first", () => {
    const { stage, keys, talkTo, answer, hub } = hubOnStage();
    talkTo("villager");
    const labels = stage.made
      .filter((m) => m.kind === "text" && !m.destroyed)
      .map((m) => String(m.args[2]));
    expect(labels).toContain("Leave  [E]");
    answer(keys.e);
    expect(hub.dialogue).toBeUndefined();
  });
});

// FS-TQZ5J Amendment A2 R29–R31 (I-TQZ5J-7): the town hands its dialogue to the UI scene as plain data
// and acts on the id handed back, as it acted on the choice; the card's keys are the UI scene's while
// it is shown, the town's own E, Enter and 1–3 guarded by its dialogue, so no key answers twice.
describe("the town's dialogue through the UI bridge (FS-TQZ5J A2 R29–R31)", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** What the town last showed through the bridge, as the UI scene hears it. */
  function shownOn(bridge: import("@/ui/uiBridge").UiBridge) {
    const shown: (import("@/ui/uiBridge").ShownDialogue | null)[] = [];
    bridge.onScreen({ dialogue: (d) => void shown.push(d) });
    return shown;
  }

  it("should show the door as data: its speaker, line and options with their register and whether they can be picked, nothing callable", () => {
    const { ui, atTheDoor } = hubOnStage();
    const shown = shownOn(ui().bridge);

    atTheDoor();

    expect(shown).toEqual([
      {
        speaker: { name: "The Spire's door" },
        text: "The Spire's door stands open. Few return whole,\nand fewer return twice.",
        options: [
          { id: "solo", label: "Challenge the Spire Alone", register: "actionable", enabled: true, sound: "confirm" },
          { id: "enter", label: "Challenge the Spire with Party", register: "actionable", enabled: true, sound: "confirm" },
          { id: "queue", label: "Challenge the Spire with Randoms [Two Player]", register: "actionable", enabled: true, sound: "confirm" },
          { id: "dismiss", label: "Not yet", register: "cancel", enabled: true },
        ],
      },
    ]);
    expect(JSON.parse(JSON.stringify(shown))).toEqual(shown);
  });

  it("should answer pickDialogue as the pick did: a staying choice sent once and shown again dimmed", () => {
    const { ui, atTheDoor, hub } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();
    const shown = shownOn(ui().bridge);

    ui().bridge.request({ kind: "pickDialogue", id: "queue" });

    expect(send).toHaveBeenCalledWith(ActionType.Find_Game, expect.anything());
    expect(hub.dialogue).toBeDefined();
    // Alone, Party, Randoms (dimmed while its send is unanswered), Not yet
    expect(shown.at(-1)?.options.map((o) => o.enabled)).toEqual([true, true, false, true]);
  });

  it("should turn the Elder's page on Go on, and close on Farewell", () => {
    const { ui, talkTo, hub } = hubOnStage();
    talkTo("storyteller");
    const shown = shownOn(ui().bridge);

    ui().bridge.request({ kind: "pickDialogue", id: "on" });
    expect(shown.at(-1)?.text).toBe(ELDER_TALE[1]);
    ui().bridge.request({ kind: "pickDialogue", id: "farewell" });

    expect(shown.at(-1)).toBeNull();
    expect(hub.dialogue).toBeUndefined();
  });

  it("should ignore an id not on the card it shows now, and a dimmed one", () => {
    const { ui, atTheDoor, hub } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();
    ui().bridge.request({ kind: "pickDialogue", id: "solo" });
    send.mockClear();

    ui().bridge.request({ kind: "pickDialogue", id: "on" });
    ui().bridge.request({ kind: "pickDialogue", id: "solo" });

    expect(send).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeDefined();
  });

  it("should send Randoms once on 3, the card's key, the town's own handler acting on nothing", () => {
    const { atTheDoor, keys, press } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();
    send.mockClear();

    press(keys.three);

    expect(send.mock.calls.filter((c) => c[0] === ActionType.Find_Game)).toHaveLength(1);
    expect(send.mock.calls.filter((c) => c[0] === ActionType.StartSolo || c[0] === ActionType.PartyEnter)).toEqual([]);
  });

  it("should not talk again on the E that closed a resident's card", () => {
    const { hub, keys, answer, talkTo, ui } = hubOnStage();
    talkTo("villager");
    const shown = shownOn(ui().bridge);

    answer(keys.e);

    expect(hub.dialogue).toBeUndefined();
    expect(shown).toEqual([null]);
  });

  it("should read and drop the town's own E, Enter and numbers while its card is shown", () => {
    const { hub, keys, atTheDoor } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    atTheDoor();
    send.mockClear();

    for (const k of [keys.e, keys.enter, keys.one, keys.two, keys.three]) k.justDown = true;
    hub.offerConversation();

    expect(send).not.toHaveBeenCalled();
    for (const k of [keys.e, keys.enter, keys.one, keys.two, keys.three]) expect(k.justDown).toBe(false);
  });

  it("should take its card down with no sound as the town leaves", () => {
    const { hub, ui, talkTo, choice } = hubOnStage();
    const heard = hearWorld(hub, "hub");
    talkTo("storekeeper");
    const farewell = choice("farewell") as Made;
    heard();

    hub.release("shutdown");

    expect(farewell.destroyed).toBe(true);
    expect(ui().dialogue.isOpen()).toBe(false);
    expect(heard()).toEqual([]);
  });
});

describe("ESC menu by keyboard (reported 2026-10-29)", () => {
  // The menu's choices had no keys at all: ESC opened and closed it, and only a click could
  // pick Change who you are. With the mouse broken too, nothing led to the roster.
  it("should answer Change character on 1, with the number on its label", () => {
    const { hub, keys, press, stage, send, reply } = queuedHubOnStage();
    press(keys.esc);
    const labels = stage.made
      .filter((m) => m.kind === "text" && !m.destroyed)
      .map((m) => String(m.args[2]));
    expect(labels).toContain("Change character  [1]");

    press(keys.one);

    expect(send).toHaveBeenCalledWith("leave_hub", {});
    reply("world_left", {});
    expect(hub.scene.start).toHaveBeenCalledWith("MainMenuScene");
  });

  it("should answer the first choice on Enter", () => {
    const { hub, keys, press, send, reply } = queuedHubOnStage();
    press(keys.esc);
    press(keys.enter);
    expect(send).toHaveBeenCalledWith("leave_hub", {});
    reply("world_left", {});
    expect(hub.scene.start).toHaveBeenCalledWith("MainMenuScene");
  });

  it("should number Leave the queue 2 while queued", () => {
    const { hub, keys, press, stage } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    hub.queued = true;
    press(keys.esc);
    const labels = stage.made
      .filter((m) => m.kind === "text" && !m.destroyed)
      .map((m) => String(m.args[2]));
    expect(labels).toContain("Leave the queue  [2]");
    press(keys.two);
    expect(send).toHaveBeenCalledWith("leave_queue", {});
    send.mockRestore();
  });

  // FS-TQZ5J R18, R21: while the UI scene's menu is open Enter and 1–3 are its; the town reads them
  // and drops them, so a press made under the menu never answers a dialogue opened later
  it("should leave no Enter or number pressed under the menu to answer the next dialogue", () => {
    const { hub, keys, press, talkTo } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    press(keys.esc);
    press(keys.three);
    keys.enter.justDown = true;
    keys.two.justDown = true;
    hub.update(0, 16);
    press(keys.esc);

    talkTo("storyteller");

    expect(hub.dialogue).toBeDefined();
    expect(keys.enter.justDown).toBe(false);
    expect(keys.two.justDown).toBe(false);
    send.mockRestore();
  });

  it("should open no chat on Enter while the menu is open: Enter is its first row's (FS-TQZ5J R18; FS-WJGFJ R27)", () => {
    const { hub, keys, press } = hubOnStage();
    press(keys.esc);

    expect(chatMayOpen(hub)).toBe(false);
  });
});

describe("camera on the player across visits (reported 2026-10-29)", () => {
  // The camera latched on when the player's entity id changed, and the id survived a scene
  // restart while every sprite was rebuilt: back from a run, or re-entering as the same
  // character, the camera sat where it was and the player walked off screen.
  it("should latch onto a new sprite after release, even for the same player", () => {
    const { hub } = hubOnStage();
    const first = { id: "sprite-1" };
    hub.keepCameraOn(first);
    hub.keepCameraOn(first);
    expect(hub.cameras.main.startFollow).toHaveBeenCalledTimes(1);

    hub.release("shutdown");
    const rebuilt = { id: "sprite-2" };
    hub.keepCameraOn(rebuilt);

    expect(hub.cameras.main.startFollow).toHaveBeenCalledTimes(2);
    expect(hub.cameras.main.startFollow).toHaveBeenLastCalledWith(rebuilt);
  });

  it("should forget whose body it followed on release", () => {
    const { hub } = hubOnStage();
    hub.selfEntityID = "me";
    hub.release("shutdown");
    expect(hub.selfEntityID).toBeNull();
  });
});

describe("HubScene the gear and bag overlay (FS-HRH2J §A R4–7, R10; §E R40)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should toggle the overlay on I and on B, staying in the hub", () => {
    const { hub, keys, gear, press } = hubOnStage();

    press(keys.i);
    expect(gear.open).toBe(true);
    press(keys.i);
    expect(gear.open).toBe(false);
    press(keys.b);
    expect(gear.open).toBe(true);
    press(keys.b);
    expect(gear.open).toBe(false);

    expect(hub.scene.start).not.toHaveBeenCalled();
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should keep walking with WASD while the overlay is open (R7)", () => {
    const { hub, keys, press } = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    press(keys.i);

    keys.w.isDown = true;
    hub.update(0, 16);

    expect(send).toHaveBeenLastCalledWith(ActionType.Move, { vx: 0, vy: -1 });
  });

  it("should close the overlay on ESC without opening the menu, and open the menu on the next (R5)", () => {
    const { hub, keys, gear, press } = hubOnStage();
    press(keys.i);

    press(keys.esc);
    expect(gear.open).toBe(false);
    expect(menuOver(hub)).toBeUndefined();

    press(keys.esc);
    expect(menuOver(hub)).toBeDefined();
  });

  it("should close a dialogue before the overlay on ESC (R5)", () => {
    const { hub, keys, gear, press, atTheDoor } = hubOnStage();
    press(keys.i);
    // walking into the Spire's gate with the overlay open raises the door's panel over it
    atTheDoor();
    expect(hub.dialogue).toBeDefined();

    press(keys.esc);
    expect(hub.dialogue).toBeUndefined();
    expect(gear.open).toBe(true);

    press(keys.esc);
    expect(gear.open).toBe(false);
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should do nothing on I or B while the ESC menu or a dialogue is open (R6)", () => {
    const { hub, keys, gear, press, talkTo } = hubOnStage();
    press(keys.esc);
    press(keys.i);
    press(keys.b);
    expect(gear.toggle).not.toHaveBeenCalled();

    press(keys.esc);
    talkTo("storekeeper");
    expect(hub.dialogue).toBeDefined();
    // the views talkTo stands up are too bare to ease each frame
    hub.views = new Map();
    hub.npcs = new Map();
    press(keys.i);
    press(keys.b);
    expect(gear.toggle).not.toHaveBeenCalled();
    // and the press is spent, not left to open the overlay once the dialogue closes
    press(keys.esc);
    hub.update(0, 16);
    expect(gear.open).toBe(false);
  });

  // FS-HRH2J § Change: Character and inventory apart (C2, C3, C7, C9). I-3EBCA-4.
  it("should toggle the character panel alone on C, staying in the hub (§ Change C2)", () => {
    const { hub, keys, gear, press } = hubOnStage();
    press(keys.c);
    expect(gear.toggleCharacter).toHaveBeenCalledTimes(1);
    expect(gear.toggle).not.toHaveBeenCalled();
    expect(gear.character).toBe(true);
    press(keys.i);
    expect(gear.open).toBe(true);
    expect(gear.character).toBe(true);
    press(keys.c);
    expect(gear.character).toBe(false);
    expect(gear.open).toBe(true);
    expect(hub.scene.start).not.toHaveBeenCalled();
  });

  it("should do nothing on C while the ESC menu or a dialogue is open, the press spent (§ Change C2)", () => {
    const { hub, keys, gear, press, talkTo } = hubOnStage();
    press(keys.esc);
    press(keys.c);
    expect(gear.toggleCharacter).not.toHaveBeenCalled();
    press(keys.esc);
    talkTo("storekeeper");
    hub.views = new Map();
    hub.npcs = new Map();
    press(keys.c);
    expect(gear.toggleCharacter).not.toHaveBeenCalled();
    press(keys.esc);
    hub.update(0, 16);
    expect(gear.character).toBe(false);
  });

  it("should close both panels on one ESC without opening the menu (§ Change C3)", () => {
    const { hub, keys, gear, press } = hubOnStage();
    press(keys.c);
    press(keys.i);
    press(keys.esc);
    expect(gear.isOpen()).toBe(false);
    expect(menuOver(hub)).toBeUndefined();
  });

  it("should reach for the NPC beside the player on E while only the character panel is open (§ Change C7)", () => {
    const { hub, keys, gear, press, answer } = hubOnStage();
    press(keys.c);
    gear.equipKey.mockImplementation(() => false);
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    hub.npcs = new Map([
      [
        "keeper",
        {
          state: { entity_id: "keeper", name: "Keeper", function: "storyteller", position: { x: 10, y: 0 } },
          pos: { x: 10, y: 0 },
        },
      ],
    ]);
    answer(keys.e);
    expect(hub.dialogue).toBeDefined();
  });

  it("should give E to the overlay while it is open, reaching for no one beside the player (R10)", () => {
    const { hub, keys, gear, press, answer } = hubOnStage();
    press(keys.i);
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    hub.npcs = new Map([
      [
        "keeper",
        {
          state: { entity_id: "keeper", name: "Keeper", function: "storyteller", position: { x: 10, y: 0 } },
          pos: { x: 10, y: 0 },
        },
      ],
    ]);

    answer(keys.e);
    expect(gear.equipKey).toHaveBeenCalledTimes(1);
    expect(hub.dialogue).toBeUndefined();

    gear.open = false;
    answer(keys.e);
    expect(hub.dialogue).toBeDefined();
  });

  it("should hand the player's hub state and level to the stats panel on every state (R24)", () => {
    const { hub, gear } = hubOnStage();
    Object.assign(hub, {
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
    });
    const me = { entity_id: "me", username: "Ignis", class: "mage", level: 3, position: AWAY };

    hub.renderState({ world_type: "hub", current_player: me, other_players: [], walls: [], gates: [] });

    expect(gear.updateCharacter).toHaveBeenCalledWith(me);
    expect(gear.setCharacterLevel).toHaveBeenCalledWith(3);
  });

});

describe("HubScene the party popups under the letter panel (FS-1GZGD R40; FS-R82NV R32, FS-BJNYC R23)", () => {
  // the popups are the UI scene's, which reads the town's rule in its report (FS-TQZ5J § Change: Phase 2:
  // the party, R38): blockers().popups, the whole of it, the menu included; the town keeps no chat floor
  it("should hide the invite prompt and the ready check under the letter panel, as under the gear overlay and the menu", () => {
    const { hub, keys, gear, press } = hubOnStage();
    let letters = false;
    hub.mailbox = { isOpen: () => letters, close: vi.fn() };
    const side = (hub.worldSide as () => import("@/ui/uiBridge").WorldSide)();
    const covered = () => side.blockers().popups;

    expect(covered()).toBe(false);
    letters = true;
    expect(covered()).toBe(true);
    letters = false;
    gear.open = true;
    expect(covered()).toBe(true);
    gear.open = false;
    press(keys.esc);
    expect(menuOver(hub)).toBeDefined();
    expect(covered()).toBe(true);
  });
});

describe("HubScene the stash chest's E (FS-VPD8Y R34, R43–44)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const CHEST_AT = HUB_STASH_CHEST.at;
  const QM_AT = { x: 1280, y: 270 };
  /** The Quartermaster's store as the scene's roofs hold it (hub_map.go's rect, walls included). */
  const golden = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Quartermaster's store")!;
  const STORE = { id: "store", x: golden.x, y: golden.y, width: golden.w, height: golden.h };
  /** The town's houses known to the scene, as once its walls are drawn. */
  const walled = (hub: Record<string, unknown>) => {
    hub.roofs = [{ house: STORE, baked: false, parts: [] }];
  };

  /** The player at `me`, the Quartermaster at his spot (or `qm`), and E pressed. */
  function pressAtTheChest(me: { x: number; y: number }, qm: { x: number; y: number } | null = QM_AT) {
    const stage = atTheChest(me, qm);
    stage.answer(stage.keys.e);
    return stage;
  }

  /** The player at `me`, the Quartermaster at his spot (or `qm`), nothing pressed yet. */
  function atTheChest(me: { x: number; y: number }, qm: { x: number; y: number } | null = QM_AT) {
    const stage = hubOnStage();
    const { hub } = stage;
    walled(hub);
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: me }]]);
    hub.npcs = new Map(
      qm
        ? [
            [
              "qm",
              {
                state: { entity_id: "qm", name: "Quartermaster", function: "storekeeper", position: qm },
                pos: qm,
              },
            ],
          ]
        : [],
    );
    return stage;
  }

  it("should open the overlay in stash mode on E within talk range of the chest", () => {
    const { gear, hub } = pressAtTheChest({ x: CHEST_AT.x + 30, y: CHEST_AT.y }, null);
    expect(gear.openStash).toHaveBeenCalledTimes(1);
    expect(gear.stashOpen()).toBe(true);
    expect(hub.dialogue).toBeUndefined();
  });

  // the review of phase 3 (LOW-1): one E at the chest acts once. Phaser steps the scene list from the
  // top (SceneManager.update loops it in reverse) and the UI scene stands after the town in it
  // (PhaserGame.test pins the order), so the UI scene reads the E first, the inventory still shut,
  // and takes it for no equip; the town's own E then opens the stash, and no later frame reads it
  it("should act once on one E at the chest: the stash opens, and no equip is taken from it in that frame or the next", () => {
    const { gear, ui } = pressAtTheChest({ x: CHEST_AT.x + 30, y: CHEST_AT.y }, null);
    ui().frame();
    expect(gear.openStash).toHaveBeenCalledTimes(1);
    expect(gear.equipKey.mock.results.map((r) => r.value)).toEqual([false]);
  });

  it("should open the stash on E just inside the store's west wall (FS-B0H2D R14)", () => {
    const me = { x: STORE.x + 20 + 12, y: CHEST_AT.y };
    const { gear } = pressAtTheChest(me, null);
    expect(gear.openStash).toHaveBeenCalledTimes(1);
  });

  it("should offer nothing on E from the road west of the store, though the chest is in range (FS-B0H2D R14)", () => {
    const me = { x: STORE.x - 15, y: CHEST_AT.y };
    // within talk range of the chest, the store's west wall between
    expect(Math.hypot(me.x - CHEST_AT.x, me.y - CHEST_AT.y)).toBeLessThanOrEqual(80);
    const { gear, hub } = pressAtTheChest(me, null);
    expect(gear.openStash).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeUndefined();
  });

  it("should offer nothing on E before the town's walls are drawn", () => {
    const stage = hubOnStage();
    const { hub, keys, gear, answer } = stage;
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { ...CHEST_AT } }]]);
    hub.npcs = new Map();
    answer(keys.e);
    expect(gear.openStash).not.toHaveBeenCalled();
  });

  it("should open nothing on E out of the chest's range", () => {
    const { gear, hub } = pressAtTheChest({ x: CHEST_AT.x + 81, y: CHEST_AT.y }, null);
    expect(gear.openStash).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeUndefined();
  });

  it("should give E to the Quartermaster when he is nearer than the chest", () => {
    const me = { x: QM_AT.x - 30, y: QM_AT.y };
    // in range of both, nearer him
    expect(Math.hypot(me.x - CHEST_AT.x, me.y - CHEST_AT.y)).toBeLessThanOrEqual(80);
    const { gear, hub } = pressAtTheChest(me);
    expect(gear.openStash).not.toHaveBeenCalled();
    expect(hub.dialogue).toBeDefined();
  });

  it("should give E to the chest when it is nearer than the Quartermaster", () => {
    const me = { x: CHEST_AT.x + 40, y: CHEST_AT.y };
    expect(Math.hypot(me.x - QM_AT.x, me.y - QM_AT.y)).toBeLessThanOrEqual(80);
    const { gear, hub } = pressAtTheChest(me);
    expect(gear.openStash).toHaveBeenCalledTimes(1);
    expect(hub.dialogue).toBeUndefined();
  });

  it("should leave E to the open overlay, opening no stash over it (FS-HRH2J R10)", () => {
    const stage = hubOnStage();
    const { hub, keys, gear, press, answer } = stage;
    walled(hub);
    press(keys.i);
    hub.selfEntityID = "me";
    hub.views = new Map([["me", { pos: { ...CHEST_AT } }]]);
    hub.npcs = new Map();
    answer(keys.e);
    expect(gear.equipKey).toHaveBeenCalledTimes(1);
    expect(gear.openStash).not.toHaveBeenCalled();
  });

  it("should not open the stash while the ESC menu or a dialogue is open (FS-HRH2J R6)", () => {
    const stage = hubOnStage();
    const { hub, keys, gear, press, answer, talkTo } = stage;
    walled(hub);
    const atTheChest = () => {
      hub.selfEntityID = "me";
      hub.views = new Map([["me", { pos: { ...CHEST_AT } }]]);
      hub.npcs = new Map();
    };
    press(keys.esc);
    atTheChest();
    answer(keys.e);
    expect(gear.openStash).not.toHaveBeenCalled();
    // the views above are too bare to ease each frame
    hub.views = new Map();
    press(keys.esc);
    expect(menuOver(hub)).toBeUndefined();

    talkTo("storekeeper");
    expect(hub.dialogue).toBeDefined();
    atTheChest();
    answer(keys.e);
    expect(gear.openStash).not.toHaveBeenCalled();
  });

  it("should end stash mode with the overlay's keys, the next I opening the plain overlay (R37)", () => {
    const { hub, gear, keys, press } = pressAtTheChest({ ...CHEST_AT }, null);
    // the views above are too bare to ease each frame
    hub.views = new Map();
    expect(gear.stashOpen()).toBe(true);
    press(keys.esc);
    expect(gear.open).toBe(false);
    press(keys.i);
    expect(gear.open).toBe(true);
    expect(gear.stashOpen()).toBe(false);
  });

  // FS-VPD8Y § Change: Opening the stash holds the player still, R45–R51 (owner, Nick: 「開村莊的倉庫期間
  // 改成不能移動」): stash mode owns the movement keys as an NPC's card does; the plain overlay does not.
  // I-VPD8Y-7.
  describe("the open stash holds the player still (§ Change: Opening the stash holds the player still, R45–R51)", () => {
    /** The player beside the chest, each frame the town's whole `update`, and every `move` it sends. */
    function besideTheChest() {
      const stage = atTheChest({ x: CHEST_AT.x + 30, y: CHEST_AT.y }, null);
      const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const frame = bareFrames(stage.hub);
      const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
      /** E at the chest: the overlay opens in stash mode. */
      const openStash = () => {
        stage.answer(stage.keys.e);
        expect(stage.gear.stashOpen()).toBe(true);
      };
      /** Walking north: W held, its move sent. */
      const striding = () => {
        stage.keys.w.isDown = true;
        frame();
        expect(moves().at(-1)).toEqual({ vx: 0, vy: -1 });
      };
      return { ...stage, frame, moves, openStash, striding };
    }

    it("should send one stop as the stash opens over a stride, and no move while it is open (R45, R47)", () => {
      const t = besideTheChest();
      t.striding();

      t.openStash();
      t.frame();
      expect(t.moves()).toEqual([
        { vx: 0, vy: -1 },
        { vx: 0, vy: 0 },
      ]);

      // pressed, released and pressed again, each of WASD and the arrows, a frame each
      const movementKeys = [
        t.keys.w,
        t.keys.a,
        t.hub.wasd.down,
        t.keys.d,
        t.hub.cursors.up,
        t.hub.cursors.down,
        t.keys.left,
        t.keys.right,
      ];
      for (const k of movementKeys) {
        k.isDown = true;
        t.frame();
        k.isDown = false;
        t.frame();
        k.isDown = true;
        t.frame();
      }
      expect(t.moves()).toHaveLength(2);
      expect(t.gear.stashOpen()).toBe(true);
    });

    it("should send no stop for a still player opening the stash, nor any move while it is open (R47)", () => {
      const t = besideTheChest();
      // the visit's first frame says the body stands still
      t.frame();
      expect(t.moves()).toEqual([{ vx: 0, vy: 0 }]);

      t.openStash();
      t.frame();
      t.keys.w.isDown = true;
      t.frame();
      expect(t.moves()).toEqual([{ vx: 0, vy: 0 }]);
    });

    // Q closes the overlay only in a field and the run (FS-HRH2J R4; the UI scene's EVENT_GEAR_KEYS skip
    // the hub), so the town's ways out are Esc, I, B and either panel's × (R48)
    it.each([
      ["Esc", (t: ReturnType<typeof besideTheChest>) => t.press(t.keys.esc)],
      ["I", (t: ReturnType<typeof besideTheChest>) => t.press(t.keys.i)],
      ["B", (t: ReturnType<typeof besideTheChest>) => t.press(t.keys.b)],
      // the overlay's own ×, its change reported to the town as the UI scene's act reports it
      ["a panel's ×", (t: ReturnType<typeof besideTheChest>) => void (t.gear.open = false)],
    ])("should walk on with W still held as the stash closes by %s (R48, R49)", (_way, close) => {
      const t = besideTheChest();
      t.striding();
      t.openStash();
      t.frame();
      expect(t.moves().at(-1)).toEqual({ vx: 0, vy: 0 });

      close(t);
      expect(t.gear.stashOpen()).toBe(false);
      expect(t.gear.open).toBe(false);
      t.frame();
      t.frame();
      // the stride, its one stop, and the walk on: once, with no fresh press
      expect(t.moves()).toEqual([
        { vx: 0, vy: -1 },
        { vx: 0, vy: 0 },
        { vx: 0, vy: -1 },
      ]);
    });

    // the Menu icon opens the menu with the overlay shut as it opens (FS-3EBCA R17): the menu's hold
    // takes over in the same frame (Edge States: the Menu icon with the stash open)
    it("should send no move as the Menu icon swaps the stash for the menu, and walk on with W held as the menu closes", () => {
      const t = besideTheChest();
      cornerRowOn(t.hub, "hub");
      const f = cornerIconFrame("menu", viewport);
      const pressMenuIcon = () =>
        t.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!.handlers.pointerdown();
      t.striding();
      t.openStash();
      t.frame();
      expect(t.moves()).toEqual([
        { vx: 0, vy: -1 },
        { vx: 0, vy: 0 },
      ]);

      pressMenuIcon();
      expect(menuOver(t.hub)).toBeDefined();
      expect(t.gear.stashOpen()).toBe(false);
      t.frame();
      t.frame();
      expect(t.moves()).toEqual([
        { vx: 0, vy: -1 },
        { vx: 0, vy: 0 },
      ]);

      pressMenuIcon();
      expect(menuOver(t.hub)).toBeUndefined();
      t.frame();
      expect(t.moves()).toEqual([
        { vx: 0, vy: -1 },
        { vx: 0, vy: 0 },
        { vx: 0, vy: -1 },
      ]);
    });

    it("should keep walking under the plain overlay, sending no stop (R46; FS-HRH2J R7)", () => {
      const t = besideTheChest();
      t.striding();

      t.press(t.keys.i);
      expect(t.gear.open).toBe(true);
      expect(t.gear.stashOpen()).toBe(false);
      t.frame();
      expect(t.moves()).toEqual([{ vx: 0, vy: -1 }]);

      t.keys.d.isDown = true;
      t.frame();
      expect(t.moves().at(-1)).toEqual({ vx: 1, vy: -1 });
    });
  });
});

const { readFileSync } = await import("node:fs");
const { ArtLibrary } = await import("@/render/art/library");
const world = await import("@/render/world");
const { BLACKOUT } = world;
const iso = await import("@/render/iso");
const { BlackoutMask } = await import("@/render/world/blackoutMask");
type MaskLook = import("@/render/world/blackoutMask").MaskLook;

describe("HubScene the town buildings' interiors (FS-B0H2D R19–R22, R25)", () => {
  const { WALL_HEIGHT } = iso;

  const quiet = { warn: () => {} };
  const BAKED = new ArtLibrary(
    JSON.parse(readFileSync(new URL("../../public/art/manifest.json", import.meta.url), "utf8")),
    quiet,
  );
  const BARE = ArtLibrary.empty(quiet);

  /**
   * The town as hub_map.go walls it (FS-B0H2D R1–R3, R9, R12; FS-R4MYX R2, R6), from its golden:
   * the Inn, the store, the smithy, the chapel, the Inn's partition across it and every furnishing.
   */
  const IDS = ["inn", "store", "smithy", "chapel"];
  type Rect5 = [string, number, number, number, number];
  const BUILDINGS: Rect5[] = HUB_TOWN_GOLDEN.buildings.map((b, i) => [IDS[i], b.x, b.y, b.w, b.h]);
  const PARTITIONS: Rect5[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
    b.partitions.map((p): Rect5 => [IDS[i], p.x, p.y, p.w, p.h]),
  );
  const FURNISHINGS: Rect5[] = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
    b.furnishings.map((f): Rect5 => [IDS[i], f.x, f.y, f.w, f.h]),
  );
  const wall = (id: string, house: string, x: number, y: number, width: number, height: number) => ({
    entity_id: id,
    house_id: house,
    position: { x, y },
    width,
    height,
  });
  /** townOutline's walls by door face: the face's two segments last. */
  const SIDES = { south: ["n", "w", "e", "sw", "se"], east: ["n", "w", "s", "en", "es"] };
  const BUILDING_WALLS = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
    townOutline(b).map(([x, y, w, h], k) => wall(`${IDS[i]}-${SIDES[b.doorFace][k]}`, IDS[i], x, y, w, h)),
  );
  const PARTITION_WALLS = PARTITIONS.map(([house, x, y, w, h], i) => wall(`p${i}`, house, x, y, w, h));
  const FURNISHING_WALLS = FURNISHINGS.map(([house, x, y, w, h], i) => wall(`f${i}`, house, x, y, w, h));
  /** The bell tower's one wall, under a house id of its own (hub_map.go addHubSolid; FS-R4MYX T6). */
  const TOWER: Rect5 = (({ x, y, w, h }) => ["bell-tower", x, y, w, h] as Rect5)(HUB_TOWN_GOLDEN.bellTower);
  const TOWER_WALL = wall("bell-tower-wall", TOWER[0], TOWER[1], TOWER[2], TOWER[3], TOWER[4]);
  const TOWN = [...BUILDING_WALLS, ...PARTITION_WALLS, ...FURNISHING_WALLS, TOWER_WALL];

  /** In the Inn's taproom, on the open floor before the bar. */
  const IN_INN = { x: 690, y: 370 };
  /** In the Inn's great hall, through the partition's door. */
  const IN_GREAT_HALL = { x: 460, y: 300 };
  /** In the Inn's door gap, in its south wall: inside, by the inclusive inside test (§A.2). */
  const IN_INN_DOORWAY = { x: 550, y: 480 };
  const IN_STORE = { x: 1280, y: 330 };
  const IN_SMITHY = { x: 1630, y: 230 };
  const OUTDOORS = { x: 1000, y: 800 };
  const ON_THE_STREET = { x: 900, y: 600 };

  interface InteriorHub {
    art: unknown;
    lightMap?: { add: ReturnType<typeof vi.fn> };
    selfEntityID: string | null;
    views: Map<string, unknown>;
    npcs: Map<
      string,
      { sprite: Made; name: Made; sigil?: Made; facing: string; pos: { x: number; y: number }; anim: { sheet: string } }
    >;
    interiors: { house: { id: string }; parts: Made[]; lights: { source: { intensity: number } }[] }[];
    renderStructures(walls: unknown[]): void;
    renderNPCs(npcs: unknown[]): void;
    updateBuildings(): void;
    hideWhoIsElsewhere(): void;
  }

  /** The town drawn on the recording stage, with `art`, and the player standing at `at`. */
  function town(art: InstanceType<typeof ArtLibrary>, renderer?: { type: number }) {
    vi.mocked(world.addWalls).mockClear();
    vi.mocked(world.addBuildings).mockClear();
    vi.mocked(world.addProp).mockClear();
    vi.mocked(iso.addUprightBlock).mockClear();
    const { hub: raw, stage } = hubOnStage();
    const hub = raw as unknown as InteriorHub;
    if (renderer) {
      // a WebGL hub: the blackout masks with the house's own px (its drawing is stubbed by the test)
      const scene = hub as unknown as Record<string, unknown>;
      scene.renderer = renderer;
      scene.make = stage.add;
    }
    hub.art = art;
    hub.lightMap = { add: vi.fn() };
    // the placeholder villagers' textures, as though already made
    (hub as unknown as Record<string, unknown>).textures = { exists: () => true, get: (key: string) => ({ key }) };
    hub.renderStructures(TOWN);
    const npc = (entity: string, name: string, fn: string, at: { x: number; y: number }) => ({
      entity_id: entity,
      name,
      function: fn,
      appearance: "rust_trousers",
      position: at,
    });
    hub.renderNPCs([
      npc("drover", "Drover", "", { x: 418, y: 223 }),
      npc("smith", "Smith", "", { x: 1630, y: 175 }),
      npc("qm", "Quartermaster", "storekeeper", { x: 1280, y: 270 }),
      npc("cottar", "Cottar", "", { x: 600, y: 600 }),
      // a fixed resident with a function, before the chapel's dais (hub_map.go; FS-8RZ51 § Change: A reset at the Confessor, U30)
      { ...npc("confessor", "Confessor", "confessor", { x: 465, y: 1520 }), appearance: "confessor" },
    ]);
    const add = stage.add as Record<string, (...args: unknown[]) => Made>;
    const player = (pos: { x: number; y: number }) => ({
      pos,
      sprite: add.container(0, 0, []),
      name: add.text(0, 0, ""),
      // no title held: its line is NameplateTitle's to show
      title: { setVisible: vi.fn(), stand: vi.fn(), show: vi.fn(), destroy: vi.fn() },
      legs: add.graphics(),
    });
    const self = player({ ...OUTDOORS });
    const rival = player({ ...IN_INN });
    // a teammate out on the street: the hide rule knows no party (FS-9PN7X §C.4)
    const mate = player({ ...ON_THE_STREET });
    hub.selfEntityID = "me";
    hub.views = new Map<string, unknown>([
      ["me", self],
      ["rival", rival],
      ["mate", mate],
    ]);
    /** Puts the player at `at` and runs the frame's roof and indoor tests. */
    const standIn = (at: { x: number; y: number }) => {
      self.pos.x = at.x;
      self.pos.y = at.y;
      hub.updateBuildings();
      hub.hideWhoIsElsewhere();
    };
    const room = (id: string) => hub.interiors.find((r) => r.house.id === id)!;
    standIn(OUTDOORS);
    return { hub, stage, self, rival, mate, standIn, room };
  }

  const sameRect = (args: unknown[], [, x, y, w, h]: [string, number, number, number, number]) =>
    args[1] === x && args[2] === y && args[3] === w && args[4] === h;

  it("should hand the buildings the building walls only, never a furnishing or the partition, with a door for each gap", () => {
    town(BAKED);
    const calls = vi.mocked(world.addBuildings).mock.calls;
    const drawn = calls.flatMap((call) => call[2] as readonly { entity_id: string }[]);
    expect(drawn.map((w) => w.entity_id).sort()).toEqual(BUILDING_WALLS.map((w) => w.entity_id).sort());
    // the hub has no DoorState: a town door gap holds a drawn door, shut outside, open inside (§B.5)
    for (const call of calls) expect(call[4]).toMatchObject({ doors: world.doorGaps });
  });

  it("should build each house's walls in the sheets its look names: the Inn's with no torch or lit window, the chapel's in its own unlit capless material, every other house's in plain timber", () => {
    const { hub } = town(BAKED);
    const calls = vi.mocked(world.addBuildings).mock.calls;
    const callFor = (id: string) => calls.find((call) => (call[2] as readonly { house_id?: string }[]).some((w) => w.house_id === id))!;
    const innCall = callFor("inn");
    const sheets = (innCall[4] as { sheets?: { lit?: string[]; back: [number, string][] } }).sheets!;
    expect(sheets.lit).toEqual([]);
    expect(sheets.back.map(([, kind]) => kind)).not.toEqual(expect.arrayContaining(["torch"]));
    expect((innCall[2] as readonly { house_id?: string }[]).every((w) => w.house_id === "inn")).toBe(true);
    // the chapel's walls alone, in its own material: no light, no stone cap (FS-R4MYX R23, R42)
    const chapelCall = callFor("chapel");
    expect((chapelCall[2] as readonly { house_id?: string }[]).every((w) => w.house_id === "chapel")).toBe(true);
    const chapel = (chapelCall[4] as { sheets: import("@/render/world/walls").WallSheets }).sheets;
    expect(chapel.prefix).toBe(walls_.CHAPEL_WALLS.prefix);
    expect(chapel.lit).toEqual([]);
    expect(chapel.cap).toBeUndefined();
    for (const call of calls.filter((c) => c !== innCall && c !== chapelCall)) {
      expect((call[4] as { sheets?: unknown }).sheets).toBe(walls_.TIMBER_WALLS);
      expect((call[2] as readonly { house_id?: string }[]).some((w) => w.house_id === "inn" || w.house_id === "chapel")).toBe(false);
    }
    const lights = (hub as unknown as { buildingLights: { house: { id: string } }[] }).buildingLights;
    expect(lights.filter((l) => l.house.id === "inn" || l.house.id === "chapel")).toEqual([]);
  });

  it("should draw the Inn's partition as low interior masonry inside the room, hidden with it under the roof", () => {
    const { room, standIn } = town(BAKED);
    const [call] = vi.mocked(world.addWalls).mock.calls.filter((c) => (c[2] as readonly { house_id?: string }[]).some((w) => w.house_id === "inn"));
    expect(call).toBeDefined();
    const walls = call[2] as { entity_id: string; position: { x: number; y: number }; width: number; height: number }[];
    // each segment trimmed to the inner faces of the north and south walls, the door gap between
    expect(walls.map((w) => [w.entity_id, w.position.x, w.position.y, w.width, w.height])).toEqual([
      ["p0", 505, 70, 20, 160],
      ["p1", 505, 310, 20, 160],
    ]);
    expect(call[4]).toBe(walls_.MASONRY_WALLS);
    expect(call[5]).toBe(walls_.INTERIOR_PARTITION);
    // drawn no other way: never as a furnishing's block, never as a building wall
    const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
    expect(blocks.filter((c) => PARTITIONS.some((p) => sameRect(c, p)))).toHaveLength(0);
    standIn(IN_GREAT_HALL);
    expect(room("inn").parts.every((p) => p.visible)).toBe(true);
  });

  it("should floor the Inn in planks once its sheet is baked, and every other house in flagstone", () => {
    const floorOf = (art: InstanceType<typeof ArtLibrary>, house: { id: string; x: number; y: number; width: number; height: number }) => {
      const { hub } = hubOnStage();
      (hub as unknown as { art: unknown }).art = art;
      return (hub as unknown as { townGround(): import("@/render/world/ground").GroundLook }).townGround().floorFor?.(house);
    };
    const [, x, y, w, h] = BUILDINGS[0];
    const inn = { id: "inn", x, y, width: w, height: h };
    const [, sx, sy, sw, sh] = BUILDINGS[1];
    const store = { id: "store", x: sx, y: sy, width: sw, height: sh };
    expect(floorOf(BAKED, inn)).toBe(BAKED.has("ground_plank_floor") ? "ground_plank_floor" : undefined);
    expect(floorOf(BAKED, store)).toBeUndefined();
    // without the sheet the Inn keeps the flagstone, never bare ground
    expect(floorOf(BARE, inn)).toBeUndefined();
  });

  it("should draw the Inn's partition as a low stone placeholder without art, never a wall-high block", () => {
    town(BARE);
    const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
    const inside: [string, number, number, number, number][] = [
      ["inn", 505, 70, 20, 160],
      ["inn", 505, 310, 20, 160],
    ];
    for (const r of inside) {
      const mine = blocks.filter((c) => sameRect(c, r));
      expect(mine, `${r}`).toHaveLength(1);
      expect(mine[0][5]).toBe(world.PLACEHOLDER_STONE);
      expect(mine[0][6]).toBeLessThan(WALL_HEIGHT);
    }
  });

  it("should stand each furnishing's prop on the centre of its rect", () => {
    town(BAKED);
    const props = vi.mocked(world.addProp).mock.calls.map(([, , sheet, at, q]) => ({ sheet, at, animation: q?.animation }));
    expect(props).toEqual(
      expect.arrayContaining([
        { sheet: "counter", at: { x: 727.5, y: 260 }, animation: "y" },
        { sheet: "inn_table", at: { x: 615, y: 150 }, animation: "narrow" },
        { sheet: "inn_table", at: { x: 622.5, y: 320 }, animation: "wide" },
        { sheet: "forge", at: { x: 1630, y: 137.5 }, animation: undefined },
      ]),
    );
    expect(props.map((p) => p.sheet)).toEqual(expect.arrayContaining(["stool", "shelf", "anvil"]));
  });

  it("should stand the great hall's long table and hearth as their props, or low placeholders until baked", () => {
    town(BAKED);
    const props = vi.mocked(world.addProp).mock.calls.map(([, , sheet, at, q]) => ({ sheet, at, animation: q?.animation }));
    const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
    const cases: [string, Rect5, { x: number; y: number }, string | undefined][] = [
      ["long_table", ["inn", 352, 175, 50, 240], { x: 377, y: 295 }, "y"],
      ["hall_hearth", ["inn", 300, 70, 144, 48], { x: 372, y: 94 }, undefined],
    ];
    for (const [sheet, rect, at, animation] of cases) {
      if (BAKED.has(sheet)) expect(props).toContainEqual({ sheet, at, animation });
      else {
        const mine = blocks.filter((c) => sameRect(c, rect));
        expect(mine, sheet).toHaveLength(1);
        expect(mine[0][6]).toBeLessThan(WALL_HEIGHT);
      }
    }
  });

  it("should draw a low placeholder block on a furnishing the mirror does not know", () => {
    vi.mocked(iso.addUprightBlock).mockClear();
    const { hub } = hubOnStage() as unknown as { hub: InteriorHub };
    hub.art = BAKED;
    hub.renderStructures([...TOWN, wall("odd", "inn", 520, 350, 30, 20)]);
    const calls = vi.mocked(iso.addUprightBlock).mock.calls;
    expect(calls.filter((c) => sameRect(c, ["inn", 520, 350, 30, 20]))).toHaveLength(1);
    expect(calls.find((c) => sameRect(c, ["inn", 520, 350, 30, 20]))?.[6]).toBeLessThan(WALL_HEIGHT);
  });

  it("should draw every furnishing as a low placeholder block, never a wall, without art", () => {
    town(BARE);
    const calls = vi.mocked(iso.addUprightBlock).mock.calls;
    for (const f of FURNISHINGS) {
      const mine = calls.filter((c) => sameRect(c, f));
      expect(mine, `${f}`).toHaveLength(1);
      expect(mine[0][6]).toBeLessThan(WALL_HEIGHT);
    }
    // a building still closes: each wall a full-height placeholder block (FS-9PN7X §B.7)
    for (const w of BUILDING_WALLS)
      expect(calls.some((c) => sameRect(c, ["", w.position.x, w.position.y, w.width, w.height]) && c[6] === WALL_HEIGHT)).toBe(true);
  });

  describe("the bell tower's wall (FS-R4MYX §Change: the chapel moves to the far left, T10)", () => {
    interface TowerHub {
      roofs: { house: { id: string } }[];
      looseWalls: unknown[];
      playerBuilding?: { id: string };
    }
    const HOUSE_IDS = ["chapel", "inn", "smithy", "store"];
    const wallsHanded = (calls: unknown[][]) => calls.flatMap((c) => c[2] as { entity_id: string }[]).map((w) => w.entity_id);

    it.each([
      ["with the town's art", BAKED],
      ["without art", BARE],
    ])("should make no house of it %s: no roof, floor, interior or inside test, and no loose wall pieces", (_, art) => {
      const paint = vi.spyOn(world.GroundLayer.prototype, "paint");
      const { hub, standIn } = town(art);
      const tower = hub as unknown as TowerHub;
      expect(tower.roofs.map((r) => r.house.id).sort()).toEqual(HOUSE_IDS);
      expect(hub.interiors.map((r) => r.house.id).sort()).toEqual(HOUSE_IDS);
      expect(tower.looseWalls).toEqual([]);
      // its wall is handed to neither the buildings' walls nor the loose walls
      expect(wallsHanded(vi.mocked(world.addBuildings).mock.calls)).not.toContain(TOWER_WALL.entity_id);
      expect(wallsHanded(vi.mocked(world.addWalls).mock.calls)).not.toContain(TOWER_WALL.entity_id);
      // nobody stands "in" it: a point of its footprint is in no building
      standIn({ x: TOWER[1] + TOWER[3] / 2, y: TOWER[2] + TOWER[4] / 2 });
      expect(tower.playerBuilding).toBeUndefined();
      for (const [houses] of paint.mock.calls) expect((houses as readonly { id: string }[]).map((h) => h.id)).not.toContain(TOWER[0]);
      paint.mockRestore();
    });

    /** The tower's baked prop as the scene drew it, if it did. */
    const towerProps = () => {
      const calls = vi.mocked(world.addProp).mock.calls;
      return calls.flatMap(([, , sheet, at], i) =>
        sheet === interiors.BELL_TOWER_SHEET ? [{ at, sprite: (vi.mocked(world.addProp).mock.results[i].value as { sprite: Made }).sprite }] : [],
      );
    };
    const towerBlocks = () => vi.mocked(iso.addUprightBlock).mock.calls.filter((c) => sameRect(c, TOWER));
    /** A manifest older than the tower: the town's art without its sheet. */
    const withoutTowerArt = () => {
      const manifest = JSON.parse(readFileSync(new URL("../../public/art/manifest.json", import.meta.url), "utf8")) as {
        sheets: Record<string, unknown>;
      };
      delete manifest.sheets[interiors.BELL_TOWER_SHEET];
      return new ArtLibrary(manifest as never, quiet);
    };
    const IN_CHAPEL = { x: 710, y: 1520 };
    /** In the chapel's door gap, in its east wall: inside, by the inclusive inside test. */
    const IN_CHAPEL_DOORWAY = { x: 830, y: 1520 };

    it("should draw chapel_tower on its rect's centre with the town's art, one prop and no block (T10)", () => {
      town(BAKED);
      const props = towerProps();
      expect(props).toHaveLength(1);
      expect(props[0].at).toEqual({ x: TOWER[1] + TOWER[3] / 2, y: TOWER[2] + TOWER[4] / 2 });
      expect(props[0].at).toEqual(interiors.HUB_BELL_TOWER_AT);
      expect(towerBlocks()).toEqual([]);
    });

    it.each([
      ["without art", () => BARE],
      ["with art that lacks the tower's sheet", withoutTowerArt],
    ])("should draw a placeholder block on its rect %s, taller than a wall: solid is never nothing (T10)", (_, art) => {
      town(art());
      expect(towerProps()).toEqual([]);
      const mine = towerBlocks();
      expect(mine).toHaveLength(1);
      expect(mine[0][6]).toBeGreaterThan(WALL_HEIGHT);
    });

    it("should sort it by the tower's own sort point, not by where it is drawn (T11)", () => {
      town(BAKED);
      const { HUB_BELL_TOWER_SORT: sort } = interiors;
      expect(towerProps()[0].sprite.depth).toBe(iso.worldDepth(sort.x, sort.y));
    });

    it("should count it among what covers the player, as the roofs do, and never among the occluders that fade (T12)", () => {
      const { hub } = town(BAKED);
      const scene = hub as unknown as {
        roofCover: { part: unknown; depth: number }[];
        occluders: { items: { sprite: Made }[] };
        drawScenery(walls: unknown[]): void;
      };
      scene.drawScenery(TOWN);
      const [{ sprite }] = towerProps();
      const cover = scene.roofCover.filter((c) => c.part === sprite);
      expect(cover).toHaveLength(1);
      expect(cover[0].depth).toBe(sprite.depth);
      expect(scene.occluders.items.map((i) => i.sprite)).not.toContain(sprite);
      expect(sprite.calls).not.toContain("setAlpha");
    });

    it.each([
      ["the chapel", IN_CHAPEL],
      ["the chapel's doorway", IN_CHAPEL_DOORWAY],
      ["the Inn", IN_INN],
      ["the store", IN_STORE],
      ["the smithy", IN_SMITHY],
    ])("should hide it with the street while the player stands in %s, and show it whole on the street again (T13, T14)", (_, inside) => {
      const { hub, standIn } = town(BAKED);
      const [{ sprite }] = towerProps();
      expect(sprite.visible).toBe(true);
      standIn(inside);
      expect((hub as unknown as TowerHub).playerBuilding).toBeDefined();
      expect(sprite.visible).toBe(false);
      standIn(ON_THE_STREET);
      expect(sprite.visible).toBe(true);
      // behind it, in its pocket: still drawn whole, the player shows through as a silhouette
      standIn({ x: TOWER[1] - 30, y: TOWER[2] - 30 });
      expect(sprite.visible).toBe(true);
    });

    it("should hide its placeholder block indoors too", () => {
      const { standIn } = town(BARE);
      const blocks = vi.mocked(iso.addUprightBlock).mock.results[vi.mocked(iso.addUprightBlock).mock.calls.findIndex((c) => sameRect(c, TOWER))]
        .value as Made[];
      expect(blocks.length).toBeGreaterThan(0);
      standIn(IN_INN);
      expect(blocks.every((b) => !b.visible)).toBe(true);
      standIn(ON_THE_STREET);
      expect(blocks.every((b) => b.visible)).toBe(true);
    });

    it("should add no light for it: the bell stage is unlit (T15)", () => {
      const lit = (walls: typeof TOWN) => {
        const { hub } = hubOnStage() as unknown as { hub: InteriorHub };
        hub.art = BAKED;
        hub.lightMap = { add: vi.fn() };
        hub.renderStructures(walls);
        return hub.lightMap.add.mock.calls.length;
      };
      expect(BAKED.light(interiors.BELL_TOWER_SHEET)).toBeUndefined();
      expect(lit(TOWN)).toBe(lit(TOWN.filter((w) => w !== TOWER_WALL)));
    });

    it("should leave the chapel's west gable plain and crown its east gable; the other houses' gables are as they were (T16)", () => {
      const { hub } = town(BAKED);
      const roofs = (hub as unknown as { roofs: { house: { id: string }; parts: Made[] }[] }).roofs;
      const gablesOf = (id: string) => roofs.find((r) => r.house.id === id)!.parts.filter((m) => /roof_gable_/.test(String(m.args[3])));
      const indexOf = (m: Made) => Number(String(m.args[3]).split("/")[3]);
      const chapel = { id: "chapel", ...interiors.HUB_CHAPEL };
      const plan = roofs_.planGables(chapel, 20, "chapel_", ["w"]);
      expect(gablesOf("chapel").map(indexOf)).toEqual(plan.map((p) => p.index));
      const westX = iso.worldToScreen(chapel.x + 10, chapel.y + chapel.height / 2).x;
      const crowned = gablesOf("chapel").filter((m) => indexOf(m) === roofs_.GABLE_APEX);
      expect(crowned).toHaveLength(2);
      // both stand at the east end: screen-right of the ridge's west end
      for (const m of crowned) expect(m.args[0] as number).toBeGreaterThan(westX + 100);
      for (const id of ["inn", "store", "smithy"]) expect(gablesOf(id).every((m) => indexOf(m) === 0), id).toBe(true);
    });

    it("should draw no block for a tower the state does not carry", () => {
      vi.mocked(iso.addUprightBlock).mockClear();
      const { hub } = hubOnStage() as unknown as { hub: InteriorHub };
      hub.art = BAKED;
      hub.renderStructures(TOWN.filter((w) => w !== TOWER_WALL));
      expect(vi.mocked(iso.addUprightBlock).mock.calls.filter((c) => sameRect(c, TOWER))).toEqual([]);
    });

    it("should still build a house from a lone-id wall on any other rect: the tower is told by its rect", () => {
      const { hub } = hubOnStage() as unknown as { hub: InteriorHub };
      hub.art = BAKED;
      hub.lightMap = { add: vi.fn() };
      hub.renderStructures([...TOWN, wall("shed-wall", "shed", 1700, 1500, 140, 140)]);
      expect((hub as unknown as TowerHub).roofs.map((r) => r.house.id).sort()).toEqual([...HOUSE_IDS, "shed"].sort());
    });
  });

  it("should hide every room, and whoever is in one, while its roof is on", () => {
    const { hub, rival, room } = town(BAKED);
    for (const id of ["inn", "store", "smithy", "chapel"]) {
      expect(room(id).parts.length, id).toBeGreaterThan(0);
      expect(room(id).parts.every((p) => !p.visible), id).toBe(true);
    }
    const drover = hub.npcs.get("drover")!;
    expect([drover.sprite.visible, drover.name.visible]).toEqual([false, false]);
    expect([rival.sprite.visible, rival.name.visible, rival.legs.visible]).toEqual([false, false, false]);
    expect(hub.npcs.get("cottar")!.sprite.visible).toBe(true);
  });

  describe("the walls' shadows on the ground (FS-V8FT3 §F)", () => {
    // a wall of no house, out on the street
    const LOOSE = { entity_id: "fence", house_id: undefined, position: { x: 1000, y: 700 }, width: 200, height: 20 };
    /** A polygon's corners in a fixed order, rounded, so two outlines of one shape compare equal. */
    const corners = (shape: readonly { x: number; y: number }[]) =>
      shape
        .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
        .sort()
        .join(" ");

    /** The town drawn on the stage with `art`, its ground a recorder of what it was handed. */
    function shadedTown(art: InstanceType<typeof ArtLibrary>) {
      const { hub: raw } = hubOnStage();
      const hub = raw as unknown as InteriorHub & { groundLayer?: unknown };
      const order: string[] = [];
      const ground = {
        paint: vi.fn(() => order.push("paint")),
        shade: vi.fn((_shadows: { shapes: { x: number; y: number }[][]; cuts: unknown[] }) => order.push("shade")),
      };
      hub.groundLayer = ground;
      hub.art = art;
      hub.lightMap = { add: vi.fn() };
      (hub as unknown as Record<string, unknown>).textures = { exists: () => true, get: (key: string) => ({ key }) };
      hub.renderStructures([...TOWN, LOOSE]);
      return { hub, ground, order };
    }

    it("should hand the ground every baked wall's shadow once, with the houses' floors: the street's wall full height, each house by its two looks, the Inn's partition low inside it", async () => {
      const { buildingShadows, planWallShadows, shadowsWithin } = await import("@/render/world/wallShadows");
      const { hub, ground, order } = shadedTown(BAKED);
      // the houses' floors first, then the shadows over them; drawn once, never again
      expect(order).toEqual(["paint", "shade"]);
      hub.renderStructures([...TOWN, LOOSE]);
      expect(ground.shade).toHaveBeenCalledTimes(1);

      const seed = world.worldSeed("hub");
      const { MASONRY_WALLS, TIMBER_WALLS, INTERIOR_PARTITION, planWalls, thicknessPx } = walls_;
      // the bell tower's wall is no house and no loose wall: it casts no wall shadow (FS-R4MYX T10)
      const houses = world.housesFrom(TOWN.filter((w) => w !== TOWER_WALL));
      const expected = [
        // a wall of no house casts as a back wall (R28)
        ...planWallShadows(planWalls([LOOSE], seed), thicknessPx(TIMBER_WALLS)),
        // each house outside by its exterior, inside by its interior, in its look's sheets (R26, R27)
        ...houses.flatMap((house) => {
          const own = BUILDING_WALLS.filter((w) => w.house_id === house.id);
          const { sheets } = interiors.townHouseLook(house);
          const [plan] = world.planBuildings(own, seed, sheets);
          const { outside, inside } = buildingShadows(plan, world.doorGaps(own), thicknessPx(sheets));
          return [...outside, ...inside];
        }),
        // the Inn's partition, low masonry, inside the Inn (R25)
        ...houses.flatMap((house) => {
          const inside = PARTITION_WALLS.filter((w) => w.house_id === house.id).map((w) => interiors.partitionInside(w, house));
          return shadowsWithin(planWalls(inside, seed, MASONRY_WALLS, { rule: INTERIOR_PARTITION }), thicknessPx(MASONRY_WALLS), house);
        }),
      ];
      const [handed] = ground.shade.mock.calls[0];
      // nothing else: no roof, gable, door leaf, door head or furnishing casts
      expect(handed.shapes.map(corners).sort()).toEqual(expected.map(corners).sort());
      expect(handed.cuts).toEqual([]);
    });

    it("should cast each wall's shadow from the wall as drawn: drawn in another sheet or by another rule, its shadow follows the drawing", async () => {
      const real = await vi.importActual<typeof import("@/render/world")>("@/render/world");
      const { planWallShadows, shadowsWithin } = await import("@/render/world/wallShadows");
      const { MASONRY_WALLS, TIMBER_WALLS, INTERIOR_PARTITION, planWalls, thicknessPx } = walls_;
      // not the hub's own draw calls: the street's wall in masonry, the Inn's partition full height
      const fullHeight = { height: () => "back" as const, lit: () => false };
      vi.mocked(world.addWalls).mockImplementation((scene, art, walls, seed, sheets, rule) =>
        sheets === MASONRY_WALLS
          ? real.addWalls(scene, art, walls, seed, sheets, fullHeight)
          : real.addWalls(scene, art, walls, seed, MASONRY_WALLS, rule),
      );
      try {
        const { ground } = shadedTown(BAKED);
        const handed = ground.shade.mock.calls[0][0].shapes.map(corners);
        const seed = world.worldSeed("hub");
        const masonry = thicknessPx(MASONRY_WALLS);
        const [inn] = world.housesFrom(TOWN).filter((h) => h.id === "inn");
        const inside = PARTITION_WALLS.map((w) => interiors.partitionInside(w, inn));
        const drawn = [
          ...planWallShadows(planWalls([LOOSE], seed, MASONRY_WALLS), masonry),
          ...shadowsWithin(planWalls(inside, seed, MASONRY_WALLS, { rule: fullHeight }), masonry, inn),
        ];
        for (const shape of drawn) expect(handed).toContain(corners(shape));
        // and not as the hub would have drawn them (a post's square is the same in either material)
        const same = new Set(drawn.map(corners));
        const planned = [
          ...planWallShadows(planWalls([LOOSE], seed), thicknessPx(TIMBER_WALLS)),
          ...shadowsWithin(planWalls(inside, seed, MASONRY_WALLS, { rule: INTERIOR_PARTITION }), masonry, inn),
        ].filter((shape) => !same.has(corners(shape)));
        expect(planned.length).toBeGreaterThan(0);
        for (const shape of planned) expect(handed).not.toContain(corners(shape));
      } finally {
        vi.mocked(world.addWalls).mockImplementation(real.addWalls);
      }
    });

    it("should hand the ground no wall shadow without the wall art: placeholder walls never had one", () => {
      const { ground } = shadedTown(BARE);
      expect(ground.shade.mock.calls.flatMap(([shadows]) => shadows.shapes)).toEqual([]);
    });
  });

  describe("the stash chest (FS-VPD8Y R31–33)", () => {
    const chestSprite = (stage: { made: Made[] }) =>
      stage.made.filter((m) => m.kind === "sprite" && String(m.args[2]).startsWith("chest_"));
    const stashName = (stage: { made: Made[] }) =>
      stage.made.find((m) => m.kind === "text" && m.args[2] === STASH_NAME);

    it.each([
      ["with art", BAKED],
      ["without art", BARE],
    ] as const)("should stand one tinted run chest in the store, %s, hidden with its roof", (_how, art) => {
      const { stage, room, standIn } = town(art);
      const sprites = chestSprite(stage);
      expect(sprites).toHaveLength(1);
      const [chest] = sprites;
      expect(chest.tint).toBe(palette.stashChestTint);
      expect(room("store").parts).toContain(chest);
      expect(chest.visible).toBe(false);
      standIn(IN_STORE);
      expect(chest.visible).toBe(true);
      expect(room("store").parts.length).toBeGreaterThan(1);
    });

    it("should mark it with the amber Stash nameplate and sigil at marker depth, in sight over the roof (R33)", () => {
      const { stage } = town(BAKED);
      const name = stashName(stage)!;
      expect(name).toBeDefined();
      expect((name.args[3] as { color: string }).color).toBe(toCss(palette.markerFunction));
      expect(name.depth).toBe(MARKER_DEPTH.name);
      expect(name.visible).toBe(true);
    });

    // the stash view is the UI scene's; the town reads it in the UI's state (FS-TQZ5J § Change: Phase 3, R53)
    it("should stand it open while this player's stash is open, and closed again after (R32)", () => {
      const { hub } = town(BAKED);
      const scene = hub as unknown as {
        stashChest: { frame: string };
        showStashChest(): void;
      };
      const ui = uiSceneOn(hub, "hub", { row: false });
      scene.showStashChest();
      expect(scene.stashChest.frame).toBe("closed");
      ui.gear.hear({ kind: "openStash" });
      scene.showStashChest();
      expect(scene.stashChest.frame).toBe("open");
      ui.gear.close();
      scene.showStashChest();
      expect(scene.stashChest.frame).toBe("closed");
    });
  });

  describe("the Confessor, a function NPC (FS-8RZ51 § Change: A reset at the Confessor, U30)", () => {
    /** In the chapel's aisle, between the pew rows. */
    const IN_CHAPEL = { x: 710, y: 1520 };

    it("should draw him in folk_confessor under the amber 13 px function nameplate and the sigil", () => {
      const { hub } = town(BAKED);
      const confessor = hub.npcs.get("confessor")!;
      expect(confessor.anim.sheet).toBe("folk_confessor");
      expect((confessor.name.args[3] as { color: string; fontSize: string })).toMatchObject({
        color: toCss(palette.markerFunction),
        fontSize: "13px",
      });
      expect(confessor.sigil).toBeDefined();
      // he faces the east door down the aisle, by name, as he did as a resident (FS-R4MYX R17)
      expect(confessor.facing).toBe(interiors.residentFacing("Confessor"));
    });

    it("should keep his plate and sigil in sight over the chapel's closed roof, his body hidden, as the Quartermaster's (B0H2D R21)", () => {
      const { hub, standIn } = town(BAKED);
      const confessor = hub.npcs.get("confessor")!;
      expect(confessor.sprite.visible).toBe(false);
      expect(confessor.name.visible).toBe(true);
      expect(confessor.sigil?.visible).toBe(true);

      standIn(IN_CHAPEL);
      expect([confessor.sprite.visible, confessor.name.visible, confessor.sigil?.visible]).toEqual([true, true, true]);

      // from another house his marker goes with everything else (FS-9PN7X §C.5)
      standIn(IN_INN);
      expect([confessor.sprite.visible, confessor.name.visible, confessor.sigil?.visible]).toEqual([false, false, false]);
    });
  });

  it("should keep the Quartermaster's plate and sigil in sight over his roof, his body hidden (R21)", () => {
    const { hub } = town(BAKED);
    const qm = hub.npcs.get("qm")!;
    expect(qm.sprite.visible).toBe(false);
    expect(qm.name.visible).toBe(true);
    expect(qm.sigil?.visible).toBe(true);
  });

  it("should show the room and who is in it when the player walks in, and hide them again on the way out", () => {
    const { hub, rival, room, standIn } = town(BAKED);
    standIn(IN_INN);
    expect(room("inn").parts.every((p) => p.visible)).toBe(true);
    expect(room("smithy").parts.every((p) => !p.visible)).toBe(true);
    expect(hub.npcs.get("drover")!.sprite.visible).toBe(true);
    expect(hub.npcs.get("drover")!.name.visible).toBe(true);
    expect([rival.sprite.visible, rival.name.visible]).toEqual([true, true]);
    // the smith is in another house, still under its roof
    expect(hub.npcs.get("smith")!.sprite.visible).toBe(false);

    standIn(IN_STORE);
    expect(hub.npcs.get("qm")!.sprite.visible).toBe(true);
    expect(room("inn").parts.every((p) => !p.visible)).toBe(true);

    standIn(OUTDOORS);
    expect(room("store").parts.every((p) => !p.visible)).toBe(true);
    expect(rival.sprite.visible).toBe(false);
  });

  it("should light the Inn's hearth, candelabra and lanterns and the forge only while their roof is lifted (R22)", () => {
    const { hub, room, standIn } = town(BAKED);
    const forge = room("smithy").lights;
    const inn = room("inn").lights;
    expect(forge).toHaveLength(1);
    // one light for each of the Inn's lit pieces whose sheet is baked with its light
    const lit = (sheet: string) => BAKED.has(sheet) && !!BAKED.sheet(sheet)?.light;
    const innLit = [
      ...interiors.HUB_INDOOR_DRESSING.filter((s) => s.at.x < 870 && s.at.y < 490).map((s) => s.sheet),
      ...interiors.HUB_FURNISHINGS.filter((f) => f.rect.x < 870 && f.rect.y < 490).map((f) => f.sheet),
    ].filter(lit);
    expect(inn).toHaveLength(innLit.length);
    expect(forge[0].source.intensity).toBe(0);
    const gate = hub.lightMap!.add.mock.calls.find(([source]) => source === forge[0].source)?.[1] as () => boolean;
    expect(gate()).toBe(false);

    standIn(IN_SMITHY);
    expect(forge[0].source.intensity).toBeGreaterThan(0);
    expect(inn.every((l) => l.source.intensity === 0)).toBe(true);
    expect(gate()).toBe(true);

    standIn(IN_INN);
    expect(inn.every((l) => l.source.intensity > 0)).toBe(true);
    expect(forge[0].source.intensity).toBe(0);

    standIn(OUTDOORS);
    expect(forge[0].source.intensity).toBe(0);
    expect(gate()).toBe(false);
  });

  describe("the chapel (FS-R4MYX §C R14–R15, §E R23–R25)", () => {
    /** In the chapel's aisle, between the pew rows. */
    const IN_CHAPEL = { x: 710, y: 1520 };
    const chapelRect = (sheet: string) => interiors.HUB_FURNISHINGS.filter((f) => f.sheet === sheet).map((f) => f.rect);

    /** The shipped art, with the chapel's own sheets (I-R4MYX-8's bake) baked or taken away. */
    const withChapelArt = (baked: boolean) => {
      const manifest = JSON.parse(readFileSync(new URL("../../public/art/manifest.json", import.meta.url), "utf8")) as {
        sheets: Record<string, unknown>;
      };
      for (const sheet of ["pew", "chapel_altar", "lectern", "dais"])
        if (baked) manifest.sheets[sheet] = manifest.sheets.crate;
        else delete manifest.sheets[sheet];
      return new ArtLibrary(manifest as ConstructorParameters<typeof ArtLibrary>[0], quiet);
    };

    it("should stand the pews and the altar as their props, `chapel_altar` never the run's `altar`, once baked (R24)", () => {
      town(withChapelArt(true));
      const props = vi.mocked(world.addProp).mock.calls.map(([, , sheet, at]) => ({ sheet, at }));
      const centre = (r: { x: number; y: number; width: number; height: number }) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      const pews = chapelRect("pew");
      expect(pews).toHaveLength(6);
      for (const r of pews) expect(props).toContainEqual({ sheet: "pew", at: centre(r) });
      const [altar] = chapelRect("chapel_altar");
      expect(props).toContainEqual({ sheet: "chapel_altar", at: centre(altar) });
      expect(props.map((p) => p.sheet)).not.toContain("altar");
      const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
      for (const r of [...pews, altar]) expect(blocks.filter((c) => sameRect(c, ["", r.x, r.y, r.width, r.height]))).toHaveLength(0);
    });

    it("should stand a low placeholder block on each pew and the altar until their sheets are baked (B0H2D R19)", () => {
      town(withChapelArt(false));
      const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
      for (const r of [...chapelRect("pew"), ...chapelRect("chapel_altar")]) {
        const mine = blocks.filter((c) => sameRect(c, ["", r.x, r.y, r.width, r.height]));
        expect(mine, `${r.x}, ${r.y}`).toHaveLength(1);
        expect(mine[0][6]).toBeLessThan(WALL_HEIGHT);
      }
      const sheets = vi.mocked(world.addProp).mock.calls.map(([, , sheet]) => sheet);
      expect(sheets).not.toEqual(expect.arrayContaining(["pew", "chapel_altar", "dais", "lectern"]));
    });

    it("should lay the dais on the floor decal layer, under the altar, and stand the lectern and candelabra on it (R14)", () => {
      const { room } = town(withChapelArt(true));
      const chapel = { id: "", ...interiors.HUB_CHAPEL };
      const calls = vi.mocked(world.addProp).mock.calls;
      const at = (sheet: string) =>
        vi.mocked(world.addProp).mock.results[calls.findIndex(([, , s, p]) => s === sheet && world.insideHouse(p, chapel))];
      const dais = at("dais").value.sprite as Made;
      expect(dais.depth).toBe(1);
      const altar = at("chapel_altar").value.sprite as Made;
      expect(altar.depth).toBeGreaterThan(dais.depth!);
      for (const sheet of ["dais", "lectern", "candelabra", "pew", "chapel_altar"])
        expect(room("chapel").parts, sheet).toContain(at(sheet).value.sprite);
    });

    it("should hang the crucifix and the murals in the chapel's room, hidden under its roof and shown with it lifted (§Change: windows match, W13)", () => {
      const { room, standIn } = town(BAKED);
      const chapel = { id: "", ...interiors.HUB_CHAPEL };
      const calls = vi.mocked(world.addProp).mock.calls;
      const results = vi.mocked(world.addProp).mock.results;
      const hung = calls.flatMap(([, , sheet, at], i) =>
        (sheet === "chapel_crucifix" || sheet === "chapel_mural") && world.insideHouse(at, chapel) ? [results[i].value.sprite as Made] : [],
      );
      expect(hung).toHaveLength(3);
      for (const sprite of hung) expect(room("chapel").parts).toContain(sprite);
      expect(room("chapel").lights).toHaveLength(2);

      standIn(IN_CHAPEL);
      expect(hung.every((p) => p.visible)).toBe(true);
      standIn(OUTDOORS);
      expect(hung.every((p) => !p.visible)).toBe(true);
    });

    it("should light its two candelabra only while its roof is lifted, its walls carrying no light (R15)", () => {
      const { hub, room, standIn } = town(BAKED);
      const lights = room("chapel").lights;
      expect(lights).toHaveLength(2);
      const gates = lights.map(({ source }) => hub.lightMap!.add.mock.calls.find(([s]) => s === source)?.[1] as () => boolean);
      expect(lights.every((l) => l.source.intensity === 0)).toBe(true);
      expect(gates.map((g) => g())).toEqual([false, false]);

      standIn(IN_CHAPEL);
      expect(lights.every((l) => l.source.intensity > 0)).toBe(true);
      expect(gates.map((g) => g())).toEqual([true, true]);
      expect(room("chapel").parts.every((p) => p.visible)).toBe(true);
      expect(room("inn").lights.every((l) => l.source.intensity === 0)).toBe(true);

      standIn(OUTDOORS);
      expect(lights.every((l) => l.source.intensity === 0)).toBe(true);
      expect(room("chapel").parts.every((p) => !p.visible)).toBe(true);
    });

    /** The chapel's and each house's drawn parts: its walls in both looks and its roof's. */
    interface DrawnHub {
      roofs: { house: { id: string }; baked: boolean; parts: Made[] }[];
      drawScenery(walls: unknown[]): void;
    }
    const roofsOf = (hub: unknown) => (hub as DrawnHub).roofs;
    const partsOf = (hub: unknown, id: string) => {
      const built = vi.mocked(world.addBuildings).mock.results.flatMap((r) => r.value as import("@/render/world").BuiltBuilding[]);
      const b = built.find((x) => x.house.id === id)!;
      return [...b.shared, ...b.interior, ...b.exterior, ...roofsOf(hub).find((r) => r.house.id === id)!.parts] as unknown as Made[];
    };
    const sheetOf = (m: Made) => String(m.args[3] ?? "").split("/")[0];
    const sprites = (parts: readonly Made[]) => parts.filter((p) => p.kind === "sprite");
    /** The shipped manifest with every one of the chapel's own building sheets taken away (older art). */
    const withoutChapelSheets = () => {
      const manifest = JSON.parse(readFileSync(new URL("../../public/art/manifest.json", import.meta.url), "utf8")) as {
        sheets: Record<string, unknown>;
      };
      for (const sheet of Object.keys(manifest.sheets)) if (/^chapel_(wall|post|door_head|roof)_/.test(sheet)) delete manifest.sheets[sheet];
      return new ArtLibrary(manifest as ConstructorParameters<typeof ArtLibrary>[0], quiet);
    };

    it("should build the chapel's walls in its own material, CHAPEL_WALLS, every piece and post a chapel_ sheet (R23, R42)", () => {
      const { hub } = town(BAKED);
      const call = vi.mocked(world.addBuildings).mock.calls.find((c) => (c[2] as readonly { house_id?: string }[]).some((w) => w.house_id === "chapel"))!;
      expect((call[4] as { sheets: unknown }).sheets).toBe(walls_.CHAPEL_WALLS);
      const built = vi.mocked(world.addBuildings).mock.results.flatMap((r) => r.value as import("@/render/world").BuiltBuilding[]);
      const b = built.find((x) => x.house.id === "chapel")!;
      const walls = sprites([...b.shared, ...b.interior, ...b.exterior] as unknown as Made[]).map(sheetOf).filter((s) => !/^door_[xy]$/.test(s));
      expect(walls.length).toBeGreaterThan(0);
      for (const sheet of walls) expect(sheet).toMatch(/^chapel_(wall_(back|front|exterior)_[a-z]+_[xy]|post_(back|front)|door_head_[xy])$/);
      // its outward face shows the church's bays, and its east door its pointed-arch head
      expect(walls).toEqual(expect.arrayContaining(["chapel_wall_exterior_lancet_y", "chapel_wall_exterior_buttress_x", "chapel_door_head_y"]));
      expect(partsOf(hub, "chapel").some((m) => /^tower_/.test(sheetOf(m)))).toBe(false);
    });

    it("should draw the chapel's walls with the kinds its look fixes: a north inner lancet at each south outward lancet's x (§Change: windows match, W1, W4)", () => {
      town(BAKED);
      const built = vi.mocked(world.addBuildings).mock.results.flatMap((r) => r.value as import("@/render/world").BuiltBuilding[]);
      const b = built.find((x) => x.house.id === "chapel")!;
      const lancetsX = (pieces: readonly { sheet: string; at: { x: number } }[], sheet: string) =>
        pieces.filter((p) => p.sheet === sheet).map((p) => p.at.x);
      const inside = lancetsX(b.plan.shared.pieces, "chapel_wall_back_lancet_x");
      expect(inside).toEqual([...interiors.CHAPEL_NAVE_LANCETS]);
      expect(lancetsX(b.plan.exterior.pieces, "chapel_wall_exterior_lancet_x")).toEqual(inside);
      // drawn as baked: one sprite per inner lancet
      expect(sprites(b.shared as unknown as Made[]).map(sheetOf).filter((s) => s === "chapel_wall_back_lancet_x")).toHaveLength(inside.length);
      // no other house fixes any kind: no lancet and no buttress outside the chapel
      for (const other of built.filter((x) => x.house.id !== "chapel"))
        for (const look of [other.plan.shared, other.plan.interior, other.plan.exterior])
          for (const p of look.pieces) expect(p.sheet).not.toMatch(/lancet|buttress/);
    });

    it("should roof the chapel in its own slate set, where the town's set would stand; the other houses keep roof_ (R23, R42)", () => {
      const { hub } = town(BAKED);
      const chapel = roofsOf(hub).find((r) => r.house.id === "chapel")!;
      expect(chapel.baked).toBe(true);
      const sheets = new Set(chapel.parts.map(sheetOf));
      expect(sheets).toEqual(new Set(["chapel_roof_slope", "chapel_roof_ridge", "chapel_roof_gable_x"]));
      const house = { id: "chapel", ...interiors.HUB_CHAPEL };
      const lay = [...roofs_.planRoof(house, "chapel_"), ...roofs_.planGables(house, 20, "chapel_")];
      expect(chapel.parts.map((m) => m.args.slice(0, 2))).toEqual(
        lay.map((p) => {
          const s = iso.worldToScreen(p.at.x, p.at.y);
          return [s.x, s.y - p.lift];
        }),
      );
      for (const id of ["inn", "store", "smithy"])
        for (const m of roofsOf(hub).find((r) => r.house.id === id)!.parts) expect(sheetOf(m)).toMatch(/^roof_(slope|ridge|gable_[xy])$/);
    });

    it("should raise no chimney over the chapel; the other three houses keep theirs (R23)", () => {
      const { hub } = town(BAKED);
      (hub as unknown as DrawnHub).drawScenery(TOWN);
      const chimneys = (id: string) => roofsOf(hub).find((r) => r.house.id === id)!.parts.filter((m) => sheetOf(m) === "chimney");
      expect(chimneys("chapel")).toEqual([]);
      for (const id of ["inn", "store", "smithy"]) expect(chimneys(id), id).toHaveLength(1);
    });

    it("should draw the chapel as baked: no tint on any wall piece, post, door head, roof or gable, nor on any other house (owner feedback F6)", () => {
      const { hub } = town(BAKED);
      for (const id of ["chapel", "inn", "store", "smithy"])
        for (const p of partsOf(hub, id)) expect(p.calls, `${id} ${sheetOf(p)}`).not.toContain("setTint");
    });

    it("should fall back to placeholder walls and the placeholder roof without the chapel_ sheets, never to the tower_ masonry (Edge States)", () => {
      const { hub } = town(withoutChapelSheets());
      const parts = partsOf(hub, "chapel");
      expect(parts.length).toBeGreaterThan(0);
      // only the door leaves, shut and open, are baked sprites: they are the run door's
      expect(sprites(parts).map(sheetOf)).toEqual(["door_y", "door_y"]);
      expect(roofsOf(hub).find((r) => r.house.id === "chapel")!.baked).toBe(false);
      const blocks = vi.mocked(iso.addUprightBlock).mock.calls;
      for (const w of BUILDING_WALLS.filter((x) => x.house_id === "chapel"))
        expect(blocks.some((c) => sameRect(c, ["", w.position.x, w.position.y, w.width, w.height])), w.entity_id).toBe(true);
      // the other houses are drawn as ever
      for (const id of ["inn", "store", "smithy"]) expect(roofsOf(hub).find((r) => r.house.id === id)!.baked).toBe(true);
    });

    it("should stand the rebaked 20 × 100 pew on each pew's 20 × 100 rect (R24, R36)", () => {
      town(BAKED);
      expect(BAKED.has("pew")).toBe(true);
      const calls = vi.mocked(world.addProp).mock.calls;
      const pews = chapelRect("pew");
      expect(pews).toHaveLength(6);
      for (const r of pews) {
        expect([r.width, r.height]).toEqual([20, 100]);
        const i = calls.findIndex(([, , sheet, at]) => sheet === "pew" && at.x === r.x + r.width / 2 && at.y === r.y + r.height / 2);
        expect(i, `${r.x}, ${r.y}`).toBeGreaterThanOrEqual(0);
        const { sprite } = vi.mocked(world.addProp).mock.results[i].value as { sprite: Made };
        const s = iso.worldToScreen(r.x + r.width / 2, r.y + r.height / 2);
        expect(sprite.args.slice(0, 2)).toEqual([s.x, s.y]);
      }
    });
  });

  describe("the indoor blackout and the one hide rule (FS-9PN7X §A.4, §C, §D)", () => {
    /** The blackout's Graphics: the one thing the hub draws at its depth. */
    const blackoutOf = (stage: { made: Made[] }) => {
      const dark = stage.made.filter((m) => m.kind === "graphics" && m.depth === BLACKOUT.depth);
      expect(dark).toHaveLength(1);
      return dark[0];
    };
    const stashMarks = (stage: { made: Made[] }) => {
      const at = stage.made.findIndex((m) => m.kind === "text" && m.args[2] === STASH_NAME);
      const sigil = stage.made.slice(at + 1).find((m) => m.kind === "graphics" && m.depth === MARKER_DEPTH.name)!;
      return [stage.made[at], sigil];
    };
    const shows = (who: { sprite: Made; name: Made; legs?: Made; sigil?: Made }) =>
      [who.sprite, who.name, who.legs, who.sigil].filter((m) => m !== undefined).map((m) => m!.visible);

    it("should stand over the light-map and halos, under the vignette and markers", () => {
      expect(BLACKOUT.depth).toBeGreaterThan(136);
      expect(BLACKOUT.depth).toBeLessThan(902);
      expect(BLACKOUT.depth).toBeLessThan(MARKER_DEPTH.name);
    });

    it("should snap on around the building the frame the player steps in, and off the frame they leave", () => {
      const { hub, stage, standIn } = town(BAKED);
      const dark = blackoutOf(stage);
      const view = (hub as unknown as { view: { building?: { id: string } } }).view;
      expect(dark.visible).toBe(false);
      standIn(IN_INN);
      expect(dark.visible).toBe(true);
      expect(view.building?.id).toBe("inn");
      standIn(IN_STORE);
      expect(view.building?.id).toBe("store");
      standIn(OUTDOORS);
      expect(dark.visible).toBe(false);
      expect(view.building).toBeUndefined();
    });

    // FS-PQ2TW R4; ADR-0015: a town building adds no world, so no world_entered and no arrival
    it("should play no arrival card stepping into and out of the Inn and the store", () => {
      const play = vi.spyOn(ArrivalCard.prototype, "play");
      const dark = vi.spyOn(ArrivalCard.prototype, "dark");
      const { hub, standIn } = town(BAKED);
      standIn(IN_INN);
      standIn(OUTDOORS);
      standIn(IN_STORE);
      standIn(OUTDOORS);
      expect(play).not.toHaveBeenCalled();
      expect(dark).not.toHaveBeenCalled();
      expect((hub as unknown as MenuHub).scene.start).not.toHaveBeenCalled();
      play.mockRestore();
      dark.mockRestore();
    });

    it("should snap on at the door gap, the threshold being inside", () => {
      const { stage, standIn } = town(BARE);
      standIn({ x: 550, y: 485 });
      expect(blackoutOf(stage).visible).toBe(true);
    });

    it("should hide everyone outside the player's building, the teammate too, body, legs and plate", () => {
      const { hub, self, rival, mate, standIn } = town(BAKED);
      standIn(IN_INN);
      expect(shows(mate)).toEqual([false, false, false]);
      expect(shows(hub.npcs.get("cottar")!)).toEqual([false, false]);
      expect(shows(hub.npcs.get("smith")!)).toEqual([false, false]);
      // whoever shares the building stays, and the player always
      expect(shows(rival)).toEqual([true, true, true]);
      expect(shows(hub.npcs.get("drover")!)).toEqual([true, true]);
      expect(shows(self)).toEqual([true, true, true]);
    });

    it("should show the street again, the teammate too, once the player walks out", () => {
      const { hub, self, mate, standIn } = town(BAKED);
      standIn(IN_INN);
      standIn(OUTDOORS);
      expect(shows(mate)).toEqual([true, true, true]);
      expect(shows(hub.npcs.get("cottar")!)).toEqual([true, true]);
      expect(shows(self)).toEqual([true, true, true]);
    });

    it("should hide the Quartermaster's and the Stash markers while the player is in another building", () => {
      const { hub, stage, standIn } = town(BAKED);
      const qm = hub.npcs.get("qm")!;
      const [name, sigil] = stashMarks(stage);
      standIn(IN_INN);
      expect(shows(qm)).toEqual([false, false, false]);
      expect([name.visible, sigil.visible]).toEqual([false, false]);
    });

    it("should keep the Quartermaster's and the Stash markers over the store from the street and inside it", () => {
      const { hub, stage, standIn } = town(BAKED);
      const qm = hub.npcs.get("qm")!;
      const [name, sigil] = stashMarks(stage);
      expect(shows(qm)).toEqual([false, true, true]);
      expect([name.visible, sigil.visible]).toEqual([true, true]);
      standIn(IN_STORE);
      expect(shows(qm)).toEqual([true, true, true]);
      expect([name.visible, sigil.visible]).toEqual([true, true]);
    });

    it("should mask the dark with the house's own px under WebGL: its walls, its room and who stands in it, never the street", () => {
      const show = vi.spyOn(BlackoutMask.prototype, "show").mockImplementation(() => {});
      const { hub, rival, mate, self, standIn, room } = town(BAKED, { type: 2 });
      const view = (hub as unknown as { view: { drawn: { house: { id: string }; shared: Made[]; interior: Made[] }[] } }).view;
      standIn(IN_INN);
      const look = show.mock.calls.at(-1)?.[0] as MaskLook;
      expect(look.house.id).toBe("inn");
      expect(look.wall).toBe(20);
      const stamps = new Set(look.stamps as unknown as Made[]);
      const inn = view.drawn.find((b) => b.house.id === "inn")!;
      const store = view.drawn.find((b) => b.house.id === "store")!;
      for (const p of [...inn.shared, ...inn.interior]) expect(stamps.has(p)).toBe(true);
      for (const p of [...store.shared, ...store.interior]) expect(stamps.has(p)).toBe(false);
      for (const p of room("inn").parts) expect(stamps.has(p)).toBe(true);
      for (const p of room("store").parts) expect(stamps.has(p)).toBe(false);
      // who stands in the Inn, the player too, body and legs; their plates stand over the dark
      for (const who of [self, rival]) {
        expect(stamps.has(who.sprite)).toBe(true);
        expect(stamps.has(who.legs)).toBe(true);
        expect(stamps.has(who.name)).toBe(false);
      }
      expect(stamps.has(hub.npcs.get("drover")!.sprite)).toBe(true);
      expect(stamps.has(mate.sprite)).toBe(false);
      expect(stamps.has(hub.npcs.get("cottar")!.sprite)).toBe(false);
      expect(stamps.has(hub.npcs.get("qm")!.sprite)).toBe(false);
      standIn(OUTDOORS);
      expect(show).toHaveBeenLastCalledWith(undefined);
      show.mockRestore();
    });

    it("should keep the geometric dark, and no mask, under the canvas renderer", () => {
      const show = vi.spyOn(BlackoutMask.prototype, "show");
      const { stage, standIn } = town(BAKED, { type: 1 });
      standIn(IN_INN);
      expect(show).not.toHaveBeenCalled();
      expect(blackoutOf(stage).visible).toBe(true);
      show.mockRestore();
    });

    it("should let the blackout go with the visit", () => {
      const { hub } = town(BAKED);
      (hub as unknown as { release(end: "shutdown"): void }).release("shutdown");
      expect((hub as unknown as { view?: unknown }).view).toBeUndefined();
    });
  });

  describe("closed buildings from outside, and the silhouette (FS-9PN7X §B, §E, I-9PN7X-5)", () => {
    interface ClosedHub {
      view: { drawn: { house: { id: string }; shared: Made[]; interior: Made[]; exterior: Made[] }[] };
      roofs: { house: { id: string }; parts: Made[] }[];
      occluders: { items: { sprite: Made }[] };
      drawScenery(walls: unknown[]): void;
    }
    const sheetOf = (m: Made) => String(m.args[3] ?? "").split("/")[0];
    /** The state frame a door was drawn showing. */
    const frameOf = (m: Made) => String(m.args[3] ?? "").split("/")[1];
    const drawn = (stage: { made: Made[] }, match: RegExp) =>
      stage.made.filter((m) => m.kind === "sprite" && !m.destroyed && match.test(sheetOf(m)));
    const shown = (ms: Made[]) => ms.length > 0 && ms.every((m) => m.visible);
    const hiddenAll = (ms: Made[]) => ms.length > 0 && ms.every((m) => !m.visible);
    const closed = (hub: unknown) => hub as ClosedHub;
    const building = (hub: unknown, id: string) => closed(hub).view.drawn.find((b) => b.house.id === id)!;
    const roof = (hub: unknown, id: string) => closed(hub).roofs.find((r) => r.house.id === id)!.parts;

    it("should close every building from the street: full-height exterior fronts, roof and gables, a shut door in each door gap", () => {
      const { stage } = town(BAKED);
      expect(shown(drawn(stage, /^wall_exterior_/))).toBe(true);
      expect(shown(drawn(stage, /^roof_(slope|ridge)$/))).toBe(true);
      expect(shown(drawn(stage, /^roof_gable_[xy]$/))).toBe(true);
      // a door on each building's face: along x in a south wall, along y in the chapel's east wall
      // (FS-R4MYX R9)
      const doors = drawn(stage, /^door_[xy]$/).filter((m) => m.visible);
      expect(doors).toHaveLength(BUILDINGS.length);
      const eastFaced = HUB_TOWN_GOLDEN.buildings.filter((b) => b.doorFace === "east").length;
      expect(doors.filter((m) => sheetOf(m) === "door_y")).toHaveLength(eastFaced);
      // shut with no lock: a town door can't be acted on, so nothing amber on it
      expect(doors.every((m) => frameOf(m) === "shut")).toBe(true);
      // and the wall carried on over each door's lintel to the wall top: nothing of the room above it
      // (the chapel's in its own pointed-arch head, FS-R4MYX R23)
      const heads = drawn(stage, /^(chapel_)?door_head_[xy]$/).filter((m) => m.visible);
      expect(heads).toHaveLength(BUILDINGS.length);
      expect(heads.map((m) => m.args.slice(0, 2))).toEqual(doors.map((m) => m.args.slice(0, 2)));
      // no dark opening is drawn anywhere (amended 2026-11-03)
      expect(drawn(stage, /dark/)).toHaveLength(0);
      // nothing of the cut-away: its fronts and their low posts are hidden
      expect(hiddenAll(drawn(stage, /^wall_front_/))).toBe(true);
      expect(hiddenAll(drawn(stage, /^post_front$/))).toBe(true);
      // the back walls stand in both looks
      expect(shown(drawn(stage, /^wall_back_/))).toBe(true);
    });

    it("should snap the player's building to its interior look in the frame they step in, and hide every other building whole", () => {
      const { hub, standIn } = town(BAKED);
      standIn(IN_INN);
      const inn = building(hub, "inn");
      expect(shown(inn.interior)).toBe(true);
      expect(shown(inn.shared)).toBe(true);
      expect(hiddenAll(inn.exterior)).toBe(true);
      expect(hiddenAll(roof(hub, "inn"))).toBe(true);
      // the store, its roof and its gables are outside the Inn: hidden by footprint (owner's addition 1)
      const store = building(hub, "store");
      expect(hiddenAll([...store.shared, ...store.interior, ...store.exterior])).toBe(true);
      expect(hiddenAll(roof(hub, "store"))).toBe(true);

      standIn(OUTDOORS);
      expect(shown(inn.exterior)).toBe(true);
      expect(hiddenAll(inn.interior)).toBe(true);
      expect(shown(store.exterior)).toBe(true);
      expect(shown(roof(hub, "inn"))).toBe(true);
      expect(shown(roof(hub, "store"))).toBe(true);
    });

    it("should open the door of the building the player stands in, from its doorway in, and shut it as they leave (§B.5, amended 2026-11-03)", () => {
      const { hub, stage, standIn } = town(BAKED);
      const doorOf = (id: string, look: "exterior" | "interior") =>
        building(hub, id)[look].filter((m) => sheetOf(m) === "door_x");
      const [innShut] = doorOf("inn", "exterior");
      const [innOpen] = doorOf("inn", "interior");
      expect(frameOf(innShut)).toBe("shut");
      const [innHead] = building(hub, "inn").exterior.filter((m) => sheetOf(m) === "door_head_x");
      expect(innHead.visible).toBe(true);
      expect(frameOf(innOpen)).toBe("open");
      expect([innShut.visible, innOpen.visible]).toEqual([true, false]);

      // standing in the gap is inside: the door is open the frame they step into it
      for (const spot of [IN_INN_DOORWAY, IN_INN]) {
        standIn(spot);
        expect([innShut.visible, innOpen.visible]).toEqual([false, true]);
        // the head is the exterior's: inside, the cut-away shows the open door alone
        expect(innHead.visible).toBe(false);
        // the other buildings' doors are outside the Inn: hidden whole, shut or open
        expect(hiddenAll([...doorOf("store", "exterior"), ...doorOf("store", "interior")])).toBe(true);
        const open = drawn(stage, /^door_x$/).filter((m) => m.visible);
        expect(open.map(frameOf)).toEqual(["open"]);
        expect(open[0].args.slice(0, 2)).toEqual(innOpen.args.slice(0, 2));
      }

      standIn(OUTDOORS);
      expect([innShut.visible, innOpen.visible]).toEqual([true, false]);
      expect(drawn(stage, /^door_x$/).filter((m) => m.visible).every((m) => frameOf(m) === "shut")).toBe(true);
      expect(innHead.visible).toBe(true);
    });

    it("should draw a building with no door gap closed, with no door (§B.5)", () => {
      const { hub: raw, stage } = hubOnStage();
      const hub = raw as unknown as InteriorHub;
      hub.art = BAKED;
      hub.lightMap = { add: vi.fn() };
      hub.renderStructures([
        wall("n", "shed", 300, 500, 200, 20),
        wall("w", "shed", 300, 500, 20, 160),
        wall("e", "shed", 480, 500, 20, 160),
        wall("s", "shed", 300, 640, 200, 20),
      ]);
      expect(drawn(stage, /^door_/)).toHaveLength(0);
      expect(shown(drawn(stage, /^wall_exterior_/))).toBe(true);
      expect(shown(drawn(stage, /^roof_gable_/))).toBe(true);
    });

    it("should put no building piece, roof, gable or chimney among the occluders; trees and tall props keep the fade", () => {
      const { hub } = town(BAKED);
      closed(hub).drawScenery(TOWN);
      const fading = new Set(closed(hub).occluders.items.map((i) => i.sprite));
      const parts = [
        ...closed(hub).view.drawn.flatMap((b) => [...b.shared, ...b.interior, ...b.exterior]),
        ...closed(hub).roofs.flatMap((r) => r.parts),
      ];
      expect(parts.some((m) => sheetOf(m) === "chimney")).toBe(true);
      for (const part of parts) expect(fading.has(part), sheetOf(part)).toBe(false);
      const trees = [...fading].filter((m) => /^tree_/.test(sheetOf(m)));
      expect(trees.length).toBeGreaterThan(0);
    });

    describe("the silhouette, the player only (§E.1–§E.3, §E.5)", () => {
      /** The player's body, its drawn bounds spanning the town so only depth decides what covers. */
      function withBody(t: ReturnType<typeof town>, at: { x: number; y: number }) {
        const add = t.stage.add as Record<string, (...args: unknown[]) => Made>;
        const body = add.sprite(0, 0, "art:characters-2", "knight/idle/0/0");
        (body as unknown as Record<string, unknown>).getBounds = () => ({ x: -1e5, y: -1e5, width: 2e5, height: 2e5 });
        (body as unknown as { name: string }).name = "body";
        t.self.sprite.children.push(body);
        const place = (pos: { x: number; y: number }) => {
          t.self.sprite.depth = iso.worldDepth(pos.x, pos.y);
          t.standIn(pos);
        };
        place(at);
        const [image] = t.stage.made.filter((m) => m.kind === "image" && m.args[2] === "__DEFAULT");
        const [mask] = t.stage.made.filter((m) => m.kind === "renderTexture");
        return { place, image, mask };
      }
      const BEHIND_INN = { x: 670, y: 30 };
      // nearer the viewer than every building's footprint
      const FAR_FRONT = { x: 1950, y: 1650 };

      it("should show behind a building, masked to the pieces covering the player, and hide in front and inside", () => {
        const t = town(BAKED);
        const { place, image, mask } = withBody(t, FAR_FRONT);
        expect(image).toBeDefined();
        expect(image.visible).toBe(false);

        const draw = vi.fn(() => mask);
        (mask as unknown as Record<string, unknown>).draw = draw;
        place(BEHIND_INN);
        expect(image.visible).toBe(true);
        const masked = draw.mock.calls.map((c) => (c as unknown[])[0] as Made);
        expect(masked.length).toBeGreaterThan(0);
        // only what stands from outside: exterior and back walls, roofs and gables, never the cut-away
        const inside = new Set(closed(t.hub).view.drawn.flatMap((b) => b.interior));
        expect(masked.some((m) => inside.has(m))).toBe(false);
        expect(masked.some((m) => /^roof_/.test(sheetOf(m)))).toBe(true);

        place(FAR_FRONT);
        expect(image.visible).toBe(false);
        place(IN_INN);
        expect(image.visible).toBe(false);
      });

      // review round 1 (I-9PN7X-5): a placeholder roof covers the player as the baked pieces do
      it("should show through a placeholder roof without art, as through a baked one", () => {
        const t = town(BARE);
        const { place, image, mask } = withBody(t, FAR_FRONT);
        const draw = vi.fn(() => mask);
        (mask as unknown as Record<string, unknown>).draw = draw;
        place(BEHIND_INN);
        expect(image.visible).toBe(true);
        const masked = draw.mock.calls.map((c) => (c as unknown[])[0] as Made);
        const [slab] = roof(t.hub, "inn");
        expect(slab.kind).toBe("container");
        expect(masked).toContain(slab);
      });

      it("should make one silhouette, for the player, never for an NPC or another player", () => {
        const t = town(BAKED);
        const { place } = withBody(t, BEHIND_INN);
        place({ x: 1000, y: 60 });
        // one silhouette: its body's copy, and its head's for a layered figure (FS-4X983 R20)
        expect(t.stage.made.filter((m) => m.kind === "image" && m.args[2] === "__DEFAULT")).toHaveLength(2);
      });
    });

    describe("the street hides while the player is indoors (owner's addition 1)", () => {
      /** Props placed from these sheets, out of every building (indoor dressing shares sheets). */
      const placed = (sheets: RegExp) =>
        vi
          .mocked(world.addProp)
          .mock.calls.map((call, i) => ({ sheet: call[2] as string, at: call[3] as { x: number; y: number }, i }))
          .filter((c) => sheets.test(c.sheet))
          .filter((c) => !BUILDINGS.some(([, x, y, w, h]) => c.at.x >= x && c.at.x <= x + w && c.at.y >= y && c.at.y <= y + h))
          .map((c) => vi.mocked(world.addProp).mock.results[c.i].value as { sprite: Made; light?: { intensity: number } });

      it("should hide every outdoor object by its footprint, lamps and their glow too, and keep the room's own", () => {
        const t = town(BAKED);
        closed(t.hub).drawScenery(TOWN);
        const outdoor = placed(/^(lamp_post|tree_|bush|brazier|barrel|cart|stall|crate|well|fence)/);
        const lamps = placed(/^lamp_post$/);
        expect(outdoor.length).toBeGreaterThan(5);
        expect(lamps.length).toBeGreaterThan(0);
        const glow = lamps[0].light!;
        const lit = glow.intensity;
        expect(lit).toBeGreaterThan(0);
        const halo = t.hub.lightMap!.add.mock.calls.find(([source]) => source === glow)?.[1] as () => boolean;
        expect(halo()).toBe(true);

        t.standIn(IN_INN);
        expect(outdoor.every((o) => !o.sprite.visible)).toBe(true);
        expect(glow.intensity).toBe(0);
        expect(halo()).toBe(false);
        // the Inn's own furnishings and indoor dressing stay
        expect(t.room("inn").parts.every((p) => p.visible)).toBe(true);

        t.standIn(OUTDOORS);
        expect(outdoor.every((o) => o.sprite.visible)).toBe(true);
        expect(glow.intensity).toBe(lit);
        expect(halo()).toBe(true);
      });

      it("should light a building's wall flames only while the player is inside it (§D.6)", () => {
        const t = town(BAKED);
        const flames = t.hub.lightMap!.add.mock.calls.filter(([, when]) => typeof when === "function");
        const walls = closed(t.hub).view.drawn.flatMap((b) => [...b.shared, ...b.interior]);
        expect(walls.length).toBeGreaterThan(0);
        // the store and the smithy keep their wall flames; the Inn's walls carry none
        const lights = (t.hub as unknown as { buildingLights: { house: { id: string }; source: { intensity: number } }[] })
          .buildingLights;
        const [id, inside, other] = lights.some((l) => l.house.id === "store")
          ? (["store", IN_STORE, IN_SMITHY] as const)
          : (["smithy", IN_SMITHY, IN_STORE] as const);
        const own = lights.filter((l) => l.house.id === id);
        expect(own.length).toBeGreaterThan(0);
        expect(own.every((l) => l.source.intensity === 0)).toBe(true);
        t.standIn(inside);
        expect(own.every((l) => l.source.intensity > 0)).toBe(true);
        const gate = flames.find(([source]) => source === own[0].source)?.[1] as () => boolean;
        expect(gate()).toBe(true);
        t.standIn(other);
        expect(own.every((l) => l.source.intensity === 0)).toBe(true);
        expect(gate()).toBe(false);
      });
    });
  });

  it("should face the fixed residents their work, and everyone else the viewer (R25)", () => {
    const { hub } = town(BAKED);
    expect(hub.npcs.get("smith")!.facing).toBe("n");
    expect(hub.npcs.get("drover")!.facing).toBe("w");
    expect(hub.npcs.get("cottar")!.facing).toBe("se");
  });

  it("should give the fixed residents the ambient plate and no sigil (R21)", () => {
    const { hub } = town(BAKED);
    for (const id of ["drover", "smith"]) {
      expect(hub.npcs.get(id)!.sigil).toBeUndefined();
      expect(hub.npcs.get(id)!.name.args[3]).toMatchObject({ color: toCss(palette.markerHub) });
    }
  });
});

const { TOWN_LINES } = await import("./townLines");

describe("HubScene the town folk talk (FS-B0H2D R27–R29)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const said = (stage: { made: Made[] }) =>
    stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
  const ROLES = Object.values(TOWN_LINES).flatMap((l) => (l.role ? [l.role] : []));

  /** An NPC as the server sends it: a fixed resident has no function. */
  const npc = (id: string, name: string, fn: string, x: number, y = 0) => [
    id,
    { state: { entity_id: id, name, function: fn, position: { x, y } }, pos: { x, y } },
  ] as const;

  /** Stands the player at the origin among these NPCs, in this order, and presses to talk. */
  function talkAmong(...npcs: ReturnType<typeof npc>[]) {
    const scene = hubOnStage();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    scene.hub.selfEntityID = "me";
    scene.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    scene.hub.npcs = new Map(npcs);
    scene.answer(scene.keys.e);
    return { ...scene, send };
  }

  it.each(Object.entries(TOWN_LINES))(
    "should let the %s tell their passages in order, the last offering only Farewell",
    (name, { role, passages }) => {
      const { hub, stage, keys, answer, choice } = talkAmong(npc("folk", name, "", 10));

      passages.forEach((passage, i) => {
        expect(said(stage)).toContain(passage);
        // only the passage now showing, never the one before or after
        for (const other of passages) if (other !== passage) expect(said(stage)).not.toContain(other);
        const last = i === passages.length - 1;
        expect(choice("farewell")).toBeDefined();
        expect(choice("on") !== undefined).toBe(!last);
        // Go on by its press: on the Smith's card E is the forge's (FS-3R0CV R3)
        if (!last) choice("on")!.handlers.pointerup();
      });

      for (const r of ROLES) expect(said(stage).includes(r)).toBe(r === role);
      answer(keys.e);
      expect(hub.dialogue).toBeUndefined();
    },
  );

  it.each([
    ["Alewife", "Keeper of the Inn"],
    ["Smith", "Keeper of the forge"],
  ])("should name the %s's work on the card: %s", (name, role) => {
    const { stage } = talkAmong(npc("folk", name, "", 10));
    expect(said(stage)).toContain(role);
  });

  it.each(["Drover", "Gravedigger", "Pilgrim"])("should give the patron %s no role", (name) => {
    const { stage } = talkAmong(npc("folk", name, "", 10));
    for (const role of [...ROLES, "Speaker for the town", "Keeper of the stores"])
      expect(said(stage)).not.toContain(role);
  });

  it("should start every telling at the first passage", () => {
    const { hub, stage, keys, answer, choice } = talkAmong(npc("folk", "Alewife", "", 10));
    const { passages } = TOWN_LINES.Alewife;
    answer(keys.e);
    expect(said(stage)).toContain(passages[1]);

    choice("farewell")?.handlers.pointerup();
    expect(hub.dialogue).toBeUndefined();

    answer(keys.e);
    expect(said(stage)).toContain(passages[0]);
    expect(said(stage)).not.toContain(passages[1]);
    expect(said(stage)).toContain("Go on  [E]");
    expect(said(stage)).toContain("Farewell  [Esc]");
  });

  // FS-3R0CV §A R1–R3 (I-3R0CV-1): the Smith offers his forge first on every passage of his telling
  describe("the Smith's forge (FS-3R0CV R1–R3)", () => {
    /** The choices of the card up now, in their order. */
    const choicesOf = (hub: { dialogue?: unknown }) =>
      (hub.dialogue as { dialogue: { choices: { id: string; label: string; act?: unknown }[] } }).dialogue.choices;

    it("should open his three passages as today, each with Show me the forge first, Go on turning the page", () => {
      const { hub, stage, choice } = talkAmong(npc("smith", "Smith", "", 10));
      const { passages } = TOWN_LINES.Smith;
      passages.forEach((passage, i) => {
        expect(said(stage)).toContain(passage);
        const last = i === passages.length - 1;
        expect(choicesOf(hub).map((c) => c.id)).toEqual(last ? ["forge", "farewell"] : ["forge", "on", "farewell"]);
        expect(choicesOf(hub)[0]).toMatchObject({ label: "Show me the forge", act: expect.any(Function) });
        if (!last) choice("on")!.handlers.pointerup();
      });
    });

    it.each(["Alewife", "Drover", "Cottar"])("should leave the %s's card without the offer", (name) => {
      const { hub } = talkAmong(npc("folk", name, "", 10));
      expect(choicesOf(hub).map((c) => c.id)).not.toContain("forge");
    });

    it.each([
      ["E", (t: ReturnType<typeof talkAmong>) => t.answer(t.keys.e)],
      ["Enter", (t: ReturnType<typeof talkAmong>) => t.answer(t.keys.enter)],
      ["its press", (t: ReturnType<typeof talkAmong>) => t.choice("forge")!.handlers.pointerup()],
    ])("should open the overlay in forge mode by %s, the card closing, sending nothing", (_way, pick) => {
      const t = talkAmong(npc("smith", "Smith", "", 10));
      pick(t);
      expect(t.hub.dialogue).toBeUndefined();
      expect(t.gear.openForge).toHaveBeenCalledTimes(1);
      expect(t.gear.forgeOpen()).toBe(true);
      expect(t.send).not.toHaveBeenCalled();
    });

    it("should open nothing on Esc, which dismisses his card", () => {
      const t = talkAmong(npc("smith", "Smith", "", 10));
      t.answer(t.keys.esc);
      expect(t.hub.dialogue).toBeUndefined();
      expect(t.gear.openForge).not.toHaveBeenCalled();
    });

    it("should play the pick's one sound as the forge opens, no second (R3)", () => {
      const scene = hubOnStage();
      vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const heard = hearOn(scene.hub as unknown as Record<string, unknown>);
      scene.hub.selfEntityID = "me";
      scene.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
      scene.hub.npcs = new Map([npc("smith", "Smith", "", 10)]);
      scene.answer(scene.keys.e);
      expect(heard()).toEqual(["dialog_open"]);
      scene.answer(scene.keys.e);
      expect(scene.gear.forgeOpen()).toBe(true);
      expect(heard()).toEqual(["menu_click"]);
    });

    // FS-3R0CV R17, as FS-VPD8Y § Change S6 holds the stash's: the walk keys are the overlay's
    it("should hold the player still while the forge is open, and walk on with W held as it closes (R17)", () => {
      const t = talkAmong(npc("smith", "Smith", "", 10));
      const frame = bareFrames(t.hub);
      const moves = () => t.send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
      t.answer(t.keys.e);
      expect(t.gear.forgeOpen()).toBe(true);
      t.keys.w.isDown = true;
      frame();
      frame();
      expect(moves()).toEqual([{ vx: 0, vy: 0 }]);

      t.press(t.keys.i);
      expect(t.gear.forgeOpen()).toBe(false);
      frame();
      expect(moves()).toEqual([
        { vx: 0, vy: 0 },
        { vx: 0, vy: -1 },
      ]);
    });
  });

  it("should give a name with no lines a resident's line and Leave, as before", () => {
    const { stage, choice } = talkAmong(npc("folk", "Cottar", "", 10));

    expect(choice("leave")).toBeDefined();
    expect(choice("on")).toBeUndefined();
    for (const { passages } of Object.values(TOWN_LINES))
      for (const passage of passages) expect(said(stage)).not.toContain(passage);
  });

  it("should keep the Elder and the Quartermaster as they were, whatever their name", () => {
    const warden = talkAmong(npc("w", "Alewife", "storyteller", 10));
    expect(said(warden.stage)).toContain(ELDER_TALE[0]);
    expect(said(warden.stage)).toContain("Speaker for the town");

    const quartermaster = talkAmong(npc("q", "Smith", "storekeeper", 10));
    expect(said(quartermaster.stage)).toContain("Keeper of the stores");
    expect(quartermaster.choice("on")).toBeUndefined();
  });

  it("should let the nearest NPC in range answer, not the first found (R28)", () => {
    const { stage } = talkAmong(
      npc("far", "Drover", "", 70),
      npc("out", "Pilgrim", "", 200),
      npc("near", "Alewife", "", 0, -30),
    );

    expect(said(stage)).toContain("ALEWIFE");
    expect(said(stage)).toContain(TOWN_LINES.Alewife.passages[0]);
    expect(said(stage)).not.toContain(TOWN_LINES.Drover.passages[0]);
  });

  it("should open nothing when no one stands in range", () => {
    const { hub } = talkAmong(npc("out", "Pilgrim", "", 81));
    expect(hub.dialogue).toBeUndefined();
  });

  it("should send nothing to the server to talk or to turn a page (R29)", () => {
    const { keys, answer, choice, send } = talkAmong(npc("folk", "Alewife", "", 10));
    answer(keys.e);
    answer(keys.e);
    choice("farewell")?.handlers.pointerup();

    expect(send).not.toHaveBeenCalled();
  });
});

// Leaving /game (the header's Trade link) destroys the game in the town: Phaser emits the scene's
// DESTROY only, after every plugin has destroyed itself (sceneEnd.standin.ts), and release's
// `this.input.setDefaultCursor("")` threw a TypeError on the input's nulled manager, which stopped
// the rest of the game's destroy (asked 2026-11-06).
describe("HubScene ending (game destroy on leaving /game)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * A queued hub on Phaser's stand-in, its end wired by `listenForEnd`, the call create() makes:
   * the plugins booted first, so they hear each end before the hub does.
   */
  function hubToEnd() {
    const queued = queuedHubOnStage();
    const { hub } = queued;
    const { add, cameras, time, scene } = hub as unknown as Record<string, object>;
    const systems = sceneSystems({ add, cameras, time, scene });
    Object.assign(hub, systems.scene);
    (hub as unknown as { listenForEnd(): void }).listenForEnd();
    return { ...queued, systems };
  }

  it("should let the visit go on a game destroy without asking the destroyed plugins anything", () => {
    const { systems, off } = hubToEnd();

    expect(() => systems.destroy()).not.toThrow();
    expect(systems.touched).toEqual([]);
    // what lives past the game is still handed back
    expect(off).toHaveBeenCalledWith("queue_status");
    expect(off).toHaveBeenCalledWith("world_left");
  });

  // the menus wear the bone hand too, so the town leaves it behind (FS-KYPQ9 § Change: The pressed
  // hand, and the hand on the menus, P7)
  it("should leave the bone hand, not the browser's cursor, on a stop", () => {
    const { systems } = hubToEnd();
    systems.input.manager!.defaultCursor = "url(hand) 6 1, default";

    systems.shutdown();

    expect(systems.input.manager?.defaultCursor).toBe("url(hand) 6 1, default");
  });

  // Phaser's stop destroys the hub's keys and keeps their captures, the game's: E, I, B, 3 and the
  // rest would have their default prevented on the page through the next world (sceneEnd.ts).
  it("should hand back the captures its keys made on a stop", () => {
    const { hub, systems } = hubToEnd();
    (hub as unknown as { bindInput(): void }).bindInput();
    expect(systems.input.manager?.captures.length).toBeGreaterThan(0);

    systems.shutdown();

    expect(systems.input.manager?.captures).toEqual([]);
  });

});

// Reported 2026-11-12: a player who died in a run with a movement key held ran on by themselves in
// the town, no key held. The server routes a move by the player's record, and the run's end moves
// the record to the town before the client hears of it: the run's last frames, sent while the key
// was held and the death was on its way, walk the town body. The town sent only on a change from
// what it last sent, which on its first frame is "still", so with no key held it never stopped it.
describe("HubScene the first frame of a visit (stuck walking after a death with a key held)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A start of the town, its socket wired as the server reads it: the body walks the last move. */
  function visit() {
    vi.spyOn(socketManager, "on").mockImplementation(() => {});
    const stage = hubOnStage();
    const hub = stage.hub as unknown as MenuHub & { init(data?: { arrival?: boolean }): void };
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move);
    /** What the town body walks: the last move on the wire, whichever world sent it. */
    const body = () => moves().at(-1)?.[1];
    /** The run's last frames with the key held, landing on the town body after the run's end. */
    const runStride = () => socketManager.sendMessage(ActionType.Move, { vx: 1, vy: 0 });
    return { ...stage, hub, send, moves, body, runStride };
  }

  it("should stop the body on its first frame with no key held, after a stride the run sent", () => {
    const { hub, body, runStride } = visit();
    runStride();

    hub.init({ arrival: false });
    hub.update(0, 16);

    expect(body()).toEqual({ vx: 0, vy: 0 });
  });

  it("should stop it on a return too, though the visit before ended standing still", () => {
    const { hub, keys, body, runStride } = visit();
    // the visit before: a walk, stopped, then into the Spire
    keys.w.isDown = true;
    hub.update(0, 16);
    keys.w.isDown = false;
    hub.update(0, 16);
    hub.release("shutdown");
    runStride();

    hub.init({ arrival: false });
    hub.update(0, 16);

    expect(body()).toEqual({ vx: 0, vy: 0 });
  });

  it.each([
    { held: false, first: "that stop", move: { vx: 0, vy: 0 } },
    { held: true, first: "the key held into the visit", move: { vx: 0, vy: -1 } },
  ])("should send $first as its first move once, and nothing more on later frames", ({ held, move }) => {
    const { hub, keys, moves, runStride } = visit();
    runStride();

    hub.init({ arrival: false });
    keys.w.isDown = held;
    hub.update(0, 16);
    hub.update(0, 16);
    hub.update(0, 16);

    expect(moves().slice(1)).toEqual([[ActionType.Move, move]]);
  });
});

const { artLoaderStandin, shippedManifest, RESIDENT_ART_PAGES } = await import("@/render/art/artLoader.standin");
const { atlasTextureKey } = await import("@/render/art/library");

describe("HubScene art loading (FS-C4JWH §B R7)", () => {

  it("should queue the folk and nothing else, the resident art being loaded", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    hub.preload();

    expect(art.queued).toEqual([atlasTextureKey("folk-0"), atlasTextureKey("folk-1")]);
  });

  it("should evict the run's creatures and boss once its load completes (FS-C4JWH §C R11)", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: [...RESIDENT_ART_PAGES, "creatures-0", "creatures-1", "boss-0", "boss-1"].map(atlasTextureKey),
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    art.boot({ preload: () => hub.preload() });

    expect(art.textures.removed.sort()).toEqual(["boss-0", "boss-1", "creatures-0", "creatures-1"].map(atlasTextureKey));
    expect(art.textures.exists(atlasTextureKey("folk-0"))).toBe(true);
  });

  it("should show the torch bar over folk still downloading at 300 ms, gone before create, then fade the hub in (FS-C4JWH §D R17, A1)", () => {
    vi.useFakeTimers();
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };
    let atCreate: boolean[] = [];

    art.boot({ preload: () => hub.preload(), create: () => (atCreate = art.drawn.map((d) => d.destroyed)) }, undefined, {
      hold: true,
    });
    vi.advanceTimersByTime(299);
    expect(art.drawn).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(art.drawn.filter((d) => d.kind === "text").map((d) => d.args[2])).toEqual([
      "LIGHTING THE TORCH",
      "THE SPIRE IS WAITING",
    ]);
    art.finish();
    vi.runAllTimers();
    vi.useRealTimers();

    expect(atCreate.length).toBeGreaterThan(0);
    expect(atCreate.every(Boolean)).toBe(true);
    expect(art.camera.fades.filter((f) => f.startsWith("fade"))).toEqual([
      "fadeIn(150, 18, 18, 18)",
      "fadeOut(150, 18, 18, 18)",
      "fadeIn(200, 18, 18, 18)",
    ]);
  });

  it("should show no bar over folk that come within 300 ms, and fade the hub in (FS-C4JWH A1.1, A1.4)", () => {
    vi.useFakeTimers();
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };
    const create = vi.fn();

    art.boot({ preload: () => hub.preload(), create }, undefined, { hold: true });
    vi.advanceTimersByTime(120);
    art.finish();
    vi.runAllTimers();
    vi.useRealTimers();

    expect(art.drawn).toEqual([]);
    expect(create).toHaveBeenCalledOnce();
    expect(art.camera.fades).toEqual(["fadeIn(200, 18, 18, 18)", "reset"]);
  });

  it("should show no bar when the folk are already loaded (FS-C4JWH §D R17)", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: [...RESIDENT_ART_PAGES, "folk-0"].map(atlasTextureKey),
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    art.boot({ preload: () => hub.preload() });

    expect(art.drawn).toEqual([]);
  });
});

const { CONFESSOR_LINE, PRICE_LINE, POINTS_RETURNED, priceLine } = await import("./confessorCards");
const { RESET_PASSIVE_TREE, RESET_WAIT_MS } = await import("@/ui/passiveResetCommands");
const { useGameStore: gameStoreForResets } = await import("@/stores/gameStore");

// FS-8RZ51 § Change: A reset at the Confessor, U31–U35, U37 (I-8RZ51-29): his two cards, the price on
// its own line, and the reset [Yes] sends and waits on.
describe("HubScene the Confessor's reset (FS-8RZ51 § Change: A reset at the Confessor, U31–U35)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const said = (stage: { made: Made[] }) =>
    stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
  /** Whether `text` passed by as a notice in the hub, off his card. */
  const passing = (stage: { made: Made[] }, text: string) =>
    stage.made.some((m) => m.kind === "text" && m.args[2] === text && m.depth === 1000);
  /** The choices of the card up now, in their order. */
  const choicesOf = (hub: { dialogue?: unknown }) =>
    (hub.dialogue as { dialogue: { choices: { id: string; label: string; register: string; sound?: string }[] } }).dialogue
      .choices;
  const lineOf = (hub: { dialogue?: unknown }) => (hub.dialogue as { dialogue: { line: string } }).dialogue.line;
  const HELD = { "warrior.r1": 1, "warrior.t6a": 1 };

  /**
   * The town listening for its replies, the player at the origin beside the Confessor, each state's
   * own part handed in by `own`; `talk` presses E at him.
   */
  function atTheChapel(own: Record<string, unknown> = { passive_ranks: HELD, passive_reset_price: 0 }) {
    const t = queuedHubOnStage();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    Object.assign(t.hub, { placePlayer: vi.fn(), renderStructures: vi.fn(), drawScenery: vi.fn(), renderNPCs: vi.fn() });
    const render = (player: Record<string, unknown>) =>
      t.hub.renderState({
        world_type: "hub",
        current_player: { entity_id: "me", username: "Brand", class: "warrior", position: { x: 0, y: 0 }, ...player },
        other_players: [],
        walls: [],
        gates: [],
      });
    render(own);
    t.hub.selfEntityID = "me";
    t.hub.views = new Map([["me", { pos: { x: 0, y: 0 } }]]);
    t.hub.npcs = new Map([
      ["f", { state: { entity_id: "f", name: "Confessor", function: "confessor", position: { x: 10, y: 0 } }, pos: { x: 10, y: 0 } }],
    ]);
    const talk = () => t.answer(t.keys.e);
    const pick = (id: string) => t.choice(id)!.handlers.pointerup();
    const resets = () =>
      t.send.mock.calls.filter(([action]) => action === RESET_PASSIVE_TREE).map(([, payload]) => payload as { reset_id: string; price: number });
    /** The 10 s waits set on the scene's clock, by their callbacks. */
    const waits = () => (t.hub.time.delayedCall.mock.calls as [number, () => void][]).filter(([ms]) => ms === RESET_WAIT_MS);
    /** The server refusing a reset, answering `resetId`: the last one sent unless the test says another. */
    const refuseReset = (words: string, reason: string, resetId = resets().at(-1)?.reset_id ?? "") =>
      t.refuse(RESET_PASSIVE_TREE, words, reason, { message: words, reason, reset_id: resetId });
    /** What the town hands the UI scene, as it shows each dialogue (FS-TQZ5J A2 R29). */
    const shown: (import("@/ui/uiBridge").ShownDialogue | null)[] = [];
    t.ui().bridge.onScreen({ dialogue: (d) => void shown.push(d) });
    /** Whether the option `id` was last drawn pressable. */
    const drawnEnabled = (id: string) => shown.at(-1)?.options.find((o) => o.id === id)?.enabled;
    return { ...t, render, talk, pick, resets, waits, refuseReset, drawnEnabled };
  }

  /** At his price card: talked to, [Unlearn my path] picked. */
  function atThePrice(own?: Record<string, unknown>) {
    const t = atTheChapel(own);
    t.talk();
    t.pick("unlearn");
    return t;
  }

  it("should open his card on talk: his role, his line, [Unlearn my path] and [Farewell], no [Listen] (U31)", () => {
    const { hub, stage, talk } = atTheChapel();
    talk();
    expect(said(stage)).toContain(TOWN_LINES.Confessor.role);
    expect(said(stage)).toContain(CONFESSOR_LINE);
    expect(CONFESSOR_LINE).toBe("The Spire wrote a path into you. I can unwrite it.\nKneel, and forget what you have learned.");
    expect(choicesOf(hub).map((c) => [c.id, c.label, c.register])).toEqual([
      ["unlearn", "Unlearn my path", "actionable"],
      ["farewell", "Farewell", "cancel"],
    ]);
    // his telling stays in townLines, untold here (U31)
    for (const passage of TOWN_LINES.Confessor.passages) expect(said(stage)).not.toContain(passage);
  });

  it.each([
    ["nothing is held", { passive_ranks: {}, passive_reset_price: 0 }],
    ["the price is not on the wire", { passive_ranks: HELD }],
  ])("should show [Unlearn my path] but let it do nothing when %s (U32)", (_why, own) => {
    const { hub, stage, talk, pick, choice, drawnEnabled } = atTheChapel(own);
    talk();
    expect(choice("unlearn")).toBeDefined();
    // drawn dimmed, as what goes to the UI scene says
    expect(drawnEnabled("unlearn")).toBe(false);
    expect(drawnEnabled("farewell")).toBe(true);
    pick("unlearn");
    expect(said(stage)).toContain(CONFESSOR_LINE);
    expect(lineOf(hub)).toBe(CONFESSOR_LINE);
  });

  it("should turn [Unlearn my path] to his price line, the price on its own line below, then [Yes] [No] (U33)", () => {
    const { hub, stage } = atThePrice({ passive_ranks: HELD, passive_reset_price: 0 });
    expect(lineOf(hub)).toBe("Every path unlearned has its price.\n\nPrice: 0 gold");
    expect(lineOf(hub)).toBe(`${PRICE_LINE}\n\n${priceLine(0)}`);
    expect(said(stage)).not.toContain(CONFESSOR_LINE);
    expect(choicesOf(hub).map((c) => [c.id, c.label, c.register, c.sound])).toEqual([
      ["yes", "Yes", "actionable", "confirm"],
      ["no", "No", "cancel", undefined],
    ]);
  });

  it("should show the price the state says as the card opens (U33; Edge States: the price changes)", () => {
    const t = atTheChapel({ passive_ranks: HELD, passive_reset_price: 0 });
    t.talk();
    t.render({ passive_ranks: HELD, passive_reset_price: 40 });
    t.pick("unlearn");
    expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\nPrice: 40 gold`);
  });

  it("should turn [No] back to his first card", () => {
    const { hub, pick, resets } = atThePrice();
    pick("no");
    expect(lineOf(hub)).toBe(CONFESSOR_LINE);
    expect(choicesOf(hub).map((c) => c.id)).toEqual(["unlearn", "farewell"]);
    expect(resets()).toEqual([]);
  });

  it("should send one reset_passive_tree with a UUID reset id and the price shown, and nothing on a second press (U34)", () => {
    const { hub, pick, resets } = atThePrice({ passive_ranks: HELD, passive_reset_price: 0 });
    pick("yes");
    pick("yes");
    expect(resets()).toHaveLength(1);
    expect(resets()[0]).toEqual({ reset_id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), price: 0 });
    // the card stays up while it waits
    expect(lineOf(hub)).toBe(`${PRICE_LINE}\n\n${priceLine(0)}`);
  });

  it("should send nothing from his first card or by talking", () => {
    const { talk, resets } = atTheChapel();
    talk();
    expect(resets()).toEqual([]);
  });

  it("should mint a new reset id each time the price card opens, [No] and back again (U10, U33)", () => {
    const t = atThePrice();
    t.pick("yes");
    t.refuseReset("The price has changed.", "price_changed");
    t.pick("no");
    t.pick("unlearn");
    t.pick("yes");
    const [first, second] = t.resets();
    expect(second.reset_id).not.toBe(first.reset_id);
  });

  // the active character's specialization follows every own state at the socket (SocketManager.test.ts, U36)
  it("should close the card on a state with no rank held and say the points are returned (U34)", () => {
    const t = atThePrice();
    t.pick("yes");
    // a state before the reset lands changes nothing
    t.render({ passive_ranks: HELD, passive_reset_price: 0, specialization: "berserker" });
    expect(t.hub.dialogue).toBeDefined();

    t.render({ passive_ranks: {}, passive_reset_price: 0 });
    expect(t.hub.dialogue).toBeUndefined();
    expect(passing(t.stage, POINTS_RETURNED)).toBe(true);
    expect(POINTS_RETURNED).toBe("Your points are returned.");
  });

  it.each([
    ["failed", "Could not reset. Try again."],
    ["purse_unanswered", "Your purse did not answer. Try again."],
    ["queued", "Leave the queue to reset."],
    ["not_in_town", "Paths are unlearned in town."],
  ])("should redraw his card with a %s refusal's words, [Yes] re-sending the same reset id (U17, U34)", (reason, words) => {
    const t = atThePrice({ passive_ranks: HELD, passive_reset_price: 0 });
    t.pick("yes");
    t.refuseReset(words, reason);
    expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n${words}\n\n${priceLine(0)}`);
    expect(said(t.stage)).toContain(lineOf(t.hub));
    expect(passing(t.stage, words)).toBe(false);
    t.pick("yes");
    const [first, again] = t.resets();
    expect(again).toEqual(first);
  });

  it.each([
    ["nothing_held", "Nothing to unlearn."],
    ["price_changed", "The price has changed."],
    ["not_enough_gold", "Your purse is too light for this penance."],
    ["refunded", "Could not reset. Your gold is returned."],
  ])("should redraw his card with a %s refusal's words, [Yes] held until a new card (U34)", (reason, words) => {
    const t = atThePrice();
    t.pick("yes");
    t.refuseReset(words, reason);
    expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n${words}\n\n${priceLine(0)}`);
    t.pick("yes");
    expect(t.resets()).toHaveLength(1);
    t.pick("no");
    t.pick("unlearn");
    t.pick("yes");
    expect(t.resets()).toHaveLength(2);
  });

  it("should draw [Unlearn my path] pressable with ranks held and a price (U32)", () => {
    const { talk, drawnEnabled } = atTheChapel({ passive_ranks: HELD, passive_reset_price: 0 });
    talk();
    expect(drawnEnabled("unlearn")).toBe(true);
  });

  // Review fix round 1: [No] and his price card again mints a new id; the older send's answer is not this card's.
  it.each([
    ["failed", "Could not reset. Try again."],
    ["not_enough_gold", "Your purse is too light for this penance."],
  ])("should never redraw a reopened card with an older card's %s refusal, only release its [Yes] (U34)", (reason, words) => {
    const t = atThePrice();
    t.pick("yes");
    const [first] = t.resets();
    t.pick("no");
    t.pick("unlearn");
    // the older send still waits: the new card's [Yes] is drawn held
    expect(t.drawnEnabled("yes")).toBe(false);

    t.refuseReset(words, reason, first.reset_id);

    expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\n${priceLine(0)}`);
    expect(said(t.stage)).not.toContain(`${PRICE_LINE}\n${words}\n\n${priceLine(0)}`);
    expect(passing(t.stage, words)).toBe(false);
    expect(t.drawnEnabled("yes")).toBe(true);
    t.pick("yes");
    const [, second] = t.resets();
    expect(second.reset_id).not.toBe(first.reset_id);
  });

  it("should keep a reopened card up, its [Yes] released, when an older card's send gives up (U34)", () => {
    const t = atThePrice();
    t.pick("yes");
    t.pick("no");
    t.pick("unlearn");
    expect(t.drawnEnabled("yes")).toBe(false);

    t.waits()[0][1]();

    expect(t.hub.dialogue).toBeDefined();
    expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\n${priceLine(0)}`);
    expect(t.drawnEnabled("yes")).toBe(true);
    t.pick("yes");
    const [first, second] = t.resets();
    expect(second.reset_id).not.toBe(first.reset_id);
    // the reopened card's own wait is its own
    expect(t.waits()).toHaveLength(2);
  });

  // the review of I-6J5F3-2 (finding 4): the town's dialogue set to none goes through the card's close, so the
  // UI scene's card is taken down and his reset id let go with it, never left drawn
  it("should take his card down, its reset let go, as the town's dialogue is set to none", () => {
    const t = atThePrice();
    const shown: unknown[] = [];
    t.ui().bridge.onScreen({ dialogue: (d) => void shown.push(d) });
    t.pick("yes");

    (t.hub as unknown as { dialogue?: unknown }).dialogue = undefined;

    expect(shown.at(-1)).toBeNull();
    t.refuseReset("Leave the queue to reset.", "queued");
    expect(passing(t.stage, "Leave the queue to reset.")).toBe(true);
  });

  it("should say a refusal in passing once his card has closed (U34)", () => {
    const t = atThePrice();
    t.pick("yes");
    t.answer(t.keys.esc);
    expect(t.hub.dialogue).toBeUndefined();
    t.refuseReset("Leave the queue to reset.", "queued");
    expect(passing(t.stage, "Leave the queue to reset.")).toBe(true);
  });

  it("should never let a reset's refusal reach the session's fatal handler (U35)", () => {
    // the real socket's routing: a refusal no one claims goes to the global handler
    const { hub } = hubOnStage();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fatal = vi.fn();
    socketManager.setOnMessageError(fatal);
    hub.listenForQueue();
    const words = "Nothing to unlearn.";
    (socketManager as unknown as { dispatch(data: unknown): void }).dispatch({
      action: RESET_PASSIVE_TREE,
      error: words,
      payload: { message: words, reason: "nothing_held" },
    });
    hub.release("shutdown");
    socketManager.setOnMessageError(() => {});
    expect(fatal).not.toHaveBeenCalled();
  });

  it("should claim the reset's refusals with the town's other replies, and hand them back as it leaves (U35)", () => {
    const t = atTheChapel();
    expect(t.offError).not.toHaveBeenCalledWith(RESET_PASSIVE_TREE);
    t.hub.release("shutdown");
    expect(t.offError).toHaveBeenCalledWith(RESET_PASSIVE_TREE);
  });

  it("should close his card after 10 s with neither, saying nothing, its reset id gone (U34)", () => {
    const t = atThePrice();
    t.pick("yes");
    expect(t.waits()).toHaveLength(1);
    const madeBefore = t.stage.made.length;
    t.waits()[0][1]();
    expect(t.hub.dialogue).toBeUndefined();
    expect(t.stage.made.slice(madeBefore).some((m) => m.depth === 1000)).toBe(false);
    // a late empty state is no news: no notice
    t.render({ passive_ranks: {}, passive_reset_price: 0 });
    expect(passing(t.stage, POINTS_RETURNED)).toBe(false);
  });

  // FS-8RZ51 § Change: Reset price by points spent, P14, P15, P17 (I-8RZ51-34): the price is the points
  // held, above 0 for anyone who can reset; the card reads it as it opens and keeps it with its reset id.
  describe("at a price above 0 (§ Change: Reset price by points spent, P14–P17)", () => {
    const own = (price: number, ranks: Record<string, number> = HELD) => ({ passive_ranks: ranks, passive_reset_price: price });
    /** A point more spent than `HELD`, as a spend in town leaves the next state. */
    const ONE_MORE = { ...HELD, "warrior.r2": 1 };

    it("should read \"Price: 12 gold\" and send reset_passive_tree with that price on [Yes] (P14)", () => {
      const t = atThePrice(own(12));
      expect(lineOf(t.hub)).toBe("Every path unlearned has its price.\n\nPrice: 12 gold");
      t.pick("yes");
      expect(t.resets()).toEqual([{ reset_id: expect.any(String), price: 12 }]);
    });

    it("should show and send the higher price, under a new reset id, on an opening after the state's price rose (P14, P15)", () => {
      const t = atThePrice(own(12));
      t.pick("yes");
      t.refuseReset("Your purse is too light for this penance.", "not_enough_gold");
      t.pick("no");
      t.render(own(13, ONE_MORE));
      t.pick("unlearn");
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\nPrice: 13 gold`);
      t.pick("yes");
      const [first, second] = t.resets();
      expect(first.price).toBe(12);
      expect(second.price).toBe(13);
      expect(second.reset_id).not.toBe(first.reset_id);
    });

    it("should keep an open card at the price it opened at, and re-send that id and price after a failed refusal (P15)", () => {
      const t = atThePrice(own(12));
      // a point spent while the card is up, before any [Yes]: the card is not redrawn
      t.render(own(13, ONE_MORE));
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\nPrice: 12 gold`);
      t.pick("yes");
      t.render(own(14, { ...ONE_MORE, "warrior.r3": 1 }));
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\nPrice: 12 gold`);

      t.refuseReset("Could not reset. Try again.", "failed");
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\nCould not reset. Try again.\n\nPrice: 12 gold`);
      t.pick("yes");

      const [first, again] = t.resets();
      expect(first.price).toBe(12);
      expect(again).toEqual(first);
    });

    it("should hold [Yes] on a card whose price went stale, a new card showing the new price (P15; Edge States: a point spent while the card is open)", () => {
      const t = atThePrice(own(12));
      t.render(own(13, ONE_MORE));
      t.pick("yes");
      t.refuseReset("The price has changed.", "price_changed");
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\nThe price has changed.\n\nPrice: 12 gold`);
      t.pick("yes");
      expect(t.resets()).toHaveLength(1);
      t.pick("no");
      t.pick("unlearn");
      expect(lineOf(t.hub)).toBe(`${PRICE_LINE}\n\nPrice: 13 gold`);
    });

    it("should close a waiting card as landed on a state with no rank and price 0, no refusal heard (P11, P17)", () => {
      const t = atThePrice(own(12));
      t.pick("yes");
      t.render(own(0, {}));
      expect(t.hub.dialogue).toBeUndefined();
      expect(passing(t.stage, POINTS_RETURNED)).toBe(true);
    });

    it("should leave [Unlearn my path] dimmed with no rank held, the price 0 (P17, U32)", () => {
      const t = atTheChapel(own(0, {}));
      t.talk();
      expect(t.drawnEnabled("unlearn")).toBe(false);
    });
  });

  // FS-8RZ51 § Change: Reset price by points spent, P16 (I-8RZ51-35): the state that lands a waiting
  // reset says so to the game's store, which the town's gear watches to read its purse line again
  // (`gearPieces.test.ts`); nothing else does.
  describe("the gold line's read as a reset lands (§ Change: Reset price by points spent, P16)", () => {
    const own = (price: number, ranks: Record<string, number> = HELD) => ({ passive_ranks: ranks, passive_reset_price: price });
    const landed = () => gameStoreForResets.getState().resetsLanded;

    it("should say a reset landed once, on the state that ends the wait, and not on the states after", () => {
      const t = atThePrice(own(12));
      const before = landed();
      t.pick("yes");
      t.render(own(12));
      expect(landed()).toBe(before);

      t.render(own(0, {}));
      expect(landed()).toBe(before + 1);
      t.render(own(0, {}));
      expect(landed()).toBe(before + 1);
    });

    it("should say so with his card already closed while the reset waited", () => {
      const t = atThePrice(own(12));
      const before = landed();
      t.pick("yes");
      t.answer(t.keys.esc);
      expect(t.hub.dialogue).toBeUndefined();

      t.render(own(0, {}));

      expect(landed()).toBe(before + 1);
    });

    it.each([
      ["failed", "Could not reset. Try again."],
      ["refunded", "Could not reset. Your gold is returned."],
      ["not_enough_gold", "Your purse is too light for this penance."],
      ["nothing_held", "Nothing to unlearn."],
    ])("should say nothing landed on a %s refusal", (reason, words) => {
      const t = atThePrice(own(12));
      const before = landed();
      t.pick("yes");
      t.refuseReset(words, reason);
      expect(landed()).toBe(before);
    });

    it("should say nothing landed when the wait lapses, nor on an empty state after it", () => {
      const t = atThePrice(own(12));
      const before = landed();
      t.pick("yes");
      t.waits()[0][1]();
      t.render(own(0, {}));
      expect(landed()).toBe(before);
    });

    it("should say nothing landed on a state with empty ranks while no reset waits", () => {
      const t = atThePrice(own(12));
      const before = landed();
      t.render(own(0, {}));
      expect(landed()).toBe(before);
    });
  });

  it("should hold the player still across both cards and the wait (FS-TQZ5J § Change: A conversation holds the player still)", () => {
    const t = atTheChapel();
    const frame = bareFrames(t.hub);
    const moves = () => t.send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, payload]) => payload);
    t.talk();
    t.pick("unlearn");
    t.pick("yes");
    t.keys.w.isDown = true;
    frame();
    frame();
    // the visit's first frame, its stop, is behind it: W held under his cards sends nothing
    expect(moves()).toEqual([]);
    expect(t.hub.dialogue).toBeDefined();
  });
});

const { withSpecLooks } = await import("@/render/art/artLoader.standin");
const { useGameStore: gameStoreForLooks } = await import("@/stores/gameStore");

// FS-1J1CB R20, R23 (ADR-0088 Decisions 3, 5): the player's own spec look comes with the town's
// preload, read from the selected character; any other look group goes at the load.
describe("HubScene spec looks (FS-1J1CB R20, R23)", () => {
  const enterAs = (specialization?: string) =>
    gameStoreForLooks.setState({
      characters: [
        { id: "c1", name: "Wren", className: "archer", level: 20, experience: 0, levelFloor: 0, specialization, ...classDefaults("archer"), createdAt: "" },
      ],
      activeCharacterId: "c1",
    });
  afterEach(() => gameStoreForLooks.setState({ characters: [], activeCharacterId: null }));

  const looksArt = (textures: string[] = []) =>
    artLoaderStandin({
      manifest: withSpecLooks(shippedManifest(), "archer_hunter", "knight_berserker"),
      cachedManifest: true,
      textures: [...RESIDENT_ART_PAGES, ...textures].map(atlasTextureKey),
    });

  it("should queue a Hunter's own look with the folk, and no other look", () => {
    enterAs("hunter");
    const art = looksArt();
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    hub.preload();

    // the set, not the order: pages queue in the manifest's order, which a baked look joins
    // the look's whole figure, and its layered figures' bodies and default heads after it (FS-4X983 R24, R25)
    // and the player's own head's group: the archer's backfilled hairstyle is not Human's default (R28)
    expect(art.queued.sort()).toEqual(["folk-0", "folk-1", "archer_hunter-0", "archer_hunter-1", "archer_hunter-2", "archer_hunter-3", "head_archer_hunter_f_human-0"].map(atlasTextureKey).sort());
  });

  it("should queue no look for a character with no specialization (R18)", () => {
    enterAs(undefined);
    const art = looksArt();
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    hub.preload();

    expect(art.queued).toEqual([atlasTextureKey("folk-0"), atlasTextureKey("folk-1")]);
  });

  it("should keep the own look across the switch and evict another's, animations first (R23)", () => {
    enterAs("hunter");
    const art = looksArt(["folk-0", "archer_hunter-0", "knight_berserker-0"]);
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    art.boot({ preload: () => hub.preload() });

    expect(art.textures.removed).toEqual([atlasTextureKey("knight_berserker-0")]);
    expect(art.textures.exists(atlasTextureKey("archer_hunter-0"))).toBe(true);
  });
});

const { VILLAGE_TRACK, MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, MUSIC_LEVEL_RAMP_MS } = await import("@/audio/worldMusic");
/** The town's track's key (FS-28DDG § Change: The tower's music on every floor of a run, W1). */
const MUSIC_KEY = VILLAGE_TRACK.key;
const { CHAPEL_TRACK, INN_TRACK } = await import("@/audio/townMusic");
const { HUB_CHAPEL, HUB_INN } = await import("@/render/world/hubInteriors");
const { MUSIC_DEFAULT_LEVEL, MUSIC_SETTING_KEY, musicGain } = await import("@/audio/musicSetting");
const { hearWorld } = await import("@/ui/uiSceneSounds.standin");
const { UI_EFFECTS, uiSoundKey } = await import("@/audio/uiSounds");

// The town's music is the hub's own load, beside its art, so the torch bar counts it and no other
// scene pays for it (FS-28DDG R12, R13).
describe("HubScene music loading (FS-28DDG R12–R14)", () => {
  const residentArt = () =>
    artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });

  it("should queue the village m4a then ogg, then the chapel's and the Inn's m4a, beside the folk", () => {
    const art = residentArt();
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    hub.preload();

    expect(art.queuedAudio).toEqual([
      { key: MUSIC_KEY, url: ["/audio/music/village.m4a", "/audio/music/village.ogg"] },
      { key: CHAPEL_TRACK.key, url: ["/audio/music/chapel.m4a"] },
      { key: INN_TRACK.key, url: ["/audio/music/inn.m4a"] },
    ]);
    expect(art.queued).toEqual([atlasTextureKey("folk-0"), atlasTextureKey("folk-1")]);
  });

  it("should skip the download while the tracks are still cached", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
      audio: [MUSIC_KEY, CHAPEL_TRACK.key, INN_TRACK.key],
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };

    hub.preload();

    expect(art.queuedAudio).toEqual([]);
  });

  it("should enter the hub as without music when the track fails to load", () => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
      failing: [MUSIC_KEY],
    });
    const hub = Object.assign(new HubScene(), art.scene) as unknown as { preload(): void };
    const create = vi.fn();

    art.boot({ preload: () => hub.preload(), create });

    expect(create).toHaveBeenCalledOnce();
    expect(art.audio.has(MUSIC_KEY)).toBe(false);
  });
});

/** A sound as the hub's music plays it, recording its volumes, plays, stops and destroy. */
function recordingSound() {
  const sound = {
    volumes: [] as number[],
    calls: [] as string[],
    set volume(value: number) {
      sound.volumes.push(value);
    },
    play: () => (sound.calls.push("play"), true),
    stop: () => (sound.calls.push("stop"), true),
    destroy: () => void sound.calls.push("destroy"),
  };
  return sound;
}

// HubScene only says the hub was entered or left; the music module owns the rest, on the game's
// step, which goes on after the hub has stopped (FS-28DDG R3, R20).
describe("HubScene music (FS-28DDG R1–R3, R20, R21)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function hubWithSound() {
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    const onStage = hubOnStage();
    const audio = new Set([MUSIC_KEY]);
    const sound = recordingSound();
    const add = vi.fn(() => sound);
    const events = new EventEmitter();
    const settings = { status: 5 };
    Object.assign(onStage.hub, {
      cache: {
        audio: {
          exists: (key: string) => audio.has(key),
          remove: (key: string) => void audio.delete(key),
        },
      },
      sound: { add, locked: false, context: { state: "running" } },
      game: { events },
      sys: { settings },
    });
    const hub = onStage.hub as unknown as {
      enterMusic(): void;
      release(end: "shutdown" | "destroy"): void;
      update(time: number, delta: number): void;
      menu?: unknown;
    };
    /** The game steps on, in 16 ms frames. */
    const step = (ms: number) => {
      for (let t = 0; t < ms; t += 16) events.emit("step", t, 16);
    };
    return { ...onStage, hub, audio, sound, add, step, settings };
  }

  /** This browser's store, as `window.localStorage`, holding `held` under the music's key. */
  function browserStore(held: string | null) {
    const kept = new Map<string, string>(held === null ? [] : [[MUSIC_SETTING_KEY, held]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      },
    });
    return kept;
  }

  /** Whether the OPTIONS panel, or the ESC menu, is drawn now. */
  const panelOpen = (made: Made[]) => made.some((m) => m.name === "options-music-up" && !m.destroyed);
  const menuOpen = (made: Made[]) => made.some((m) => m.name === "menu-change" && !m.destroyed);

  describe("the ESC menu's Options and the OPTIONS panel (FS-28DDG § Change: Music volume in an Options panel)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** The town at the default level, its fade-in done, with the panel opened from the menu by `how`. */
    function inThePanel(how: "number" | "click" = "number", held: string | null = null) {
      const kept = browserStore(held);
      const music = hubWithSound();
      const { hub, step, keys, press, option } = music;
      hub.enterMusic();
      step(MUSIC_FADE_IN_MS);
      press(keys.esc);
      if (how === "number") press(keys.two);
      else option("options")?.handlers.pointerup();
      return { ...music, kept };
    }

    it.each(["number", "click"] as const)(
      "should close the menu and open the shared panel in its slot on Options (a %s), every menu guard holding (C3, C8)",
      (how) => {
        const { hub, stage } = inThePanel(how);

        expect(menuOpen(stage.made)).toBe(false);
        expect(panelOpen(stage.made)).toBe(true);
        expect(menuOver(hub)).toBeDefined();
        expect((menuOver(hub) as unknown as Made).kind).toBe("container");
        const words = stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => m.args[2]);
        expect(words).toEqual(expect.arrayContaining(["OPTIONS", "Music", "Back  [Esc]"]));
      },
    );

    it("should number Options [3] while queued, after Leave the queue's [2]", () => {
      browserStore(null);
      const { hub, keys, press, stage } = hubWithSound();
      hub.enterMusic();
      (hub as unknown as { queued: boolean }).queued = true;
      press(keys.esc);
      const label = stage.made.find((m) => m.name === "menu-options-label" && !m.destroyed)?.children[0];
      expect(label?.args[2]).toBe("Options  [3]");

      press(keys.three);
      expect(panelOpen(stage.made)).toBe(true);
    });

    it("should hand the panel the fullscreen the page lent its game, so OPTIONS has the Fullscreen row (FS-T3DWX R11, R12)", async () => {
      const { lendFullscreen } = await import("@/ui/gameFullscreen");
      browserStore(null);
      const music = hubWithSound();
      const { hub, step, keys, press, stage } = music;
      const held = new Map<string, unknown>();
      const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
      const fullscreen = { active: () => false, toggle: vi.fn(), watch: () => () => {} };
      lendFullscreen(registry, fullscreen);
      Object.assign(hub, { registry });
      hub.enterMusic();
      step(MUSIC_FADE_IN_MS);
      press(keys.esc);
      press(keys.two);

      const words = stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => m.args[2]);
      expect(words).toEqual(expect.arrayContaining(["Music", "Sound effects", "Fullscreen", "Off", "On"]));
      stage.made.find((m) => m.name === "options-fullscreen" && !m.destroyed)!.handlers.pointerup();
      expect(fullscreen.toggle).toHaveBeenCalledTimes(1);
    });

    it("should ramp the town's music to the next level on → and keep it, and fade it out to 0 on ← (C6, C10, C12)", () => {
      const { sound, step, keys, press, kept } = inThePanel();

      press(keys.right);
      step(MUSIC_LEVEL_RAMP_MS);
      expect(sound.volumes.at(-1)).toBeCloseTo(musicGain(4), 12);
      expect(kept.get(MUSIC_SETTING_KEY)).toBe("4");

      for (let i = 0; i < 4; i++) press(keys.left);
      step(MUSIC_FADE_OUT_MS);
      expect(sound.volumes.at(-1)).toBe(0);
      expect(sound.calls).toEqual(["play", "stop"]);
      expect(kept.get(MUSIC_SETTING_KEY)).toBe("0");
    });

    it("should set the level on a click of a step, and of an arrow (C5)", () => {
      const { stage, step, sound, kept } = inThePanel();
      const hit = (part: string) => stage.made.find((m) => m.name === `options-music-${part}` && !m.destroyed)!;

      hit("step-5").handlers.pointerup();
      step(MUSIC_LEVEL_RAMP_MS);
      expect(sound.volumes.at(-1)).toBeCloseTo(musicGain(5), 12);
      hit("down").handlers.pointerup();
      expect(kept.get(MUSIC_SETTING_KEY)).toBe("4");
    });

    it("should read a press of → held from walking before the panel opened as walking, not as a level change", () => {
      const kept = browserStore(null);
      const { hub, step, keys, press } = hubWithSound();
      hub.enterMusic();
      step(MUSIC_FADE_IN_MS);
      keys.right.justDown = true;
      keys.right.isDown = true;
      hub.update(0, 16);
      press(keys.esc);
      press(keys.two);
      hub.update(0, 16);

      expect(kept.get(MUSIC_SETTING_KEY)).toBeUndefined();
    });

    it("should do nothing on A, D, Enter or a number while the panel is open (C6)", () => {
      const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const { hub, keys, press, kept, stage } = inThePanel();
      send.mockClear();

      for (const k of [keys.a, keys.d, keys.enter, keys.one, keys.two, keys.three]) press(k);

      expect(kept.get(MUSIC_SETTING_KEY)).toBeUndefined();
      expect(send.mock.calls.filter(([type]) => type !== ActionType.Move)).toEqual([]);
      expect(panelOpen(stage.made)).toBe(true);
      expect((hub as unknown as { leavingHub: boolean }).leavingHub).toBe(false);
    });

    it("should send no move while the panel is open, the arrows and A/D held included (C8)", () => {
      const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const { hub, keys } = inThePanel();
      send.mockClear();

      keys.right.isDown = true;
      keys.d.isDown = true;
      keys.w.isDown = true;
      hub.update(0, 16);

      expect(send.mock.calls.filter(([, body]) => JSON.stringify(body) !== JSON.stringify({ vx: 0, vy: 0 }))).toEqual([]);
    });

    it("should reopen the town's ESC menu on Esc, on Back and on the ×, never closing everything (C7)", () => {
      const { hub, keys, press, stage, option } = inThePanel();
      const find = (name: string) => stage.made.find((m) => m.name === name && !m.destroyed);

      press(keys.esc);
      expect(panelOpen(stage.made)).toBe(false);
      expect(menuOpen(stage.made)).toBe(true);

      option("options")?.handlers.pointerup();
      find("options-back")!.handlers.pointerup();
      expect(menuOpen(stage.made)).toBe(true);

      option("options")?.handlers.pointerup();
      find("options-close")!.handlers.pointerup();
      expect(menuOpen(stage.made)).toBe(true);
      expect(panelOpen(stage.made)).toBe(false);
      expect(menuOver(hub)).toBeDefined();
    });

    it("should rebuild the menu from the state as Back reopens it (Edge States: Queue state changes while the panel is open)", () => {
      const { hub, keys, press, option } = inThePanel();
      (hub as unknown as { queued: boolean }).queued = true;

      press(keys.esc);

      expect(option("leave")).toBeDefined();
    });

    it("should close the panel and open nothing on the corner's Menu icon (C7)", () => {
      const { hub, stage, ui } = inThePanel();

      // the Menu icon's press, the UI scene's menu slot's (FS-TQZ5J R14, R16)
      ui().menu.pressMenu();

      expect(menuOver(hub)).toBeUndefined();
      expect(panelOpen(stage.made)).toBe(false);
      expect(menuOpen(stage.made)).toBe(false);
    });

    // the Menu icon is the UI scene's now, above the world: the town's blocker takes the whole view
    // and the icon still answers over it (C7, C8; FS-TQZ5J R7, I-TQZ5J-3)
    it("should take the whole view with the panel's blocker, the Menu icon's plate included (C8)", () => {
      browserStore(null);
      const { hub, keys, press, stage } = hubWithSound();
      hub.enterMusic();
      press(keys.esc);
      press(keys.two);

      const blocker = stage.made.find((m) => m.name === "options-blocker" && !m.destroyed) as Made & {
        interactiveArgs: unknown[];
      };
      const takes = blocker.interactiveArgs.find((a) => typeof a === "function") as (a: unknown, x: number, y: number) => boolean;
      const plate = cornerIconFrame("menu", viewport);
      expect(takes({}, 10, 10)).toBe(true);
      expect(takes({}, plate.x + plate.width / 2, plate.y + plate.height / 2)).toBe(true);
    });

    it("should centre the open panel again when the view widens (C8, FS-ZAJMH R13)", () => {
      const { hub, ui } = inThePanel();
      Object.assign(hub, { invitePrompt: undefined, readyCheck: undefined, mailbox: undefined });
      viewport.set({ width: 1280, height: 720, renderScale: 1 });

      // the UI scene's relayout, its menu slot's panel with it (FS-TQZ5J R6)
      ui().menu.relayout();

      expect((menuOver(hub) as unknown as Made).x).toBe(640);
      viewport.set({ width: 1080, height: 720, renderScale: 1 });
    });

    it("should open at the level the town plays at, and at 0 for a browser that silenced it (Edge States: Old setting)", () => {
      const off = inThePanel("number", "off");
      expect(off.sound.calls).toEqual([]);

      off.press(off.keys.right);
      off.step(MUSIC_FADE_IN_MS);
      expect(off.sound.calls).toEqual(["play"]);
      expect(off.sound.volumes.at(-1)).toBeCloseTo(musicGain(1), 12);
      expect(off.kept.get(MUSIC_SETTING_KEY)).toBe("1");
    });

    it("should keep the level for this visit where storage is refused (C15)", () => {
      vi.stubGlobal("window", {
        get localStorage(): never {
          throw new Error("SecurityError");
        },
      });
      const { hub, sound, step, keys, press } = hubWithSound();
      hub.enterMusic();
      step(MUSIC_FADE_IN_MS);
      press(keys.esc);
      press(keys.two);

      press(keys.right);
      step(MUSIC_LEVEL_RAMP_MS);

      expect(sound.volumes.at(-1)).toBeCloseTo(musicGain(4), 12);
    });
  });

  // the chapel's and the Inn's tracks indoors, the village's everywhere else (§ Change: The chapel's
  // and the Inn's music, M1); the switch itself is the town music's (townMusic.test.ts)
  it.each([
    ["the chapel", { id: "h-chapel", ...HUB_CHAPEL }, "chapel"],
    ["the Inn", { id: "h-inn", ...HUB_INN }, "inn"],
    ["another house", { id: "h-smithy", x: 0, y: 0, width: 100, height: 100 }, "street"],
    ["no house", undefined, "street"],
  ])("should hear %s as the music's place", (_, building, place) => {
    const { hub } = hubWithSound();
    Object.assign(hub, { view: { building } });

    expect((hub as unknown as { musicPlace: string }).musicPlace).toBe(place);
  });

  it("should start the music on entering and fade it in on the game's step", () => {
    const { hub, sound, add, step } = hubWithSound();

    hub.enterMusic();
    step(2000);

    expect(add).toHaveBeenCalledOnce();
    expect(sound.calls).toEqual(["play"]);
    expect(sound.volumes.at(-1)).toBeCloseTo(musicGain(MUSIC_DEFAULT_LEVEL), 12);
  });

  it("should fade out after the hub stops, then stop the sound and free the track", () => {
    const { hub, audio, sound, step, settings } = hubWithSound();
    hub.enterMusic();
    step(2000);

    settings.status = 8;
    hub.release("shutdown");
    step(MUSIC_FADE_OUT_MS);

    expect(sound.volumes.at(-1)).toBe(0);
    expect(sound.calls).toEqual(["play", "stop", "destroy"]);
    expect(audio.has(MUSIC_KEY)).toBe(false);
  });

  // the interface sounds are loaded once, by PreloadScene, and kept for the game's life (FS-WDM0X S20):
  // the music frees only its own key as the hub is left
  it("should leave every interface sound cached as the hub is left and its music freed", () => {
    const { hub, audio, step, settings } = hubWithSound();
    for (const effect of UI_EFFECTS) audio.add(uiSoundKey(effect));
    hub.enterMusic();
    step(2000);

    settings.status = 8;
    hub.release("shutdown");
    step(MUSIC_FADE_OUT_MS);

    expect(audio.has(MUSIC_KEY)).toBe(false);
    expect([...audio]).toEqual(UI_EFFECTS.map(uiSoundKey));
  });

  /** Left, then started again: the fade-out ends while the hub loads, so the stopped sound is kept for it (R13). */
  function keptWhileLoading() {
    vi.spyOn(socketManager, "on").mockImplementation(() => {});
    const music = hubWithSound();
    const { hub, step, settings } = music;
    hub.enterMusic();
    step(2000);
    settings.status = 8;
    hub.release("shutdown");
    // the hub starts again, its init and preload before any create
    settings.status = 1;
    (hub as unknown as { init(): void }).init();
    step(MUSIC_FADE_OUT_MS);
    return { ...music, events: (hub as unknown as { events: Emitter }).events };
  }

  // a world switch cuts the load short: no create ran, so no release tells the music (FS-28DDG R13)
  it("should free a kept sound when the hub stops while loading again", () => {
    const { audio, sound, step, settings, events } = keptWhileLoading();
    expect(sound.calls).toEqual(["play", "stop"]);
    expect(audio.has(MUSIC_KEY)).toBe(true);

    settings.status = 8;
    events.emit("shutdown");
    step(MUSIC_FADE_OUT_MS);

    expect(sound.calls).toEqual(["play", "stop", "destroy"]);
    expect(audio.has(MUSIC_KEY)).toBe(false);
  });

  it("should ask a kept sound nothing when the game is destroyed while the hub loads", () => {
    const { audio, sound, step, events } = keptWhileLoading();

    events.emit("destroy");
    step(MUSIC_FADE_OUT_MS);

    expect(sound.calls).toEqual(["play", "stop"]);
    expect(audio.has(MUSIC_KEY)).toBe(true);
  });

  it("should ask the sound nothing when the game is destroyed in the hub", () => {
    const { hub, audio, sound, step } = hubWithSound();
    hub.enterMusic();
    step(1000);
    const written = sound.volumes.length;

    hub.release("destroy");
    step(MUSIC_FADE_OUT_MS);

    expect(sound.volumes).toHaveLength(written);
    expect(sound.calls).toEqual(["play"]);
    expect(audio.has(MUSIC_KEY)).toBe(true);
  });
});

// The hub's server-sent one-shots can arrive while its folk download, before create has subscribed
// to them: they are held from init and handed over once create is done (FS-C4JWH Edge States).
describe("HubScene messages while its art downloads (FS-C4JWH Edge States)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show a queue_status that arrived before create, once create is done", () => {
    const stage = hubOnStage();
    const listeners = new Map<string, Listener>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    const hub = stage.hub as unknown as { queued: boolean; listenForQueue(): void; init(): void; openHeldMessages(): void };

    hub.init();
    listeners.get("queue_status")?.({ current: 2, total: 5 });
    expect(hub.queued).toBe(false);
    hub.listenForQueue();
    hub.openHeldMessages();

    expect(hub.queued).toBe(true);
  });

  it("should let go of the held messages when the hub stops before create", () => {
    const stage = hubOnStage();
    vi.spyOn(socketManager, "on").mockImplementation(() => {});
    const off = vi.spyOn(socketManager, "off").mockImplementation(() => {});
    const hub = stage.hub as unknown as { init(): void; events: Emitter };

    hub.init();
    hub.events.emit("shutdown");

    expect(off.mock.calls.map(([action]) => action)).toEqual(
      expect.arrayContaining(["queue_status", "world_handoff", "world_handoff_failed", "party_ready_check", "party_notice"]),
    );
  });
});

const { ArrivalCard, ARRIVAL_CARD } = await import("@/ui/arrivalCard");

// FS-PQ2TW §A R2, R4, R5; §B R11, R12, R15; §C R19, R20. I-PQ2TW-4: coming into the town plays its
// card through the shared piece; a return plays nothing.
describe("HubScene arrival card (FS-PQ2TW; I-PQ2TW-4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type ArrivingHub = MenuHub &
    Record<string, unknown> & { init(data?: object): void; create(): void; relayoutHud(): void };

  /** A town started by a world switch that told it an arrival, or a return. */
  function startedAs(arrival: boolean) {
    vi.spyOn(socketManager, "on").mockImplementation(() => {});
    const stage = hubOnStage();
    const hub = stage.hub as unknown as ArrivingHub;
    const tweens = { add: vi.fn() };
    Object.assign(hub, {
      tweens,
      time: { delayedCall: vi.fn(), now: 0 },
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
    });
    hub.views = new Map([["me", { pos: { ...AWAY } }]]);
    hub.init({ arrival });
    /** The words on screen now. */
    const words = () =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    /** The dark: the first thing the card stands up. */
    const veil = () => stage.stage.made.find((m) => m.kind === "rectangle" && m.depth === ARRIVAL_CARD.depth);
    const lifts = () => tweens.add.mock.calls.filter(([t]) => t.targets === veil() && t.alpha === 0).length;
    const render = (worldType = "hub") =>
      hub.renderState({
        world_type: worldType,
        current_player: { entity_id: "me", position: AWAY },
        other_players: [],
        walls: [],
        gates: [],
      });
    return { ...stage, hub, tweens, words, veil, lifts, render };
  }

  /** Runs `create` up to its camera, which stands in for everything create builds after. */
  function createUpToCamera(hub: ArrivingHub): void {
    const camera = {
      width: 800,
      height: 600,
      startFollow: vi.fn(),
      setBackgroundColor: () => {
        throw new Error("the rest of create");
      },
    };
    Object.assign(hub, { cameras: { main: camera } });
    expect(() => hub.create()).toThrow("the rest of create");
  }

  it("should put the dark up first thing at create on an arrival, with The Town's card over it (R11, R19, R20)", () => {
    const { hub, stage, words } = startedAs(true);

    createUpToCamera(hub);

    expect(stage.made[0].kind).toBe("rectangle");
    // the whole view, before the camera or anything of the town
    expect(stage.made[0].args).toEqual([0, 0, viewport.width, viewport.height, palette.inkDeep, 1]);
    expect(stage.made[0].depth).toBe(ARRIVAL_CARD.depth);
    expect(words()).toEqual(["The Town", "The Spire's shadow lies on every roof."]);
  });

  it("should bring the card in after the dark hold: the name is known at create (R13)", () => {
    const { hub, tweens, stage } = startedAs(true);

    createUpToCamera(hub);

    const cardIn = tweens.add.mock.calls.find(([t]) => t.alpha === 1);
    expect(cardIn?.[0].delay).toBe(ARRIVAL_CARD.darkHoldMs);
    // the heading, the rule and the line: everything made but the dark
    const card = cardIn?.[0].targets as Made[];
    expect(card).toHaveLength(3);
    card.forEach((part, i) => expect(part).toBe(stage.made[i + 1]));
  });

  it("should put nothing up at create on a return (R5)", () => {
    const { hub, stage } = startedAs(false);

    createUpToCamera(hub);

    expect(stage.made).toEqual([]);
  });

  it("should hold the dark until the town's first state is drawn, then lift it once (R12)", () => {
    const { hub, lifts, render } = startedAs(true);
    createUpToCamera(hub);
    expect(lifts()).toBe(0);

    render("run");
    expect(lifts()).toBe(0);

    render();
    render();
    expect(lifts()).toBe(1);
  });

  it("should play nothing on a return's states (R5)", () => {
    const { hub, stage, render, words } = startedAs(false);
    createUpToCamera(hub);

    render();

    expect(stage.made.filter((m) => m.kind === "rectangle")).toEqual([]);
    expect(words()).not.toContain("The Town");
  });

  // FS-PG5A4 §E R34, §C R19 (I-PG5A4-4): the welcome is asked for on the town's states with the player
  // standing, and waits for the town's arrival card
  it("should ask for the welcome on each town state with the player standing, never on another world's (FS-PG5A4 R34)", () => {
    const { hub, render } = startedAs(false);
    createUpToCamera(hub);
    const tutorialDue = vi.fn();
    hub.ui = { ...NO_UI, tutorialDue };

    render("field");
    render("run");
    expect(tutorialDue).not.toHaveBeenCalled();

    render();
    expect(tutorialDue).toHaveBeenCalledWith("welcome");
  });

  it("should hold tutorial cards back while its arrival card is up, and not on a return (FS-PG5A4 R19)", () => {
    const arriving = startedAs(true);
    createUpToCamera(arriving.hub);
    const side = (arriving.hub.worldSide as () => import("@/ui/uiBridge").WorldSide)();
    expect(side.blockers().tutorial).toBe(true);

    const returning = startedAs(false);
    createUpToCamera(returning.hub);
    const back = (returning.hub.worldSide as () => import("@/ui/uiBridge").WorldSide)();
    expect(back.blockers().tutorial).toBe(false);
  });

  it("should re-cover the view with the dark when the view changes (R16)", () => {
    const relayout = vi.spyOn(ArrivalCard.prototype, "relayout");
    const { hub } = startedAs(true);
    createUpToCamera(hub);

    hub.relayoutHud();

    expect(relayout).toHaveBeenCalled();
  });
});

// FS-JS7C8 §D R22, §E R47: every figure in the town faces its drawn movement; nothing turns one
// from outside its own motion, a `facing` on a state entry is never read, and no `face` is sent
describe("HubScene facing from movement, nothing on the wire (FS-JS7C8 §D R22, §E R47)", () => {
  type Hub = {
    views: Map<string, unknown>;
    selfEntityID: string | null;
    placeName(view: unknown): void;
    updateAppearance(view: unknown, player: unknown): void;
    placePlayer(player: unknown, isSelf: boolean): void;
    easeTowardServerPositions(time: number, delta: number): void;
  };
  /** A view whose baked animator is stepped and shown, as on main: nothing else turns it. */
  const view = (x: number) => ({
    sprite: { setPosition: vi.fn(), setDepth: vi.fn(), getByName: () => ({ displayHeight: 60 }) },
    pos: { x, y: 0 },
    target: { x, y: 0 },
    anim: { baked: true, facing: "se", step: vi.fn(), show: vi.fn() },
    title: { show: vi.fn(), stand: vi.fn() },
  });

  function onHub() {
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const hub = new HubScene() as unknown as Hub;
    const me = view(100);
    const them = view(300);
    hub.views = new Map([
      ["me", me],
      ["them", them],
    ]);
    hub.selfEntityID = "me";
    hub.placeName = vi.fn();
    return { hub, me, them, send };
  }

  it("should step the own body and every other from where it is drawn, and send no face", () => {
    const { hub, me, them, send } = onHub();

    hub.easeTowardServerPositions(0, 16);
    hub.easeTowardServerPositions(200, 16);

    expect(me.anim.step).toHaveBeenCalledWith(me.pos, 200, 16, false);
    expect(them.anim.step).toHaveBeenCalledWith(them.pos, 200, 16, false);
    expect(send.mock.calls.filter(([action]) => (action as string) === "face")).toEqual([]);
  });

  it("should keep no facing from a state entry, the own echo or another's", () => {
    const { hub, me, them } = onHub();
    hub.updateAppearance = vi.fn();
    const entry = (entity_id: string) => ({
      entity_id,
      position: { x: 1, y: 2 },
      direction: { vx: 0, vy: 0, speed: 0 },
      facing: "ne",
    });

    hub.placePlayer(entry("me"), true);
    hub.placePlayer(entry("them"), false);

    expect(Object.keys(me)).not.toContain("wireFacing");
    expect(Object.keys(them)).not.toContain("wireFacing");
  });
});

// FS-04EEA R41: a body whose reported position moves over 60 world px between two states is placed there
describe("HubScene a body that jumps (FS-04EEA R41)", () => {
  type Hub = {
    views: Map<string, unknown>;
    selfEntityID: string | null;
    placeName(view: unknown): void;
    updateAppearance(view: unknown, player: unknown): void;
    placePlayer(player: unknown, isSelf: boolean): void;
    easeTowardServerPositions(time: number, delta: number): void;
  };
  const view = (x: number) => ({
    sprite: { setPosition: vi.fn(), setDepth: vi.fn(), getByName: () => ({ displayHeight: 60 }) },
    pos: { x, y: 0 },
    target: { x, y: 0 },
    anim: { baked: true, facing: "se", step: vi.fn(), show: vi.fn() },
    title: { show: vi.fn(), stand: vi.fn() },
  });
  const entry = (entity_id: string, x: number) => ({
    entity_id,
    position: { x, y: 0 },
    direction: { vx: 0, vy: 0, speed: 0 },
  });

  function onHub() {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const hub = new HubScene() as unknown as Hub;
    const jumper = view(100);
    const walker = view(100);
    hub.views = new Map([
      ["me", jumper],
      ["them", walker],
    ]);
    hub.selfEntityID = "me";
    hub.placeName = vi.fn();
    hub.updateAppearance = vi.fn();
    return { hub, jumper, walker };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should draw a body at a state position 61 px on, the next frame, and glide one 40 px on", () => {
    const { hub, jumper, walker } = onHub();

    hub.placePlayer(entry("me", 161), true);
    hub.placePlayer(entry("them", 140), false);
    hub.easeTowardServerPositions(0, 16);

    expect(jumper.pos).toEqual({ x: 161, y: 0 });
    expect(walker.pos.x).toBeGreaterThan(100);
    expect(walker.pos.x).toBeLessThan(140);
  });
});

const { MINIMAP: TOWN_MINIMAP, WorldMinimap } = await import("@/ui/minimap");
const { TOP_RIGHT_EDGE } = await import("@/ui/topRightColumn");
const { anchorAt } = await import("@/render/viewport");

// FS-P0HSP §A, §B, §E, §G (I-P0HSP-1): the town's minimap at the top of the top-right column.
describe("HubScene the town's minimap (FS-P0HSP; I-P0HSP-1)", () => {
  /** A Graphics or image as the minimap's stage makes it: where it stands, and what it drew. */
  function layer() {
    const calls: { name: string; args: unknown[] }[] = [];
    const l = { calls, x: 0, y: 0, depth: 0, visible: true, destroyed: false };
    const record = (name: string) => (...args: unknown[]) => (calls.push({ name, args }), l);
    return Object.assign(l, {
      clear: record("clear"),
      fillStyle: record("fillStyle"),
      fillRect: record("fillRect"),
      fillPoints: record("fillPoints"),
      fillCircle: record("fillCircle"),
      lineStyle: record("lineStyle"),
      strokeRect: record("strokeRect"),
      beginPath: record("beginPath"),
      moveTo: record("moveTo"),
      lineTo: record("lineTo"),
      closePath: record("closePath"),
      strokePath: record("strokePath"),
      setPosition: (x: number, y: number) => ((l.x = x), (l.y = y), l),
      setDepth: (d: number) => ((l.depth = d), l),
      setScrollFactor: () => l,
      setVisible: (v: boolean) => ((l.visible = v), l),
      destroy: () => void (l.destroyed = true),
    });
  }
  /** The town's walls as hub_map.go walls them, each with its house's id. */
  const TOWN_WALLS = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
    townOutline(b).map(([x, y, width, height], j) => ({
      entity_id: `house-${i}-wall-${j}`,
      house_id: `house-${i}`,
      position: { x, y },
      width,
      height,
    })),
  );

  type MapHub = MenuHub & Record<string, unknown> & { relayoutHud(): void };

  /** A hub whose states are rendered whole, its minimap's stage at hand, as create wires it. */
  function townWithMap() {
    const stage = hubOnStage();
    const hub = stage.hub as unknown as MapHub;
    const layers: ReturnType<typeof layer>[] = [];
    Object.assign(hub, {
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
      minimapStage: {
        graphics: () => {
          const l = layer();
          layers.push(l);
          return l;
        },
        canvasImage: () => {
          const l = layer();
          layers.push(l);
          return l;
        },
      },
    });
    hub.views = new Map([["me", { pos: { ...AWAY } }]]);
    const render = (
      position = AWAY,
      others: { id: string; entity_id: string; position: { x: number; y: number } }[] = [],
      walls: unknown[] = TOWN_WALLS,
      npcs: unknown[] = [],
    ) =>
      hub.renderState({
        world_type: "hub",
        current_player: { id: "self", entity_id: "me", position },
        other_players: others,
        walls,
        gates: HUB_GATES,
        npcs,
      });
    const map = () => (hub.minimap as { map: InstanceType<typeof WorldMinimap> } | undefined)?.map;
    /** The dot layer, the last made. */
    const dots = () => layers[layers.length - 1];
    return { ...stage, hub, layers, render, map, dots };
  }

  beforeEach(() => {
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
    useAuthStore.setState({ memberInfo: { id: "self" } as never });
  });
  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    usePartyStore.setState({ party: null });
    useAuthStore.setState({ memberInfo: null });
    vi.restoreAllMocks();
  });

  it("should fit the town's whole grown diamond, 2000 × 2200, the one hub size (FS-R4MYX R22, T26 as amended, A5)", () => {
    const { render, map } = townWithMap();
    render();
    expect((map() as unknown as { world: unknown }).world).toEqual({ width: 2000, height: 2200 });
  });

  it("should build no map before a state carries the town's walls, then one with the first that does", () => {
    const { render, map, layers } = townWithMap();
    render(AWAY, [], []);
    expect(map()).toBeUndefined();
    expect(layers).toHaveLength(0);
    render();
    expect(map()).toBeInstanceOf(WorldMinimap);
    render();
    // one minimap: map, two vignettes, marks, dots
    expect(layers).toHaveLength(5);
  });

  // FS-56CKV §Change C1; FS-T3DWX §Change: The top-right HUD fills the button's spot, G2: the map
  // in the very corner, nothing beside it; nothing stands under the town's map (FS-P0HSP §G.36)
  it.each([1080, 1280])(
    "should stand in the very corner at logical width %i: right edge on TOP_RIGHT_EDGE's x, top at y 10, no button's place handed (§G.35; FS-T3DWX G1, G2)",
    (width) => {
      viewport.set({ width, height: 720, renderScale: 1 });
      const { hub, render, layers } = townWithMap();
      render();
      const corner = anchorAt(TOP_RIGHT_EDGE);
      expect(corner.x).toBe(width - 10);
      for (const l of layers) expect({ x: l.x, y: l.y }).toEqual({ x: corner.x - TOWN_MINIMAP.width, y: 10 });
      expect(hub).not.toHaveProperty("fullscreenButton");
    },
  );

  it("should follow its corner when the view changes (§G.35)", () => {
    const { hub, render, layers } = townWithMap();
    render();
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    hub.relayoutHud();
    for (const l of layers) expect([l.x, l.y]).toEqual([1270 - TOWN_MINIMAP.width, 10]);
  });

  it("should redraw the map on a change of the town only, never as the player walks (§A.4)", () => {
    const { render, map } = townWithMap();
    render({ x: 1000, y: 500 });
    // far enough that the dot moves a whole px at the town's scale, which shrank as it grew south
    render({ x: 1030, y: 500 });
    render({ x: 1200, y: 600 });
    expect(map()!.redraws).toBe(1);
    expect(map()!.dotRedraws).toBe(3);
    // a building's walls arriving late (never in practice): once more
    render({ x: 1200, y: 600 }, [], TOWN_WALLS.slice(0, 5));
    expect(map()!.redraws).toBe(2);
  });

  // review round 1: an unchanged town's plan is not built again on every 30 Hz state
  it("should hand the map the one plan it built while the town is unchanged (§A.4, §C.20)", () => {
    const { render, map } = townWithMap();
    render({ x: 1000, y: 500 });
    const show = vi.spyOn(map()!, "show");
    render({ x: 1010, y: 500 });
    render({ x: 1020, y: 500 });
    expect(show).toHaveBeenCalledTimes(2);
    expect(show.mock.calls[1][0]).toBe(show.mock.calls[0][0]);
  });

  // FS-P0HSP §C (I-P0HSP-2): the marks from the state's gates and function NPCs, redrawn only on a change
  it("should mark the gates, the stash and the Quartermaster, never the Elder, and redraw them only when they change (§C.14, §C.20)", () => {
    const { render, map, layers } = townWithMap();
    const resident = (x: number) => ({ entity_id: "r1", name: "Resident", function: "", position: { x, y: 700 } });
    const NPCS = [
      { entity_id: "elder", name: "Elder", function: "storyteller", position: { x: 1140, y: 680 } },
      { entity_id: "qm", name: "Quartermaster", function: "storekeeper", position: { x: 1280, y: 270 } },
    ];
    render(AWAY, [], TOWN_WALLS, [...NPCS, resident(600)]);
    render({ x: 1010, y: 500 }, [], TOWN_WALLS, [...NPCS, resident(640)]);
    render({ x: 1020, y: 500 }, [], TOWN_WALLS, [...NPCS, resident(680)]);
    expect(map()!.redraws).toBe(1);
    // the marks layer: one glyph a mark, each begun on its ring: tower, two teleports, chest, bag;
    // none for the Elder, who only tells a story (Nick, 2026-11-12)
    const marks = layers[3].calls.filter((c) => c.name === "fillStyle" && c.args[0] === palette.markerStroke);
    expect(marks).toHaveLength(5);
    // the Elder gone changes nothing the map shows; the Quartermaster gone does
    render({ x: 1020, y: 500 }, [], TOWN_WALLS, [NPCS[1], resident(680)]);
    expect(map()!.redraws).toBe(1);
    render({ x: 1020, y: 500 }, [], TOWN_WALLS, [resident(680)]);
    expect(map()!.redraws).toBe(2);
  });

  it("should dot the player and their party, no one else (§E.29, §E.30)", () => {
    usePartyStore.setState({
      party: {
        party_id: "p1",
        leader_id: "self",
        members: [
          { player_id: "self", name: "Aldric", class: "warrior", joined_at: "", where: "hub" },
          { player_id: "wren", name: "Wren", class: "archer", joined_at: "", where: "hub" },
        ],
        size: 4,
        reason: "joined",
        subject_id: "wren",
      } as never,
    });
    const { render, dots } = townWithMap();
    render(AWAY, [
      { id: "wren", entity_id: "e-wren", position: { x: 400, y: 300 } },
      { id: "stranger", entity_id: "e-stranger", position: { x: 1600, y: 800 } },
    ]);
    const radii = dots()
      .calls.slice(dots().calls.map((c) => c.name).lastIndexOf("clear") + 1)
      .filter((c) => c.name === "fillCircle")
      .map((c) => c.args[2]);
    // the ally's ring and dot, then the player's over it; the stranger draws nothing
    expect(radii).toEqual([3, 2, 4, 3]);
  });

  it("should draw the player's dot alone with no party (§E.30)", () => {
    const { render, dots } = townWithMap();
    render(AWAY, [{ id: "stranger", entity_id: "e-stranger", position: { x: 1600, y: 800 } }]);
    expect(dots().calls.filter((c) => c.name === "fillCircle").map((c) => c.args[2])).toEqual([4, 3]);
  });

  it("should go with the visit (§A.4)", () => {
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    const { hub, render, layers, map } = townWithMap();
    render();
    hub.release("destroy");
    expect(layers.every((l) => l.destroyed)).toBe(true);
    expect(map()).toBeUndefined();
  });

  // §G.37: the map clear of the queue line, the arrival card, the party panel and the XP bar, and
  // of a notice up to 628 px wide at 1080 (828 at 1280)
  it.each([
    [1080, 628],
    [1280, 828],
  ])("should keep clear of the HUD around it at logical width %i (§G.37)", (width, notice) => {
    const corner = anchorAt(TOP_RIGHT_EDGE, { width, height: 720 });
    const left = corner.x - TOWN_MINIMAP.width;
    // a notice centred on the view, on y 72, ends at the map's left edge
    expect(width / 2 + notice / 2).toBeLessThanOrEqual(left);
    // the arrival card's widest line (x 360–720) and the party panel (x 280–580) left of the map
    expect(720).toBeLessThan(left);
  });
});

// FS-P0HSP §F, §G (I-P0HSP-3): M steps the town's minimap through the run's three modes.
describe("HubScene the town's minimap modes (FS-P0HSP §F; I-P0HSP-3)", () => {
  function layer() {
    const l = { x: 0, y: 0, depth: 0, visible: true, destroyed: false, scrollFactor: 0 };
    const self: Record<string, unknown> = new Proxy(l as Record<string, unknown>, {
      get: (t, key) => {
        if (key in t) return t[key as string];
        if (key === "setPosition") return (x: number, y: number) => ((l.x = x), (l.y = y), self);
        if (key === "setDepth") return (d: number) => ((l.depth = d), self);
        if (key === "setScrollFactor") return (f: number) => ((l.scrollFactor = f), self);
        if (key === "setVisible") return (v: boolean) => ((l.visible = v), self);
        if (key === "destroy") return () => void (l.destroyed = true);
        return () => self;
      },
    });
    return { l, self };
  }
  /** A text the stage makes, measured 80 × 17. */
  function measuredText() {
    const { l, self } = layer();
    Object.assign(l, { width: 80, height: 17 });
    return self;
  }
  const WALLS = HUB_TOWN_GOLDEN.buildings.flatMap((b, i) =>
    townOutline(b).map(([x, y, width, height], j) => ({
      entity_id: `h${i}-${j}`,
      house_id: `h${i}`,
      position: { x, y },
      width,
      height,
    })),
  );

  function townWithModes(held: string | null = null) {
    const stage = hubOnStage();
    const hub = stage.hub as unknown as MenuHub & Record<string, unknown> & { relayoutHud(): void };
    const layers: ReturnType<typeof layer>["l"][] = [];
    const make = () => {
      const { l, self } = layer();
      layers.push(l);
      return self;
    };
    Object.assign(hub, {
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
      minimapStage: { graphics: make, canvasImage: make },
      // the map mode icon's own objects, kept apart from the map's layers (FS-56CKV §Change: Map mode icon)
      // its texts measured 80 × 17, as Phaser would (the map name's among them, FS-56CKV §Change: Map name)
      modeIconStage: { graphics: () => layer().self, text: () => measuredText() },
    });
    hub.views = new Map([["me", { pos: { ...AWAY } }]]);
    const store = { held, writes: [] as string[] };
    hub.minimapStore = () => ({
      getItem: () => store.held,
      setItem: (_key: string, value: string) => void store.writes.push(value),
      removeItem: () => {},
    });
    const keys: Record<string, (event?: Partial<KeyboardEvent>) => void> = {};
    const pointers: Record<string, (pointer?: { x: number; y: number; button?: number }) => void> = {};
    hub.input = {
      setDefaultCursor: vi.fn(),
      // the town's keyboard as Phaser's: the UI scene's chat turns it off while typing (FS-TQZ5J § Change: Batch 6, R127)
      keyboard: { enabled: true, resetKeys: () => {}, on: (name: string, fn: () => void) => void (keys[name] = fn) },
      on: (name: string, fn: () => void) => void (pointers[name] = fn),
    };
    (hub as unknown as { bindMinimapKey(): void }).bindMinimapKey();
    const pressM = (event: Partial<KeyboardEvent> = {}) => keys["keydown-M"]?.(event);
    const render = (others: unknown[] = []) =>
      hub.renderState({
        world_type: "hub",
        current_player: { id: "self", entity_id: "me", position: AWAY },
        other_players: others,
        walls: WALLS,
        gates: HUB_GATES,
        npcs: [],
      });
    const map = () => (hub.minimap as { map: InstanceType<typeof WorldMinimap> } | undefined)?.map;
    return { ...stage, hub, layers, store, pressM, render, map, pointers };
  }

  beforeEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));
  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    usePartyStore.setState({ party: null });
    vi.restoreAllMocks();
  });

  it("should step normal, enlarged, overlay and round again on M, keeping each in this browser (§F.31, §F.32)", () => {
    const { pressM, render, map, store } = townWithModes();
    render();
    expect(map()!.mode).toBe("normal");
    pressM();
    expect(map()!.mode).toBe("enlarged");
    pressM();
    expect(map()!.mode).toBe("overlay");
    pressM();
    expect(map()!.mode).toBe("normal");
    expect(store.writes).toEqual(["enlarged", "overlay", "normal"]);
  });

  it("should change nothing on M before the map is built (§F.33)", () => {
    const { pressM, store, map } = townWithModes();
    pressM();
    expect(map()).toBeUndefined();
    expect(store.writes).toEqual([]);
  });

  type Arrange = (hub: Record<string, unknown>) => void;
  const GUARDS: [string, Arrange, Partial<KeyboardEvent>][] = [
    ["a held key's repeat", () => {}, { repeat: true }],
    // the player typing in the UI scene's chat (FS-TQZ5J § Change: Batch 6, R127)
    ["chat typing", (hub) => uiSceneOn(hub, "hub", { row: false }).bridge.reportUi({ typing: true }), {}],
    ["the menu panel up", (hub) => menuUpOver(hub), {}],
    ["a dialogue card up", (hub) => void (hub.dialogue = {}), {}],
    // the door's panel holds no movement, but every toggle stays refused under it (FS-TQZ5J § Change: A
    // conversation holds the player still, R143, R144)
    [
      "the Spire door's panel up",
      (hub) => {
        const town = hub as unknown as MenuHub;
        town.followGates(AWAY, HUB_GATES);
        town.followGates(SPIRE_GATE.position, HUB_GATES);
        expect(hub.doorOpen).toBe(true);
      },
      {},
    ],
    ["the letter panel open", (hub) => void (hub.mailbox = { isOpen: () => true }), {}],
  ];
  it.each(GUARDS)("should change nothing on M with %s (§F.33)", (_what, arrange, event) => {
    const { hub, pressM, render, map, store } = townWithModes();
    render();
    arrange(hub as Record<string, unknown>);
    pressM(event);
    expect(map()!.mode).toBe("normal");
    expect(store.writes).toEqual([]);
  });

  // FS-WDM0X S7: each step the player makes plays the mode switch; one refused, or the map built
  // in the kept mode, plays nothing
  describe("the mode switch's sound (FS-WDM0X S7)", () => {
    it("should play map_mode_switch on each step by M and by the map mode icon, and nothing as the map is built", () => {
      const { hub, render, pressM, pointers } = townWithModes("enlarged");
      const heard = hearOn(hub as Record<string, unknown>);
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      expect(heard()).toEqual([]);
      pressM();
      expect(heard()).toEqual(["map_mode_switch"]);
      pointers.pointerdown!({ x: 1065, y: 14, button: 0 });
      expect(heard()).toEqual(["map_mode_switch"]);
    });

    it.each(GUARDS)("should play nothing on M refused with %s", (_what, arrange, event) => {
      const { hub, pressM, render } = townWithModes();
      const heard = hearOn(hub as Record<string, unknown>);
      render();
      arrange(hub as Record<string, unknown>);
      // what the arranging played (the door's panel opening, dialog_open) is not M's
      heard();
      pressM(event);
      expect(heard()).toEqual([]);
    });
  });

  // FS-56CKV §Change: Map mode icon (owner 2026-11-12: "右上角地圖左下角多加小icon hover顯示可以切換大小或是
  // 模式(M)"): a press on the icon in the map's bottom-left does what M does
  describe("the map mode icon (FS-56CKV §Change: Map mode icon; I-56CKV-8)", () => {
    const press = (x: number, y: number, button = 0) => ({ x, y, button });

    it("should step the mode on a press on the icon as M does, in the map's bottom-left and then the enlarged map's, kept in this browser (D2, D6)", () => {
      const { hub, render, map, store, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      pointers.pointerdown!(press(862, 109));
      expect(map()!.mode).toBe("enlarged");
      pointers.pointerdown!(press(754, 163));
      expect(map()!.mode).toBe("overlay");
      // in the very corner, as the overlay is up (FS-T3DWX G4)
      pointers.pointerdown!(press(1065, 14));
      expect(map()!.mode).toBe("normal");
      expect(store.writes).toEqual(["enlarged", "overlay", "normal"]);
    });

    it.each(GUARDS.slice(1))("should do nothing with a press on the icon with %s, M's guards (D6)", (_what, arrange) => {
      const { hub, render, map, store, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      arrange(hub as Record<string, unknown>);
      pointers.pointerdown!(press(862, 109));
      expect(map()!.mode).toBe("normal");
      expect(store.writes).toEqual([]);
    });

    // a press under the open gear overlay is its ground's, in the UI scene, and never reaches the town
    // (FS-TQZ5J § Change: Phase 3, R59): the town's pointer reads no rect of it
    it("should leave a press off the icon to the town, reading no gear overlay's rect (D5; FS-TQZ5J § Change: Phase 3, R59)", () => {
      const { hub, render, map, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      pointers.pointerdown!(press(855, 109));
      expect(map()!.mode).toBe("normal");
    });

    // FS-3EBCA R10 with D5, now FS-TQZ5J R7, R15: a press on the corner row is the UI scene's,
    // above the town, and never reaches it, so the town's pointer reads no rect of the row
    it("should read no corner row on the icon's press: the row is the UI scene's (FS-TQZ5J R15; D5)", () => {
      const { hub, render, map, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      (hub as Record<string, unknown>).corner = { covers: () => true, destroy: vi.fn(), relayout: vi.fn() };
      pointers.pointerdown!(press(862, 109));
      expect(map()!.mode).toBe("enlarged");
    });

    // integration of FS-R82NV § Change C8 with D5: the party panel is drawn over the overlay and
    // the row, so a press or hover on it is the panel's alone. It is the UI scene's: a press on it
    // never reaches the town, and a move over it reaches it with the bridge saying so, the only time
    // the bridge says it (FS-TQZ5J § Change: Phase 2: the party, R40, R41)
    it("should give way on a move to a UI piece the pointer is over, the icon unlit (FS-R82NV § Change C8; FS-TQZ5J § Change: Phase 2, R41; D7)", () => {
      const { hub, render, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      render();
      const icon = () => (hub.minimap as { modeIcon?: { hovered: boolean } } | undefined)?.modeIcon;
      pointers.pointermove!(press(862, 109));
      expect(icon()?.hovered).toBe(true);
      (hub as Record<string, unknown>).ui = { ...NO_UI, overUi: true };
      pointers.pointermove!(press(862, 109));
      expect(icon()?.hovered).toBe(false);
    });

    it("should have no icon before the map is built, and take no press for it (D4)", () => {
      const { hub, map, store, pointers } = townWithModes();
      (hub as unknown as { bindMinimapPointer(): void }).bindMinimapPointer();
      expect(() => pointers.pointerdown!(press(862, 109))).not.toThrow();
      expect(map()).toBeUndefined();
      expect(store.writes).toEqual([]);
    });
  });

  // FS-56CKV §Change: Map name (owner 2026-11-12: "小地圖右上角顯示目前地圖的名字"): the town's name,
  // giving way to the queue line; inside the enlarged map too (§Change: The enlarged map keeps its
  // labels inside, owner 2026-11-14)
  describe("the map name (FS-56CKV §Change: Map name; I-56CKV-9)", () => {
    const nameOf = (hub: Record<string, unknown>) => (hub.minimap as { mapName?: { words: string; shown: boolean } } | undefined)?.mapName;
    const clear = (hub: Record<string, unknown>) => (hub as unknown as { keepMapNameClear(): void }).keepMapNameClear();
    const line = (bounds: object, visible = true) => ({ active: true, visible, getBounds: () => bounds });

    it("should name the town \"The Town\" on its minimap, as its arrival card does (E1, E6)", () => {
      const { hub, render } = townWithModes();
      expect(nameOf(hub)).toBeUndefined();
      render();
      expect(nameOf(hub)?.words).toBe("The Town");
      expect(nameOf(hub)?.shown).toBe(true);
    });

    it("should stand clear of the queue line and its Leave button at the top centre inside the enlarged map, and hide only while one meets it (E7; §Change: The enlarged map keeps its labels inside, F4)", () => {
      const { hub, render, pressM } = townWithModes();
      render();
      pressM();
      clear(hub);
      expect(nameOf(hub)?.shown).toBe(true);
      // the 80 × 17 name stands inside the enlarged map's top-right, x 986–1066, y 14–31: the line
      // and its button about the top centre leave it shown
      Object.assign(hub, { queuePanel: line({ x: 440, y: 20, width: 200, height: 20 }), leaveButton: line({ x: 646, y: 20, width: 60, height: 20 }) });
      clear(hub);
      expect(nameOf(hub)?.shown).toBe(true);
      // the rule stands: one laid over it hides it, and it is back once that goes
      Object.assign(hub, { queuePanel: line({ x: 900, y: 10, width: 200, height: 20 }) });
      clear(hub);
      expect(nameOf(hub)?.shown).toBe(false);
      Object.assign(hub, { queuePanel: line({ x: 900, y: 10, width: 200, height: 20 }, false), leaveButton: line({ x: 1000, y: 10, width: 60, height: 20 }) });
      clear(hub);
      expect(nameOf(hub)?.shown).toBe(false);
      Object.assign(hub, { leaveButton: undefined, queuePanel: undefined });
      clear(hub);
      expect(nameOf(hub)?.shown).toBe(true);
    });
  });

  it("should build the map in the mode this browser kept, from a run or an earlier visit (§F.32)", () => {
    const { render, map, layers } = townWithModes("enlarged");
    render();
    expect(map()!.mode).toBe("enlarged");
    // the enlarged panel at the column's top, y 10, right-aligned (FS-56CKV §Change C3 as amended 2026-11-12)
    expect([layers[0].x, layers[0].y]).toEqual([1070 - 324, 10]);
  });

  // FS-T3DWX §Change: The top-right HUD fills the button's spot, G2–G4: on M the map stays in the
  // very corner in either size, and the overlay's icon takes the corner
  it.each([1080, 1280])("should keep the map in the very corner on M, in either size, and stand the overlay's icon there, at width %i (FS-T3DWX G2–G4)", (width) => {
    viewport.set({ width, height: 720, renderScale: 1 });
    const { hub, pressM, render, layers } = townWithModes();
    render();
    expect([layers[0].x, layers[0].y]).toEqual([width - 10 - 216, 10]);
    pressM();
    expect([layers[0].x, layers[0].y]).toEqual([width - 10 - 324, 10]);
    pressM();
    const icon = (hub as unknown as { minimap?: { modeIcon?: { shownAt?: { box: unknown } } } }).minimap?.modeIcon?.shownAt?.box;
    expect(icon).toEqual({ x: width - 19, y: 10, width: 9, height: 9 });
    pressM();
    expect([layers[0].x, layers[0].y]).toEqual([width - 10 - 216, 10]);
  });

  it("should leave the corner empty as the overlay, and stand it about the player each frame (§F.31, §G.35)", () => {
    usePartyStore.setState({
      party: {
        party_id: "p1",
        leader_id: "self",
        members: [
          { player_id: "self", name: "Aldric", class: "warrior", joined_at: "", where: "hub" },
          { player_id: "wren", name: "Wren", class: "archer", joined_at: "", where: "hub" },
        ],
        size: 4,
        reason: "joined",
        subject_id: "wren",
      } as never,
    });
    const { hub, pressM, render, map } = townWithModes("overlay");
    render([{ id: "wren", entity_id: "e-wren", position: { x: 400, y: 300 } }]);
    expect(map()!.panel).toBeNull();
    const follow = vi.spyOn(map()!, "follow");
    hub.selfEntityID = "me";
    hub.views = new Map([
      ["me", { pos: { x: 1010, y: 505 } }],
      ["e-wren", { pos: { x: 410, y: 300 } }],
    ]);
    (hub as unknown as { followMapOverlay(): void }).followMapOverlay();
    expect(follow).toHaveBeenCalledWith({ x: 1010, y: 505 }, { self: { x: 1010, y: 505 }, allies: [{ x: 410, y: 300 }] });
    pressM();
    expect(map()!.panel).toEqual({ width: 216, height: 108 });
  });

  it("should follow the overlay from update, after the figures are eased", () => {
    const { hub } = townWithModes();
    const order: string[] = [];
    for (const step of ["offerGear", "sendMovementIntent", "easeTowardServerPositions", "offerConversation", "updateBuildings", "hideWhoIsElsewhere", "showStashChest", "carryTheTorch", "followMapOverlay"])
      hub[step] = () => void order.push(step);
    hub.update(0, 16);
    expect(order.indexOf("followMapOverlay")).toBeGreaterThan(order.indexOf("easeTowardServerPositions"));
  });
});

/**
 * A real party panel on a bare stand-in scene, refused by `refused`: the UI scene's rule for T and the
 * Party icon (FS-R82NV R28; FS-3EBCA R8; FS-TQZ5J § Change: Phase 2: the party, R38). Its invite field
 * is a silent stand-in; its store the app's, which the town shuts as its letter panel opens (R39).
 */
const { partyPanelOn: panelOn } = await import("@/ui/partyPanel.standin");
function partyPanelOn(refused: () => boolean, opening?: () => void, wrapper?: { act(run: () => void): void }) {
  usePartyStore.setState({ party: null, panelOpen: false });
  return panelOn(refused, { store: usePartyStore, opening, wrapper });
}

// FS-3EBCA R8 and FS-R82NV § Change C2, C8 (owner 2026-11-12: "開道具欄跟角色欄時開不了隊伍": with the
// inventory or the character panel open the party panel would not open). I-3EBCA-7.
describe("HubScene the party panel over the inventory and the character panel (FS-3EBCA R8)", () => {
  function partyInTown() {
    const env = hubOnStage();
    const hub = env.hub;
    // the party panel is the UI scene's, wired as it wires it (FS-TQZ5J § Change: Phase 2: the party, R38, R39)
    const party = partyPanelOver(hub, "hub", (w) => partyPanelOn(w.blocked, w.opening, w.wrapper));
    cornerRowOn(hub, "hub");
    const f = cornerIconFrame("party", viewport);
    const icon = () =>
      env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!;
    return { ...env, hub, party, pressIcon: () => icon().handlers.pointerdown() };
  }

  it.each([
    ["the inventory", (gear: ReturnType<typeof fakeGear>) => gear.toggle()],
    ["the character panel", (gear: ReturnType<typeof fakeGear>) => gear.toggleCharacter()],
    [
      "both panels",
      (gear: ReturnType<typeof fakeGear>) => {
        gear.toggle();
        gear.toggleCharacter();
      },
    ],
  ])("should open and close the party panel on T and on the Party icon with %s open", (_open, open) => {
    const { gear, party, pressIcon } = partyInTown();
    open(gear);
    expect(gear.isOpen()).toBe(true);
    party.pressT();
    expect(party.panel.isOpen()).toBe(true);
    party.pressT();
    expect(party.panel.isOpen()).toBe(false);
    pressIcon();
    expect(party.panel.isOpen()).toBe(true);
    pressIcon();
    expect(party.panel.isOpen()).toBe(false);
    expect(gear.isOpen()).toBe(true);
  });

  it.each([
    ["a dialogue", (hub: Record<string, unknown>) => void (hub.dialogue = {})],
    ["the ESC menu", (hub: Record<string, unknown>) => menuUpOver(hub)],
    ["the letter panel", (hub: Record<string, unknown>) => void (hub.mailbox = { isOpen: () => true, close: vi.fn() })],
  ])("should still refuse T and the Party icon while %s owns the screen, the inventory open or not", (_owner, own) => {
    const { hub, gear, party, pressIcon } = partyInTown();
    gear.toggle();
    own(hub as unknown as Record<string, unknown>);
    party.pressT();
    pressIcon();
    expect(party.panel.isOpen()).toBe(false);
  });
});

// The owner, 2026-11-12: "信箱似乎也會卡住其他面板 但信箱是全畫面 那設定成開信箱時其他視窗會被關閉 開其他視窗時信箱會被關閉
// 開menu時其他視窗也會關閉 然後menu開啟時其他都不能按". The windows (the inventory, the character panel,
// the party panel, the letter panel) give way: FS-3EBCA R15–R18; FS-1GZGD § Change C4; FS-R82NV
// § Change C9; FS-HRH2J § Change C2, C11; FS-G4VMQ § Change C4.
describe("HubScene the windows give way to the letter panel and the menu (FS-3EBCA R15–R18)", () => {
  type Windowed = {
    mailbox?: unknown;
    closeLetter(): void;
  };
  function town() {
    const env = hubOnStage();
    const hub = env.hub as unknown as typeof env.hub & Windowed;
    const letter = { open: false };
    const close = vi.fn(() => void (letter.open = false));
    hub.mailbox = { isOpen: () => letter.open, close };
    const party = partyPanelOver(hub, "hub", (w) => partyPanelOn(w.blocked, w.opening, w.wrapper));
    cornerRowOn(hub, "hub");
    // the envelope's refusal and opening are the UI scene's mailbox's (FS-TQZ5J § Change: Batch 4, R104)
    const mail = mailboxOver(hub);
    const plate = (icon: "menu" | "inventory" | "character" | "party") => {
      const f = cornerIconFrame(icon, viewport);
      return env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!;
    };
    const pressIcon = (icon: "menu" | "inventory" | "character" | "party") => plate(icon).handlers.pointerdown();
    /** Every window shut, as the scene reads them. */
    const shut = () => ({
      inventory: env.gear.open,
      character: env.gear.character,
      stash: env.gear.stashOpen(),
      party: party.panel.isOpen(),
      letter: letter.open,
    });
    return { ...env, hub, letter, party, mail, pressIcon, shut };
  }
  const NONE = { inventory: false, character: false, stash: false, party: false, letter: false };

  describe("rule 1: the envelope opens the letter panel over any window, closing them (R15)", () => {
    it.each([
      ["the inventory", (t: ReturnType<typeof town>) => t.gear.toggle()],
      ["the character panel", (t: ReturnType<typeof town>) => t.gear.toggleCharacter()],
      [
        "the inventory and the character panel",
        (t: ReturnType<typeof town>) => {
          t.gear.toggle();
          t.gear.toggleCharacter();
        },
      ],
      ["the stash with the inventory (R19)", (t: ReturnType<typeof town>) => t.gear.openStash()],
      ["the party panel", (t: ReturnType<typeof town>) => t.party.pressT()],
      [
        "the party panel over the inventory",
        (t: ReturnType<typeof town>) => {
          t.gear.toggle();
          t.party.pressT();
        },
      ],
    ])("should not refuse the envelope with %s open, and close it first", (_open, open) => {
      const t = town();
      open(t);
      expect(t.mail.blocked()).toBe(false);
      t.mail.opening();
      expect(t.shut()).toEqual(NONE);
    });

    it.each([
      ["a dialogue", (hub: Record<string, unknown>) => void (hub.dialogue = {})],
      ["the ESC menu", (hub: Record<string, unknown>) => menuUpOver(hub)],
    ])("should still refuse the envelope while %s owns the screen", (_owner, own) => {
      const t = town();
      own(t.hub as unknown as Record<string, unknown>);
      expect(t.mail.blocked()).toBe(true);
    });
  });

  describe("rule 2: a window opens over the letter panel, closing it (R16)", () => {
    it.each([
      ["I", (t: ReturnType<typeof town>) => t.press(t.keys.i), () => ({ inventory: true })],
      ["B", (t: ReturnType<typeof town>) => t.press(t.keys.b), () => ({ inventory: true })],
      ["C", (t: ReturnType<typeof town>) => t.press(t.keys.c), () => ({ character: true })],
      ["the Inventory icon", (t: ReturnType<typeof town>) => t.pressIcon("inventory"), () => ({ inventory: true })],
      ["the Character icon", (t: ReturnType<typeof town>) => t.pressIcon("character"), () => ({ character: true })],
      ["T", (t: ReturnType<typeof town>) => t.party.pressT(), () => ({ party: true })],
      ["the Party icon", (t: ReturnType<typeof town>) => t.pressIcon("party"), () => ({ party: true })],
    ])("should open its window on %s with the letter panel open, closing the letter panel", (_key, act, opened) => {
      const t = town();
      t.letter.open = true;
      act(t);
      expect(t.shut()).toEqual({ ...NONE, ...opened() });
    });

    it("should leave the letter panel alone when a window refused by a dialogue opens nothing", () => {
      const t = town();
      t.letter.open = true;
      // an NPC's card, as the town keeps it: who speaks is read each frame (FS-TQZ5J § Change: A conversation holds the player still, R141)
      (t.hub as unknown as Record<string, unknown>).dialogue = { who: { name: "Keeper" } };
      t.press(t.keys.i);
      t.party.pressT();
      expect(t.shut()).toEqual({ ...NONE, letter: true });
    });
  });

  describe("rule 3: the menu opens over no window (R17)", () => {
    it("should keep Esc's one press, one thing: the letter panel, the party panel, then the inventory, and only then the menu", () => {
      const t = town();
      t.gear.toggle();
      t.party.pressT();
      t.press(t.keys.esc);
      expect(t.shut()).toEqual({ ...NONE, inventory: true });
      expect(menuOver(t.hub)).toBeUndefined();
      t.press(t.keys.esc);
      expect(menuOver(t.hub)).toBeUndefined();
      t.press(t.keys.esc);
      expect(menuOver(t.hub)).toBeDefined();
    });

    it.each([
      ["the inventory, the character panel and the party panel", (t: ReturnType<typeof town>) => {
        t.gear.toggle();
        t.gear.toggleCharacter();
        t.party.pressT();
      }],
      ["the stash", (t: ReturnType<typeof town>) => t.gear.openStash()],
      ["the letter panel", (t: ReturnType<typeof town>) => void (t.letter.open = true)],
    ])("should open the menu at once on the Menu icon with %s open, closing every window", (_open, open) => {
      const t = town();
      open(t);
      t.pressIcon("menu");
      expect(t.shut()).toEqual(NONE);
      expect(menuOver(t.hub)).toBeDefined();
    });

    // the party panel is the UI scene's, shut by its menu slot as it fills (FS-TQZ5J § Change: Phase 2:
    // the party, R39; uiSceneMenu.test.ts): the town closes its own windows
    // the gear overlay and the party panel are the UI scene's, shut by its menu slot as it fills
    // (uiSceneMenu.test); the town closes only its own letter panel on the UI's report
    it("should close its own letter panel whenever the UI scene reports its menu open, leaving the UI scene's windows to it (FS-TQZ5J R10; § Change: Phase 3, R55)", () => {
      const t = town();
      t.gear.toggle();
      t.party.pressT();
      t.letter.open = true;
      menuUpOver(t.hub);
      expect(t.shut()).toEqual({ ...NONE, party: true, inventory: true });
    });

    it("should do nothing on the Menu icon while a dialogue is open", () => {
      const t = town();
      t.gear.toggle();
      (t.hub as unknown as Record<string, unknown>).dialogue = {};
      t.pressIcon("menu");
      expect(menuOver(t.hub)).toBeUndefined();
      expect(t.gear.open).toBe(true);
    });
  });

  describe("rule 4: while the menu is open nothing else answers (R18)", () => {
    function menuUp() {
      const t = town();
      t.press(t.keys.esc);
      expect(menuOver(t.hub)).toBeDefined();
      return t;
    }

    it("should answer no corner icon but Menu", () => {
      const t = menuUp();
      const menu = menuOver(t.hub);
      for (const icon of ["inventory", "character", "party"] as const) t.pressIcon(icon);
      expect(menuOver(t.hub)).toBe(menu);
      expect(t.shut()).toEqual(NONE);
    });

    // owner 2026-11-12: "menu無法再按一次icon關閉"
    it("should close on the Menu icon, as its × and Back do, and open again on the next press", () => {
      const t = menuUp();
      t.pressIcon("menu");
      expect(menuOver(t.hub)).toBeUndefined();
      expect(t.shut()).toEqual(NONE);
      t.pressIcon("menu");
      expect(menuOver(t.hub)).toBeDefined();
    });

    it("should take the whole view with its blocker but the Menu icon's plate, the row and the menu one scene (FS-3EBCA R18; FS-TQZ5J R16)", () => {
      const t = menuUp();
      const blocker = t.stage.made.find((m) => m.name === "menu-blocker" && !m.destroyed)!;
      const args = (blocker as unknown as { interactiveArgs?: unknown[] }).interactiveArgs ?? [];
      const test = args.find((a) => typeof a === "function") as
        | ((area: unknown, x: number, y: number, object: unknown) => boolean)
        | undefined;
      expect(test, "the blocker's own hit test").toBeTypeOf("function");
      const takes = (x: number, y: number) => test!({}, x, y, blocker);
      const plate = cornerIconFrame("menu", viewport);
      const bag = cornerIconFrame("inventory", viewport);
      // the whole view but the Menu plate, which it leaves to the icon under it in the same scene, so
      // a press there closes the menu (FS-3EBCA R18, as when both were the town's)
      expect(takes(plate.x + plate.width / 2, plate.y + plate.height / 2)).toBe(false);
      expect(takes(plate.x - 4, plate.y + plate.height / 2)).toBe(true);
      expect(takes(bag.x + bag.width / 2, bag.y + bag.height / 2)).toBe(true);
    });

    it("should answer no I, B, C or T, and refuse the envelope", () => {
      const t = menuUp();
      t.press(t.keys.i);
      t.press(t.keys.b);
      t.press(t.keys.c);
      t.party.pressT();
      expect(t.shut()).toEqual(NONE);
      expect(t.mail.blocked()).toBe(true);
    });

    it("should give the chat input no focus", () => {
      const t = town();
      expect(chatMayOpen(t.hub)).toBe(true);
      t.press(t.keys.esc);
      expect(chatMayOpen(t.hub)).toBe(false);
    });

    it("should still close on Esc", () => {
      const t = menuUp();
      t.press(t.keys.esc);
      expect(menuOver(t.hub)).toBeUndefined();
    });
  });
});

/** What the interface sounds' tests reach of the hub (FS-WDM0X). */
interface Heard {
  ui: { act(run: () => void): void };
}

/**
 * The town's interface sounds, as the UI scene plays them (FS-TQZ5J R22): its game lent a UI bridge with the
 * UI scene's player on a recording stand-in for the game's sound (every effect cached, the context
 * running, the level the default), and the world reported as create reports it. Returns the effects
 * played since the last read, by name (FS-WDM0X S10).
 */
function hearOn(hub: Record<string, unknown>): () => string[] {
  return hearWorld(hub, "hub");
}

// FS-WDM0X § Acceptance Criteria "The town": each window the player opens or closes plays its one
// sound, through the hub's one wrapper; what the game closes plays nothing.
describe("HubScene interface sounds (FS-WDM0X S1–S9; I-WDM0X-2)", () => {
  type Windowed = Heard & {
    mailbox?: unknown;
    music?: unknown;
    closeLetter(): void;
  };
  function town() {
    // the frames walk nowhere, and the rows that send send to no socket
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const env = hubOnStage();
    const hub = env.hub as unknown as typeof env.hub & Windowed;
    const heard = hearOn(hub as unknown as Record<string, unknown>);
    // OPTIONS opens only beside the town's music; its level is not under test here
    hub.music = { level: () => 3, setLevel: () => {}, leave: vi.fn(), moveTo: () => {} };
    const letter = { open: false };
    hub.mailbox = {
      isOpen: () => letter.open,
      close: () => void (letter.open = false),
    };
    const party = partyPanelOver(hub, "hub", (w) => partyPanelOn(w.blocked, w.opening, w.wrapper));
    cornerRowOn(hub, "hub");
    // the envelope's refusal and opening, the UI scene's mailbox's (FS-TQZ5J § Change: Batch 4, R104)
    const mail = mailboxOver(hub);
    const plate = (icon: "menu" | "inventory" | "character" | "party") => {
      const f = cornerIconFrame(icon, viewport);
      return env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!;
    };
    const pressIcon = (icon: "menu" | "inventory" | "character" | "party") => plate(icon).handlers.pointerdown();
    // The modules' own inputs as they run them, through the wrapper the town hands them (S9): the
    // overlay's × (GearOverlay.test.ts), the envelope's press and the letter panel's ×
    // (LetterPanel.test.ts). The party panel here is the real one, handed the town's wrapper.
    const wrapper = hub.ui;
    const gearX = (side: "inventory" | "character") =>
      wrapper.act(() => void (side === "inventory" ? env.gear.toggle() : env.gear.toggleCharacter()));
    const envelope = () =>
      wrapper.act(() => {
        if (letter.open) return void (letter.open = false);
        if (mail.blocked()) return;
        mail.opening();
        letter.open = true;
      });
    const letterX = () => wrapper.act(() => void (letter.open = false));
    const find = (name: string) => env.stage.made.find((m) => m.name === name && !m.destroyed);
    return { ...env, hub, heard, letter, party, pressIcon, gearX, envelope, letterX, find };
  }
  type Town = ReturnType<typeof town>;

  afterEach(() => {
    usePartyStore.setState({ panelOpen: false });
    vi.restoreAllMocks();
  });

  it("should play settings_open alone as the Menu icon opens the menu over the open inventory", () => {
    const t = town();
    t.press(t.keys.i);
    t.heard();

    t.pressIcon("menu");

    expect(t.heard()).toEqual(["settings_open"]);
  });

  it.each<[string, (t: Town) => void, string, string]>([
    ["I", (t) => t.press(t.keys.i), "inventory_open", "inventory_close"],
    ["B", (t) => t.press(t.keys.b), "inventory_open", "inventory_close"],
    ["the Inventory icon", (t) => t.pressIcon("inventory"), "inventory_open", "inventory_close"],
    ["C", (t) => t.press(t.keys.c), "character_open", "character_close"],
    ["the Character icon", (t) => t.pressIcon("character"), "character_open", "character_close"],
    ["T", (t) => t.party.pressT(), "party_open", "party_close"],
    ["the Party icon", (t) => t.pressIcon("party"), "party_open", "party_close"],
    ["the envelope", (t) => t.envelope(), "mailbox_open", "mailbox_close"],
  ])("should open and close on %s, each with its own one sound", (_input, input, opened, closed) => {
    const t = town();
    input(t);
    expect(t.heard()).toEqual([opened]);
    input(t);
    expect(t.heard()).toEqual([closed]);
  });

  it.each<[string, (t: Town) => void, (t: Town) => void, string]>([
    ["the inventory's ×", (t) => t.press(t.keys.i), (t) => t.gearX("inventory"), "inventory_close"],
    ["the character panel's ×", (t) => t.press(t.keys.c), (t) => t.gearX("character"), "character_close"],
    ["the letter panel's ×", (t) => t.envelope(), (t) => t.letterX(), "mailbox_close"],
  ])("should play its close on %s, through the wrapper the town hands its module", (_x, opening, x, closed) => {
    const t = town();
    opening(t);
    t.heard();
    x(t);
    expect(t.heard()).toEqual([closed]);
  });

  describe("Esc", () => {
    it.each<[string, (t: Town) => void, string]>([
      ["the letter panel", (t) => t.envelope(), "mailbox_close"],
      ["the party panel over the inventory", (t) => (t.press(t.keys.i), t.party.pressT()), "party_close"],
      ["both gear panels", (t) => (t.press(t.keys.i), t.press(t.keys.c)), "inventory_close"],
      ["the character panel alone", (t) => t.press(t.keys.c), "character_close"],
      ["the stash view", (t) => t.gear.openStash(), "inventory_close"],
    ])("should close %s with one sound, the top thing's", (_open, open, closed) => {
      const t = town();
      open(t);
      t.heard();
      t.press(t.keys.esc);
      expect(t.heard()).toEqual([closed]);
    });

    it("should open the menu with settings_open over nothing, and close it with settings_close", () => {
      const t = town();
      t.press(t.keys.esc);
      expect(t.heard()).toEqual(["settings_open"]);
      t.press(t.keys.esc);
      expect(t.heard()).toEqual(["settings_close"]);
      expect(menuOver(t.hub)).toBeUndefined();
    });
  });

  it("should play settings_open alone as the Menu icon opens the menu over every window", () => {
    const t = town();
    t.press(t.keys.i);
    t.press(t.keys.c);
    t.party.pressT();
    t.heard();
    t.pressIcon("menu");
    expect(t.heard()).toEqual(["settings_open"]);
  });

  it("should play mailbox_open alone as the envelope opens the letter panel over the gear and the party panel", () => {
    const t = town();
    t.press(t.keys.i);
    t.press(t.keys.c);
    t.party.pressT();
    t.heard();
    t.envelope();
    expect(t.heard()).toEqual(["mailbox_open"]);
  });

  it.each<[string, (t: Town) => void, string]>([
    ["I", (t) => t.press(t.keys.i), "inventory_open"],
    ["the Character icon", (t) => t.pressIcon("character"), "character_open"],
    ["T", (t) => t.party.pressT(), "party_open"],
    ["the Party icon", (t) => t.pressIcon("party"), "party_open"],
  ])("should play only its own open as %s opens a window over the letter panel", (_input, input, opened) => {
    const t = town();
    t.envelope();
    t.heard();
    input(t);
    expect(t.heard()).toEqual([opened]);
    expect(t.letter.open).toBe(false);
  });

  describe("the menu and OPTIONS, one settings space (S5)", () => {
    /** The menu up, then OPTIONS in its slot, its open heard. */
    function inOptions() {
      const t = town();
      t.press(t.keys.esc);
      t.option("options")!.handlers.pointerup();
      expect(t.find("options-back")).toBeDefined();
      t.heard();
      return t;
    }

    it("should play menu_click alone as Options opens OPTIONS in the menu's place (§ Change M6)", () => {
      const t = town();
      t.press(t.keys.esc);
      t.heard();
      t.option("options")!.handlers.pointerup();
      expect(t.find("options-back")).toBeDefined();
      expect(t.heard()).toEqual(["menu_click"]);
    });

    it.each<[string, (t: Town) => void]>([
      ["Back", (t) => t.find("options-back")!.handlers.pointerup()],
      ["Esc", (t) => t.press(t.keys.esc)],
      ["the ×", (t) => t.find("options-close")!.handlers.pointerup()],
    ])("should play menu_back alone as OPTIONS' %s goes back to the menu (§ Change M7)", (_input, input) => {
      const t = inOptions();
      input(t);
      expect(t.option("change")).toBeDefined();
      expect(t.heard()).toEqual(["menu_back"]);
    });

    it("should play settings_close as the Menu icon closes the whole menu from OPTIONS", () => {
      const t = inOptions();
      t.pressIcon("menu");
      expect(menuOver(t.hub)).toBeUndefined();
      expect(t.heard()).toEqual(["settings_close"]);
    });

    it.each<[string, (t: Town) => void]>([
      ["Back", (t) => t.option("back")!.handlers.pointerup()],
      ["Esc", (t) => t.press(t.keys.esc)],
      ["the ×", (t) => t.find("menu-close")!.handlers.pointerup()],
      ["the Menu icon", (t) => t.pressIcon("menu")],
    ])("should play settings_close as the menu's %s closes it", (_input, input) => {
      const t = town();
      t.press(t.keys.esc);
      t.heard();
      input(t);
      expect(menuOver(t.hub)).toBeUndefined();
      expect(t.heard()).toEqual(["settings_close"]);
    });
  });

  describe("the queue's and the roster's rows, which only send (S4)", () => {
    it("should play menu_click on Change character, and nothing as the menu closes with the visit (§ Change M6)", () => {
      vi.spyOn(socketManager, "off").mockImplementation(() => {});
      vi.spyOn(socketManager, "offError").mockImplementation(() => {});
      const t = town();
      const send = vi.mocked(socketManager.sendMessage);
      t.press(t.keys.esc);
      t.heard();
      t.option("change")!.handlers.pointerup();
      expect(send).toHaveBeenCalledWith(ActionType.LeaveHub, {});
      expect(menuOver(t.hub)).toBeDefined();
      expect(t.heard()).toEqual(["menu_click"]);
      t.hub.release("shutdown");
      expect(t.heard()).toEqual([]);
    });

    it("should play menu_click on Leave the queue, and nothing as the server's answer closes the menu (§ Change M6)", () => {
      const listeners = new Map<string, (payload: unknown) => void>();
      vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
      vi.spyOn(socketManager, "onError").mockImplementation(() => {});
      const t = town();
      t.hub.listenForQueue();
      t.hub.queued = true;
      t.press(t.keys.esc);
      t.heard();
      t.option("leave")!.handlers.pointerup();
      expect(menuOver(t.hub)).toBeDefined();
      expect(t.heard()).toEqual(["menu_click"]);
      listeners.get(ActionType.LeaveQueue)!({});
      expect(menuOver(t.hub)).toBeUndefined();
      expect(t.heard()).toEqual([]);
    });
  });

  // the E's open is the chest's lid since the owner's amendment of S2, 2026-11-14 (merge with main)
  it("should play stash_open on the stash chest's E, and inventory_close as the stash view closes", () => {
    const t = town();
    const golden = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Quartermaster's store")!;
    t.hub.roofs = [{ house: { id: "store", x: golden.x, y: golden.y, width: golden.w, height: golden.h }, baked: false, parts: [] }];
    t.hub.selfEntityID = "me";
    t.hub.views = new Map([["me", { pos: { x: HUB_STASH_CHEST.at.x + 30, y: HUB_STASH_CHEST.at.y } }]]);
    t.hub.npcs = new Map();
    t.answer(t.keys.e);
    expect(t.gear.stashOpen()).toBe(true);
    expect(t.heard()).toEqual(["stash_open"]);
    // the bare view above is too bare to ease each frame
    t.hub.views = new Map();
    t.press(t.keys.i);
    expect(t.heard()).toEqual(["inventory_close"]);
  });

  // FS-AND39 R6 as the owner amended it, 2026-11-14 (「按倉庫就顯示倉庫的聲音」; FS-WDM0X S2 amended): the
  // stash chest's E is one press, one sound, the chest's lid in place of the window's open; a refused E
  // plays nothing. The UI scene's act plays it (FS-TQZ5J § Change: Merge with main, 2026-11-14)
  describe("the stash chest's lid (FS-AND39 R6; FS-WDM0X S2 as amended 2026-11-14)", () => {
    function atTheChest() {
      const t = town();
      const golden = HUB_TOWN_GOLDEN.buildings.find((b) => b.name === "Quartermaster's store")!;
      t.hub.roofs = [{ house: { id: "store", x: golden.x, y: golden.y, width: golden.w, height: golden.h }, baked: false, parts: [] }];
      t.hub.selfEntityID = "me";
      t.hub.views = new Map([["me", { pos: { x: HUB_STASH_CHEST.at.x + 30, y: HUB_STASH_CHEST.at.y } }]]);
      t.hub.npcs = new Map();
      return t;
    }

    it("should play stash_open alone as E opens the stash, not inventory_open", () => {
      const t = atTheChest();
      t.answer(t.keys.e);
      expect(t.gear.stashOpen()).toBe(true);
      expect(t.heard()).toEqual(["stash_open"]);
    });

    it("should keep inventory_open for the inventory opened any other way", () => {
      const t = town();
      t.press(t.keys.i);
      expect(t.heard()).toEqual(["inventory_open"]);
    });

    it("should play nothing on an E the stash refuses", () => {
      const t = atTheChest();
      t.gear.openStash.mockReturnValueOnce(false);
      t.answer(t.keys.e);
      expect(t.gear.openStash).toHaveBeenCalledTimes(1);
      expect(t.heard()).toEqual([]);
    });

  });

  it.each<[string, (t: Town) => void, (t: Town) => void]>([
    ["I with the menu open", (t) => t.press(t.keys.esc), (t) => t.press(t.keys.i)],
    ["T with the menu open", (t) => t.press(t.keys.esc), (t) => t.party.pressT()],
  ])("should play nothing on a refused key: %s (S6)", (_press, arrange, refused) => {
    const t = town();
    arrange(t);
    t.heard();
    refused(t);
    expect(t.heard()).toEqual([]);
  });

  it.each<[string, (t: Town) => void, (t: Town) => void]>([
    ["the Party icon in a dialogue", (t) => void (t.hub.dialogue = {}), (t) => t.pressIcon("party")],
    ["the Menu icon in a dialogue", (t) => void (t.hub.dialogue = {}), (t) => t.pressIcon("menu")],
  ])("should play menu_error on a refused icon press: %s (§ Change M10)", (_press, arrange, refused) => {
    const t = town();
    arrange(t);
    t.heard();
    refused(t);
    expect(t.heard()).toEqual(["menu_error"]);
  });

  it("should play nothing on the envelope pressed with the menu open: the menu's blocker takes that press first", () => {
    const t = town();
    t.press(t.keys.esc);
    t.heard();
    t.envelope();
    expect(t.heard()).toEqual([]);
  });

  // the menu and the letter panel each stand alone (FS-3EBCA R15, R17), so each is left open on its own
  it.each<[string, (t: Town) => void]>([
    ["the inventory, the character panel and the party panel", (t) => (t.press(t.keys.i), t.press(t.keys.c), t.party.pressT())],
    ["the stash view", (t) => t.gear.openStash()],
    ["the letter panel", (t) => t.envelope()],
    ["the menu", (t) => t.press(t.keys.esc)],
    ["OPTIONS", (t) => (t.press(t.keys.esc), t.option("options")!.handlers.pointerup())],
  ])("should play nothing as the town is left with %s open (S4)", (_open, open) => {
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    const t = town();
    open(t);
    t.heard();

    // the town stops: its leaving takes the UI scene's menu down (FS-TQZ5J R20), its release its windows
    (t.hub as unknown as { events: Emitter }).events.emit("shutdown");
    t.hub.release("shutdown");

    expect(menuOver(t.hub)).toBeUndefined();
    expect(t.gear.isOpen()).toBe(false);
    expect(t.heard()).toEqual([]);
  });

  it("should play nothing as a party panel carried open from the last world appears, and party_close as it is closed here", () => {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const env = hubOnStage();
    const hub = env.hub as unknown as typeof env.hub & Windowed;
    const heard = hearOn(hub as unknown as Record<string, unknown>);
    // the panel's state is the store's, which the last world left open
    const party = partyPanelOver(hub, "hub", (w) => {
      const made = partyPanelOn(w.blocked, w.opening, w.wrapper);
      usePartyStore.getState().togglePanel();
      return made;
    });
    hub.update(0, 16);
    expect(party.panel.isOpen()).toBe(true);
    expect(heard()).toEqual([]);
    party.pressT();
    expect(heard()).toEqual(["party_close"]);
  });

});

// FS-WDM0X § Change: Menu, dialog and notice sounds (I-WDM0X-6): the town says when the player opened
// a dialogue (dialog_open) and marks the door's ways as confirms and a resident's Leave as a cancel. Its
// notices carry no importance: none chimes (owner listening check 2026-11-14).
describe("the town's dialog and notice sounds (FS-WDM0X § Change: Menu, dialog and notice sounds, M11, M12, M15; owner listening check)", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("should play dialog_open as E opens a figure's card, and menu_click alone as its Go on turns the page", () => {
    const { hub, talkTo, choice } = hubOnStage();
    const heard = hearWorld(hub, "hub");

    talkTo("storyteller");
    expect(heard()).toEqual(["dialog_open"]);

    choice("on")!.handlers.pointerup();
    expect(choice("farewell")).toBeDefined();
    expect(heard()).toEqual(["menu_click"]);
  });

  it("should play dialog_open as the player steps into the Spire's gate, dialog_cancel on Esc, and dialog_open again on E there", () => {
    const { hub, atTheDoor, answer, keys } = hubOnStage();
    const heard = hearWorld(hub, "hub");

    atTheDoor();
    expect(heard()).toEqual(["dialog_open"]);
    answer(keys.esc);
    expect(hub.dialogue).toBeUndefined();
    expect(heard()).toEqual(["dialog_cancel"]);
    answer(keys.e);
    expect(hub.dialogue).toBeDefined();
    expect(heard()).toEqual(["dialog_open"]);
  });

  it("should play dialog_confirm for each of the door's ways, and nothing as the server's refusal draws the door again", () => {
    const { hub, atTheDoor, choice, refuse } = queuedHubOnStage();
    const heard = hearWorld(hub, "hub");
    atTheDoor();
    heard();

    choice("solo")!.handlers.pointerup();
    expect(heard()).toEqual(["dialog_confirm"]);
    refuse("start_solo", "Leave the queue first.");
    expect(hub.dialogue).toBeDefined();
    expect(heard()).toEqual([]);
    choice("queue")!.handlers.pointerup();
    choice("enter")!.handlers.pointerup();
    expect(heard()).toEqual(["dialog_confirm", "dialog_confirm"]);
  });

  it("should play dialog_cancel for a resident's Leave and the storekeeper's Farewell", () => {
    const resident = hubOnStage();
    const heardResident = hearWorld(resident.hub, "hub");
    resident.talkTo("villager");
    heardResident();
    resident.choice("leave")!.handlers.pointerup();
    expect(heardResident()).toEqual(["dialog_cancel"]);

    const keeper = hubOnStage();
    const heardKeeper = hearWorld(keeper.hub, "hub");
    keeper.talkTo("storekeeper");
    heardKeeper();
    keeper.choice("farewell")!.handlers.pointerup();
    expect(heardKeeper()).toEqual(["dialog_cancel"]);
  });

  it("should say the server turning down a move between worlds and an item-level notice alike: words and look, nothing marked important", () => {
    const { hub, ui, refuse } = queuedHubOnStage();
    const told: unknown[] = [];
    ui().bridge.onScreen({ notice: (n) => void told.push(n) });

    refuse("find_game", "Walk to the Spire's door first.");
    hub.enteringField = true;
    refuse("enter_field", "The field is closed.", "unknown");
    // a gear notice is the UI scene's own, said in the town's look (FS-TQZ5J § Change: Phase 3, R50)
    ui().bridge.notice({ text: "Your bag is full.", look: { world: "hub" } });

    expect(told.map((n) => Object.keys(n as object))).toEqual([
      ["text", "look"],
      ["text", "look"],
      ["text", "look"],
    ]);
  });
});

// FS-TQZ5J § Change: Batch 4: the mailbox (I-TQZ5J-40, R103): the letter panel is the UI scene's, its open
// state the mailbox store's as before; the town reports it and answers its close by the store
describe("HubScene the letter panel's open state, from the mailbox store (FS-TQZ5J § Change: Batch 4, R103)", () => {
  afterEach(() => useMailboxStore.setState({ panelOpen: false }));

  it("should report the store's letter panel in its windows, and close it there on close: letter", () => {
    const { hub } = hubOnStage();
    const town = hub as unknown as { mailbox?: unknown; worldSide(): import("@/ui/uiBridge").WorldSide };
    town.mailbox = letterPanelState();
    const side = town.worldSide();
    expect(side.windows().letter).toBe(false);
    useMailboxStore.setState({ panelOpen: true });
    expect(side.windows().letter).toBe(true);
    side.answer({ kind: "close", window: "letter" });
    expect(useMailboxStore.getState().panelOpen).toBe(false);
  });

  // batch 6 review (LOW): the town's invites stack above nothing, as it reported no floor before
  it("should report no invites stacked above the UI scene's chat window (FS-TQZ5J § Change: Batch 6, R132)", () => {
    const { hub } = hubOnStage();
    const town = hub as unknown as { worldSide(): import("@/ui/uiBridge").WorldSide };
    expect(town.worldSide().invitesAboveChat ?? false).toBe(false);
  });
});

describe("HubScene's level bar, the UI scene's (FS-TQZ5J § Change: Batch 5, R67, R68)", () => {
  it("should hand the player's progress through the bridge on each state, as plain data, and build no bar of its own", () => {
    const { hub } = hubOnStage();
    Object.assign(hub, { placePlayer: vi.fn(), renderStructures: vi.fn(), drawScenery: vi.fn(), renderNPCs: vi.fn() });
    hub.views = new Map();
    const told: unknown[] = [];
    uiSceneOn(hub, "hub", { row: false }).bridge.onScreen({ hud: (message) => void told.push(message) });
    const me = { entity_id: "me", position: AWAY, level: 2, experience: 150, level_floor: 100, next_level_at: 230 };
    hub.renderState({ world_type: "hub", current_player: me, other_players: [], walls: [], gates: HUB_GATES });
    expect(told).toEqual([
      { world: "hub", kind: "progress", progress: { level: 2, experience: 150, level_floor: 100, next_level_at: 230 } },
    ]);
    expect(hub.progressHud).toBeUndefined();
  });
});

const { ProgressHud } = await import("@/ui/ProgressHud");

// FS-77DVN §C.13, §A.4 (I-77DVN-1): the town keeps its XP bar mount, re-placed with the view.
describe("HubScene the XP bar along the bottom (FS-77DVN §C.13, §A.4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // the bar is the UI scene's, drawn from what the town hands (FS-TQZ5J § Change: Batch 5; merge with
  // main, 2026-11-14)
  function levelledHub() {
    const stage = hubOnStage();
    hudOver(stage.hub, "hub");
    Object.assign(stage.hub, {
      placePlayer: vi.fn(),
      renderStructures: vi.fn(),
      drawScenery: vi.fn(),
      renderNPCs: vi.fn(),
    });
    const render = (player: Record<string, unknown>) =>
      stage.hub.renderState({
        world_type: "hub",
        current_player: { entity_id: "me", username: "Ignis", class: "mage", position: AWAY, ...player },
        other_players: [],
        walls: [],
        gates: [],
      });
    return { ...stage, render };
  }

  it("should mount the bar from current_player", () => {
    const show = vi.spyOn(ProgressHud.prototype, "show");
    const { render } = levelledHub();

    render({ level: 3, experience: 250, level_floor: 230, next_level_at: 400 });

    expect(show).toHaveBeenCalledWith({ level: 3, experience: 250, level_floor: 230, next_level_at: 400 });
  });

  it("should draw no bar for a state that carries no level", () => {
    const show = vi.spyOn(ProgressHud.prototype, "show");
    const { render } = levelledHub();

    render({});

    expect(show).not.toHaveBeenCalled();
  });

  it("should place the bar again when the view changes", () => {
    const relayout = vi.spyOn(ProgressHud.prototype, "relayout").mockImplementation(() => {});
    const { hub, render } = levelledHub();
    render({ level: 3, experience: 250, level_floor: 230, next_level_at: 400 });

    hudOver(hub, "hub").relayout();

    expect(relayout).toHaveBeenCalledTimes(1);
  });
});

// FS-E1ZDG §K.41: a second, smaller line under every player's name with their title, own and others'
describe("HubScene the nameplates' title line (FS-E1ZDG §K.41)", () => {
  type Hub = { placePlayer(player: unknown, isSelf: boolean): void; art: unknown };
  const onStage = () => {
    const { hub: raw, stage } = hubOnStage();
    const hub = raw as unknown as Hub;
    hub.art = ArtLibrary.empty({ warn: () => {} });
    return { hub, stage };
  };
  const entry = (entity_id: string, extra: Record<string, unknown> = {}) => ({
    entity_id,
    id: entity_id,
    username: entity_id,
    class: "warrior",
    position: { x: 300, y: 300 },
    direction: { vx: 0, vy: 0, speed: 0 },
    ...extra,
  });
  const words = (made: Made[]) => made.filter((m) => !m.destroyed && m.kind === "text").map((m) => m.args[2]);

  it("should draw the title under the name of a player who holds a spec, and none for one who does not", () => {
    const { hub, stage } = onStage();
    hub.placePlayer(entry("Bram", { specialization: "berserker" }), true);
    hub.placePlayer(entry("Wren", { class: "archer" }), false);
    expect(words(stage.made)).toEqual(["Bram", "Berserker", "Wren"]);
  });

  it("should show the title from the next state after a pick in town", () => {
    const { hub, stage } = onStage();
    hub.placePlayer(entry("Bram"), true);
    hub.placePlayer(entry("Bram", { specialization: "guardian" }), true);
    expect(words(stage.made)).toEqual(["Bram", "Guardian"]);
  });

  // FS-8RZ51 §Change: A reset at the Confessor, U36 and §Edge States (a party member watching): the state
  // after a reset drops `specialization` from the player's entry and from how others see them
  it("should take the title down, re-dress the look and drop the aura from the next state after a reset, own and another's", () => {
    const { hub: raw, stage } = onStage();
    const hub = raw as Hub & { looks?: { see: ReturnType<typeof vi.fn> }; auras?: { see: ReturnType<typeof vi.fn> } };
    hub.placePlayer(entry("Bram", { specialization: "guardian" }), true);
    hub.placePlayer(entry("Wren", { class: "mage", specialization: "spellwarden" }), false);
    expect(words(stage.made)).toEqual(["Bram", "Guardian", "Wren", "Spellwarden"]);
    hub.looks = { see: vi.fn() };
    hub.auras = { see: vi.fn() };

    const bram = entry("Bram", { passive_ranks: {} });
    const wren = entry("Wren", { class: "mage" });
    hub.placePlayer(bram, true);
    hub.placePlayer(wren, false);

    expect(words(stage.made)).toEqual(["Bram", "Wren"]);
    for (const seen of [hub.looks.see, hub.auras.see])
      expect(seen.mock.calls).toEqual([
        ["Bram", bram],
        ["Wren", wren],
      ]);
  });
});

// FS-1J1CB §E R35: the town's bodies carry their auras, own and others', hidden with the body.
describe("HubScene auras (FS-1J1CB R35)", () => {
  const view = (visible: boolean, pos: { x: number; y: number }) => ({
    sprite: { visible },
    pos,
    anim: { baked: true, crown: 70 },
    target: { ...pos },
    title: { show: vi.fn() },
  });

  it("should follow every body at its drawn feet each frame, and none while it is hidden in another house", () => {
    const hub = new HubScene() as unknown as {
      auras: { follow: ReturnType<typeof vi.fn> };
      views: Map<string, unknown>;
      followAuras(time: number): void;
    };
    hub.auras = { follow: vi.fn() };
    hub.views = new Map<string, unknown>([
      ["me", view(true, { x: 10, y: 20 })],
      ["inside", view(false, { x: 30, y: 40 })],
    ]);

    hub.followAuras(500);

    expect(hub.auras.follow.mock.calls).toEqual([
      ["me", { x: 10, y: 20 }, 70, 500],
      ["inside", null, 70, 500],
    ]);
  });

  it("should give a body its aura from each state, and take it with the body", () => {
    const hub = new HubScene() as unknown as {
      auras: { see: ReturnType<typeof vi.fn>; forget: ReturnType<typeof vi.fn> };
      views: Map<string, unknown>;
      placePlayer(player: unknown, isSelf: boolean): void;
    };
    hub.auras = { see: vi.fn(), forget: vi.fn() };
    hub.views = new Map<string, unknown>([["w", view(true, { x: 0, y: 0 })]]);
    const player = { entity_id: "w", class: "mage", specialization: "spellwarden", position: { x: 5, y: 5 } };

    hub.placePlayer(player, false);

    expect(hub.auras.see).toHaveBeenCalledWith("w", player);
  });
});

const graveyard = await import("@/render/world/hubGraveyard");

describe("HubScene the graveyard and the wayside cross (FS-R4MYX R27–R29, R41, T17–T20; FS-KYPQ9 §A.9)", () => {
  type Manifest = { sheets: Record<string, { animations: Record<string, { frames: unknown[][] }> }> };
  const SHIPPED = (): Manifest =>
    JSON.parse(readFileSync(new URL("../../public/art/manifest.json", import.meta.url), "utf8")) as Manifest;
  /** The sheets the graveyard and the wayside cross draw from, the reused dead trees among them. */
  const SHEETS = ["headstone", "grave_flowers", "grave_mound", "stone_cross", "wayside_cross", "graveyard_wall", "tree_dead", "tree_dead_snag"];

  /**
   * The shipped manifest with the graveyard's sheets as the bake lays them out (I-R4MYX-8), on a
   * town frame: whatever the bake has shipped, this suite needs none of it.
   */
  function withGraveyardArt(): Manifest {
    const m = SHIPPED();
    const like = m.sheets.flower_box;
    const frame = like.animations.x.frames[0][0];
    const sheet = (animations: Record<string, number>) => ({
      ...like,
      animations: Object.fromEntries(
        Object.entries(animations).map(([name, n]) => [name, { fps: 0, loop: false, frames: [Array(n).fill(frame)] }]),
      ),
    });
    m.sheets.headstone = sheet({ intact: 2, weathered: 3, broken: 2 });
    m.sheets.grave_flowers = sheet({ fresh: 1, withered: 1 });
    m.sheets.grave_mound = sheet({ default: 1 });
    m.sheets.stone_cross = sheet({ default: 1 });
    // older art than the code: a manifest that still has the bell frame's sheet (T17)
    m.sheets.belfry = sheet({ default: 1 });
    m.sheets.wayside_cross = sheet({ default: 1 });
    m.sheets.graveyard_wall = sheet({ x: 2, y: 2 });
    m.sheets.tree_dead = sheet({ variants: 2 });
    m.sheets.tree_dead_snag = sheet({ variants: 2 });
    return m;
  }

  /** The shipped manifest with none of the graveyard's sheets. */
  function withoutGraveyardArt(): Manifest {
    const m = SHIPPED();
    for (const name of SHEETS) delete m.sheets[name];
    return m;
  }

  interface SceneryHub {
    art: unknown;
    lightMap?: { add: ReturnType<typeof vi.fn> };
    occluders: { items: { sprite: Made }[] };
    drawScenery(walls: unknown[]): void;
  }

  /** The town's walls as hub_map.go lays them out, the bell tower's included, from its golden: blocked() has the last word. */
  const TOWN_WALLS = townWalls();

  /** The scenery drawn round the town with `manifest`: what was placed, and the hub. */
  function scenery(manifest: Manifest) {
    vi.mocked(world.addProp).mockClear();
    const { hub: raw } = hubOnStage();
    const hub = raw as unknown as SceneryHub;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    hub.art = new ArtLibrary(manifest as never, { warn: () => {} });
    hub.lightMap = { add: vi.fn() };
    hub.drawScenery(TOWN_WALLS);
    const placed = vi.mocked(world.addProp).mock.calls.map(([, , sheet, at, q], i) => ({
      sheet,
      at,
      animation: q?.animation,
      index: q?.index ?? 0,
      sprite: (vi.mocked(world.addProp).mock.results[i].value as { sprite: Made }).sprite,
    }));
    return { hub, placed, warned: warn.mock.calls.map((c) => String(c[0])) };
  }

  const same = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x === b.x && a.y === b.y;
  const ALL = [...graveyard.HUB_GRAVEYARD, ...graveyard.HUB_GRAVEYARD_WALL, graveyard.HUB_WAYSIDE_CROSS];

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should stand every piece on its spot with its state and variant when the sheets exist", () => {
    const { placed } = scenery(withGraveyardArt());
    for (const piece of ALL) {
      // by its animation too: where two wall runs meet at a corner, a trimmed x tile and a trimmed
      // y tile share one origin
      const mine = placed.filter((p) => p.sheet === piece.sheet && same(p.at, piece.at) && p.animation === piece.animation);
      expect(mine, `${piece.sheet} at (${piece.at.x}, ${piece.at.y})`).toHaveLength(1);
      expect([mine[0].animation, mine[0].index]).toEqual([piece.animation, piece.index ?? 0]);
    }
  });

  it("should draw no bell frame by the door, even from a manifest that still has its sheet (T17)", () => {
    const { placed } = scenery(withGraveyardArt());
    expect(placed.filter((p) => /belfry/.test(p.sheet))).toEqual([]);
    expect(Object.keys(graveyard)).not.toContain("HUB_BELFRY");
  });

  it("should fade the tall pieces over the player: the crosses, the dead trees and the wayside cross", () => {
    const { hub, placed } = scenery(withGraveyardArt());
    const fading = new Set(hub.occluders.items.map((i) => i.sprite));
    const ours = placed.filter((p) => ALL.some((g) => g.sheet === p.sheet && same(g.at, p.at)));
    const tall = ours.filter((p) => fading.has(p.sprite)).map((p) => p.sheet).sort();
    expect(tall).toEqual(["stone_cross", "stone_cross", "tree_dead", "tree_dead", "tree_dead_snag", "wayside_cross"]);
  });

  it("should sort the wall's pieces by their tile's back corner and trim the last of a run", () => {
    const { placed } = scenery(withGraveyardArt());
    for (const piece of graveyard.HUB_GRAVEYARD_WALL) {
      const { sprite } = placed.find((p) => p.sheet === "graveyard_wall" && same(p.at, piece.at) && p.animation === piece.animation)!;
      expect(sprite.depth).toBe(iso.worldDepth(piece.depthAt.x, piece.depthAt.y));
      expect(sprite.calls.includes("setCrop")).toBe(piece.keep < 1);
    }
  });

  it("should lay the flowers on a mound over its earth", () => {
    const { placed } = scenery(withGraveyardArt());
    const onMound = graveyard.HUB_GRAVEYARD.find((p) => p.sheet === "grave_flowers" && p.depthAt)!;
    const flowers = placed.find((p) => p.sheet === "grave_flowers" && same(p.at, onMound.at))!;
    const mound = placed.find((p) => p.sheet === "grave_mound" && same(p.at, onMound.depthAt!))!;
    expect(flowers.sprite.depth).toBeGreaterThan(mound.sprite.depth!);
  });

  it("should draw nothing of the graveyard or the wayside cross without their sheets, and say which are missing", () => {
    const { placed, warned } = scenery(withoutGraveyardArt());
    expect(placed.filter((p) => ALL.some((g) => g.sheet === p.sheet && same(g.at, p.at)))).toEqual([]);
    const warning = warned.find((w) => w.startsWith("hub: no art for"));
    for (const name of SHEETS) expect(warning).toContain(`"${name}"`);
  });
});
