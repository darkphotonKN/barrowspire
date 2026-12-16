import type { FieldId } from "@/assets/types/client";
import { classDefaults } from "@/data/classDefaults";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeldForTests } from "@/audio/sfxSetting";
import ainVeshanGolden from "@/render/world/ainVeshan.golden.json";
import ashmarSandsGolden from "@/render/world/ashmarSands.golden.json";
import tombsGolden from "@/render/world/tombs.golden.json";
import varnholdGolden from "@/render/world/varnhold.golden.json";
import wayfarersRoadGolden from "@/render/world/wayfarersRoad.golden.json";
import type { FieldLoreObjects as LoreObjects, LorePort } from "./fieldLoreObjects";
import type { FieldResidentViews as ResidentViews } from "./fieldResidentViews";

// node has no window, so an effects level a test sets is held for the module's life: each test starts a new visit
afterEach(() => resetHeldForTests());

// The chat input's text field is a real <input> in the browser; this suite runs without a DOM,
// so the field is a silent stand-in. The input's rules are tested in ui/chatInput.test.ts.
vi.mock("@/ui/chatInputField", () => ({
  domChatInputField: () => ({
    value: "",
    channel: "area",
    focus: () => undefined,
    blur: () => undefined,
    show: () => undefined,
    hide: () => undefined,
    moveTo: () => undefined,
    destroy: () => undefined,
  }),
}));

// The party panel's invite field is the same kind of real <input>: a silent stand-in too.
vi.mock("@/ui/partyInviteField", () => ({
  domPartyInviteField: () => ({
    value: "",
    setEnabled: () => undefined,
    blur: () => undefined,
    show: () => undefined,
    hide: () => undefined,
    moveTo: () => undefined,
    destroy: () => undefined,
  }),
}));

// The vignette paints into a real <canvas>: no DOM here either, and the atmosphere has its own
// suite (utils/atmosphere.test.ts).
vi.mock("@/utils/atmosphere", () => ({ createAtmosphere: () => undefined }));
// the world's closer camera and its HUD's are worldView.test.ts's; the stub has one camera
vi.mock("@/render/viewport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/render/viewport")>()),
  zoomWorldView: () => {},
}));

// A Phaser stand-in: the scene base class on Phaser's event emitter, its key poll, math and geometry.
vi.mock("phaser", async () => (await import("./phaser.standin")).phaserStandIn());

// A hut's drawing is watched through these, called through to the real helpers, as the town's is
// (HubScene.test.ts): which walls go to the building pieces, which footprints get a placeholder
// block, and what the verges drew (FS-6J5F3 §C).
vi.mock("@/render/world", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/render/world")>();
  return {
    ...real,
    addBuildings: vi.fn(real.addBuildings),
    addProp: vi.fn(real.addProp),
    addDressing: vi.fn(real.addDressing),
    addWalls: vi.fn(real.addWalls),
    showState: vi.fn(real.showState),
  };
});
vi.mock("@/render/iso", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/render/iso")>();
  return { ...real, addUprightBlock: vi.fn(real.addUprightBlock) };
});

const { FieldScene } = await import("./FieldScene");
const { RUN_ACTIONS } = await import("./runActions");
const { screenToWorld } = await import("@/render/iso");
const { socketManager } = await import("@/utils/class/SocketManager");
const { ActionType } = await import("@/assets/types/client");
const { EquipmentHud } = await import("@/ui/EquipmentHud");const hudCorner = await import("@/ui/hudCornerLayout");
const { cornerRowOn } = await import("@/ui/uiSceneCorner.standin");
const { gearOver, menuOver, partyPanelOver, uiSceneOn } = await import("@/ui/uiSceneMenu.standin");
const { chatWiring } = await import("@/ui/uiSceneChat");
const { FieldLoreObjects } = await import("./fieldLoreObjects");
const { FieldResidentViews } = await import("./fieldResidentViews");
const { questsPort } = await import("./questPort");
const { createQuestStore, useQuestStore } = await import("@/stores/questStore");
const { FIELD_QUEST_MARK_STROKE, MARKER_DEPTH } = await import("@/render/markers");
const { fieldLoreOf } = await import("@/ui/fieldLore");
/** Whether the UI scene's chat may take the keys over the field (FS-TQZ5J § Change: Batch 6, R126). */
const chatMayOpen = (field: object) => chatWiring(uiSceneOn(field, "field", { row: false }).bridge).mayOpen();
/** The player typing in the UI scene's chat over the field, or not (FS-TQZ5J § Change: Batch 6, R127). */
const typeInChat = (field: object, on = true) => uiSceneOn(field, "field", { row: false }).bridge.reportUi({ typing: on });
const { hudOver } = await import("@/ui/uiSceneHud.standin");
const { equipmentPiece } = await import("@/ui/uiSceneGear");
type UiKey = import("@/ui/uiSceneMenu.standin").UiKey;
type GearKey = import("@/ui/uiSceneGear").GearKey;
type GearWiring = import("@/ui/uiSceneGear").GearWiring;

/** The UI scene's keys, by the field's key event names (FS-TQZ5J R17, R18): Esc and the menu's. */
const UI_KEYS: Record<string, UiKey> = {
  ESC: "esc",
  ENTER: "enter",
  ONE: "one",
  TWO: "two",
  THREE: "three",
  LEFT: "left",
  RIGHT: "right",
};

/**
 * The gear's and the satchel's keys, by the field's key event names: the UI scene's since phase 3,
 * heard on their key events as the field heard them (FS-TQZ5J § Change: Phase 3, R56).
 */
const GEAR_KEYS: Record<string, GearKey> = { I: "inventory", B: "inventory", C: "character", Q: "close", E: "equip", F: "take" };

/**
 * A key pressed over the field: the UI scene acts on it on its frame or its key event, before the world
 * (FS-TQZ5J R21), its menu slot drawn on the field's stage; the field's own handler for it runs too,
 * where it binds one (only E, shared by state: § Change: Phase 3, R56).
 */
function keyOver(field: object, keys: Map<string, () => void>, name: string): void {
  const ui = UI_KEYS[name];
  if (ui) uiSceneOn(field, "field", { row: false }).key(ui);
  const gear = GEAR_KEYS[name];
  if (gear) uiSceneOn(field, "field", { row: false }).gearKey(gear);
  keys.get(`keydown-${name}`)?.();
}

/**
 * The UI scene's gear over the field (FS-TQZ5J § Change: Phase 3, R50), on plain state the test reads:
 * its panels open or shut as the UI scene opens and shuts them. Returns the wiring the UI scene gave it
 * (its × runs through `wrapper`, as GearOverlay's does).
 */
function plainGearOver(field: object, gear: { inventory: boolean; character: boolean }): () => GearWiring {
  let wired: GearWiring | undefined;
  gearOver(field, "field", (_w, wiring) => {
    wired = wiring;
    return {
      gear: {
        isInventoryOpen: () => gear.inventory,
        isCharacterOpen: () => gear.character,
        stashOpen: () => false,
        toggle: () => (gear.inventory = !gear.inventory),
        toggleCharacter: () => (gear.character = !gear.character),
        hide: () => {
          const was = gear.inventory || gear.character;
          gear.inventory = gear.character = false;
          return was;
        },
        equipKey: () => false,
        openStash: () => false,
        seen: () => {},
        setCharacterLevel: () => {},
        taken: () => {},
        roomForOne: () => true,
        release: () => {},
      },
    };
  });
  return () => wired!;
}

/** The UI scene's menu slot filled (or emptied) over the field (FS-TQZ5J R10), as every guard of the field's reads it. */
function menuUpOver(field: object, open = true): void {
  uiSceneOn(field, "field", { row: false }).bridge.reportUi({ menuOpen: open });
}
const { palette } = await import("@/utils/canvasPalette");
const { FALLEN_LINE } = await import("./fieldFallen");
const { viewport } = await import("@/render/viewport");
const { sceneSystems } = await import("./sceneEnd.standin");
const { absorbing } = await import("./phaser.standin");
const { recordingStage } = await import("./recordingStage.standin");const { EventEmitter } = await import("eventemitter3");
const { MEADOWS_LOOK } = await import("@/render/world/fieldLook");const { FOREST_SIZE } = await import("@/render/world/forest.fixture");
/** The road home as the Meadows' state carries it. */
const ROAD_HOME = {
  entity_id: "road-home",
  destination: "hub",
  position: { x: 40, y: 1300 },
  range: 80,
};
/** Where a player arrives: just inside the road, beyond its reach. */
const ARRIVAL = { x: 180, y: 1300 };

interface FieldUnderTest {
  add: unknown;
  cameras: { main: { width: number; startFollow: ReturnType<typeof vi.fn> } };
  time: { delayedCall: ReturnType<typeof vi.fn> };
  scene: { start: ReturnType<typeof vi.fn> };
  listen(): void;
  release(end: "shutdown" | "destroy"): void;
  renderState(state: unknown): void;
  followEntrance(pos: { x: number; y: number }, gates: unknown[]): void;
  placePlayer(...args: unknown[]): void;
  drawGround(...args: unknown[]): void;
  drawObstacles(...args: unknown[]): void;
  drawGates(...args: unknown[]): void;
  views: Map<string, unknown>;
}

/** The field with its listeners up, the texts it writes recorded, and the server's refusals at hand. */
function fieldOnStage() {
  const field = new FieldScene() as unknown as FieldUnderTest;
  const texts: string[] = [];
  const any = absorbing();
  field.add = {
    text: (_x: number, _y: number, content: string) => {
      texts.push(content);
      return any;
    },
    // the XP bar's (FS-77DVN §C.13)
    graphics: () => any,
    // the ability bar's grounds (FS-Q18Q3 R33)
    zone: () => any,
  };
  field.cameras = { main: { width: 800, startFollow: vi.fn() } };
  field.time = { delayedCall: vi.fn() };
  field.scene = { start: vi.fn() };
  Object.assign(field, {
    // the cursor is handed back on release
    input: { setDefaultCursor: vi.fn() },
    placePlayer: vi.fn(),
    drawGround: vi.fn(),
    drawObstacles: vi.fn(),
    drawGates: vi.fn(),
  });

  const errors = new Map<string, (info: unknown) => void>();
  vi.spyOn(socketManager, "onError").mockImplementation((action, cb) => {
    errors.set(action, cb as (info: unknown) => void);
  });
  vi.spyOn(socketManager, "offError").mockImplementation(() => {});
  const replies = new Map<string, (payload: unknown) => void>();
  vi.spyOn(socketManager, "on").mockImplementation((action, cb) => {
    replies.set(action, cb);
  });
  vi.spyOn(socketManager, "off").mockImplementation(() => {});
  const send = vi
    .spyOn(socketManager, "sendMessage")
    .mockImplementation(() => {});
  field.listen();
  const reply = (action: string, payload: unknown) =>
    replies.get(action)?.(payload);

  const standAt = (pos: { x: number; y: number }) =>
    field.followEntrance(pos, [ROAD_HOME]);
  const refuse = (reason: string) =>
    errors.get(ActionType.LeaveField)?.({
      action: ActionType.LeaveField,
      error: "x",
      message: "x",
      reason,
    });
  // the UI scene up over the field, its notices drawn on the field's stage (FS-TQZ5J A2 R33)
  uiSceneOn(field, "field", { row: false });
  // and its HUD, the bars and the ability card, drawn on the field's stage (FS-TQZ5J § Change: Batch 5, R67)
  hudOver(field, "field");
  return { field, texts, send, standAt, refuse, reply };
}

/**
 * A field ready for create(): every Phaser surface it draws on answers anything, numbers as 0, and
 * the socket subscriptions are stubbed.
 */
function fieldToCreate<T>() {
  const field = new FieldScene() as unknown as T & {
    init(data?: { field?: string }): void;
    create(data?: { field?: string }): void;
  };
  const stub = absorbing();
  Object.assign(field, {
    add: stub,
    make: stub,
    textures: stub,
    cache: stub,
    scale: stub,
    tweens: stub,
    time: stub,
    sys: stub,
    input: stub,
    cameras: { main: stub },
    bindInput: vi.fn(),
    createPiles: vi.fn(),
  });
  vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
  vi.spyOn(socketManager, "onError").mockImplementation(() => {});
  vi.spyOn(socketManager, "on").mockImplementation(() => {});
  return { field, stub };
}

describe("FieldScene the road home (FS-X2F2H §Requirements 14, 57, 60)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send leave_field once on walking into the entrance gate, and not on arriving beside it", () => {
    const { send, standAt } = fieldOnStage();

    standAt(ARRIVAL);
    expect(send).not.toHaveBeenCalled();

    standAt(ROAD_HOME.position);
    standAt({ x: 30, y: 510 });

    expect(send.mock.calls).toEqual([[ActionType.LeaveField, { to: "hub" }]]);
  });

  it("should say a refusal through the UI bridge in the field's look, gone as the field leaves (FS-TQZ5J A2 R33, R34)", () => {
    const { field, standAt, refuse } = fieldOnStage();
    const told: unknown[] = [];
    const ui = uiSceneOn(field, "field", { row: false });
    ui.bridge.onScreen({ notice: (n) => void told.push(n) });
    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    refuse("fallen");
    (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");

    expect(told).toHaveLength(1);
    expect(told[0]).toEqual(expect.objectContaining({ look: { world: "field" } }));
    expect(ui.bridge.world).toBeNull();
  });

  it("should say why in its own words on a refusal, and let the next step in ask again", () => {
    const { texts, send, standAt, refuse } = fieldOnStage();
    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    refuse("fallen");

    expect(texts).toHaveLength(1);

    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should leave the scene switch to world_entered", () => {
    const { field, standAt } = fieldOnStage();

    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    expect(field.scene.start).not.toHaveBeenCalled();
  });

  it("should forget an unanswered leave and the gate stood in on release", () => {
    const { field, send, standAt } = fieldOnStage();
    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    field.release("shutdown");
    field.listen();
    standAt(ROAD_HOME.position);

    expect(send).toHaveBeenCalledTimes(2);
  });

  it("should read the gate from the player's server-reported position in a field's state only", () => {
    const { field, send } = fieldOnStage();
    const state = (world_type: string, position: { x: number; y: number }) => ({
      world_type,
      current_player: { entity_id: "me", position },
      other_players: [],
      walls: [],
      gates: [ROAD_HOME],
    });

    field.renderState(state("hub", ROAD_HOME.position));
    expect(send).not.toHaveBeenCalled();

    field.renderState(state("field", ARRIVAL));
    field.renderState(state("field", ROAD_HOME.position));
    expect(send).toHaveBeenCalledTimes(1);
  });

});

// FS-JMQ16 §H R31, R36: every gate in a field's state is a way out, the road home one of them.
describe("FieldScene any gate is a way out (FS-JMQ16 §H R31, R36)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A road east to the Meadows, far from the road home. */
  const ROAD_EAST = { entity_id: "road-east", destination: "gentle_meadows", position: { x: 1900, y: 500 }, range: 80 };

  it("should send the destination of the gate walked into as to, once until answered", () => {
    const { field, send } = fieldOnStage();
    const gates = [ROAD_HOME, ROAD_EAST];

    field.followEntrance(ARRIVAL, gates);
    field.followEntrance(ROAD_EAST.position, gates);
    field.followEntrance({ x: 1890, y: 505 }, gates);
    field.followEntrance(ARRIVAL, gates);
    field.followEntrance(ROAD_HOME.position, gates);

    expect(send.mock.calls).toEqual([[ActionType.LeaveField, { to: "gentle_meadows" }]]);
  });

  it.each(["unknown_gate", "fallen"])("should say a %s refusal on the field, and let the next step in ask again", (reason) => {
    const { field, texts, send, refuse } = fieldOnStage();
    const gates = [ROAD_HOME, ROAD_EAST];
    field.followEntrance(ARRIVAL, gates);
    field.followEntrance(ROAD_EAST.position, gates);

    refuse(reason);

    expect(texts).toHaveLength(1);
    field.followEntrance(ARRIVAL, gates);
    field.followEntrance(ROAD_EAST.position, gates);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("FieldScene monsters and the fight (FS-X2F2H §Requirements 56)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const boarState = (world_type: string) => ({
    world_type,
    current_player: { entity_id: "me", position: ARRIVAL, current_health: 100 },
    other_players: [],
    walls: [],
    gates: [ROAD_HOME],
    monsters: [
      {
        entity_id: "b1",
        archetype: "boar",
        position: { x: 600, y: 420 },
        action: "idle",
      },
    ],
    projectiles: [],
  });

  it("should hand a field's state to the shared fight, and no other world's", () => {
    const { field } = fieldOnStage();
    const fight = { sync: vi.fn(), update: vi.fn(), release: vi.fn() };
    Object.assign(field, { fight });

    field.renderState(boarState("run"));
    expect(fight.sync).not.toHaveBeenCalled();

    const state = boarState("field");
    field.renderState(state);
    expect(fight.sync).toHaveBeenCalledWith(state);
  });

  it("should let the fight go on release, so the next visit starts empty", () => {
    const { field } = fieldOnStage();
    const fight = { sync: vi.fn(), update: vi.fn(), release: vi.fn() };
    Object.assign(field, { fight });

    field.release("shutdown");

    expect(fight.release).toHaveBeenCalledTimes(1);
    expect((field as unknown as { fight?: unknown }).fight).toBeUndefined();
  });
});

describe("FieldScene drop piles (FS-X2F2H §Requirements 33, 56, 59, 60)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pileState = (world_type: string) => ({
    world_type,
    current_player: {
      id: "member-me",
      entity_id: "me",
      position: ARRIVAL,
      current_health: 100,
      level: 3,
    },
    other_players: [],
    walls: [],
    gates: [ROAD_HOME],
    containers: [
      {
        container_id: "c1",
        entity_id: "p1",
        kind: "drop_pile",
        position: ARRIVAL,
        is_open: true,
        items: [{ entity_id: "i1" }],
        reserved_for: "member-killer",
      },
    ],
  });

  const fakePiles = () => ({
    sync: vi.fn(),
    follow: vi.fn(),
    refused: vi.fn(),
    release: vi.fn(),
  });

  it("should hand a field's piles to the shared pile drawing with my member id, and no other world's", () => {
    const { field } = fieldOnStage();
    const piles = fakePiles();
    Object.assign(field, { piles });

    field.renderState(pileState("run"));
    expect(piles.sync).not.toHaveBeenCalled();

    const state = pileState("field");
    field.renderState(state);
    expect(piles.sync).toHaveBeenCalledWith(state.containers, "member-me", ARRIVAL);
    expect(piles.follow).toHaveBeenCalledWith(ARRIVAL);
  });

  it("should hand a refused pickup's reason to the piles, and ignore a pickup that went through", () => {
    const { field, reply } = fieldOnStage();
    const piles = fakePiles();
    Object.assign(field, { piles });

    reply(ActionType.Interact, {
      success: false,
      message: "x",
      reason: "loot_reserved",
    });
    reply(ActionType.Interact, { success: true });

    expect(piles.refused).toHaveBeenCalledTimes(1);
    expect(piles.refused).toHaveBeenCalledWith("loot_reserved");
  });

  // ADR-0118: a field's Recall by a mage in no party is refused on the cast's reply, in the client's words
  it("should say a page's refusal on the cast's reply as a notice, and nothing for a refusal it has no words for", () => {
    const { field, reply } = fieldOnStage();
    const ui = uiSceneOn(field, "field", { row: false });
    const notices: { text: string }[] = [];
    ui.bridge.onScreen({ notice: (n) => void notices.push(n as { text: string }) });
    reply("cast_skill", { success: false, reason: "recall_no_party", message: "x" });
    reply("cast_skill", { success: false, reason: "something_else", message: "x" });
    expect(notices).toHaveLength(1);
  });

  // FS-DQ0VV §E R31 (I-DQ0VV-6), and the owner's override of R36: a field destroys a bag item too
  it("should send one destroy_item for the gear's Destroy, by the item's entity id", () => {
    const { field, send } = fieldOnStage();
    uiSceneOn(field, "field", { row: false }).bridge.request({ kind: "destroy", item: "sword-1" });
    expect(send.mock.calls).toEqual([[ActionType.DestroyItem, { item_entity_id: "sword-1" }]]);
  });

  it("should hand each destroy_item reply to the gear by the item it names, a refusal with no notice", () => {
    const { field, reply } = fieldOnStage();
    const ui = uiSceneOn(field, "field", { row: false });
    const told: unknown[] = [];
    const notices: unknown[] = [];
    ui.bridge.onScreen({ gear: (m) => void told.push(m), notice: (n) => void notices.push(n) });
    reply(ActionType.DestroyItem, { success: false, reason: "item_not_found", item_entity_id: "sword-1", message: "that item is not in your bag" });
    reply(ActionType.DestroyItem, { success: true, item_entity_id: "shield-1" });
    // a reply naming no item answers none (review S1)
    reply(ActionType.DestroyItem, undefined);
    reply(ActionType.DestroyItem, { success: false, reason: "destroy_failed" });
    expect(told).toEqual([
      { kind: "destroyAnswered", item: "sword-1", success: false },
      { kind: "destroyAnswered", item: "shield-1", success: true },
    ]);
    expect(notices).toEqual([]);
  });

});

describe("FieldScene fallen (FS-X2F2H §Requirements 58)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const stateAt = (current_health: number, position = ARRIVAL) => ({
    world_type: "field",
    current_player: { entity_id: "me", position, current_health },
    other_players: [],
    walls: [],
    gates: [ROAD_HOME],
  });

  type Fallen = Omit<FieldUnderTest, "time" | "cameras"> & {
    time: { delayedCall: ReturnType<typeof vi.fn>; now: number };
    cameras: { main: { width: number; height: number } };
    fallenView?: unknown;
    cursors?: unknown;
    wasd?: unknown;
    update(time: number, delta: number): void;
  };

  /** A plain rectangle a stand-in graphics filled, in the colour it was filled with. */
  interface Fill {
    colour: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }

  /**
   * The field with a clock the test sets, keys the test holds down, and a canvas whose texts keep
   * what they say and whose graphics keep what they fill (FS-B3NDZ R12).
   */
  function fallenOnStage() {
    const stage = fieldOnStage();
    const field = stage.field as unknown as Fallen;
    field.time = { delayedCall: vi.fn(), now: 0 };
    field.cameras = { main: { width: 1080, height: 720 } };
    const shown: { content: string; fontSize?: string; destroyed: boolean }[] =
      [];
    const drawn: { fills: Fill[]; destroyed: boolean }[] = [];
    const any = absorbing();
    field.add = {
      text: (
        _x: number,
        _y: number,
        content: string,
        style?: { fontSize?: string },
      ) => {
        stage.texts.push(content);
        const t = { content, fontSize: style?.fontSize, destroyed: false };
        shown.push(t);
        const self: Record<string, unknown> = new Proxy(
          {
            setText: (c: string) => ((t.content = c), self),
            destroy: () => void (t.destroyed = true),
          },
          {
            get: (target, key) =>
              key in target
                ? (target as Record<string | symbol, unknown>)[key]
                : () => self,
          },
        );
        return self;
      },
      graphics: () => {
        const rec = { fills: [] as Fill[], destroyed: false };
        drawn.push(rec);
        let colour = 0;
        const self: Record<string, unknown> = new Proxy(
          {
            fillStyle: (c: number) => ((colour = c), self),
            fillRect: (x: number, y: number, width: number, height: number) => (
              rec.fills.push({ colour, x, y, width, height }), self
            ),
            clear: () => ((rec.fills = []), self),
            destroy: () => void (rec.destroyed = true),
          },
          {
            get: (target, key) =>
              key in target
                ? (target as Record<string | symbol, unknown>)[key]
                : () => self,
          },
        );
        return self;
      },
      existing: any,
    };
    const liveText = (content: string) =>
      shown.find((t) => !t.destroyed && t.content === content);
    const barFills = () =>
      drawn
        .filter((g) => !g.destroyed)
        .flatMap((g) => g.fills)
        .filter((f) => f.colour === palette.xpFill);
    Object.assign(field, {
      fight: { sync: vi.fn(), update: vi.fn(), release: vi.fn() },
    });
    const idle = { isDown: false };
    const right = { isDown: false };
    field.cursors = { left: idle, right, up: idle, down: idle };
    field.wasd = { left: idle, right: idle, up: idle, down: idle };
    const holdRight = (down: boolean) => (right.isDown = down);
    const frame = (now: number) => {
      field.time.now = now;
      field.update(now, 16);
    };
    return { ...stage, field, holdRight, frame, liveText, barFills };
  }

  it("should show the fallen state counting 3-2-1, with no result card or loss copy", () => {
    const { field, texts, liveText } = fallenOnStage();

    field.time.now = 1000;
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    expect(texts).toContain(FALLEN_LINE);
    expect(liveText("3s")).toBeDefined();
    expect(field.fallenView).toBeDefined();
    expect(
      texts.filter((t) => /lost|defeat|victory|escape|result/i.test(t)),
    ).toEqual([]);
  });

  it("should take the panel, the number and the bar down on rising", () => {
    const { field, liveText, barFills } = fallenOnStage();
    field.time.now = 1000;
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    field.time.now = 4000;
    field.renderState(stateAt(150));

    expect(liveText(FALLEN_LINE)).toBeUndefined();
    expect(liveText("3s")).toBeUndefined();
    expect(barFills()).toEqual([]);
  });

  it("should take the fallen state down once the player stands at the entrance again", () => {
    const { field } = fallenOnStage();
    field.time.now = 1000;
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    field.time.now = 4000;
    field.renderState(stateAt(150));

    expect(field.fallenView).toBeUndefined();
  });

  it("should send no move while fallen, and move again on rising with the key still held", () => {
    const { field, send, holdRight, frame } = fallenOnStage();
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    holdRight(true);
    frame(500);
    expect(send).not.toHaveBeenCalledWith(ActionType.Move, expect.anything());

    field.time.now = 3000;
    field.renderState(stateAt(150));
    frame(3016);
    expect(send).toHaveBeenCalledWith(ActionType.Move, { vx: 1, vy: 0 });
  });

  it("should forget a fall on release, so the next visit starts standing", () => {
    const { field } = fallenOnStage();
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    field.release("shutdown");

    expect(field.fallenView).toBeUndefined();
  });
});

describe("FieldScene equip HUD, the run's own (FS-X2F2H §Requirements 56, Edge States)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const sword = { entity_id: "sword", name: "Sword" };
  const helm = { entity_id: "helm", name: "Helm" };
  const worn = {
    weapon: null,
    head: helm,
    chest: null,
    gloves: null,
    legs: null,
    ring_1: null,
    ring_2: null,
    consumable_1: null,
    consumable_2: null,
    consumable_3: null,
  };
  const carrying = {
    world_type: "field",
    current_player: {
      id: "member-me",
      entity_id: "me",
      position: ARRIVAL,
      level: 4,
      inventory: [sword],
      equipment: worn,
    },
    other_players: [],
    walls: [],
    gates: [ROAD_HOME],
  };

  type Hud = FieldUnderTest & {
    input: unknown;
    equipment?: unknown;
    piles?: unknown;
    menu?: unknown;
    events: InstanceType<typeof EventEmitter>;
    bindHudKeys(): void;
    takesPointer(x: number, y: number, primary: boolean): boolean;
  };

  /** The field with the run's HUD on a recording panel, its keys bound to a fake keyboard. */
  function hudOnStage() {
    const stage = fieldOnStage();
    const field = stage.field as Hud;
    let visible = false;
    let character = false;
    let hovered: "inventory" | "head" = "inventory";
    const panel = {
      onEquip: undefined as undefined | ((item: unknown, slot: string) => void),
      onUnequip: undefined as
        | undefined
        | ((item: unknown, slot: string) => void),
      mayUnequip: undefined as undefined | (() => boolean),
      // the panels stand right of x 500; the clear band is left of it
      covers: (x: number) => x > 500,
      toggle: vi.fn(() => void (visible = !visible)),
      toggleCharacter: vi.fn(() => void (character = !character)),
      hide: vi.fn(() => void ((visible = false), (character = false))),
      isVisible: () => visible || character,
      isInventoryOpen: () => visible,
      isCharacterOpen: () => character,
      // the pointer over the first inventory row, or over the worn helm
      handleEquipKey: vi.fn((): void =>
        hovered === "inventory"
          ? panel.onEquip?.(sword, "weapon")
          : panel.onUnequip?.(helm, "head"),
      ),
      updateInventory: vi.fn(),
      updateKeys: vi.fn(),
      updateEquipment: vi.fn(),
      setCharacterLevel: vi.fn(),
      updateCharacter: vi.fn(),
    };
    // the run's HUD, the UI scene's over the field (FS-TQZ5J § Change: Phase 3, R50): its sends asked
    // of the field as `equip` and `unequip`, its notices in the field's look; the satchel stands too
    const notices: string[] = [];
    uiSceneOn(field, "field", { row: false }).bridge.onScreen({ notice: (n) => void notices.push(n.text) });
    let hud!: InstanceType<typeof EquipmentHud>;
    let wiring!: GearWiring;
    const satchel = { open: undefined as string | undefined };
    gearOver(field, "field", (_w, wired) => {
      wiring = wired;
      hud = new EquipmentHud(panel as never, {
        send: (action, payload) => wired.send(action === ActionType.Equip ? "equip" : "unequip", payload.item_entity_id),
        notice: wired.notice,
      });
      return {
        gear: equipmentPiece(hud),
        container: {
          get isOpen() {
            return satchel.open !== undefined;
          },
          get entityId() {
            return satchel.open;
          },
          open: (id: string) => void (satchel.open = id),
          close: () => void (satchel.open = undefined),
          closeNow: () => void (satchel.open = undefined),
          setItems: () => {},
          lootFirst: () => {},
          pointerMove: () => {},
          pointerDown: () => true,
          owns: () => false,
          relayout: () => {},
          destroy: () => {},
        },
      };
    });
    const piles = {
      sync: vi.fn(),
      follow: vi.fn(),
      refused: vi.fn(),
      release: vi.fn(),
      interact: vi.fn(),
      // a pile in reach where the player stands, unless a test takes it away
      nearest: vi.fn((): { position: { x: number; y: number } } | undefined => ({ position: ARRIVAL })),
      loot: vi.fn(() => true),
    };
    field.piles = piles;
    const keys = new Map<string, () => void>();
    field.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: vi.fn(),
      setDefaultCursor: vi.fn(),
    };
    field.bindHudKeys();
    const press = (key: string) => keyOver(field, keys, key);
    const hover = (over: "inventory" | "head") => (hovered = over);
    /** A take the satchel made (its icon or F): the UI scene asks the field, which sends it through the piles. */
    const take = (item: unknown) => wiring.take(item as never);
    return { ...stage, field, panel, piles, press, hover, notices, hud: () => hud, take, satchel };
  }

  it("should open the run's equipment panel on I with what the field's state says I carry and wear", () => {
    const { field, panel, press } = hudOnStage();
    field.renderState(carrying);

    press("I");

    expect(panel.toggle).toHaveBeenCalledTimes(1);
    expect(panel.updateInventory).toHaveBeenLastCalledWith([sword]);
    expect(panel.updateEquipment).toHaveBeenLastCalledWith(
      expect.objectContaining({ head: helm }),
    );
    expect(panel.setCharacterLevel).toHaveBeenLastCalledWith(4);
  });

  it("should send the run's equip and unequip on E over the open panel, and reach for no pile", () => {
    const { field, send, piles, press, hover } = hudOnStage();
    field.renderState(carrying);
    press("I");

    press("E");
    hover("head");
    press("E");

    expect(send.mock.calls).toEqual([
      [ActionType.Equip, { item_entity_id: "sword" }],
      [ActionType.Unequip, { item_entity_id: "helm" }],
    ]);
    expect(piles.interact).not.toHaveBeenCalled();
  });

  it("should reach for a pile on E while the panel is closed", () => {
    const { field, piles, press } = hudOnStage();
    field.renderState(carrying);

    press("E");

    expect(piles.interact).toHaveBeenCalledWith(ARRIVAL);
  });

  // FS-6J5F3 §A R7, R8 (I-6J5F3-1): E reads the nearest lore object, and its reply is a lore line
  it("should read a lore object on E, and say its reading through the UI scene's lore slot, never a notice", () => {
    const { field, send, piles, press, reply, notices } = hudOnStage();
    piles.nearest.mockReturnValue(undefined);
    const scene = field as unknown as { lore?: LoreObjects; lorePort(): LorePort };
    scene.lore = new FieldLoreObjects({ place: () => ({ parts: [], setVisible: () => {}, destroy: () => {} }) }, scene.lorePort());
    const told: unknown[] = [];
    uiSceneOn(field, "field", { row: false }).bridge.onScreen({ lore: (message) => void told.push(message) });
    const grave = { entity_id: "grave", kind: "lore_object", key: "meadows_shepherd_grave", position: { x: ARRIVAL.x + 20, y: ARRIVAL.y }, cell: { x: 0, y: 0 }, active: false };
    field.renderState({ ...carrying, seal_pieces: [grave] } as never);

    press("E");
    expect(send).toHaveBeenCalledWith(ActionType.Interact, { entity_id: "grave" });
    expect(piles.interact).not.toHaveBeenCalled();

    reply(ActionType.Interact, { success: true, message: "", reason: "lore_object", key: "meadows_shepherd_grave" });
    expect(told).toEqual([{ world: "field", kind: "say", line: fieldLoreOf("meadows_shepherd_grave").line }]);
    expect(notices).toEqual([]);
    expect(piles.refused).not.toHaveBeenCalled();
  });

  // FS-6J5F3 §B R15, R18 (I-6J5F3-2): E talks to the nearest resident on the UI scene's card, sending nothing;
  // movement, attacks and E are held while it is open, and Esc closes it
  it("should open a resident's telling on E through the UI scene's card, send nothing, hold the field and close on Esc", () => {
    const { field, send, piles, press } = hudOnStage();
    piles.nearest.mockReturnValue(undefined);
    const scene = field as unknown as {
      residents?: ResidentViews;
      ui: ConstructorParameters<typeof FieldResidentViews>[1] extends () => infer U ? U : never;
      cursors: unknown;
      wasd: unknown;
      sendMovementIntent(): void;
    };
    scene.residents = new FieldResidentViews({ place: () => ({ parts: [], body: () => undefined, show: () => {}, setVisible: () => {}, mark: () => {}, destroy: () => {} }) }, () => scene.ui, questsPort({ sendMessage: () => {} }, createQuestStore()));
    // the UI scene's card drawn on the field's stage
    Object.assign(field, { add: absorbing() });
    const shown: unknown[] = [];
    uiSceneOn(field, "field", { row: false }).bridge.onScreen({ dialogue: (d) => void shown.push(d) });
    const mosswick = { entity_id: "npc-1", name: "Old Mosswick", function: "", appearance: "hermit", position: { x: ARRIVAL.x + 30, y: ARRIVAL.y } };
    field.renderState({ ...carrying, npcs: [mosswick] } as never);
    send.mockClear();
    // an aim already held (a Shadow Shot hold, an Arrow Rain aim) ends as the card opens: no cast behind it
    const fight = { cancelAim: vi.fn(), disarm: vi.fn() };
    Object.assign(field, { fight });

    press("E");
    expect(fight.cancelAim).toHaveBeenCalledTimes(1);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ speaker: { name: "Old Mosswick" } });
    expect(send).not.toHaveBeenCalled();

    // E held: no second card, no reach
    press("E");
    expect(shown).toHaveLength(1);
    expect(piles.interact).not.toHaveBeenCalled();
    // movement and attacks held
    const key = (isDown: boolean) => ({ isDown });
    scene.cursors = { left: key(false), right: key(true), up: key(false), down: key(false) };
    scene.wasd = { left: key(false), right: key(false), up: key(false), down: key(false) };
    scene.sendMovementIntent();
    expect(send).toHaveBeenLastCalledWith(ActionType.Move, { vx: 0, vy: 0 });
    expect(field.takesPointer(100, 100, true)).toBe(true);

    press("ESC");
    expect(shown.at(-1)).toBeNull();
    expect(scene.residents.talking).toBe(false);
    expect(field.takesPointer(100, 100, true)).toBe(false);
  });

  it("should toggle the overlay on I and on B, and close it on ESC (FS-HRH2J R4)", () => {
    const { hud, press } = hudOnStage();
    press("B");
    expect(hud().isOpen()).toBe(true);
    press("I");
    expect(hud().isOpen()).toBe(false);
    press("I");
    press("ESC");
    expect(hud().isOpen()).toBe(false);
  });

  // FS-HRH2J § Change: Character and inventory apart (C2, C3, C5, C7). I-3EBCA-4.
  it("should toggle the character panel alone on C, the inventory left as it is (§ Change C2)", () => {
    const { field, panel, press } = hudOnStage();
    field.renderState(carrying);
    press("C");
    expect(panel.toggleCharacter).toHaveBeenCalledTimes(1);
    expect(panel.toggle).not.toHaveBeenCalled();
    expect(panel.isCharacterOpen()).toBe(true);
    expect(panel.isInventoryOpen()).toBe(false);
    press("I");
    expect(panel.isCharacterOpen()).toBe(true);
    expect(panel.isInventoryOpen()).toBe(true);
    press("C");
    expect(panel.isCharacterOpen()).toBe(false);
    expect(panel.isInventoryOpen()).toBe(true);
  });

  it("should end a Shadow Shot hold when C opens the character panel, not when it closes it (§ Change C5)", () => {
    const { field, press } = hudOnStage();
    const fight = { cancelAim: vi.fn(), disarm: vi.fn() };
    (field as unknown as { fight: typeof fight }).fight = fight;
    press("C");
    expect(fight.cancelAim).toHaveBeenCalledTimes(1);
    press("C");
    expect(fight.cancelAim).toHaveBeenCalledTimes(1);
  });

  it("should refuse a pile take and an unequip into a full bag with the field's notice (FS-HRH2J R20–22)", () => {
    const { field, hud, panel, send, notices } = hudOnStage();
    const full = Array.from({ length: 30 }, (_, i) => ({
      entity_id: `i${i}`,
      name: `i${i}`,
    }));
    field.renderState({
      ...carrying,
      current_player: { ...carrying.current_player, inventory: full },
    });

    // the satchel's take is pre-checked by the HUD's bag, as the field's was (`mayTake` → `roomForOne`)
    expect(hud().roomForOne()).toBe(false);
    expect(panel.mayUnequip?.()).toBe(false);
    expect(notices).toHaveLength(2);
    expect(send).not.toHaveBeenCalled();
  });

  it("should count a pending take, so two quick takes at 29 allow one (FS-HRH2J edge state: Pending pickups)", () => {
    const { field, hud, take } = hudOnStage();
    const almost = Array.from({ length: 29 }, (_, i) => ({
      entity_id: `i${i}`,
      name: `i${i}`,
    }));
    field.renderState({
      ...carrying,
      current_player: { ...carrying.current_player, inventory: almost },
    });

    expect(hud().roomForOne()).toBe(true);
    take({ entity_id: "coin" });
    expect(hud().roomForOne()).toBe(false);
  });

  it("should hold an item taken from a pile in the inventory while its loot is pending, as the run does", () => {
    const { field, hud, piles, take } = hudOnStage();
    field.renderState({
      ...carrying,
      current_player: { ...carrying.current_player, inventory: [] },
    });

    take({ entity_id: "coin" });

    expect(piles.loot).toHaveBeenCalledWith({ entity_id: "coin" });
    expect(hud().inventory.map((i) => i.entity_id)).toEqual(["coin"]);
  });

  it("should hold nothing when the pile is someone else's and the loot is not sent", () => {
    const { hud, piles, take } = hudOnStage();
    piles.loot.mockReturnValue(false);

    take({ entity_id: "coin" });

    expect(hud().inventory).toEqual([]);
  });

  // the HUD is the UI scene's, built for the field and let go as it leaves (FS-TQZ5J § Change: Phase 3, R50)
  it("should have the UI scene let the HUD go as the field leaves, so a purse read in flight draws nothing (FS-7TGZ3)", () => {
    const { field, hud, press } = hudOnStage();
    const release = vi.spyOn(hud(), "release");
    press("I");

    field.events.emit("shutdown");

    expect(release).toHaveBeenCalledTimes(1);
    expect(uiSceneOn(field, "field", { row: false }).gear.isOpen()).toBe(false);
  });

});

// Leaving /game mid-field destroys the game: Phaser emits the scene's DESTROY only, after every
// plugin has destroyed itself (sceneEnd.standin.ts). The field must still let go of what outlives
// the game and ask the dead plugins nothing; on a stop it hands the cursor back (asked 2026-11-06).
describe("FieldScene key 3, the tree ability (FS-04EEA §G R35, R36)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Keyed = FieldUnderTest & { input: unknown; fight?: unknown; bindTreeAbilityKey(): void };

  /** The cursor's world point: the pointer at screen (400, 300) under the field's camera. */
  const CURSOR = screenToWorld(400, 300);

  /** A field with key 3 bound on a recording keyboard, its fight's tree-ability entry recorded. */
  function keyedField() {
    const env = fieldOnStage();
    const field = env.field as Keyed;
    const keys = new Map<string, (event?: { repeat?: boolean }) => void>();
    field.input = {
      // chat typing turns the field's keyboard off (FS-TQZ5J § Change: Batch 6, R127)
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb), enabled: true, resetKeys: vi.fn() },
      on: () => undefined,
      setDefaultCursor: vi.fn(),
      activePointer: { positionToCamera: () => ({ x: 400, y: 300 }) },
    };
    const treeAbility = vi.fn();
    const releaseTreeAbility = vi.fn();
    const cancelAim = vi.fn();
    field.fight = { treeAbility, releaseTreeAbility, cancelAim, disarm: vi.fn(), release: vi.fn() };
    field.bindTreeAbilityKey();
    /** One press of 3 as Phaser delivers it: the field's keydown event, then the UI scene's frame reading its own key. */
    const pressThree = (event: { repeat?: boolean } = {}) => {
      keys.get(`keydown-${RUN_ACTIONS.treeAbility.key}`)?.(event);
      uiSceneOn(field, "field", { row: false }).key("three");
    };
    const letGoThree = () => keys.get(`keyup-${RUN_ACTIONS.treeAbility.key}`)?.();
    return { ...env, field, keys, treeAbility, releaseTreeAbility, cancelAim, pressThree, letGoThree };
  }

  // FS-04EEA R38: letting go casts the archer's Arrow Rain aim at the cursor
  it("should hand the fight a let-go of 3 at the cursor's world point", () => {
    const { releaseTreeAbility, cancelAim, letGoThree } = keyedField();
    letGoThree();
    expect(releaseTreeAbility.mock.calls).toEqual([[CURSOR]]);
    expect(cancelAim).not.toHaveBeenCalled();
  });

  it("should only cancel on a let-go of 3 while chat is typing", () => {
    const { field, releaseTreeAbility, cancelAim, letGoThree } = keyedField();
    uiSceneOn(field, "field", { row: false }).bridge.reportUi({ typing: true });
    letGoThree();
    expect(releaseTreeAbility).not.toHaveBeenCalled();
    expect(cancelAim).toHaveBeenCalledTimes(1);
  });

  // FS-JTNPR req 15, FS-04EEA R38: the menu opening ends a hold or an aim; closing it resumes none
  it("should end an aim as the menu opens, not as it closes", () => {
    const { field, cancelAim } = keyedField();
    menuUpOver(field);
    expect(cancelAim).toHaveBeenCalledTimes(1);
    menuUpOver(field, false);
    expect(cancelAim).toHaveBeenCalledTimes(1);
  });

  // FS-DQ0VV R19 (I-DQ0VV-4, the owner's 2026-12-02 call that a field destroys too): the destroy confirm
  // lets go of an aim as the menu does, and holds the stride until it closes
  it("should end an aim as the destroy confirm opens, not as it closes, and hold 3", () => {
    const { field, cancelAim, treeAbility, pressThree } = keyedField();
    const confirm = (open: boolean) => uiSceneOn(field, "field", { row: false }).bridge.reportUi({ destroyConfirm: open });
    confirm(true);
    expect(cancelAim).toHaveBeenCalledTimes(1);
    pressThree();
    expect(treeAbility).not.toHaveBeenCalled();
    confirm(false);
    expect(cancelAim).toHaveBeenCalledTimes(1);
  });

  it("should hand the fight a press of 3 at the cursor's world point, and a repeat as one", () => {
    const { treeAbility, pressThree } = keyedField();
    pressThree();
    pressThree({ repeat: true });
    expect(treeAbility.mock.calls).toEqual([
      [CURSOR, false],
      [CURSOR, true],
    ]);
  });

  it.each([
    ["chat is typing", { typing: true }],
    ["the inventory is open", { inventory: true }],
    ["the passive tree is open", { tree: true }],
  ])("should hand the fight nothing on 3 while %s", (_, ui) => {
    const { field, treeAbility, pressThree } = keyedField();
    uiSceneOn(field, "field", { row: false }).bridge.reportUi(ui);
    pressThree();
    expect(treeAbility).not.toHaveBeenCalled();
  });
});

describe("FieldScene ending (game destroy on leaving /game)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A field made by its create(), its scene events and input those of Phaser's stand-in. */
  function createdField() {
    const { field } = fieldToCreate<{ input: unknown; events: unknown }>();
    // the plugins boot before the scene's create runs, so they hear DESTROY first
    const systems = sceneSystems();
    field.events = systems.scene.events;
    field.init({ field: "gentle_meadows" });
    field.create({ field: "gentle_meadows" });
    field.input = systems.scene.input;
    const off = vi.spyOn(socketManager, "off");
    const offError = vi.spyOn(socketManager, "offError");
    return { field, systems, off, offError };
  }

  it("should let the visit go on a game destroy without asking the destroyed plugins anything", () => {
    const { systems, off, offError } = createdField();

    expect(() => systems.destroy()).not.toThrow();
    expect(systems.touched).toEqual([]);
    expect(off).toHaveBeenCalledWith(ActionType.Interact);
    expect(offError).toHaveBeenCalledWith(ActionType.LeaveField);
  });

});

/** The Barrens' world in varnhold.golden.json (FS-94CK3 §K R60). */
const barrensGolden = varnholdGolden.worlds.find((w) => w.field === "greywold_barrens")!;

describe("FieldScene the fields' sizes, as the server builds them (FS-X2F2H §Change: A sprawling Meadows R63, R64)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, FieldId, { mapSize: { w: number; h: number } }]>([
    ["the Ashmar Sands", "ashmar_sands", ashmarSandsGolden], // FS-RSRDG §A R9, §E R37
    ["Ain Veshan", "ain_veshan", ainVeshanGolden], // FS-R1SG7 §A R1, §G R25
    ["the Wayfarers' Road", "wayfarers_road", wayfarersRoadGolden], // FS-W7RM2 §C R14, §F R23
    ["the Greywold Barrens", "greywold_barrens", barrensGolden], // FS-94CK3 §C R15, §K R60
    // FS-94CK3 §F R27, §K R60: each castle floor 2 400 x 1 800
    ...(["varnhold_hall", "varnhold_galleries", "varnhold_quarters", "varnhold_keep"] as const).map(
      (id): [string, FieldId, { mapSize: { w: number; h: number } }] => [`Castle Varnhold's ${id}`, id, varnholdGolden.worlds.find((w) => w.field === id)!],
    ),
    // FS-RSRDG §B R10, §E R37: each tomb level 1 800 x 1 400, tombs.golden.json keyed by field id
    ...(["tomb_veiled_queen", "tomb_scribe_priest_1", "tomb_scribe_priest_2", "tomb_nine_kings_1", "tomb_nine_kings_2"] as const).map(
      (id): [string, FieldId, { mapSize: { w: number; h: number } }] => [`the tomb level ${id}`, id, tombsGolden[id]],
    ),
  ])("should size %s as its golden does, the server's layout", (_, id, golden) => {
    const { field, stub } = fieldToCreate<{ cameras: unknown; size: { width: number; height: number } }>();
    field.cameras = { main: new Proxy({}, { get: () => stub }) };

    field.init({ field: id });
    field.create({ field: id });

    expect(field.size).toEqual({ width: golden.mapSize.w, height: golden.mapSize.h });
  });
});

// FS-JMQ16 §H R32, R37: a crossing's world_entered starts the scene again (switchWorld restarts a
// running target, worldRouting.test.ts) for the next field: nothing of the old one left, its own size.
describe("FieldScene a crossing to the next field (FS-JMQ16 §H R32, R37)", () => {
  // the store's, imported further down; read only inside the tests
  const store = { getState: () => useGameStore.getState() };
  const CELLAR_WALL = { entity_id: "c1", house_id: "c1", position: { x: 300, y: 200 }, width: 80, height: 80 };
  const DOOR_DOWN = { entity_id: "door-down", destination: "dev_cellar_1", position: { x: 1700, y: 300 }, range: 80 };
  const DOOR_UP = { entity_id: "door-up", destination: "dev_test_room", position: { x: 60, y: 300 }, range: 80 };

  afterEach(() => {
    store.getState().setWorld("hub-1", "hub");
    vi.restoreAllMocks();
  });

  it("should start the cellar at its 900 x 600 with nothing of the room left: views, walls, gates, the fallen panel", () => {
    const setBounds = vi.fn();
    const { field, stub } = fieldToCreate<Pick<FieldUnderTest, "renderState" | "views"> & { cameras: unknown }>();
    field.cameras = { main: new Proxy({}, { get: (_t, key) => (key === "setBounds" ? setBounds : stub) }) };
    const drawGate = vi.fn();
    const drawPassage = vi.fn();
    Object.assign(field, { drawGate, drawPassage, drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const fallen = { id: "self", entity_id: "me", position: DOOR_DOWN.position, current_health: 0 };
    const other = { id: "o", entity_id: "them", position: ARRIVAL };

    store.getState().setWorld("room-1", "field", "dev_test_room", [CELLAR_WALL, CELLAR_WALL]);
    field.init({ field: "dev_test_room" });
    field.create({ field: "dev_test_room" });
    field.renderState({ world_type: "field", current_player: fallen, other_players: [other], gates: [ROAD_HOME, DOOR_DOWN] });
    expect(field.views.size).toBe(2);

    // the crossing: the store takes the cellar's world_entered, then the switch starts the scene again
    (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");
    store.getState().setWorld("cellar-1", "field", "dev_cellar_1", [CELLAR_WALL]);
    drawGate.mockClear();
    drawPassage.mockClear();
    field.init({ field: "dev_cellar_1" });
    field.create({ field: "dev_cellar_1" });

    expect(field.views.size).toBe(0);
    const scene = field as unknown as { walls: unknown; fallenView: unknown };
    expect(scene.walls).toEqual([CELLAR_WALL]);
    expect(scene.fallenView).toBeUndefined();

    const standing = { ...fallen, position: { x: 200, y: 300 }, current_health: 50 };
    field.renderState({ world_type: "field", current_player: standing, other_players: [], gates: [DOOR_UP] });
    expect(drawGate).not.toHaveBeenCalled();
    expect(drawPassage.mock.calls).toEqual([[DOOR_UP, "door"]]);
  });

});

describe("FieldScene class kits, the run's own (FS-X2F2H §Requirements 56; FS-8AY7S; FS-JTNPR)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Kitted = Omit<FieldUnderTest, "time" | "cameras"> & {
    time: { delayedCall: ReturnType<typeof vi.fn>; now: number };
    cameras: {
      main: {
        width: number;
        height: number;
        startFollow: ReturnType<typeof vi.fn>;
      };
    };
    cursors?: unknown;
    wasd?: unknown;
    update(time: number, delta: number): void;
  };
  function kitOnStage(fight: Record<string, unknown> = {}) {
    const stage = fieldOnStage();
    const field = stage.field as unknown as Kitted;
    field.time = { delayedCall: vi.fn(), now: 0 };
    field.cameras = { main: { width: 800, height: 600, startFollow: vi.fn() } };
    // the same fight object, so a test can change what it says between frames
    Object.assign(field, {
      fight: Object.assign(fight, {
        sync: vi.fn(),
        update: vi.fn(),
        release: vi.fn(),
        disarm: vi.fn(),
        rollDust: vi.fn(),
        landed: fight.landed ?? vi.fn(),
      }),
    });
    const idle = { isDown: false };
    const right = { isDown: true };
    field.cursors = { left: idle, right, up: idle, down: idle };
    field.wasd = { left: idle, right: idle, up: idle, down: idle };
    return { ...stage, field };
  }

  // ADR-0118 (owner review 2026-12-06): the class book and the roll work in every world but the town
  describe("the class book and the roll (ADR-0118; FS-X2CMM R40, R41; FS-7P736 R13, R14, R16)", () => {
    const selfView = () => ({
      sprite: { setPosition: vi.fn(), setDepth: vi.fn(), visible: true, getByName: () => null },
      name: { setPosition: vi.fn() },
      pos: { x: 500, y: 500 },
      target: { x: 500, y: 500 },
      facing: "se",
      anim: { baked: false, facing: "se", step: vi.fn(), show: vi.fn(), roll: vi.fn() },
      title: { show: vi.fn(), stand: vi.fn() },
      fallen: false,
    });

    it("should hand a page pressed in the book to the fight, and the bridge's disarm too", () => {
      const pressPage = vi.fn();
      const disarm = vi.fn();
      const { field } = kitOnStage({ pressPage });
      (field as unknown as { fight: { disarm: unknown } }).fight.disarm = disarm;
      const ui = uiSceneOn(field, "field", { row: false });

      ui.bridge.request({ kind: "page", page: "witchlight" });
      ui.bridge.request({ kind: "disarm" });

      expect(pressPage).toHaveBeenCalledWith("witchlight");
      expect(disarm).toHaveBeenCalled();
    });

    it("should send one roll on Space the held keys' way, start it on the own body, and wait its flight out", () => {
      const { field, send } = kitOnStage({ aiming: false });
      const me = selfView();
      Object.assign(field, {
        views: new Map([["me", me]]),
        selfEntityID: "me",
        lastState: { world_type: "field", current_player: { id: "me", entity_id: "me", position: { x: 500, y: 500 }, current_health: 80 } },
      });
      field.time.now = 0;

      (field as unknown as { roll(): void }).roll();
      (field as unknown as { roll(): void }).roll();

      expect(send.mock.calls.filter(([action]) => action === ActionType.Roll)).toEqual([[ActionType.Roll, { dir_x: 1, dir_y: 0 }]]);
      field.time.now = 200;
      field.update(200, 16);
      expect(me.pos.x).toBeGreaterThan(550);
      expect(me.pos.y).toBe(500);
    });

    it("should send no roll while the roll cooldown runs on the wire, or from a fallen player", () => {
      const { field, send } = kitOnStage({ aiming: false });
      Object.assign(field, { views: new Map([["me", selfView()]]), selfEntityID: "me" });
      const roll = (current_player: Record<string, unknown>) => {
        Object.assign(field, { lastState: { world_type: "field", current_player: { id: "me", entity_id: "me", position: { x: 500, y: 500 }, ...current_player } } });
        (field as unknown as { roll(): void }).roll();
      };
      roll({ current_health: 80, roll_cooldown: { remaining: 1, total: 3 } });
      roll({ current_health: 0 });
      expect(send.mock.calls.filter(([action]) => action === ActionType.Roll)).toEqual([]);
    });

  });

  it("should keep walking with the gear overlay open (FS-HRH2J R7)", () => {
    const { field, send } = kitOnStage({ aiming: false });
    // the UI scene's inventory open (FS-TQZ5J § Change: Phase 3, R53), which ends any hold
    Object.assign((field as unknown as { fight: object }).fight, { cancelAim: vi.fn(), disarm: vi.fn() });
    uiSceneOn(field, "field", { row: false }).bridge.reportUi({ inventory: true });

    field.update(16, 16);
    expect(send).toHaveBeenCalledWith(ActionType.Move, { vx: 1, vy: 0 });
  });

  // FS-JS7C8 §D R22, §E R47: every figure faces its drawn movement; nothing turns one from
  // outside its own motion, a `facing` on a state entry is never read, and no `face` is sent
  describe("facing from movement, nothing on the wire (FS-JS7C8 §D R22, §E R47)", () => {
    /** A view whose baked animator is stepped and shown, as on main: nothing else turns it. */
    const view = (x: number) => ({
      sprite: { setPosition: vi.fn(), setDepth: vi.fn(), getByName: () => ({ displayHeight: 60, getBounds: () => ({ x: 0, y: 0, width: 40, height: 60 }) }) },
      name: { setPosition: vi.fn() },
      pos: { x, y: 0 },
      target: { x, y: 0 },
      facing: "se",
      anim: { baked: true, facing: "se", step: vi.fn(), show: vi.fn(), roll: vi.fn() },
      title: { show: vi.fn(), stand: vi.fn() },
      fallen: false,
    });

    it("should step the own body and every other from where it is drawn, and send no face", () => {
      const { field, send } = kitOnStage({ aiming: false });
      const me = view(100);
      const them = view(300);
      Object.assign(field, {
        views: new Map([
          ["me", me],
          ["them", them],
        ]),
        selfEntityID: "me",
      });

      field.update(16, 16);
      field.update(300, 16);

      expect(me.anim.step).toHaveBeenCalledWith(me.pos, 300, 16, false);
      expect(them.anim.step).toHaveBeenCalledWith(them.pos, 300, 16, false);
      expect(send.mock.calls.filter(([action]) => (action as string) === "face")).toEqual([]);
    });

  });

  // FS-04EEA R41: a Blink's jump is placed, not glided, for the own body and every other
  describe("a body that jumps (FS-04EEA R41)", () => {
    const view = (x: number) => ({
      sprite: { setPosition: vi.fn(), setDepth: vi.fn(), getByName: () => ({ displayHeight: 60, getBounds: () => ({ x: 0, y: 0, width: 40, height: 60 }) }) },
      name: { setPosition: vi.fn() },
      pos: { x, y: 0 },
      target: { x, y: 0 },
      facing: "se",
      anim: { baked: true, facing: "se", step: vi.fn(), show: vi.fn(), roll: vi.fn() },
      title: { show: vi.fn(), stand: vi.fn() },
      fallen: false,
    });
    const entry = (entity_id: string, x: number) => ({
      entity_id,
      position: { x, y: 0 },
      direction: { vx: 0, vy: 0, speed: 0 },
      current_health: 100,
    });

    it.each([
      ["me", true],
      ["them", false],
    ])("should draw %s at a state position 61 px on, the next frame, and glide one 40 px on", (id, isSelf) => {
      const { field } = kitOnStage({});
      const jumper = view(100);
      const walker = view(100);
      const place = (FieldScene.prototype as unknown as { placePlayer: (...a: unknown[]) => void }).placePlayer;

      Object.assign(field, { views: new Map([[id, jumper]]), selfEntityID: "me" });
      place.call(field, entry(id, 161), isSelf);
      field.update(16, 16);
      expect(jumper.pos).toEqual({ x: 161, y: 0 });

      Object.assign(field, { views: new Map([[id, walker]]) });
      place.call(field, entry(id, 140), isSelf);
      field.update(32, 16);
      expect(walker.pos.x).toBeGreaterThan(100);
      expect(walker.pos.x).toBeLessThan(140);
    });

    // R44: the own Blink lands where the jump places the own body; a teammate's jump, or a walk, lands none
    it.each([
      ["my own jump", "me", true, 161, [{ x: 161, y: 0 }]],
      ["a teammate's jump", "them", false, 161, []],
    ])("should tell the fight of %s only when it is mine", (_, id, isSelf, x, want) => {
      const landed = vi.fn();
      const { field } = kitOnStage({ landed });
      const place = (FieldScene.prototype as unknown as { placePlayer: (...a: unknown[]) => void }).placePlayer;
      Object.assign(field, { views: new Map([[id, view(100)]]), selfEntityID: "me" });
      place.call(field, entry(id, x), isSelf);
      expect(landed.mock.calls.map(([at]) => at)).toEqual(want);
    });
  });

  it("should stand still while an archer draws a Shadow Shot, and walk on once it ends", () => {
    const fight = { aiming: true };
    const { field, send } = kitOnStage(fight);

    field.update(16, 16);
    expect(send).not.toHaveBeenCalledWith(ActionType.Move, { vx: 1, vy: 0 });

    fight.aiming = false;
    field.update(32, 16);
    expect(send).toHaveBeenCalledWith(ActionType.Move, { vx: 1, vy: 0 });
  });

  // Reported 2026-11-12 (the town's twin, HubScene "the first frame of a visit"): the server routes
  // a move by the player's record, which the world left moves here before the client hears of it,
  // so that world's last move may walk the field body. The field sent only on a change from what
  // it last sent, "still" at a start, so with no key held it never stopped it.
  describe("the first frame of a visit", () => {
    function visit(held: boolean) {
      const stage = kitOnStage({ aiming: false });
      const field = stage.field as unknown as Kitted & {
        init(data?: { field?: string; arrival?: boolean }): void;
        release(end: "shutdown" | "destroy"): void;
        cursors: { right: { isDown: boolean } };
      };
      field.cursors.right.isDown = held;
      const moves = () => stage.send.mock.calls.filter(([action]) => action === ActionType.Move);
      /** What the field body walks: the last move on the wire, whichever world sent it. */
      const body = () => moves().at(-1)?.[1];
      /** The world left's last stride, landing on the field body after the switch. */
      const strideBefore = () => socketManager.sendMessage(ActionType.Move, { vx: 0, vy: -1 });
      return { ...stage, field, moves, body, strideBefore };
    }

    it.each([
      { held: false, first: "that stop", move: { vx: 0, vy: 0 } },
      { held: true, first: "the key held into the visit", move: { vx: 1, vy: 0 } },
    ])("should send $first as its first move once, and nothing more on later frames", ({ held, move }) => {
      const { field, moves, strideBefore } = visit(held);
      strideBefore();

      field.init({ field: "gentle_meadows", arrival: false });
      field.update(16, 16);
      field.update(32, 16);

      expect(moves().slice(1)).toEqual([[ActionType.Move, move]]);
    });
  });
});

const { artLoaderStandin, shippedManifest, RESIDENT_ART_PAGES } = await import("@/render/art/artLoader.standin");
const { atlasTextureKey } = await import("@/render/art/library");

// Each field loads its own wildlife or dead from its preload, its id read in init, before preload
// runs: Phaser hands the start data to init and create only (FS-C4JWH §B R7–R8, §A R5).
const { withSpecLooks } = await import("@/render/art/artLoader.standin");
const { useGameStore: gameStoreForLooks } = await import("@/stores/gameStore");

// FS-1J1CB R20 (ADR-0088 Decision 3): the player's own spec look comes with the field's preload.
describe("FieldScene spec looks (FS-1J1CB R20)", () => {
  const enterAs = (specialization?: string) =>
    gameStoreForLooks.setState({
      characters: [
        { id: "c1", name: "Wren", className: "archer", level: 20, experience: 0, levelFloor: 0, specialization, ...classDefaults("archer"), createdAt: "" },
      ],
      activeCharacterId: "c1",
    });
  afterEach(() => gameStoreForLooks.setState({ characters: [], activeCharacterId: null }));

  it.each([
    // the look's whole figure, and its layered figures' bodies and default heads after it (FS-4X983 R24, R25)
    // and the player's own head's group: the archer's backfilled hairstyle is not Human's default (R28)
    // the Meadows' own groups: its wildlife, and the folk its resident is drawn from (FS-6J5F3 §B R14)
    ["hunter", ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1", "folk-2", "archer_hunter-0", "archer_hunter-1", "archer_hunter-2", "archer_hunter-3", "head_archer_hunter_f_human-0"]],
    [undefined, ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1", "folk-2"]],
  ])("should queue a character's own look (%s) with the field's own group, and no other look", (spec, queued) => {
    enterAs(spec);
    const art = artLoaderStandin({
      manifest: withSpecLooks(shippedManifest(), "archer_hunter", "knight_berserker"),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const field = Object.assign(new FieldScene(), art.scene) as unknown as {
      init(data?: { field?: string }): void;
      preload(): void;
    };

    field.init({ field: "gentle_meadows" });
    field.preload();

    // the set, not the order: pages queue in the manifest's order, which a baked look joins
    expect(art.queued.sort()).toEqual(queued.map(atlasTextureKey).sort());
  });
});

describe("FieldScene art loading (FS-C4JWH §B R7–R8)", () => {

  it("should show the torch bar over its creatures still downloading at 300 ms, and none once they are in; the field fades in each time (FS-C4JWH §D R17, A1)", () => {
    vi.useFakeTimers();
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const field = Object.assign(new FieldScene(), art.scene) as unknown as {
      init(data?: { field?: string }): void;
      preload(): void;
    };

    art.boot({ init: (d) => field.init(d as { field?: string }), preload: () => field.preload() }, { field: "forlorn_fen" }, { hold: true });
    vi.advanceTimersByTime(300);
    art.finish();
    vi.runAllTimers();
    const first = art.drawn.length;
    expect(first).toBeGreaterThan(0);
    expect(art.drawn.every((d) => d.destroyed)).toBe(true);
    art.camera.fades.length = 0;

    art.boot({ init: (d) => field.init(d as { field?: string }), preload: () => field.preload() }, { field: "forlorn_fen" });
    vi.runAllTimers();
    vi.useRealTimers();

    expect(art.drawn.length).toBe(first);
    expect(art.camera.fades).toEqual(["fadeIn(200, 18, 18, 18)", "reset"]);
  });
});

const { ARRIVAL_CARD } = await import("@/ui/arrivalCard");

// FS-PQ2TW §A R2, R5; §B R11, R12, R15; §C R19. I-PQ2TW-4: coming into a field plays that field's
// card through the shared piece; a return plays nothing.
describe("FieldScene arrival card (FS-PQ2TW; I-PQ2TW-4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type ArrivingField = {
    add: unknown;
    tweens: unknown;
    renderState(state: unknown): void;
    relayoutHud(): void;
  };

  /** What the field made, in order: its kind, its arguments and its depth. */
  interface Made {
    kind: string;
    args: unknown[];
    depth?: number;
    self: unknown;
  }

  /** A field created by a world switch into `field` that told it an arrival, or a return. */
  function createdAs(arrival: boolean, fieldId = "gentle_meadows") {
    const { field, stub } = fieldToCreate<ArrivingField>();
    const made: Made[] = [];
    field.add = new Proxy(
      {},
      {
        get: (_target, kind) =>
          (...args: unknown[]) => {
            const record: Made = { kind: String(kind), args, self: undefined };
            const self: unknown = new Proxy(function () {}, {
              get: (_t, key) => {
                if (key === Symbol.toPrimitive) return () => 0;
                if (key === "then") return undefined;
                if (key === "setDepth")
                  return (depth: number) => {
                    record.depth = depth;
                    return self;
                  };
                return self;
              },
              apply: () => self,
            });
            record.self = self;
            made.push(record);
            return self;
          },
      },
    );
    const tweens = { add: vi.fn((_tween: { targets?: unknown; alpha?: number }) => stub) };
    field.tweens = tweens;
    Object.assign(field, { placePlayer: vi.fn(), drawGround: vi.fn(), drawObstacles: vi.fn(), drawGates: vi.fn() });

    (field.init as (data?: { field?: string; arrival?: boolean }) => void)({ field: fieldId, arrival });
    field.create({ field: fieldId });
    // the field's minimap paints a canvas texture the stub cannot hold; it has its own suite (FS-P0HSP)
    Object.assign(field, { minimapStage: undefined });

    const veil = made.find((m) => m.kind === "rectangle" && m.depth === ARRIVAL_CARD.depth);
    const words = () => made.filter((m) => m.kind === "text").map((m) => String(m.args[2]));
    const lifts = () =>
      tweens.add.mock.calls.filter(([t]) => veil !== undefined && t.targets === veil.self && t.alpha === 0).length;
    const render = (worldType = "field") => field.renderState({ world_type: worldType, other_players: [] });
    return { field, made, veil, words, lifts, render };
  }

  it.each(["gentle_meadows"])("should put the dark up first thing at create on an arrival into %s, with its card (R11, R19)", (id) => {
    const { made, words } = createdAs(true, id);

    expect(made[0].kind).toBe("rectangle");
    expect(words().length).toBeGreaterThanOrEqual(2);
  });

  it("should put nothing up at create on a return (R5)", () => {
    const { veil } = createdAs(false, "forlorn_fen");

    expect(veil).toBeUndefined();
  });

  it("should hold the dark until the field's first state is drawn, then lift it once (R12)", () => {
    const { lifts, render } = createdAs(true);
    expect(lifts()).toBe(0);

    render("hub");
    expect(lifts()).toBe(0);

    render();
    render();
    expect(lifts()).toBe(1);
  });

});

const { WorldMinimap } = await import("@/ui/minimap");
const { FIELD_CHART } = await import("@/ui/fieldChart");
const { usePartyStore } = await import("@/stores/partyStore");
const { FOREST_GATE, FOREST_WALLS } = await import("@/render/world/forest.fixture");

// FS-P0HSP §B, §C.16, §D, §E, §F, §G (I-P0HSP-4): a field's minimap, charted as the player walks.
describe("FieldScene the field's minimap (FS-P0HSP; I-P0HSP-4)", () => {
  type Layer = { x: number; y: number; depth: number; destroyed: boolean; calls: string[] };
  function layer(into: Layer[]) {
    const l: Layer = { x: 0, y: 0, depth: 0, destroyed: false, calls: [] };
    into.push(l);
    const self: Record<string, unknown> = new Proxy(l as unknown as Record<string, unknown>, {
      get: (t, key) => {
        if (key in t) return t[key as string];
        if (key === "setPosition") return (x: number, y: number) => ((l.x = x), (l.y = y), self);
        if (key === "setDepth") return (d: number) => ((l.depth = d), self);
        if (key === "destroy") return () => void (l.destroyed = true);
        return () => (l.calls.push(String(key)), self);
      },
    });
    return self;
  }
  const WALLS = FOREST_WALLS.map((r, i) => ({ entity_id: `s${i}`, house_id: `s${i}`, position: { x: r.x, y: r.y }, width: r.width, height: r.height }));
  const GATE = { entity_id: "road", destination: "hub", position: FOREST_GATE, range: 80 };

  function forestWithMap() {
    const stage = fieldOnStage();
    const field = stage.field as unknown as FieldUnderTest & Record<string, unknown>;
    // the Forest's walls ride its world_entered, never a state (FS-JMQ16 §H R35b)
    gameStoreForLooks.getState().setWorld("forest-1", "field", "forlorn_fen", WALLS);
    (field as unknown as { init(data: { field: string }): void }).init({ field: "forlorn_fen" });
    const layers: Layer[] = [];
    const clock = { now: 0 };
    Object.assign(field, {
      field: "forlorn_fen",
      size: FOREST_SIZE,
      time: { delayedCall: vi.fn(), get now() { return clock.now; } },
      minimapStage: { graphics: () => layer(layers), canvasImage: () => layer(layers) },
      // the map mode icon's own objects, kept apart from the map's layers (FS-56CKV §Change: Map mode icon)
      modeIconStage: { graphics: () => layer([]), text: () => layer([]) },
      showClassHud: vi.fn(),
    });
    const store = { held: null as string | null, writes: [] as string[] };
    field.minimapStore = () => ({ getItem: () => store.held, setItem: (_k: string, v: string) => void store.writes.push(v), removeItem: () => {} });
    const keys: Record<string, (event?: Partial<KeyboardEvent>) => void> = {};
    // its keyboard as Phaser's: the UI scene's chat turns it off while typing (FS-TQZ5J § Change: Batch 6, R127)
    field.input = {
      setDefaultCursor: vi.fn(),
      keyboard: { enabled: true, resetKeys: () => {}, on: (name: string, fn: () => void) => void (keys[name] = fn) },
    };
    (field as unknown as { bindMinimapKey(): void }).bindMinimapKey();
    const pressM = (event: Partial<KeyboardEvent> = {}) => keys["keydown-M"]?.(event);
    const render = (position: { x: number; y: number }, others: unknown[] = []) =>
      field.renderState({
        world_type: "field",
        current_player: { id: "self", entity_id: "me", position },
        other_players: others,
        gates: [GATE],
      });
    const map = () => (field.minimap as { map: InstanceType<typeof WorldMinimap> } | undefined)?.map;
    const chart = () => (field.charting as { chart: { charted(cx: number, cy: number): boolean; cols: number; rows: number } }).chart;
    /** A frame: the clock on, and the scene's update for the map alone. */
    const frame = (ms: number) => {
      clock.now += ms;
      (field as unknown as { drawFieldMap(): void }).drawFieldMap();
    };
    return { ...stage, field, layers, clock, store, pressM, render, map, chart, frame };
  }
  beforeEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));
  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    usePartyStore.setState({ party: null });
    gameStoreForLooks.getState().setWorld("hub-1", "hub");
    vi.restoreAllMocks();
  });

  // FS-56CKV §Change: Map mode icon (owner 2026-11-12: "右上角地圖左下角多加小icon hover顯示可以切換大小或是
  // 模式(M)"): a press on the icon is M's, never an attack
  it("should step the mode on a press on the map mode icon as M does, never an attack, and do nothing with one while chat is typing (FS-56CKV §Change: Map mode icon, D5, D6)", () => {
    const { field, render, map, store } = forestWithMap();
    const takes = (x: number, y: number, primary = true) => (field as unknown as { takesPointer(x: number, y: number, primary: boolean): boolean }).takesPointer(x, y, primary);
    expect(takes(862, 109)).toBe(false);
    render({ x: 2900, y: 1480 });
    expect(takes(862, 109)).toBe(true);
    expect(map()!.mode).toBe("enlarged");
    // a right press on it is its too: no class ability at the corner, and no step
    expect(takes(754, 163, false)).toBe(true);
    expect(map()!.mode).toBe("enlarged");
    typeInChat(field);
    expect(takes(754, 163)).toBe(true);
    expect(map()!.mode).toBe("enlarged");
    expect(store.writes).toEqual(["enlarged"]);
    // off the icon, the field's as before
    expect(takes(745, 163)).toBe(false);
  });

  it("should chart round the player only, never round a party member (§D.24)", () => {
    usePartyStore.setState({
      party: {
        party_id: "p1",
        leader_id: "self",
        members: [
          { player_id: "self", name: "Aldric", class: "warrior", joined_at: "", where: "field" },
          { player_id: "wren", name: "Wren", class: "archer", joined_at: "", where: "field" },
        ],
        size: 4,
        reason: "joined",
        subject_id: "wren",
      } as never,
    });
    const { render, chart } = forestWithMap();
    render({ x: 600, y: 600 }, [{ id: "wren", entity_id: "e-wren", position: { x: 2500, y: 1500 } }]);
    const { cell } = FIELD_CHART;
    expect(chart().charted(Math.floor(600 / cell), Math.floor(600 / cell))).toBe(true);
    expect(chart().charted(Math.floor(2500 / cell), Math.floor(1500 / cell))).toBe(false);
  });

  it("should step M through the run's three modes on the stored key, and not on a repeat, while chat types, or before the map (§F.31–§F.33)", () => {
    const { field, render, map, pressM, store } = forestWithMap();
    pressM();
    expect(store.writes).toEqual([]);
    render({ x: 600, y: 600 });
    pressM({ repeat: true });
    typeInChat(field);
    pressM();
    expect(store.writes).toEqual([]);
    typeInChat(field, false);
    pressM();
    pressM();
    pressM();
    expect(store.writes).toEqual(["enlarged", "overlay", "normal"]);
    expect(map()!.mode).toBe("normal");
  });

});

const { useGameStore } = await import("@/stores/gameStore");

// FS-P0HSP §D.25–§D.27 (I-P0HSP-5): the field scene keeps its charted ground in this browser.
describe("FieldScene charted ground kept (FS-P0HSP §D.25–§D.27; I-P0HSP-5)", () => {
  const WALLS = FOREST_WALLS.map((r, i) => ({ entity_id: `s${i}`, house_id: `s${i}`, position: { x: r.x, y: r.y }, width: r.width, height: r.height }));
  const GATE = { entity_id: "road", destination: "hub", position: FOREST_GATE, range: 80 };
  const any = absorbing();
  /** One browser's store, shared across visits. */
  function browser() {
    const held = new Map<string, string>();
    const writes: string[] = [];
    const reach = () => ({
      getItem: (k: string) => held.get(k) ?? null,
      setItem: (k: string, v: string) => void (writes.push(k), held.set(k, v)),
      removeItem: (k: string) => void held.delete(k),
    });
    return { held, writes, reach };
  }
  /** A visit to the Forest as `character`, on `store`. */
  function visit(store: ReturnType<typeof browser>, character: string | null) {
    useGameStore.setState({ activeCharacterId: character });
    const stage = fieldOnStage();
    const field = stage.field as unknown as FieldUnderTest & Record<string, unknown>;
    // the Forest's walls ride its world_entered, never a state (FS-JMQ16 §H R35b)
    useGameStore.getState().setWorld("forest-1", "field", "forlorn_fen", WALLS);
    (field as unknown as { init(data: { field: string }): void }).init({ field: "forlorn_fen" });
    const clock = { now: 0 };
    Object.assign(field, {
      field: "forlorn_fen",
      size: FOREST_SIZE,
      time: { delayedCall: vi.fn(), get now() { return clock.now; } },
      minimapStage: { graphics: () => any, canvasImage: () => any },
      showClassHud: vi.fn(),
      chartStore: store.reach,
      minimapStore: () => null,
    });
    const render = (position: { x: number; y: number }) =>
      field.renderState({ world_type: "field", current_player: { id: "self", entity_id: "me", position }, other_players: [], gates: [GATE] });
    const chart = () => (field.charting as { chart: { charted(cx: number, cy: number): boolean } } | undefined)?.chart;
    const cellAt = (p: { x: number; y: number }) => chart()!.charted(Math.floor(p.x / FIELD_CHART.cell), Math.floor(p.y / FIELD_CHART.cell));
    const frame = (ms: number) => {
      clock.now += ms;
      (field as unknown as { update(t: number, d: number): void }).update(clock.now, ms);
    };
    return { field, clock, render, chart, cellAt, frame };
  }

  afterEach(() => {
    useGameStore.setState({ activeCharacterId: null });
    useGameStore.getState().setWorld("hub-1", "hub");
    vi.restoreAllMocks();
  });

  it("should show a field walked before as it was left: a second visit starts with the first's ground (§D.25)", () => {
    const store = browser();
    const first = visit(store, "char-a");
    first.render({ x: 600, y: 600 });
    first.field.release("shutdown");
    const second = visit(store, "char-a");
    second.render({ x: 2900, y: 1480 });
    expect(second.cellAt({ x: 600, y: 600 })).toBe(true);
    expect(second.cellAt({ x: 2900, y: 1480 })).toBe(true);
  });

  it("should keep two characters' ground apart (§D.25)", () => {
    const store = browser();
    const a = visit(store, "char-a");
    a.render({ x: 600, y: 600 });
    a.field.release("shutdown");
    const b = visit(store, "char-b");
    b.render({ x: 2900, y: 1480 });
    expect(b.cellAt({ x: 600, y: 600 })).toBe(false);
    b.field.release("shutdown");
    const again = visit(store, "char-a");
    again.render({ x: 2900, y: 1480 });
    expect(again.cellAt({ x: 600, y: 600 })).toBe(true);
  });

});

// FS-R82NV § Change C2: in a field one Esc closes one thing. I-R82NV-13. The party panel is drawn
// over the gear overlay, so it goes first (FS-3EBCA R8; FS-R82NV § Change C8). I-3EBCA-7.
describe("FieldScene ESC (FS-R82NV § Change C2)", () => {
  function keyed() {
    const keys = new Map<string, () => void>();
    const field = new FieldScene() as unknown as {
      input: unknown;
      equipment?: unknown;
      bindHudKeys(): void;
    };
    field.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: () => undefined,
    };
    const gearState = { inventory: false, character: false };
    let party = true;
    field.bindHudKeys();
    // the gear overlay is the UI scene's (FS-TQZ5J § Change: Phase 3, R55), open from the start
    plainGearOver(field, gearState);
    gearState.inventory = true;
    // the party panel is the UI scene's (FS-TQZ5J § Change: Phase 2: the party, R39)
    partyPanelOver(field, "field", () => ({
      isOpen: () => party,
      close: () => {
        const was = party;
        party = false;
        return was;
      },
      toggle: vi.fn(),
      relayout: vi.fn(),
      keepsField: () => false,
      destroy: vi.fn(),
    }));
    return { esc: () => keyOver(field, keys, "ESC"), open: () => ({ gear: gearState.inventory, party }) };
  }

  it("should close the party panel first, drawn over the gear overlay, then the overlay", () => {
    const f = keyed();
    f.esc();
    expect(f.open()).toEqual({ gear: true, party: false });
    f.esc();
    expect(f.open()).toEqual({ gear: false, party: false });
  });
});

// FS-G4VMQ § Change: The ESC menu in a field world (owner 2026-11-12: "目前野外按esc沒反應
// 野外按esc跟村莊一樣行為"). I-G4VMQ-5.
describe("FieldScene ESC menu (FS-G4VMQ § Change C1–C4)", () => {
  type Menued = FieldUnderTest & {
    menu?: unknown;
    equipment?: unknown;
    input: unknown;
    bindHudKeys(): void;
    takesPointer(x: number, y: number, primary: boolean): boolean;
    sendMovementIntent(): void;
    cursors?: unknown;
    wasd?: unknown;
  };

  function menuedField() {
    const env = fieldOnStage();
    const field = env.field as Menued;
    const any = absorbing();
    const labels: string[] = [];
    const picks = new Map<string, () => void>();
    field.add = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "text"
            ? (_x: number, _y: number, content: string) => {
                labels.push(content);
                return any;
              }
            : () => any,
      },
    );
    const keys = new Map<string, () => void>();
    field.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: () => undefined,
      setDefaultCursor: vi.fn(),
    };
    const state = { gear: false, party: false };
    field.bindHudKeys();
    // the gear overlay is the UI scene's (FS-TQZ5J § Change: Phase 3, R55), its inventory `state.gear`
    const gear = {
      get inventory() {
        return state.gear;
      },
      set inventory(open: boolean) {
        state.gear = open;
      },
      get character() {
        return state.gear;
      },
      set character(open: boolean) {
        state.gear = open;
      },
    };
    plainGearOver(field, gear);
    partyPanelOver(field, "field", () => ({
      isOpen: () => state.party,
      close: () => ((state.party = false), true),
      toggle: vi.fn(),
      relayout: vi.fn(),
      keepsField: () => false,
      destroy: vi.fn(),
    }));
    const key = (name: string) => keyOver(field, keys, name);
    return { ...env, field, labels, key, state, picks };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should open the town's menu on ESC with nothing open, and close it on a second ESC (C1, C2)", () => {
    const { field, labels, key } = menuedField();
    key("ESC");
    expect(menuOver(field)).toBeDefined();
    expect(labels.length).toBeGreaterThan(0);
    key("ESC");
    expect(menuOver(field)).toBeUndefined();
  });

  it("should leave for the roster on Change character: one leave_hub, then MainMenuScene on world_left (C3)", () => {
    const { field, key, send, reply } = menuedField();
    key("ESC");
    key("ONE");
    key("ONE");
    expect(send.mock.calls.filter(([a]) => a === ActionType.LeaveHub)).toHaveLength(1);
    reply("world_left", {});
    expect(field.scene.start).toHaveBeenCalledWith("MainMenuScene");
  });

  it("should let go of the character's quests on world_left, so another character's never show (FS-VHYYH R19)", () => {
    const { key, reply } = menuedField();
    useQuestStore.getState().apply({ held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [3] }], available: [], cap: 20 });
    key("ESC");
    key("ONE");
    key("ONE");
    reply("world_left", {});
    const { held, available, cap } = useQuestStore.getState();
    expect({ held, available, cap }).toEqual({ held: [], available: [], cap: 0 });
  });

  it("should stay in the field and say why when the server refuses the leave (C3)", () => {
    const { field, key, send, labels } = menuedField();
    const onError = vi.mocked(socketManager.onError);
    key("ESC");
    key("ENTER");
    const refused = onError.mock.calls.find(([a]) => a === ActionType.LeaveHub)?.[1];
    refused?.({ action: ActionType.LeaveHub, error: "x", message: "You are not in the hub." });
    expect(field.scene.start).not.toHaveBeenCalled();
    expect(labels.length).toBeGreaterThan(0);
    key("ENTER");
    expect(send.mock.calls.filter(([a]) => a === ActionType.LeaveHub)).toHaveLength(2);
  });

  it("should own the keys and presses while open: no gear overlay, no attack (C4)", () => {
    const { field, key, state } = menuedField();
    key("ESC");
    key("I");
    key("C");
    expect(state.gear).toBe(false);
    expect(field.takesPointer(400, 300, true)).toBe(true);
  });
});

// FS-28DDG § Change: Music volume in an Options panel (C1, C3, C6–C8, C13, C14): the field's ESC menu
// offers the shared Options row, whose panel sets the stored level alone; no music plays here.
describe("FieldScene Options (FS-28DDG § Change: Music volume in an Options panel)", () => {
  type Optioned = FieldUnderTest & {
    menu?: unknown;
    equipment?: unknown;
    input: unknown;
    bindHudKeys(): void;
    sendMovementIntent(): void;
    moveMenu?: (origin: { x: number; y: number }) => void;
    cursors?: unknown;
    wasd?: unknown;
    fallen: { isDown(): boolean };
  };
  /** A stand-in object: named, with its handlers, destroyed with its container, as Phaser does. */

  function optionedField(held: string | null = null) {
    const kept = new Map<string, string>(held === null ? [] : [["barrowspire_music", held]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => void kept.set(k, v),
        removeItem: (k: string) => void kept.delete(k),
      },
    });
    const env = fieldOnStage();
    const field = env.field as Optioned;
    const { made, add } = recordingStage({ records: true });
    field.add = add;
    const keys = new Map<string, () => void>();
    field.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: () => undefined,
      setDefaultCursor: vi.fn(),
    };
    const state = { gear: false };
    field.equipment = {
      isOpen: () => state.gear,
      isInventoryOpen: () => state.gear,
      isCharacterOpen: () => false,
      hide: () => ((state.gear = false), true),
      toggle: () => void (state.gear = !state.gear),
      toggleCharacter: () => void (state.gear = !state.gear),
      equipKey: () => false,
    };
    field.bindHudKeys();
    const key = (name: string) => keyOver(field, keys, name);
    const find = (name: string) => made.find((m) => m.name === name && !m.destroyed);
    const words = () => made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => m.args[2]);
    const panelOpen = () => !!find("options-music-up");
    const menuOpen = () => !!find("menu-change");
    return { ...env, field, kept, key, find, words, panelOpen, menuOpen, state };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["number"] as const)("should close the menu and open the shared panel in its slot on Options (a %s) (C3)", (how) => {
    const { field, key, find, panelOpen, menuOpen } = optionedField();
    key("ESC");
    if (how === "number") key("TWO");
    else find("menu-options")!.handlers.pointerup();

    expect(menuOpen()).toBe(false);
    expect(panelOpen()).toBe(true);
    expect(menuOver(field)).toBeDefined();
  });

  it("should write the level on → and ←, clamped, and play nothing (C6, C14)", () => {
    const { key, kept } = optionedField();
    key("ESC");
    key("TWO");

    key("RIGHT");
    expect(kept.get("barrowspire_music")).toBe("4");
    key("RIGHT");
    key("RIGHT");
    expect(kept.get("barrowspire_music")).toBe("5");
    for (let i = 0; i < 7; i++) key("LEFT");
    expect(kept.get("barrowspire_music")).toBe("0");
  });

  it("should reopen the field's ESC menu on Esc, on Back and on the × (C7)", () => {
    const { field, key, find, panelOpen, menuOpen } = optionedField();
    key("ESC");
    key("TWO");
    key("ESC");
    expect(panelOpen()).toBe(false);
    expect(menuOpen()).toBe(true);

    key("TWO");
    find("options-back")!.handlers.pointerup();
    expect(menuOpen()).toBe(true);

    key("TWO");
    find("options-close")!.handlers.pointerup();
    expect(menuOpen()).toBe(true);
    expect(menuOver(field)).toBeDefined();
  });

  it("should own the keys while open: no gear overlay, no move (C8)", () => {
    const { field, key, state, send } = optionedField();
    const held = { isDown: true };
    const up = { isDown: false };
    field.cursors = { up, down: up, left: up, right: held };
    field.wasd = { up: held, down: up, left: up, right: held };
    key("ESC");
    key("TWO");
    key("I");
    key("C");
    send.mockClear();
    field.sendMovementIntent();

    expect(state.gear).toBe(false);
    expect(send.mock.calls.filter(([, body]) => JSON.stringify(body) !== JSON.stringify({ vx: 0, vy: 0 }))).toEqual([]);
  });

});

/**
 * A real party panel on a bare stand-in scene, refused by `refused`: the scene's own rule for T
 * and the Party icon (FS-R82NV R28; FS-3EBCA R8). Its invite field is a silent stand-in.
 */
const { partyPanelOn: panelOn } = await import("@/ui/partyPanel.standin");
const partyPanelOn = (refused: () => boolean, wrapper?: { act(run: () => void): void }) => panelOn(refused, { wrapper });

// FS-3EBCA R8 and FS-R82NV § Change C8 (owner 2026-11-12: "開道具欄跟角色欄時開不了隊伍": with the
// inventory or the character panel open the party panel would not open). I-3EBCA-7.
describe("FieldScene the party panel over the inventory and the character panel (FS-3EBCA R8)", () => {
  type Partied = {
    add: unknown;
    menu?: unknown;
    equipment?: unknown;
    worldSide(): unknown;
  };

  function partyInField() {
    const field = new FieldScene() as unknown as Partied;
    const any = absorbing();
    const zones: { args: unknown[]; handlers: Record<string, () => void> }[] = [];
    const zone = (...args: unknown[]) => {
      const z = { args, handlers: {} as Record<string, () => void> };
      zones.push(z);
      const self: unknown = new Proxy(() => self, {
        get: (_t, prop) =>
          prop === "on" ? (event: string, fn: () => void) => ((z.handlers[event] = fn), self) : () => self,
      });
      return self;
    };
    field.add = new Proxy({}, { get: (_t, kind) => (kind === "zone" ? zone : () => any) });
    const gear = { inventory: false, character: false };
    // the gear overlay, the UI scene's (FS-TQZ5J § Change: Phase 3, R55), closed as the menu opens (R10)
    plainGearOver(field, gear);
    const party = partyPanelOver(field, "field", (w) => partyPanelOn(w.blocked, w.wrapper));
    cornerRowOn(field, "field");
    const f = hudCorner.cornerIconFrame("party", viewport);
    const pressIcon = () => zones.find((z) => z.args[0] === f.x && z.args[1] === f.y)!.handlers.pointerdown();
    return { field, gear, party, pressIcon };
  }

  it.each([
    ["both panels", { inventory: true, character: true }],
  ])("should open and close the party panel on T and on the Party icon with %s open", (_open, open) => {
    const { gear, party, pressIcon } = partyInField();
    Object.assign(gear, open);
    party.pressT();
    expect(party.panel.isOpen()).toBe(true);
    party.pressT();
    expect(party.panel.isOpen()).toBe(false);
    pressIcon();
    expect(party.panel.isOpen()).toBe(true);
    pressIcon();
    expect(party.panel.isOpen()).toBe(false);
  });

});

// The owner, 2026-11-12: "開menu時其他視窗也會關閉 然後menu開啟時其他都不能按". In a field the windows are the
// inventory, the character panel and the party panel (the mailbox is the town's): FS-3EBCA R17,
// R18; FS-G4VMQ § Change C4.
describe("FieldScene the windows give way to the menu (FS-3EBCA R17, R18)", () => {
  type Windowed = {
    add: unknown;
    input: unknown;
    menu?: unknown;
    equipment?: unknown;
    bindHudKeys(): void;
  };

  function fieldWindows() {
    const env = fieldOnStage();
    const field = env.field as unknown as Windowed;
    const any = absorbing();
    type Zone = { args: unknown[]; handlers: Record<string, () => void>; name?: string; interactive?: unknown[] };
    const zones: Zone[] = [];
    const zone = (...args: unknown[]) => {
      const z: Zone = { args, handlers: {} };
      zones.push(z);
      const self: unknown = new Proxy(() => self, {
        get: (_t, prop) => {
          if (prop === "on") return (event: string, fn: () => void) => ((z.handlers[event] = fn), self);
          if (prop === "setName") return (name: string) => ((z.name = name), self);
          // what it was made pressable with: the menu's blocker hands its own hit test (FS-3EBCA R18)
          if (prop === "setInteractive") return (...a: unknown[]) => ((z.interactive = a), self);
          return () => self;
        },
      });
      return self;
    };
    field.add = new Proxy({}, { get: (_t, kind) => (kind === "zone" ? zone : () => any) });
    const keys = new Map<string, () => void>();
    field.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: () => undefined,
      setDefaultCursor: vi.fn(),
    };
    const gear = { inventory: false, character: false };
    field.bindHudKeys();
    // the gear overlay, the UI scene's (FS-TQZ5J § Change: Phase 3, R55)
    plainGearOver(field, gear);
    const party = partyPanelOver(field, "field", (w) => partyPanelOn(w.blocked, w.wrapper));
    cornerRowOn(field, "field");
    const pressIcon = (icon: "menu" | "inventory" | "character" | "party") => {
      const f = hudCorner.cornerIconFrame(icon, viewport);
      zones.find((z) => z.args[0] === f.x && z.args[1] === f.y)!.handlers.pointerdown();
    };
    const key = (name: string) => keyOver(field, keys, name);
    const open = () => ({ ...gear, party: party.panel.isOpen() });
    return { ...env, field, gear, party, pressIcon, key, open, zones };
  }
  const NONE = { inventory: false, character: false, party: false };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should keep Esc's one press, one thing: the party panel, then the overlay, then the menu (R17)", () => {
    const { field, gear, party, key, open } = fieldWindows();
    gear.inventory = true;
    party.pressT();
    key("ESC");
    expect(open()).toEqual({ ...NONE, inventory: true });
    key("ESC");
    expect(menuOver(field)).toBeUndefined();
    key("ESC");
    expect(menuOver(field)).toBeDefined();
  });

  it("should open the menu at once on the Menu icon, closing every window (R17)", () => {
    const { field, gear, party, pressIcon, open } = fieldWindows();
    gear.inventory = true;
    gear.character = true;
    party.pressT();
    pressIcon("menu");
    expect(open()).toEqual(NONE);
    expect(menuOver(field)).toBeDefined();
  });

  it("should answer no I, B, C or T while the menu is open, and give the chat input no focus (R18)", () => {
    const { field, party, key, open } = fieldWindows();
    expect(chatMayOpen(field)).toBe(true);
    key("ESC");
    key("I");
    key("B");
    key("C");
    party.pressT();
    expect(open()).toEqual(NONE);
    expect(chatMayOpen(field)).toBe(false);
    key("ESC");
    expect(menuOver(field)).toBeUndefined();
  });
});

const { hearWorld } = await import("@/ui/uiSceneSounds.standin");

/**
 * The field's interface sounds, as the UI scene plays them (FS-TQZ5J R22): its game lent a UI bridge with the
 * UI scene's player on a recording stand-in for the game's sound (every effect cached, the context
 * running, the level the default), and the world reported as create reports it. Returns the effects
 * played since the last read, by name (FS-WDM0X S10).
 */
function hearOn(scene: Record<string, unknown>): () => string[] {
  return hearWorld(scene, "field");
}

// FS-WDM0X § Acceptance Criteria "The field": as the town, for the Inventory, Character, Party, ESC
// menu, OPTIONS and minimap rows, with Q closing the gear overlay as Esc does; no letter panel.
describe("FieldScene interface sounds (FS-WDM0X S1–S9; I-WDM0X-2)", () => {
  type Heard = FieldUnderTest & {
    input: unknown;
    menu?: unknown;
    equipment?: unknown;
    ui: { act(run: () => void): void };
    bindHudKeys(): void;
  };

  function field() {
    const env = fieldOnStage();
    const f = env.field as Heard;
    const { made, add } = recordingStage({ records: true, placed: false });
    f.add = add;
    const keys = new Map<string, () => void>();
    f.input = {
      keyboard: { on: (event: string, cb: () => void) => keys.set(event, cb) },
      on: () => undefined,
      setDefaultCursor: vi.fn(),
    };
    const gear = { inventory: false, character: false };
    const heard = hearOn(f as unknown as Record<string, unknown>);
    f.bindHudKeys();
    // the gear overlay, the UI scene's (FS-TQZ5J § Change: Phase 3, R55)
    const wiring = plainGearOver(f, gear);
    const party = partyPanelOver(f, "field", (w) => partyPanelOn(w.blocked, w.wrapper));
    cornerRowOn(f, "field");
    const pressIcon = (icon: "menu" | "inventory" | "character" | "party" | "mail") => {
      const at = hudCorner.cornerIconFrame(icon, viewport);
      made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === at.x && m.args[1] === at.y)?.handlers.pointerdown?.();
    };
    const key = (name: string) => keyOver(f, keys, name);
    const find = (name: string) => made.find((m) => m.name === name && !m.destroyed);
    // the overlay's ×, as GearOverlay runs it through the wrapper the UI scene hands it (GearOverlay.test.ts)
    const gearX = (side: "inventory" | "character") =>
      wiring().wrapper.act(() => void (side === "inventory" ? (gear.inventory = false) : (gear.character = false)));
    return { ...env, field: f, gear, party, heard, pressIcon, key, find, gearX };
  }
  type Field = ReturnType<typeof field>;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, (f: Field) => void, string, string]>([
    ["I", (f) => f.key("I"), "inventory_open", "inventory_close"],
    ["the Character icon", (f) => f.pressIcon("character"), "character_open", "character_close"],
    ["the Party icon", (f) => f.pressIcon("party"), "party_open", "party_close"],
  ])("should open and close on %s, each with its own one sound", (_input, input, opened, closed) => {
    const f = field();
    input(f);
    expect(f.heard()).toEqual([opened]);
    input(f);
    expect(f.heard()).toEqual([closed]);
  });

  it.each<["inventory" | "character", string, string]>([
    ["inventory", "I", "inventory_close"],
    ["character", "C", "character_close"],
  ])("should play its close on the %s panel's ×, through the wrapper the field hands the overlay", (side, opening, closed) => {
    const f = field();
    f.key(opening);
    f.heard();
    f.gearX(side);
    expect(f.heard()).toEqual([closed]);
  });

  it.each(["ESC", "Q"])("should close both gear panels with one inventory_close on %s", (k) => {
    const f = field();
    f.key("I");
    f.key("C");
    f.heard();
    f.key(k);
    expect(f.heard()).toEqual(["inventory_close"]);
    expect(menuOver(f.field)).toBeUndefined();
  });

  it("should close the party panel with party_close on Esc, then the overlay, then open the menu with settings_open", () => {
    const f = field();
    f.key("C");
    f.party.pressT();
    f.heard();
    f.key("ESC");
    expect(f.heard()).toEqual(["party_close"]);
    f.key("ESC");
    expect(f.heard()).toEqual(["character_close"]);
    f.key("ESC");
    expect(f.heard()).toEqual(["settings_open"]);
  });

  it("should play settings_open alone as the menu opens over every window, and settings_close as it closes", () => {
    const f = field();
    f.key("I");
    f.key("C");
    f.party.pressT();
    f.heard();
    f.pressIcon("menu");
    expect(f.heard()).toEqual(["settings_open"]);
    f.key("ESC");
    expect(f.heard()).toEqual(["settings_close"]);
  });

  describe("the menu and OPTIONS, one settings space (S5)", () => {
    function inOptions() {
      const f = field();
      f.key("ESC");
      f.key("TWO");
      expect(f.find("options-back")).toBeDefined();
      return f;
    }

    it.each<[string, (f: Field) => void]>([
      ["Back", (f) => f.find("options-back")!.handlers.pointerup()],
    ])("should play menu_back alone as OPTIONS' %s goes back to the menu (§ Change M7)", (_input, input) => {
      const f = inOptions();
      f.heard();
      input(f);
      expect(f.find("menu-change")).toBeDefined();
      expect(f.heard()).toEqual(["menu_back"]);
    });

    it.each<[string, (f: Field) => void]>([
      ["Back", (f) => f.find("menu-back")!.handlers.pointerup()],
    ])("should play settings_close as the menu's %s closes it", (_input, input) => {
      const f = field();
      f.key("ESC");
      f.heard();
      input(f);
      expect(menuOver(f.field)).toBeUndefined();
      expect(f.heard()).toEqual(["settings_close"]);
    });

  });

});

const { FieldBossFrame } = await import("./fieldBossFrame");
type MonsterForFrame = import("@/types/gameState").MonsterState;

// FS-THHST §G R32 (I-THHST-7): the rule is fieldBossFrame.test.ts's; here, that the field feeds it
// each frame its latest state and the monsters it shows, and that the arrival card covers it
describe("FieldScene the boss frame (FS-THHST §G R32)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const demon = {
    entity_id: "demon",
    archetype: "demon",
    name: "Demon",
    level: 5,
    elite: false,
    boss: true,
    position: { x: ARRIVAL.x + 60, y: ARRIVAL.y },
    facing: { x: 1, y: 0 },
    action: "idle",
    current_health: 300,
    max_health: 400,
  } as MonsterForFrame;

  function framedField() {
    const { field } = fieldOnStage();
    const named: (string | null)[] = [];
    const covers: boolean[] = [];
    const frame = new FieldBossFrame({
      update: (_delta, target, covered) => {
        named.push(target?.entity_id ?? null);
        covers.push(covered);
      },
      relayout: () => {},
      texts: () => [],
    });
    const idle = { isDown: false };
    Object.assign(field, {
      time: { delayedCall: vi.fn(), now: 0 },
      cameras: { main: { width: 800, height: 600, startFollow: vi.fn() } },
      fight: { sync: vi.fn(), update: vi.fn(), release: vi.fn(), monsters: { targetable: () => [demon] } },
      cursors: { left: idle, right: idle, up: idle, down: idle },
      wasd: { left: idle, right: idle, up: idle, down: idle },
      bossFrame: frame,
    });
    const tick = () => (field as unknown as { update(t: number, d: number): void }).update(16, 16);
    return { field, named, covers, tick };
  }

  it("should name a hurt boss by the player in the frame each frame, from the field's latest state", () => {
    const { field, named, tick } = framedField();
    tick();
    expect(named.at(-1)).toBeNull();

    field.renderState({
      world_type: "field",
      current_player: { entity_id: "me", position: ARRIVAL, current_health: 100 },
      other_players: [],
      walls: [],
      gates: [ROAD_HOME],
      monsters: [demon],
      projectiles: [],
    });
    tick();
    expect(named.at(-1)).toBe("demon");
  });

});const { ArtLibrary: HutArtLibrary } = await import("@/render/art/library");
const renderWorld = await import("@/render/world");
const renderIso = await import("@/render/iso");const { fieldResidentsOnScene } = await import("./fieldResidentViews");
type HutMade = import("./recordingStage.standin").Made;

// FS-6J5F3 §C R19–R24 (I-6J5F3-3): a hut is the town's building placed in a field, drawn and seen as
// the town's are; the field's keep-out dressing keeps off its ground
describe("FieldScene huts (FS-6J5F3 §C R19–R24)", () => {
  const quiet = { warn: () => {} };  const BARE = HutArtLibrary.empty(quiet);

  const wall = (id: string, x: number, y: number, width: number, height: number, house_id = "hut") => ({
    entity_id: id,
    house_id,
    position: { x, y },
    width,
    height,
  });
  /**
   * Old Mosswick's hut as the server cuts it (hub_map.go addHubBuilding): 240 × 240 at (140, 40), walls
   * 20 thick, an 80-wide door gap centred in its south face, at x 220–300.
   */
  const HUT = [
    wall("n", 140, 40, 240, 20),
    wall("w", 140, 40, 20, 240),
    wall("e", 360, 40, 20, 240),
    wall("s1", 140, 260, 80, 20),
    wall("s2", 300, 260, 80, 20),
  ];  /** A keep-out (a house id of its own) standing on the ground before the hut's door, whose dressing would stand there too. */
  const ROCK = wall("rock", 230, 300, 80, 80, "rock");  const IN_HUT = { x: 260, y: 160 };
  const OUTSIDE = { x: 700, y: 700 };  interface HutField {
    art: unknown;
    look: unknown;
    walls: readonly unknown[];
    groundLayer?: unknown;
    selfEntityID: string | null;
    views: Map<string, unknown>;
    field?: string;
    lightMap?: unknown;
    residents?: ResidentViews;
    lore?: LoreObjects;
    fight?: unknown;
    drawObstacles(state: unknown): void;
    drawHuts(): void;
    showHuts(): void;
  }

  /** A light as the field's light map was handed it: the source, and when its halo shows. */
  interface Lit {
    source: { intensity: number };
    haloWhen?: () => boolean;
  }

  /**
   * A field on the recording stage, its obstacles and huts drawn from `walls` in `look`, the player
   * outside; `fieldId` the field it is (the Meadows unless given), its light map recording each light.
   */
  function hutOnStage(
    art: InstanceType<typeof HutArtLibrary>,
    walls: readonly unknown[] = [...HUT, ROCK],
    look: unknown = MEADOWS_LOOK,
    fieldId = "gentle_meadows",
  ) {
    for (const fn of [renderWorld.addBuildings, renderWorld.addProp, renderWorld.addDressing, renderIso.addUprightBlock]) vi.mocked(fn).mockClear();
    const field = new FieldScene() as unknown as HutField & Record<string, unknown>;
    const stage = recordingStage();
    const add = stage.add as Record<string, (...args: unknown[]) => HutMade>;
    Object.assign(field, { add: stage.add, make: stage.add, textures: { exists: () => true, get: (key: string) => ({ key }) } });
    field.art = art;
    field.look = look;
    field.walls = walls;
    field.field = fieldId;
    const lights: Lit[] = [];
    field.lightMap = { add: (source: Lit["source"], haloWhen?: () => boolean) => void lights.push({ source, haloWhen }) };
    const ground = { paint: vi.fn(), shade: vi.fn() };
    field.groundLayer = ground;
    field.drawObstacles({ gates: [ROAD_HOME], containers: [] });
    const dressed = vi.mocked(renderWorld.addProp).mock.calls.map(([, , sheet, at]) => ({ sheet, at }));
    field.drawHuts();
    const player = (pos: { x: number; y: number }) => ({
      pos: { ...pos },
      sprite: add.container(0, 0, []),
      name: add.text(0, 0, ""),
      title: { setVisible: vi.fn(), stand: vi.fn(), show: vi.fn(), destroy: vi.fn() },
    });
    const self = player(OUTSIDE);
    const mate = player(IN_HUT);
    field.selfEntityID = "me";
    field.views = new Map<string, unknown>([
      ["me", self],
      ["mate", mate],
    ]);
    /** Puts the player at `at` and runs the frame's huts. */
    const standAt = (at: { x: number; y: number }) => {
      self.pos.x = at.x;
      self.pos.y = at.y;
      field.showHuts();
    };
    return { field, stage, ground, dressed, mate, standAt, lights };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("should hide from the player outside whoever stands in the hut, plate and all: a teammate, its resident, its lore objects, its monsters with their shots and effects", () => {
    const { field, stage, mate, standAt } = hutOnStage(BARE);
    field.residents = fieldResidentsOnScene(field as never, BARE, () => ({}) as never, questsPort({ sendMessage: () => {} }, createQuestStore()));
    const mosswick = { entity_id: "npc-1", name: "Old Mosswick", function: "", appearance: "hermit", position: { ...IN_HUT } };
    field.residents.sync([mosswick] as never);
    const shown = new Map<string, boolean>();
    field.lore = new FieldLoreObjects(
      { place: (_look, at) => ({ parts: [], setVisible: (v: boolean) => void shown.set(`${at.x},${at.y}`, v), destroy: () => {} }) },
      { send: () => {}, say: () => {} },
    );
    const lore = (id: string, at: { x: number; y: number }) => ({ entity_id: id, kind: "lore_object", key: "meadows_shepherds_grave", position: at, cell: { x: 0, y: 0 }, active: false });
    field.lore.sync([lore("in", { x: 200, y: 100 }), lore("out", { x: 600, y: 600 })] as never);
    let rule: ((at: { x: number; y: number }) => boolean) | undefined;
    field.fight = { monsters: { standing: () => [], hideWhere: () => {} }, hideWhere: (hidden: typeof rule) => void (rule = hidden) };

    standAt(OUTSIDE);
    expect(mate.sprite.visible).toBe(false);
    expect((mate.name as HutMade).visible).toBe(false);
    const [figure] = [...field.residents.standing()];
    const plate = stage.made.find((m) => m.kind === "text" && m.args[2] === "Old Mosswick")!;
    expect(plate).toBeDefined();
    expect((figure.parts as unknown as HutMade[]).every((p) => !p.visible)).toBe(true);
    expect(plate.visible).toBe(false);
    expect(shown.get("200,100")).toBe(false);
    expect(shown.get("600,600")).toBe(true);
    expect(rule?.(IN_HUT)).toBe(true);
    expect(rule?.(OUTSIDE)).toBe(false);

    standAt(IN_HUT);
    expect((figure.parts as unknown as HutMade[]).every((p) => p.visible)).toBe(true);
    expect(plate.visible).toBe(true);
    expect(shown.get("200,100")).toBe(true);
    expect(rule?.(IN_HUT)).toBe(false);
    expect(rule?.(OUTSIDE)).toBe(true);
  });

  // FS-VHYYH R54: a resident with an NPC id wears this player's quest mark over its plate, in the
  // field's outline ink at the quest mark's own width (I-VHYYH-19), following the quest list, and hides
  // with the plate
  it("should draw a resident's quest mark over its plate as the quest list says, and hide it with the plate", () => {
    const { stage, standAt, field } = hutOnStage(BARE);
    const store = createQuestStore();
    field.residents = fieldResidentsOnScene(field as never, BARE, () => ({}) as never, questsPort({ sendMessage: () => {} }, store));
    const warden = { entity_id: "npc-1", npc_id: "warden", name: "Warden", function: "", appearance: "hermit", position: { ...IN_HUT } };
    field.residents.sync([warden] as never);
    field.lore = new FieldLoreObjects({ place: () => ({ parts: [], setVisible: () => {}, destroy: () => {} }) }, { send: () => {}, say: () => {} });
    field.fight = { monsters: { standing: () => [], hideWhere: () => {} }, hideWhere: () => {} };
    const mark = stage.made.find((m) => m.kind === "graphics" && m.depth === MARKER_DEPTH.name)!;
    expect(mark).toBeDefined();
    standAt(IN_HUT);
    expect(mark.visible).toBe(false);

    store.getState().apply({ held: [], available: ["thin_the_dead"], cap: 20 });
    expect(mark.visible).toBe(true);
    expect(mark.last.lineStyle?.[0]).toBe(FIELD_QUEST_MARK_STROKE);
    standAt(OUTSIDE);
    expect(mark.visible).toBe(false);
    standAt(IN_HUT);
    expect(mark.visible).toBe(true);

    store.getState().apply({ held: [{ quest_id: "thin_the_dead", state: "in_progress", progress: [1] }], available: [], cap: 20 });
    expect(mark.visible).toBe(false);
    field.residents.release();
    expect(mark.destroyed).toBe(true);
  });
});
