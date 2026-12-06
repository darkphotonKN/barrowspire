import type { FieldId } from "@/assets/types/client";
import { classDefaults } from "@/data/classDefaults";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeldForTests } from "@/audio/sfxSetting";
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
const { EquipmentHud } = await import("@/ui/EquipmentHud");
const { ResourceHud } = await import("@/ui/ResourceHud");
const { AbilityBar } = await import("@/ui/AbilityBar");
const hudCorner = await import("@/ui/hudCornerLayout");
const { cornerRowOn } = await import("@/ui/uiSceneCorner.standin");
const { gearOver, menuOver, partyPanelOver, uiSceneOn } = await import("@/ui/uiSceneMenu.standin");
const { chatWiring } = await import("@/ui/uiSceneChat");
const { FieldLoreObjects } = await import("./fieldLoreObjects");
const { FieldResidentViews } = await import("./fieldResidentViews");
const { fieldLoreOf } = await import("@/ui/fieldLore");
/** Whether the UI scene's chat may take the keys over the field (FS-TQZ5J § Change: Batch 6, R126). */
const chatMayOpen = (field: object) => chatWiring(uiSceneOn(field, "field", { row: false }).bridge).mayOpen();
/** The player typing in the UI scene's chat over the field, or not (FS-TQZ5J § Change: Batch 6, R127). */
const typeInChat = (field: object, on = true) => uiSceneOn(field, "field", { row: false }).bridge.reportUi({ typing: on });
const { barShownOver, hudOver } = await import("@/ui/uiSceneHud.standin");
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
const { FALLEN_LINE, fallenFrame } = await import("./fieldFallen");
const { viewport } = await import("@/render/viewport");
const { sceneSystems } = await import("./sceneEnd.standin");
const { absorbing } = await import("./phaser.standin");
const { recordingStage } = await import("./recordingStage.standin");
const { lookGame } = await import("@/render/cursors/pointerLook.standin");
const { EventEmitter } = await import("eventemitter3");
const { projectedBounds } = await import("@/render/iso/projection");
const { INTERIOR_WORLD_LOOK, MEADOWS_LOOK } = await import("@/render/world/fieldLook");
const { LightMap } = await import("@/render/lighting");
const { FOREST_SIZE } = await import("@/render/world/forest.fixture");
const { GAMEPLAY_EFFECTS } = await import("@/audio/gameplaySounds");
const { GROUND_DEPTH } = await import("@/render/world/scene");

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

  it("should send nothing more while the first is unanswered", () => {
    const { send, standAt } = fieldOnStage();

    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);
    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    expect(send).toHaveBeenCalledTimes(1);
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

    expect(told).toEqual([{ text: "You have fallen. You will rise where you came in.", look: { world: "field" } }]);
    expect(ui.bridge.world).toBeNull();
  });

  it("should say why in its own words on a refusal, and let the next step in ask again", () => {
    const { texts, send, standAt, refuse } = fieldOnStage();
    standAt(ARRIVAL);
    standAt(ROAD_HOME.position);

    refuse("fallen");

    expect(texts).toContain("You have fallen. You will rise where you came in.");
    expect(texts).not.toContain("fallen");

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

  it("should lay the ground from a field's state, with the server's gates for the road home (§Requirements 54)", () => {
    const { field } = fieldOnStage();
    const state = (world_type: string) => ({
      world_type,
      current_player: { entity_id: "me", position: ARRIVAL },
      other_players: [],
      walls: [],
      gates: [ROAD_HOME],
    });

    field.renderState(state("hub"));
    expect(field.drawGround).not.toHaveBeenCalled();

    field.renderState(state("field"));
    // and the walls, for a forest's litter under its stands (FS-3QHQZ §Requirements 25)
    expect(field.drawGround).toHaveBeenCalledWith([ROAD_HOME], []);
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

  it.each([
    ["unknown_gate", "That way is shut."],
    ["not_at_gate", "Walk to the gate first."],
    ["fallen", "You have fallen. You will rise where you came in."],
  ])("should say %s in the client's words, and let the next step in ask again", (reason, words) => {
    const { field, texts, send, refuse } = fieldOnStage();
    const gates = [ROAD_HOME, ROAD_EAST];
    field.followEntrance(ARRIVAL, gates);
    field.followEntrance(ROAD_EAST.position, gates);

    refuse(reason);

    expect(texts).toContain(words);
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

  it("should draw no run-only surface: no result card, escape, floor, die-by-choice or leave-run", () => {
    const { field, texts, send } = fieldOnStage();
    Object.assign(field, {
      fight: { sync: vi.fn(), update: vi.fn(), release: vi.fn() },
    });

    field.renderState(boarState("field"));

    expect(
      texts.filter((t) =>
        /escape|floor|victory|fallen|leave the barrow|yield/i.test(t),
      ),
    ).toEqual([]);
    expect(send).not.toHaveBeenCalledWith(
      ActionType.LeaveRun,
      expect.anything(),
    );
    expect(send).not.toHaveBeenCalledWith(
      ActionType.ForfeitRun,
      expect.anything(),
    );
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
    expect(notices.map((n) => n.text)).toEqual(["Recall calls only your sworn party, and you walk alone."]);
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

  it("should let the piles and the interact replies go on release", () => {
    const { field } = fieldOnStage();
    const piles = fakePiles();
    Object.assign(field, { piles });

    field.release("shutdown");

    expect(piles.release).toHaveBeenCalledTimes(1);
    expect(socketManager.off).toHaveBeenCalledWith(ActionType.Interact);
    expect(socketManager.off).toHaveBeenCalledWith(ActionType.DestroyItem);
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

  // FS-B3NDZ §Requirements 8, 9, 12. I-B3NDZ-2: the fallen wait as the shared countdown.
  it("should show the seconds at 18 px and a full bar along the panel's foot on the fall", () => {
    const { field, liveText, barFills } = fallenOnStage();

    field.time.now = 1000;
    field.renderState(stateAt(0, { x: 900, y: 420 }));

    expect(liveText("3s")?.fontSize).toBe("18px");
    const { bar } = fallenFrame(1080, 720);
    expect(barFills()).toEqual([{ colour: palette.xpFill, ...bar }]);
  });

  it("should count the number down and drain the bar from the right each frame", () => {
    const { field, frame, liveText, barFills } = fallenOnStage();
    field.time.now = 1000;
    field.renderState(stateAt(0, { x: 900, y: 420 }));
    const { bar } = fallenFrame(1080, 720);

    frame(2500);

    expect(liveText("2s")).toBeDefined();
    const [fill] = barFills();
    expect(fill.x).toBe(bar.x);
    expect(fill.width).toBeCloseTo(bar.width / 2);
  });

  it.each([1, 2])(
    "should stand the fallen panel and its bar at the centre of a wider view, at render scale %s (FS-ZAJMH R12, R13)",
    (renderScale) => {
      const { field, liveText, barFills } = fallenOnStage();
      Object.assign(field, { satchel: undefined, invitePrompt: undefined });
      viewport.set({ width: 1080, height: 720, renderScale });
      field.time.now = 1000;
      field.renderState(stateAt(0, { x: 900, y: 420 }));

      viewport.set({ width: 1280, height: 720, renderScale });
      (field as unknown as { relayoutHud(): void }).relayoutHud();
      expect(barFills()).toEqual([{ colour: palette.xpFill, ...fallenFrame(1280, 720).bar }]);
      expect(liveText("3s")).toBeDefined();
      expect(liveText(FALLEN_LINE)).toBeDefined();
      viewport.set({ width: 1080, height: 720, renderScale: 1 });
    },
  );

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

  it("should hand the field's own player to the stats panel on every state (FS-HRH2J R24, R30)", () => {
    const { field, panel } = hudOnStage();
    field.renderState(carrying);

    expect(panel.updateCharacter).toHaveBeenLastCalledWith(
      carrying.current_player,
    );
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
    scene.residents = new FieldResidentViews({ place: () => ({ parts: [], body: () => undefined, show: () => {}, setVisible: () => {}, destroy: () => {} }) }, () => scene.ui);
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
    expect(shown[0]).toMatchObject({ speaker: { name: "Old Mosswick", role: "Hermit of the Meadows" } });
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

  // a press over the overlay's panels is its ground's in the UI scene and never reaches the field
  // (FS-TQZ5J § Change: Phase 3, R59): the field reads no rect of the overlay's
  it("should close the panel on Q, and test no rect of the overlay's in its click path (FS-HRH2J R8; FS-TQZ5J § Change: Phase 3, R59)", () => {
    const { field, panel, press } = hudOnStage();
    press("I");
    expect(field.takesPointer(600, 10, true)).toBe(false);
    expect(field.takesPointer(300, 10, true)).toBe(false);

    press("Q");
    expect(panel.hide).toHaveBeenCalledTimes(1);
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

  it("should close both panels on one ESC and on Q (§ Change C3)", () => {
    const { field, hud, panel, press } = hudOnStage();
    press("C");
    press("I");
    press("ESC");
    expect(hud().isOpen()).toBe(false);
    expect(menuOver(field)).toBeUndefined();
    press("C");
    press("I");
    press("Q");
    expect(panel.isVisible()).toBe(false);
  });

  it("should reach for a pile on E while only the character panel is open (§ Change C7)", () => {
    const { field, piles, panel, press } = hudOnStage();
    field.renderState(carrying);
    press("C");
    press("E");
    expect(panel.handleEquipKey).not.toHaveBeenCalled();
    expect(piles.interact).toHaveBeenCalledWith(ARRIVAL);
  });

  // the satchel's ground is the UI scene's: a click there never reaches the field (FS-TQZ5J § Change: Phase 3, R59)
  it("should read no satchel in its click path: the open satchel's press is the UI scene's", () => {
    const { field, satchel } = hudOnStage();
    satchel.open = "pile-1";
    expect(field.takesPointer(300, 10, true)).toBe(false);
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
    expect(notices).toEqual(["Your bag is full.", "Your bag is full."]);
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

  // FS-AND39 R7, re-expressed on the UI scene (FS-TQZ5J § Change: Merge with main, 2026-11-14): the take
  // comes from the UI scene's container view as `take`; the field sends it and sounds it
  it("should play item_pickup as a loot is sent, and nothing for a reserved pile's refusal (FS-AND39 R7)", () => {
    const { field, piles, take } = hudOnStage();
    const play = vi.fn();
    Object.assign(field, { gameplaySounds: { play } });

    take({ entity_id: "coin" });
    expect(play.mock.calls).toEqual([["item_pickup"]]);

    piles.loot.mockReturnValue(false);
    take({ entity_id: "gem" });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("should make the field's gameplay player on the field's own sound (FS-AND39 R13, R16)", () => {
    const { field, take } = hudOnStage();
    const played: string[] = [];
    Object.assign(field, {
      cache: { audio: { exists: (key: string) => GAMEPLAY_EFFECTS.some((e) => key === `sfx:${e}`) } },
      sound: {
        locked: false,
        context: { state: "running" },
        get: () => null,
        add: (key: string) => ({ volume: 1, play: () => (played.push(key.replace(/^sfx:/, "")), true) }),
      },
    });
    (field as unknown as { mountGameplaySounds(): void }).mountGameplaySounds();

    take({ entity_id: "coin" });

    expect(played).toEqual(["item_pickup"]);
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

  it("should bind only E of the gear's keys when the field is created: I, B, C, Q and F are the UI scene's", () => {
    // the keys the keyboard is asked to answer; the rest of the input answers anything
    const keys = new Map<string, () => void>();
    const keyboard = {
      on: (event: string, cb: () => void) => keys.set(event, cb),
    };
    const { field, stub } = fieldToCreate<Hud>();
    field.input = new Proxy(
      {},
      { get: (_target, key) => (key === "keyboard" ? keyboard : stub) },
    );

    field.init({ field: "gentle_meadows" });
    field.create({ field: "gentle_meadows" });

    expect(field.equipment).toBeUndefined();
    expect(keys.has("keydown-E")).toBe(true);
    for (const gearKey of ["I", "B", "C", "Q", "F"]) expect(keys.has(`keydown-${gearKey}`)).toBe(false);
    // Esc and the ESC menu's keys are the UI scene's: the field binds none of them (FS-TQZ5J R17, R18,
    // R21); its Enter is chat's alone, guarded by the menu (ChatWindow, FS-WJGFJ R27)
    for (const uiKey of ["ESC", "ONE", "TWO", "LEFT", "RIGHT"]) expect(keys.has(`keydown-${uiKey}`)).toBe(false);
    // but 3 is shared by state: the tree ability's while the menu is closed (FS-04EEA R35; ADR-0084 Decision 4)
    expect(keys.has(`keydown-${RUN_ACTIONS.treeAbility.key}`)).toBe(true);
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

  // FS-PG5A4 §B R10, R12 (I-PG5A4-3): a tutorial card standing lets go of an aim and holds 3, as the confirm does
  it("should end an aim as a tutorial card opens, not as it is pressed, and hold 3 while it stands", () => {
    const { field, cancelAim, treeAbility, pressThree } = keyedField();
    const card = (standing: boolean) => uiSceneOn(field, "field", { row: false }).bridge.reportUi({ tutorial: standing });
    card(true);
    expect(cancelAim).toHaveBeenCalledTimes(1);
    pressThree();
    expect(treeAbility).not.toHaveBeenCalled();
    card(false);
    expect(cancelAim).toHaveBeenCalledTimes(1);
    pressThree();
    expect(treeAbility).toHaveBeenCalledTimes(1);
  });

  // FS-6J5F3 §B R18: while a resident's card is open 3 is held, pressed or let go; a let-go only cancels, so an
  // Arrow Rain aim never casts behind the card
  it("should hold 3 while a resident's card is open: a press hands the fight nothing, and a let-go only cancels", () => {
    const { field, treeAbility, releaseTreeAbility, cancelAim, pressThree, letGoThree } = keyedField();
    Object.assign(field, { residents: { talking: true, release: vi.fn() } });
    pressThree();
    letGoThree();
    expect(treeAbility).not.toHaveBeenCalled();
    expect(releaseTreeAbility).not.toHaveBeenCalled();
    expect(cancelAim).toHaveBeenCalledTimes(1);
  });

  it("should send one stop as the destroy confirm opens over a stride, and walk on with the key held as it closes", () => {
    const { field } = keyedField();
    const send = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const walker = field as unknown as { cursors: unknown; wasd: unknown; sendMovementIntent(): void };
    const up = { isDown: false };
    const held = { isDown: true };
    walker.cursors = { up, down: up, left: up, right: up };
    walker.wasd = { up: held, down: up, left: up, right: up };
    const moves = () => send.mock.calls.filter(([action]) => action === ActionType.Move).map(([, body]) => body);
    walker.sendMovementIntent();
    uiSceneOn(field, "field", { row: false }).bridge.reportUi({ destroyConfirm: true });
    walker.sendMovementIntent();
    walker.sendMovementIntent();
    expect(moves()).toEqual([
      { vx: 0, vy: -1 },
      { vx: 0, vy: 0 },
    ]);
    uiSceneOn(field, "field", { row: false }).bridge.reportUi({ destroyConfirm: false });
    walker.sendMovementIntent();
    expect(moves().at(-1)).toEqual({ vx: 0, vy: -1 });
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

  it("should leave 3 to the menu while it is open, and hand the fight nothing", () => {
    const { field, treeAbility, pressThree } = keyedField();
    menuUpOver(field);
    pressThree();
    expect(treeAbility).not.toHaveBeenCalled();
  });

  it.each([
    ["chat is typing", { typing: true }],
    ["the inventory is open", { inventory: true }],
    ["the character panel is open", { character: true }],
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

  // the menus wear the bone hand too: a stop leaves the hand, the fight's strike-mark with it
  // (FS-KYPQ9 § Change: The pressed hand, and the hand on the menus, P7)
  it("should leave the bone hand, not the strike-mark nor the browser's cursor, on a stop", () => {
    const { field, systems } = createdField();
    const page = lookGame();
    page.look().base("strike");
    // the fight lets go of the game's focus events as the field stops
    Object.assign(field, { game: { ...page.game, events: new EventEmitter() } });

    systems.shutdown();

    expect(page.now()).toBe("hand");
  });

  // Phaser's stop destroys the field's keys and keeps their captures, the game's (sceneEnd.ts).
  it("should hand back the captures its keys made on a stop", () => {
    const { field, systems } = createdField();
    // the rig stubs bindInput; the real one binds on the stand-in's keyboard
    (FieldScene.prototype as unknown as { bindInput(): void }).bindInput.call(field);
    expect(systems.input.manager?.captures.length).toBeGreaterThan(0);

    systems.shutdown();

    expect(systems.input.manager?.captures).toEqual([]);
  });
});

// The server's map constants, read from its source so the client's sizes cannot drift from them
// unseen again (the Meadows grew to 4000 x 2600 server-side while the client framed 2000 x 1000).
const SERVER_CONSTANTS = await (async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  return readFileSync(join(__dirname, "../../../game-server/game-service/common/constants/game.go"), "utf8");
})();
function serverConstant(name: string): number {
  const match = SERVER_CONSTANTS.match(new RegExp(`const ${name} float64 = (\\d+)`));
  if (!match) throw new Error(`constants.${name} is not in game.go`);
  return Number(match[1]);
}

/** The Barrens' world in varnhold.golden.json (FS-94CK3 §K R60). */
const barrensGolden = varnholdGolden.worlds.find((w) => w.field === "greywold_barrens")!;

describe("FieldScene the fields' sizes, as the server builds them (FS-X2F2H §Change: A sprawling Meadows R63, R64)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["gentle_meadows", "MeadowsMapWidth", "MeadowsMapHeight"],
    ["forlorn_fen", "FenMapWidth", "FenMapHeight"],
    ["wayfarers_road", "WayfarersRoadMapWidth", "WayfarersRoadMapHeight"],
    ["ashmar_sands", "AshmarSandsMapWidth", "AshmarSandsMapHeight"],
    ["greywold_barrens", "GreywoldBarrensMapWidth", "GreywoldBarrensMapHeight"],
  ])("should frame the whole of %s at the server's constants.%s x %s", (id, w, h) => {
    const setBounds = vi.fn();
    const { field, stub } = fieldToCreate<{ cameras: unknown }>();
    field.cameras = { main: new Proxy({}, { get: (_t, key) => (key === "setBounds" ? setBounds : stub) }) };

    field.init({ field: id });
    field.create({ field: id });

    const [width, height] = [serverConstant(w), serverConstant(h)];
    const [x, y, bw, bh] = setBounds.mock.calls[0];
    const margin = projectedBounds(width, height).x - x;
    expect({ x, y, width: bw, height: bh }).toEqual(projectedBounds(width, height, margin));
  });

  it.each<[string, FieldId, { mapSize: { w: number; h: number } }]>([
    ["the Ashmar Sands", "ashmar_sands", ashmarSandsGolden], // FS-RSRDG §A R9, §E R37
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

  it("should frame the 4000 x 2600 Meadows, its west entrance at (40, 1300) and the arrival beside it on the ground", () => {
    const setBounds = vi.fn();
    const { field, stub } = fieldToCreate<{ cameras: unknown; size: { width: number; height: number } }>();
    field.cameras = { main: new Proxy({}, { get: (_t, key) => (key === "setBounds" ? setBounds : stub) }) };

    field.init({ field: "gentle_meadows" });
    field.create({ field: "gentle_meadows" });

    expect(field.size).toEqual({ width: 4000, height: 2600 });
    // the server's meadowsWestGate and meadowsWestArrival: the middle of the west edge
    expect(ROAD_HOME.position).toEqual({ x: 40, y: field.size.height / 2 });
    expect(ARRIVAL).toEqual({ x: 180, y: field.size.height / 2 });
  });
});

describe("FieldScene the dev test room (FS-BDRTJ §Requirements 6; FS-THHST §H R34)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should frame the 1800 x 600 room and yard the server builds, in the Meadows' look", () => {
    const setBounds = vi.fn();
    const { field, stub } = fieldToCreate<{ cameras: unknown; look: unknown }>();
    field.cameras = {
      main: new Proxy(
        {},
        { get: (_target, key) => (key === "setBounds" ? setBounds : stub) },
      ),
    };

    field.init({ field: "dev_test_room" });
    field.create({ field: "dev_test_room" });

    const [x, y, width, height] = setBounds.mock.calls[0];
    const margin = projectedBounds(1800, 600).x - x;
    expect({ x, y, width, height }).toEqual(projectedBounds(1800, 600, margin));
    expect(field.look).toBe(MEADOWS_LOOK);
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

    const [x, y, width, height] = setBounds.mock.calls[1];
    const margin = projectedBounds(900, 600).x - x;
    expect({ x, y, width, height }).toEqual(projectedBounds(900, 600, margin));
    expect(field.views.size).toBe(0);
    const scene = field as unknown as { walls: unknown; fallenView: unknown };
    expect(scene.walls).toEqual([CELLAR_WALL]);
    expect(scene.fallenView).toBeUndefined();

    const standing = { ...fallen, position: { x: 200, y: 300 }, current_health: 50 };
    field.renderState({ world_type: "field", current_player: standing, other_players: [], gates: [DOOR_UP] });
    expect(drawGate).not.toHaveBeenCalled();
    expect(drawPassage.mock.calls).toEqual([[DOOR_UP, "door"]]);
  });

  // FS-X2CMM §I R47; §Change: Owner review 2026-12-06 OR6, OR9: the archer's hound is drawn in a field as in a
  // run, hides with the hut rule and the blackout's mask, and goes with the visit
  it("should draw an archer's hound from the state, mask it in a hut's blackout, and let it go with the visit", () => {
    const { field } = fieldToCreate<Pick<FieldUnderTest, "renderState">>();
    Object.assign(field, { drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const me = { id: "self", entity_id: "me", position: { x: 450, y: 300 }, current_health: 50 };
    const hound = { id: "h1", kind: "hound", x: 500, y: 300, remaining: 30, owner_id: "self", health: 40, max_health: 40, action: "idle" };

    store.getState().setWorld("room-1", "field", "dev_test_room", []);
    field.init({ field: "dev_test_room" });
    field.create({ field: "dev_test_room" });
    field.renderState({ world_type: "field", current_player: me, other_players: [], gates: [ROAD_HOME], book_effects: [hound] });

    const scene = field as unknown as { hounds?: { size: number; placed(): { id: string }[] }; occupants(): Iterable<{ at: unknown }> };
    expect(scene.hounds?.placed().map((h) => h.id)).toEqual(["h1"]);
    expect([...scene.occupants()].length).toBeGreaterThanOrEqual(2);

    (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");
    expect(scene.hounds?.size ?? 0).toBe(0);
  });

  // FS-JMQ16 §H R33, D16: a door where one end is an interior, stairs where both are; neither signed
  it("should draw the room's door down as a door and its road home as a signed road, the cellar's stairs as stairs", () => {
    const STAIRS_DOWN = { entity_id: "stairs-down", destination: "dev_cellar_2", position: { x: 840, y: 300 }, range: 80 };
    const { field } = fieldToCreate<Pick<FieldUnderTest, "renderState">>();
    const drawGate = vi.fn();
    const drawPassage = vi.fn();
    Object.assign(field, { drawGate, drawPassage, drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const me = { id: "self", entity_id: "me", position: { x: 450, y: 300 }, current_health: 50 };

    store.getState().setWorld("room-1", "field", "dev_test_room", []);
    field.init({ field: "dev_test_room" });
    field.create({ field: "dev_test_room" });
    field.renderState({ world_type: "field", current_player: me, other_players: [], gates: [ROAD_HOME, DOOR_DOWN] });
    expect(drawGate.mock.calls).toEqual([[ROAD_HOME, "The road home"]]);
    expect(drawPassage.mock.calls).toEqual([[DOOR_DOWN, "door"]]);

    (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");
    drawGate.mockClear();
    drawPassage.mockClear();
    store.getState().setWorld("cellar-1", "field", "dev_cellar_1", []);
    field.init({ field: "dev_cellar_1" });
    field.create({ field: "dev_cellar_1" });
    field.renderState({ world_type: "field", current_player: me, other_players: [], gates: [DOOR_UP, STAIRS_DOWN] });
    expect(drawGate).not.toHaveBeenCalled();
    expect(drawPassage.mock.calls).toEqual([
      [DOOR_UP, "door"],
      [STAIRS_DOWN, "stairs"],
    ]);
  });

  // FS-JMQ16 §H R34: the tower's dark, and the player's own torch as a run lights its player
  it("should draw a cellar in the interior world's look with a light carried at the player", () => {
    const carry = vi.spyOn(LightMap.prototype, "carry");
    vi.spyOn(LightMap.prototype, "update").mockImplementation(() => {});
    const { field } = fieldToCreate<
      Pick<FieldUnderTest, "renderState"> & {
        look: unknown;
        views: Map<string, { sprite: { x: unknown; y: unknown } }>;
        update(t: number, d: number): void;
      }
    >();
    Object.assign(field, { drawGate: vi.fn(), drawPassage: vi.fn(), drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const me = { id: "self", entity_id: "me", position: { x: 450, y: 300 }, current_health: 50 };

    store.getState().setWorld("cellar-1", "field", "dev_cellar_1", []);
    field.init({ field: "dev_cellar_1" });
    field.create({ field: "dev_cellar_1" });
    field.renderState({ world_type: "field", current_player: me, other_players: [], gates: [DOOR_UP] });
    field.update(16, 16);

    expect(field.look).toBe(INTERIOR_WORLD_LOOK);
    const { sprite } = field.views.get("me")!;
    expect(carry).toHaveBeenLastCalledWith({ x: sprite.x, y: sprite.y });
  });

  // FS-JMQ16 §H R33, Edge States "Interior with no art yet": the run's door and stairs where baked,
  // the reach ringed on the ground where not; never a word over either
  it("should ring a door's and the stairs' reach without their art, and stand the baked door and stairs once there", () => {
    const STAIRS_DOWN = { entity_id: "stairs-down", destination: "dev_cellar_2", position: { x: 840, y: 300 }, range: 80 };
    const { field, stub } = fieldToCreate<Pick<FieldUnderTest, "renderState"> & { add: unknown; art: unknown }>();
    Object.assign(field, { drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const me = { id: "self", entity_id: "me", username: "Wren", position: { x: 450, y: 300 }, current_health: 50 };

    /** The cellar drawn with only `baked` in its art: the rings, props and words it puts down. */
    const drawCellar = (baked: ReadonlySet<string>) => {
      const rings: number[][] = [];
      const props: unknown[] = [];
      const words: string[] = [];
      const ring: unknown = new Proxy(
        {},
        {
          get: (_t, k) =>
            k === "strokeCircle"
              ? (x: number, y: number, r: number) => {
                  rings.push([x, y, r]);
                  return ring;
                }
              : () => ring,
        },
      );
      store.getState().setWorld("cellar-1", "field", "dev_cellar_1", []);
      field.init({ field: "dev_cellar_1" });
      field.create({ field: "dev_cellar_1" });
      field.add = new Proxy(stub as object, {
        get: (target, k, receiver) => {
          if (k === "graphics") return () => ring;
          if (k === "sprite")
            return (_x: number, _y: number, texture: unknown) => {
              props.push(texture);
              return stub;
            };
          if (k === "text")
            return (_x: number, _y: number, content: string) => {
              words.push(content);
              return stub;
            };
          return Reflect.get(target, k, receiver);
        },
      });
      field.art = {
        has: (sheet: string) => baked.has(sheet),
        resolve: (sheet: string) => ({ placeholder: false, texture: sheet, frame: 0, anchor: { x: 0.5, y: 1 } }),
        light: () => undefined,
        sheet: () => undefined,
        animationKey: () => undefined,
      };
      field.renderState({ world_type: "field", current_player: me, other_players: [], gates: [DOOR_UP, STAIRS_DOWN] });
      (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");
      return { rings, props, words };
    };

    // the run's door and stairs sheets; the player's own sprites are drawn alongside
    const PASSAGES = new Set<unknown>(["door_x", "stairs_spiral"]);
    const passages = (props: unknown[]) => props.filter((texture) => PASSAGES.has(texture));

    const bare = drawCellar(new Set());
    expect(bare.rings).toEqual([
      [DOOR_UP.position.x, DOOR_UP.position.y, DOOR_UP.range],
      [STAIRS_DOWN.position.x, STAIRS_DOWN.position.y, STAIRS_DOWN.range],
    ]);
    expect(passages(bare.props)).toEqual([]);
    // the player's own name, and nothing over a door or the stairs
    expect(bare.words).toEqual(["Wren"]);

    const baked = drawCellar(new Set(["door_x", "stairs_spiral"]));
    expect(baked.rings).toEqual([]);
    expect(passages(baked.props)).toEqual(["door_x", "stairs_spiral"]);
    expect(baked.words).toEqual(["Wren"]);
  });

  // FS-94CK3 §J R56: the grand stairs at a castle floor's stair gates by which way each leads, the
  // run's spiral stair standing in until they are baked; F1's door out a lit threshold of grey daylight
  it("should stand the grand stair up and down at a castle floor's stair gates, and spill daylight through the great hall's door", () => {
    const { field, stub } = fieldToCreate<Pick<FieldUnderTest, "renderState"> & { add: unknown; art: unknown }>();
    Object.assign(field, { drawGround: vi.fn(), drawObstacles: vi.fn(), showFieldMap: vi.fn() });
    const me = { id: "self", entity_id: "me", username: "Wren", position: { x: 1200, y: 900 }, current_health: 50 };
    const gate = (destination: string, x: number, y: number) => ({ entity_id: `to-${destination}`, destination, position: { x, y }, range: 80 });
    const lit = vi.spyOn(LightMap.prototype, "add");

    /** The floor drawn with only `baked` in its art: the passage sheets it stands. */
    const drawFloor = (floor: FieldId, gates: ReturnType<typeof gate>[], baked: ReadonlySet<string>) => {
      const props: unknown[] = [];
      store.getState().setWorld(`${floor}-1`, "field", floor, []);
      field.init({ field: floor });
      field.create({ field: floor });
      field.add = new Proxy(stub as object, {
        get: (target, k, receiver) =>
          k === "sprite"
            ? (_x: number, _y: number, texture: unknown) => {
                props.push(texture);
                return stub;
              }
            : Reflect.get(target, k, receiver),
      });
      field.art = {
        has: (sheet: string) => baked.has(sheet),
        resolve: (sheet: string) => ({ placeholder: false, texture: sheet, frame: 0, anchor: { x: 0.5, y: 1 } }),
        light: () => undefined,
        sheet: () => undefined,
        animationKey: () => undefined,
      };
      field.renderState({ world_type: "field", current_player: me, other_players: [], gates });
      (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");
      return props.filter((texture) => typeof texture === "string" && /^(stairs_|door_)/.test(texture));
    };

    const galleries = [gate("varnhold_hall", 2200, 100), gate("varnhold_quarters", 200, 1320)];
    const grand = new Set(["stairs_grand_up", "stairs_grand_down", "stairs_spiral", "door_x"]);
    expect(drawFloor("varnhold_galleries", galleries, grand)).toEqual(["stairs_grand_down", "stairs_grand_up"]);
    expect(drawFloor("varnhold_galleries", galleries, new Set(["stairs_spiral"]))).toEqual(["stairs_spiral", "stairs_spiral"]);

    lit.mockClear();
    expect(drawFloor("varnhold_hall", [gate("greywold_barrens", 1200, 1760), gate("varnhold_galleries", 2200, 100)], grand)).toEqual([
      "door_x",
      "stairs_grand_up",
    ]);
    expect(lit.mock.calls.map(([source]) => source.color)).toContain(BARROW_HEX.silver);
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

  const archerState = {
    world_type: "field",
    current_player: {
      entity_id: "me",
      class: "archer",
      position: ARRIVAL,
      current_health: 80,
      max_health: 100,
      resource: { kind: "stamina", current: 50, max: 100, ability_cost: 25 },
    },
    other_players: [],
    walls: [],
    gates: [ROAD_HOME],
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

  it("should draw the run's Health and stamina bars and the archer's ability bar in a field (FS-Q18Q3 R29)", () => {
    const bars = vi
      .spyOn(ResourceHud.prototype, "show")
      .mockImplementation(() => {});
    const { field } = kitOnStage({ lockedOut: false, aiming: false });

    field.renderState(archerState);

    expect(bars.mock.calls.at(-1)?.[0].map((bar) => bar.label)).toEqual([
      "Health:",
      "Stamina:",
    ]);
    expect(barShownOver(field)?.ability).toEqual({ icon: "shadow_shot", greyed: false, active: false, cost: 25 });
  });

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

    it("should hand the UI scene the roll pip from each state", () => {
      vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
      const { field } = kitOnStage({ lockedOut: false, aiming: false });
      const told: unknown[] = [];
      uiSceneOn(field, "field", { row: false }).bridge.onScreen({ hud: (message) => void told.push(message) });
      field.renderState(archerState);
      expect(told).toContainEqual({ world: "field", kind: "roll", roll: { label: "Space", ready: true, cooldown: null } });
    });
  });

  // FS-Q18Q3 R29: the potion square always greyed in a field, where nothing is drunk
  it("should grey the potion square in a field whatever is worn, and say it is a field (FS-Q18Q3 R28)", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const { field } = kitOnStage({ lockedOut: false, aiming: false });
    field.renderState(archerState);
    expect(barShownOver(field)?.potion).toEqual({ count: 0, greyed: true, field: true });
  });

  it("should hand its bars and its ability bar to the UI scene through the bridge, as plain data, and build neither (FS-TQZ5J § Change: Batch 5, R67, R68; FS-Q18Q3 R40)", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const drawn = vi.spyOn(AbilityBar.prototype, "show");
    const { field } = kitOnStage({ lockedOut: false, aiming: false });
    const told: unknown[] = [];
    uiSceneOn(field, "field", { row: false }).bridge.onScreen({ hud: (message) => void told.push(message) });
    field.renderState(archerState);
    expect(told).toContainEqual({ world: "field", kind: "bar", bar: expect.objectContaining({ ability: expect.objectContaining({ icon: "shadow_shot" }) }) });
    expect(told).toContainEqual({ world: "field", kind: "bars", bars: [expect.objectContaining({ label: "Health:" }), expect.objectContaining({ label: "Stamina:" })] });
    const bar = told.find((m) => (m as { kind: string }).kind === "bar");
    expect(JSON.parse(JSON.stringify(bar))).toEqual(bar);
    expect(told.some((m) => ["ability", "potion"].includes((m as { kind: string }).kind))).toBe(false);
    expect((field as unknown as Record<string, unknown>).resourceHud).toBeUndefined();
    // the UI scene's bar, drawn from it
    expect(drawn).toHaveBeenCalledWith(expect.objectContaining({ tree: { locked: true, ability: "arrow_rain", greyed: true, cost: null } }));
  });

  // FS-Q18Q3 R26, R40: once the tree ability is held, the field's bar message carries the held 3 square
  it("should send the held 3 square once tree_ability_cooldown is on the wire, greyed by cost and cooldown (FS-Q18Q3 R26)", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const { field } = kitOnStage({ lockedOut: false, aiming: false });
    const told: unknown[] = [];
    uiSceneOn(field, "field", { row: false }).bridge.onScreen({ hud: (message) => void told.push(message) });
    const holding = (resource: Record<string, unknown>, remaining = 0) => ({
      ...archerState,
      current_player: {
        ...archerState.current_player,
        passive_ranks: { "archer.t3": 1 },
        tree_ability_cooldown: { remaining, total: 12 },
        resource: { ...archerState.current_player.resource, ...resource },
      },
    });
    const lastTree = () => (told.filter((m) => (m as { kind: string }).kind === "bar").at(-1) as { bar: { tree: unknown } }).bar.tree;
    field.renderState(holding({ tree_ability_cost: 40 }));
    expect(lastTree()).toEqual({ locked: false, ability: "arrow_rain", greyed: false, cost: 40 });
    field.renderState(holding({ current: 30, tree_ability_cost: 40 }));
    expect(lastTree()).toEqual({ locked: false, ability: "arrow_rain", greyed: true, cost: 40 });
    field.renderState(holding({ tree_ability_cost: 40 }, 6));
    expect(lastTree()).toEqual({ locked: false, ability: "arrow_rain", greyed: true, cost: 40 });
  });

  it("should take the bar down while the player lies fallen, as the bars (FS-Q18Q3 R30)", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const { field } = kitOnStage({ lockedOut: false, aiming: false });
    field.renderState(archerState);
    expect(barShownOver(field)).not.toBeNull();
    field.renderState({ ...archerState, current_player: { ...archerState.current_player, current_health: 0 } });
    expect(barShownOver(field)).toBeNull();
  });

  // FS-3EBCA R10, now FS-TQZ5J R7, R15: a press on the corner row is the UI scene's, above the
  // field, and never reaches it, so the field's click path reads no rect of the row
  it("should read no corner row in its click path: the row is the UI scene's (FS-TQZ5J R15)", () => {
    const { field } = kitOnStage({ lockedOut: false });
    const f = field as unknown as { corner: unknown; takesPointer(x: number, y: number, p: boolean): boolean };
    f.corner = { covers: (x: number, y: number) => x > 1000 && y > 650 };
    expect(f.takesPointer(1030, 680, true)).toBe(false);
  });

  it("should grey the right-click square while the ability lockout runs", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const { field } = kitOnStage({ lockedOut: true, aiming: false });

    field.renderState(archerState);

    expect(barShownOver(field)?.ability.greyed).toBe(true);
  });

  // FS-Q18Q3 R23, R40: the hold is the fight's, so the field judges the square again as it starts and ends
  it("should light the right-click square while the archer holds Shadow Shot, told by the fight", () => {
    vi.spyOn(ResourceHud.prototype, "show").mockImplementation(() => {});
    const fight = { lockedOut: false, aiming: false };
    const { field } = kitOnStage(fight);
    field.renderState(archerState);
    expect(barShownOver(field)?.ability.active).toBe(false);
    fight.aiming = true;
    (field as unknown as { showAbilityBar(): void }).showAbilityBar();
    expect(barShownOver(field)?.ability.active).toBe(true);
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

    it("should keep no facing from a state entry, the own echo or another's", () => {
      const { field } = kitOnStage({});
      const me = view(100);
      const them = view(300);
      Object.assign(field, {
        views: new Map([
          ["me", me],
          ["them", them],
        ]),
      });
      const place = (FieldScene.prototype as unknown as { placePlayer: (...a: unknown[]) => void }).placePlayer;
      const entry = (entity_id: string) => ({
        entity_id,
        position: { x: 1, y: 2 },
        direction: { vx: 0, vy: 0, speed: 0 },
        current_health: 100,
        facing: "ne",
      });

      place.call(field, entry("me"), true);
      place.call(field, entry("them"), false);

      expect(Object.keys(me)).not.toContain("wireFacing");
      expect(Object.keys(them)).not.toContain("wireFacing");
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
      ["my own walk", "me", true, 140, []],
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

    it("should stop the body on its first frame with no key held, after a stride the world left sent", () => {
      const { field, body, strideBefore } = visit(false);
      strideBefore();

      field.init({ field: "gentle_meadows", arrival: false });
      field.update(16, 16);

      expect(body()).toEqual({ vx: 0, vy: 0 });
    });

    it("should stop it on a return too, though the visit before ended standing still", () => {
      const { field, body, strideBefore } = visit(false);
      field.update(16, 16);
      field.release("shutdown");
      strideBefore();

      field.init({ field: "gentle_meadows", arrival: false });
      field.update(32, 16);

      expect(body()).toEqual({ vx: 0, vy: 0 });
    });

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
    ["hunter", ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1", "archer_hunter-0", "archer_hunter-1", "archer_hunter-2", "archer_hunter-3", "head_archer_hunter_f_human-0"]],
    [undefined, ["wildlife-0", "wildlife-1", "wildlife-2", "folk-0", "folk-1"]],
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

  it.each([
    // the Meadows' resident drawn as the town's folk (FS-6J5F3 §B R14)
    ["gentle_meadows", ["folk-0", "folk-1", "wildlife-0", "wildlife-1", "wildlife-2"]],
    // and Mother Silt, the Fen's resident, as the town's folk (FS-T1V3G §C R26)
    ["forlorn_fen", ["fen-0", "fen_dead-0", "fen_dead-1", "fodder-0", "fodder-1", "folk-0", "folk-1"]],
    // and its desert kit, taken over from the zone art baked ahead of it (FS-RSRDG §F R39), and its own creatures
    ["ashmar_sands", ["desert-0", "folk-0", "folk-1", "sands-0", "sands-1"]],
    // the fallen's stand-ins, its props, the castle's exterior and the undead knight (FS-94CK3 §J R52, R53, R57),
    // the Gatewarden's fallback as the town's folk and the Road's milestone, one of its lore objects (§I R46–R48)
    [
      "greywold_barrens",
      [
        "barrens_kit-0", "castle_exterior-0", "creatures-0", "creatures-1", "creatures-2", "creatures-3", "creatures-4", "fodder-0", "fodder-1",
        "folk-0", "folk-1", "road-0", "undead_knight-0", "undead_knight-1",
      ],
    ],
    // the castle's dressing and grand stairs and its knight, the keep Sir Corvane too (FS-94CK3 §J R53–R56)
    ["varnhold_hall", ["castle-0", "undead_knight-0", "undead_knight-1"]],
    [
      "varnhold_keep",
      ["castle-0", "knight_lord-0", "knight_lord-1", "knight_lord-2", "knight_lord-3", "knight_lord-4", "undead_knight-0", "undead_knight-1"],
    ],
    // the tomb kit and the mummy, each king's level its king too (FS-RSRDG §E R33, R36, §F R40–R44)
    ["tomb_scribe_priest_1", ["tomb-0", "tomb-1", "tomb_kit-0"]],
    ["tomb_nine_kings_2", ["mummy_king-0", "mummy_king-1", "mummy_king-2", "mummy_king-3", "tomb-0", "tomb-1", "tomb_kit-0"]],
    ["a field the client does not know", ["folk-0", "folk-1", "wildlife-0", "wildlife-1", "wildlife-2"]],
  ])("should queue %s's own group and nothing else, the resident art being loaded", (id, own) => {
    const art = artLoaderStandin({
      manifest: shippedManifest(),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const field = Object.assign(new FieldScene(), art.scene) as unknown as {
      init(data?: { field?: string }): void;
      preload(): void;
    };

    field.init({ field: id });
    field.preload();

    expect(art.queued.sort()).toEqual(own.map(atlasTextureKey));
  });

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

const { ArrivalCard, ARRIVAL_CARD } = await import("@/ui/arrivalCard");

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

  it.each([
    ["gentle_meadows", "Gentle Meadows", "The grass is soft, and the Spire is far."],
    ["forlorn_fen", "The Forlorn Fen", "The fen took the village. Its dead walk the planks."],
    ["dev_test_room", "Dev Test Room", "Nothing here is kept."],
  ])("should put the dark up first thing at create on an arrival into %s, with its card (R11, R19)", (id, title, line) => {
    const { made, words } = createdAs(true, id);

    expect(made[0].kind).toBe("rectangle");
    expect(made[0].args).toEqual([0, 0, viewport.width, viewport.height, palette.inkDeep, 1]);
    expect(made[0].depth).toBe(ARRIVAL_CARD.depth);
    expect(words().slice(0, 2)).toEqual([title, line]);
  });

  it("should put nothing up at create on a return (R5)", () => {
    const { veil, words } = createdAs(false, "forlorn_fen");

    expect(veil).toBeUndefined();
    expect(words()).not.toContain("The Forlorn Fen");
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

  it("should re-cover the view with the dark when the view changes (R16)", () => {
    const relayout = vi.spyOn(ArrivalCard.prototype, "relayout");
    const { field } = createdAs(true);

    field.relayoutHud();

    expect(relayout).toHaveBeenCalled();
  });
});

const { MINIMAP: FIELD_MINIMAP, WorldMinimap } = await import("@/ui/minimap");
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
  const chartedCount = (c: { charted(cx: number, cy: number): boolean; cols: number; rows: number }) => {
    let n = 0;
    for (let cy = 0; cy < c.rows; cy++) for (let cx = 0; cx < c.cols; cx++) if (c.charted(cx, cy)) n++;
    return n;
  };

  beforeEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));
  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    usePartyStore.setState({ party: null });
    gameStoreForLooks.getState().setWorld("hub-1", "hub");
    vi.restoreAllMocks();
  });

  // FS-WDM0X S7: each step the player makes plays the mode switch; one refused, or the map built in
  // the kept mode, plays nothing
  it("should play map_mode_switch on each step by M and by the map mode icon, and nothing as the map is built or M is refused (FS-WDM0X S7)", () => {
    const { field, render, pressM } = forestWithMap();
    const heard = hearOn(field);
    const takes = (x: number, y: number) => (field as unknown as { takesPointer(x: number, y: number, primary: boolean): boolean }).takesPointer(x, y, true);
    render({ x: 2900, y: 1480 });
    expect(heard()).toEqual([]);
    pressM();
    expect(heard()).toEqual(["map_mode_switch"]);
    takes(754, 163);
    expect(heard()).toEqual(["map_mode_switch"]);
    pressM({ repeat: true });
    menuUpOver(field);
    pressM();
    menuUpOver(field, false);
    typeInChat(field);
    pressM();
    expect(heard()).toEqual([]);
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

  // integration of the map mode icon (D5, D6) with FS-G4VMQ § Change C4: while the ESC menu is up
  // the icon, M's, answers nothing (the corner row is the UI scene's, FS-TQZ5J R15)
  it("should step nothing on the icon while the ESC menu is up (FS-G4VMQ § Change C4; D5, D6)", () => {
    const { field, render, map, store } = forestWithMap();
    const takes = (x: number, y: number) => (field as unknown as { takesPointer(x: number, y: number, primary: boolean): boolean }).takesPointer(x, y, true);
    render({ x: 2900, y: 1480 });
    menuUpOver(field);
    expect(takes(862, 109)).toBe(true);
    expect(map()!.mode).toBe("normal");
    expect(store.writes).toEqual([]);
    menuUpOver(field, false);
    expect(takes(862, 109)).toBe(true);
    expect(map()!.mode).toBe("enlarged");
  });

  // FS-56CKV §Change: Map name (owner 2026-11-12: "小地圖右上角顯示目前地圖的名字"): the field's name
  it("should name the field on its minimap, as its arrival card titles it, built with the map and gone with it (FS-56CKV §Change: Map name, E1, E6)", () => {
    const { field, render } = forestWithMap();
    const name = () => (field.minimap as { mapName?: { words: string; shown: boolean } } | undefined)?.mapName;
    expect(name()).toBeUndefined();
    render({ x: 2900, y: 1480 });
    expect(name()?.words).toBe("The Forlorn Fen");
    expect(name()?.shown).toBe(true);
  });

  it("should build the map with the field's first state, at the column's top, the arrival charted at once (§G.35; Edge States)", () => {
    const { render, map, layers } = forestWithMap();
    expect(map()).toBeUndefined();
    render({ x: 2900, y: 1480 });
    expect(map()).toBeInstanceOf(WorldMinimap);
    expect(layers).toHaveLength(5);
    for (const l of layers) expect([l.x, l.y]).toEqual([1070 - FIELD_MINIMAP.width, 10]);
    expect(map()!.redraws).toBe(1);
  });

  // FS-56CKV §Change C1; FS-T3DWX §Change: The top-right HUD fills the button's spot, G1–G3: the map
  // in the very corner in either size, no button's place handed; nothing stands under a field's
  // map (FS-P0HSP §G.36)
  it.each([1080, 1280])(
    "should stand the normal and the enlarged map in the very corner, y 10, on M, with no button's place, at logical width %i (FS-T3DWX G1–G3)",
    (width) => {
      viewport.set({ width, height: 720, renderScale: 1 });
      const { field, render, layers, pressM } = forestWithMap();
      render({ x: 2900, y: 1480 });
      for (const l of layers) expect([l.x, l.y]).toEqual([width - 10 - FIELD_MINIMAP.width, 10]);
      pressM();
      expect([layers[0].x, layers[0].y]).toEqual([width - 10 - 324, 10]);
      expect(field).not.toHaveProperty("fullscreenButton");
    },
  );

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

  it("should redraw at most 4 times a second walking uncharted Forest at full speed, and draw what was left once stopped (§D.28)", () => {
    const { render, map, frame, chart } = forestWithMap();
    let x = 200;
    render({ x, y: 1000 });
    // 3 s at 400 world px a second, a state every 33 ms, a frame every 16 ms
    for (let t = 0; t < 3000; t += 33) {
      x += (400 * 33) / 1000;
      frame(16);
      frame(17);
      render({ x, y: 1000 });
    }
    expect(map()!.redraws).toBeLessThanOrEqual(1 + 3 * 4);
    expect(map()!.redraws).toBeGreaterThan(4);
    const shown = map()!.redraws;
    frame(300);
    frame(300);
    // the last ground charted is drawn, then nothing more while nothing is new
    expect(map()!.redraws).toBeLessThanOrEqual(shown + 1);
    const settled = map()!.redraws;
    frame(1000);
    expect(map()!.redraws).toBe(settled);
    expect(chartedCount(chart())).toBeGreaterThan(0);
  });

  it("should add nothing to the world for charting: its five layers, in the HUD band, and nothing more (§A.2, §D.23)", () => {
    const { render, layers, frame } = forestWithMap();
    for (let i = 0; i < 40; i++) {
      render({ x: 200 + i * 40, y: 1000 });
      frame(300);
    }
    expect(layers).toHaveLength(5);
    for (const l of layers) expect(l.depth).toBe(FIELD_MINIMAP.depth);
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

  // integration of FS-P0HSP §F.33 with FS-G4VMQ § Change C4: a field now has an ESC menu, and
  // while it is up it owns the keys, M with them, as the town's menu does
  it("should not step M while the field's ESC menu is open (§F.33; FS-G4VMQ § Change C4)", () => {
    const { field, render, map, pressM, store } = forestWithMap();
    render({ x: 600, y: 600 });
    menuUpOver(field);
    pressM();
    expect(store.writes).toEqual([]);
    expect(map()!.mode).toBe("normal");
    menuUpOver(field, false);
    pressM();
    expect(store.writes).toEqual(["enlarged"]);
  });

  it("should build the map in the mode this browser kept (§F.32)", () => {
    const { render, map, store } = forestWithMap();
    store.held = "overlay";
    render({ x: 600, y: 600 });
    expect(map()!.mode).toBe("overlay");
    expect(map()!.panel).toBeNull();
  });

  it("should go with the visit", () => {
    const { field, render, layers, map } = forestWithMap();
    render({ x: 600, y: 600 });
    field.release("destroy");
    expect(layers.every((l) => l.destroyed)).toBe(true);
    expect(map()).toBeUndefined();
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

  it("should write at most once every 2 s while new ground is charted, and once more as the scene ends (§D.25)", () => {
    const store = browser();
    const v = visit(store, "char-a");
    let x = 200;
    v.render({ x, y: 1000 });
    // 5 s walking at 400 px a second, a state every 33 ms, a frame every 16 / 17 ms
    for (let t = 0; t < 5000; t += 33) {
      x += (400 * 33) / 1000;
      v.frame(16);
      v.frame(17);
      v.render({ x, y: 1000 });
    }
    expect(store.writes.length).toBeGreaterThanOrEqual(2);
    expect(store.writes.length).toBeLessThanOrEqual(3);
    // standing still: nothing new, nothing written
    const written = store.writes.length;
    v.frame(3000);
    v.frame(3000);
    expect(store.writes.length).toBeLessThanOrEqual(written + 1);
    const settled = store.writes.length;
    v.frame(3000);
    expect(store.writes.length).toBe(settled);
    v.render({ x: 2900, y: 1480 });
    v.field.release("destroy");
    expect(store.writes.length).toBe(settled + 1);
  });

  it("should keep nothing with no active character, and still chart the visit (§D.26)", () => {
    const store = browser();
    const v = visit(store, null);
    v.render({ x: 600, y: 600 });
    expect(v.cellAt({ x: 600, y: 600 })).toBe(true);
    v.field.release("shutdown");
    expect(store.writes).toEqual([]);
  });
});

// FS-JMQ16 §H R35b, §G R30d–R30e (I-JMQ16-7): a field's walls ride its world_entered, never a state;
// the store keeps them, and the field draws its keep-outs from the store, once, with its first state.
// Every arrival restarts the scene after the store has that arrival's walls, so it draws them again.
describe("FieldScene still water over the ground (FS-X2F2H §Change: A sprawling Meadows R86)", () => {
  const POND = { x: 1700, y: 1800, width: 360, height: 220, dressing: "water" as const };

  /** The depths the placeholder floor (no ground art baked) and the water's plane are set to. */
  function planesDrawn() {
    const field = new FieldScene() as unknown as Record<string, unknown> & {
      drawGround(gates: unknown[], walls: unknown[]): void;
      drawStillWater(keepOuts: unknown[], surface: number): void;
    };
    const { made, add } = recordingStage({ records: true });
    Object.assign(field, { add, art: { has: () => false } });
    field.drawGround([ROAD_HOME], []);
    const ground = made.filter((m) => m.depth !== undefined).map((m) => m.depth!);
    field.drawStillWater([POND], 0x203040);
    const water = made.filter((m) => m.depth !== undefined).map((m) => m.depth!).slice(ground.length);
    return { ground, water };
  }

  it("should lay the pond over the placeholder floor, so it shows with no ground art baked", () => {
    const { ground, water } = planesDrawn();
    expect(ground.length).toBeGreaterThan(0);
    expect(water).toHaveLength(1);
    expect(water[0]).toBeGreaterThan(Math.max(...ground));
  });

  it("should lay the pond over the baked ground too, which stands at GROUND_DEPTH", () => {
    const { water } = planesDrawn();
    expect(water[0]).toBeGreaterThan(GROUND_DEPTH);
  });
});

describe("FieldScene keep-outs drawn from the store (FS-JMQ16 §H R35b)", () => {
  const WALLS = [
    { entity_id: "w1", house_id: "w1", position: { x: 400, y: 300 }, width: 120, height: 80 },
    { entity_id: "w2", house_id: "w2", position: { x: 2400, y: 1600 }, width: 60, height: 200 },
  ];
  const rectKey = (x: number, y: number, w: number, h: number) => `${x},${y},${w},${h}`;
  const WALL_KEYS = new Set(WALLS.map((w) => rectKey(w.position.x, w.position.y, w.width, w.height)));
  const any = absorbing();
  const arrive = (walls: typeof WALLS) =>
    useGameStore.getState().setWorld("meadows-1", "field", "gentle_meadows", walls);

  /**
   * A Meadows field started on an arrival with `walls`, its real keep-out drawing, no art baked, each
   * placeholder block recorded. States never carry walls.
   */
  function keepOutsOnStage(walls: typeof WALLS) {
    arrive(walls);
    const { field: staged } = fieldOnStage();
    const field = staged as unknown as FieldUnderTest & Record<string, unknown>;
    const blocks: string[] = [];
    const shapes: unknown = new Proxy(
      {},
      {
        get: (_t, k) =>
          k === "fillRect"
            ? (x: number, y: number, w: number, h: number) => {
                if (WALL_KEYS.has(rectKey(x, y, w, h))) blocks.push(rectKey(x, y, w, h));
                return shapes;
              }
            : () => shapes,
      },
    );
    const start = () => {
      (field as unknown as { init(data: { field: string }): void }).init({ field: "gentle_meadows" });
      Object.assign(field, { minimapStage: { graphics: () => any, canvasImage: () => any } });
    };
    field.add = { ...(field.add as object), container: () => any, graphics: () => shapes };
    Object.assign(field, {
      art: { has: () => false },
      time: { delayedCall: vi.fn(), now: 0 },
      showClassHud: vi.fn(),
      chartStore: () => null,
      minimapStore: () => null,
      drawObstacles: (FieldScene.prototype as unknown as { drawObstacles: (...a: unknown[]) => void }).drawObstacles,
    });
    start();
    const render = () =>
      field.renderState({
        world_type: "field",
        current_player: { id: "self", entity_id: "me", position: ARRIVAL },
        other_players: [],
        gates: [ROAD_HOME],
      });
    const mapWalls = () => (field.mapField as { walls: readonly unknown[] }).walls;
    /** The scene shut down and started again for the same field, as on any `world_entered`. */
    const arriveAgain = (again: typeof WALLS) => {
      field.release("shutdown");
      arrive(again);
      start();
    };
    return { blocks, render, mapWalls, arriveAgain };
  }

  afterEach(() => {
    useGameStore.getState().setWorld("hub-1", "hub");
    vi.restoreAllMocks();
  });

  it("should draw the arrival's walls once with the first state, though no state carries them, and map the same walls", () => {
    const { blocks, render, mapWalls } = keepOutsOnStage(WALLS);
    render();
    render();
    render();

    expect(blocks).toHaveLength(WALLS.length);
    expect(new Set(blocks)).toEqual(WALL_KEYS);
    expect(mapWalls()).toEqual(WALLS);
  });

  it("should draw no keep-outs for a field with no walls", () => {
    const { blocks, render, mapWalls } = keepOutsOnStage([]);
    render();
    expect(blocks).toEqual([]);
    expect(mapWalls()).toEqual([]);
  });

  it("should draw the walls again after a re-arrival", () => {
    const { blocks, render, arriveAgain } = keepOutsOnStage(WALLS);
    render();
    arriveAgain(WALLS);
    render();
    render();
    expect(blocks).toHaveLength(2 * WALLS.length);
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
    expect(labels).toContain("Change character  [1]");
    expect(labels).toContain("Back  [Esc]");
    key("ESC");
    expect(menuOver(field)).toBeUndefined();
  });

  // the party panel is drawn over the gear overlay, so it goes first (FS-R82NV § Change C2, C8)
  it("should close the party panel, then the gear overlay, before the menu opens (C1)", () => {
    const { field, key, state } = menuedField();
    state.gear = true;
    state.party = true;
    key("ESC");
    expect(state.party).toBe(false);
    expect(state.gear).toBe(true);
    expect(menuOver(field)).toBeUndefined();
    key("ESC");
    expect(state.gear).toBe(false);
    expect(menuOver(field)).toBeUndefined();
    key("ESC");
    expect(menuOver(field)).toBeDefined();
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

  it("should stay in the field and say why when the server refuses the leave (C3)", () => {
    const { field, key, send, labels } = menuedField();
    const onError = vi.mocked(socketManager.onError);
    key("ESC");
    key("ENTER");
    const refused = onError.mock.calls.find(([a]) => a === ActionType.LeaveHub)?.[1];
    refused?.({ action: ActionType.LeaveHub, error: "x", message: "You are not in the hub." });
    expect(field.scene.start).not.toHaveBeenCalled();
    expect(labels).toContain("You are not in the hub.");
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

  it("should offer Change character, Options and Back, Options on [2] (C1)", () => {
    const { key, words, find } = optionedField();
    key("ESC");
    expect(words()).toEqual(expect.arrayContaining(["Change character  [1]", "Options  [2]", "Back  [Esc]"]));
    expect(find("menu-leave")).toBeUndefined();
  });

  it.each(["number", "click"] as const)("should close the menu and open the shared panel in its slot on Options (a %s) (C3)", (how) => {
    const { field, key, find, words, panelOpen, menuOpen } = optionedField();
    key("ESC");
    if (how === "number") key("TWO");
    else find("menu-options")!.handlers.pointerup();

    expect(menuOpen()).toBe(false);
    expect(panelOpen()).toBe(true);
    expect(menuOver(field)).toBeDefined();
    expect(words()).toEqual(expect.arrayContaining(["OPTIONS", "Music", "Back  [Esc]"]));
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

  it("should read the stored level each time the panel opens, the on/off row's off as 0 (C15)", () => {
    const { key, kept } = optionedField("off");
    key("ESC");
    key("TWO");
    key("RIGHT");
    expect(kept.get("barrowspire_music")).toBe("1");

    kept.set("barrowspire_music", "5");
    key("ESC");
    key("TWO");
    key("LEFT");
    expect(kept.get("barrowspire_music")).toBe("4");
  });

  it("should set the level on a click of a step", () => {
    const { key, find, kept } = optionedField();
    key("ESC");
    key("TWO");
    find("options-music-step-2")!.handlers.pointerup();
    expect(kept.get("barrowspire_music")).toBe("2");
  });

  it("should hand the panel the fullscreen the page lent its game, so OPTIONS has the Fullscreen row (FS-T3DWX R11, R12)", async () => {
    const { lendFullscreen } = await import("@/ui/gameFullscreen");
    const { field, key, find, words } = optionedField();
    const held = new Map<string, unknown>();
    const registry = { get: (k: string) => held.get(k), set: (k: string, v: unknown) => void held.set(k, v) };
    const fullscreen = { active: () => false, toggle: vi.fn(), watch: () => () => {} };
    lendFullscreen(registry, fullscreen);
    Object.assign(field, { registry });
    key("ESC");
    key("TWO");

    expect(words()).toEqual(expect.arrayContaining(["Music", "Sound effects", "Fullscreen", "Off", "On"]));
    find("options-fullscreen")!.handlers.pointerup();
    expect(fullscreen.toggle).toHaveBeenCalledTimes(1);
  });

  it("should do nothing on → or ← with only the menu open, or nothing open", () => {
    const { key, kept } = optionedField();
    key("RIGHT");
    key("ESC");
    key("LEFT");
    expect(kept.get("barrowspire_music")).toBeUndefined();
  });

  it("should answer no Enter or number while the panel is open (C6)", () => {
    const { key, send, kept, panelOpen } = optionedField();
    key("ESC");
    key("TWO");
    for (const k of ["ENTER", "ONE", "TWO", "THREE"]) key(k);
    expect(send.mock.calls.filter(([a]) => a === ActionType.LeaveHub)).toEqual([]);
    expect(kept.get("barrowspire_music")).toBeUndefined();
    expect(panelOpen()).toBe(true);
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

  it("should close the panel and open nothing on the corner's Menu icon (C7)", () => {
    const { field, key, panelOpen, menuOpen } = optionedField();
    key("ESC");
    key("TWO");
    uiSceneOn(field, "field").menu.pressMenu();
    expect(menuOver(field)).toBeUndefined();
    expect(panelOpen()).toBe(false);
    expect(menuOpen()).toBe(false);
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

  it("should centre the open panel again when the view changes (C8, FS-ZAJMH R13)", () => {
    const { field, key, find } = optionedField();
    key("ESC");
    key("TWO");
    const before = find("options-music-up")!.x;
    // the UI scene's relayout, its menu slot's panel with it (FS-TQZ5J R6)
    viewport.set({ width: 1280, height: 720, renderScale: 1 });
    uiSceneOn(field, "field").menu.relayout();
    expect(find("options-music-up")!.x).not.toBe(before);
    viewport.set({ width: 1080, height: 720, renderScale: 1 });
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
    ["the inventory", { inventory: true, character: false }],
    ["the character panel", { inventory: false, character: true }],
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

  it("should still refuse T and the Party icon while the ESC menu is open", () => {
    const { field, gear, party, pressIcon } = partyInField();
    gear.inventory = true;
    menuUpOver(field);
    party.pressT();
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

  it("should answer no corner icon but Menu while the menu is open (R18)", () => {
    const { field, pressIcon, key, open } = fieldWindows();
    key("ESC");
    const menu = menuOver(field);
    for (const icon of ["inventory", "character", "party"] as const) pressIcon(icon);
    expect(menuOver(field)).toBe(menu);
    expect(open()).toEqual(NONE);
  });

  // owner 2026-11-12: "menu無法再按一次icon關閉"
  it("should close the menu on the Menu icon, as its × and Back do, and open it again on the next press (R6, R18)", () => {
    const { field, pressIcon, key, open } = fieldWindows();
    key("ESC");
    pressIcon("menu");
    expect(menuOver(field)).toBeUndefined();
    expect(open()).toEqual(NONE);
    pressIcon("menu");
    expect(menuOver(field)).toBeDefined();
  });

  it("should take the whole view with the menu's blocker but the Menu icon's plate, the row and the menu one scene (R18; FS-TQZ5J R16)", () => {
    const { key, zones } = fieldWindows();
    key("ESC");
    const blocker = zones.filter((z) => z.name === "menu-blocker").at(-1)!;
    const test = (blocker.interactive ?? []).find((a) => typeof a === "function") as
      | ((area: unknown, x: number, y: number, object: unknown) => boolean)
      | undefined;
    expect(test, "the blocker's own hit test").toBeTypeOf("function");
    const takes = (x: number, y: number) => test!({}, x, y, blocker);
      const plate = hudCorner.cornerIconFrame("menu", viewport);
    const bag = hudCorner.cornerIconFrame("inventory", viewport);
    // the whole view but the Menu plate, which it leaves to the icon under it in the same scene, so a
    // press there closes the menu (FS-3EBCA R18, as when both were the field's)
    expect(takes(plate.x + plate.width / 2, plate.y + plate.height / 2)).toBe(false);
    expect(takes(plate.x - 4, plate.y + plate.height / 2)).toBe(true);
    expect(takes(bag.x + bag.width / 2, bag.y + bag.height / 2)).toBe(true);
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

  it("should play settings_open alone as the Menu icon opens the menu over the open inventory", () => {
    const f = field();
    f.key("I");
    f.heard();
    f.pressIcon("menu");
    expect(f.heard()).toEqual(["settings_open"]);
  });

  it.each<[string, (f: Field) => void, string, string]>([
    ["I", (f) => f.key("I"), "inventory_open", "inventory_close"],
    ["B", (f) => f.key("B"), "inventory_open", "inventory_close"],
    ["the Inventory icon", (f) => f.pressIcon("inventory"), "inventory_open", "inventory_close"],
    ["C", (f) => f.key("C"), "character_open", "character_close"],
    ["the Character icon", (f) => f.pressIcon("character"), "character_open", "character_close"],
    ["T", (f) => f.party.pressT(), "party_open", "party_close"],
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

    it("should play menu_click alone as Options opens OPTIONS in the menu's place (§ Change M6)", () => {
      const f = field();
      f.key("ESC");
      f.heard();
      f.key("TWO");
      expect(f.find("options-back")).toBeDefined();
      expect(f.heard()).toEqual(["menu_click"]);
    });

    it.each<[string, (f: Field) => void]>([
      ["Back", (f) => f.find("options-back")!.handlers.pointerup()],
      ["Esc", (f) => f.key("ESC")],
      ["the ×", (f) => f.find("options-close")!.handlers.pointerup()],
    ])("should play menu_back alone as OPTIONS' %s goes back to the menu (§ Change M7)", (_input, input) => {
      const f = inOptions();
      f.heard();
      input(f);
      expect(f.find("menu-change")).toBeDefined();
      expect(f.heard()).toEqual(["menu_back"]);
    });

    it("should play settings_close as the Menu icon closes the whole menu from OPTIONS", () => {
      const f = inOptions();
      f.heard();
      f.pressIcon("menu");
      expect(menuOver(f.field)).toBeUndefined();
      expect(f.heard()).toEqual(["settings_close"]);
    });

    it.each<[string, (f: Field) => void]>([
      ["Back", (f) => f.find("menu-back")!.handlers.pointerup()],
      ["Esc", (f) => f.key("ESC")],
      ["the ×", (f) => f.find("menu-close")!.handlers.pointerup()],
    ])("should play settings_close as the menu's %s closes it", (_input, input) => {
      const f = field();
      f.key("ESC");
      f.heard();
      input(f);
      expect(menuOver(f.field)).toBeUndefined();
      expect(f.heard()).toEqual(["settings_close"]);
    });

    it("should play menu_click on Change character, which only sends (§ Change M6)", () => {
      const f = field();
      f.key("ESC");
      f.heard();
      f.key("ONE");
      expect(f.send).toHaveBeenCalledWith(ActionType.LeaveHub, {});
      expect(menuOver(f.field)).toBeDefined();
      expect(f.heard()).toEqual(["menu_click"]);
    });
  });

  it.each<[string, (f: Field) => void]>([
    ["I", (f) => f.key("I")],
    ["C", (f) => f.key("C")],
    ["Q", (f) => f.key("Q")],
    ["T", (f) => f.party.pressT()],
  ])("should play nothing on %s refused while the menu is open (S6)", (_press, refused) => {
    const f = field();
    f.key("ESC");
    f.heard();
    refused(f);
    expect(f.heard()).toEqual([]);
  });

  it.each<[string, (f: Field) => void]>([
    ["the Party icon", (f) => f.pressIcon("party")],
    ["the Inventory icon", (f) => f.pressIcon("inventory")],
  ])("should play menu_error on %s refused while the menu is open (§ Change M10)", (_press, refused) => {
    const f = field();
    f.key("ESC");
    f.heard();
    refused(f);
    expect(f.heard()).toEqual(["menu_error"]);
  });

  it("should play menu_error on the greyed envelope (§ Change M10)", () => {
    const f = field();
    f.pressIcon("mail");
    expect(f.heard()).toEqual(["menu_error"]);
  });

  it.each<[string, (f: Field) => void]>([
    ["the inventory, the character panel and the party panel", (f) => (f.key("I"), f.key("C"), f.party.pressT())],
    ["the menu", (f) => f.key("ESC")],
    ["OPTIONS", (f) => (f.key("ESC"), f.key("TWO"))],
  ])("should play nothing as the field is left with %s open (S4)", (_open, open) => {
    const f = field();
    open(f);
    f.heard();
    // the field stops: its leaving takes the UI scene's menu down (FS-TQZ5J R20), its release the rest
    (f.field as unknown as { events: { emit(event: string): void } }).events.emit("shutdown");
    f.field.release("shutdown");
    expect(menuOver(f.field)).toBeUndefined();
    expect(f.heard()).toEqual([]);
  });

  it("should play nothing as a party panel carried open from the last world appears, and party_close as it is closed here", () => {
    const f = field();
    (f.party.panel as unknown as { deps: { store: { getState(): { togglePanel(): void } } } }).deps.store
      .getState()
      .togglePanel();
    expect(f.party.panel.isOpen()).toBe(true);
    expect(f.heard()).toEqual([]);
    f.party.pressT();
    expect(f.heard()).toEqual(["party_close"]);
  });

});

// FS-TQZ5J § Change: Phase 2: the party (I-TQZ5J-10): the invite prompts are the UI scene's; the field
// reports what they read of it: never hidden, stacked above its chat window (FS-NCC9J R24; R38)
describe("FieldScene what the party's popups read of it (FS-TQZ5J § Change: Phase 2: the party, R38)", () => {
  it("should never hide them, nor turn the UI scene's chat away (FS-TQZ5J § Change: Batch 6, R126, R132)", () => {
    const field = new FieldScene() as unknown as { worldSide(): import("@/ui/uiBridge").WorldSide };
    const side = field.worldSide();

    expect(side.blockers().popups ?? false).toBe(false);
    expect(side.blockers().party ?? false).toBe(false);
    expect(side.blockers().chat ?? false).toBe(false);
  });

  // batch 6 review (LOW): the world says, in its report, that its invites stack above the chat window
  it("should report its invites stacked above the UI scene's chat window (FS-TQZ5J § Change: Batch 6, R132)", () => {
    const field = new FieldScene() as unknown as { worldSide(): import("@/ui/uiBridge").WorldSide };
    expect(field.worldSide().invitesAboveChat).toBe(true);
  });

});

const { ProgressHud } = await import("@/ui/ProgressHud");

// FS-77DVN §C.13, §C.14, §A.4 (I-77DVN-1): a field shows the player's own XP bar, as the hub does.
describe("FieldScene the XP bar along the bottom (FS-77DVN §C.13, §C.14, §A.4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const levelled = (player: Record<string, unknown> = {}) => ({
    world_type: "field",
    current_player: {
      entity_id: "me",
      position: ARRIVAL,
      current_health: 100,
      level: 5,
      experience: 450,
      level_floor: 400,
      next_level_at: 600,
      ...player,
    },
    other_players: [{ entity_id: "them", position: ARRIVAL, level: 9, experience: 1, level_floor: 0, next_level_at: 9 }],
    walls: [],
    gates: [ROAD_HOME],
  });

  it("should mount the bar from current_player, the player's own progress", () => {
    const show = vi.spyOn(ProgressHud.prototype, "show");
    const { field } = fieldOnStage();

    field.renderState(levelled());

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith({ level: 5, experience: 450, level_floor: 400, next_level_at: 600 });
  });

  it("should draw no bar for a state that carries no level", () => {
    const show = vi.spyOn(ProgressHud.prototype, "show");
    const { field } = fieldOnStage();

    field.renderState(levelled({ level: undefined }));

    expect(show).not.toHaveBeenCalled();
  });

  it("should keep the bar up while the player has fallen", () => {
    const show = vi.spyOn(ProgressHud.prototype, "show");
    const { field } = fieldOnStage();
    Object.assign(field, { showFallen: vi.fn(), drainFallen: vi.fn() });

    field.renderState(levelled());
    field.renderState(levelled({ current_health: 0 }));

    expect(show).toHaveBeenCalledTimes(2);
  });

  // the bar is the UI scene's (FS-TQZ5J § Change: Batch 5; merge with main, 2026-11-14): its HUD slot
  // places it again on a new view, and takes it down as the field leaves
  it("should place the bar again when the view changes", () => {
    const relayout = vi.spyOn(ProgressHud.prototype, "relayout");
    const { field } = fieldOnStage();
    field.renderState(levelled());

    hudOver(field, "field").relayout();

    expect(relayout).toHaveBeenCalledTimes(1);
  });

  it("should let the bar go with the field, and keep none of its own", () => {
    const destroy = vi.spyOn(ProgressHud.prototype, "destroy");
    const { field } = fieldOnStage();
    field.renderState(levelled());
    expect((field as unknown as { progressHud?: unknown }).progressHud).toBeUndefined();

    (field as unknown as { events: { emit(e: string): void } }).events.emit("shutdown");

    expect(destroy).toHaveBeenCalledTimes(1);
  });
});

// FS-E1ZDG §K.41: a second, smaller line under every player's name with their title, own and others'
describe("FieldScene the nameplates' title line (FS-E1ZDG §K.41)", () => {
  it("should draw the title under the name of a player who holds a spec, and none for one who does not", async () => {
    const { ArtLibrary } = await import("@/render/art/library");
    const field = new FieldScene() as unknown as FieldUnderTest & { art: unknown };
    const texts: string[] = [];
    // any call answers anything, an index (a layered figure's head put over its body) reading as 0
    const any: unknown = new Proxy(() => any, {
      get: (_, prop) => (prop === Symbol.toPrimitive ? () => 0 : any),
      apply: () => any,
    });
    field.add = new Proxy(
      {},
      {
        get: (_, kind) => (_x: number, _y: number, content: string) => {
          if (kind === "text") texts.push(content);
          return any;
        },
      },
    );
    field.art = ArtLibrary.empty({ warn: () => {} });
    field.views = new Map();
    const place = (FieldScene.prototype as unknown as { placePlayer: (...a: unknown[]) => void }).placePlayer;
    const entry = (entity_id: string, extra: Record<string, unknown> = {}) => ({
      entity_id,
      username: entity_id,
      class: "mage",
      position: { x: 1, y: 2 },
      direction: { vx: 0, vy: 0, speed: 0 },
      current_health: 100,
      ...extra,
    });

    place.call(field, entry("Ignis", { specialization: "pyromancer" }), true);
    place.call(field, entry("Wren"), false);

    expect(texts).toEqual(["Ignis", "Pyromancer", "Wren"]);
  });
});

// FS-1J1CB §E R35: a field's bodies carry their auras, stopped from the fall to the rising.
describe("FieldScene auras (FS-1J1CB R35)", () => {
  const view = (fallen: boolean, pos: { x: number; y: number }, visible = true) => ({
    sprite: { visible, getByName: () => null },
    pos,
    target: { ...pos },
    facing: "se",
    fallen,
    anim: { baked: true, crown: 72 },
    title: { show: vi.fn() },
  });

  it("should follow a standing body at its feet and none fallen, then again once it rises", () => {
    const field = new FieldScene() as unknown as {
      auras: { follow: ReturnType<typeof vi.fn> };
      views: Map<string, ReturnType<typeof view>>;
      followAuras(time: number): void;
    };
    field.auras = { follow: vi.fn() };
    const down = view(true, { x: 3, y: 4 });
    field.views = new Map([
      ["up", view(false, { x: 1, y: 2 })],
      ["down", down],
    ]);

    field.followAuras(100);
    down.fallen = false;
    field.followAuras(116);

    expect(field.auras.follow.mock.calls).toEqual([
      ["up", { x: 1, y: 2 }, 72, 100],
      ["down", null, 72, 100],
      ["up", { x: 1, y: 2 }, 72, 116],
      ["down", { x: 3, y: 4 }, 72, 116],
    ]);
  });

  it("should give a body its aura from each state", () => {
    const field = new FieldScene() as unknown as {
      auras: { see: ReturnType<typeof vi.fn> };
      views: Map<string, unknown>;
      placePlayer(player: unknown, isSelf: boolean): void;
    };
    field.auras = { see: vi.fn() };
    field.views = new Map<string, unknown>([["r", view(false, { x: 0, y: 0 })]]);
    const player = {
      entity_id: "r",
      class: "archer",
      specialization: "shadow_ranger",
      position: { x: 5, y: 5 },
      current_health: 50,
    };

    field.placePlayer(player, false);

    expect(field.auras.see).toHaveBeenCalledWith("r", player);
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

  it("should cover the frame while the arrival card holds the top centre", () => {
    const { field, covers, tick } = framedField();
    Object.assign(field, { arrivalCard: { up: true, relayout: vi.fn() } });
    tick();
    expect(covers.at(-1)).toBe(true);
  });
});

const { readFileSync: readManifest } = await import("node:fs");
const { ArtLibrary: HutArtLibrary } = await import("@/render/art/library");
const renderWorld = await import("@/render/world");
const renderIso = await import("@/render/iso");
const { hutGround, planHutStilts } = await import("@/render/world/hutKit");
const { FEN_LOOK } = await import("@/render/world/fieldLook");
const { FEN_DRESSING } = await import("@/render/world/fenDressing");
const { SANDS_LOOK } = await import("@/render/world/fieldLook");
const { SANDS_DRESSING, UNDERFOOT_DEPTH } = await import("@/render/world/sandsDressing");
const { TOMB_LOOKS } = await import("@/render/world/fieldLook");
const { TOMB_DRESSING } = await import("@/render/world/tombDressing");
const { TOMB_WALLS } = await import("@/render/world/walls");
const { LevelLights, TOMB_FIXED_LIGHT_CAP } = await import("@/render/world/floorLights");
const { HALO_DEPTH } = await import("@/render/lighting");
const { BARROW_HEX } = await import("@/utils/theme");
const { TIMBER_PLACEHOLDER } = await import("./townBuildings");
const { fieldResidentsOnScene } = await import("./fieldResidentViews");
type HutMade = import("./recordingStage.standin").Made;

// FS-6J5F3 §C R19–R24 (I-6J5F3-3): a hut is the town's building placed in a field, drawn and seen as
// the town's are; the field's keep-out dressing keeps off its ground
describe("FieldScene huts (FS-6J5F3 §C R19–R24)", () => {
  const quiet = { warn: () => {} };
  const BAKED = new HutArtLibrary(JSON.parse(readManifest(new URL("../../public/art/manifest.json", import.meta.url), "utf8")), quiet);
  const BARE = HutArtLibrary.empty(quiet);
  const { WALL_HEIGHT } = renderIso;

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
  ];
  /** A furnishing standing in it: a wall of its house off its outline, drawn as furniture (FS-B0H2D R19). */
  const FURNISHING = wall("f", 300, 80, 40, 40);
  /** A keep-out (a house id of its own) standing on the ground before the hut's door, whose dressing would stand there too. */
  const ROCK = wall("rock", 230, 300, 80, 80, "rock");
  /** A second keep-out south of it, a trail's width off, so a forest strews its verges between them. */
  const ROCK2 = wall("rock2", 290, 560, 120, 200, "rock2");
  const IN_HUT = { x: 260, y: 160 };
  const OUTSIDE = { x: 700, y: 700 };
  const GROUND = hutGround(HUT);
  const onHutGround = (at: { x: number; y: number }) =>
    GROUND.some((r) => at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height);

  interface HutField {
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

  it("should draw a house id on several walls as a building through the town's building pieces, its walls only, in the town's dark timber, and leave a house id of one wall a keep-out", () => {
    hutOnStage(BARE, [...HUT, FURNISHING, ROCK]);
    const calls = vi.mocked(renderWorld.addBuildings).mock.calls;
    const drawn = calls.flatMap((call) => call[2] as readonly { entity_id: string }[]);
    expect(drawn.map((w) => w.entity_id).sort()).toEqual(HUT.map((w) => w.entity_id).sort());
    // the town's door in its door gap, and its pre-art dark timber block, never the stone one
    for (const call of calls) expect(call[4]).toMatchObject({ doors: renderWorld.doorGaps, style: TIMBER_PLACEHOLDER });
  });

  it("should stand a hut's furnishing as furniture, a low block without art, shown only under its lifted roof", () => {
    const { standAt } = hutOnStage(BARE, [...HUT, FURNISHING, ROCK]);
    const { calls, results } = vi.mocked(renderIso.addUprightBlock).mock;
    const onRect = calls.flatMap(([, x, y, w, h], i) => (x === 300 && y === 80 && w === 40 && h === 40 ? [i] : []));
    expect(onRect).toHaveLength(1);
    expect(calls[onRect[0]][6]).toBeLessThan(WALL_HEIGHT);
    const parts = results[onRect[0]].value as HutMade[];
    standAt(IN_HUT);
    expect(parts.every((p) => p.visible)).toBe(true);
    standAt(OUTSIDE);
    expect(parts.some((p) => p.visible)).toBe(false);
  });

  it("should paint the hut's floor and lay its walls' shadows on the field's ground, as the town's are", () => {
    const { ground } = hutOnStage(BAKED);
    expect(ground.paint).toHaveBeenCalledWith([expect.objectContaining({ id: "hut", x: 140, y: 40, width: 240, height: 240 })]);
    expect(ground.shade).toHaveBeenCalledTimes(1);
    expect((ground.shade.mock.calls[0][0] as { shapes: unknown[] }).shapes.length).toBeGreaterThan(0);
  });

  it.each([
    ["open country's rocks and clusters", MEADOWS_LOOK],
    ["the Fen's dead stands, landmarks and verges", FEN_LOOK],
  ])("should stand none of %s on a hut's footprint under its eave or the ground before its door", (_name, look) => {
    const { dressed } = hutOnStage(BAKED, [...HUT, ROCK, ROCK2], look);
    const verges = vi.mocked(renderWorld.addDressing).mock.calls.flatMap(([, , pieces]) => pieces.map((p) => ({ sheet: p.sheet, at: p.at })));
    const pieces = [...dressed, ...verges];
    // the keep-out is dressed, all but where the hut keeps its ground
    expect(dressed.length).toBeGreaterThan(0);
    expect(pieces.filter((p) => onHutGround(p.at))).toEqual([]);
  });

  it("should hide the field's verges and keep-out dressing by footprint while the player is in a hut, as the town hides its street", () => {
    const { standAt } = hutOnStage(BAKED, [...HUT, ROCK, ROCK2], FEN_LOOK);
    const verges = vi.mocked(renderWorld.addDressing).mock.results.flatMap((r) => (r.value as { sprites: HutMade[] }).sprites);
    expect(verges.length).toBeGreaterThan(0);
    standAt(IN_HUT);
    expect(verges.filter((s) => s.visible)).toEqual([]);
    standAt(OUTSIDE);
    expect(verges.every((s) => s.visible)).toBe(true);
  });

  /**
   * Mother Silt's hut as fen_map.go lays it: 240 × 240 at (1160, 2160), walls 20 thick, its 80-wide
   * door gap centred in its east face; and the bog pools round it, 10 px off its west and north faces.
   */
  const FEN_HUT = [
    wall("fn", 1160, 2160, 240, 20, "silt"),
    wall("fw", 1160, 2160, 20, 240, "silt"),
    wall("fs", 1160, 2380, 240, 20, "silt"),
    wall("fe1", 1380, 2160, 20, 80, "silt"),
    wall("fe2", 1380, 2320, 20, 80, "silt"),
  ];
  const pool = (id: string, x: number, y: number, width: number, height: number) => ({ ...wall(id, x, y, width, height, id), dressing: "water" });
  const FEN_WATER = [pool("p1", 680, 1950, 640, 200), pool("p2", 1320, 1950, 120, 200), pool("p3", 680, 2150, 470, 300), pool("p4", 850, 2450, 300, 150)];
  const IN_SILT = { x: 1280, y: 2280 };
  const inSilt = (at: { x: number; y: number }) => at.x > 1160 && at.x < 1400 && at.y > 2160 && at.y < 2400;

  // FS-T1V3G §C R26 (I-T1V3G-7)
  it("should furnish the Fen's hut with its own kit, its hearth's brazier lit, halo and all, only while the player stands inside", () => {
    const { standAt, lights } = hutOnStage(BAKED, [...FEN_HUT, ...FEN_WATER], MEADOWS_LOOK, "forlorn_fen");
    const { calls, results } = vi.mocked(renderWorld.addProp).mock;
    const inside = calls.flatMap(([, , sheet, at], i) => (inSilt(at) ? [{ sheet, i }] : []));
    expect(inside.map((p) => p.sheet).sort()).toEqual(["barrel", "brazier", "shelf", "stool"]);
    const brazier = (results[inside.find((p) => p.sheet === "brazier")!.i].value as { light?: Lit["source"] }).light;
    const lit = lights.find((l) => l.source === brazier);
    expect(lit, "the brazier's flame is on the light map").toBeDefined();

    standAt(IN_SILT);
    expect(lit!.source.intensity).toBeGreaterThan(0);
    expect(lit!.haloWhen?.()).toBe(true);
    standAt(OUTSIDE);
    expect(lit!.source.intensity).toBe(0);
    expect(lit!.haloWhen?.()).toBe(false);
  });

  /** The world planes drawn over the bog water's (GROUND_DEPTH + 0.5) and under everything standing: a stilt deck's. */
  const decksOn = (stage: ReturnType<typeof recordingStage>) =>
    stage.made.filter((m) => m.kind === "container" && m.depth !== undefined && m.depth > GROUND_DEPTH + 0.5 && m.depth < GROUND_DEPTH + 1);

  it("should raise the Fen's hut on a plank platform with its posts at its water edges, drawn over the water and shown from outside, the keep-outs' dressing off its deck", () => {
    const { stage, dressed, standAt } = hutOnStage(BAKED, [...FEN_HUT, ...FEN_WATER], MEADOWS_LOOK, "forlorn_fen");
    const [stilts] = planHutStilts("forlorn_fen", [...FEN_HUT, ...FEN_WATER] as never);

    const decks = decksOn(stage);
    expect(decks).toHaveLength(1);
    standAt(OUTSIDE);
    expect(decks[0].visible).toBe(true);
    const onDeck = (at: { x: number; y: number }) => stilts.deck.some((r) => at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height);
    expect(dressed.filter((p) => onDeck(p.at))).toEqual([]);
  });

  // FS-T1V3G §C R20, R22–R25 (I-T1V3G-4): the Fen's keep-outs by kind and its golden's landmarks on the scene
  it("should dress the Fen's water with reeds and no wall, its ruin with chapel walls, its other keep-outs with dead and drowned trees, and light a wisp on every golden point", () => {
    const RUIN = { ...wall("r1", 300, 1200, 300, 30, "r1"), dressing: "ruin" };
    const DEAD = wall("d1", 3000, 2600, 400, 240, "d1");
    const { dressed, lights } = hutOnStage(BAKED, [...FEN_WATER, RUIN, DEAD], FEN_LOOK, "forlorn_fen");
    const within = (at: { x: number; y: number }, w: { position: { x: number; y: number }; width: number; height: number }) =>
      at.x >= w.position.x && at.x <= w.position.x + w.width && at.y >= w.position.y && at.y <= w.position.y + w.height;
    const on = (w: (typeof FEN_WATER)[number] | typeof RUIN | typeof DEAD) => new Set(dressed.filter((p) => within(p.at, w)).map((p) => p.sheet));

    expect(on(FEN_WATER[0])).toEqual(new Set(["reeds"]));
    expect([...on(RUIN)].some((sheet) => sheet.startsWith("chapel_wall_"))).toBe(true);
    expect([...on(RUIN)].every((sheet) => sheet.startsWith("chapel_wall_") || sheet === "rubble")).toBe(true);
    expect([...on(DEAD)].length).toBeGreaterThan(0);
    expect([...on(DEAD)].every((sheet) => ["tree_drowned", "tree_dead", "tree_dead_snag"].includes(sheet))).toBe(true);

    const wisps = dressed.filter((p) => p.sheet === "wisp");
    expect(wisps.map((p) => p.at)).toEqual(FEN_DRESSING.wisps);
    // each wisp's necrotic pool, from its manifest entry, on the light map
    const pools = lights.filter((l) => (l.source as { color?: number }).color === BARROW_HEX.necrotic);
    expect(pools).toHaveLength(FEN_DRESSING.wisps.length);
  });

  // FS-RSRDG §E R32 (I-RSRDG-9): the Sands' keep-outs by kind and its golden's dressing on the scene
  it("should dress the Sands' statue as its desert-kit prop and every golden entry at its point, the dunes lying flat under every body", () => {
    const STATUE = { ...wall("s1", 1960, 1110, 80, 70, "s1"), dressing: "statue" };
    hutOnStage(BAKED, [STATUE], SANDS_LOOK, "ashmar_sands");
    const { calls, results } = vi.mocked(renderWorld.addProp).mock;
    const drawn = calls.map(([, , sheet, at], i) => ({ sheet, at, depth: (results[i].value as { sprite: { depth: number } }).sprite.depth }));
    expect(drawn.filter((p) => p.sheet === "desert_statue")).toHaveLength(1);
    const strewn = drawn.filter((p) => ["desert_dune", "desert_dune_ripple", "desert_bones", "desert_scrub", "desert_reeds"].includes(p.sheet as string));
    expect(strewn.map((p) => p.at)).toEqual(SANDS_DRESSING.map((d) => d.at));
    for (const p of strewn) {
      if ((p.sheet as string).startsWith("desert_dune")) expect(p.depth, p.sheet as string).toBe(UNDERFOOT_DEPTH);
      else expect(p.depth, p.sheet as string).toBeGreaterThanOrEqual(renderIso.WORLD_DEPTH);
    }
  });

  // FS-RSRDG §E R33, R34, R38 (I-RSRDG-10): a tomb level's walls, kit, golden, lights and urns on the scene
  describe("a tomb level", () => {
    /** A tomb keep-out as the server sends it: no house, its kind in `dressing`. */
    const tomb = (id: string, x: number, y: number, width: number, height: number, dressing?: string) => ({
      entity_id: id,
      position: { x, y },
      width,
      height,
      ...(dressing ? { dressing } : {}),
    });
    const MASONRY = [tomb("w1", 200, 200, 600, 40, "wall"), tomb("w2", 200, 240, 40, 400)];
    const BRAZIER = tomb("b1", 400, 400, 40, 40, "brazier");
    const SARCOPHAGUS = tomb("c1", 600, 500, 120, 50, "sarcophagus");
    const ODD = tomb("o1", 900, 900, 60, 60, "statue");

    type TombField = HutField &
      Record<string, unknown> & {
        levelLights?: unknown;
        poolInteractables(state: unknown): void;
        drawPassage(gate: unknown, kind: "door" | "stairs"): void;
      };

    /** A tomb level on the recording stage, `look` its look, its level lights recording what they put on the light-map. */
    function tombOnStage(walls: readonly unknown[], look: unknown = TOMB_LOOKS.tomb_veiled_queen, art = BAKED) {
      for (const fn of [renderWorld.addProp, renderWorld.addWalls]) vi.mocked(fn).mockClear();
      const field = new FieldScene() as unknown as TombField;
      const stage = recordingStage();
      Object.assign(field, { add: stage.add, make: stage.add, textures: { exists: () => true, get: (key: string) => ({ key }) } });
      Object.assign(field, { art, look, walls, field: "tomb_veiled_queen" });
      const onMap: { radius: number; intensity: number }[] = [];
      const direct = vi.fn();
      field.lightMap = { add: direct };
      if ((look as { tomb?: unknown }).tomb)
        field.levelLights = new LevelLights<{ x: number; y: number; radius: number; intensity: number }>(
          { add: (source) => void onMap.push(source), remove: (source) => void onMap.splice(onMap.indexOf(source), 1) },
          TOMB_FIXED_LIGHT_CAP,
        );
      return { field, stage, onMap, direct };
    }

    it("should cut its masonry from the tomb's sandstone sheets, stand its kinds' props and its golden, and light its brazier through the level's cap", () => {
      const { field, onMap, direct } = tombOnStage([...MASONRY, BRAZIER, SARCOPHAGUS, ODD]);
      field.drawObstacles({ gates: [], containers: [] });

      const [cut] = vi.mocked(renderWorld.addWalls).mock.calls;
      expect((cut[2] as readonly { entity_id: string }[]).map((w) => w.entity_id)).toEqual(["w1", "w2"]);
      expect(cut[4]).toBe(TOMB_WALLS);
      const drawn = vi.mocked(renderWorld.addProp).mock.calls.map(([, , sheet, at, query]) => ({ sheet, at, animation: query?.animation }));
      expect(drawn.filter((p) => p.sheet === "brazier").map((p) => p.at)).toEqual([{ x: 420, y: 420 }]);
      expect(drawn.filter((p) => p.sheet === "sarcophagus" && p.animation === "shut").map((p) => p.at)).toEqual([{ x: 660, y: 525 }]);
      const golden = TOMB_DRESSING.tomb_veiled_queen;
      expect(drawn.filter((p) => ["tomb_gold", "tomb_urn", "tomb_glyph_panel"].includes(p.sheet as string) || p.animation === "open").map((p) => p.at)).toEqual(
        golden.map((d) => d.at),
      );
      // the brazier's flame at the tomb's radius, counted under the cap, never straight onto the light-map
      expect(onMap.map((l) => l.radius)).toEqual([200]);
      expect(direct).not.toHaveBeenCalled();
    });

    // Edge States "Unbaked art": a keep-out with no art its placeholder block, golden dressing nothing
    it("should draw every keep-out as a placeholder block with no art, and throw nothing", () => {
      const { field, stage, onMap } = tombOnStage([...MASONRY, BRAZIER, SARCOPHAGUS, ODD], TOMB_LOOKS.tomb_veiled_queen, BARE);
      expect(() => field.drawObstacles({ gates: [], containers: [] })).not.toThrow();
      const blocks = stage.made.filter((m) => m.kind === "graphics").flatMap((m) => (m.calls.includes("fillRect") ? [m] : []));
      expect(blocks.length).toBeGreaterThan(0);
      expect(vi.mocked(renderWorld.addProp)).not.toHaveBeenCalled();
      expect(stage.made.filter((m) => m.depth === HALO_DEPTH)).toEqual([]);
      expect(onMap).toEqual([]);
    });

    it("should glint each gold heap above the light-map and light nothing for it", () => {
      const { field, stage, onMap } = tombOnStage([]);
      field.walls = [tomb("w1", 200, 200, 600, 40, "wall")];
      field.drawObstacles({ gates: [], containers: [] });
      const glints = stage.made.filter((m) => m.kind === "graphics" && m.depth === HALO_DEPTH);
      expect(glints).toHaveLength(TOMB_DRESSING.tomb_veiled_queen.filter((d) => d.look === "gold").length);
      expect(onMap).toEqual([]);
    });

    it("should stand each coffer, lore object and gate in its pool as it arrives, never a drop pile, braziers dropping first past the cap and gates never", () => {
      const { field, onMap } = tombOnStage([BRAZIER]);
      field.drawObstacles({ gates: [], containers: [] });
      const container = (id: string, kind: string, x: number) => ({ container_id: id, kind, position: { x, y: 700 } });
      const lore = { entity_id: "l1", kind: "lore_object", key: "tomb_queen_mural", position: { x: 300, y: 300 } };
      field.poolInteractables({ containers: [container("c1", "sack", 500), container("p1", "drop_pile", 600)], seal_pieces: [lore] });
      field.poolInteractables({ containers: [container("c1", "sack", 500)], seal_pieces: [lore] });
      field.drawPassage({ entity_id: "g1", destination: "ashmar_sands", position: { x: 900, y: 1300 }, range: 80 }, "door");
      expect(onMap).toHaveLength(4);
      // ten more coffers: past twelve the brazier goes first, then coffers, and the door's pool stays
      field.poolInteractables({ containers: [...Array(10).keys()].map((i) => container(`more${i}`, "chest", 40 + 120 * i)) });
      expect(onMap).toHaveLength(TOMB_FIXED_LIGHT_CAP);
      expect(onMap.some((l) => l.radius === 200)).toBe(false);
      field.drawPassage({ entity_id: "g2", destination: "tomb_scribe_priest_2", position: { x: 100, y: 100 }, range: 80 }, "stairs");
      expect(onMap).toHaveLength(TOMB_FIXED_LIGHT_CAP);
    });

    it("should stamp no level light outside a tomb, and draw a sack in a tomb as a burial urn, elsewhere as a sack", () => {
      const urnOf = (look: unknown) => {
        const { field } = tombOnStage([], look);
        vi.mocked(renderWorld.showState).mockClear();
        (field as unknown as { createPiles(): void }).createPiles();
        const piles = field.piles as { sync(containers: unknown[], me?: string): void };
        piles.sync([{ container_id: "s1", entity_id: "s1", kind: "sack", position: { x: 300, y: 300 }, is_open: false, items: [] }]);
        piles.sync([{ container_id: "s1", entity_id: "s1", kind: "sack", position: { x: 300, y: 300 }, is_open: true, items: [] }]);
        return vi.mocked(renderWorld.showState).mock.calls.map(([, , sheet, frame]) => `${sheet} ${frame}`);
      };
      expect(urnOf(TOMB_LOOKS.tomb_veiled_queen)).toEqual(["tomb_urn closed", "tomb_urn open"]);
      expect(urnOf(MEADOWS_LOOK)).toEqual(["sack closed", "sack open"]);

      const { field, direct } = tombOnStage([], MEADOWS_LOOK);
      expect(field.levelLights).toBeUndefined();
      field.poolInteractables({ containers: [{ container_id: "c1", kind: "sack", position: { x: 1, y: 1 } }] });
      expect(direct).not.toHaveBeenCalled();
    });
  });

  it("should stand a Meadows hut by water on the ground, with no platform", () => {
    const { stage } = hutOnStage(BAKED, [...FEN_HUT, ...FEN_WATER], MEADOWS_LOOK);
    expect(decksOn(stage)).toEqual([]);
  });

  it("should hide from the player outside whoever stands in the hut, plate and all: a teammate, its resident, its lore objects, its monsters with their shots and effects", () => {
    const { field, stage, mate, standAt } = hutOnStage(BARE);
    field.residents = fieldResidentsOnScene(field as never, BARE, () => ({}) as never);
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
});
