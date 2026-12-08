import { classDefaults } from "@/data/classDefaults";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorldUi } from "@/ui/uiBridge";
import { resetHeldForTests } from "@/audio/sfxSetting";
import {
  Emitter,
  BarrowspireScene,
  keepBodySize,
  TOP_RIGHT_EDGE,
  socketManager,
  anchorAt,
  viewport,
  sceneSystems,
  absorbing,
  Made,
  AimLine,
  ATTACK_PIN_MS,
  ArtLibrary,
  MonsterRoster,
  palette,
  toCss,
  RESOURCE_HUD_AT,
  ActionType,
  RUN_ACTIONS,
  WORLD_THEMES,
  await_targetFrame,
  await_floorArt,
  await_minimap,
  await_topRightColumn,
  await_positionReadout,
  await_minimapName,
  ProgressHudClass,
  await_resourceHud,
  await_partyFramesLayout,
  MarkerModes,
  await_iso,
  useGameStore,
  mountGearPieces,
  gearPanelLayout,
  overlayLayout,
  panelClose,
  cornerIconFrame,
  cornerRowOn,
  gearOver,
  menuOver,
  partyPanelOver,
  uiSceneOn,
  UiChatSlot,
  ChatWindow,
  createChatStore,
  chatMayOpen,
  barShownOver,
  GameUiBridge,
  NO_UI,
  worldContainer,
  loreOf,
  uiFrame,
  isSwitcherWords,
  menuUpOver,
  BAG_FULL_NOTICE,
  EventEmitter,
  usePartyStore,
  readFileSync,
  join,
  GameState,
  RunState,
  FloorRun,
  at,
  drawnPlayer,
  monster,
  floorState,
  wallsOf,
  sceneOnStage,
  MapRun,
  bare,
  mapOf,
  player,
  partyState,
  partyPanelOn,
  hearOn,
  onStage,
  HEAL_LOOK,
  artLoaderStandin,
  shippedManifest,
  RESIDENT_ART_PAGES,
  atlasTextureKey,
  withSpecLooks,
  TOWER_TRACK,
  MUSIC_FADE_IN_MS,
  MUSIC_FADE_OUT_MS,
  withTowerSound,
  Musical,
  
} from "./BarrowspireScene.harness";

// The camera's fit, bounds and follow under the render scale are the viewport's (camera.test.ts);
// here the stub camera only records what it was asked to follow.
vi.mock("@/render/viewport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/render/viewport")>()),
  boundCamera: () => {},
  // the world's closer camera and its HUD's are worldView.test.ts's; the stub has one camera
  zoomWorldView: () => {},
  followWith: (cam: { startFollow(target: unknown): void }, target: unknown) => cam.startFollow(target),
  // the stub camera keeps who hears its frames; a test sets a frame up by calling them
  afterFrameSetUp: (cam: { frames?: Set<(scroll: { x: number; y: number }) => void> }, listener: (scroll: { x: number; y: number }) => void) => {
    const frames = (cam.frames ??= new Set());
    frames.add(listener);
    return () => frames.delete(listener);
  },
}));

// The shared OPTIONS panel, watched: the run opens it and draws none of its own (FS-28DDG § Change C13).
vi.mock("@/ui/optionsPanel", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/ui/optionsPanel")>();
  return { ...real, openOptionsPanel: vi.fn(real.openOptionsPanel) };
});

// A Phaser stand-in: the scene base class on Phaser's event emitter, its key poll, math and geometry.
vi.mock("phaser", async () => (await import("./phaser.standin")).phaserStandIn());

// node has no window, so an effects level a test sets is held for the module's life: each test starts a new visit
afterEach(() => resetHeldForTests());

describe("BarrowspireScene restart (reconnect mid-run)", () => {
  function startedRun() {
    const scene = new BarrowspireScene();
    const run = scene as unknown as RunState;
    scene.init();
    const broadcasts = vi.fn();
    run.gameStateUnsubscribe = socketManager.onGameStateUpdate(broadcasts);
    run.walls.set("w1", { pieces: [], entityId: "w1" });
    run.buildings.push({ id: "server_building_0" });
    run.serverBuildingsCreated = true;
    run.otherPlayers.set("p2", {});
    run.player = {};
    run.runEnded = true;
    run.monsters = {};
    run.resolvedCard = {};
    return { scene, run, broadcasts };
  }

  it("should stop hearing game state once stopped", () => {
    const { run, broadcasts } = startedRun();
    run.events.emit("shutdown");
    (socketManager as unknown as { handleGameStateUpdate(s: unknown): void }).handleGameStateUpdate(
      { current_player: null },
    );
    expect(broadcasts).not.toHaveBeenCalled();
  });

  it("should forget the stopped run's world, so the next start rebuilds walls, roofs, players and monsters", () => {
    const { run } = startedRun();
    run.events.emit("shutdown");
    expect(run.walls.size).toBe(0);
    expect(run.buildings).toHaveLength(0);
    expect(run.serverBuildingsCreated).toBe(false);
    expect(run.otherPlayers.size).toBe(0);
    expect(run.player).toBeUndefined();
    expect(run.runEnded).toBe(false);
    expect(run.monsters).toBeUndefined();
    expect(run.resolvedCard).toBeUndefined();
  });

  // Phaser keeps the scene's keyboard plugin across restarts and reads `enabled`
  // only at boot, so the end-of-run lock carried into the next run: the player
  // could not move until a page refresh built a new game.
  it("should give the next run back the keyboard the run's end locked", () => {
    const { scene, run } = startedRun();
    const keyboard = { enabled: false };
    (run as unknown as { input: unknown }).input = { keyboard };

    run.events.emit("shutdown");
    scene.init();

    expect(keyboard.enabled).toBe(true);
  });

});

// Leaving /game mid-run destroys the game: Phaser emits the scene's DESTROY only, after every plugin
// has destroyed itself (sceneEnd.standin.ts). The run must still let go of what outlives the game,
// and ask the dead plugins nothing: in the hub the same teardown threw on the input (asked 2026-11-06).
describe("BarrowspireScene ending (game destroy on leaving /game)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should let the run go on a game destroy without asking the destroyed plugins anything", () => {
    const scene = new BarrowspireScene();
    const run = scene as unknown as RunState & { tabKey?: object };
    // the plugins boot before the scene's init runs, so they hear DESTROY first
    const systems = sceneSystems();
    Object.assign(scene, systems.scene);
    scene.init();
    run.tabKey = { keyCode: 9 };
    run.player = {};
    const off = vi.spyOn(socketManager, "off");

    systems.destroy();

    expect(systems.touched).toEqual([]);
    expect(off).toHaveBeenCalledWith("end_game");
    expect(run.player).toBeUndefined();
  });

  // Phaser's stop destroys the run's keys before the run's own handler (KeyboardPlugin.shutdown →
  // removeAllKeys(true)) and keeps their captures, the game's: removeKey then found no Tab, and
  // Tab's default stayed prevented in the hub and its DOM overlays until the game died (review
  // 2026-11-06).
  it("should hand back the Tab capture on a stop, though Phaser destroyed the key first", () => {
    const scene = new BarrowspireScene();
    const run = scene as unknown as { tabKey?: object };
    const systems = sceneSystems();
    Object.assign(scene, systems.scene);
    scene.init();
    run.tabKey = systems.input.keyboard.addKey(9, true);

    systems.shutdown();

    expect(systems.input.manager?.captures).not.toContain(9);
  });

  // Tab is the game frame's to keep (keepTab, src/components/gameFocus.ts), and only while nothing on
  // the page holds focus: a capture here held it on a focused header link or the fullscreen button
  // too, so a keyboard player there could not Tab on (reported 2026-11-12).
  it("should hear Tab without capturing it", () => {
    const scene = new BarrowspireScene();
    const systems = sceneSystems();
    Object.assign(scene, systems.scene);
    scene.init();
    (scene as unknown as { bindKeys(): void }).bindKeys();

    expect(systems.input.manager?.captures).not.toContain(9);
  });
});

describe("BarrowspireScene floor change (FS-F6F88 req 32, 33)", () => {
  it("should leave nothing of the old floor standing once the party has climbed", () => {
    const { run, stage, lights, painted } = sceneOnStage();
    // projectiles fly in the effects runtime (FS-KYPQ9 §E): the climb drops them without impact
    const projectiles = { sync: vi.fn(), clear: vi.fn() };
    run.projectiles = projectiles;
    run.handleGameStateUpdate(floorState(1));
    run.handleGameStateUpdate(floorState(1));
    // a floor-1 wall sconce, as the baked walls would have lit it
    (run.lightMap as { add(s: unknown): void }).add({ x: 100, y: 100 });
    const floorOne = stage.made.filter((m) => !m.destroyed);
    const kindsOnFloorOne = new Set(floorOne.map((m) => m.kind));
    expect(kindsOnFloorOne).toEqual(
      new Set(["graphics", "container", "staticGroup", "rectangle", "sprite", "text"]),
    );
    expect(run.occluders.size).toBe(1);

    run.handleGameStateUpdate(floorState(2));

    // the run's blackout outlives its floors: cleared and hidden here, drawn afresh on the next
    const blackout = (run as unknown as { view?: { blackout: { dark: Made } } }).view!.blackout.dark;
    // (the scene holds the recorded object behind its proxy: the same record, one level down)
    const survivors = floorOne.filter((m) => !m.destroyed && m.calls !== blackout.calls);
    expect(survivors.map((m) => m.kind)).toEqual([]);
    expect(blackout.shown).toBe(false);
    expect(lights).toHaveLength(0);
    expect(projectiles.clear).toHaveBeenCalledTimes(1);
    // the ground is painted again with the new floor's houses only
    expect(painted.at(-1)?.map((h) => h.id)).toEqual(["h2"]);
    // only the new floor's escape door fades over the player
    expect(run.occluders.size).toBe(1);
  });

  // FS-2A6D8 §G R38 (I-2A6D8-4): a floor change is a later floor_change, down included
  it("should go down on a later floor change: the old floor left, the one arrived on built, under the climb's card naming it", () => {
    const { run, painted, texts } = sceneOnStage();
    run.handleGameStateUpdate({ ...floorState(3), floor_change: 2 });
    run.handleGameStateUpdate({ ...floorState(2), floor_change: 3 });

    expect(painted.at(-1)?.map((h) => h.id)).toEqual(["h2"]);
    expect(wallsOf(run).has("w3_2")).toBe(true);
    expect(wallsOf(run).has("w3_3")).toBe(false);
    expect(texts().some((t) => t.content === "The Second Floor")).toBe(true);
  });

  it("should take the card's line from the stairs, not the floor number (FS-M8CSE R9)", () => {
    const stair = [{ entity_id: "st4", position: { x: 1000, y: 700 } }];
    const shows = (line: string, climb: GameState) => {
      const { run, texts } = sceneOnStage();
      run.handleGameStateUpdate(floorState(1));
      run.handleGameStateUpdate(climb);
      expect(texts().some((t) => t.content === line)).toBe(true);
    };

    shows("The dead walk heavier here.", { ...floorState(4), stairs: stair });
    shows("No stair climbs higher. Only the way out remains.", { ...floorState(2), stairs: [] });
  });

  // FS-XWHZP R16, R22, R23 (I-XWHZP-3): hope lines on a flip only; each floor's first broadcast is
  // its baseline
  it("should say the switch and the escape door as hope lines when they turn, never on a floor's first broadcast", () => {
    const { run } = sceneOnStage();
    const said = loreOf(run).said;
    const lines = () => said.mock.calls.map(([line]) => line);
    const seal = { text: "Far off, stone grinds on stone. A way out has woken.", tone: "hope" };
    const open = { text: "The way out stands open.", tone: "hope" };

    run.handleGameStateUpdate(floorState(1, { switchOn: true, doorOpen: true }));
    expect(lines()).toEqual([]);

    run.handleGameStateUpdate(floorState(2));
    run.handleGameStateUpdate(floorState(2, { switchOn: true }));
    expect(lines()).toEqual([seal]);
    run.handleGameStateUpdate(floorState(2, { switchOn: true, doorOpen: true }));
    run.handleGameStateUpdate(floorState(2, { switchOn: true, doorOpen: true }));
    expect(lines()).toEqual([seal, open]);
  });

  it("should build a floor joined mid-run directly, with no transition", () => {
    const { run, stage, texts } = sceneOnStage();
    run.handleGameStateUpdate(floorState(2));
    run.handleGameStateUpdate(floorState(2));

    expect(texts().some((t) => t.content === "The Second Floor")).toBe(false);
    expect(stage.made.filter((m) => m.destroyed && m.kind === "staticGroup")).toHaveLength(0);
  });

});

// FS-2A6D8 §G R36, R37, §H R42 (I-2A6D8-4): the stairs down, drawn and reached as the stairs up are
describe("BarrowspireScene stairs down (FS-2A6D8 §G R36, R37)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useGameStore.setState({ floorMap: null });
  });

  /** Floor 2 with its stairs down beside this client's player, and the run's keys bound. */
  function downStage() {
    const stage = onStage();
    const keys: Record<string, () => void> = {};
    Object.assign(stage.run, {
      input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keys[event] = fn) }, on: vi.fn() },
    });
    const floorTwo = { ...partyState(), floor: 2, floor_change: 2, stairs_down: [{ entity_id: "sd2", position: at(140, 300) }] } as GameState;
    stage.run.handleGameStateUpdate(floorTwo);
    (stage.run as unknown as { bindRunInput(): void }).bindRunInput();
    const drawn = () => stage.stage.made.filter((m) => m.kind === "sprite" && m.args[2] === "stairs_down" && !m.destroyed);
    const interacts = () => stage.sent.mock.calls.filter(([action]) => action === ActionType.Interact);
    return { ...stage, keys, floorTwo, drawn, interacts };
  }

  it("should draw the placeholder for a stairs_down entry, and send interact with its entity_id on E in reach", () => {
    const { keys, drawn, interacts } = downStage();
    expect(drawn()).toHaveLength(1);
    keys["keydown-E"]();
    expect(interacts()).toEqual([[ActionType.Interact, { entity_id: "sd2" }]]);
  });

  it("should take the stairs down away with their floor, and draw none where the list is empty", () => {
    const { run, drawn, floorTwo } = downStage();
    run.handleGameStateUpdate({ ...floorTwo, ...floorState(3), current_player: floorTwo.current_player, floor_change: 3, stairs_down: [] });
    expect(drawn()).toHaveLength(0);
  });
});

describe("BarrowspireScene floor map (FS-KE075 §H.40–§H.43)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useGameStore.setState({ floorMap: null });
  });

  function mapStage() {
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const scene = sceneOnStage();
    const run = scene.run as unknown as MapRun;
    // the real state path, without the harness' map-first shim
    const handle = (Object.getPrototypeOf(run) as FloorRun).handleGameStateUpdate.bind(run);
    const clock = { now: 0 };
    run.time = { delayedCall: vi.fn(), get now() { return clock.now; } };
    const asks = () => sent.mock.calls.filter(([action]) => action === "request_floor_map").length;
    return { ...scene, run, handle, clock, asks };
  }

  it("builds the floor from a map held before the first snapshot, once", () => {
    const { run, handle } = mapStage();
    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));

    handle(bare(floorState(2)));
    const built = run.walls.size;
    handle(bare(floorState(2)));
    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    handle(bare(floorState(2)));

    expect(built).toBe(4);
    expect(run.walls.size).toBe(4);
    expect(run.perimeter).toBeDefined();
    expect(run.dressing).toBeDefined();
  });

  it("applies a snapshot whose floor has no map for its entities, and builds the floor when the map comes", () => {
    const { run, handle, stage } = mapStage();
    run.subscribeFloorMap();

    handle(bare(floorState(2)));
    expect(run.walls.size).toBe(0);
    expect(run.perimeter).toBeUndefined();
    expect(run.dressing).toBeUndefined();
    // the dynamic entities stand: the chest, the doors, the monsters
    expect(stage.made.some((m) => m.kind === "sprite")).toBe(true);

    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    expect(run.walls.size).toBe(4);
    expect(run.perimeter).toBeDefined();
    expect(run.dressing).toBeDefined();

    const made = stage.made.length;
    handle(bare(floorState(2)));
    expect(stage.made.length).toBe(made);
    run.floorMapUnsubscribe?.();
  });

  it("asks for a withheld map after a second, then every second, and stops once it comes", () => {
    const { run, handle, clock, asks } = mapStage();
    run.subscribeFloorMap();
    for (clock.now = 0; clock.now <= 3100; clock.now += 50) handle(bare(floorState(2)));
    expect(asks()).toBe(3);

    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    for (; clock.now <= 6000; clock.now += 50) handle(bare(floorState(2)));
    expect(asks()).toBe(3);
    expect(run.walls.size).toBe(4);
    run.floorMapUnsubscribe?.();
  });

  it("drops a late snapshot of the floor below the map's, and never climbs back down", () => {
    const { run, handle } = mapStage();
    useGameStore.getState().receiveFloorMap(mapOf(floorState(1)));
    handle(bare(floorState(1)));
    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));

    handle(bare(floorState(1)));
    expect(run.lastStamp?.floor).toBe(1);
    expect(run.arrivalCard.parts).toHaveLength(0);

    handle(bare(floorState(2)));
    expect(run.lastStamp?.floor).toBe(2);
    expect(run.walls.has("w3_2")).toBe(true);
  });

  it("keeps the climb's veil up until the new floor's map is built", () => {
    const { run, handle } = mapStage();
    run.subscribeFloorMap();
    useGameStore.getState().receiveFloorMap(mapOf(floorState(1)));
    handle(bare(floorState(1)));
    const tweens = (run.tweens as { add: ReturnType<typeof vi.fn> }).add;
    const veilFades = () => tweens.mock.calls.filter(([t]) => t.targets === run.arrivalCard.parts[0] && t.alpha === 0).length;

    handle(bare(floorState(2)));
    expect(run.arrivalCard.parts.length).toBeGreaterThan(0);
    expect(run.walls.size).toBe(0);
    expect(veilFades()).toBe(0);

    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    expect(run.walls.size).toBe(4);
    expect(veilFades()).toBe(1);
    run.floorMapUnsubscribe?.();
  });

});

// FS-C8VM7 §G R42-R43 (I-C8VM7-8): the scene's seam only. What is fetched and evicted for a
// pool is FloorPoolArt's (floorArt.test.ts); how, onDemandArt's (phaser.test.ts).
describe("BarrowspireScene a floor's pool art (FS-C8VM7 §G R42-R43, ADR-0081)", () => {
  const { FloorPoolArt } = await_floorArt;
  afterEach(() => {
    vi.restoreAllMocks();
    useGameStore.setState({ floorMap: null });
  });

  function poolStage() {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const scene = sceneOnStage();
    const run = scene.run as unknown as MapRun & { poolArt?: unknown; monsters: InstanceType<typeof MonsterRoster> };
    const handle = (Object.getPrototypeOf(run) as FloorRun).handleGameStateUpdate.bind(run);
    run.time = { delayedCall: vi.fn(), now: 0 };
    const holding = new Set<string>();
    const calls: string[] = [];
    let monstersAtRelease = -1;
    const art = {
      prefetch: vi.fn((groups: readonly string[]) => {
        calls.push(`prefetch ${groups.join(",")}`);
        for (const group of groups) holding.add(group);
      }),
      release: vi.fn((groups: readonly string[]) => {
        calls.push(`release ${groups.join(",")}`);
        monstersAtRelease = run.monsters.size;
        for (const group of groups) holding.delete(group);
      }),
      holding: () => [...holding],
    };
    run.poolArt = new FloorPoolArt(art, vi.fn());
    run.subscribeFloorMap();
    const pooled = (floor: number, enemy_pool?: string[]) =>
      useGameStore.getState().receiveFloorMap({ ...mapOf(floorState(floor)), ...(enemy_pool ? { enemy_pool } : {}) });
    return { run, handle, art, calls, holding, pooled, monstersAtRelease: () => monstersAtRelease };
  }

  it("should fetch a climb's pool as its map comes, and evict the last floor's groups once its monsters are gone", () => {
    const { run, handle, calls, holding, pooled, monstersAtRelease } = poolStage();
    pooled(1, ["ghoul", "shade"]);
    handle(bare(floorState(1)));
    expect(calls).toEqual(["prefetch shade"]);

    // the climb's map, before the new floor's first snapshot: fetched at once, nothing evicted
    pooled(2, ["ghast", "ogre"]);
    expect(calls).toEqual(["prefetch shade", "prefetch ghast,ogre"]);
    expect([...holding].sort()).toEqual(["ghast", "ogre", "shade"]);

    handle(bare(floorState(2)));
    expect(calls.at(-1)).toBe("release shade");
    expect(monstersAtRelease()).toBe(0);
    expect(run.monsters.size).toBeGreaterThan(0);
    run.floorMapUnsubscribe?.();
  });

  it("should not refetch or evict for a re-sent map of the same floor (ADR-0060)", () => {
    const { handle, calls, pooled, run } = poolStage();
    pooled(2, ["ghast"]);
    handle(bare(floorState(2)));
    pooled(2, ["ghast"]);
    handle(bare(floorState(2)));
    expect(calls).toEqual(["prefetch ghast"]);
    run.floorMapUnsubscribe?.();
  });
});

// FS-X2CMM §H R40–R44a (I-X2CMM-11): the book asks, the run arms, draws the reticle and sends the cast;
// while armed a left-click never attacks and a right-click disarms without the class ability; Esc
// disarms first; the book closing disarms.
describe("BarrowspireScene class book pages (FS-X2CMM §H R40–R44a)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function bookStage() {
    const stage = onStage();
    const handlers: Record<string, (...args: unknown[]) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: vi.fn() },
        on: (event: string, fn: () => void) => (handlers[event] = fn),
      },
    });
    (stage.run as unknown as { bindRunInput(): void }).bindRunInput();
    const ui = uiSceneOn(stage.run, "run", { row: false });
    /** A press at the world point `world`, with the left (0) or the right (2) button. */
    const click = (world: { x: number; y: number }, button = 0) => {
      const screen = await_iso.worldToScreen(world.x, world.y);
      handlers.pointerdown({
        x: 10,
        y: 10,
        button,
        worldX: screen.x,
        worldY: screen.y,
        leftButtonDown: () => button === 0,
        rightButtonDown: () => button === 2,
      });
    };
    const casts = () => stage.sent.mock.calls.filter(([action]) => action === ActionType.CastSkill).map(([, payload]) => payload);
    const mage = { ...player("me", "Aldric", 130), class: "mage" } as ReturnType<typeof player>;
    stage.run.handleGameStateUpdate(partyState(mage));
    // the book is open: arming happens in it
    ui.bridge.reportUi({ book: true });
    return { ...stage, ...ui, click, casts };
  }

  it("should arm Witchlight on the book's ask, and send cast_skill with the page and the point on a click 5 cells off", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    expect(t.casts()).toEqual([]);
    expect(t.bridge.world?.facts().armed).toBe(true);

    t.click({ x: 130 + 5 * 80, y: 300 });
    expect(t.casts()).toHaveLength(1);
    const [cast] = t.casts() as { skill_id: string; target_x: number; target_y: number }[];
    expect(cast.skill_id).toBe("witchlight");
    expect(cast.target_x).toBeCloseTo(530);
    expect(cast.target_y).toBeCloseTo(300);
    expect(t.bridge.world?.facts().armed).toBe(false);
  });

  it("should send nothing, and attack nothing, on a click beyond the page's range: the page stays armed", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    t.click({ x: 130 + 9 * 80, y: 300 });
    expect(t.sent).not.toHaveBeenCalled();
    expect(t.bridge.world?.facts().armed).toBe(true);
  });

  it("should disarm on a right-click with no class ability, and on Esc before anything else", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    t.click({ x: 300, y: 300 }, 2);
    expect(t.sent).not.toHaveBeenCalled();
    expect(t.bridge.world?.facts().armed).toBe(false);

    t.bridge.request({ kind: "page", page: "witchlight" });
    t.menu.escape();
    expect(t.bridge.world?.facts().armed).toBe(false);
    expect(t.menu.isOpen()).toBe(false);
    expect(t.sent).not.toHaveBeenCalled();
  });

  it("should snap Levitate under the teammate in reach and send the teammate's id", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "levitate" });
    t.click({ x: 165, y: 305 });
    expect(t.casts()).toEqual([{ skill_id: "levitate", target_x: 160, target_y: 300, target_id: "ally" }]);
  });

  // I-X2CMM-23 item 9: every other way R41 names to disarm, nothing sent by any
  const mage = (fields: { current_health?: number } = {}) =>
    ({ ...player("me", "Aldric", 130, fields), class: "mage" }) as ReturnType<typeof player>;

  it("should disarm on death", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    t.run.handleGameStateUpdate(partyState(mage({ current_health: 0 })));
    expect(t.bridge.world?.facts().armed).toBe(false);
    expect(t.casts()).toEqual([]);
  });

  it("should disarm on a floor change", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    t.run.handleGameStateUpdate({ ...partyState(mage()), floor: 2 } as GameState);
    expect(t.bridge.world?.facts().armed).toBe(false);
    expect(t.casts()).toEqual([]);
  });

  it("should disarm as the run ends", () => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    (t.run as unknown as FloorRun).endRun();
    expect(t.bridge.world?.facts().armed).toBe(false);
    expect(t.casts()).toEqual([]);
  });

  it.each([
    ["the bag", { inventory: true }],
    ["the menu", { menuOpen: true }],
  ])("should disarm as %s opens", (_, opened) => {
    const t = bookStage();
    t.bridge.request({ kind: "page", page: "witchlight" });
    t.bridge.reportUi({ book: true, ...opened });
    expect(t.bridge.world?.facts().armed).toBe(false);
    expect(t.casts()).toEqual([]);
  });

});

describe("BarrowspireScene co-op combat (FS-77AB6 req 39, 40)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send attack with a living monster's entity id when it is clicked", () => {
    const { run, sent, monsters } = onStage();
    run.handleGameStateUpdate(partyState());
    monsters()[0].handlers.pointerdown();
    expect(sent).toHaveBeenCalledWith(ActionType.Attack, { enemy_entity_id: "m1" });
  });

  it.each([
    { clicked: "a corpse", x: 160, monster: 1 },
  ])("should not swing at $clicked", ({ x, monster }) => {
    const { run, sent, monsters } = onStage();
    run.handleGameStateUpdate(partyState(player("me", "Aldric", x)));
    monsters()[monster].handlers.pointerdown();
    expect(sent).not.toHaveBeenCalled();
  });

  it.each([
    ["escaped", { escape: true }],
  ])("should not let an %s player strike", (_, fields) => {
    const { run, sent, monsters } = onStage();
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130, fields)));
    monsters()[0].handlers.pointerdown();
    expect(sent).not.toHaveBeenCalled();
  });

});

describe("BarrowspireScene resolved player card and spectating (FS-QPDKN req 1, 3–9, 11–12)", () => {
  /** What the scene holds for a resolved player: the card, whose eyes they watch through. */
  interface Spectating {
    otherPlayers: Map<string, unknown>;
    watchedPlayerId?: string;
    resolvedCard?: unknown;
    switcher?: unknown;
    tabKey?: unknown;
    cycleWatched(step: 1 | -1): void;
    canSendMove(): boolean;
    resetRun(end: "shutdown" | "destroy"): void;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };

  function resolvedOnStage(me: ReturnType<typeof player>, allies = [player("ally", "Wenna", 160)]) {
    const stage = onStage();
    const run = stage.run as unknown as Spectating;
    const state = (...others: ReturnType<typeof player>[]) =>
      ({ ...partyState(me), other_players: others } as GameState);
    stage.run.handleGameStateUpdate(state(...allies));
    const live = (test: (content: string) => boolean) =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed && test(String(m.args[2])));
    const watchButtons = () => live((t) => t === "WATCH");
    const cardTitles = () => live((t) => /barrow keeps you|out of the barrow/i.test(t));
    // the switcher's words: the watched name alone (the owner, 2026-11-14), in watchedName over its arrows
    const watching = () =>
      stage.stage.made
        .filter((m) => m.kind === "text" && !m.destroyed && isSwitcherWords(m))
        .map((m) => m.args[2]);
    const hints = () => live((t) => /Tab: next player/i.test(t));
    const pressWatch = () => {
      const hit = stage.stage.made.find((m) => (m as { name?: string }).name === "watch-the-delve");
      hit?.handlers.pointerdown();
    };
    const follow = stage.run.cameras as { main: { startFollow: ReturnType<typeof vi.fn> } };
    const followed = () => follow.main.startFollow.mock.calls.at(-1)?.[0];
    const own = () => (run as unknown as { player: unknown }).player;
    return { ...stage, run, state, watchButtons, cardTitles, watching, hints, pressWatch, followed, own };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show a dead player the card with Watch the delve while the ally is still in it", () => {
    const { run, state, watchButtons, cardTitles } = resolvedOnStage(player("me", "Aldric", 130, dead));
    // the card survives the next broadcast unchanged: one card, not one per tick
    (run as unknown as FloorRun).handleGameStateUpdate(state(player("ally", "Wenna", 160)));
    expect(cardTitles()).toHaveLength(1);
    expect(String(cardTitles()[0].args[2])).toMatch(/barrow keeps you/i);
    expect(watchButtons()).toHaveLength(1);
  });

  // FS-QPDKN req 3, amended 2026-11-02 (charter): the escaped player gets no card, only the button
  describe("an escaped player with a teammate still in play (req 3, 12, amended)", () => {
    const watchHit = (stage: ReturnType<typeof resolvedOnStage>["stage"]) =>
      stage.made.find((m) => (m as { name?: string }).name === "watch-the-delve" && !m.destroyed);

    // FS-QPDKN § Change: The party death flow and the spectate switcher, R159, R163: the switcher names them
    // over the spectate row; nothing at the top
    it("should follow a teammate in play once pressed, name them in the switcher, and take the button down", () => {
      const { run, pressWatch, followed, watching, hints, watchButtons, stage } = resolvedOnStage(
        player("me", "Aldric", 130, escaped),
        [player("ally", "Wenna", 160), player("brom", "Brom", 200)],
      );
      pressWatch();
      expect(run.watchedPlayerId).toBe("ally");
      expect(followed()).toBe(run.otherPlayers.get("ally"));
      expect(watching()).toEqual(["Wenna"]);
      expect(hints()).toHaveLength(0);
      expect(watchButtons()).toHaveLength(0);
      expect(watchHit(stage)).toBeUndefined();
      run.cycleWatched(1);
      expect(watching()).toEqual(["Brom"]);
    });

    // FS-XWHZP R16, R23, R24 (I-XWHZP-3): a hope line, once; a first broadcast says nothing
    it("should walk the player out of the dark once, and not for an escape already on the first broadcast", () => {
      const { run, state, stage } = resolvedOnStage(player("me", "Aldric", 130, escaped));
      (run as unknown as FloorRun).handleGameStateUpdate(state(player("ally", "Wenna", 160)));
      const lines = () => stage.made.filter((m) => m.kind === "text" && /out of the dark|escaped successfully/.test(String(m.args[2])));
      expect(lines()).toHaveLength(0);
    });

  });

  it("should show no card while this player is still in the delve", () => {
    const { watchButtons, cardTitles } = resolvedOnStage(player("me", "Aldric", 130));
    expect(cardTitles()).toHaveLength(0);
    expect(watchButtons()).toHaveLength(0);
  });

  it("should cycle the watched player on Tab, never through the player's own body", () => {
    const { run, pressWatch, followed, own, watching } = resolvedOnStage(player("me", "Aldric", 130, dead), [
      player("ally", "Wenna", 160),
      player("brom", "Brom", 200),
    ]);
    pressWatch();
    expect(watching()).toEqual(["Wenna"]);
    const seen: (string | undefined)[] = [run.watchedPlayerId];
    for (let i = 0; i < 3; i++) {
      run.cycleWatched(1);
      seen.push(run.watchedPlayerId);
      expect(followed()).toBe(run.otherPlayers.get(run.watchedPlayerId!));
      expect(followed()).not.toBe(own());
    }
    expect(seen).toEqual(["ally", "brom", "ally", "brom"]);
    expect(watching()).toEqual(["Brom"]);
  });

  it("should move on to another teammate in play when the watched player resolves", () => {
    const { run, state, pressWatch, followed, watching } = resolvedOnStage(player("me", "Aldric", 130, dead), [
      player("ally", "Wenna", 160),
      player("brom", "Brom", 200),
    ]);
    pressWatch();
    expect(run.watchedPlayerId).toBe("ally");
    (run as unknown as FloorRun).handleGameStateUpdate(
      state(player("ally", "Wenna", 160, escaped), player("brom", "Brom", 200)),
    );
    expect(run.watchedPlayerId).toBe("brom");
    expect(followed()).toBe(run.otherPlayers.get("brom"));
    expect(watching()).toEqual(["Brom"]);
  });

  it("should send no move while spectating, nor once out of the delve", () => {
    const inPlay = resolvedOnStage(player("me", "Aldric", 130));
    expect(inPlay.run.canSendMove()).toBe(true);
    const { run, pressWatch } = resolvedOnStage(player("me", "Aldric", 130, dead));
    expect(run.canSendMove()).toBe(false);
    pressWatch();
    expect(run.canSendMove()).toBe(false);
  });

  it("should take the card down when end_game arrives, and not raise it again", () => {
    const { run, state, watchButtons } = resolvedOnStage(player("me", "Aldric", 130, escaped));
    (run as unknown as FloorRun).endRun();
    expect(watchButtons()).toHaveLength(0);
    (run as unknown as FloorRun).handleGameStateUpdate(state(player("ally", "Wenna", 160)));
    expect(watchButtons()).toHaveLength(0);
  });

  it("should forget the watched player, the follow, the Tab key, the card and the HUD on a restart", () => {
    const { run, pressWatch } = resolvedOnStage(player("me", "Aldric", 130, dead));
    pressWatch();
    const removeCapture = vi.fn();
    run.tabKey = { keyCode: 9 };
    (run as unknown as { input: unknown }).input = { keyboard: { enabled: true, removeCapture } };

    run.resetRun("shutdown");

    // Phaser's stop has destroyed the key already; the capture is handed back by its code
    expect(removeCapture).toHaveBeenCalledWith(expect.arrayContaining([9]));
    expect(run.tabKey).toBeUndefined();
    expect(run.watchedPlayerId).toBeUndefined();
    expect(run.resolvedCard).toBeUndefined();
    expect(run.switcher).toBeUndefined();
  });
});

// FS-QPDKN req 24 keeps an escaped player's own state coming, with `escape: true`, where it used to
// stop (`current_player: null`): their body stays hidden either way (I-QPDKN-7)
describe("BarrowspireScene the escaped player's own body (FS-QPDKN req 3, 24)", () => {
  /** A run with effects to record, and the player's own sprite, legs and name as drawn. */
  function ownBodyOnStage() {
    const stage = onStage();
    const play = vi.fn();
    Object.assign(stage.run, { fx: { play, release: vi.fn() } });
    const own = () => stage.players()[0];
    const legs = () => (stage.run as unknown as { playerLegs: Made }).playerLegs;
    const name = () => stage.stage.made.find((m) => m.kind === "text" && m.args[2] === "Aldric")!;
    const hidden = () => [own(), legs(), name()].map((m) => m.last.setVisible?.[0]);
    const escapes = () => play.mock.calls.filter(([owner, kind]) => owner === "self" && kind === "escape");
    return { ...stage, own, hidden, escapes };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["sent with escape: true", player("me", "Aldric", 130, { escape: true })],
    ["no longer sent", null],
  ])("should hide the player's sprite, legs and name once their own state is %s", (_, after) => {
    const { run, hidden, escapes } = ownBodyOnStage();
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130)));
    expect(hidden()).toEqual([undefined, undefined, undefined]);

    run.handleGameStateUpdate(partyState(after));
    run.handleGameStateUpdate(partyState(after));

    expect(hidden()).toEqual([false, false, false]);
    expect(escapes()).toHaveLength(1);
  });

  it("should draw an escaped player who reconnects hidden, with no escape played again", () => {
    const { run, hidden, escapes } = ownBodyOnStage();
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130, { escape: true })));
    expect(hidden()).toEqual([false, false, false]);
    expect(escapes()).toHaveLength(0);
  });
});

describe("BarrowspireScene leave the barrow (FS-QPDKN req 2, 10, 13, 14; edge state: Leaving)", () => {
  /** What the scene holds for a dead player's way out. */
  interface Leaving {
    leavePending: boolean;
    leaveButton?: unknown;
    runEnded?: boolean;
    leaveRefused(): void;
    resetRun(end: "shutdown" | "destroy"): void;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };

  function leavingOnStage(me: ReturnType<typeof player>) {
    const stage = onStage();
    const run = stage.run as unknown as Leaving;
    stage.run.handleGameStateUpdate(partyState(me));
    const live = (test: (content: string) => boolean) =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed && test(String(m.args[2])));
    // the owner's words (FS-TQZ5J § Change: Batch 6, R120)
    const leaveLabels = () => live((t) => t === "LEAVE");
    const watchLabels = () => live((t) => t === "WATCH");
    const hit = (name: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === name && !m.destroyed);
    const press = (name: string) => hit(name)?.handlers.pointerdown();
    const leavesSent = () => stage.sent.mock.calls.filter(([action]) => action === ActionType.LeaveRun);
    // the UI scene's one player, by which a dimmed Leave says no (FS-WDM0X § Pass 2b E6)
    const heard = hearOn(stage.run as unknown as Record<string, unknown>);
    return { ...stage, run, leaveLabels, watchLabels, hit, press, leavesSent, heard };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send leave_run once, with no payload, and nothing on a second press before the answer", () => {
    const { press, leavesSent, heard } = leavingOnStage(player("me", "Aldric", 130, dead));
    heard();
    press("leave-the-barrow");
    press("leave-the-barrow");

    expect(leavesSent()).toEqual([[ActionType.LeaveRun, {}]]);
    // dimmed, it takes the second press only to say no (FS-WDM0X § Pass 2b E6)
    expect(heard()).toEqual(["menu_click", "menu_error"]);
  });

  it("should hand the button back when the server refuses, with the card up", () => {
    const { run, press, leavesSent, leaveLabels, heard } = leavingOnStage(player("me", "Aldric", 130, dead));
    press("leave-the-barrow");

    run.leaveRefused();

    expect(run.leavePending).toBe(false);
    expect(leaveLabels()).toHaveLength(1);
    heard();
    press("leave-the-barrow");
    expect(leavesSent()).toHaveLength(2);
    // live again: an ordinary press (FS-WDM0X § Pass 2b E5)
    expect(heard()).toEqual(["menu_click"]);
  });

  it("should ignore a refusal once the run has ended: it ended first", () => {
    const { run, press, leaveLabels } = leavingOnStage(player("me", "Aldric", 130, dead));
    press("leave-the-barrow");
    (run as unknown as FloorRun).endRun();

    run.leaveRefused();

    expect(run.leavePending).toBe(true);
    expect(leaveLabels()).toHaveLength(0);
  });

  // FS-GV8WN R25: the escaped player's Leave, beside Watch in the bottom-centre row
  describe("an escaped player's Leave (FS-GV8WN R25)", () => {
    it("should show Leave without Watch once no teammate is left in play", () => {
      const { run, leaveLabels, watchLabels } = leavingOnStage(player("me", "Aldric", 130, escaped));
      (run as unknown as FloorRun).handleGameStateUpdate(
        partyState(player("me", "Aldric", 130, escaped), player("ally", "Wenna", 160, dead)),
      );
      expect(watchLabels()).toHaveLength(0);
      expect(leaveLabels()).toHaveLength(1);
    });

    it("should keep Leave once the broadcast no longer sends an escaped player's own state", () => {
      const { run, leaveLabels } = leavingOnStage(player("me", "Aldric", 130, escaped));
      expect(leaveLabels()).toHaveLength(1);
      (run as unknown as FloorRun).handleGameStateUpdate(partyState(null));
      expect(leaveLabels()).toHaveLength(1);
    });

  });

  it("should take the corner button down with the spectate HUD when end_game arrives", () => {
    const { run, press, leaveLabels, hit } = leavingOnStage(player("me", "Aldric", 130, dead));
    press("watch-the-delve");
    (run as unknown as FloorRun).endRun();

    expect(leaveLabels()).toHaveLength(0);
    expect(hit("leave-the-barrow")).toBeUndefined();
    expect(run.leaveButton).toBeUndefined();
  });

  it("should forget the button, the pending send and the refusal listener on a restart", () => {
    const offError = vi.spyOn(socketManager, "offError");
    const off = vi.spyOn(socketManager, "off");
    const { run, press } = leavingOnStage(player("me", "Aldric", 130, dead));
    press("leave-the-barrow");
    (run as unknown as { input: unknown }).input = { keyboard: { enabled: true, removeCapture: vi.fn() } };

    run.resetRun("shutdown");

    expect(run.leavePending).toBe(false);
    expect(run.leaveButton).toBeUndefined();
    expect(offError).toHaveBeenCalledWith("leave_run");
    expect(off).toHaveBeenCalledWith("leave_run");
  });
});

describe("BarrowspireScene resource bars (FS-8AY7S req 20–26)", () => {
  type Resource = { kind: string; current: number; max: number; ability_cost: number };
  const mana: Resource = { kind: "mana", current: 30, max: 120, ability_cost: 30 };
  const me = (fields: { resource?: Resource; escape?: boolean; current_health?: number } = {}) => ({
    ...player("me", "Aldric", 130),
    class: "mage",
    resource: mana,
    ...fields,
  });
  const withMe = (self: ReturnType<typeof me>, ally = player("ally", "Wenna", 160)): GameState =>
    ({ ...floorState(1), current_player: self, other_players: [ally] }) as GameState;

  // the plate engraves each label in caps without its colon (the reliquary bars): "Health:" reads HEALTH
  function barsOnStage() {
    const scene = sceneOnStage();
    const cam = (scene.run.cameras as { main: { width: number; height: number } }).main;
    const live = () => scene.stage.made.filter((m) => m.kind === "text" && !m.destroyed);
    const labels = () =>
      live()
        .map((m) => String(m.args[2]))
        .filter((t) => /^(HEALTH|MANA|STAMINA|PARRY)$/.test(t));
    const label = (content: string) => live().find((m) => m.args[2] === content);
    return { ...scene, cam, labels, label };
  }

  // the owner, 2026-11-14: 「左上角的個人血量魔量不用隱藏 就顯示死亡時的狀態就好了」 (FS-QPDKN § Change: The party
  // death flow and the spectate switcher, R168): the bars stay up, frozen at the state that showed the player out
  describe("out of the delve, frozen (FS-QPDKN § Change: The party death flow and the spectate switcher, R168; I-QPDKN-14)", () => {
    type HudMessage = import("@/ui/uiSceneHud").HudMessage;
    type Bar = { channel: string; fill: number };
    function heardHud(run: object) {
      const told: HudMessage[] = [];
      uiSceneOn(run, "run", { row: false }).bridge.onScreen({ hud: (m) => void told.push(m) });
      const last = <K extends HudMessage["kind"]>(kind: K) =>
        told.filter((m): m is Extract<HudMessage, { kind: K }> => m.kind === kind).at(-1);
      const bars = () => ((last("bars") as { bars?: Bar[] } | undefined)?.bars ?? []).map((b) => [b.channel, b.fill]);
      const bar = () => (last("bar") as { bar?: unknown } | undefined)?.bar;
      return { bars, bar };
    }    
    it.each([
      ["dies", { current_health: 0 }, [["health", 0], ["mana", 0.25]]],
      ["escapes", { escape: true, current_health: 70 }, [["health", 0.7], ["mana", 0.25]]],
    ] as const)("should keep the bars up when the player %s, as that state drew them", (_, fields, want) => {
      const { run, labels } = barsOnStage();
      const hud = heardHud(run);
      run.handleGameStateUpdate(withMe(me()));
      run.handleGameStateUpdate(withMe(me(fields)));
      expect(labels()).toEqual(["HEALTH", "MANA"]);
      expect(hud.bars()).toEqual(want);
      // later states, whatever they say, change nothing
      run.handleGameStateUpdate(withMe(me({ ...fields, resource: { ...mana, current: 120 } })));
      expect(labels()).toEqual(["HEALTH", "MANA"]);
      expect(hud.bars()).toEqual(want);
    });

    it("should build them afresh, unfrozen, after a restart", () => {
      const { run } = barsOnStage();
      const hud = heardHud(run);
      run.handleGameStateUpdate(withMe(me()));
      run.handleGameStateUpdate(withMe(me({ current_health: 0 })));
      (run as unknown as { resetRun(end: "shutdown" | "destroy"): void }).resetRun("shutdown");
      run.handleGameStateUpdate(withMe(me({ current_health: 50 })));
      expect(hud.bars()).toEqual([["health", 0.5], ["mana", 0.25]]);
    });
  });

});

describe("BarrowspireScene ability bar (FS-Q18Q3 §E, §G, §L)", () => {
  type Resource = { kind: string; current: number; max: number; ability_cost: number; tree_ability_cost?: number };
  type Cooldown = { remaining: number; total: number };
  const stamina = (current: number): Resource => ({ kind: "stamina", current, max: 100, ability_cost: 25 });
  const me = (
    fields: {
      class?: string;
      resource?: Resource;
      escape?: boolean;
      current_health?: number;
      ability_cooldown?: Cooldown;
      passive_ranks?: Record<string, number>;
      tree_ability_cooldown?: Cooldown;
    } = {},
  ) => ({
    ...player("me", "Aldric", 130),
    resource: stamina(100),
    ...fields,
  });
  const withMe = (self: ReturnType<typeof me>): GameState =>
    ({ ...floorState(1), current_player: self, other_players: [player("ally", "Wenna", 160)] }) as GameState;

  interface Carded {
    leaveButton?: unknown;
    bindRunInput(): void;
    resetRun(end: "shutdown" | "destroy"): void;
  }

  function barOnStage() {
    const stage = onStage();
    const carded = stage.run as unknown as Carded;
    const cam = (stage.run.cameras as { main: { width: number; height: number } }).main;
    const pointerHandlers: Record<string, (...args: unknown[]) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: vi.fn() },
        on: (event: string, fn: () => void) => (pointerHandlers[event] = fn),
      },
    });
    const live = () => stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed);
    /** The live text showing `words` now (the stage keeps a text's content as it is set). */
    const said = (words: string) => live().find((m) => m.args[2] === words);
    const shown = () => barShownOver(carded);
    const rightClick = () =>
      pointerHandlers.pointerdown({
        x: 10,
        y: 10,
        button: 2,
        worldX: 400,
        worldY: 300,
        leftButtonDown: () => false,
        rightButtonDown: () => true,
      });
    const delayed = () =>
      (stage.run.time as { delayedCall: ReturnType<typeof vi.fn> }).delayedCall.mock.calls as [number, () => void][];
    return { ...stage, carded, cam, live, said, shown, rightClick, delayed };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["mage", "triple_fireball"],
    ["archer", "shadow_shot"],
  ])("should show the %s's ability on the bar at the bottom middle in a run", (cls, icon) => {
    const { run, said, shown } = barOnStage();
    run.handleGameStateUpdate(withMe(me({ class: cls })));
    expect(shown()?.ability.icon).toBe(icon);
    expect(said("Lv 10")).toBeDefined();
  });

  // FS-Q18Q3 R26, R40: the held 3 square rides the run's bar message, greyed by cost and cooldown by the
  // gate key 3's send reads, and held greyed with the rest at a death (R30)
  describe("the held 3 square (FS-Q18Q3 R26)", () => {
    const holding = (fields: Parameters<typeof me>[0] = {}) =>
      me({
        passive_ranks: { "warrior.t3": 1 },
        tree_ability_cooldown: { remaining: 0, total: 8 },
        resource: { ...stamina(100), tree_ability_cost: 40 },
        ...fields,
      });

    it("should send the warrior's Earthbreaker with its cost once tree_ability_cooldown is on the wire, the padlock gone", () => {
      const { run, shown, said } = barOnStage();
      run.handleGameStateUpdate(withMe(holding()));
      expect(shown()?.tree).toEqual({ locked: false, ability: "earthbreaker", greyed: false, cost: 40 });
      expect(shown()?.cooldowns.tree).toEqual({ remaining: 0, total: 8 });
      expect(said("Lv 10")).toBeUndefined();
      expect(said("40")).toBeDefined();
    });

  });

  // FS-3EBCA R10, now FS-TQZ5J R7, R15: a press on the corner row is the UI scene's, above the run,
  // and never reaches it, so the run's click path reads no rect of the row; FS-Q18Q3 R33: nor the bar's
  it("should read no corner row and no bar in its click path: both are the UI scene's (FS-TQZ5J R15; FS-Q18Q3 R33)", () => {
    const { run, carded, sent, rightClick } = barOnStage();
    run.handleGameStateUpdate(withMe(me()));
    carded.bindRunInput();
    (run as unknown as { corner: unknown }).corner = { covers: () => true };
    sent.mockClear();
    rightClick();
    expect(sent.mock.calls.some(([action]) => action === ActionType.CastSkill)).toBe(true);
  });

  // FS-84N1G R4; FS-Q18Q3 R42: the run tells the UI scene whether its bar is live, for the controls badge,
  // on each change: held at a death, it is no longer live
  it("should tell the UI scene its bar is live, and not at a death though it stays held, once each change", () => {
    const { run } = barOnStage();
    const told: boolean[] = [];
    (run as unknown as { ui: object }).ui = { ...NO_UI, abilityBar: (live: boolean) => void told.push(live) };
    run.handleGameStateUpdate(withMe(me()));
    run.handleGameStateUpdate(withMe(me()));
    run.handleGameStateUpdate(withMe(me({ current_health: 0 })));
    run.handleGameStateUpdate(withMe(me({ current_health: 0 })));
    expect(told).toEqual([true, false]);
  });

  it("should tell the next start's bar afresh after a restart", () => {
    const { run, carded } = barOnStage();
    const told: boolean[] = [];
    (run as unknown as { ui: object }).ui = { ...NO_UI, abilityBar: (live: boolean) => void told.push(live) };
    run.handleGameStateUpdate(withMe(me()));
    carded.resetRun("shutdown");
    run.handleGameStateUpdate(withMe(me()));
    expect(told).toEqual([true, true]);
  });

});

describe("BarrowspireScene level and experience (FS-BDA7X req 42, 43)", () => {
  const me = (level: number, experience: number, level_floor: number, next_level_at?: number) => ({
    id: "me",
    entity_id: "e_me",
    username: "Aldric",
    class: "warrior",
    position: at(130, 300),
    direction: { vx: 0, vy: 0, speed: 0 },
    escape: false,
    current_health: 100,
    max_health: 100,
    level,
    experience,
    level_floor,
    ...(next_level_at === undefined ? {} : { next_level_at }),
  });
  const withMe = (self: ReturnType<typeof me>): GameState =>
    ({ ...floorState(1), current_player: self }) as GameState;

  function onStage() {
    const scene = sceneOnStage();
    const cues = () =>
      scene.texts().filter((t) => /^Risen to level/.test(String(t.content)));
    const shown = (content: string) => scene.texts().some((t) => t.content === content);
    /** The bar's own end numeral reading `content`: 12 px, stroked in the marker stroke (§B.8). */
    const numeral = (content: string) =>
      scene
        .texts()
        .find(
          (t) =>
            t.content === content &&
            t.style.fontSize === "12px" &&
            t.style.stroke === toCss(palette.markerStroke),
        );
    return { ...scene, cues, shown, numeral };
  }

  it.each([
    ["dead", { current_health: 0 }],
    ["escaped", { escape: true }],
  ])("should keep the player's own bar while %s (FS-77DVN §C.14)", (_case, change) => {
    const show = vi.spyOn(ProgressHudClass.prototype, "show");
    const { run } = onStage();
    run.handleGameStateUpdate(withMe(me(2, 150, 100, 230)));
    run.handleGameStateUpdate(withMe({ ...me(2, 160, 100, 230), ...change }));
    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith({ level: 2, experience: 160, level_floor: 100, next_level_at: 230 });
    show.mockRestore();
  });

  it("should treat the first state after a restart as the baseline again", () => {
    const { run, cues } = onStage();
    run.handleGameStateUpdate(withMe(me(2, 150, 100, 230)));
    (run as unknown as { resetRun(end: "shutdown" | "destroy"): void }).resetRun("shutdown");
    // the restart, as the UI scene hears it: the run leaves and reports again, and the UI scene's level
    // bar is a new one (FS-TQZ5J § Change: Batch 5, R67)
    const { bridge } = uiSceneOn(run, "run", { row: false });
    const report = bridge.world!;
    bridge.left("run");
    bridge.report(report);
    run.handleGameStateUpdate(withMe(me(4, 400, 390, 600)));
    expect(cues()).toHaveLength(0);
  });
});

describe("BarrowspireScene drop piles (FS-4R9M9 req 46, 61)", () => {
  const blade = { item_id: "i1", entity_id: "ie1", name: "Notched Blade", quantity: 1, attack_power: 6 };
  const pile = (items: (typeof blade)[], x = 400) => ({
    container_id: "pc",
    entity_id: "pile1",
    kind: "drop_pile" as const,
    position: at(x, 300),
    is_open: true,
    items,
  });
  const withPile = (p: ReturnType<typeof pile> | null): GameState => {
    const state = floorState(1);
    return { ...state, containers: p ? [...state.containers, p] : state.containers };
  };

  function onStage() {
    const scene = sceneOnStage();
    const heaps = () => scene.stage.made.filter((m) => m.kind === "sprite" && m.args[2] === "drop_pile");
    const live = () => heaps().filter((m) => !m.destroyed);
    const chests = () =>
      scene.stage.made.filter((m) => m.kind === "sprite" && String(m.args[2]).startsWith("chest_"));
    return { ...scene, heaps, live, chests };
  }

  it.each([
    { when: "the pile leaves state", next: () => withPile(null) },
    { when: "the floor it lay on is left", next: () => floorState(2) },
  ])("should take the heap down when $when", ({ next }) => {
    const { run, live } = onStage();
    run.handleGameStateUpdate(withPile(pile([blade])));
    run.handleGameStateUpdate(next());
    expect(live()).toHaveLength(0);
  });

  it("should open the pile in the container view when a player beside it interacts", () => {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const { run } = onStage();
    const view = { entityId: null as string | null, open: vi.fn(), close: vi.fn(), setItems: vi.fn() };
    const scene = run as unknown as {
      containerView: typeof view;
      player?: unknown;
      playerPos?: { x: number; y: number };
      getNearbyChest(): { entityId: string } | null;
      toggleChest(id: string): void;
    };
    scene.containerView = view;
    scene.player = {};
    scene.playerPos = at(410, 300);
    run.handleGameStateUpdate(withPile(pile([blade])));

    const near = scene.getNearbyChest();
    expect(near?.entityId).toBe("pile1");
    scene.toggleChest(near!.entityId);

    expect(view.open).toHaveBeenCalledWith("pile1", "drop_pile");
    expect(view.setItems).toHaveBeenCalledWith([blade], undefined);
    vi.restoreAllMocks();
  });

  // FS-T60CR §B R8, §F R29a: a pile still holding currency is not empty
  it("should draw a pile holding only currency, offer it to the interact key, and show its currency in the view", () => {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const { run, live } = onStage();
    const view = { entityId: null as string | null, open: vi.fn(), close: vi.fn(), setItems: vi.fn() };
    const scene = run as unknown as {
      containerView: typeof view;
      player?: unknown;
      playerPos?: { x: number; y: number };
      getNearbyChest(): { entityId: string } | null;
      toggleChest(id: string): void;
    };
    scene.containerView = view;
    scene.player = {};
    scene.playerPos = at(410, 300);
    run.handleGameStateUpdate(withPile({ ...pile([]), currency: { gold: 9 } } as ReturnType<typeof pile>));

    expect(live()).toHaveLength(1);
    expect(scene.getNearbyChest()?.entityId).toBe("pile1");
    scene.toggleChest("pile1");
    expect(view.setItems).toHaveBeenCalledWith([], { gold: 9 });
    vi.restoreAllMocks();
  });

});

// FS-T60CR §B R8, §F R29a: the container view's take of a held gold or gem
describe("BarrowspireScene currency takes", () => {
  it("should send the container view's take as an interact naming the container and the part", () => {
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const { run } = sceneOnStage();
    const side = (run as unknown as { worldSide(): { answer(r: import("@/ui/uiBridge").UiRequest): void } }).worldSide();

    side.answer({ kind: "takeCurrency", entityId: "pile1", part: "gold" });

    expect(sent.mock.calls).toEqual([[ActionType.Interact, { entity_id: "pile1", currency: "gold" }]]);
    vi.restoreAllMocks();
  });
});

describe("BarrowspireScene sacks (FS-1D6BX §Requirements 12, 13, D2, D3)", () => {
  /** Floor 1 with its chest made a sack, or some kind this client does not know. */
  const withKind = (kind: string, is_open = false, items: unknown[] = []): GameState => {
    const state = floorState(1);
    return { ...state, containers: [{ ...state.containers[0], kind, is_open, items }] } as GameState;
  };
  function onStage() {
    const scene = sceneOnStage();
    const drawn = (prefix: string) =>
      scene.stage.made.filter((m) => m.kind === "sprite" && String(m.args[2]).startsWith(prefix));
    return { ...scene, drawn };
  }

  it.each([
    // E opens a hidden cache as a sack is opened (FS-0CQS4 §G R40)
    ["hidden_cache", "hidden_cache"],
  ])("should open a %s in the container view as a %s (FS-1D6BX §Requirements 15, D2)", (kind, opensAs) => {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const { run } = onStage();
    const view = { entityId: null as string | null, open: vi.fn(), close: vi.fn(), setItems: vi.fn() };
    const scene = run as unknown as { containerView: typeof view; toggleChest(id: string): void };
    scene.containerView = view;
    run.handleGameStateUpdate(withKind(kind));

    scene.toggleChest("c1");
    run.handleGameStateUpdate(withKind(kind, true));
    expect(view.open).toHaveBeenCalledWith("c1", opensAs);
    vi.restoreAllMocks();
  });

  // The coffer waits for the server: a shut container shows nothing until a state says it opened,
  // so a refused reach (a guarded chest) never flashes the coffer open and shut (FS-KE075 §J R60).
  describe("reaching for a shut container (FS-KE075 §J R60)", () => {
    const blade = { entity_id: "i1", name: "Blade" };
    /** The same state with the player in it, where the server has them: at `x` on the chest's row (the chest is at x 150). */
    const standing = (state: GameState, x: number): GameState =>
      ({ ...state, current_player: { ...player("me", "Aldric", x), position: at(x, 150) } }) as GameState;
    /** The chest reached for; `standingAt` puts the player in that first state, at that x. */
    function reached(is_open = false, standingAt?: number) {
      vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const { run } = onStage();
      const view = { entityId: null as string | null, open: vi.fn(), close: vi.fn(), setItems: vi.fn() };
      view.open.mockImplementation((id: string) => void (view.entityId = id));
      const scene = run as unknown as {
        containerView: typeof view;
        toggleChest(id: string): void;
        chestRefused(): void;
      };
      scene.containerView = view;
      const first = withKind("chest", is_open, is_open ? [blade] : []);
      run.handleGameStateUpdate(standingAt === undefined ? first : standing(first, standingAt));
      scene.toggleChest("c1");
      return { run, scene, view };
    }
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("should not open the coffer before the server says the chest opened", () => {
      const { run, view } = reached();
      expect(view.open).not.toHaveBeenCalled();
      run.handleGameStateUpdate(withKind("chest"));
      expect(view.open).not.toHaveBeenCalled();
    });

    it("should open the coffer with its contents on the state that shows the chest open", () => {
      const { run, view } = reached();
      run.handleGameStateUpdate(withKind("chest", true, [blade]));
      expect(view.open).toHaveBeenCalledTimes(1);
      expect(view.open).toHaveBeenCalledWith("c1", "chest");
      expect(view.setItems).toHaveBeenCalledWith([blade], undefined);
    });

    it("should give up the reach once the player walks off, so another's opening it later shows no coffer", () => {
      // the server drops an interact sent too soon after another without a word, so no refusal
      // ends that reach: walking out of reach of the chest does (FS-MQYEX R26)
      const { run, view } = reached(false, 150);
      run.handleGameStateUpdate(standing(withKind("chest"), 150));
      run.handleGameStateUpdate(standing(withKind("chest"), 211));
      run.handleGameStateUpdate(standing(withKind("chest", true, [blade]), 211));
      expect(view.open).not.toHaveBeenCalled();
    });

    it("should never open the coffer for a refused reach, even once another opens the chest", () => {
      const { run, scene, view } = reached();
      scene.chestRefused();
      run.handleGameStateUpdate(withKind("chest", true, [blade]));
      expect(view.open).not.toHaveBeenCalled();
    });
  });

});

describe("BarrowspireScene burning trails (FS-4R9M9 req 36, 56, 61)", () => {
  const trail = (entity_id: string, remaining = 3) => ({
    entity_id,
    from: at(200, 300),
    to: at(320, 300),
    half_width: 30,
    remaining,
  });
  const withTrails = (trails?: ReturnType<typeof trail>[], floor = 1): GameState =>
    ({ ...floorState(floor), ...(trails ? { trails } : {}) }) as GameState;

  function onStage() {
    const scene = sceneOnStage();
    const marks = (id: string) =>
      scene.stage.made.filter((m) => (m as Made & { name?: string }).name?.startsWith(`trail:${id}`));
    const live = (id: string) => marks(id).filter((m) => !m.destroyed);
    return { ...scene, marks, live };
  }

  it("should keep one trail's marks while it burns down, not build more", () => {
    const { run, marks } = onStage();
    run.handleGameStateUpdate(withTrails([trail("t1", 3)]));
    run.handleGameStateUpdate(withTrails([trail("t1", 2)]));
    run.handleGameStateUpdate(withTrails([trail("t1", 1)]));
    expect(marks("t1")).toHaveLength(2);
  });

  it("should put the trail out once it leaves state, the key gone with it", () => {
    const { run, live } = onStage();
    run.handleGameStateUpdate(withTrails([trail("t1"), trail("t2")]));
    run.handleGameStateUpdate(withTrails([trail("t2")]));
    expect(live("t1")).toHaveLength(0);
    expect(live("t2")).toHaveLength(2);
    run.handleGameStateUpdate(withTrails(undefined));
    expect(live("t2")).toHaveLength(0);
  });

  it("should forget the stopped run's trails, so the next start burns them fresh", () => {
    const { run, marks } = onStage();
    run.handleGameStateUpdate(withTrails([trail("t1")]));
    (run as unknown as { resetRun(end: "shutdown" | "destroy"): void }).resetRun("shutdown");
    run.handleGameStateUpdate(withTrails([trail("t1")]));
    // Phaser destroyed the stopped run's marks; the new run makes its own
    expect(marks("t1")).toHaveLength(4);
  });
});

describe("BarrowspireScene world theme (FS-8RBQY §A, §B)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"),
  );
  interface ThemedRun extends FloorRun {
    worldLook: unknown;
    perimeter?: Made[];
    buildings: { roof: unknown[] }[];
    currentBuilding: unknown;
    player?: unknown;
    playerPos?: { x: number; y: number };
    events: { emit(event: string): boolean };
    checkBuildingStatus(): void;
    createUI(): void;
  }
  /** A run on stage in a world theme, with the baked art or with none. */
  function themed(theme: "exterior" | "tower", baked = false) {
    const stage = sceneOnStage();
    const run = stage.run as unknown as ThemedRun;
    run.worldLook = WORLD_THEMES[theme];
    if (baked) run.art = new ArtLibrary(manifest, { warn: () => {} });
    return { ...stage, run };
  }

  it("should roof no tower room, baked or placeholder (R1)", () => {
    for (const baked of [false, true]) {
      const { run } = themed("tower", baked);
      run.handleGameStateUpdate(floorState(1));
      expect(run.buildings).toHaveLength(1);
      expect(run.buildings[0].roof).toEqual([]);
    }
  });

  it(
    "should darken the world outside a tower room the player enters, with the shared blackout (FS-9PN7X §D.5)",
    () => {
      const { run } = themed("tower");
      run.handleGameStateUpdate(floorState(1));
      Object.assign(run, { player: drawnPlayer(at(200, 180)), playerPos: { x: 200, y: 180 } });
      run.checkBuildingStatus();
      expect(run.currentBuilding).toBe(run.buildings[0]);
      const view = (run as unknown as { view?: { building?: { id: string } } }).view;
      expect(view?.building?.id).toBe((run.buildings[0] as unknown as { id: string }).id);
      expect("indoorMask" in run).toBe(false);
    },
  );

});

describe("BarrowspireScene Spire rooms: the blackout, the hide rule and room lights (FS-9PN7X §C, §D)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"),
  );
  type Point = { x: number; y: number };
  interface RoomRun extends FloorRun {
    worldLook: unknown;
    buildings: { id: string }[];
    currentBuilding?: { id: string };
    view?: { building?: { id: string } };
    player?: unknown;
    playerPos?: Point;
    watchedPlayerId?: string;
    fx?: unknown;
    chests: Map<string, { sprite: Made }>;
    switches: Map<string, { sprite: Made }>;
    escapeDoors: Map<string, { sprite: Made }>;
    stairs: { drawn: Map<string, { sprite: Made }> };
    otherPlayers: Map<string, Made>;
    otherPlayersLegs: Map<string, Made>;
    otherPlayersNameTexts: Map<string, Made>;
    teammateHealthBars: Map<string, { graphics: Made }>;
    events: { emit(event: string): boolean };
    checkBuildingStatus(): void;
    createUI(): void;
  }
  // floor 1's room (house h1) spans x 100–310, y 100–270; floor 2's, x 600–810
  const IN_ROOM = at(200, 180);
  const IN_HALL = at(200, 400);

  /** A tower run on stage, with the baked art or with none. */
  function spire(theme: "tower" | "exterior" = "tower", baked = false) {
    const stage = sceneOnStage();
    const run = stage.run as unknown as RoomRun;
    run.worldLook = WORLD_THEMES[theme];
    if (baked) run.art = new ArtLibrary(manifest, { warn: () => {} });
    return { ...stage, run };
  }
  /** The player stands at `pos`, drawn there, and the frame's inside test runs. */
  const standAt = (run: RoomRun, pos: Point) => {
    Object.assign(run, { player: drawnPlayer(pos), playerPos: { ...pos } });
    run.checkBuildingStatus();
  };
  /** Floor 1, its ghouls and an ally where asked. */
  const peopled = (monsters: Point[], ally?: Point): GameState => ({
    ...floorState(1),
    monsters: monsters.map((p, i) => ({ ...monster(`m${i}`, 0), position: p })),
    other_players: ally ? [{ ...player("ally", "Wenna", 0), position: ally }] : [],
  }) as GameState;

  it("should hide a monster standing in a room from a player in the halls, plate and all, with no blackout", () => {
    const { run, stage } = spire();
    run.handleGameStateUpdate(peopled([IN_ROOM, IN_HALL]));
    standAt(run, IN_HALL);

    const [inRoom, inHall] = stage.made.filter((m) => m.kind === "sprite" && m.args.length === 0);
    expect(inRoom.shown).toBe(false);
    expect(inHall.shown).toBe(true);
    const plates = stage.made.filter((m) => m.kind === "text" && String(m.args[2]).includes("Ghoul"));
    expect(plates[0].shown).toBe(false);
    expect(run.currentBuilding).toBeUndefined();
    expect(run.view?.building).toBeUndefined();
  });

  it("should darken everything but the room the player stands in, and hide the monster in the halls", () => {
    const { run, stage } = spire();
    run.handleGameStateUpdate(peopled([IN_ROOM, IN_HALL]));
    standAt(run, IN_ROOM);

    const [inRoom, inHall] = stage.made.filter((m) => m.kind === "sprite" && m.args.length === 0);
    expect(inRoom.shown).toBe(true);
    expect(inHall.shown).toBe(false);
    expect(run.currentBuilding).toBe(run.buildings[0]);
    expect(run.view?.building?.id).toBe(run.buildings[0].id);
  });

  it("should hide a teammate by the same rule: body, legs and name (§C.4)", () => {
    const { run } = spire();
    run.handleGameStateUpdate(peopled([], IN_ROOM));
    standAt(run, IN_HALL);
    expect(run.otherPlayers.get("ally")!.shown).toBe(false);
    expect(run.otherPlayersLegs.get("ally")!.shown).toBe(false);
    expect(run.otherPlayersNameTexts.get("ally")!.shown).toBe(false);
    // overhead player bars are off (FS-CH21F R14): there is no health bar to hide
    expect(run.teammateHealthBars.get("ally")).toBeUndefined();

    standAt(run, IN_ROOM);
    expect(run.otherPlayers.get("ally")!.shown).toBe(true);
    expect(run.otherPlayersLegs.get("ally")!.shown).toBe(true);
  });

  it("should never hide the player, who is in the room they stand in", () => {
    const { run } = spire();
    run.handleGameStateUpdate(floorState(1));
    const me = { ...drawnPlayer(IN_ROOM), setVisible: vi.fn() };
    Object.assign(run, { player: me, playerPos: { ...IN_ROOM } });
    run.checkBuildingStatus();
    expect(me.setVisible).not.toHaveBeenCalled();
  });

  it("should take no room for the player's once they have escaped: no blackout", () => {
    const { run } = spire();
    run.handleGameStateUpdate(floorState(1));
    Object.assign(run, { player: { visible: false }, playerPos: { ...IN_ROOM } });
    run.checkBuildingStatus();
    expect(run.currentBuilding).toBeUndefined();
    expect(run.view?.building).toBeUndefined();
  });

  // the owner, 「觀看時應該會跟被觀看的人一模壹樣的視野狀態」 (2026-11-14; FS-QPDKN § Change: The party death flow and
  // the spectate switcher): a spectator sees through the watched teammate's eyes, their room and all. It overrules
  // the old "player gone" rule that took no room while spectating (review round 1, I-9PN7X-3).
  it("should follow the watched teammate into their room: their building, them shown, the halls' monster hidden", () => {
    const { run, stage } = spire();
    run.handleGameStateUpdate(peopled([IN_HALL], IN_ROOM));
    Object.assign(run, { player: drawnPlayer(IN_HALL), playerPos: { ...IN_HALL }, watchedPlayerId: "ally" });
    run.checkBuildingStatus();
    expect(run.view?.building?.id).toBe("h1");
    expect(run.currentBuilding).toBe(run.buildings[0]);
    expect(run.otherPlayers.get("ally")!.shown).not.toBe(false);
    const [inHall] = stage.made.filter((m) => m.kind === "sprite" && m.args.length === 0);
    expect(inHall.shown).toBe(false);
  });

  it("should clear the blackout on a climb and raise it around the new floor's room (§D.8)", () => {
    const { run } = spire();
    run.handleGameStateUpdate(floorState(1));
    standAt(run, IN_ROOM);
    expect(run.view?.building?.id).toBe("h1");

    run.handleGameStateUpdate(floorState(2));
    // the new floor starts with the player outside every room
    expect(run.currentBuilding).toBeUndefined();
    expect(run.view?.building).toBeUndefined();

    standAt(run, at(700, 180));
    expect(run.view?.building?.id).toBe("h2");
    expect(run.currentBuilding).toBe(run.buildings[0]);
  });

  it("should let go of the blackout with the run, so the next start makes its own", () => {
    const { run } = spire();
    run.handleGameStateUpdate(floorState(1));
    standAt(run, IN_ROOM);
    (run as unknown as { resetRun(end: "shutdown" | "destroy"): void }).resetRun("shutdown");
    expect(run.view).toBeUndefined();
    expect(run.currentBuilding).toBeUndefined();
  });
});

describe("BarrowspireScene Spire closed rooms: exteriors, caps, room doors and the silhouette (FS-9PN7X §B, §E)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"),
  );
  type Point = { x: number; y: number };
  interface ClosedRun extends FloorRun {
    worldLook: unknown;
    buildings: { id: string }[];
    currentBuilding?: { id: string };
    perimeter?: Made[];
    player?: unknown;
    playerPos?: Point;
    watchedPlayerId?: string;
    lastGameState?: GameState;
    occluders: { size: number; items: { sprite: Made }[] };
    view: { drawn: { house: { id: string }; shared: Made[]; interior: Made[]; exterior: Made[] }[] };
    walls: Map<string, { pieces: Made[] }>;
    serverDoors: Map<string, { sprite?: Made }>;
    checkBuildingStatus(): void;
  }
  // room r1 spans x 100–340, y 100–300 in 20 px walls, an 80 px door gap in its south wall, as the
  // server builds a room (`AddBuilding`); room r2 stands beside it, and a wall of no room in the halls
  const IN_ROOM = at(220, 200);
  const IN_HALL = at(220, 420);
  const BEHIND = at(220, 60);
  // nearer the viewer than every room's footprint: nothing of them can cover the player
  const IN_FRONT = at(400, 800);
  const room = (id: string, x: number, prefix: string) => {
    const side = (240 - 80) / 2;
    return [
      { entity_id: `${prefix}n`, house_id: id, position: at(x, 100), width: 240, height: 20 },
      { entity_id: `${prefix}w`, house_id: id, position: at(x, 100), width: 20, height: 200 },
      { entity_id: `${prefix}e`, house_id: id, position: at(x + 220, 100), width: 20, height: 200 },
      { entity_id: `${prefix}sl`, house_id: id, position: at(x, 280), width: side, height: 20 },
      { entity_id: `${prefix}sr`, house_id: id, position: at(x + side + 80, 280), width: side, height: 20 },
    ];
  };
  const HALL_WALL = { entity_id: "hall", house_id: "", position: at(100, 500), width: 300, height: 20 };
  /** A floor of two closed rooms, r1's door open or shut, r2's shut. */
  const rooms = (open: boolean, floor = 1): GameState => {
    const x = floor === 1 ? 100 : 600;
    return {
      ...floorState(floor),
      walls: [...room(`r1_${floor}`, x, `a${floor}`), ...room(`r2_${floor}`, x + 400, `b${floor}`), HALL_WALL],
      doors: [
        { entity_id: `d1_${floor}`, position: at(x + 80, 280), width: 80, height: 20, is_open: open },
        { entity_id: `d2_${floor}`, position: at(x + 480, 280), width: 80, height: 20, is_open: false },
      ],
    } as GameState;
  };

  function spire() {
    const stage = sceneOnStage();
    const run = stage.run as unknown as ClosedRun;
    run.worldLook = WORLD_THEMES.tower;
    run.art = new ArtLibrary(manifest, { warn: () => {} });
    const sheetOf = (m: Made) => String(m.args[3] ?? "").split("/")[0];
    /** Live sprites drawn from sheets the test matches. */
    const drawn = (match: RegExp) =>
      stage.stage.made.filter((m) => m.kind === "sprite" && !m.destroyed && match.test(sheetOf(m)));
    return { ...stage, run, drawn, sheetOf };
  }
  /** The player drawn at `pos`, as a body the silhouette can copy, and the frame's inside test. */
  const standAt = (run: ClosedRun, pos: Point) => {
    Object.assign(run, { player: drawnPlayer(pos), playerPos: { ...pos } });
    run.checkBuildingStatus();
  };
  const shown = (ms: Made[]) => ms.length > 0 && ms.every((m) => m.shown !== false);
  const hiddenAll = (ms: Made[]) => ms.length > 0 && ms.every((m) => m.shown === false);

  it("should hide all scenery outside the player's room by footprint: other rooms, their doors, hall walls, the perimeter", () => {
    const { run, drawn } = spire();
    run.handleGameStateUpdate(rooms(false));
    standAt(run, IN_HALL);
    const hall = run.walls.get("hall")!.pieces;
    expect(shown(hall)).toBe(true);
    expect(shown(run.perimeter!)).toBe(true);

    standAt(run, IN_ROOM);
    expect(hiddenAll(hall)).toBe(true);
    expect(hiddenAll(run.perimeter!)).toBe(true);
    // r2's shut door is outside the room; r1's is in its wall and shows
    const doors = drawn(/^door_x$/);
    expect(doors.filter((m) => m.shown !== false)).toHaveLength(1);
  });

  it("should silhouette the player behind a room, and never inside one or once dead", () => {
    const { run, stage } = spire();
    run.handleGameStateUpdate(rooms(false));
    const silhouette = () => stage.made.filter((m) => m.kind === "image" && m.args[2] === "__DEFAULT");

    standAt(run, BEHIND);
    // one silhouette: its body's copy, and its head's for a layered figure (FS-4X983 R20)
    expect(silhouette()).toHaveLength(2);
    expect(silhouette()[0].shown).toBe(true);

    standAt(run, IN_FRONT);
    expect(silhouette()[0].shown).toBe(false);

    standAt(run, IN_ROOM);
    expect(silhouette()[0].shown).toBe(false);

    run.lastGameState = { ...rooms(false), current_player: { ...player("me", "Aldric", 0), current_health: 0 } } as GameState;
    standAt(run, BEHIND);
    expect(silhouette()[0].shown).toBe(false);
  });

});

describe("BarrowspireScene floor bands, run dressing, light budget and stairs (FS-8RBQY §C, §E)", () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"),
  );  interface BandRun extends FloorRun {
    worldLook: unknown;
    dressing?: (Made & { calls: string[] })[];
    stairs: { drawn: Map<string, { sprite: Made }> };
    occluders: { size: number; items: { sprite: unknown }[] };
  }
  function banded(theme: "exterior" | "tower", baked = true) {
    const stage = sceneOnStage();
    const run = stage.run as unknown as BandRun;
    run.worldLook = WORLD_THEMES[theme];
    if (baked) run.art = new ArtLibrary(manifest, { warn: () => {} });
    return { ...stage, run };
  }
  /** Sprites drawn from a sheet: their frame names start with it. */
  const drawnFrom = (made: Made[], sheet: string) =>
    made.filter((m) => m.kind === "sprite" && String(m.args[3] ?? "").startsWith(`${sheet}/`));
  /** The stairs' pool: the manifest's radius, a touch brighter than a prop light. */
  const stairsPool = (lights: unknown[]) =>
    lights.filter((l) => {
      const { radius, intensity } = l as { radius: number; intensity: number };
      return radius === manifest.sheets.stairs_spiral.light.radius && intensity > 0.7;
    });

  it("should take a floor's dressing down on a climb, and strew the next band's", () => {
    const { run } = banded("tower");
    run.handleGameStateUpdate(floorState(1));
    const floorOne = run.dressing!;
    run.handleGameStateUpdate(floorState(3));
    expect(floorOne.every((m) => m.destroyed)).toBe(true);
    expect(run.dressing).not.toBe(floorOne);
    expect(run.dressing!.length).toBeGreaterThan(0);
  });

  it(
    "should draw the tower floor's stairs as the baked spiral, an occluder in its own pool (§E)",
    () => {
      const { run, stage, lights } = banded("tower");
      run.handleGameStateUpdate(floorState(1));
      const spiral = drawnFrom(stage.made, "stairs_spiral");
      expect(spiral).toHaveLength(1);
      const sprite = run.stairs.drawn.get("st1")!.sprite;
      expect(run.occluders.items.some((o) => o.sprite === sprite)).toBe(true);
      expect(stairsPool(lights)).toHaveLength(1);
      // stamped once per floor build, not per broadcast
      run.handleGameStateUpdate(floorState(1));
      expect(stairsPool(lights)).toHaveLength(1);
    },
  );

});

describe("BarrowspireScene settlement record (FS-GV8WN R21–R24)", () => {
  const hub = { session_id: "hub-1", world_type: "hub" as const };
  type SettlementPayload = import("@/assets/types/client").SettlementPayload;

  const settlement = (fields: Partial<SettlementPayload> = {}): SettlementPayload => ({
    outcome: "escaped",
    carried: [{ item_id: "i1", entity_id: "e1", name: "Iron Blade", quantity: 1, found: true }],
    lost: [{ item_id: "i2", entity_id: "e2", name: "Health Potion", quantity: 1, reason: "consumed" }],
    experience_gained: 40,
    level_before: 2,
    level_after: 2,
    kills: 3,
    seconds_in_run: 80,
    status: "pending",
    ...fields,
  });

  /** What the scene holds for a settled player's record and the run's end. */
  interface Settling {
    resultHold: import("@/components/resultHold").ResultHold;
    record?: unknown;
    showSettlement(payload: SettlementPayload): void;
    endRun(): void;
    leaveRefused(): void;
    init(): void;
    events: Emitter;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };

  function settlingOnStage(me = player("me", "Aldric", 130, escaped)) {
    const stage = onStage();
    const start = vi.fn();
    Object.assign(stage.run, { scene: { start } });
    stage.run.handleGameStateUpdate(partyState(me));
    const run = stage.run as unknown as Settling;
    const live = () => stage.stage.made.filter((m) => !m.destroyed);
    const shown = () => live().filter((m) => m.kind === "text").map((m) => String(m.args[2]));
    const hit = (name: string) => live().find((m) => (m as { name?: string }).name === name);
    const press = (name: string) => hit(name)?.handlers.pointerdown();
    const held = () => {
      const apply = vi.fn();
      const isHeld = run.resultHold.hold(hub, apply);
      return { isHeld, apply };
    };
    return { ...stage, run, start, shown, hit, press, held };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // the server names the run a record settles; a late confirmation of an earlier run, landing in
  // this one, is not this run's record (FS-GV8WN R20)
  it("should ignore a settlement naming another run, and take one naming this run", () => {
    const { run } = settlingOnStage();
    (run as unknown as { sessionID?: string }).sessionID = "run-2";
    run.showSettlement(settlement({ run_id: "run-1" }));
    expect(run.record).toBeUndefined();
    run.showSettlement(settlement({ run_id: "run-2" }));
    expect(run.record).toBeDefined();
  });

  // FS-TQZ5J § Change: Phase 3 (I-TQZ5J-15, R52, R57): the UI scene draws the record; the run hands it
  // its view and open state through the bridge, and answers its Close
  it("should hand the UI scene its record as data, up on the first and down on its Close's request", () => {
    const { run } = settlingOnStage();
    const { bridge } = uiSceneOn(run, "run", { row: false });
    const told: { view: { status: { text: string } }; open: boolean }[] = [];
    bridge.onScreen({ record: (shown) => void (shown && told.push(shown as never)) });

    run.showSettlement(settlement());
    run.showSettlement(settlement({ status: "confirmed" }));
    bridge.request({ kind: "close", window: "record" });

    expect(told.map((t) => [t.view.status.text, t.open])).toEqual([
      ["Settling…", true],
      ["Settled", true],
      ["Settled", false],
    ]);
  });

  it("should leave a closed record closed when the confirmed copy arrives, and show it on reopening", () => {
    const { run, shown, press } = settlingOnStage();
    run.showSettlement(settlement());
    press("close-the-record");
    run.showSettlement(settlement({ status: "confirmed" }));
    expect(shown()).not.toContain("Settled");
    press("settlement");
    expect(shown()).toContain("Settled");
  });

  // FS-QPDKN § Change: The party death flow and the spectate switcher, R154: no SETTLEMENT by the dead
  // player's card; it comes with the spectate controls (R158)
  it("should give a dead player no Settlement button while the card's Watch and Leave stand", () => {
    const { run, hit } = settlingOnStage(player("me", "Aldric", 130, dead));
    run.showSettlement(settlement({ outcome: "died" }));
    expect(hit("settlement")).toBeUndefined();
    expect(hit("watch-the-delve")).toBeDefined();
    expect(hit("leave-the-barrow")).toBeDefined();
  });

  it("should close from its Close button and reopen from the Settlement button", () => {
    const { run, shown, press } = settlingOnStage();
    run.showSettlement(settlement());
    press("close-the-record");
    expect(shown()).not.toContain("Iron Blade");
    press("settlement");
    expect(shown()).toContain("Iron Blade");
    // the button toggles: pressed again with the record up, it closes it
    press("settlement");
    expect(shown()).not.toContain("Iron Blade");
  });

  // R23: the run's end (end_game + world_entered(hub)) waits on an open record
  it("should hold the hub at the run's end while the record is open, until it is closed", () => {
    const { run, press, held, sent, start } = settlingOnStage();
    run.showSettlement(settlement());
    run.endRun();
    const { isHeld, apply } = held();
    expect(isHeld).toBe(true);
    expect(apply).not.toHaveBeenCalled();

    press("close-the-record");

    expect(apply).toHaveBeenCalledWith(hub);
    // client-only: nothing goes to the server, and the switch is the handler's, not the scene's
    expect(sent).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("should let the hub in at once at the run's end when the record is closed", () => {
    const { run, press, held } = settlingOnStage();
    run.showSettlement(settlement());
    press("close-the-record");
    run.endRun();
    expect(held().isHeld).toBe(false);
  });

  it("should not hold the hub a Leave asks for, with the record open", () => {
    const { run, press, held, sent } = settlingOnStage(player("me", "Aldric", 130, dead));
    run.showSettlement(settlement({ outcome: "died" }));
    press("leave-the-barrow");
    expect(sent).toHaveBeenCalledWith(ActionType.LeaveRun, {});
    expect(held().isHeld).toBe(false);
  });

  // R23: reopening the record while a Leave is on its way must not hold the town the player chose
  it("should not hold the hub a pending Leave asks for when the record is reopened", () => {
    const { run, press, held } = settlingOnStage();
    run.showSettlement(settlement());
    press("close-the-record");
    press("leave-the-barrow");
    press("settlement");
    expect(held().isHeld).toBe(false);
  });

  it("should hold the hub again if the Leave is refused while the record is open", () => {
    const { run, press, held } = settlingOnStage(player("me", "Aldric", 130, dead));
    run.showSettlement(settlement({ outcome: "died" }));
    press("leave-the-barrow");
    run.leaveRefused();
    expect(held().isHeld).toBe(true);
  });

  it("should let a hub held after a refused Leave in from the record's Close once the run has ended", () => {
    const { run, press, held, sent } = settlingOnStage();
    run.showSettlement(settlement());
    press("leave-the-barrow");
    run.leaveRefused();
    run.endRun();
    const { isHeld, apply } = held();
    expect(isHeld).toBe(true);
    // the row is down with the run's end: the record's Close is the way through
    press("close-the-record");
    expect(apply).toHaveBeenCalledWith(hub);
    expect(sent.mock.calls.filter(([action]) => action === ActionType.LeaveRun)).toHaveLength(1);
  });

  // The held hub a Leave lets in is applied through switchWorld, whose stop is synchronous: the
  // scene has stopped (resetRun) before the release returns, and the Leave must not then send
  // leave_run from the hub or leave its pending flag on the stopped scene for the next run.
  it("should send nothing and leave no Leave pending when the Leave's release stops the scene", () => {
    const { run, held, sent } = settlingOnStage(player("me", "Aldric", 130, dead));
    run.init();
    run.showSettlement(settlement({ outcome: "died" }));
    run.endRun();
    held();
    const stopped = vi.fn(() => run.events.emit("shutdown"));
    run.resultHold.hold(hub, stopped);

    // the menu's Leave, or the dead player's card
    (run as unknown as { leaveTheBarrow(): void }).leaveTheBarrow();

    expect(stopped).toHaveBeenCalledWith(hub);
    expect(sent.mock.calls.filter(([action]) => action === ActionType.LeaveRun)).toEqual([]);
    expect((run as unknown as { leavePending: boolean }).leavePending).toBe(false);
  });

  // a run still loading has not heard its end (end_game is held until create), so only the hub the
  // release let in says the Leave is done
  it("should send no leave_run when the Leave lets a held hub in before the run knows it ended", () => {
    const { run, sent } = settlingOnStage();
    run.init();
    run.resultHold.raise();
    run.resultHold.hold(hub, () => run.events.emit("shutdown"));

    (run as unknown as { leaveTheBarrow(): void }).leaveTheBarrow();

    expect(sent.mock.calls.filter(([action]) => action === ActionType.LeaveRun)).toEqual([]);
    expect((run as unknown as { leavePending: boolean }).leavePending).toBe(false);
  });

  it("should start each run with no Leave pending, whatever the last one left", () => {
    const { run } = settlingOnStage();
    (run as unknown as { leavePending: boolean }).leavePending = true;

    run.init();

    expect((run as unknown as { leavePending: boolean }).leavePending).toBe(false);
  });

  // R24: the record replaces the FS-QPDKN result card
  it("should put up no result card when the run ends", () => {
    const { run, shown, stage } = settlingOnStage();
    const before = stage.made.length;
    run.endRun();
    expect(stage.made.length).toBe(before);
    expect(shown().some((t) => /escaped!|you fell|you live|return to the hub/i.test(t))).toBe(false);
  });

  // R22: entering any other world stops the run scene, and the record goes with it
  it("should forget the record and the held world when the scene stops", () => {
    const { run } = settlingOnStage();
    run.init();
    run.showSettlement(settlement());
    run.endRun();
    const apply = vi.fn();
    run.resultHold.hold(hub, apply);

    run.events.emit("shutdown");

    run.resultHold.release();
    expect(apply).not.toHaveBeenCalled();
    expect(run.resultHold.hold(hub, vi.fn())).toBe(false);
    expect(run.record).toBeUndefined();
  });
});

// The run's end pops up with the ESC menu's popup sound, and its buttons sound as the menus' do
// (FS-WDM0X § Change: Menu, dialog and notice sounds, § Pass 2b: the run's end, E1–E7; I-WDM0X-9)
describe("BarrowspireScene the run's end closes the party panel and the windows (FS-TQZ5J § Change: Phase 2, Amendment B1; Phase 3, R58)", () => {
  type SettlementPayload = import("@/assets/types/client").SettlementPayload;
  const settlement = (fields: Partial<SettlementPayload> = {}): SettlementPayload => ({
    outcome: "died",
    carried: [{ item_id: "i1", entity_id: "e1", name: "Iron Blade", quantity: 1, found: true }],
    lost: [],
    experience_gained: 40,
    level_before: 2,
    level_after: 2,
    kills: 3,
    seconds_in_run: 80,
    status: "pending",
    ...fields,
  });

  /** What the scene holds for the run's end. */
  interface Ending {
    sessionID?: string;
    showSettlement(payload: SettlementPayload): void;
    endRun(): void;
    leaveRefused(): void;
    relayoutHud(): void;
    containerView: object;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };
  const me = (fields: { escape?: boolean; current_health?: number }) => player("me", "Aldric", 130, fields);
  const ally = (fields: { escape?: boolean; current_health?: number } = {}) => player("ally", "Wenna", 160, fields);

  function endOnStage() {
    const stage = onStage();
    Object.assign(stage.run, { scene: { start: vi.fn() } });
    const run = stage.run as unknown as Ending;
    // the satchel's own re-layout is ContainerView's test
    Object.assign(run.containerView, { relayout: vi.fn() });
    const heard = hearOn(stage.run as unknown as Record<string, unknown>);
    /** A tick with this player as `mine` and the rest of the party as `others`. */
    const tick = (mine: ReturnType<typeof player>, ...others: ReturnType<typeof player>[]) =>
      stage.run.handleGameStateUpdate({ ...partyState(mine), other_players: others } as GameState);
    const hit = (name: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === name && !m.destroyed);
    const press = (name: string) => hit(name)!.handlers.pointerdown();
    const over = (name: string) => hit(name)!.handlers.pointerover();
    const shown = () =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    /** A resize: the HUD laid out again at a new width, and back. */
    const resize = () => {
      viewport.set({ width: 1000, height: 600, renderScale: 1 });
      run.relayoutHud();
      viewport.set({ width: 800, height: 600, renderScale: 1 });
      run.relayoutHud();
    };
    return { ...stage, run, heard, tick, hit, press, over, shown, resize };
  }

  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    vi.restoreAllMocks();
  });

  // the owner, 2026-11-14 (「Auto-close the party panel when the card appears」): the panel draws over the
  // end's pieces now, so the end's first popup shuts it, silently (FS-WDM0X S4)
  describe("the run's end closes the party panel (FS-TQZ5J § Change: Phase 2, Amendment B1, R47)", () => {
    /** The run's end on stage with the UI scene's party panel over it, on the app's party store, open. */
    function endWithPanel() {
      const env = endOnStage();
      const party = partyPanelOver(env.run, "run", (w) => partyPanelOn(w.blocked, w.wrapper, usePartyStore));
      party.pressT();
      expect(party.panel.isOpen()).toBe(true);
      env.heard();
      return { ...env, party };
    }

    afterEach(() => usePartyStore.setState({ panelOpen: false }));

    it.each([
      ["a solo death", dead, "died"],
      ["a solo escape", escaped, "escaped"],
    ] as const)("should close it as the record opens on %s, with the end's dialog_open alone", (_case, fields, outcome) => {
      const { run, heard, tick, party } = endWithPanel();
      tick(me(fields));
      run.showSettlement(settlement({ outcome }));
      expect(party.panel.isOpen()).toBe(false);
      expect(heard()).toEqual(["dialog_open"]);
    });

    it("should close it as the card appears for a death with a teammate in play, the record after it closing nothing", () => {
      const { run, heard, tick, party } = endWithPanel();
      tick(me({}), ally());
      tick(me(dead), ally());
      expect(party.panel.isOpen()).toBe(false);
      expect(heard()).toEqual(["dialog_open"]);

      // reopened between the card and the record: the end popped up once
      party.pressT();
      expect(heard()).toEqual(["party_open"]);
      run.showSettlement(settlement());
      expect(party.panel.isOpen()).toBe(true);
      expect(heard()).toEqual([]);
    });

    // § Change: Phase 3, R58 (the review of phase 3, MED-3): the run asks the UI scene to clear its moved
    // windows as the end pops up, so their grounds take no press meant for the end's buttons; silently
    // (FS-WDM0X S4), once
    describe("and the moved windows with it (FS-TQZ5J § Change: Phase 3, R58)", () => {
      /** The run's end on stage with the UI scene's gear overlay, container view and controls panel open over it. */
      function endWithWindows() {
        const env = endWithPanel();
        const open = { inventory: false, character: false, container: undefined as string | undefined };
        gearOver(env.run, "run", () => ({
          gear: {
            isInventoryOpen: () => open.inventory,
            isCharacterOpen: () => open.character,
            stashOpen: () => false,
            toggle: () => (open.inventory = !open.inventory),
            toggleCharacter: () => (open.character = !open.character),
            hide: () => {
              const was = open.inventory || open.character;
              open.inventory = open.character = false;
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
          container: {
            get isOpen() {
              return open.container !== undefined;
            },
            get entityId() {
              return open.container;
            },
            open: (id: string) => void (open.container = id),
            close: () => void (open.container = undefined),
            closeNow: () => void (open.container = undefined),
            setItems: () => {},
            lootFirst: () => {},
            pointerMove: () => {},
            pointerDown: () => false,
            owns: () => false,
            relayout: () => {},
            destroy: () => {},
          },
        }));
        const side = uiSceneOn(env.run, "run", { row: false });
        /** The gear's two panels, the container view and the controls panel, opened as the player opens them. */
        const reopen = () => {
          side.gearKey("inventory");
          side.gearKey("character");
          side.bridge.container({ kind: "open", entityId: "chest-1", container: "chest" });
          side.controls.toggle();
        };
        const standing = () => ({
          inventory: side.gear.isInventoryOpen(),
          character: side.gear.isCharacterOpen(),
          container: side.bridge.ui.container,
          controls: side.controls.isOpen(),
        });
        const ALL_OPEN = { inventory: true, character: true, container: "chest-1", controls: true };
        const NONE_OPEN = { inventory: false, character: false, container: undefined, controls: false };
        return { ...env, reopen, standing, ALL_OPEN, NONE_OPEN };
      }

      it.each([
        ["a solo death", dead, "died"],
        ["a solo escape", escaped, "escaped"],
      ] as const)("should close them as the record opens on %s, with the end's dialog_open alone", (_case, fields, outcome) => {
        const { run, heard, tick, reopen, standing, ALL_OPEN, NONE_OPEN } = endWithWindows();
        tick(me(fields));
        reopen();
        expect(standing()).toEqual(ALL_OPEN);
        heard();
        run.showSettlement(settlement({ outcome }));
        expect(standing()).toEqual(NONE_OPEN);
        expect(heard()).toEqual(["dialog_open"]);
      });

      // the review of phase 3 (MED-2): an escaped player whose teammate is still in play is offered
      // WATCH THE DELVE and LEAVE THE BARROW in the row with no card and no record yet: the windows open
      // at the door step aside then too, playing nothing; dialog_open waits for the end. FS-84N1G R21 (the
      // integrator): the party panel closes there too, silently, as R47 closes it at the end
      it("should close them and the party panel as an escape with a teammate in play offers WATCH and LEAVE, silently", () => {
        const { tick, heard, reopen, standing, party, NONE_OPEN } = endWithWindows();
        tick(me({}), ally());
        reopen();
        heard();
        tick(me(escaped), ally());
        expect(standing()).toEqual(NONE_OPEN);
        expect(party.panel.isOpen()).toBe(false);
        expect(heard()).toEqual([]);
      });

    });
  });
});

// The owner, 2026-11-14: a player who dies while a teammate is still in play sees only the settlement record;
// its CLOSE brings the card with WATCH and LEAVE, and no SETTLEMENT stands while it is up (FS-QPDKN § Change:
// The party death flow and the spectate switcher, R150–R156; I-QPDKN-12)
describe("BarrowspireScene the party death flow (FS-QPDKN § Change: The party death flow and the spectate switcher)", () => {
  type SettlementPayload = import("@/assets/types/client").SettlementPayload;
  const settlement = (fields: Partial<SettlementPayload> = {}): SettlementPayload => ({
    outcome: "died",
    carried: [{ item_id: "i1", entity_id: "e1", name: "Iron Blade", quantity: 1, found: true }],
    lost: [],
    experience_gained: 40,
    level_before: 2,
    level_after: 2,
    kills: 3,
    seconds_in_run: 80,
    status: "pending",
    ...fields,
  });

  interface Dying {
    showSettlement(payload: SettlementPayload): void;
    endRun(): void;
    relayoutHud(): void;
    resultHold: import("@/components/resultHold").ResultHold;
    watchedPlayerId?: string;
    cycleWatched(step: 1 | -1): void;
    containerView: object;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };
  const me = (fields: { escape?: boolean; current_health?: number } = {}) => player("me", "Aldric", 130, fields);
  const ally = (fields: { escape?: boolean; current_health?: number } = {}) => player("ally", "Wenna", 160, fields);
  const brom = (fields: { escape?: boolean; current_health?: number } = {}) => player("brom", "Brom", 200, fields);

  function dyingOnStage() {
    const stage = onStage();
    Object.assign(stage.run, { scene: { start: vi.fn() } });
    const run = stage.run as unknown as Dying;
    Object.assign(run.containerView, { relayout: vi.fn() });
    const heard = hearOn(stage.run as unknown as Record<string, unknown>);
    const tick = (mine: ReturnType<typeof player>, ...others: ReturnType<typeof player>[]) =>
      stage.run.handleGameStateUpdate({ ...partyState(mine), other_players: others } as GameState);
    const hit = (name: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === name && !m.destroyed);
    const press = (name: string) => hit(name)!.handlers.pointerdown();
    const release = (name: string) => hit(name)!.handlers.pointerup();
    const over = (name: string) => hit(name)!.handlers.pointerover();
    const shown = () =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    const card = () => shown().some((t) => /barrow keeps you/i.test(t));
    const record = () => shown().includes("FALLEN IN THE BARROW") || shown().includes("ESCAPED THE BARROW");
    /** The death as the server sends it: the record on the tick, the state that shows it after (FS-GV8WN R19). */
    const die = (...others: ReturnType<typeof player>[]) => {
      tick(me(), ...others);
      heard();
      run.showSettlement(settlement());
      tick(me(dead), ...others);
    };
    return { ...stage, run, heard, tick, hit, press, release, over, shown, card, record, die };
  }

  afterEach(() => {
    viewport.set({ width: 800, height: 600, renderScale: 1 });
    vi.restoreAllMocks();
  });

  describe("the record first, its CLOSE brings the card (R151–R156; I-QPDKN-12)", () => {
    it("should bring no card on CLOSE once nobody is left in play, nor once the run has ended", () => {
      const lonely = dyingOnStage();
      lonely.die(ally());
      lonely.tick(me(dead), ally(escaped));
      lonely.heard();
      lonely.press("close-the-record");
      expect(lonely.card()).toBe(false);
      expect(lonely.heard()).toEqual(["menu_click"]);

      const ended = dyingOnStage();
      ended.die(ally());
      ended.run.endRun();
      ended.heard();
      ended.press("close-the-record");
      expect(ended.card()).toBe(false);
      expect(ended.heard()).toEqual(["menu_click"]);
    });

    it.each([
      ["a solo death", dead, "died"],
      ["a solo escape", escaped, "escaped"],
    ] as const)("should keep %s as today: the record alone, its CLOSE menu_click and no card", (_case, fields, outcome) => {
      const { tick, run, heard, press, card, record } = dyingOnStage();
      tick(me());
      heard();
      run.showSettlement(settlement({ outcome }));
      tick(me(fields));
      expect(record()).toBe(true);
      expect(heard()).toEqual(["dialog_open"]);
      press("close-the-record");
      expect(card()).toBe(false);
      expect(heard()).toEqual(["menu_click"]);
    });

  });

  describe("the spectate controls (R157–R167; I-QPDKN-13)", () => {
    /** The death, its record closed, the card's WATCH pressed: spectating `first` of `others`. */
    function watching(...others: ReturnType<typeof player>[]) {
      const env = dyingOnStage();
      const party = others.length ? others : [ally()];
      env.die(...party);
      env.press("close-the-record");
      env.press("watch-the-delve");
      return { ...env, party };
    }
    const switcherAt = (env: ReturnType<typeof dyingOnStage>) =>
      (env.run as unknown as { switcher?: { piece: { rect(): { x: number; y: number; width: number; height: number } } } }).switcher?.piece.rect();
    const names = (env: ReturnType<typeof dyingOnStage>) =>
      env.stage.made.filter((m) => m.kind === "text" && !m.destroyed && isSwitcherWords(m)).map((m) => String(m.args[2]));

    it("should walk the whole flow: death, the record alone, CLOSE, the card without SETTLEMENT, WATCH, the row and the switcher", () => {
      const env = dyingOnStage();
      env.die(ally());
      expect([env.record(), env.card(), env.hit("settlement")]).toEqual([true, false, undefined]);
      env.press("close-the-record");
      expect([env.record(), env.card(), env.hit("settlement")]).toEqual([false, true, undefined]);
      env.heard();
      env.press("watch-the-delve");
      expect(env.heard()).toEqual(["menu_click"]);
      expect(env.card()).toBe(false);
      expect(env.run.watchedPlayerId).toBe("ally");
      expect(env.hit("leave-the-barrow")).toBeDefined();
      expect(env.hit("settlement")).toBeDefined();
      // the switcher names the watched teammate
      expect(names(env)).toEqual(["Wenna"]);
      expect(env.shown().some((t) => /Tab: next/i.test(t))).toBe(false);
      expect(env.hit("watch-previous")).toBeDefined();
      expect(env.hit("watch-next")).toBeDefined();
      // one LEAVE only: the corner button is gone
      expect(env.stage.made.filter((m) => !m.destroyed && (m as { name?: string }).name === "leave-the-barrow")).toHaveLength(1);
    });

    it("should reopen the record from SETTLEMENT and, closed, return to spectating with no card", () => {
      const env = watching();
      const before = switcherAt(env);
      env.heard();
      env.press("settlement");
      expect(env.record()).toBe(true);
      expect(env.heard()).toEqual(["dialog_open"]);
      env.press("close-the-record");
      expect(env.heard()).toEqual(["menu_click"]);
      expect([env.record(), env.card()]).toEqual([false, false]);
      expect(env.run.watchedPlayerId).toBe("ally");
      // SETTLEMENT's own close too
      env.press("settlement");
      env.press("settlement");
      expect(env.card()).toBe(false);
      expect(env.heard()).toEqual(["dialog_open", "menu_click"]);
      expect(names(env)).toEqual(["Wenna"]);
      expect(switcherAt(env)).toEqual(before);
      expect(env.hit("leave-the-barrow")).toBeDefined();
    });

    it("should go to the next teammate on ► and Tab, the previous on ◄, round at either end", () => {
      const env = watching(ally(), brom(), player("cora", "Cora", 240));
      const seen = () => env.run.watchedPlayerId;
      expect(seen()).toBe("ally");
      env.release("watch-next");
      expect(seen()).toBe("brom");
      expect(names(env)).toEqual(["Brom"]);
      env.run.cycleWatched(1);
      expect(seen()).toBe("cora");
      env.release("watch-next");
      expect(seen()).toBe("ally");
      env.release("watch-previous");
      expect(seen()).toBe("cora");
      env.release("watch-previous");
      expect(seen()).toBe("brom");
    });

  });
});

describe("state from another world is not drawn (reported 2026-10-29)", () => {
  // A member can briefly have a body in two worlds (a stale run and a new one, or a run and
  // the hub); both broadcast to the same socket. The scene draws only the run it was started
  // for, so the player is not snapped between two positions every tick.
  interface Filtered {
    lastGameState?: unknown;
    sessionID?: string;
    acceptsFrame(s: { session_id: string }): boolean;
    handleGameStateUpdate(s: unknown): void;
    resetRun(end: "shutdown" | "destroy"): void;
  }

  it("should drop a foreign frame before it touches anything", () => {
    const scene = new BarrowspireScene();
    const run = scene as unknown as Filtered;
    scene.init({ sessionID: "run-a" });
    run.handleGameStateUpdate({ session_id: "run-b", current_player: null });
    expect(run.lastGameState).toBeUndefined();
  });

  it("should accept everything when started without a session, and forget the session on reset", () => {
    const scene = new BarrowspireScene();
    const run = scene as unknown as Filtered;
    scene.init();
    expect(run.acceptsFrame({ session_id: "whatever" })).toBe(true);

    scene.init({ sessionID: "run-a" });
    run.resetRun("shutdown");
    expect(run.sessionID).toBeUndefined();
    expect(run.acceptsFrame({ session_id: "run-b" })).toBe(true);
  });
});

describe("BarrowspireScene ESC menu and Fall where you stand (FS-9K8EZ req 1–8; edge states: Menu)", () => {
  interface FakeKey {
    justDown: boolean;
    isDown: boolean;
  }
  const key = (): FakeKey => ({ justDown: false, isDown: false });

  /** What the scene holds for the run's menu. */
  interface Menued {
    menu?: unknown;
    fallPending: boolean;
    leavePending: boolean;
    bindRunInput(): void;
    sendMovementIntent(vx: number, vy: number): void;
    canSendMove(): boolean;
    fallRefused(info: { message?: string }): void;
    endRun(): void;
    resetRun(end: "shutdown" | "destroy"): void;
  }

  const dead = { current_health: 0 };
  const escaped = { escape: true };

  function menuOnStage(me: ReturnType<typeof player> | null = player("me", "Aldric", 130)) {
    const stage = onStage();
    const run = stage.run as unknown as Menued;
    const keys = { esc: key(), enter: key(), one: key(), two: key() };
    const keyHandlers: Record<string, (...args: unknown[]) => void> = {};
    const pointerHandlers: Record<string, (...args: unknown[]) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: (event: string, fn: () => void) => (pointerHandlers[event] = fn),
      },
    });
    stage.run.handleGameStateUpdate(partyState(me));
    /** One frame of the UI scene: the keys pressed since the last, the arrows the run's own cursors stand in for. */
    const frame = () => {
      const arrows = (run as unknown as { cursors?: Record<"left" | "right", FakeKey> }).cursors;
      uiFrame(run, { ...keys, left: arrows?.left, right: arrows?.right });
    };
    const press = (k: FakeKey) => {
      k.justDown = true;
      frame();
    };
    const option = (id: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === `menu-${id}` && !m.destroyed);
    const pick = (id: string) => option(id)?.handlers.pointerup();
    const labels = () =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    const sentOf = (action: string) => stage.sent.mock.calls.filter(([a]) => a === action);
    const hit = (name: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === name && !m.destroyed);
    return { ...stage, run, keys, keyHandlers, pointerHandlers, frame, press, option, pick, labels, sentOf, hit };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should open the menu on ESC, with Fall where you stand and Back for a player in play", () => {
    const { run, keys, press, option } = menuOnStage();
    press(keys.esc);

    expect(menuOver(run)).toBeDefined();
    expect(option("fall")).toBeDefined();
    expect(option("back")).toBeDefined();
  });

  it("should close an open party panel on ESC before it opens the menu (FS-R82NV § Change C2)", () => {
    const { run, keys, press } = menuOnStage();
    let open = true;
    // the party panel is the UI scene's (FS-TQZ5J § Change: Phase 2: the party, R39)
    partyPanelOver(run, "run", () => ({
      isOpen: () => open,
      close: () => {
        const was = open;
        open = false;
        return was;
      },
      toggle: vi.fn(),
      relayout: vi.fn(),
      keepsField: () => false,
      destroy: vi.fn(),
    }));
    press(keys.esc);
    expect(open).toBe(false);
    expect(menuOver(run)).toBeUndefined();
    press(keys.esc);
    expect(menuOver(run)).toBeDefined();
  });

  it("should close the menu on a second ESC, and on Back, taking its hit areas with it", () => {
    const { run, keys, press, option, pick } = menuOnStage();
    press(keys.esc);
    const fall = option("fall");
    press(keys.esc);
    expect(menuOver(run)).toBeUndefined();
    expect(fall?.destroyed).toBe(true);

    press(keys.esc);
    pick("back");
    expect(menuOver(run)).toBeUndefined();
    expect(option("fall")).toBeUndefined();
  });

  it.each([
    ["dead", dead, ["leave", "back"]],
    // an escaped player may leave too: settled at their escape (FS-GV8WN R16)
    ["escaped", escaped, ["leave", "back"]],
  ])("should offer a %s player %j", (_, me, ids) => {
    const { keys, press, option } = menuOnStage(player("me", "Aldric", 130, me));
    press(keys.esc);
    for (const id of ["fall", "leave", "back"])
      expect(option(id) !== undefined).toBe(ids.includes(id));
  });

  it("should swap the rows for the confirm on Fall where you stand, and send nothing until Fall", () => {
    const { keys, press, option, sent } = menuOnStage();
    press(keys.esc);
    press(keys.one);

    expect(option("fall-now")).toBeDefined();
    expect(option("not-yet")).toBeDefined();
    expect(option("fall")).toBeUndefined();
    expect(sent).not.toHaveBeenCalled();
  });

  it.each([
    ["Not yet", (s: ReturnType<typeof menuOnStage>) => s.pick("not-yet")],
    ["Esc", (s: ReturnType<typeof menuOnStage>) => s.press(s.keys.esc)],
  ])("should return to the run on %s with nothing sent", (_, back) => {
    const s = menuOnStage();
    s.press(s.keys.esc);
    s.pick("fall");
    back(s);
    expect(menuOver(s.run)).toBeUndefined();
    expect(s.option("fall-now")).toBeUndefined();
    expect(s.sent).not.toHaveBeenCalled();
    expect(s.run.fallPending).toBe(false);
  });

  it("should send forfeit_run once on Fall, with no payload, and nothing on a second press", () => {
    const { run, keys, press, pick, sentOf, option } = menuOnStage();
    press(keys.esc);
    pick("fall");
    pick("fall-now");
    pick("fall-now");
    press(keys.one);
    press(keys.enter);

    expect(sentOf(ActionType.ForfeitRun)).toEqual([[ActionType.ForfeitRun, {}]]);
    expect(run.fallPending).toBe(true);
    // the confirm stays up, Fall dimmed, until the server answers
    expect(option("fall-now")).toBeDefined();
  });

  it("should send leave_run through the card's path from a dead player's menu, once", () => {
    const { run, keys, press, pick, sentOf, hit } = menuOnStage(player("me", "Aldric", 130, dead));
    press(keys.esc);
    pick("leave");
    expect(sentOf(ActionType.LeaveRun)).toEqual([[ActionType.LeaveRun, {}]]);
    expect(run.leavePending).toBe(true);
    expect(menuOver(run)).toBeUndefined();
    // the card's own button is pending too: one send between them
    hit("leave-the-barrow")?.handlers.pointerdown();
    press(keys.esc);
    pick("leave");
    expect(sentOf(ActionType.LeaveRun)).toHaveLength(1);
  });

  it("should send no move while the menu is open, stopping a stride it interrupts once", () => {
    const { run, keys, press, sentOf } = menuOnStage();
    run.sendMovementIntent(0, -1);
    expect(sentOf(ActionType.Move)).toEqual([[ActionType.Move, { vx: 0, vy: -1 }]]);

    press(keys.esc);
    expect(run.canSendMove()).toBe(false);
    run.sendMovementIntent(0, -1);
    run.sendMovementIntent(0, -1);
    run.sendMovementIntent(1, 0);
    expect(sentOf(ActionType.Move).slice(1)).toEqual([[ActionType.Move, { vx: 0, vy: 0 }]]);

    // closing resumes
    press(keys.esc);
    run.sendMovementIntent(1, 0);
    expect(sentOf(ActionType.Move).at(-1)).toEqual([ActionType.Move, { vx: 1, vy: 0 }]);
  });

  // Reported 2026-11-12: dying with a movement key held left the player running on in the town.
  // The run's end moves the player's record to the town, and the server routes a move by it, so a
  // stride the run sends after its end walks the town body. The end locks the keyboard, which
  // freezes a held key as held, and a player whose death the client never saw still reads in play:
  // the run sent a stride each frame while the settlement record held the town back.
  it("should send no stride once the run has ended, stopping one it interrupts once", () => {
    const { run, sentOf } = menuOnStage();
    run.sendMovementIntent(1, 0);
    expect(sentOf(ActionType.Move)).toEqual([[ActionType.Move, { vx: 1, vy: 0 }]]);

    run.endRun();
    run.sendMovementIntent(1, 0);
    run.sendMovementIntent(1, 0);

    expect(run.canSendMove()).toBe(false);
    expect(sentOf(ActionType.Move).slice(1)).toEqual([[ActionType.Move, { vx: 0, vy: 0 }]]);
  });

  // I, B, C, Q, F and H are the UI scene's since the gear, the satchel and the controls panel moved,
  // refused there under its menu (FS-TQZ5J § Change: Phase 3, R56; uiSceneGear.test.ts,
  // uiSceneRecord.test.ts): the run binds none of them
  it("should drop E while the menu is open; bind no I, B, C, Q, F or H", () => {
    const s = menuOnStage();
    s.run.bindRunInput();
    const containerView = (s.run as unknown as { containerView: { close: ReturnType<typeof vi.fn> } }).containerView;
    s.press(s.keys.esc);

    s.keyHandlers["keydown-E"]();
    expect(["keydown-I", "keydown-B", "keydown-C", "keydown-Q", "keydown-F", "keydown-H"].filter((k) => k in s.keyHandlers)).toEqual([]);
    expect(containerView.close).not.toHaveBeenCalled();
    expect(s.sent).not.toHaveBeenCalled();
  });

  // FS-DQ0VV R18, R19 (I-DQ0VV-4): the destroy confirm holds the run's keys, pointer and stride as the menu
  // does, through the UI's state, and closes nothing the run keeps open
  describe("under the destroy confirm (FS-DQ0VV R18, R19)", () => {
    const confirmOver = (run: object, open: boolean) =>
      uiSceneOn(run, "run", { row: false }).bridge.reportUi({ destroyConfirm: open });

    /** The run on stage, its movement keys stand-ins, each frame its stride read and sent as its update does. */
    function striding() {
      const s = menuOnStage();
      const k = () => ({ isDown: false });
      const wasd = { up: k(), down: k(), left: k(), right: k() };
      const cursors = { up: k(), down: k(), left: k(), right: k() };
      Object.assign(s.run, { wasd, cursors });
      const stride = (s.run as unknown as { heldStride(): { vx: number; vy: number } }).heldStride.bind(s.run);
      const step = () => {
        const { vx, vy } = stride();
        s.run.sendMovementIntent(vx, vy);
      };
      const moves = () => s.sentOf(ActionType.Move).map(([, payload]) => payload);
      wasd.up.isDown = true;
      step();
      expect(moves()).toEqual([{ vx: 0, vy: -1 }]);
      return { ...s, wasd, cursors, step, moves };
    }

    it("should send one stop as it opens over a stride, nothing while it is up, and walk on with W held as it closes", () => {
      const t = striding();
      confirmOver(t.run, true);
      t.step();
      expect(t.moves().at(-1)).toEqual({ vx: 0, vy: 0 });
      for (const key of [...Object.values(t.wasd), ...Object.values(t.cursors)]) {
        key.isDown = true;
        t.step();
        key.isDown = false;
        t.step();
      }
      expect(t.moves()).toHaveLength(2);

      t.wasd.up.isDown = true;
      confirmOver(t.run, false);
      t.step();
      expect(t.moves().at(-1)).toEqual({ vx: 0, vy: -1 });
    });

    it("should let go of a Shadow Shot hold and the reveal key as it opens, and close no window", () => {
      const s = menuOnStage();
      const run = s.run as unknown as { cancelAim(): void; letGoReveal(): void; closeWares(): void };
      const cancelAim = vi.spyOn(run, "cancelAim");
      const letGoReveal = vi.spyOn(run, "letGoReveal");
      const closeWares = vi.spyOn(run, "closeWares");
      confirmOver(s.run, true);
      expect(cancelAim).toHaveBeenCalledTimes(1);
      expect(letGoReveal).toHaveBeenCalledTimes(1);
      expect(closeWares).not.toHaveBeenCalled();
      confirmOver(s.run, false);
      expect(cancelAim).toHaveBeenCalledTimes(1);
    });
  });

  it("should take the menu and its confirm down when the next state shows the player dead, and show the dead card", () => {
    const { run, keys, press, pick, option } = menuOnStage();
    press(keys.esc);
    pick("fall");
    pick("fall-now");
    expect(run.fallPending).toBe(true);

    (run as unknown as FloorRun).handleGameStateUpdate(partyState(player("me", "Aldric", 130, dead)));

    expect(menuOver(run)).toBeUndefined();
    expect(option("fall-now")).toBeUndefined();
    expect(run.fallPending).toBe(false);
  });

  it("should take the menu down when end_game arrives", () => {
    const { run, keys, press, option } = menuOnStage();
    press(keys.esc);
    run.endRun();
    expect(menuOver(run)).toBeUndefined();
    expect(option("fall")).toBeUndefined();
  });

  it("should hand Fall back on a refusal and say why in passing", () => {
    const { run, keys, press, pick, sentOf, option } = menuOnStage();
    press(keys.esc);
    pick("fall");
    pick("fall-now");
    const before = option("fall-now")?.calls.length ?? 0;

    const said = loreOf(run).said;
    run.fallRefused({ message: "You are not in a delve." });

    expect(run.fallPending).toBe(false);
    // the barrow's refusal, as a lore line, which the UI scene draws (FS-XWHZP R16)
    expect(said).toHaveBeenCalledWith({ text: "You are not in a delve.", tone: "lore" });
    expect(option("fall-now")?.calls.slice(before)).not.toContain("destroy");
    pick("fall-now");
    expect(sentOf(ActionType.ForfeitRun)).toHaveLength(2);
  });

  it("should forget the menu, the confirm, the pending send and the refusal listener on a restart", () => {
    const offError = vi.spyOn(socketManager, "offError");
    const { run, keys, press, pick } = menuOnStage();
    press(keys.esc);
    pick("fall");
    pick("fall-now");
    (run as unknown as { input: unknown }).input = { keyboard: { enabled: true, removeCapture: vi.fn() } };

    // the run stops: its leaving takes the UI scene's menu down (FS-TQZ5J R20), its reset the rest
    (run as unknown as { events: { emit(event: string): void } }).events.emit("shutdown");
    run.resetRun("shutdown");

    expect(menuOver(run)).toBeUndefined();
    expect(run.fallPending).toBe(false);
    expect(offError).toHaveBeenCalledWith("forfeit_run");
  });

  describe("the run's Options and the shared OPTIONS panel (FS-28DDG § Change: Music volume in an Options panel, C1, C13, C14, C17)", () => {
    const MUSIC_KEY = "barrowspire_music";

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** The run's menu on stage, the arrows bound, this browser's store holding `held` under the music's key. */
    function optionsOnStage(me: ReturnType<typeof player> | null = player("me", "Aldric", 130), held: string | null = null) {
      const kept = new Map<string, string>(held === null ? [] : [[MUSIC_KEY, held]]);
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (k: string) => kept.get(k) ?? null,
          setItem: (k: string, v: string) => void kept.set(k, v),
          removeItem: (k: string) => void kept.delete(k),
        },
      });
      const s = menuOnStage(me);
      const arrows = { left: key(), right: key(), up: key(), down: key() };
      (s.run as unknown as { cursors: unknown }).cursors = arrows;
      const panelOpen = () => s.stage.made.some((m) => (m as { name?: string }).name === "options-music-up" && !m.destroyed);
      const find = (name: string) => s.stage.made.find((m) => (m as { name?: string }).name === name && !m.destroyed);
      return { ...s, kept, arrows, panelOpen, find };
    }

    /** The panel opened from the run's menu by `how`. */
    function inThePanel(how: "number" | "click" = "number", me?: ReturnType<typeof player> | null, held?: string | null) {
      const s = optionsOnStage(me, held);
      s.press(s.keys.esc);
      if (how === "number") s.press(s.keys.two);
      else s.pick("options");
      return s;
    }

    it.each(["number", "click"] as const)(
      "should close the run's menu and open the shared panel in its slot on Options (a %s) (C3, C8, C13)",
      async (how) => {
        const { openOptionsPanel } = await import("@/ui/optionsPanel");
        const open = vi.mocked(openOptionsPanel);
        open.mockClear();
        const { run, panelOpen, option } = inThePanel(how);

        expect(open).toHaveBeenCalledTimes(1);
        expect(panelOpen()).toBe(true);
        expect(option("fall")).toBeUndefined();
        expect(menuOver(run)).toBeDefined();
      },
    );

    it("should store the level on → and ←, one a press, clamped, and on a click of a step or an arrow, playing nothing (C5, C6, C14)", () => {
      const { run, arrows, kept, find } = inThePanel();
      const offer = () => uiFrame(run, arrows);

      arrows.right.justDown = true;
      offer();
      expect(kept.get(MUSIC_KEY)).toBe("4");
      for (let i = 0; i < 3; i++) {
        arrows.right.justDown = true;
        offer();
      }
      expect(kept.get(MUSIC_KEY)).toBe("5");
      arrows.left.justDown = true;
      offer();
      expect(kept.get(MUSIC_KEY)).toBe("4");

      find("options-music-step-1")!.handlers.pointerup();
      expect(kept.get(MUSIC_KEY)).toBe("1");
      find("options-music-down")!.handlers.pointerup();
      expect(kept.get(MUSIC_KEY)).toBe("0");
      expect((run as unknown as { sound?: { add?: unknown } }).sound?.add).toBeUndefined();
    });

    it("should open at the stored level, and at 0 for a browser that silenced the town (C15; Edge States: Old setting)", () => {
      const { arrows, kept, frame } = inThePanel("number", undefined, "off");
      arrows.right.justDown = true;
      frame();
      expect(kept.get(MUSIC_KEY)).toBe("1");
    });

    it("should reopen the run's ESC menu on Esc, on Back and on the ×, never closing everything (C7)", () => {
      const { run, keys, press, pick, panelOpen, option, find } = inThePanel();

      press(keys.esc);
      expect(panelOpen()).toBe(false);
      expect(option("fall")).toBeDefined();

      pick("options");
      find("options-back")!.handlers.pointerup();
      expect(panelOpen()).toBe(false);
      expect(option("fall")).toBeDefined();

      pick("options");
      find("options-close")!.handlers.pointerup();
      expect(panelOpen()).toBe(false);
      expect(option("fall")).toBeDefined();
      expect(menuOver(run)).toBeDefined();
    });

    it("should close the panel and open nothing on the corner's Menu icon (C7)", () => {
      const { run, panelOpen, option } = inThePanel();

      // the Menu icon's press, the UI scene's menu slot's (FS-TQZ5J R14, R16)
      uiSceneOn(run, "run").menu.pressMenu();

      expect(menuOver(run)).toBeUndefined();
      expect(panelOpen()).toBe(false);
      expect(option("fall")).toBeUndefined();
    });

  });
});

describe("BarrowspireScene drink key (FS-P9G8R R27–R29; edge state: menu open)", () => {
  interface FakeKey {
    justDown: boolean;
    isDown: boolean;
  }
  const key = (): FakeKey => ({ justDown: false, isDown: false });

  interface Drinking {
    menu?: unknown;
    bindRunInput(): void;
  }

  const potion = { item_id: "p1", entity_id: "pe1", name: "Lesser Heal Potion", quantity: 1, item_type: "consumable", healing_amount: 25 };  const wearing = (slot: object, fields: { current_health?: number } = {}) => ({
    ...player("me", "Aldric", 130, fields),
    equipment: { consumable_1: null, consumable_2: null, consumable_3: null, ...slot },
  });

  /** A run in play, its keys bound, this player wearing `me`'s potions. */
  function drinkOnStage(me = wearing({ consumable_1: potion })) {
    const stage = onStage();
    const run = stage.run as unknown as Drinking;
    const keys = { esc: key(), enter: key(), one: key(), two: key() };
    const keyHandlers: Record<string, (event?: { repeat?: boolean }) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: vi.fn(),
      },
    });
    stage.run.handleGameStateUpdate(partyState(me as ReturnType<typeof player>));
    run.bindRunInput();
    /**
     * One press of 1 as Phaser delivers it: the run's keydown event, as the DOM event comes, then the
     * UI scene's frame reading its own key (FS-TQZ5J R21).
     */
    const pressOne = (event: { repeat?: boolean } = {}) => {
      keys.one.justDown = true;
      keyHandlers["keydown-ONE"]?.(event);
      uiFrame(run, keys);
    };
    const press = (k: FakeKey) => {
      k.justDown = true;
      uiFrame(run, keys);
    };
    const drinks = () => stage.sent.mock.calls.filter(([a]) => a === ActionType.DrinkPotion);
    const labels = () =>
      stage.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    return { ...stage, run, keys, keyHandlers, pressOne, press, drinks, labels };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send one drink_potion with an empty payload on a press of 1", () => {
    const { pressOne, drinks } = drinkOnStage();
    pressOne();
    expect(drinks()).toEqual([[ActionType.DrinkPotion, {}]]);
  });

  it("should let 1 pick the menu's row, and send no drink_potion, while the menu is open", () => {
    const { pressOne, press, keys, drinks, labels } = drinkOnStage();
    press(keys.esc);
    pressOne();
    // 1 picked Fall where you stand: the confirm is up
    expect(labels().length).toBeGreaterThan(0);
    expect(drinks()).toHaveLength(0);
  });

  it.each([
    ["no consumable is worn", wearing({})],
    ["the player is dead", wearing({ consumable_1: potion }, { current_health: 0 })],
  ])("should send nothing on 1 when %s", (_, me) => {
    const { pressOne, drinks } = drinkOnStage(me);
    pressOne();
    expect(drinks()).toHaveLength(0);
  });

});

// FS-7P736 §B R13, R14, R16 (I-7P736-2): Space sends the roll and starts it on the own body at once; the HUD's
// pip hears the wire's roll cooldown through the run HUD message
describe("BarrowspireScene Space, the roll (FS-7P736 §B R13, R14, R16)", () => {
  interface Rolling {
    bindRunInput(): void;
    update(time: number, delta: number): void;
    playerPos?: { x: number; y: number };
    targetPosition?: { x: number; y: number };
    watchedPlayerId?: string;
    time: { now: number; delayedCall: unknown };
    ui: { hud: (message: unknown) => void };
  }
  type Me = ReturnType<typeof player> & { roll_cooldown?: { remaining: number; total: number }; roll?: { dir_x: number; dir_y: number } };

  /** A run in play, its keys bound, the clock at 1000 ms and `held` the movement keys down. */
  function rollOnStage(me: Me = player("me", "Aldric", 130), held: Partial<Record<"left" | "right" | "up" | "down", boolean>> = {}) {
    const stage = onStage();
    const run = stage.run as unknown as Rolling;
    const keyHandlers: Record<string, (event?: { repeat?: boolean }) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: vi.fn(),
      },
    });
    stage.run.handleGameStateUpdate(partyState(me));
    run.bindRunInput();
    // one frame's pieces that would draw on a stage that has none of them
    const keys = Object.fromEntries((["left", "right", "up", "down"] as const).map((k) => [k, { isDown: held[k] === true }]));
    Object.assign(run, {
      cursors: keys,
      wasd: keys,
      updateLighting: vi.fn(),
      updateOtherPlayersSmooth: vi.fn(),
      checkBuildingStatus: vi.fn(),
      sendMovementIntent: vi.fn(),
    });
    vi.spyOn((run as unknown as { kit: { follow(): void } }).kit, "follow").mockImplementation(() => {});
    run.time = { delayedCall: vi.fn(), now: 1000 };
    const press = (event: { repeat?: boolean } = {}) => keyHandlers[`keydown-${RUN_ACTIONS.roll.key}`]?.(event);
    const rolls = () => stage.sent.mock.calls.filter(([a]) => a === ActionType.Roll);
    return { ...stage, run, keyHandlers, press, rolls };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send one roll the held keys' way, as move sends them, whatever the key repeats", () => {
    const { press, rolls } = rollOnStage(undefined, { right: true, up: true });
    press();
    press({ repeat: true });
    expect(rolls()).toEqual([[ActionType.Roll, { dir_x: 1, dir_y: -1 }]]);
  });

  it.each<[string, Me]>([
    ["the roll cooldown runs on the wire", { ...player("me", "Aldric", 130), roll_cooldown: { remaining: 1, total: 3 } }],
    ["the player is dead", player("me", "Aldric", 130, { current_health: 0 })],
  ])("should send nothing on Space when %s", (_name, me) => {
    const { press, rolls } = rollOnStage(me);
    press();
    expect(rolls()).toHaveLength(0);
  });

  it("should send nothing while spectating", () => {
    const { run, press, rolls } = rollOnStage();
    run.watchedPlayerId = "ally";
    press();
    expect(rolls()).toHaveLength(0);
  });

  it("should send nothing for a second press while the predicted roll is still in flight", () => {
    const { press, rolls } = rollOnStage(undefined, { right: true });
    press();
    press();
    expect(rolls()).toHaveLength(1);
  });

  it("should hand the UI scene the roll pip on each state, swept from the wire's roll cooldown", () => {
    const { run } = rollOnStage();
    const hud = vi.spyOn(run.ui, "hud");
    (run as unknown as FloorRun).handleGameStateUpdate(
      partyState({ ...player("me", "Aldric", 130), roll_cooldown: { remaining: 2, total: 3 } } as Me),
    );
    expect(hud).toHaveBeenCalledWith({
      world: "run",
      kind: "roll",
      roll: { label: RUN_ACTIONS.roll.label, ready: false, cooldown: { remaining: 2, total: 3 } },
    });
  });
});

// FS-0CQS4 §F R31–R37 (I-0CQS4-5): Left Alt held outlines what can be used in view, round what the scene drew
// for it; letting go, a blur, the menu, chat and a floor change clear it; Right Alt does nothing; nothing is sent.
// What is listed is revealTargets'; how it is drawn, revealLook's: here only the scene's seam
describe("BarrowspireScene the reveal key (FS-0CQS4 §F R31–R37)", () => {
  interface Revealing {
    bindRunInput(): void;
    drawReveal(): void;
    resetRun(end: "shutdown" | "destroy"): void;
    handleGameStateUpdate(state: GameState): void;
    cameras: { main: Record<string, unknown> };
    chests: Map<string, { sprite: unknown }>;
    reveal: { show(shapes: unknown[]): void; hide(): void };
  }

  /** A run in play on floor 1, its keys bound, the camera wide enough for the whole floor unless `camera` says. */
  function revealOnStage(camera = { scrollX: -5000, scrollY: -5000, displayWidth: 10000, displayHeight: 10000 }) {
    const stage = onStage();
    const run = stage.run as unknown as Revealing;
    const keyHandlers: Record<string, (event?: unknown) => void> = {};
    const game = { events: new EventEmitter() };
    Object.assign(stage.run, {
      game,
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn), resetKeys: vi.fn(), removeCapture: vi.fn() },
        on: vi.fn(),
      },
    });
    run.cameras.main = { ...run.cameras.main, ...camera };
    run.handleGameStateUpdate(partyState());
    run.bindRunInput();
    const show = vi.spyOn(run.reveal, "show");
    const key = (type: "keydown" | "keyup", code = "AltLeft", repeat = false) => {
      const event = { code, repeat, preventDefault: vi.fn() };
      keyHandlers[`${type}-${RUN_ACTIONS.reveal.key}`]?.(event);
      return event;
    };
    /** The shapes the last frame outlined; none when it drew none. */
    const outlined = () => {
      show.mockClear();
      run.drawReveal();
      return (show.mock.calls.at(-1)?.[0] ?? []) as { sprites?: unknown[]; ring?: unknown }[];
    };
    return { ...stage, run, game, key, outlined };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should outline, while Left Alt is held, round what the scene drew for each interactable on the camera, and sends nothing", () => {
    const s = revealOnStage();
    expect(s.outlined()).toEqual([]);
    const down = s.key("keydown");
    expect(down.preventDefault).toHaveBeenCalled();
    const shapes = s.outlined();
    // floor 1's chest, door, escape door, switch and stairs: a floor of buildings, so on the camera is enough
    expect(shapes).toHaveLength(5);
    expect(shapes[0].sprites).toHaveLength(1);
    expect(shapes[0].sprites![0]).toBe(s.run.chests.get("c1")!.sprite);
    s.key("keyup");
    expect(s.outlined()).toEqual([]);
    expect(s.sent).not.toHaveBeenCalled();
  });

  it("should leave out what is off the camera", () => {
    // a view about floor 1's chest only (world 150, 150 draws at screen 0, 120)
    const s = revealOnStage({ scrollX: -50, scrollY: 100, displayWidth: 100, displayHeight: 100 });
    s.key("keydown");
    const shapes = s.outlined();
    expect(shapes).toHaveLength(1);
    expect(shapes[0].sprites![0]).toBe(s.run.chests.get("c1")!.sprite);
  });

  it("should do nothing on Right Alt", () => {
    const s = revealOnStage();
    s.key("keydown", "AltRight");
    expect(s.outlined()).toEqual([]);
  });

  it.each<[string, (s: ReturnType<typeof revealOnStage>) => void]>([
    ["the window losing focus", (s) => s.game.events.emit("blur")],
    ["the menu opening", (s) => uiSceneOn(s.run, "run", { row: false }).bridge.reportUi({ menuOpen: true })],
    ["a floor change", (s) => s.run.handleGameStateUpdate({ ...floorState(2), current_player: player("me", "Aldric", 630) } as GameState)],
  ])("should clear on %s, and show again only on a fresh press", (_, clear) => {
    const s = revealOnStage();
    s.key("keydown");
    clear(s);
    expect(s.outlined()).toEqual([]);
    // the key still held: its repeats show nothing
    s.key("keydown", "AltLeft", true);
    expect(s.outlined()).toEqual([]);
  });

});

describe("BarrowspireScene key 3, the tree ability (FS-04EEA §G R35–R37)", () => {
  interface FakeKey {
    justDown: boolean;
    isDown: boolean;
  }
  const key = (): FakeKey => ({ justDown: false, isDown: false });

  interface Keyed {
    bindRunInput(): void;
    endRun(): void;
  }

  /** A `cls` player in play holding their tree's ability, off cooldown, with `resource`. */
  const holder = (cls: string, fields: Record<string, unknown> = {}) => ({
    ...player("me", "Aldric", 130),
    class: cls,
    passive_ranks: { [`${cls}.t3`]: 1 },
    tree_ability_cooldown: { remaining: 0, total: 10 },
    resource: { kind: "stamina", current: 100, max: 100, ability_cost: 25, tree_ability_cost: 40 },
    ...fields,
  });

  /** The cursor's world point: the pointer at screen (400, 300) under the run's camera. */
  const CURSOR = await_iso.screenToWorld(400, 300);

  /** A run in play, its keys bound, this player `me` of class `cls`. */
  function keyOnStage(cls = "warrior", me: object = holder(cls)) {
    const stage = onStage();
    vi.spyOn(useGameStore.getState(), "getActiveCharacter").mockReturnValue({ className: cls } as never);
    const run = stage.run as unknown as Keyed;
    const keys = { esc: key(), enter: key(), one: key(), two: key(), three: key() };
    const keyHandlers: Record<string, (event?: { repeat?: boolean }) => void> = {};
    Object.assign(stage.run, {
      input: {
        setDefaultCursor: vi.fn(),
        // chat typing turns the run's keyboard off (FS-TQZ5J § Change: Batch 6, R127)
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn), enabled: true, resetKeys: vi.fn() },
        on: vi.fn(),
        activePointer: { button: 0, positionToCamera: () => ({ x: 400, y: 300 }) },
      },
    });
    stage.run.handleGameStateUpdate(partyState(me as ReturnType<typeof player>));
    run.bindRunInput();
    /** One press of 3 as Phaser delivers it: the run's keydown event, then the UI scene's frame reading its own key. */
    const pressThree = (event: { repeat?: boolean } = {}) => {
      keys.three.justDown = true;
      keyHandlers[`keydown-${RUN_ACTIONS.treeAbility.key}`]?.(event);
      uiFrame(run, keys);
    };
    const press = (k: FakeKey) => {
      k.justDown = true;
      uiFrame(run, keys);
    };
    const casts = () => stage.sent.mock.calls.filter(([a]) => a === ActionType.CastSkill);
    return { ...stage, run, keys, keyHandlers, pressThree, press, casts };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["warrior", "earthbreaker"],
  ])("should send one cast_skill for a %s's %s at the cursor's world point", (cls, skill) => {
    const { pressThree, casts } = keyOnStage(cls);
    pressThree();
    expect(casts()).toEqual([[ActionType.CastSkill, { skill_id: skill, target_x: CURSOR.x, target_y: CURSOR.y }]]);
  });

  it("should send one settle_the_debt for a mercenary holding parry charges, and none at 0", () => {
    const charged = (current: number) =>
      holder("mercenary", { resource: { kind: "parry_charges", current, max: 3, ability_cost: 0, tree_ability_cost: 1 } });
    const at2 = keyOnStage("mercenary", charged(2));
    at2.pressThree();
    expect(at2.casts().map(([, p]) => (p as { skill_id: string }).skill_id)).toEqual(["settle_the_debt"]);
    vi.restoreAllMocks();

    const at0 = keyOnStage("mercenary", charged(0));
    at0.pressThree();
    expect(at0.casts()).toHaveLength(0);
  });

  it("should send one cast for a held 3, whatever the key repeats", () => {
    const { pressThree, casts } = keyOnStage();
    pressThree();
    pressThree({ repeat: true });
    pressThree({ repeat: true });
    expect(casts()).toHaveLength(1);
  });

  // ADR-0084 Decision 4: while the menu is open 1–3 are its rows; the run's has two to pick (Fall, Options),
  // so 3 picks nothing there, and the world still sends nothing
  it("should leave 3 to the menu, and send no cast, while the menu is open", () => {
    const { run, pressThree, press, keys, casts, sent } = keyOnStage();
    press(keys.esc);
    const menu = menuOver(run);
    expect(menu).toBeDefined();
    pressThree();
    expect(menuOver(run)).toBe(menu);
    expect(casts()).toHaveLength(0);
    expect(sent).not.toHaveBeenCalledWith(ActionType.ForfeitRun, expect.anything());
  });

  it.each([
    ["chat is typing", { typing: true }],
  ])("should send nothing on 3 while %s", (_, ui) => {
    const { run, pressThree, casts } = keyOnStage();
    uiSceneOn(run, "run", { row: false }).bridge.reportUi(ui);
    pressThree();
    expect(casts()).toHaveLength(0);
  });

  it.each([
    ["the player is dead", holder("warrior", { current_health: 0 })],
    ["the tree ability is not held", holder("warrior", { passive_ranks: {} })],
    ["it is on cooldown", holder("warrior", { tree_ability_cooldown: { remaining: 3, total: 10 } })],
  ])("should send nothing on 3 when %s", (_, me) => {
    const { pressThree, casts } = keyOnStage("warrior", me);
    pressThree();
    expect(casts()).toHaveLength(0);
  });

});

// FS-04EEA R41: a body whose reported position moves over 60 world px between two states is placed there,
// the own body and every other, so the next frame draws it there; a walk still glides
describe("BarrowspireScene a body that jumps (FS-04EEA R41)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  // R44: the own Blink lands where the jump places the own body; a teammate's jump, or a walk, lands none
  it.each([
    ["the own body's jump", 130 + 61, 160, [{ x: 191, y: 300 }]],
    ["a walk", 130 + 40, 160 + 40, []],
  ])("should hand the kit only %s as a landing", (_, meX, allyX, want) => {
    const { run } = onStage();
    const landed = vi.spyOn((run as unknown as { kit: { landed(at: unknown, now: number): void } }).kit, "landed");
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130), player("ally", "Wenna", 160)));
    run.handleGameStateUpdate(partyState(player("me", "Aldric", meX), player("ally", "Wenna", allyX)));
    expect(landed.mock.calls.map(([where]) => ({ ...(where as object) }))).toEqual(want);
  });
});

describe("BarrowspireScene gear and bag overlay (FS-HRH2J §A R4–R11, §B R20–22)", () => {
  interface Overlaid {
    menu?: unknown;
    combat: { aiming: boolean };
    containerView: ReturnType<typeof worldContainer>;
    bindRunInput(): void;
    handleGameStateUpdate(state: GameState): void;
    sendMovementIntent(vx: number, vy: number): void;
  }

  const sword = { entity_id: "sword", name: "Iron Sword", weapon_type: "sword", attack_power: 10 };
  const bag = (n: number) => Array.from({ length: n }, (_, i) => ({ entity_id: `i${i}`, name: `Relic ${i}` }));
  /** The run's camera is 800 × 600: the right panel's middle, and the clear band's. */
  const layout = overlayLayout(800, 600);
  const OVER_PANEL = { x: layout.right.x + layout.right.w / 2, y: 300 };
  const IN_BAND = { x: layout.band.x + layout.band.w / 2, y: 300 };

  /** The run's keys the UI scene hears since the gear and the satchel moved (FS-TQZ5J § Change: Phase 3, R56). */
  const GEAR_KEYS: Record<string, "inventory" | "character" | "close" | "take"> = {
    I: "inventory",
    B: "inventory",
    C: "character",
    Q: "close",
    F: "take",
  };

  /**
   * The run on stage with the UI scene over it, as the UI scene builds its gear for the run (FS-TQZ5J
   * § Change: Phase 3, R50): the real overlay, `EquipmentHud` and container view on a stand-in UI scene
   * of their own input, drawing on the run's recording stage, fed the run's state through the bridge;
   * the run's satchel the bridge's (`worldContainer`). A press goes to the UI scene first: on one of its
   * grounds (the overlay's panels, their ×) it is the UI scene's, Phaser stopping it there (R7, R59);
   * anywhere else the run hears it too. Every move reaches both (A1 R27).
   */
  function overlayOnStage(cls = "warrior", inventory: unknown[] = [sword]) {
    const stage = onStage();
    vi.spyOn(useGameStore.getState(), "getActiveCharacter").mockReturnValue({ className: cls } as never);
    const run = stage.run as unknown as Overlaid & { ui: import("@/ui/uiBridge").WorldUi };
    const esc = { justDown: false, isDown: false };
    const keyHandlers: Record<string, () => void> = {};
    const removeKey = vi.fn();
    const input = Object.assign(new EventEmitter(), {
      setDefaultCursor: vi.fn(),
      keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
      activePointer: { button: 0, positionToCamera: () => ({ x: 400, y: 300 }) },
    });
    Object.assign(stage.run, { input, game: { events: new EventEmitter() }, containerView: worldContainer(() => run.ui) });
    const sceneParts = stage.run as unknown as Record<string, unknown>;
    const uiInput = Object.assign(new EventEmitter(), {
      // the overlay's Shift, while open (FS-NV54P R4); closing must not remove it
      keyboard: { addKey: () => ({ isDown: false }), removeKey },
    });
    const uiScene = {
      add: stage.stage.add,
      make: sceneParts.make,
      // the satchel's, the coffer's and the heap's faces baked already, as the UI scene's are at its first world
      textures: { ...(sceneParts.textures as object), exists: () => true },
      time: sceneParts.time,
      tweens: sceneParts.tweens,
      cameras: sceneParts.cameras,
      input: uiInput,
      scale: new EventEmitter(),
      events: new EventEmitter(),
    };
    gearOver(run, "run", (w, wiring) => mountGearPieces(uiScene as never, () => sceneParts.art as never, w, wiring));
    run.handleGameStateUpdate(partyState({ ...player("me", "Aldric", 130), class: cls, inventory } as ReturnType<typeof player>));
    run.bindRunInput();
    (stage.run as unknown as { time: { now: number } }).time.now = 1000;
    const ui = () => uiSceneOn(run, "run", { row: false });
    /** A key both scenes' keyboards hear: the run's own (E, H) and the UI scene's (I, B, C, Q, F, and E for an open inventory). */
    const key = (name: string) => {
      if (name === "E") ui().gearKey("equip");
      const gear = GEAR_KEYS[name];
      if (gear) ui().gearKey(gear);
      else keyHandlers[`keydown-${name}`]?.();
    };
    /** Whether either gear panel is open: the UI scene's gear (R55). */
    const gearOpen = () => ui().gear.isOpen();
    // Esc is the UI scene's (FS-TQZ5J R17)
    const pressEsc = () => {
      esc.justDown = true;
      uiFrame(run, { esc });
    };
    const pointer = (at: { x: number; y: number }, button: number) => ({
      ...at,
      button,
      worldX: 400,
      worldY: 300,
      leftButtonDown: () => button === 0,
      rightButtonDown: () => button === 2,
    });
    /** What Phaser lists under the pointer in the UI scene, top first: a live ground or × of a window. */
    const uiOver = (at: { x: number; y: number }) => {
      const hit = stage.stage.made.filter((m) => {
        const z = m as Made & { depth?: number };
        if (z.kind !== "zone" || z.destroyed || !z.calls.includes("setInteractive") || (z.depth ?? 0) < 1100) return false;
        const [x, y, w, h] = z.args as number[];
        return at.x >= x && at.x <= x + w && at.y >= y && at.y <= y + h;
      }) as (Made & { depth?: number })[];
      const top = hit.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0)).at(-1);
      return top ? [stage.stage.held(top)] : [];
    };
    const move = (at: { x: number; y: number }, over: unknown[] = uiOver(at)) => {
      uiInput.emit("pointermove", pointer(at, 0), over);
      input.emit("pointermove", pointer(at, 0));
    };
    const press = (at: { x: number; y: number }, button: number) => {
      input.activePointer.button = button;
      const over = uiOver(at);
      move(at, over);
      uiInput.emit("pointerdown", pointer(at, button), over);
      // a press on a UI piece never reaches the run (FS-TQZ5J R7)
      if (over.length === 0) input.emit("pointerdown", pointer(at, button));
    };
    const sentOf = (action: string) => stage.sent.mock.calls.filter(([a]) => a === action);
    const shown = (content: string) => stage.texts().some((t) => t.content === content);
    return { ...stage, run, ui, key, gearOpen, pressEsc, move, press, sentOf, shown, removeKey };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show the player's class, name and health on the stats panel, live while open (FS-HRH2J R24–30)", () => {
    const { run, key, shown } = overlayOnStage();
    key("C");
    expect(shown("WARRIOR")).toBe(true);
    expect(shown("Aldric")).toBe(true);
    expect(shown("100 / 100")).toBe(true);

    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130, { current_health: 61 })));

    expect(shown("61 / 100")).toBe(true);
  });

  it("should toggle the overlay on I and on B, and close it on Q (R4)", () => {
    const { run, key, removeKey } = overlayOnStage();
    key("I");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    key("B");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    key("B");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    key("I");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    key("B");
    key("Q");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    expect(removeKey).not.toHaveBeenCalled();
  });

  it("should close the overlay on one ESC and leave the menu closed; the next ESC opens the menu (R5)", () => {
    const { run, key, pressEsc } = overlayOnStage();
    key("I");
    pressEsc();
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    expect(menuOver(run)).toBeUndefined();
    pressEsc();
    expect(menuOver(run)).toBeDefined();
  });

  it("should keep walking with the overlay open: nothing pauses (R7)", () => {
    const { run, key, sentOf } = overlayOnStage();
    key("I");
    run.sendMovementIntent(1, 0);
    expect(sentOf(ActionType.Move).at(-1)).toEqual([ActionType.Move, { vx: 1, vy: 0 }]);
  });

  it("should ignore I and B while the ESC menu is open (R6)", () => {
    const { run, key, pressEsc } = overlayOnStage();
    pressEsc();
    key("I");
    key("B");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
  });

  it("should send no cast for a left or right press over a panel, and cast for one in the clear band (R8)", () => {
    const { key, press, sentOf } = overlayOnStage("warrior", []);
    key("I");
    press(OVER_PANEL, 0);
    press(OVER_PANEL, 2);
    expect(sentOf(ActionType.CastSkill)).toHaveLength(0);

    press(IN_BAND, 2);
    expect(sentOf(ActionType.CastSkill)).toEqual([[ActionType.CastSkill, expect.objectContaining({ skill_id: "dash" })]]);
  });

  it("should send equip for a right-click on a hovered bag item, and E over it while open owns E (R10, R16)", () => {
    const { key, press, sentOf } = overlayOnStage();
    key("I");
    const cell = gearPanelLayout(layout.right, 1).cells[0].rect;
    press({ x: cell.x + cell.w / 2, y: cell.y + cell.h / 2 }, 2);
    expect(sentOf(ActionType.Equip)).toEqual([[ActionType.Equip, { item_entity_id: "sword" }]]);
    expect(sentOf(ActionType.CastSkill)).toHaveLength(0);
  });

  // FS-HRH2J § Change: Character and inventory apart (C1–C4, C14). I-3EBCA-4.
  it("should open the inventory alone on I and the character panel alone on C (§ Change C1, C2, C14)", () => {
    const { run, key, shown } = overlayOnStage();
    key("I");
    expect(shown("INVENTORY")).toBe(true);
    expect(shown("WARRIOR")).toBe(false);
    key("C");
    expect(shown("WARRIOR")).toBe(true);
    // I closes the inventory alone: the character panel stays over the run
    key("I");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    expect(uiSceneOn(run, "run").gear.isInventoryOpen()).toBe(false);
    key("C");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
  });

  it("should close both panels on one ESC, the menu left closed, and on Q (§ Change C3)", () => {
    const { run, key, pressEsc } = overlayOnStage();
    key("I");
    key("C");
    pressEsc();
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    expect(menuOver(run)).toBeUndefined();
    key("I");
    key("C");
    key("Q");
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
  });

  it("should close the inventory alone on its ×, sending no attack for the press (§ Change C4)", () => {
    const { run, key, press, sent } = overlayOnStage("warrior", []);
    key("I");
    key("C");
    const box = panelClose(layout.right);
    const stageSends = () => sent.mock.calls.length;
    const before = stageSends();
    press({ x: box.x + box.w / 2, y: box.y + box.h / 2 }, 0);
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    expect(stageSends()).toEqual(before);
    const left = panelClose(layout.left);
    press({ x: left.x + left.w / 2, y: left.y + left.h / 2 }, 0);
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    expect(stageSends()).toEqual(before);
  });

  // FS-3EBCA R1, R7, R11 (the owner's decision of 2026-11-12: the row of five, the row answering
  // while the inventory is open). I-3EBCA-5.
  it("should open the inventory on the Inventory icon and the character panel on the Character icon, the row answering while the inventory is open (FS-3EBCA R7, R11)", () => {
    const { run, stage } = overlayOnStage();
    cornerRowOn(run, "run");
    const plate = (icon: "inventory" | "character" | "menu") => {
      const f = cornerIconFrame(icon, viewport);
      return stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!;
    };
    plate("inventory").handlers.pointerdown();
    expect(uiSceneOn(run, "run").gear.isInventoryOpen()).toBe(true);
    // the inventory is open over the run: the row still answers
    plate("character").handlers.pointerdown();
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    plate("inventory").handlers.pointerdown();
    expect(uiSceneOn(run, "run").gear.isInventoryOpen()).toBe(false);
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    plate("character").handlers.pointerdown();
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    plate("inventory").handlers.pointerdown();
    // the Menu icon opens the menu at once, the inventory closing with it (FS-3EBCA R17)
    plate("menu").handlers.pointerdown();
    expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
    expect(menuOver(run)).toBeDefined();
  });

  // FS-3EBCA R8 and FS-R82NV § Change C2, C8 (owner 2026-11-12: "開道具欄跟角色欄時開不了隊伍": with the
  // inventory or the character panel open the party panel would not open). I-3EBCA-7.
  describe("the party panel over the inventory and the character panel (FS-3EBCA R8)", () => {
    function partyOverOverlay() {
      const env = overlayOnStage();
      const run = env.run as unknown as Overlaid;
      const party = partyPanelOver(run, "run", (w) => partyPanelOn(w.blocked, w.wrapper));
      cornerRowOn(run, "run");
      const f = cornerIconFrame("party", viewport);
      const icon = () =>
        env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!;
      return { ...env, party, pressIcon: () => icon().handlers.pointerdown() };
    }

    it.each([
      ["the inventory", ["I"]],
      ["both panels", ["I", "C"]],
    ] as const)("should open and close the party panel on T and on the Party icon with %s open", (_open, keys) => {
      const { run, key, party, pressIcon } = partyOverOverlay();
      keys.forEach(key);
      expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
      party.pressT();
      expect(party.panel.isOpen()).toBe(true);
      party.pressT();
      expect(party.panel.isOpen()).toBe(false);
      pressIcon();
      expect(party.panel.isOpen()).toBe(true);
      pressIcon();
      expect(party.panel.isOpen()).toBe(false);
      // the overlay stays as it was
      expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
    });

    it("should still refuse T while the ESC menu is open", () => {
      const { run, party, pressEsc } = partyOverOverlay();
      pressEsc();
      expect(menuOver(run)).toBeDefined();
      party.pressT();
      expect(party.panel.isOpen()).toBe(false);
    });

    it("should close the party panel, drawn over the overlay, on the first ESC, and the overlay on the second", () => {
      const { run, key, party, pressEsc } = partyOverOverlay();
      key("I");
      key("C");
      party.pressT();
      pressEsc();
      expect(party.panel.isOpen()).toBe(false);
      expect(uiSceneOn(run, "run").gear.isOpen()).toBe(true);
      pressEsc();
      expect(uiSceneOn(run, "run").gear.isOpen()).toBe(false);
      expect(menuOver(run)).toBeUndefined();
    });

    // the party panel and the overlay are both the UI scene's: a piece over the overlay is the top
    // object under the pointer, and the overlay gives way to it on a move (FS-TQZ5J § Change: Phase 3,
    // R60): its point stands off its panels, so nothing under it tips
    it("should keep the overlay under another UI piece from tipping there on a move", () => {
      const env = overlayOnStage();
      env.key("I");
      const cell = gearPanelLayout(layout.right, 1).cells[0].rect;
      const at = { x: cell.x + cell.w / 2, y: cell.y + cell.h / 2 };
      env.move(at, [{ name: "party-panel-ground" }]);
      expect(env.shown("Iron Sword")).toBe(false);
      env.move(at);
      expect(env.shown("Iron Sword")).toBe(true);
    });
  });

  // The owner, 2026-11-12: "開menu時其他視窗也會關閉 然後menu開啟時其他都不能按". In a run the windows are the
  // inventory, the character panel and the party panel (the mailbox is the town's): FS-3EBCA R17,
  // R18; FS-G4VMQ § Change C4.
  describe("the windows give way to the menu (FS-3EBCA R17, R18)", () => {
    type Windowed = Overlaid & {
      runEnded: boolean;
    };
    function runWindows() {
      const env = overlayOnStage();
      const run = env.run as unknown as Windowed;
      const party = partyPanelOver(run, "run", (w) => partyPanelOn(w.blocked, w.wrapper));
      cornerRowOn(run, "run");
      const pressIcon = (icon: "menu" | "inventory" | "character" | "party") => {
        const f = cornerIconFrame(icon, viewport);
        env.stage.made.find((m) => m.kind === "zone" && !m.destroyed && m.args[0] === f.x && m.args[1] === f.y)!.handlers.pointerdown();
      };
      const open = () => ({ gear: uiSceneOn(run, "run").gear.isOpen(), party: party.panel.isOpen() });
      return { ...env, run, party, pressIcon, open };
    }
    const NONE = { gear: false, party: false };

    it("should keep Esc's one press, one thing: the party panel, then the overlay, then the menu (R17)", () => {
      const { run, key, party, pressEsc, open } = runWindows();
      key("I");
      party.pressT();
      pressEsc();
      expect(open()).toEqual({ gear: true, party: false });
      pressEsc();
      expect(menuOver(run)).toBeUndefined();
      pressEsc();
      expect(menuOver(run)).toBeDefined();
    });

    it("should open the menu at once on the Menu icon, closing every window (R17)", () => {
      const { run, key, party, pressIcon, open } = runWindows();
      key("I");
      key("C");
      party.pressT();
      pressIcon("menu");
      expect(open()).toEqual(NONE);
      expect(menuOver(run)).toBeDefined();
    });

    it("should answer no corner icon but Menu, no I, B, C or T while the menu is open (R18)", () => {
      const { run, key, party, pressEsc, pressIcon, open } = runWindows();
      pressEsc();
      const menu = menuOver(run);
      for (const icon of ["inventory", "character", "party"] as const) pressIcon(icon);
      key("I");
      key("B");
      key("C");
      party.pressT();
      expect(menuOver(run)).toBe(menu);
      expect(open()).toEqual(NONE);
    });

    // owner 2026-11-12: "menu無法再按一次icon關閉"
    it("should close the menu on the Menu icon, as its × and Back do, and open it again on the next press (R6, R18)", () => {
      const { run, pressEsc, pressIcon, open } = runWindows();
      pressEsc();
      pressIcon("menu");
      expect(menuOver(run)).toBeUndefined();
      expect(open()).toEqual(NONE);
      pressIcon("menu");
      expect(menuOver(run)).toBeDefined();
    });

    it("should close the Fall confirm on the Menu icon, as its × and Not yet do: the whole menu goes, nothing sent (R18)", () => {
      const { run, pressEsc, pressIcon, stage, sent } = runWindows();
      pressEsc();
      stage.made.find((m) => (m as { name?: string }).name === "menu-fall" && !m.destroyed)!.handlers.pointerup();
      expect(stage.made.some((m) => (m as { name?: string }).name === "menu-fall-now" && !m.destroyed)).toBe(true);
      const before = sent.mock.calls.length;
      pressIcon("menu");
      expect(menuOver(run)).toBeUndefined();
      expect(stage.made.some((m) => (m as { name?: string }).name === "menu-fall-now" && !m.destroyed)).toBe(false);
      expect(sent.mock.calls.length).toBe(before);
    });

    it("should give the chat input no focus while the menu is open (R18)", () => {
      const { run, pressEsc } = runWindows();
      expect(chatMayOpen(run)).toBe(true);
      pressEsc();
      expect(chatMayOpen(run)).toBe(false);
    });
  });

  // the take and the bag's pre-check stay in the UI scene, the run sending the loot asked of it
  // (FS-TQZ5J § Change: Phase 3, R54): F takes the open coffer's first item
  it("should refuse a pickup into a full bag with the refused notice, pending takes counted (R21, R22)", () => {
    const { run, key, shown, sentOf } = overlayOnStage("warrior", bag(29));
    run.containerView.open("chest-1", "chest");
    run.containerView.setItems([
      { entity_id: "coin", name: "coin" },
      { entity_id: "gem", name: "gem" },
    ] as never);
    key("F");
    expect(sentOf(ActionType.Interact)).toEqual([[ActionType.Interact, { entity_id: "coin" }]]);
    expect(shown(BAG_FULL_NOTICE)).toBe(false);
    key("F");
    expect(sentOf(ActionType.Interact)).toHaveLength(1);
    expect(shown(BAG_FULL_NOTICE)).toBe(true);
  });

  // the run hands the gear the party's carried keys with each state (FS-310T5 §B R9, R11): a key takes
  // a space, as game-service counts it (§F R30), so the take's pre-check refuses what the server would
  it("should count the party's carried key toward the bag: 29 items and the cage key refuse a pickup", () => {
    const { run, key, shown, sentOf } = overlayOnStage("warrior", bag(29));
    const me = { ...player("me", "Aldric", 130), class: "warrior", inventory: bag(29) } as ReturnType<typeof player>;
    run.handleGameStateUpdate({ ...partyState(me), cage_key_carried: true });
    run.containerView.open("chest-1", "chest");
    run.containerView.setItems([{ entity_id: "coin", name: "coin" }] as never);
    key("F");
    expect(sentOf(ActionType.Interact)).toEqual([]);
    expect(shown(BAG_FULL_NOTICE)).toBe(true);
  });
});

describe("BarrowspireScene Shadow Shot hold (FS-JTNPR req 8–17; ADR-0030)", () => {
  interface Aimed {
    time: { now: number; delayedCall: ReturnType<typeof vi.fn> };
    fx?: unknown;
    playerAnim?: { attack(...args: unknown[]): void; holdAim(aim: unknown): void };
    /** The class kit as drawn, shared with the field scene. */
    kit: { aimLine?: { drawn: boolean } };
    menu?: unknown;
    bindRunInput(): void;
    resetRun(end: "shutdown" | "destroy"): void;
    leaveFloor(): void;
    openMenu(): void;
    endRun(): void;
    aimFrame(): void;
    sendMovementIntent(vx: number, vy: number): void;
    handleGameStateUpdate(state: GameState): void;
  }

  const ME_X = 130;
  const as = (cls: string, fields: { current_health?: number } = {}) => ({
    ...player("me", "Aldric", ME_X, fields),
    class: cls,
  });

  function aimOnStage(cls = "archer", specialization?: string) {
    const stage = onStage();
    vi.spyOn(useGameStore.getState(), "getActiveCharacter").mockReturnValue({ className: cls } as never);
    const run = stage.run as unknown as Aimed;
    const pointerHandlers: Record<string, (...args: unknown[]) => void> = {};
    const keyHandlers: Record<string, (...args: unknown[]) => void> = {};
    const game = { events: new EventEmitter() };
    const cursor = { x: 400, y: 300 };
    Object.assign(stage.run, {
      game,
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: (event: string, fn: () => void) => (pointerHandlers[event] = fn),
        activePointer: { button: 0, positionToCamera: () => ({ ...cursor }) },
      },
    });
    run.handleGameStateUpdate(partyState({ ...as(cls), ...(specialization && { specialization }) } as ReturnType<typeof player>));
    run.bindRunInput();
    run.time.now = 1000;
    const fxPlay = vi.fn();
    run.fx = { play: fxPlay, clearAll: vi.fn() };
    const attack = vi.spyOn(run.playerAnim!, "attack");
    const holdAim = vi.spyOn(run.playerAnim!, "holdAim");

    const pointer = (button: number, worldX = 400, worldY = 300) => ({
      x: 10,
      y: 10,
      button,
      worldX,
      worldY,
      leftButtonDown: () => button === 0,
      rightButtonDown: () => button === 2,
    });
    // Phaser hands a sprite its pointerdown before the scene's, on the same active pointer
    const active = (stage.run as unknown as { input: { activePointer: { button: number } } }).input.activePointer;
    const press = () => {
      active.button = 2;
      pointerHandlers.pointerdown(pointer(2));
    };
    const leftClick = () => {
      active.button = 0;
      pointerHandlers.pointerdown(pointer(0));
    };
    const onMonster = (button: number) => {
      active.button = button;
      stage.monsters()[0].handlers.pointerdown();
    };
    const release = (at: number, worldX = 400, worldY = 300) => {
      run.time.now = at;
      pointerHandlers.pointerup({ ...pointer(2, worldX, worldY), rightButtonDown: () => false });
    };
    const casts = () => stage.sent.mock.calls.filter(([action]) => action === ActionType.CastSkill);
    const moves = () => stage.sent.mock.calls.filter(([action]) => action === ActionType.Move);
    const lineUp = () => run.kit.aimLine?.drawn === true;
    const delayed = () => run.time.delayedCall.mock.calls as [number, () => void][];
    return { ...stage, run, game, cursor, keyHandlers, pointerHandlers, press, leftClick, onMonster, release, casts, moves, lineUp, fxPlay, attack, holdAim, delayed };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should send nothing on an archer's right-press, and start aiming with the line up", () => {
    const s = aimOnStage();
    s.press();
    expect(s.sent).not.toHaveBeenCalled();
    expect(s.lineUp()).toBe(true);
  });

  // FS-TQZ5J § Change: Batch 6, R129 (batch 6 review, LOW): left held on a monster, a right press over the
  // UI scene's chat window reaches the run (the UI scene's cameras stand aside, A1 R25); the UI scene claims
  // it, and the run refuses it: no attack, no cast, no hold, and no strike on a monster under the window
  describe("a press the UI scene claimed: the chat window's, during a held world press (FS-TQZ5J § Change: Batch 6, R129)", () => {
    function claimedOnStage(cls: string) {
      const s = aimOnStage(cls);
      const bridge = new GameUiBridge();
      (s.run as unknown as { ui: unknown }).ui = bridge;
      const active = (s.run as unknown as { input: { activePointer: { button: number; event?: object } } }).input.activePointer;
      /** Right pressed with left held, over the chat window: its DOM event claimed by the UI scene, or not. */
      const rightOverChat = (claimed: boolean) => {
        const pointer = { x: 10, y: 10, button: 2, worldX: 400, worldY: 300, leftButtonDown: () => true, rightButtonDown: () => true, event: {} };
        active.button = 2;
        active.event = pointer.event;
        if (claimed) bridge.claimPress(pointer);
        s.pointerHandlers.pointerdown(pointer);
      };
      return { ...s, bridge, active, rightOverChat };
    }

    it.each(["archer"])("should send nothing and start no hold for the %s's claimed press", (cls) => {
      const s = claimedOnStage(cls);
      s.rightOverChat(true);
      expect(s.sent).not.toHaveBeenCalled();
      expect(s.lineUp()).toBe(false);

      s.rightOverChat(false);
      expect(s.sent).toHaveBeenCalled();
    });

    it("should strike no monster under the window on a claimed press", () => {
      const s = claimedOnStage("warrior");
      // Phaser hands the monster its pointerdown before the run's, on the same active pointer
      s.active.event = {};
      s.bridge.claimPress(s.active as never);
      s.onMonster(0);
      expect(s.sent).not.toHaveBeenCalled();

      s.active.event = {};
      s.onMonster(0);
      expect(s.sent).toHaveBeenCalled();
    });
  });

  it.each([
    ["warrior", "dash"],
  ])("should leave the %s's right-click as it was: %s sent on the press", (cls, skill) => {
    const s = aimOnStage(cls);
    s.press();
    expect(s.casts()).toEqual([[ActionType.CastSkill, { skill_id: skill, target_x: expect.any(Number), target_y: expect.any(Number) }]]);
    expect(s.lineUp()).toBe(false);
  });

  it("should send exactly one shadow_shot at the cursor's world point on a release held 0.3 s", () => {
    const s = aimOnStage();
    s.press();
    s.release(1300, 520, 410);

    const target = await_iso.screenToWorld(520, 410);
    expect(s.casts()).toEqual([
      [ActionType.CastSkill, { skill_id: "shadow_shot", target_x: target.x, target_y: target.y }],
    ]);
    expect(s.lineUp()).toBe(false);
  });

  it("should send and play nothing on a release under 0.3 s, and leave no line", () => {
    const s = aimOnStage();
    s.press();
    s.release(1299);
    expect(s.sent).not.toHaveBeenCalled();
    expect(s.fxPlay).not.toHaveBeenCalled();
    expect(s.attack).not.toHaveBeenCalled();
    expect(s.lineUp()).toBe(false);
  });

  it("should send nothing on a release inside 1.2 s of the last sent shot, and fire again after", () => {
    const s = aimOnStage();
    s.press();
    s.release(1300);
    s.press();
    s.release(2499);
    expect(s.casts()).toHaveLength(1);
    expect(s.fxPlay).toHaveBeenCalledTimes(1);
    // held from 2499: ready at 2799, a full 1.2 s after the shot sent at 1300
    s.press();
    s.release(2799);
    expect(s.casts()).toHaveLength(2);
  });

  // the left-click's attack pin gates the release, not the press (FS-JS7C8 R63)
  it("should allow a hold to begin during the left-click's own lockout", () => {
    const s = aimOnStage();
    s.leftClick();
    s.press();
    s.release(1000 + ATTACK_PIN_MS);
    expect(s.casts().map(([, body]) => (body as { skill_id: string }).skill_id)).toEqual(["arrow", "shadow_shot"]);
  });

  it("should stop a stride once as the hold begins, send no move while aiming, and resume from the keys after", () => {
    const s = aimOnStage();
    s.run.sendMovementIntent(1, 0);
    expect(s.moves()).toEqual([[ActionType.Move, { vx: 1, vy: 0 }]]);
    s.press();
    s.run.sendMovementIntent(1, 0);
    s.run.sendMovementIntent(0, 1);
    s.keyHandlers.keyup({ code: "KeyD" });
    expect(s.moves()).toEqual([
      [ActionType.Move, { vx: 1, vy: 0 }],
      [ActionType.Move, { vx: 0, vy: 0 }],
    ]);
    s.release(1300);
    s.run.sendMovementIntent(1, 0);
    expect(s.moves().at(-1)).toEqual([ActionType.Move, { vx: 1, vy: 0 }]);
  });

  it("should still strike a monster on an archer's left-click outside a hold", () => {
    const s = aimOnStage();
    s.onMonster(0);
    expect(s.sent.mock.calls.filter(([a]) => a === ActionType.Attack)).toHaveLength(1);
  });

  const cancels: [string, (s: ReturnType<typeof aimOnStage>) => void][] = [
    ["the player dying", (s) => s.run.handleGameStateUpdate(partyState(as("archer", { current_health: 0 }) as ReturnType<typeof player>))],
    ["the party leaving the floor", (s) => s.run.leaveFloor()],
    // the UI scene's menu opening, heard by the run (FS-TQZ5J R10)
    ["the ESC menu opening", (s) => menuUpOver(s.run)],
    ["the run ending", (s) => s.run.endRun()],
    // the UI scene's gear panel opening, heard by the run in the UI's state (FS-TQZ5J § Change: Phase 3, R53)
    ["the equipment panel opening", (s) => uiSceneOn(s.run, "run", { row: false }).bridge.reportUi({ inventory: true })],
    ["the scene tearing down", (s) => s.run.resetRun("shutdown")],
  ];

  it.each(cancels)("should end a hold on %s with nothing sent and no line left", (_, cancel) => {
    const s = aimOnStage();
    s.press();
    cancel(s);
    expect(s.lineUp()).toBe(false);
    s.release(1500);
    expect(s.casts()).toHaveLength(0);
    expect(s.fxPlay).not.toHaveBeenCalled();
  });

  it("should not cancel a hold on the left button released outside the canvas", () => {
    const s = aimOnStage();
    s.press();
    s.pointerHandlers.pointerupoutside({ button: 0 });
    s.release(1300);
    expect(s.casts()).toHaveLength(1);
  });

  it("should not let a dead player start a hold", () => {
    const s = aimOnStage();
    s.run.handleGameStateUpdate(partyState(as("archer", { current_health: 0 }) as ReturnType<typeof player>));
    s.press();
    expect(s.lineUp()).toBe(false);
    s.release(1500);
    expect(s.sent.mock.calls.filter(([a]) => a === ActionType.CastSkill)).toHaveLength(0);
  });

  describe("short of stamina (FS-JTNPR req 18; edge state: Short of stamina)", () => {
    const stamina = (current: number) => ({ kind: "stamina", current, max: 100, ability_cost: 90 });
    const withStamina = (s: ReturnType<typeof aimOnStage>, current: number) =>
      s.run.handleGameStateUpdate(partyState({ ...as("archer"), resource: stamina(current) } as ReturnType<typeof player>));
    /** Whether the last aim line drawn was at full strength. */
    const lineReady = (draw: { mock: { calls: unknown[][] } }) => draw.mock.calls.at(-1)?.[2];

    it("should fire once stamina regained during the hold reaches 90", () => {
      const s = aimOnStage();
      const draw = vi.spyOn(AimLine.prototype, "draw");
      withStamina(s, 80);
      s.press();
      s.run.time.now = 1300;
      s.run.aimFrame();
      expect(lineReady(draw)).toBe(false);
      withStamina(s, 90);
      s.run.aimFrame();
      expect(lineReady(draw)).toBe(true);
      s.release(1300);
      expect(s.casts()).toEqual([[ActionType.CastSkill, expect.objectContaining({ skill_id: "shadow_shot" })]]);
    });

  });

  describe("a Mercenary's left-click (FS-MAMHR §G.32)", () => {
    it("should send cut at the cursor's world point", () => {
      const s = aimOnStage("mercenary");
      s.leftClick();
      const target = await_iso.screenToWorld(400, 300);
      expect(s.casts()).toEqual([
        [ActionType.CastSkill, { skill_id: "cut", target_x: target.x, target_y: target.y }],
      ]);
    });

    it("should hold the left-click's own lockout: a second click inside it sends nothing", () => {
      const s = aimOnStage("mercenary");
      s.leftClick();
      s.leftClick();
      expect(s.casts()).toHaveLength(1);
    });
  });

  describe("a Mercenary's parry (FS-MAMHR §G.35–38)", () => {
    type ParryFields = { parry_open?: boolean; parry_lockout?: number; parries?: number };
    const merc = (fields: ParryFields = {}) =>
      ({
        ...as("mercenary"),
        resource: { kind: "parry_charges", current: 0, max: 3, ability_cost: 0 },
        parry_open: false,
        parry_lockout: 0,
        parries: 0,
        ...fields,
      }) as unknown as ReturnType<typeof player>;
    const parryOnStage = (fields: ParryFields = {}) => {
      const s = aimOnStage("mercenary");
      s.run.handleGameStateUpdate(partyState(merc(fields)));
      return s;
    };
    it.each([
      ["the stance is open", { parry_open: true }],
      ["the whiff lockout runs", { parry_lockout: 0.98333 }],
    ])("should send nothing on a right-click while %s", (_, fields) => {
      const s = parryOnStage(fields);
      s.press();
      expect(s.casts()).toEqual([]);
    });

    it("should send parry again once the latest state shows the lockout over", () => {
      const s = parryOnStage({ parry_lockout: 0.5 });
      s.press();
      s.run.handleGameStateUpdate(partyState(merc({ parry_lockout: 0 })));
      s.press();
      expect(s.casts()).toEqual([[ActionType.CastSkill, { skill_id: "parry", target_x: expect.any(Number), target_y: expect.any(Number) }]]);
    });

    it("should not hold the parry behind the cut's own lockout", () => {
      const s = parryOnStage();
      s.leftClick();
      s.press();
      expect(s.casts().map(([, p]) => (p as { skill_id: string }).skill_id)).toEqual(["cut", "parry"]);
    });

  });

});

describe("BarrowspireScene heal shimmer (FS-KZC92 §G R33–R38, §D R23, R26)", () => {
  const potion = {
    item_id: "i",
    entity_id: "e_potion",
    name: "Lesser Heal Potion",
    quantity: 1,
    item_type: "consumable",
    healing_amount: 25,
  };
  const worn = (potions: number) => ({
    weapon: null,
    head: null,
    chest: null,
    gloves: null,
    legs: null,
    ring_1: null,
    ring_2: null,
    consumable_1: potions > 0 ? potion : null,
    consumable_2: potions > 1 ? potion : null,
    consumable_3: potions > 2 ? potion : null,
  });
  const drinker = (id: string, name: string, x: number, potions: number, hp: number) => ({
    ...player(id, name, x, { current_health: hp }),
    equipment: worn(potions),
  });
  const ally = (potions: number, hp: number) => drinker("ally", "Wenna", 160, potions, hp);
  const state = (me: ReturnType<typeof drinker> | null, others = [ally(2, 60)]): GameState =>
    ({ ...floorState(1), current_player: me, other_players: others }) as GameState;
  const me = (potions: number, hp: number) => drinker("me", "Aldric", 130, potions, hp);

  /** A run on stage with a recording shimmer standing in for the baked one. */
  function onStage() {
    const scene = sceneOnStage();
    const shimmers = { playGranted: vi.fn(), follow: vi.fn(), forget: vi.fn(), playing: 0 };
    const run = scene.run as unknown as FloorRun & {
      shimmers?: typeof shimmers;
      playerAnim?: { crown?: number };
      player?: unknown;
      playerPos?: { x: number; y: number };
      targetPosition?: { x: number; y: number };
      events: Emitter;
      init(): void;
      update(time: number, delta: number): void;
    };
    run.shimmers = shimmers;
    return { run, shimmers };
  }

  it("should play one heal shimmer on the local player's drink, at their sheet's crown", () => {
    const { run, shimmers } = onStage();
    run.handleGameStateUpdate(state(me(2, 60)));
    // the sheet's crown, pinned: the empty art library has none, and undefined would pass anything
    const CROWN = 83;
    expect(run.playerAnim).toBeDefined();
    Object.defineProperty(run.playerAnim, "crown", { get: () => CROWN });
    run.handleGameStateUpdate(state(me(1, 85)));
    expect(shimmers.playGranted).toHaveBeenCalledTimes(1);
    expect(shimmers.playGranted).toHaveBeenCalledWith(HEAL_LOOK, CROWN);
  });

  it("should play nothing for the first state, an unequip, or a teammate's drink", () => {
    const { run, shimmers } = onStage();
    run.handleGameStateUpdate(state(me(2, 60)));
    // an unequip: the count drops, health holds
    run.handleGameStateUpdate(state(me(1, 60)));
    // the ally drinks: only other_players changes
    run.handleGameStateUpdate(state(me(1, 60), [ally(1, 85)]));
    expect(shimmers.playGranted).not.toHaveBeenCalled();
  });

  it("should take a fresh baseline after a state with no current_player", () => {
    const { run, shimmers } = onStage();
    run.handleGameStateUpdate(state(me(2, 60)));
    run.handleGameStateUpdate(state(null));
    run.handleGameStateUpdate(state(me(1, 85)));
    expect(shimmers.playGranted).not.toHaveBeenCalled();
  });

  it.each(["shutdown", "destroy"])(
    "should take every live shimmer down on %s, and treat the next run's first state as a baseline",
    (event) => {
      const { run, shimmers } = onStage();
      run.init();
      run.handleGameStateUpdate(state(me(2, 60)));
      run.events.emit(event);
      expect(shimmers.forget).toHaveBeenCalledTimes(1);
      expect(run.shimmers).toBeUndefined();

      // the next run's shimmer, and a state that would be a drink against the old run's baseline
      const next = { playGranted: vi.fn(), follow: vi.fn(), forget: vi.fn(), playing: 0 };
      run.shimmers = next;
      run.handleGameStateUpdate(state(me(1, 85)));
      expect(next.playGranted).not.toHaveBeenCalled();
    },
  );

});

// FS-JS7C8 §D R22, §E R47: the own character and every other player face their drawn movement.
// Nothing turns a figure from outside its own motion (the animator a scene drives is stepped and
// shown, as on main), a `facing` on a state entry is never read, and nothing about facing is sent.
describe("BarrowspireScene facing from movement, nothing on the wire (FS-JS7C8 §D R22, §E R47)", () => {
  type Run = {
    handleGameStateUpdate(state: GameState): void;
    update(time: number, delta: number): void;
    updateOtherPlayersSmooth(time: number, delta: number): void;
    otherPlayersAnim: Map<string, unknown>;
    playerPos?: { x: number; y: number };
  };

  /** A baked animator's surface as the scene drives it: stepped from the drawn motion and shown. */
  const animator = () => ({
    baked: true,
    facing: "se",
    guard: vi.fn(),
    roll: vi.fn(),
    step: vi.fn(() => ({ animation: "run", facing: "e", direction: 0, timeScale: 1 })),
    show: vi.fn(),
  });

  it("should step the own character from where it is drawn, turn it by nothing else and send no face", () => {
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const run = sceneOnStage().run as unknown as Run;
    // an echo of a facing on the own entry, as a server built from slice 2 would send
    const me = { ...player("me", "Aldric", 130), facing: "w" };
    run.handleGameStateUpdate({ ...floorState(1), current_player: me, other_players: [] } as GameState);
    const anim = animator();
    const up = { isDown: false };
    const keys = { left: up, right: up, up, down: up };
    Object.assign(run, {
      cursors: keys,
      wasd: keys,
      kit: { follow: vi.fn(), guarding: false },
      combat: { aiming: false, aimFrame: vi.fn() },
      updateLighting: vi.fn(),
      updateOtherPlayersSmooth: vi.fn(),
      checkBuildingStatus: vi.fn(),
      sendMovementIntent: vi.fn(),
      playerPos: { x: 130, y: 0 },
      targetPosition: { x: 130, y: 0 },
      playerAnim: anim,
    });

    run.update(0, 16);
    run.update(200, 16);

    expect(anim.step).toHaveBeenCalledWith(run.playerPos, 200, 16, false);
    expect(sent.mock.calls.filter(([action]) => (action as string) === "face")).toEqual([]);
  });

});

// FS-SRA9J §E.20–21 (I-SRA9J-3), re-ordered by FS-56CKV §B.9 and §B.13 (which supersede §E.20 in
// part): the minimap is the column's first part, 216 × 108 at its top, the floor indicator and
// the escaped count under it, right-aligned at TOP_RIGHT_EDGE's x, as FS-48CTQ's target frame test
// assumes; with no minimap the two lines close up to the top.
describe("the run's minimap in the top-right column (FS-SRA9J §E.20, §E.21; FS-56CKV §B)", () => {
  const { MINIMAP } = await_minimap;
  const { TARGET_FRAME, TARGET_BOSS_FRAME, targetFrameRect } = await_targetFrame;
  const { topRightColumn } = await_topRightColumn;
  type Box = { x: number; y: number; width: number; height: number };
  /** A 12 px HUD line in its 3 px padding (the escaped count, the floor indicator), at its largest. */
  const LINE = { width: 160, height: 21 };
  const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  it.each([1080, 1280])(
    "should sit in the very corner with the floor indicator 6 px under it, right-aligned, within 216 × 108, clear of the rest of the top HUD at logical width %i (FS-56CKV §Change C1, C7; FS-T3DWX G2, G4, G5)",
    (width) => {
      const view = { width, height: 720 };
      const corner = anchorAt(TOP_RIGHT_EDGE, view);
      type Shown = "normal" | "overlay" | "none";
      const column = (shown: Shown) =>
        topRightColumn({
          view,
          minimap: shown === "normal" ? { ...MINIMAP, mode: "normal" } : shown === "overlay" ? { mode: "overlay" } : null,
          floorHeight: shown === "overlay" ? null : LINE.height,
          escapedHeight: LINE.height,
        });
      const { minimap, floor: floorAt } = column("normal");
      const map = minimap!;
      expect(map.x + map.width).toBe(corner.x);
      expect(floorAt.y).toBeGreaterThan(map.y);
      // a top-centre notice (20 px text in 10 px padding, centred on y 100) up to 600 px wide;
      // either target frame
      const notice = { x: width / 2 - 300, y: 100 - 22, width: 600, height: 44 };
      const frames = [targetFrameRect(width / 2, TARGET_FRAME), targetFrameRect(width / 2, TARGET_BOSS_FRAME)];
      // with the minimap, under the overlay's icon row, and closed up to the top without either:
      // no part over another, nor over the rest
      for (const shown of ["normal", "overlay", "none"] as const) {
        const c = column(shown);
        const others = [notice, ...frames];
        const line = (p: { x: number; y: number }) => ({ x: p.x - LINE.width, y: p.y, ...LINE });
        const parts: Box[] = [
          ...(c.minimap ? [c.minimap] : []),
          ...(shown === "overlay" ? [c.modeIcon!.hit] : [line(c.floor)]),
          line(c.escaped),
        ];
        for (const part of parts) for (const other of others) expect(overlaps(part, other)).toBe(false);
        for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
      }
      expect(map.x).toBeGreaterThan(0);
    },
  );

  // FS-1SEF0 §B.12: the enlarged minimap, 324 × 162 at the same corner, and the lines under it;
  // FS-56CKV §Change C3, C7; FS-T3DWX G3: in the very corner, y 10, nothing at its left
  it.each([
    [1280, 612],
  ])(
    "should stand the enlarged minimap in the very corner, the map and the lines under it clear of either target frame and a notice up to its clear width at logical width %i, %i px (FS-1SEF0 §B.12; FS-56CKV §Change C3, C7; FS-T3DWX G3)",
    (width, clearNotice) => {
      const { minimapPanel } = await_minimap;
      const view = { width, height: 720 };
      const corner = anchorAt(TOP_RIGHT_EDGE, view);
      const c = topRightColumn({ view, minimap: { ...minimapPanel("enlarged"), mode: "enlarged" }, floorHeight: LINE.height, escapedHeight: LINE.height });
      const map = c.minimap!;
      expect(map.x + map.width).toBe(corner.x);
      const line = (p: { x: number; y: number }) => ({ x: p.x - LINE.width, y: p.y, ...LINE });
      const parts: Box[] = [map, line(c.floor), line(c.escaped)];
      const notice = (w: number) => ({ x: width / 2 - w / 2, y: 100 - 22, width: w, height: 44 });
      for (const part of parts)
        for (const other of [notice(clearNotice), targetFrameRect(width / 2, TARGET_FRAME), targetFrameRect(width / 2, TARGET_BOSS_FRAME)])
          expect(overlaps(part, other)).toBe(false);
      // the clear width is the widest: 2 px more and the notice's right end lies over the map (Edge States)
      expect(overlaps(map, notice(clearNotice + 2))).toBe(true);
      for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    },
  );
});

// FS-77DVN §E.17, §E.20 (superseding FS-56CKV §D.20's XP bar at (10, 16), bars at (10, 56) and
// frames from 132 in part): with the XP bar gone to the bottom middle (§A), the run's top left
// closes up as a field's, the bars at (10, 16) and the frames from y 92; nothing at the top of a
// run may stand over it.
describe("the run's top-left stack, closed up (FS-77DVN §E)", () => {
  const { TARGET_FRAME, TARGET_BOSS_FRAME, targetFrameRect } = await_targetFrame;
  const { topRightColumn } = await_topRightColumn;
  const { positionReadoutPlace } = await_positionReadout;
  const { minimapNameBox } = await_minimapName;
  const { HUD_COLUMN_W, resourceHudHeight } = await_resourceHud;
  const { PARTY_FRAMES_PLACEMENT, partyFramesFrame } = await_partyFramesLayout;
  type Box = { x: number; y: number; width: number; height: number };
  /** A 12 px HUD line in its 3 px padding, at its largest, as the top-right column's test takes it. */
  const LINE = { width: 160, height: 21 };
  /** The dev readout at its widest ("X: 5760 Y: 3840 | Outdoor", 10 px), generously. */
  const READOUT = { width: 200, height: 19 };
  /** The widest floor name on its plate ("The Seventh Floor", 11 px letter-spaced 1), generously. */
  const NAME = { width: 140, height: 21 };
  const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  /**
   * The spectate HUD at its widest (`showSpectateHud`): "Watching <a long name>" at 14 px and the
   * "Tab: next player" hint 30 px under it, centred from y 10, generously.
   */
  const spectateHud = (width: number): Box => ({ x: width / 2 - 150, y: 10, width: 300, height: 56 });

  /** The stack: the bars at their tallest, four frames under them (the potion cell beside them is gone, FS-Q18Q3 R35, R36). */
  function stack(): Box[] {
    const bars = { ...RESOURCE_HUD_AT.run, width: HUD_COLUMN_W, height: resourceHudHeight(2) };
    const { x, top } = PARTY_FRAMES_PLACEMENT.run;
    return [bars, ...partyFramesFrame(4, x, top).map((f) => f.row)];
  }

  it.each([1080, 1280])(
    "should keep the stack inside the canvas and clear of either target frame, the spectate HUD, the top-right column and the dev readout at logical width %i",
    (width) => {
      const view = { width, height: 720 };
      const corner = anchorAt(TOP_RIGHT_EDGE, view);
      // the top centre: either target frame and the spectate HUD
      const centred = [
        targetFrameRect(width / 2, TARGET_FRAME),
        targetFrameRect(width / 2, TARGET_BOSS_FRAME),
        spectateHud(width),
      ];
      const parts = stack();
      // the minimap normal, enlarged (FS-1SEF0 §B), or none in the corner (no regions, the overlay)
      const panels = [
        { ...await_minimap.minimapPanel("normal"), mode: "normal" as const },
        { ...await_minimap.minimapPanel("enlarged"), mode: "enlarged" as const },
        { mode: "overlay" as const },
        null,
      ];
      for (const panel of panels) {
        const c = topRightColumn({ view, minimap: panel, floorHeight: LINE.height, escapedHeight: LINE.height });
        const line = (p: { x: number; y: number }) => ({ x: p.x - LINE.width, y: p.y, ...LINE });
        // in the map, normal or enlarged, or under the column (FS-56CKV §Change: Map name, E8; §Change: The
        // enlarged map keeps its labels inside, F2)
        const name = c.name && minimapNameBox(c.name, NAME);
        const at = positionReadoutPlace({ minimap: c.minimap, column: { right: corner.x, bottom: c.bottom } });
        const readout = { x: at.x - at.origin.x * READOUT.width, y: at.y - at.origin.y * READOUT.height, ...READOUT };
        const icons = [...(c.modeIcon ? [c.modeIcon.hit] : []), ...(name ? [name] : [])];
        const others = [...centred, ...(c.minimap ? [c.minimap] : []), ...icons, line(c.floor), line(c.escaped), readout];
        for (const part of parts) for (const other of others) expect(overlaps(part, other)).toBe(false);
      }
      for (const part of parts) {
        expect(part.x).toBeGreaterThanOrEqual(10);
        expect(part.y).toBeGreaterThanOrEqual(16);
        expect(part.y + part.height).toBeLessThan(view.height);
      }
    },
  );
});

// No floor uses the frame in the shipped table (FS-48CTQ § Change: Floor 1 carries overhead markers; no
// floor uses the target frame, 24–26; I-48CTQ-4), so these tests name their own `frame` floor: a later
// floor opts in by one table entry (26).
describe("BarrowspireScene target frame on a frame floor (FS-48CTQ §A–§C, §E; I-48CTQ-1, I-48CTQ-4)", () => {
  const { TARGET_FRAME, TARGET_FRAME_TOP, targetFrameRect } = await_targetFrame;
  /** The floor these tests opt in, and the table that does it. */
  const FRAME_FLOOR = 2;
  const FRAMED: MarkerModes = { run: { [FRAME_FLOOR]: "frame" } };

  interface FrameRun {
    time: { now: number; delayedCall: ReturnType<typeof vi.fn> };
    createUI(): void;
    updateTargetFrame(deltaMs: number): void;
    relayoutHud(): void;
    resetRun(end: "shutdown" | "destroy"): void;
    targetFrame?: { texts(): Made[] };
    /** The marker-mode table the run reads: the shipped one unless a test names its own. */
    markerModes: MarkerModes;
    watchedPlayerId?: string;
    /** The shared arrival card (FS-PQ2TW R37): the dark first, then the card, while one is up. */
    arrivalCard: { parts: unknown[] };
    events: Emitter;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * The run on `floor` with its HUD up, at scene time 0, reading `table`: the test's own entry, or
   * the shipped table the scene starts with.
   */
  function framed(floor = FRAME_FLOOR, table: MarkerModes | "shipped" = FRAMED) {
    const stage = onStage();
    const run = stage.run as unknown as FrameRun & FloorRun;
    run.time.now = 0;
    if (table !== "shipped") run.markerModes = table;
    run.createUI();
    const state = (fields: Partial<ReturnType<typeof monster>> = {}) =>
      ({
        ...floorState(floor),
        current_player: player("me", "Aldric", 130),
        other_players: [player("ally", "Wenna", 160)],
        monsters: [{ ...monster("m1", 100), ...fields }],
      }) as GameState;
    run.handleGameStateUpdate(state());
    /** What the frame names now, or null while it is hidden. */
    const named = () => {
      const lines = run.targetFrame!.texts().filter((t) => t.shown && t.args[2] !== "");
      return lines.length ? lines.map((t) => t.args[2]).join(" ") : null;
    };
    const tick = (ms: number) => {
      run.time.now += ms;
      run.updateTargetFrame(ms);
    };
    /** The roster's own plate texts: the 11px plate in the hostile ink. */
    const plates = () =>
      stage.stage.made.filter((m) => {
        const style = m.args[3] as { fontSize?: string; color?: string } | undefined;
        return m.kind === "text" && style?.fontSize === "11px" && style.color === toCss(palette.markerHostile);
      });
    return { ...stage, run, state, named, tick, plates };
  }

  // § Change (25): hovered, struck or engaged, floor 1's monsters take no frame; the demon keeps its plate
  it("should show no frame on floor 1 for a hovered monster, a struck one or an engaged boss", () => {
    const { run, monsters, named, tick, state, plates } = framed(1, "shipped");
    monsters()[0].handlers.pointerover();
    tick(120);
    expect(named()).toBeNull();

    monsters()[0].handlers.pointerdown();
    run.time.now += 280;
    run.handleGameStateUpdate(state({ current_health: 6 }));
    tick(120);
    expect(named()).toBeNull();

    monsters()[0].handlers.pointerout();
    run.handleGameStateUpdate(state({ boss: true, current_health: 4 } as Partial<ReturnType<typeof monster>>));
    tick(120);
    expect(named()).toBeNull();
    (run.monsters as InstanceType<typeof MonsterRoster>).update(16);
    expect(plates().some((p) => p.shown === true)).toBe(true);
  });

  it("should name the hovered monster at the top centre, and let go when the pointer leaves", () => {
    const { monsters, named, tick } = framed();
    tick(16);
    expect(named()).toBeNull();
    monsters()[0].handlers.pointerover();
    tick(120);
    expect(named()).toBe("Ghoul · Lv 1");
    monsters()[0].handlers.pointerout();
    tick(200);
    expect(named()).toBeNull();
  });

  it("should show no frame on the floor beside the opted-in one, where the plates are", () => {
    const { monsters, named, tick } = framed(FRAME_FLOOR + 1);
    monsters()[0].handlers.pointerover();
    tick(120);
    expect(named()).toBeNull();
  });

  // FS-48CTQ §D.10, I-48CTQ-2: the run's players, the local one among them, are who it may be
  // fighting
  it.each([
    ["hurt", { boss: true, current_health: 4 }, "Ghoul · Lv 1"],
    ["idle at full health", { boss: true }, null],
    ["hurt but not a boss", { current_health: 4 }, null],
  ] as const)("should hold the frame on an engaged boss with nothing hovered or hit: %s", (_, fields, want) => {
    const { run, named, tick, state } = framed();
    run.handleGameStateUpdate(state(fields as Partial<ReturnType<typeof monster>>));
    tick(120);
    expect(named()).toBe(want);
  });

  it("should not take a boss moving at full health for engaged when every player is out of play", () => {
    const { run, named, tick, state } = framed();
    const out = { ...state({ boss: true, action: "move" } as unknown as Partial<ReturnType<typeof monster>>) } as GameState;
    out.current_player = player("me", "Aldric", 130, { current_health: 0 }) as GameState["current_player"];
    out.other_players = [player("ally", "Wenna", 160, { escape: true })] as GameState["other_players"];
    run.handleGameStateUpdate(out);
    tick(120);
    expect(named()).toBeNull();
  });

  it("should name the monster the player strikes, then let go 3 s after the last own hit", () => {
    const { run, monsters, named, tick, state, sent } = framed();
    monsters()[0].handlers.pointerdown();
    expect(sent).toHaveBeenCalledWith(ActionType.Attack, { enemy_entity_id: "m1" });
    tick(120);
    expect(named()).toBe("Ghoul · Lv 1");

    // the hit lands 400 ms after the intent: the 3 s run from it
    run.time.now += 280;
    run.handleGameStateUpdate(state({ current_health: 6 }));
    tick(2900);
    expect(named()).toBe("Ghoul · Lv 1");
    tick(100);
    tick(200);
    expect(named()).toBeNull();
  });

  it("should not hold on a teammate's hit, more than 1 s after the player's intent", () => {
    const { run, monsters, named, tick, state } = framed();
    monsters()[0].handlers.pointerdown();
    run.time.now += 1500;
    run.handleGameStateUpdate(state({ current_health: 6 }));
    tick(1500);
    tick(200);
    expect(named()).toBeNull();
  });

  it("should let go when the monster it names dies", () => {
    const { run, monsters, named, tick, state } = framed();
    monsters()[0].handlers.pointerdown();
    tick(120);
    run.handleGameStateUpdate(state({ action: "dead", current_health: 0 }));
    tick(200);
    expect(named()).toBeNull();
  });

  it("should hide while the floor-change veil holds the top centre", () => {
    const { run, monsters, named, tick } = framed();
    monsters()[0].handlers.pointerover();
    tick(120);
    run.arrivalCard.parts = [{}];
    tick(16);
    expect(named()).toBeNull();
  });

  // FS-QPDKN § Change: The party death flow and the spectate switcher, R164: nothing holds the top centre while
  // spectating, so the frame follows its own rules
  it("should stay up while the player spectates", () => {
    const { run, monsters, named, tick } = framed();
    monsters()[0].handlers.pointerover();
    tick(120);
    Object.assign(run, { watchedPlayerId: "ally", switcher: { piece: { destroy() {} }, key: "" } });
    tick(16);
    expect(named()).not.toBeNull();
  });

  it("should let the frame go with the run", () => {
    const { run } = framed();
    expect(run.targetFrame).toBeDefined();
    run.resetRun("shutdown");
    expect(run.targetFrame).toBeUndefined();
  });

  // §E.14: at the view's two ends, clear of the notice band, the top-right column (the escaped
  // count, the floor indicator and FS-SRA9J's 216 px minimap) and the top-left
  // column (180 wide from x 10)
  it.each([1280])("should stand clear of the rest of the top HUD at logical width %i", (width) => {
    const view = { width, height: 720 };
    const r = targetFrameRect(width / 2);
    expect(r.y).toBe(10);
    expect(r.width).toBeLessThanOrEqual(280);
    expect(r.height).toBeLessThanOrEqual(52);
    expect(TARGET_FRAME.height + TARGET_FRAME_TOP).toBeLessThan(100 - 22);
    const minimapLeft = anchorAt(TOP_RIGHT_EDGE, view).x - 216;
    expect(r.x + r.width).toBeLessThan(minimapLeft);
    expect(r.x).toBeGreaterThan(10 + 180 + 10);
  });
});

describe("keepBodySize (FS-HF0WW)", () => {
  /** An arcade body's setSize: the source size, times the sprite's scale. */
  const spriteAt = (scale: number) => {
    const body = {
      sourceWidth: 60,
      sourceHeight: 60,
      width: 60 * scale,
      height: 60 * scale,
      setSize(w: number, h: number) {
        this.sourceWidth = w;
        this.sourceHeight = h;
        this.width = w * scale;
        this.height = h * scale;
      },
    };
    return { body } as unknown as Parameters<typeof keepBodySize>[0] & { body: typeof body };
  };

  it("should keep a 2x sheet's body at the 1x size, however often it is called", () => {
    const sprite = spriteAt(0.5);
    keepBodySize(sprite, 0.5);
    keepBodySize(sprite, 0.5);
    expect([sprite.body.width, sprite.body.height]).toEqual([60, 60]);
  });

});

// FS-1J1CB R20 (ADR-0088 Decision 3): the player's own spec look comes with the run's preload.
describe("BarrowspireScene spec looks (FS-1J1CB R20)", () => {
  const enterAs = (specialization?: string) =>
    useGameStore.setState({
      characters: [
        { id: "c1", name: "Wren", className: "archer", level: 20, experience: 0, levelFloor: 0, specialization, ...classDefaults("archer"), createdAt: "" },
      ],
      activeCharacterId: "c1",
    });
  afterEach(() => useGameStore.setState({ characters: [], activeCharacterId: null }));

  it.each([
    // the look's whole figure, and its layered figures' bodies and default heads after it (FS-4X983 R24, R25)
    // and the player's own head's group: the archer's backfilled hairstyle is not Human's default (R28)
    ["hunter", ["archer_hunter-0", "archer_hunter-1", "archer_hunter-2", "archer_hunter-3", "head_archer_hunter_f_human-0"]],
    [undefined, []],
  ])("should queue a character's own look (%s) with the creatures and the boss, and no other look", (spec, look) => {
    enterAs(spec);
    const art = artLoaderStandin({
      manifest: withSpecLooks(shippedManifest(), "archer_hunter", "knight_berserker"),
      cachedManifest: true,
      textures: RESIDENT_ART_PAGES.map(atlasTextureKey),
    });
    const anything: Record<string, unknown> = new Proxy({}, { get: () => () => anything });
    const run = Object.assign(new BarrowspireScene(), art.scene, {
      make: { graphics: () => anything },
    }) as unknown as { preload(): void };

    run.preload();

    // the stand-ins' whole figure with them (FS-4X983 E5)
    const own = ["boss-0", "boss-1", "boss-2", "creatures-0", "creatures-1", "creatures-2", "creatures-3", "creatures-4", "mercenary-0"];
    expect(art.queued.sort()).toEqual([...own, ...look].map(atlasTextureKey).sort());
  });
});

// A floor-1 chest whose guards still stand is refused by the server: the coffer never opened (it
// waits for the server), and the notice says only that it will not open (FS-KE075 §J R60).
// FS-XWHZP R16, R19, R23, R24 (I-XWHZP-3): escapes and the server's one-shot as hope lines.
describe("BarrowspireScene escapes and the exit door's one-shot as lore lines (FS-XWHZP §E)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function speaking() {
    const s = onStage();
    const run = s.run as unknown as FloorRun;
    const said = loreOf(run).said;
    return { ...s, run, said, lines: () => said.mock.calls.map(([line]) => line) };
  }

  it("should walk each player out of the dark once, the player themself as you", () => {
    const { run, lines, stage } = speaking();
    run.handleGameStateUpdate(partyState());
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130), player("ally", "Wenna", 160, { escape: true })));
    run.handleGameStateUpdate(
      partyState(player("me", "Aldric", 130, { escape: true }), player("ally", "Wenna", 160, { escape: true })),
    );
    run.handleGameStateUpdate(
      partyState(player("me", "Aldric", 130, { escape: true }), player("ally", "Wenna", 160, { escape: true })),
    );

    expect(lines()).toEqual([
      { text: "Wenna walks out of the dark.", tone: "hope" },
      { text: "You walk out of the dark.", tone: "hope" },
    ]);
    expect(stage.made.filter((m) => m.kind === "text" && /escaped successfully/.test(String(m.args[2])))).toHaveLength(0);
  });

  it("should replay no escape after a reconnect: the first broadcast is the baseline", () => {
    const { run, lines } = speaking();
    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130), player("ally", "Wenna", 160, { escape: true })));
    expect(lines()).toEqual([]);
  });

  it("should play the server's exit_door_unlocked as the switch's hope line, never its words", () => {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
    vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
    vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      connectToServer(): void;
      showNotification(message: string, color: string): void;
    };
    run.init({ sessionID: "run-a" });
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    const said = loreOf(run).said;
    run.connectToServer();

    listeners.get("exit_door_unlocked")?.({ message: "Exit door unlocked! Run to escape!" });

    expect(said).toHaveBeenCalledWith({ text: "Far off, stone grinds on stone. A way out has woken.", tone: "hope" });
    expect(notified).not.toHaveBeenCalled();
  });
});

// FS-XWHZP R15 (I-XWHZP-2): the lines belong to the floor they were said on.
describe("BarrowspireScene lore lines on a floor change (FS-XWHZP R15)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should take the old floor's lore lines down when the party leaves it", () => {
    const { run } = onStage();
    const floor = run as unknown as { leaveFloor(): void };
    const cleared = loreOf(floor).cleared;

    floor.leaveFloor();

    expect(cleared).toHaveBeenCalledTimes(1);
  });

  // FS-TQZ5J § Change: Merge with main, the owner's 2026-11-14 call: the lines are the UI scene's, told
  // through the bridge as plain data; the dread line's tremor still shakes the run's camera, at the UI
  // scene's request as the line starts (FS-XWHZP R10)
  it("should tell the UI scene's lines through the bridge, and tremble its own camera when a dread line asks", () => {
    const { run } = onStage();
    const shake = vi.fn();
    const cameras = run.cameras as unknown as { main: Record<string, unknown> };
    cameras.main = { ...cameras.main, shake };
    const { bridge } = uiSceneOn(run, "run", { row: false });
    const told: unknown[] = [];
    bridge.onScreen({ lore: (message) => void told.push(message) });

    (run as unknown as { leaveFloor(): void }).leaveFloor();
    bridge.request({ kind: "tremor", durationMs: 220, intensity: 0.002 });

    expect(told).toEqual([{ world: "run", kind: "clear" }]);
    expect(shake).toHaveBeenCalledWith(220, 0.002);
  });
});

// FS-T60CR §F R27, R28 (I-T60CR-9): a currency take is a HUD notice; a gem's plays its own find
describe("BarrowspireScene a currency take (FS-T60CR §F R27, R28)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function connected() {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
    vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
    vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      connectToServer(): void;
      showNotification(message: string, backing: number, gem?: string): void;
      gameplaySounds: { play: ReturnType<typeof vi.fn> };
    };
    run.init({ sessionID: "run-a" });
    const play = vi.fn();
    run.gameplaySounds = { play };
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    run.connectToServer();
    return { notified, play, take: (payload: unknown) => listeners.get("currency_plunder")?.(payload) };
  }

  it("should show nothing and play nothing for a share of no gold and no gem", () => {
    const { notified, play, take } = connected();
    take({ taker: "Grimm", gold: 0, yours: false });

    expect(notified).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });
});

describe("BarrowspireScene a guarded chest's refusal (FS-KE075 §J R60)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function connected() {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
    vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
    vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      connectToServer(): void;
      showNotification(message: string, backing: number): void;
      containerView: { entityId: string | null; close: ReturnType<typeof vi.fn> };
      reaching?: string;
    };
    run.init({ sessionID: "run-a" });
    run.containerView = { entityId: null, close: vi.fn() };
    run.reaching = "chest-1";
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    const said = loreOf(run).said;
    run.connectToServer();
    return {
      run,
      notified,
      said,
      reply: (payload: unknown) => listeners.get("interact")?.(payload),
      cast: (payload: unknown) => listeners.get("cast_skill")?.(payload),
      equip: (payload: unknown) => listeners.get("equip")?.(payload),
      buy: (payload: unknown) => listeners.get("buy")?.(payload),
      useItem: (payload: unknown) => listeners.get("use_item")?.(payload),
      destroyItem: (payload: unknown) => listeners.get("destroy_item")?.(payload),
    };
  }

  // FS-DQ0VV §E R31 (I-DQ0VV-6): the run sends the gear's Destroy and hands each reply to the gear
  it("should send one destroy_item for the gear's Destroy, by the item's entity id, and no gear sound", () => {
    const { run } = connected();
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const played = vi.fn();
    Object.assign(run, { gameplaySounds: { play: played } });
    (run as unknown as { worldSide(): import("@/ui/uiBridge").WorldSide }).worldSide().answer({ kind: "destroy", item: "sword-1" });
    expect(sent.mock.calls).toEqual([[ActionType.DestroyItem, { item_entity_id: "sword-1" }]]);
    expect(played).not.toHaveBeenCalled();
    sent.mockRestore();
  });

  it("should hand each destroy_item reply to the gear by the item it names, a refusal with no notice", () => {
    const { run, notified, said, destroyItem } = connected();
    const told: unknown[] = [];
    (run as unknown as { ui: object }).ui = { ...NO_UI, gear: (m: unknown) => void told.push(m) };
    destroyItem({ success: false, reason: "not_in_run", item_entity_id: "sword-1", message: "you cannot destroy an item now" });
    destroyItem({ success: false, reason: "item_not_found", item_entity_id: "shield-1", message: "that item is not in your bag" });
    destroyItem({ success: true, item_entity_id: "helm-1" });
    // a reply naming no item answers none (review S1)
    destroyItem({ success: false, reason: "item_not_found" });
    destroyItem(undefined);
    expect(told).toEqual([
      { kind: "destroyAnswered", item: "sword-1", success: false },
      { kind: "destroyAnswered", item: "shield-1", success: false },
      { kind: "destroyAnswered", item: "helm-1", success: true },
    ]);
    expect(notified).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
  });

  // FS-4EC7Z §F R27, §G R31 (I-4EC7Z-6), as changed by FS-310T5 §A R2 (I-310T5-3): the cage's refusals on
  // an interact are the world's, lore lines; the same reasons on a cast's reply stay HUD notices
  it("should say the cage's refusal as a lore line in the client's words, and no HUD notice", () => {
    const { notified, said, reply } = connected();
    reply({ success: false, message: "the cage is locked", reason: "cage_locked" });
    reply({ success: false, message: "too many follow you already", reason: "too_many_allies" });
    expect(said.mock.calls.map(([line]) => line)).toEqual([
      { text: "Locked. Find the key.", tone: "lore" },
      { text: "Too many follow you already.", tone: "lore" },
    ]);
    expect(notified).not.toHaveBeenCalled();
  });

  it("should keep a cast's encounter refusal a HUD notice on the refused backing, and no lore line", () => {
    const { notified, said, cast } = connected();
    cast({ success: false, message: "the cage is open", reason: "cage_open" });
    expect(notified.mock.calls).toEqual([["The cage is already open.", palette.damageBright]]);
    expect(said).not.toHaveBeenCalled();
  });

  // FS-XWHZP R16: the world's reply is a lore line, in the client's words, never a HUD notice
  it("should give up the reach and say it will not open, as a lore line", () => {
    const { run, notified, said, reply } = connected();
    reply({ success: false, message: "its guards still stand", reason: "container_guarded" });

    expect(run.reaching).toBeUndefined();
    expect(said).toHaveBeenCalledTimes(1);
    expect(said).toHaveBeenCalledWith({ text: "It will not open.", tone: "lore" });
    expect(notified).not.toHaveBeenCalled();
  });

  it("should give up the reach on a chest out of reach too, the server's words a lore line (FS-XWHZP R17)", () => {
    const { run, said, notified, reply } = connected();
    reply({ success: false, message: "too far away to interact" });

    expect(run.reaching).toBeUndefined();
    expect(said).toHaveBeenCalledWith({ text: "too far away to interact", tone: "lore" });
    expect(notified).not.toHaveBeenCalled();
  });

  it("should say the stair's wait and the tome's line as lore lines (FS-XWHZP R16)", () => {
    const { said, notified, reply } = connected();
    reply({ success: false, message: "the party has not gathered at the stairs", reason: "party_not_gathered", missing: 2 });
    reply({ success: true, message: "", reason: "tome_taken" });
    reply({ success: false, message: "burned", reason: "altar_burned" });

    expect(said.mock.calls.map(([line]) => line)).toEqual([
      { text: "The stair waits. 2 of your party are not yet with you.", tone: "lore" },
      { text: "Wonder if I can burn it.", tone: "lore" },
    ]);
    expect(notified).not.toHaveBeenCalled();
  });

  it("should keep a refused equip a HUD notice: it is the interface's (FS-XWHZP R20)", () => {
    const { said, notified, equip } = connected();
    equip({ success: false, message: "You cannot wear that yet." });

    expect(notified).toHaveBeenCalledTimes(1);
    expect(notified.mock.calls[0][0]).toBe("You cannot wear that yet.");
    expect(said).not.toHaveBeenCalled();
  });

  it("should keep the reach, and an open coffer, through the empty frame that follows a reply", () => {
    const { run, reply } = connected();
    reply({ success: false, message: "" });

    expect(run.reaching).toBe("chest-1");
    expect(run.containerView.close).not.toHaveBeenCalled();
  });
});

// The server counts a timed open and says so on the player's own state, every tick; the client only
// draws it. Built against the FS's wire shape with fixture states (FS-MQYEX R18).
describe("BarrowspireScene the open bar (FS-MQYEX §D R21–R25; I-MQYEX-4)", () => {
  type TimedOpen = { entity_id: string; elapsed: number; duration: number };
  const blade = { entity_id: "i1", name: "Blade" };
  /** The player's own timed open on floor 1's chest, `elapsed` seconds into its 1.5. */
  const opening = (elapsed: number, entity_id = "c1"): TimedOpen => ({ entity_id, elapsed, duration: 1.5 });
  /** Floor 1 as this player's state: their timed open if any, and the chest shut or open. */
  const state = (
    timed_open?: TimedOpen,
    chest: { is_open?: boolean; items?: unknown[] } = {},
    others: unknown[] = [],
  ): GameState => {
    const floor = floorState(1);
    return {
      ...floor,
      // by the chest, which is at (150, 150)
      current_player: { ...player("me", "Aldric", 150), position: at(150, 150), ...(timed_open ? { timed_open } : {}) },
      other_players: others,
      containers: [{ ...floor.containers[0], is_open: false, items: [], ...chest }],
    } as GameState;
  };
  // every recorded sprite reports 10 px bounds at the origin: the bar over one is centred on x 5,
  // its foot 10 px above y 0

  function onStage() {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const scene = sceneOnStage();
    const view = { entityId: null as string | null, isOpen: false, open: vi.fn(), close: vi.fn(), setItems: vi.fn() };
    view.open.mockImplementation((id: string) => void (view.entityId = id));
    const clock = { delayedCall: vi.fn(), now: 1000 };
    const run = scene.run as unknown as FloorRun & {
      containerView: typeof view;
      watchedPlayerId?: string;
      events: Emitter;
      init(): void;
      toggleChest(id: string): void;
      showNotification(message: string, backing: number): void;
      update(time: number, delta: number): void;
    };
    run.containerView = view;
    run.time = clock;
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    /** Every open bar the scene made, and those still up and showing. */
    const made = () => scene.stage.made.filter((m) => m.kind === "graphics" && (m as { name?: string }).name === "open-bar");
    const bars = () => made().filter((m) => !m.destroyed && m.shown !== false);
    /** The bar's fill as last drawn: the latest rectangle filled. */
    const fill = () => {
      const [x, y, width, height] = bars()[0].last.fillRect as number[];
      return { x, y, width, height };
    };
    const chestSprite = () =>
      scene.stage.made.find((m) => m.kind === "sprite" && String(m.args[2]).startsWith("chest_")) as Made & {
        visible?: boolean;
      };
    /** One frame, no key down, with nothing else on stage to draw. */
    const frame = (ms: number) => {
      const up = { isDown: false };
      const keys = { left: up, right: up, up, down: up };
      Object.assign(run, {
        cursors: keys,
        wasd: keys,
        kit: { follow: vi.fn(), guarding: false, sync: vi.fn() },
        updateLighting: vi.fn(),
        updateOtherPlayersSmooth: vi.fn(),
        checkBuildingStatus: vi.fn(),
        updateTargetFrame: vi.fn(),
        sendMovementIntent: vi.fn(),
      });
      clock.now += ms;
      run.update(clock.now, ms);
    };
    return { run, view, clock, notified, made, bars, fill, chestSprite, frame };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should open no view on the E key or while the bar fills, then open it and drop the bar on the state that shows the container open", () => {
    const { run, view, bars } = onStage();
    run.handleGameStateUpdate(state());
    run.toggleChest("c1");
    run.handleGameStateUpdate(state(opening(0.75)));
    run.handleGameStateUpdate(state(opening(1.47)));
    expect(view.open).not.toHaveBeenCalled();
    expect(bars()).toHaveLength(1);

    run.handleGameStateUpdate(state(undefined, { is_open: true, items: [blade] }));
    expect(view.open).toHaveBeenCalledTimes(1);
    expect(view.open).toHaveBeenCalledWith("c1", "chest");
    expect(bars()).toHaveLength(0);
  });

  it("should stop at full and open nothing, whatever the state's times say", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state());
    run.toggleChest("c1");
    run.handleGameStateUpdate(state(opening(1.5)));
    run.handleGameStateUpdate(state(opening(9)));
    expect(view.open).not.toHaveBeenCalled();
  });

  it("should draw no bar from another player's state", () => {
    const { run, made } = onStage();
    const ally = { ...player("ally", "Wenna", 160), timed_open: opening(0.75) };
    run.handleGameStateUpdate(state(undefined, {}, [ally]));
    expect(made()).toHaveLength(0);
  });

  it("should draw no bar while spectating, and take down one that was up", () => {
    const { run, bars } = onStage();
    run.handleGameStateUpdate(state(opening(0.75)));
    expect(bars()).toHaveLength(1);

    run.watchedPlayerId = "ally";
    run.handleGameStateUpdate(state(opening(0.9)));
    expect(bars()).toHaveLength(0);
  });

  it.each(["shutdown", "destroy"])("should hold no bar past %s: the next run draws its own", (event) => {
    const { run, made, bars } = onStage();
    run.init();
    run.handleGameStateUpdate(state(opening(0.75)));
    run.events.emit(event);

    run.handleGameStateUpdate(state(opening(0.3)));
    expect(made()).toHaveLength(2);
    expect(bars().at(-1)).toBe(made()[1]);
  });

  // A cancel affects only the player it happened to: their reach ends with their timed open, so a
  // teammate opening the container later opens no view for them (FS-MQYEX R26, D13).
  describe("giving up the reach (FS-MQYEX §D R26; I-MQYEX-5)", () => {
    const opened = { is_open: true, items: [blade] };
    /** The same state with the player at `x` on the chest's row, as the server has them; the chest is at x 150. */
    const movedTo = (moved: GameState, x: number): GameState =>
      ({ ...moved, current_player: { ...moved.current_player, position: at(x, 150) } }) as GameState;
    /** The player standing by the shut chest, having pressed E on it. */
    function reached() {
      const stage = onStage();
      stage.run.handleGameStateUpdate(state());
      stage.run.toggleChest("c1");
      return stage;
    }

    it("should give up the reach when the timed open a state showed is gone with the container still shut", () => {
      const { run, view, bars, notified } = reached();
      run.handleGameStateUpdate(state(opening(0.3)));
      run.handleGameStateUpdate(state());

      expect(bars()).toHaveLength(0);
      expect(notified).not.toHaveBeenCalled();
      // a teammate finishes later: the chest is drawn open, and no view opens
      run.handleGameStateUpdate(state(undefined, opened));
      expect(view.open).not.toHaveBeenCalled();
    });

    it("should open the view on the state that both drops the timed open and shows the container open", () => {
      // the player's own finished, or a teammate's did while theirs ran
      const { run, view, bars } = reached();
      run.handleGameStateUpdate(state(opening(0.9)));
      run.handleGameStateUpdate(state(undefined, opened));

      expect(view.open).toHaveBeenCalledTimes(1);
      expect(view.open).toHaveBeenCalledWith("c1", "chest");
      expect(view.setItems).toHaveBeenCalledWith([blade], undefined);
      expect(bars()).toHaveLength(0);
    });

    it("should open the view for a reach made before the held state showed the player stopped", () => {
      // E pressed within a round trip of stopping: the state held at the press is older than the stop
      const stage = onStage();
      stage.run.handleGameStateUpdate(movedTo(state(), 140));
      stage.run.toggleChest("c1");
      const { run, view } = stage;

      // the server's answer: the player where they stopped, their timed open on the chest
      run.handleGameStateUpdate(state(opening(0.03)));
      run.handleGameStateUpdate(state(opening(0.5)));
      run.handleGameStateUpdate(state(opening(1.47)));
      run.handleGameStateUpdate(state(undefined, opened));

      expect(view.open).toHaveBeenCalledTimes(1);
      expect(view.open).toHaveBeenCalledWith("c1", "chest");
      expect(view.setItems).toHaveBeenCalledWith([blade], undefined);
    });

    it.each([
      ["keep", "in reach of the container, at its edge", 210, 1],
      ["give up", "out of reach of the container", 211, 0],
    ])("should %s a reach no state answered once the state has the player %s", (_what, _where, x, views) => {
      // the request was dropped and nothing ever comes: walking out of reach (60 px) ends the reach
      const { run, view } = reached();
      run.handleGameStateUpdate(movedTo(state(), x));

      run.handleGameStateUpdate(movedTo(state(undefined, opened), x));
      expect(view.open).toHaveBeenCalledTimes(views);
    });

    it("should give up the reach when its container has left the state", () => {
      const { run, view } = reached();
      run.handleGameStateUpdate({ ...state(), containers: [] });

      run.handleGameStateUpdate(state(undefined, opened));
      expect(view.open).not.toHaveBeenCalled();
    });

  });
});

// A hit that costs the player health closes the container view they have open: read from their own
// health in two states in a row, with no notice, and E opens it again at once. Fixture states only.
describe("BarrowspireScene a hit closes the container view (FS-1D6BX §Change: The container view closes when its player is hit; I-1D6BX-5)", () => {
  type TimedOpen = { entity_id: string; elapsed: number; duration: number };
  type Me = { max_health?: number; parries?: number; escape?: boolean; timed_open?: TimedOpen };
  const blade = { entity_id: "i1", name: "Blade" };
  const opening = (elapsed: number): TimedOpen => ({ entity_id: "c1", elapsed, duration: 1.5 });
  /**
   * A floor as this player's state, with `health`: they stand at its container `c1`, which is
   * open with a blade in it unless `chest` says otherwise, beside a slain monster's pile `p1`.
   */
  const state = (health: number, me: Me = {}, chest: { is_open?: boolean; kind?: string; items?: unknown[] } = {}, floor = 1): GameState => {
    const base = floorState(floor);
    const c1 = base.containers[0];
    return {
      ...base,
      current_player: { ...player("me", "Aldric", 150, { current_health: health }), position: c1.position, ...me },
      containers: [
        { ...c1, is_open: true, items: [blade], ...chest },
        { container_id: "pc", entity_id: "p1", kind: "drop_pile", position: at(c1.position.x + 10, 150), is_open: true, items: [blade] },
      ],
    } as GameState;
  };

  function onStage() {
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const scene = sceneOnStage();
    // the view as the scene sees it: open on a container until it is closed
    const view = {
      entityId: null as string | null,
      get isOpen() {
        return this.entityId !== null;
      },
      open: vi.fn(),
      close: vi.fn(),
      setItems: vi.fn(),
    };
    view.open.mockImplementation((id: string) => void (view.entityId = id));
    view.close.mockImplementation(() => void (view.entityId = null));
    const run = scene.run as unknown as FloorRun & {
      containerView: typeof view;
      events: Emitter;
      init(): void;
      toggleChest(id: string): void;
      showNotification(message: string, backing: number): void;
    };
    run.containerView = view;
    run.time = { delayedCall: vi.fn(), now: 1000 };
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    /** The open bars still up (FS-MQYEX R22). */
    const bars = () =>
      scene.stage.made.filter((m) => m.kind === "graphics" && (m as { name?: string }).name === "open-bar" && !m.destroyed);
    return { run, view, sent, notified, bars };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["coffer", "c1", "chest"],
  ])("should close the %s on a state with the player's health lower, with no notice and nothing sent", (_face, id, kind) => {
    const { run, view, sent, notified } = onStage();
    run.handleGameStateUpdate(state(100, {}, { kind }));
    run.toggleChest(id);
    expect(view.open).toHaveBeenCalledWith(id, kind);
    sent.mockClear();
    notified.mockClear();

    run.handleGameStateUpdate(state(90, {}, { kind }));

    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
    expect(notified).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });

  it("should leave the view open through a parried strike that costs nothing, and through a heal", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(60));
    run.toggleChest("c1");

    run.handleGameStateUpdate(state(60, { parries: 1 }));
    run.handleGameStateUpdate(state(80));
    run.handleGameStateUpdate(state(80));

    expect(view.isOpen).toBe(true);
    expect(view.close).not.toHaveBeenCalled();
  });

  it("should open the view again at once on E, and close it each time a state costs health", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(100));
    run.toggleChest("c1");
    run.handleGameStateUpdate(state(95));
    expect(view.isOpen).toBe(false);

    // the container is open: no reach, no timed open, the view is up on the key
    run.toggleChest("c1");
    expect(view.open).toHaveBeenCalledTimes(2);
    expect(view.isOpen).toBe(true);
    // a burn's next tick
    run.handleGameStateUpdate(state(90));
    expect(view.isOpen).toBe(false);

    run.toggleChest("c1");
    run.handleGameStateUpdate(state(90));
    expect(view.isOpen).toBe(true);
    expect(view.close).toHaveBeenCalledTimes(2);
  });

  it("should close nothing on the first state of a start, whatever the health in it", () => {
    const { run, view } = onStage();
    view.open("c1");
    run.handleGameStateUpdate(state(40));

    expect(view.isOpen).toBe(true);
  });

  it.each(["shutdown"])("should close nothing on the first state after a %s and a new start (a reconnect), with the health lower than before it", (end) => {
    const { run, view } = onStage();
    run.init();
    run.handleGameStateUpdate(state(100));
    run.events.emit(end);

    view.open("c1");
    run.handleGameStateUpdate(state(60));
    expect(view.isOpen).toBe(true);
    // the same start's next state is judged
    run.handleGameStateUpdate(state(50));
    expect(view.isOpen).toBe(false);
  });

  it("should close the view once on a floor change with the health lower, and leave one opened on the new floor alone", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(100));
    run.toggleChest("c1");

    run.handleGameStateUpdate(state(80, {}, {}, 2));
    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);

    run.toggleChest("c1");
    run.handleGameStateUpdate(state(80, {}, {}, 2));
    expect(view.isOpen).toBe(true);
  });

  it("should leave the view open when health fell only as far as max health did (gear taken off), and close it when it fell further", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(100, { max_health: 100 }));
    run.toggleChest("c1");

    run.handleGameStateUpdate(state(80, { max_health: 80 }));
    expect(view.isOpen).toBe(true);

    // 10 health gone with 5 max health: a hit
    run.handleGameStateUpdate(state(70, { max_health: 75 }));
    expect(view.isOpen).toBe(false);
  });

  it("should close nothing when no view is open: a hit, the killing hit, an escaped player, a state with no player", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(100));
    run.handleGameStateUpdate(state(90));
    run.handleGameStateUpdate(state(0));
    run.handleGameStateUpdate(state(0, { escape: true }));
    run.handleGameStateUpdate({ ...state(0), current_player: null });

    expect(view.close).not.toHaveBeenCalled();
  });

  it("should keep the last health seen through a state with no player", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(100));
    run.toggleChest("c1");
    run.handleGameStateUpdate({ ...state(100), current_player: null });
    expect(view.isOpen).toBe(true);

    run.handleGameStateUpdate(state(90));
    expect(view.isOpen).toBe(false);
  });

  it("should close the view on the killing hit", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(10));
    run.toggleChest("c1");
    run.handleGameStateUpdate(state(0));

    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
  });

  // the gear overlay is the UI scene's: the run tells it no close for a hit (FS-TQZ5J § Change: Phase 3, R52)
  it("should leave the gear and bag overlay as it is", () => {
    const { run, view } = onStage();
    const told: string[] = [];
    uiSceneOn(run, "run", { row: false }).bridge.onScreen({ gear: (message) => void told.push(message.kind) });
    run.handleGameStateUpdate(state(100));
    run.toggleChest("c1");
    run.handleGameStateUpdate(state(90));

    expect(view.isOpen).toBe(false);
    expect(told).not.toContain("close");
  });

  // The server cancels the timed open the hit landed on; the client only follows `timed_open`
  // (FS-MQYEX R23, R26). The hit itself touches neither the open bar nor the pending reach.
  describe("during a timed open (FS-MQYEX §D R22, R23, R26)", () => {
    const shut = { is_open: false, items: [] };
    /** The pile's view open, and a reach for the shut chest beside it that the server has answered. */
    function midOpen() {
      const stage = onStage();
      stage.run.handleGameStateUpdate(state(100, {}, shut));
      stage.run.toggleChest("p1");
      stage.run.toggleChest("c1");
      stage.run.handleGameStateUpdate(state(100, { timed_open: opening(0.3) }, shut));
      expect(stage.view.entityId).toBe("p1");
      expect(stage.bars()).toHaveLength(1);
      return stage;
    }

    it("should close the view and leave the bar and the reach while the state still sends the timed open", () => {
      const { run, view, bars } = midOpen();
      run.handleGameStateUpdate(state(90, { timed_open: opening(0.33) }, shut));
      expect(view.isOpen).toBe(false);
      expect(bars()).toHaveLength(1);

      // the reach is still pending: the container opening opens its view
      run.handleGameStateUpdate(state(90));
      expect(view.open).toHaveBeenLastCalledWith("c1", "chest");
      expect(view.isOpen).toBe(true);
      expect(bars()).toHaveLength(0);
    });

    it("should follow the server's cancel as before: the bar gone and the reach given up, by the state and not by the hit", () => {
      const { run, view, bars, notified } = midOpen();
      run.handleGameStateUpdate(state(90, {}, shut));
      expect(view.isOpen).toBe(false);
      expect(bars()).toHaveLength(0);
      expect(notified).not.toHaveBeenCalled();

      // a teammate finishes later: no view opens
      run.handleGameStateUpdate(state(90));
      expect(view.isOpen).toBe(false);
      expect(view.open).toHaveBeenCalledTimes(1);
    });

    it("should leave a view the same state opens for the reach: it was not open when the hit landed", () => {
      const { run, view } = midOpen();
      run.handleGameStateUpdate(state(90));

      expect(view.entityId).toBe("c1");
      // the next hit closes it
      run.handleGameStateUpdate(state(85));
      expect(view.isOpen).toBe(false);
    });

    it("should touch nothing with no view open: the bar and the reach go on", () => {
      const stage = onStage();
      const { run, view, bars } = stage;
      run.handleGameStateUpdate(state(100, {}, shut));
      run.toggleChest("c1");
      run.handleGameStateUpdate(state(100, { timed_open: opening(0.3) }, shut));
      run.handleGameStateUpdate(state(90, { timed_open: opening(0.33) }, shut));

      expect(view.close).not.toHaveBeenCalled();
      expect(bars()).toHaveLength(1);
      run.handleGameStateUpdate(state(90));
      expect(view.open).toHaveBeenCalledWith("c1", "chest");
    });
  });
});

describe("BarrowspireScene a move closes the container view (FS-1D6BX §Change: The container view closes when its player moves; I-1D6BX-6)", () => {
  type TimedOpen = { entity_id: string; elapsed: number; duration: number };
  type Me = { current_health?: number; timed_open?: TimedOpen };
  const blade = { entity_id: "i1", name: "Blade" };
  const opening = (elapsed: number): TimedOpen => ({ entity_id: "c1", elapsed, duration: 1.5 });
  /**
   * Floor 1 as this player's state, the server having them at `pos` (by the container `c1` at
   * 150, 150 unless said otherwise). `c1` is open with a blade in it unless `chest` says otherwise,
   * beside a slain monster's pile `p1`.
   */
  const state = (pos = at(150, 150), chest: { is_open?: boolean; kind?: string; items?: unknown[] } = {}, me: Me = {}, floor = 1): GameState => {
    const base = floorState(floor);
    const c1 = base.containers[0];
    return {
      ...base,
      current_player: { ...player("me", "Aldric", pos.x), position: pos, ...me },
      containers: [
        { ...c1, is_open: true, items: [blade], ...chest },
        { container_id: "pc", entity_id: "p1", kind: "drop_pile", position: at(c1.position.x + 10, 150), is_open: true, items: [blade] },
      ],
    } as GameState;
  };
  const shut = { is_open: false, items: [] };

  function onStage() {
    const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const scene = sceneOnStage();
    // the view as the scene sees it: open on a container until it is closed
    const view = {
      entityId: null as string | null,
      get isOpen() {
        return this.entityId !== null;
      },
      open: vi.fn(),
      close: vi.fn(),
      setItems: vi.fn(),
    };
    view.open.mockImplementation((id: string) => void (view.entityId = id));
    view.close.mockImplementation(() => void (view.entityId = null));
    const run = scene.run as unknown as FloorRun & {
      containerView: typeof view;
      playerPos?: { x: number; y: number };
      toggleChest(id: string): void;
      showNotification(message: string, backing: number): void;
      update(time: number, delta: number): void;
    };
    run.containerView = view;
    run.time = { delayedCall: vi.fn(), now: 1000 };
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    /** The open bars still up (FS-MQYEX R22). */
    const bars = () =>
      scene.stage.made.filter((m) => m.kind === "graphics" && (m as { name?: string }).name === "open-bar" && !m.destroyed);
    /** The view opened on `id` by E, the last state having the player at `pos`. */
    const openedAt = (id: string, pos = at(150, 150), chest = {}) => {
      run.handleGameStateUpdate(state(pos, chest));
      run.toggleChest(id);
      expect(view.entityId).toBe(id);
    };
    return { run, view, sent, notified, bars, openedAt };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["coffer", "c1", "chest"],
  ])("should close the %s on a state with the player 5 px from where the view opened, with no notice and nothing sent (R26)", (_face, id, kind) => {
    const { run, view, sent, notified, openedAt } = onStage();
    openedAt(id, at(150, 150), { kind });
    sent.mockClear();

    run.handleGameStateUpdate(state(at(155, 150), { kind }));

    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
    expect(notified).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });

  it("should close the view on the first of 2 px steps past 4 px: drift is measured from the baseline (R29)", () => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    run.handleGameStateUpdate(state(at(152, 150)));
    run.handleGameStateUpdate(state(at(154, 150)));
    expect(view.isOpen).toBe(true);

    run.handleGameStateUpdate(state(at(156, 150)));
    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
  });

  it("should take the baseline from the state held at the press for E on an open container (R27, M2)", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(at(140, 150)));
    run.handleGameStateUpdate(state(at(150, 150)));
    run.toggleChest("c1");

    run.handleGameStateUpdate(state(at(154, 150)));
    expect(view.isOpen).toBe(true);
    run.handleGameStateUpdate(state(at(155, 150)));
    expect(view.isOpen).toBe(false);
  });

  it.each([
    ["a Blink placed at once", [at(150, 220)]],
    ["a charge's states", [at(162, 150), at(174, 150)]],
  ])("should close the view on %s: whatever moved the body (R28)", (_what, moves) => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    for (const pos of moves) run.handleGameStateUpdate(state(pos));

    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
  });

  it("should judge the states' position, never the drawn body still easing toward it (M1)", () => {
    const { run, view } = onStage();
    run.handleGameStateUpdate(state(at(140, 150)));
    run.handleGameStateUpdate(state(at(150, 150)));
    // the drawn body trails the state's position, as a walk that just stopped leaves it
    expect(run.playerPos?.x).toBe(140);
    run.toggleChest("c1");

    // frames with no new state: the drawn body eases on to 150
    const up = { isDown: false };
    const keys = { left: up, right: up, up, down: up };
    Object.assign(run, {
      cursors: keys,
      wasd: keys,
      updateLighting: vi.fn(),
      updateOtherPlayersSmooth: vi.fn(),
      checkBuildingStatus: vi.fn(),
      sendMovementIntent: vi.fn(),
    });
    for (let frame = 0; frame < 5; frame++) run.update(frame * 16, 16);
    expect(run.playerPos?.x).toBeGreaterThan(145);
    expect(view.isOpen).toBe(true);

    run.handleGameStateUpdate(state(at(150, 150)));
    expect(view.isOpen).toBe(true);
  });

  it("should open the view again at once on E after a move closed it, with a new baseline (R27, R30)", () => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    run.handleGameStateUpdate(state(at(160, 150)));
    expect(view.isOpen).toBe(false);

    run.toggleChest("c1");
    expect(view.open).toHaveBeenCalledTimes(2);
    expect(view.isOpen).toBe(true);
    run.handleGameStateUpdate(state(at(160, 150)));
    expect(view.isOpen).toBe(true);

    run.handleGameStateUpdate(state(at(165, 150)));
    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(2);
  });

  it("should close nothing on a state with no player (escaped) and keep the baseline (M4)", () => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    run.handleGameStateUpdate({ ...state(), current_player: null });
    expect(view.isOpen).toBe(true);

    run.handleGameStateUpdate(state(at(155, 150)));
    expect(view.isOpen).toBe(false);
  });

  it("should close the view once when one state both hits and moves the player", () => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    run.handleGameStateUpdate(state(at(170, 150), {}, { current_health: 80 }));

    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);
  });

  it("should close the view once on a floor change and never compare the new floor's position with the old baseline", () => {
    const { run, view, openedAt } = onStage();
    openedAt("c1");
    run.handleGameStateUpdate(state(at(650, 150), {}, {}, 2));
    expect(view.isOpen).toBe(false);
    expect(view.close).toHaveBeenCalledTimes(1);

    run.toggleChest("c1");
    run.handleGameStateUpdate(state(at(650, 150), {}, {}, 2));
    expect(view.isOpen).toBe(true);
  });

  // with no view open, the reach and the open bar are FS-MQYEX R26's alone (R31)
  describe("with no view open, during a reach or a timed open (FS-MQYEX R26)", () => {
    it("should keep a reach no state has answered through a move within reach, and open its view", () => {
      const { run, view } = onStage();
      run.handleGameStateUpdate(state(at(150, 150), shut));
      run.toggleChest("c1");
      run.handleGameStateUpdate(state(at(170, 150), shut));

      run.handleGameStateUpdate(state(at(170, 150)));
      expect(view.close).not.toHaveBeenCalled();
      expect(view.open).toHaveBeenCalledWith("c1", "chest");
    });

    it("should give up a timed open's reach on a move as before, the bar following the state", () => {
      const { run, view, bars } = onStage();
      run.handleGameStateUpdate(state(at(150, 150), shut));
      run.toggleChest("c1");
      run.handleGameStateUpdate(state(at(150, 150), shut, { timed_open: opening(0.3) }));
      run.handleGameStateUpdate(state(at(156, 150), shut, { timed_open: opening(0.33) }));
      expect(bars()).toHaveLength(1);

      run.handleGameStateUpdate(state(at(156, 150)));
      expect(bars()).toHaveLength(0);
      expect(view.open).not.toHaveBeenCalled();
      expect(view.close).not.toHaveBeenCalled();
    });

  });
});

// A refresh into a run: the menu evicted its creatures, so the run downloads them again, and an
// end_game or a settlement sent meanwhile must still reach it (FS-C4JWH Edge States).
describe("BarrowspireScene messages while its art downloads (FS-C4JWH Edge States)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should end the run on an end_game that arrived before create, once create is done", () => {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
    vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
    vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      connectToServer(): void;
      openHeldMessages(): void;
      endRun(): void;
    };
    const endRun = vi.spyOn(run, "endRun").mockImplementation(() => {});

    run.init({ sessionID: "run-a" });
    listeners.get("end_game")?.({});
    expect(endRun).not.toHaveBeenCalled();
    run.connectToServer();
    run.openHeldMessages();

    expect(endRun).toHaveBeenCalledTimes(1);
  });
});

// A run that ends while it still downloads: end_game, its settlement and the hub arrive before
// create. The record will open once create hands the settlement over, so the hub waits behind it,
// as it does when the run has loaded (FS-GV8WN R23; FS-C4JWH Edge States).
describe("BarrowspireScene a run that ends while its art downloads (FS-C4JWH Edge States, FS-GV8WN R23)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function runBeforeCreate(sessionID: string) {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      resultHold: { hold(world: object, apply: (world: object) => void): boolean };
    };
    run.init({ sessionID });
    return { run, send: (action: string, payload: unknown) => listeners.get(action)?.(payload) };
  }

  it("should hold the hub behind the record its own held settlement will open", () => {
    const { run, send } = runBeforeCreate("run-a");
    send("end_game", {});
    send("settlement", { run_id: "run-a" });

    expect(run.resultHold.hold({ world_type: "hub" }, () => undefined)).toBe(true);
  });

  it("should let the hub in at once with no settlement held", () => {
    const { run, send } = runBeforeCreate("run-a");
    send("end_game", {});

    expect(run.resultHold.hold({ world_type: "hub" }, () => undefined)).toBe(false);
  });
});

// FS-PQ2TW §A R2, R5, R9; §B R11–R14; §C R19, R21, R22; FS-KE075 §H.41. I-PQ2TW-3: entering a run
// plays the first floor's card; a return plays nothing.
describe("BarrowspireScene arrival card (FS-PQ2TW §A–§C; I-PQ2TW-3)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useGameStore.setState({ floorMap: null });
  });

  type ArrivingRun = MapRun & { init(data?: object): void; create(): void; connectToServer(): void };

  /** A run scene started by a world switch that told it an arrival, or a return. */
  function startedAs(arrival: boolean) {
    const scene = sceneOnStage();
    const run = scene.run as unknown as ArrivingRun;
    const clock = { now: 0 };
    run.time = { delayedCall: vi.fn(), get now() { return clock.now; } };
    run.init({ sessionID: "run", arrival });
    // the real state path, without the harness' map-first shim (FS-KE075 §H.41)
    const handle = (Object.getPrototypeOf(run) as FloorRun).handleGameStateUpdate.bind(run);
    /** The words on screen now. */
    const words = () =>
      scene.stage.made.filter((m) => m.kind === "text" && !m.destroyed).map((m) => String(m.args[2]));
    /** Every card title ever drawn, gone or not. */
    const titles = () => scene.texts().map((t) => String(t.content)).filter((t) => /Floor$/.test(t));
    const veilFades = () =>
      (run.tweens as { add: ReturnType<typeof vi.fn> }).add.mock.calls.filter(
        ([t]) => t.targets === run.arrivalCard.parts[0] && t.alpha === 0,
      ).length;
    return { ...scene, run, clock, handle, words, titles, veilFades };
  }

  it("should hold the dark until floor 1 is built from its map, when the map comes late (R12; FS-KE075 §H.41)", () => {
    vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const { run, handle, words, veilFades } = startedAs(true);
    run.subscribeFloorMap();

    handle(bare(floorState(1)));
    expect(words()).toContain("The First Floor");
    expect(run.walls.size).toBe(0);
    expect(veilFades()).toBe(0);

    useGameStore.getState().receiveFloorMap(mapOf(floorState(1)));
    expect(run.walls.size).toBe(4);
    expect(veilFades()).toBe(1);
    run.floorMapUnsubscribe?.();
  });

  it("should play the arrival once, never again on its floor's next broadcasts", () => {
    const { run, titles } = startedAs(true);

    for (let i = 0; i < 3; i++) run.handleGameStateUpdate(floorState(1));

    expect(titles()).toEqual(["The First Floor"]);
  });

  it.each([
    [1, "The Second Floor"],
  ])("should play nothing on a return to floor %i, and the next climb's card after it (R5)", (floor, next) => {
    const { run, titles, words } = startedAs(false);

    run.handleGameStateUpdate(floorState(floor));
    run.handleGameStateUpdate(floorState(floor));

    expect(titles()).toEqual([]);
    expect(words()).not.toContain("The barrow takes you in.");
    expect(run.arrivalCard.parts).toHaveLength(0);
    if (!next) return;
    run.handleGameStateUpdate(floorState(floor + 1));
    expect(titles()).toEqual([next]);
  });

});

// The tower's music: loaded by the run, entered at its create, played on every floor and through a
// death, the run's end and the record, and let go at the run's end (FS-28DDG § Change: The tower's
// music on every floor of a run, W2–W4, W7, W9).
describe("BarrowspireScene the tower's music (FS-28DDG § Change: The tower's music on every floor of a run)", () => {
  /** The default level's gain under the tower's own ceiling of 1.0: what the run plays at with no setting kept (Tunes FS-28DDG). */
  const FULL = 0.6;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The run on stage, its music entered and faded in. */
  function playing() {
    const s = onStage();
    const run = s.run as unknown as Musical;
    const music = withTowerSound(run);
    run.handleGameStateUpdate(partyState());
    run.enterMusic();
    music.step(MUSIC_FADE_IN_MS);
    return { ...s, run, ...music };
  }

  it("should play on through every floor: a climb neither stops, restarts nor dips it (W3)", () => {
    const { run, sound, step } = playing();
    const heard = sound.volumes.length;

    run.leaveFloor();
    step(MUSIC_FADE_OUT_MS);

    expect(sound.calls).toEqual(["play"]);
    expect(sound.volumes.length).toBe(heard);
  });

  it("should play on through a death and the run's end (W7)", () => {
    const { run, sound, step } = playing();
    const heard = sound.volumes.length;

    run.handleGameStateUpdate(partyState(player("me", "Aldric", 130, { current_health: 0 })));
    (run as unknown as { input: { keyboard: unknown } }).input = { keyboard: { enabled: true } };
    run.endRun();
    step(MUSIC_FADE_OUT_MS);

    expect(sound.calls).toEqual(["play"]);
    expect(sound.volumes.length).toBe(heard);
  });

  it("should fall away over 1000 ms on the game's step once the run stops, then be stopped and freed (W4, W9)", () => {
    const { run, sound, step, settings, audio } = playing();
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    run.input = { keyboard: { enabled: true, removeCapture: vi.fn() } };

    run.resetRun("shutdown");
    settings.status = 8;
    step(MUSIC_FADE_OUT_MS / 2);
    expect(sound.volumes.at(-1)).toBeCloseTo(FULL / 2, 1);
    step(MUSIC_FADE_OUT_MS);

    expect(sound.volumes.at(-1)).toBe(0);
    expect(sound.calls).toEqual(["play", "stop", "destroy"]);
    expect(audio.has(TOWER_TRACK.key)).toBe(false);
  });

  it("should do nothing when the run is stopped during its first preload, before any create made the music (W9)", () => {
    const scene = new BarrowspireScene();
    const run = scene as unknown as Musical;
    scene.init();
    const { add, sound, events, audio } = withTowerSound(run);
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});

    expect(() => run.resetRun("shutdown")).not.toThrow();

    expect(add).not.toHaveBeenCalled();
    expect(sound.calls).toEqual([]);
    expect(events.listenerCount("step")).toBe(0);
    expect(audio.has(TOWER_TRACK.key)).toBe(true);
  });

  it("should fade a held, stopped sound from 0 and free it once SHUTDOWN when a later visit is stopped during its preload (W9, R13)", () => {
    const { run, sound, step, settings, audio, add } = playing();
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "offError").mockImplementation(() => {});
    run.input = { keyboard: { enabled: true, removeCapture: vi.fn() } };

    // the first visit ends while the next one already loads: stopped, but held for it
    run.resetRun("shutdown");
    settings.status = 2;
    step(MUSIC_FADE_OUT_MS + 16);
    expect(sound.calls).toEqual(["play", "stop"]);
    expect(audio.has(TOWER_TRACK.key)).toBe(true);
    const heard = sound.volumes.length;

    // that visit is stopped during its preload, before its create entered the music
    run.resetRun("shutdown");
    settings.status = 8;
    step(MUSIC_FADE_OUT_MS + 16);

    expect(sound.volumes.length).toBeGreaterThan(heard);
    expect(sound.volumes.slice(heard).every((v) => v === 0)).toBe(true);
    expect(sound.calls).toEqual(["play", "stop", "destroy"]);
    expect(audio.has(TOWER_TRACK.key)).toBe(false);
    expect(add).toHaveBeenCalledOnce();
  });

  it("should play nothing, and throw nothing, when the tower track failed to load (R14)", () => {
    const s = onStage();
    const run = s.run as unknown as Musical;
    const { audio, add } = withTowerSound(run);
    audio.clear();

    expect(() => run.enterMusic()).not.toThrow();
    expect(add).not.toHaveBeenCalled();
  });
});

// FS-TQZ5J § Change: Phase 2: the party (I-TQZ5J-9, I-TQZ5J-10): the party pieces are the UI scene's; the
// run reports what they read of it: the panel turned away at its end or with a chest open, the popups
// hidden at its end, the invites stacked above its chat window (FS-R82NV R28; FS-NCC9J R24; R38)
describe("BarrowspireScene what the party pieces read of it (FS-TQZ5J § Change: Phase 2: the party, R38)", () => {
  it("should turn the panel and the chat away at the run's end or with a container open, and hide the popups at its end", () => {
    const run = new BarrowspireScene() as unknown as {
      worldSide(): import("@/ui/uiBridge").WorldSide;
      runEnded: boolean;
      containerView?: { isOpen: boolean };
    };
    run.containerView = { isOpen: false };
    const side = run.worldSide();

    // the UI scene's chat is turned away by the run's end and an open chest (FS-TQZ5J § Change: Batch 6, R126)
    expect(side.blockers()).toMatchObject({ party: false, popups: false, chat: false });
    run.containerView.isOpen = true;
    expect(side.blockers()).toMatchObject({ party: true, popups: false, chat: true });
    run.containerView.isOpen = false;
    run.runEnded = true;
    expect(side.blockers()).toMatchObject({ party: true, popups: true, chat: true });
  });

});

// FS-TQZ5J § Change: Phase 2: the party (I-TQZ5J-11): the party frames are the UI scene's; the run hands
// each state of its own world it shows to the bridge, as plain data (FS-R82NV R34, R35; R38)
describe("BarrowspireScene the party frames' state ticks (FS-TQZ5J § Change: Phase 2: the party, R38)", () => {
  it("should hand the bridge each state it shows, its players as the frames read them", () => {
    const { run } = onStage();
    const seen: unknown[] = [];
    (run as unknown as { ui: object }).ui = { ...NO_UI, partySeen: (state: unknown) => void seen.push(state) };
    const first = partyState();
    const next = partyState(player("me", "Aldric", 130, { current_health: 25 }));

    run.handleGameStateUpdate(first);
    run.handleGameStateUpdate(next);

    const players = (s: unknown) => {
      const { current_player, other_players } = s as GameState;
      return { current_player, other_players };
    };
    expect(seen.map(players)).toEqual([first, next].map(players));
  });
});

// FS-TQZ5J § Change: Batch 6, R128 (batch 6 review, LOW): the run's end while the player types, end to end
// through the real pieces: the UI scene's real ChatWindow and its real ChatInput, the real bridge and its
// typing guard, the run's real endRun. Only the drawing and the DOM field are stand-ins.
describe("BarrowspireScene's end while the player types in the UI scene's chat (FS-TQZ5J § Change: Batch 6, R128)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A scene keyboard that writes each switch into `order`, as `<name> on` or `<name> off`. */
  function keyboardOf(name: string, order: string[]) {
    let on = true;
    // an accessor on the emitter itself: Object.assign would copy the getter's value, not the setter
    const keys = Object.assign(new EventEmitter(), { resetKeys: () => {}, removeCapture: () => {} });
    Object.defineProperty(keys, "enabled", {
      get: () => on,
      set: (value: boolean) => {
        on = value;
        order.push(`${name} ${value ? "on" : "off"}`);
      },
    });
    return keys as typeof keys & { enabled: boolean };
  }

  it("should cancel the line, hand both keyboards back, and only then turn the run's off: ChatWindow → ChatInput → endRun", () => {
    const { run } = onStage();
    const order: string[] = [];
    const runKeys = keyboardOf("run", order);
    Object.assign(run, { input: { keyboard: runKeys } });
    const { bridge } = uiSceneOn(run, "run", { row: false });
    // the UI scene, as the window draws on it: any drawing call answered, its own keyboard
    const any = absorbing();
    const uiKeys = keyboardOf("ui", order);
    const uiScene = {
      add: any,
      make: any,
      events: new EventEmitter(),
      scale: new EventEmitter(),
      cameras: { main: { originX: 0, originY: 0 } },
      input: Object.assign(new EventEmitter(), { keyboard: uiKeys }),
    } as unknown as ConstructorParameters<typeof ChatWindow>[0];
    // the DOM field: its focus and blur told to the input, as the browser's are
    const field = { value: "", channel: "area" as const, focused: false };
    const slot = new UiChatSlot(bridge, (wiring) =>
      new ChatWindow(uiScene, createChatStore(), 10, 700, {
        input: {
          mayOpen: wiring.mayOpen,
          keepsDraft: wiring.keepsDraft,
          send: () => {},
          makeField: (_scene, _rect, events) => ({
            get value() {
              return field.value;
            },
            set value(v: string) {
              field.value = v;
            },
            channel: field.channel,
            focus: () => ((field.focused = true), events.focused()),
            blur: () => ((field.focused = false), events.blurred()),
            moveTo: () => {},
            show: () => {},
            hide: () => {},
            destroy: () => {},
          }),
        },
        typing: wiring.typing,
        play: wiring.play,
      }),
    );
    slot.show(bridge.world);
    bridge.onWorld((report) => slot.show(report));

    // Enter on the UI scene's keyboard opens the input; the player types half a line
    uiKeys.emit("keydown-ENTER");
    field.value = "half a line";
    expect(bridge.ui.typing).toBe(true);
    expect(order).toEqual(["ui off", "run off"]);

    (run as unknown as { endRun(): void }).endRun();

    expect(order).toEqual(["ui off", "run off", "ui on", "run on", "run off"]);
    expect([field.focused, field.value, bridge.ui.typing]).toEqual([false, "", false]);
    expect([uiKeys.enabled, runKeys.enabled]).toEqual([true, false]);
  });
});

// FS-3103M §I R24-R28 as amended by A1 (I-3103M-7): the tome, the altar and the burn.
describe("BarrowspireScene the tome, the altar and the burn (FS-3103M §I)", () => {
  const manifest = JSON.parse(readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"));
  interface Summoned {
    bindRunInput(): void;
    showNotification(message: string, color: string): void;
    leaveFloor(): void;
  }

  /** This client's player at (130, 300); the tome and the altar beside them unless placed. */
  const tome = (x = 140, y = 300) => ({ entity_id: "tome-1", position: at(x, y) });
  const altar = (burned = false, x = 130, y = 340) => ({ entity_id: "altar-1", position: at(x, y), burned });
  const withTome = (fields: Partial<GameState> = {}): GameState => ({ ...partyState(), ...fields }) as GameState;

  function summoningOnStage(baked = true) {
    const stage = onStage();
    const run = stage.run as unknown as FloorRun & Summoned;
    if (baked) (run as unknown as { art: unknown }).art = new ArtLibrary(manifest, { warn: () => {} });
    // the menu slot is the UI scene's, drawn on the run's stage (FS-TQZ5J §D; merge with main, 2026-11-14)
    uiSceneOn(run, "run", { row: false });
    const keyHandlers: Record<string, () => void> = {};
    Object.assign(run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: vi.fn(),
      },
    });
    run.bindRunInput();
    const said = loreOf(run).said;
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    const option = (id: string) =>
      stage.stage.made.find((m) => (m as { name?: string }).name === `menu-${id}` && !m.destroyed);
    const interacts = () => stage.sent.mock.calls.filter(([a]) => a === ActionType.Interact);
    return {
      ...stage,
      run,
      said,
      notified,
      option,
      interacts,
      pressE: () => keyHandlers["keydown-E"](),
      pressEsc: () => uiFrame(run, { esc: { justDown: true } }),
      pick: (id: string) => option(id)?.handlers.pointerup(),
    };
  }

  describe("E at the tome and the altar (R25, R27)", () => {
    it("should take a listed tome with E: one interact for it", () => {
      const { run, pressE, interacts } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ tome: tome() }));
      pressE();
      expect(interacts()).toEqual([[ActionType.Interact, { entity_id: "tome-1" }]]);
    });

    it("should send the interact at once at an unburned altar without the tome", () => {
      const { run, pressE, interacts } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ altar: altar() }));
      pressE();
      expect(interacts()).toEqual([[ActionType.Interact, { entity_id: "altar-1" }]]);
      expect(menuOver(run)).toBeUndefined();
    });

    it("should send one interact for the altar on Burn, and take the confirm down", () => {
      const { run, pressE, pick, interacts } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ altar: altar(), tome_carried: true }));
      pressE();
      pick("burn");
      pick("burn");
      expect(interacts()).toEqual([[ActionType.Interact, { entity_id: "altar-1" }]]);
      expect(menuOver(run)).toBeUndefined();
    });

    it("should not reach a burned altar with E", () => {
      const { run, pressE, interacts } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ altar: altar(true) }));
      pressE();
      expect(interacts()).toEqual([]);
      expect(menuOver(run)).toBeUndefined();
    });
  });

  describe("the burn heard (R26 as amended by A1)", () => {
    const HELL = { text: "You hear a sound from hell", tone: "dread" };

    it("should play the hell line as a dread lore line on the altar's unburned-to-burned flip, never a HUD notice", () => {
      const { run, said, notified } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ altar: altar() }));
      run.handleGameStateUpdate(withTome({ altar: altar(true) }));
      run.handleGameStateUpdate(withTome({ altar: altar(true) }));
      expect(said.mock.calls.map(([line]) => line)).toEqual([HELL]);
      expect(notified).not.toHaveBeenCalled();
    });

    it("should take a first state as the baseline: nothing on a reconnect after the burn", () => {
      const { run, said } = summoningOnStage();
      run.handleGameStateUpdate(withTome({ altar: altar(true) }));
      expect(said).not.toHaveBeenCalled();
    });

  });

  describe("the tome and altar replies (R24 as amended by A1, R28)", () => {
    function replying() {
      const listeners = new Map<string, (payload: unknown) => void>();
      vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
      vi.spyOn(socketManager, "onError").mockImplementation(() => {});
      vi.spyOn(socketManager, "off").mockImplementation(() => {});
      vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
      vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
      vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
      const run = new BarrowspireScene() as unknown as Summoned & {
        init(data?: object): void;
        connectToServer(): void;
        reaching?: string;
      };
      run.init({ sessionID: "run-a" });
      run.reaching = "chest-1";
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      const said = loreOf(run).said;
      run.connectToServer();
      return { run, notified, said, reply: (payload: unknown) => listeners.get("interact")?.(payload) };
    }

    it("should play tome_taken and altar_without_tome as lore lines, never HUD notices", () => {
      const { said, notified, reply } = replying();
      reply({ success: true, reason: "tome_taken" });
      reply({ success: false, message: "a tome was burned here once", reason: "altar_without_tome" });
      expect(said.mock.calls.map(([line]) => line)).toEqual([
        { text: "Wonder if I can burn it.", tone: "lore" },
        { text: "A tome was burned here once, they say, to insult a demon.", tone: "lore" },
      ]);
      expect(notified).not.toHaveBeenCalled();
    });

    it("should say nothing for altar_burned, and let a refusal give up a coffer reach as any refusal does", () => {
      const { run, said, notified, reply } = replying();
      reply({ success: false, message: "the altar is burned", reason: "altar_burned" });
      expect(said).not.toHaveBeenCalled();
      expect(notified).not.toHaveBeenCalled();
      expect(run.reaching).toBeUndefined();
    });
  });
});

// FS-1J1CB §E R35: the run's bodies carry their auras, the player's own and every rival's: hidden
// with the body, stopped from the death clip until it rises.
describe("BarrowspireScene auras (FS-1J1CB R35)", () => {
  it("should follow each body alive and drawn, and none hidden, escaped or dead", () => {
    const scene = new BarrowspireScene() as unknown as Record<string, unknown> & { followAuras(time: number): void };
    const follow = vi.fn();
    const ownPos = { x: 100, y: 120 };
    Object.assign(scene, {
      auras: { follow },
      player: { visible: true },
      playerPos: ownPos,
      playerAnim: { crown: 76 },
      lastGameState: { current_player: { current_health: 40 } },
      otherPlayers: new Map([
        ["alive", { visible: true }],
        ["hidden", { visible: false }],
        ["dead", { visible: true }],
      ]),
      otherPlayersPos: new Map([
        ["alive", { x: 1, y: 2 }],
        ["hidden", { x: 3, y: 4 }],
        ["dead", { x: 5, y: 6 }],
      ]),
      otherPlayersPrevHp: new Map([
        ["alive", 30],
        ["dead", 0],
      ]),
      otherPlayersAnim: new Map([["alive", { crown: 80 }]]),
    });

    scene.followAuras(900);
    // the player falls: their own aura stops with the death clip
    (scene.lastGameState as { current_player: { current_health: number } }).current_player.current_health = 0;
    scene.followAuras(916);

    expect(follow.mock.calls).toEqual([
      ["self", ownPos, 76, 900],
      ["alive", { x: 1, y: 2 }, 80, 900],
      ["hidden", null, undefined, 900],
      ["dead", null, undefined, 900],
      ["self", null, 76, 916],
      ["alive", { x: 1, y: 2 }, 80, 916],
      ["hidden", null, undefined, 916],
      ["dead", null, undefined, 916],
    ]);
  });
});

// FS-X2CMM §I R47–R48 (I-X2CMM-12): the run draws the book's witchlights, runes and draughts and every body's
// book states from the state, for every viewer; E drinks a draught in reach by its id; a witchlight lifts the
// fog (exploration.test.ts, bookEffects.test.ts and bookStates.test.ts hold the rules).
describe("BarrowspireScene the class book's world effects and states (FS-X2CMM §I R47–R48)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Effect = import("@/types/gameState").BookEffectState;
  const effect = (id: string, kind: string, x: number, y = 300): Effect => ({ id, kind, x, y, remaining: 10 });

  function bookOnStage() {
    const stage = onStage();
    const run = stage.run as unknown as FloorRun & { bindRunInput(): void; leaveFloor(): void };
    const keyHandlers: Record<string, () => void> = {};
    Object.assign(run, {
      input: {
        setDefaultCursor: vi.fn(),
        keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) },
        on: vi.fn(),
      },
    });
    run.bindRunInput();
    const interacts = () => stage.sent.mock.calls.filter(([a]) => a === ActionType.Interact);
    return { ...stage, run, interacts, pressE: () => keyHandlers["keydown-E"]() };
  }

  it("should drink a draught within the interact reach with E, by its id, and send nothing for one past it", () => {
    const near = bookOnStage();
    near.run.handleGameStateUpdate({ ...partyState(), book_effects: [effect("d1", "draught", 140)] } as GameState);
    near.pressE();
    expect(near.interacts()).toEqual([[ActionType.Interact, { entity_id: "d1" }]]);
    vi.restoreAllMocks();

    const far = bookOnStage();
    far.run.handleGameStateUpdate({ ...partyState(), book_effects: [effect("d1", "draught", 230)] } as GameState);
    far.pressE();
    expect(far.interacts().filter(([, p]) => (p as { entity_id: string }).entity_id === "d1")).toEqual([]);
  });

});

// FS-5FZ4J §I R49, §J R53 (I-5FZ4J-9): a sealed floor's replies are HUD notices in their tones, never lore lines.
// FS-310T5 §A R1, R3, R6 (I-310T5-3): the seal's replies are lore lines, one a reply, never a HUD notice
describe("BarrowspireScene a sealed floor's replies (FS-5FZ4J §J R53)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function replying() {
    const listeners = new Map<string, (payload: unknown) => void>();
    vi.spyOn(socketManager, "on").mockImplementation((action, cb) => void listeners.set(action, cb));
    vi.spyOn(socketManager, "onError").mockImplementation(() => {});
    vi.spyOn(socketManager, "off").mockImplementation(() => {});
    vi.spyOn(socketManager, "isConnected").mockReturnValue(true);
    vi.spyOn(socketManager, "onConnectionStatusChange").mockReturnValue(() => {});
    vi.spyOn(socketManager, "onGameStateUpdate").mockReturnValue(() => {});
    const run = new BarrowspireScene() as unknown as {
      init(data?: object): void;
      connectToServer(): void;
      showNotification(text: string, backing: number): void;
      lastGameState?: Partial<GameState>;
    };
    run.init({ sessionID: "run-a" });
    const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
    const said = loreOf(run).said;
    run.connectToServer();
    return { run, notified, said, reply: (payload: unknown) => listeners.get("interact")?.(payload) };
  }

  it("should say a sealed stair's refusal by the seal's kind as one lore line, and no HUD notice", () => {
    const { run, notified, said, reply } = replying();
    run.lastGameState = { seal: { kind: "hidden_key", stage: 1, stages: 1, broken: false } };
    reply({ success: false, message: "the stairs are sealed", reason: "stairs_sealed" });
    expect(said.mock.calls).toEqual([[{ text: "The seal holds. The Hidden Key bars the way.", tone: "lore" }]]);
    expect(notified).not.toHaveBeenCalled();
  });

  it("should say the portcullis as one lore line, and nothing for a lever already down or a secret door already open", () => {
    const { notified, said, reply } = replying();
    reply({ success: false, message: "the portcullis is shut", reason: "portcullis_shut" });
    reply({ success: false, message: "the lever is down", reason: "lever_down" });
    reply({ success: false, message: "the door stands open", reason: "door_open" });
    reply({ success: false, message: "" });
    expect(said.mock.calls).toEqual([[{ text: "The portcullis will not lift by hand. A winch, somewhere.", tone: "lore" }]]);
    expect(notified).not.toHaveBeenCalled();
  });

});

// FS-PG5A4 §E R31, §C R19 (I-PG5A4-5): the run asks for the Left Alt card on every frame a chest or a detected
// trap is in view (what is in view is RevealCardTrigger's, tutorialTriggers.test.ts), only while the player is
// in play and once its arrival card has played; while that card plays it holds tutorial cards back.
describe("BarrowspireScene the Left Alt card's trigger (FS-PG5A4 §E R31, §C R19)", () => {
  interface Asking {
    update(time: number, delta: number): void;
    worldSide(): import("@/ui/uiBridge").WorldSide;
    ui: WorldUi;
    cameras: { main: Record<string, unknown> };
    arrivalCard: { parts: unknown[] };
    watchedPlayerId?: string;
    runEnded: boolean;
    kit: { follow(): void };
    resetRun(end: "shutdown" | "destroy"): void;
    inViewOf?: unknown;
    revealCard: { due(state: unknown, view: unknown, cell: number): boolean };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A run on floor 1 (a floor of buildings: its chest stands on the camera), its arrival card gone, a frame away. */
  function askingOnStage(me = player("me", "Aldric", 130)) {
    const stage = onStage();
    const run = stage.run as unknown as Asking;
    run.cameras.main = { ...run.cameras.main, scrollX: -5000, scrollY: -5000, displayWidth: 10000, displayHeight: 10000 };
    stage.run.handleGameStateUpdate(partyState(me));
    const keys = { left: { isDown: false }, right: { isDown: false }, up: { isDown: false }, down: { isDown: false } };
    Object.assign(run, {
      cursors: keys,
      wasd: keys,
      updateLighting: vi.fn(),
      updateOtherPlayersSmooth: vi.fn(),
      checkBuildingStatus: vi.fn(),
      sendMovementIntent: vi.fn(),
    });
    vi.spyOn(run.kit, "follow").mockImplementation(() => {});
    run.arrivalCard.parts = [];
    // a run lent no bridge asks a copy of `NO_UI`, so the shared one is never spied on
    if (run.ui === NO_UI) run.ui = { ...NO_UI };
    const tutorialDue = vi.spyOn(run.ui, "tutorialDue").mockImplementation(() => {});
    const frame = () => run.update(0, 16);
    return { run, tutorialDue, frame };
  }

  it("should ask for the reveal key's card on every frame a chest is in view, the UI scene's gate keeping it once", () => {
    const { tutorialDue, frame } = askingOnStage();
    frame();
    frame();
    expect(tutorialDue.mock.calls).toEqual([["reveal_key"], ["reveal_key"]]);
  });

  it("should not ask while nothing it watches is on the camera", () => {
    const { run, tutorialDue, frame } = askingOnStage();
    run.cameras.main = { ...run.cameras.main, scrollX: 90000, scrollY: 90000, displayWidth: 10, displayHeight: 10 };
    frame();
    expect(tutorialDue).not.toHaveBeenCalled();
  });

  it("should not judge while the arrival card plays, and hold tutorial cards back meanwhile (R19)", () => {
    const { run, tutorialDue, frame } = askingOnStage();
    run.arrivalCard.parts = [{}];
    frame();
    expect(tutorialDue).not.toHaveBeenCalled();
    expect(run.worldSide().blockers().tutorial).toBe(true);
    run.arrivalCard.parts = [];
    expect(run.worldSide().blockers().tutorial).toBe(false);
    frame();
    expect(tutorialDue).toHaveBeenCalledWith("reveal_key");
  });

  it("should never judge a dead or spectating player, nor once the run has ended", () => {
    const dead = askingOnStage(player("me", "Aldric", 130, { current_health: 0 }));
    dead.frame();
    expect(dead.tutorialDue).not.toHaveBeenCalled();

    const watching = askingOnStage();
    watching.run.watchedPlayerId = "ally";
    watching.frame();
    expect(watching.tutorialDue).not.toHaveBeenCalled();

    const ended = askingOnStage();
    ended.run.runEnded = true;
    ended.frame();
    expect(ended.tutorialDue).not.toHaveBeenCalled();
  });

});
