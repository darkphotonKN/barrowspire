import { expect, vi } from "vitest";
import type { WorldUi } from "@/ui/uiBridge";
/** Phaser's scene events are an eventemitter3 emitter: `once(event, fn, context)`. */
export interface Emitter {
  emit(event: string): boolean;
  listenerCount(event: string): number;
}

export const { BarrowspireScene, keepBodySize, projectileFlightOf, TOP_RIGHT_EDGE } = await import("./BarrowspireScene");
export const { socketManager } = await import("@/utils/class/SocketManager");export const { anchorAt, viewport } = await import("@/render/viewport");export const { sceneSystems } = await import("./sceneEnd.standin");
export const { absorbing } = await import("./phaser.standin");
const { recordingStage: recordingStandIn } = await import("./recordingStage.standin");
export type Made = import("./recordingStage.standin").Made;
export const { AimLine } = await import("@/render/effects/aimLine");
export const { ATTACK_PIN_MS } = await import("@/render/combat/playerCombat");export const { ArtLibrary } = await import("@/render/art/library");
export const { HoundSet, MonsterRoster, phaserHoundStage } = await import("@/render/creatures");
const { TRAIL_BED_DEPTH } = await import("@/render/world");
export const { palette, toCss } = await import("@/utils/canvasPalette");
export const { RESOURCE_HUD_AT } = await import("@/ui/ResourceHud");
export const { ActionType } = await import("@/assets/types/client");
export const { RUN_ACTIONS } = await import("./runActions");
export const { WORLD_THEMES, TOWER_BANDS, floorLook } = await import("@/render/world/worldTheme");
export const await_targetFrame = await import("@/ui/targetFrame");
export const await_floorArt = await import("@/render/art/floorArt");
export const await_minimap = await import("@/ui/minimap");
export const await_minimapMode = await import("@/ui/minimapMode");
export const await_topRightColumn = await import("@/ui/topRightColumn");
export const await_positionReadout = await import("@/ui/positionReadout");
export const await_minimapName = await import("@/ui/minimapName");
const await_progressHud = await import("@/ui/ProgressHud");
export const { ProgressHud: ProgressHudClass } = await_progressHud;
export const await_resourceHud = await import("@/ui/ResourceHud");
export const await_partyFramesLayout = await import("@/ui/partyFramesLayout");export type MarkerModes = import("@/render/creatures/markerMode").MarkerModes;
export const await_iso = await import("@/render/iso");export const { useGameStore } = await import("@/stores/gameStore");
export const { mountGearPieces } = await import("@/ui/gearPieces");
export const { gearPanelLayout, overlayLayout, panelClose } = await import("@/ui/gearOverlayLayout");
export const { cornerIconFrame } = await import("@/ui/hudCornerLayout");
export const { cornerRowOn } = await import("@/ui/uiSceneCorner.standin");
export const { gearOver, menuOver, partyPanelOver, uiSceneOn } = await import("@/ui/uiSceneMenu.standin");
export const { UiChatSlot, chatWiring } = await import("@/ui/uiSceneChat");
export const { ChatWindow } = await import("@/ui/ChatWindow");
export const { createChatStore } = await import("@/stores/chatStore");
/** Whether the UI scene's chat may take the keys over the run (FS-TQZ5J § Change: Batch 6, R126). */
export const chatMayOpen = (run: object) => chatWiring(uiSceneOn(run, "run", { row: false }).bridge).mayOpen();
/** The player typing in the UI scene's chat over the run, or not (FS-TQZ5J § Change: Batch 6, R127). */
export const typeInChat = (run: object, on = true) => uiSceneOn(run, "run", { row: false }).bridge.reportUi({ typing: on });
export const { barShownOver, hudOver } = await import("@/ui/uiSceneHud.standin");
export const { GameUiBridge, NO_UI, worldContainer } = await import("@/ui/uiBridge");
/**
 * The lore lines the run says through the UI bridge (FS-XWHZP; FS-TQZ5J § Change: Merge with main, the
 * owner's 2026-11-14 call): each line said handed to `said`, each floor-change clear to `cleared`. A run
 * lent no bridge says them to a copy of `NO_UI`, so the shared one is never spied on.
 */
export function loreOf(run: object) {
  const scene = run as { ui: WorldUi };
  if (scene.ui === NO_UI) scene.ui = { ...NO_UI };
  const said = vi.fn((_line: { text: string; tone: string }) => {});
  const cleared = vi.fn();
  vi.spyOn(scene.ui, "lore").mockImplementation((message) => {
    expect(message.world).toBe("run");
    if (message.kind === "say") said(message.line);
    else cleared();
  });
  return { said, cleared };
}
const { UiRecordSlot } = await import("@/ui/uiSceneRecord");
const { SettlementRecord } = await import("@/ui/SettlementRecord");
const { recordAnchor } = await import("@/ui/resolvedRow");

/**
 * The UI scene's settlement record over the run (FS-TQZ5J § Change: Phase 3, R57), as the UI scene builds
 * it: drawn from what the run hands through the bridge, a real SettlementRecord at its anchor, on the
 * run's own stage so a test finds its words and its Close where it found the run's; Close plays
 * menu_click, then asks the run to close it.
 */
function recordOverRun(run: object): void {
  const { bridge } = uiSceneOn(run, "run", { row: false });
  const slot = new UiRecordSlot(
    bridge,
    (anchor, onClose, onHovered) => new SettlementRecord(run as never, anchor, onClose, onHovered),
    () => recordAnchor(viewport),
  );
  bridge.onScreen({ record: (shown) => slot.show(shown, "run") });
}

/** A key as both scenes' key objects stand in for it here: pressed since the last frame, or not. */
interface PressedKey {
  justDown: boolean;
}

/**
 * One frame of the UI scene over the run, before the run's own (FS-TQZ5J R21): Esc and the menu's
 * keys read once each, as `UIScene.readKeys` reads its own key objects; the menu slot drawn on the
 * run's stage (`uiSceneOn`). The test's fake keys stand in for the UI scene's.
 */
export function uiFrame(run: object, keys: Partial<Record<"esc" | "enter" | "one" | "two" | "three" | "left" | "right", PressedKey>>): void {
  const down = (k?: PressedKey) => {
    const was = !!k?.justDown;
    if (k) k.justDown = false;
    return was;
  };
  const esc = down(keys.esc);
  const enter = down(keys.enter);
  const numbered = [keys.one, keys.two, keys.three].map(down).indexOf(true);
  const left = down(keys.left);
  const right = down(keys.right);
  uiSceneOn(run, "run", { row: false }).frame({ esc, enter, numbered, nudge: left === right ? undefined : left ? -1 : 1 });
}

/**
 * Whether a drawn text is the spectate switcher's words (FS-QPDKN § Change: The party death flow and the spectate
 * switcher, R159): the watched name alone since the owner's 「觀看時中間名字不用顯示watching了」 (2026-11-14), so
 * told from a name plate by its look, 14 px in watchedName, and its depth, one over the switcher's.
 */
export function isSwitcherWords(m: { args: unknown[]; depth?: number }): boolean {
  const style = m.args[3] as { fontSize?: string; color?: string } | undefined;
  return style?.fontSize === "14px" && style.color === toCss(palette.watchedName) && m.depth === 1001;
}

/** The UI scene's menu slot filled (or emptied) over the run (FS-TQZ5J R10), as every guard of the run's reads it. */
export function menuUpOver(run: object, open = true): void {
  uiSceneOn(run, "run", { row: false }).bridge.reportUi({ menuOpen: open });
}
export const { BAG_FULL_NOTICE } = await import("@/ui/bag");
export const { EventEmitter } = await import("eventemitter3");
export const { usePartyStore } = await import("@/stores/partyStore");
export const { readFileSync } = await import("node:fs");
export const { join } = await import("node:path");
export type GameState = import("@/types/gameState").ClientGameState;

/** The run state a started scene has built, as the reconnect path finds it. */
export interface RunState {
  events: Emitter;
  gameStateUnsubscribe?: () => void;
  walls: Map<string, unknown>;
  buildings: unknown[];
  serverBuildingsCreated: boolean;
  otherPlayers: Map<string, unknown>;
  player?: unknown;
  runEnded?: boolean;
  fx?: unknown;
  hits?: unknown;
  lightMap?: unknown;
  projectiles?: unknown;
  monsters?: unknown;
  resolvedCard?: unknown;
  floorText?: unknown;
  shownFloor: number | undefined;
  lastStamp?: { floor?: number; floor_change?: number };
  stairs: {
    sync(stairs: { entity_id: string; position: { x: number; y: number } }[]): void;
    nearby(me: { x: number; y: number }): string | null;
  };
  add: unknown;
}

/** The run's button labels as the game's EB Garamond measures them, 13 px bold, letter-spaced 1 (R122). */
const LABEL_WIDTHS: Record<string, number> = { WATCH: 56, LEAVE: 46, SETTLEMENT: 96 };
const measuredWidth = (words: string) => LABEL_WIDTHS[words] ?? words.length * 7;
const recordingStage = () => recordingStandIn({ textWidth: measuredWidth, placed: false, records: true });

/** The run state the floor rebuild works on, as the scene holds it. */
export interface FloorRun {
  add: unknown;
  physics: unknown;
  tweens: unknown;
  time: unknown;
  cameras: unknown;
  art: unknown;
  input: unknown;
  monsters?: unknown;
  hounds?: unknown;
  monsterTargeting: import("@/render/creatures").MonsterTargeting;
  lightMap?: unknown;
  projectiles?: unknown;
  groundLayer?: unknown;
  occluders: { size: number };
  handleGameStateUpdate(state: GameState): void;
  endRun(): void;
}

export const at = (x: number, y: number) => ({ x, y });

/**
 * The player's body as drawn at `pos`: what the inside test and the silhouette read of it, sorted
 * by its footprint, with the 10 px bounds every recorded object reports.
 */
export const drawnPlayer = (pos: { x: number; y: number }) => ({
  visible: true,
  setVisible: () => {},
  getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  depth: await_iso.worldDepth(pos.x, pos.y),
  texture: { key: "art:warrior" },
  frame: { name: "warrior/idle/0/0" },
  x: pos.x,
  y: pos.y,
  originX: 0.5,
  originY: 0.9,
  scaleX: 1,
  scaleY: 1,
  flipX: false,
  parentContainer: null,
});

/** A house of four walls with its top-left corner at (x, y). */
const house = (id: string, x: number, y: number, wallIds: string[]) =>
  wallIds.map((entity_id, i) => ({
    house_id: id,
    entity_id,
    position: [at(x, y), at(x, y + 160), at(x, y), at(x + 200, y)][i],
    width: i < 2 ? 200 : 10,
    height: i < 2 ? 10 : 160,
  }));

export const monster = (entity_id: string, x: number, action: "idle" | "dead" = "idle") => ({
  entity_id,
  archetype: "ghoul" as const,
  name: "Ghoul",
  level: 1,
  elite: false,
  boss: false,
  position: at(x, 300),
  facing: at(1, 0),
  action,
  current_health: action === "dead" ? 0 : 10,
  max_health: 10,
});

/**
 * One floor's broadcast. Floor 2 reuses some of floor 1's entity ids on purpose: an ECS may
 * hand a cleared id out again, and a reused id must still be built fresh for the new floor.
 */
export function floorState(
  floor: number,
  opts: { switchOn?: boolean; doorOpen?: boolean } = {},
): GameState {
  const x = floor === 1 ? 100 : 600;
  return {
    session_id: "run",
    world_type: "run",
    current_player: null,
    other_players: [],
    items: [],
    walls: house(`h${floor}`, x, 100, ["w1", "w2", `w3_${floor}`, `w4_${floor}`]),
    doors: [{ entity_id: "d1", position: at(x + 90, 260), width: 20, height: 10, is_open: false }],
    containers: [
      { container_id: "c", entity_id: "c1", kind: "chest", position: at(x + 50, 150), is_open: false, items: [] },
    ],
    escape_doors: [
      { entity_id: `e${floor}`, position: at(x, 600), is_open: !!opts.doorOpen, is_locked: !opts.doorOpen },
    ],
    switches: [
      { entity_id: `s${floor}`, position: at(x + 300, 600), switch_id: 1, is_activated: !!opts.switchOn },
    ],
    stairs: floor < 3 ? [{ entity_id: `st${floor}`, position: at(x + 400, 700) }] : [],
    projectiles: [
      { entity_id: "p1", projectile_type: "fireball", position: at(x, 400), velocity: { vx: 1, vy: 0 } },
    ],
    monsters: [monster("m1", x), monster(`m_dead_${floor}`, x + 50, "dead")],
    floor,
    escaped_count: 0,
  };
}

/** A counter tween run to its end at once: the fog's fade (FS-SRA9J §C.13) as the state path sees it. */
function finishAtOnce(config: { onUpdate?: (t: { getValue(): number }) => void; onComplete?: () => void }) {
  config.onUpdate?.({ getValue: () => 1 });
  config.onComplete?.();
  return { stop: vi.fn() };
}

/** The walls a run scene has built of its floor, by entity id. */
export const wallsOf = (run: object) => (run as { walls: Map<string, unknown> }).walls;

export function sceneOnStage() {
  const scene = new BarrowspireScene();
  const run = scene as unknown as FloorRun;
  const stage = recordingStage();
  const logger = { warn: () => {} };
  const lights: unknown[] = [];
  /** Each fixed light's halo gate, as the scene handed it over. */
  const gates = new Map<unknown, () => boolean>();
  const painted: { id: string }[][] = [];
  const grounds: unknown[] = [];
  run.add = stage.add;
  // no run's map is held until the server sends one (FS-KE075 §H.40)
  useGameStore.setState({ floorMap: null });
  // the server's part (FS-KE075 §F.32): a floor's map goes before its first state, so a fixture
  // state's walls become that floor's map and the state itself carries none, as a run's never does
  const apply = run.handleGameStateUpdate.bind(run);
  run.handleGameStateUpdate = (state: GameState) => {
    const { walls, ...frame } = state;
    const held = useGameStore.getState().floorMap;
    const fresh = held?.floor !== state.floor || held?.floor_change !== state.floor_change || held?.session_id !== state.session_id;
    // the map carries the state's floor change, as the server's does (FS-2A6D8 §F R35)
    const change = state.floor_change === undefined ? {} : { floor_change: state.floor_change };
    if (walls && state.floor !== undefined && fresh)
      useGameStore.getState().receiveFloorMap({ session_id: state.session_id, floor: state.floor, width: 1440, height: 960, walls, ...change });
    apply(frame as GameState);
  };
  run.physics = {
    world: { setBounds: vi.fn() },
    add: {
      staticGroup: () => stage.make("staticGroup"),
      sprite: (...args: unknown[]) => stage.make("sprite", args),
      collider: () => {},
    },
  };
  run.tweens = { add: vi.fn(), killTweensOf: vi.fn(), addCounter: vi.fn(finishAtOnce) };
  run.time = { delayedCall: vi.fn() };
  // the fog of war's canvas textures (FS-SRA9J §C.13): each one paints, refreshes and goes; and the
  // minimap's vignette (FS-56CKV §A.2), a gradient painted once its key is asked for
  (run as unknown as { textures: unknown }).textures = {
    exists: () => false,
    createCanvas: (_key: string, w: number, h: number) => ({
      getContext: () => ({
        createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        createLinearGradient: () => ({ addColorStop: vi.fn() }),
        fillRect: vi.fn(),
      }),
      putData: vi.fn(),
      refresh: vi.fn(),
      setFilter: vi.fn(),
      destroy: vi.fn(),
    }),
    // the scratch a chunk's wall shadows are drawn into (FS-V8FT3 §E): recorded, and gone after
    addDynamicTexture: (key: string, w: number, h: number) => stage.make("dynamicTexture", [key, w, h]),
  };
  // what the ground draws off the display list: its wall shadows' shapes and cuts (FS-V8FT3 §E)
  (run as unknown as { make: unknown }).make = { graphics: () => stage.make("graphics", ["off the display list"]) };
  // the HUD lays out in the logical view, which the viewport owns (FS-ZAJMH R2)
  viewport.set({ width: 800, height: 600, renderScale: 1 });
  run.cameras = {
    main: { width: 800, height: 600, centerX: 400, centerY: 300, startFollow: vi.fn() },
  };
  // the game's pointer look, whose base the run sets (FS-KYPQ9 § Change: The pressed hand, P5)
  const cursor = vi.fn();
  run.input = {};
  Object.assign(run, { pointerLook: { base: cursor } });
  run.art = ArtLibrary.empty(logger);
  run.monsters = new MonsterRoster(
    {
      sprite: () => stage.make("sprite") as never,
      text: (content, style) => stage.make("text", [0, 0, content, style]) as never,
      graphics: () => stage.make("graphics") as never,
    },
    run.art as InstanceType<typeof ArtLibrary>,
    run.monsterTargeting,
  );
  // the archers' hounds (FS-X2CMM §I R47), through the scene's own stage builder
  run.hounds = new HoundSet(
    phaserHoundStage(
      {
        add: {
          sprite: (...args: unknown[]) => stage.make("sprite", args),
          graphics: () => stage.make("graphics"),
        },
      } as never,
      TRAIL_BED_DEPTH,
    ),
    run.art as InstanceType<typeof ArtLibrary>,
  );
  // made with the world theme's ambient, as the scene makes it; each later change recorded with
  // whether the floor's fog stood when it came (FS-SRA9J §Change: Lighter fog and lit regions, F8)
  const lit = {
    ambient: (run as unknown as { worldLook: { ambient: number } }).worldLook.ambient,
    ambients: [] as { ambient: number; fog: boolean }[],
  };
  run.lightMap = {
    add: (source: unknown, gate?: () => boolean) => {
      lights.push(source);
      if (gate) gates.set(source, gate);
    },
    remove: (source: unknown) => {
      const at = lights.indexOf(source);
      if (at >= 0) lights.splice(at, 1);
      gates.delete(source);
    },
    clear: () => lights.splice(0),
    clearTransient: () => {},
    // a short-lived pool (a book effect's, FS-X2CMM R47): kept off the fixed lights' list
    addTransient: (spec: object) => ({ ...spec, alive: true, remove: () => {} }),
    get ambient() {
      return lit.ambient;
    },
    ambients: lit.ambients,
    setAmbient: (ambient: number) => {
      lit.ambient = ambient;
      lit.ambients.push({ ambient, fog: !!(run as unknown as { dungeon?: { fog?: unknown } }).dungeon?.fog });
    },
  };
  run.groundLayer = {
    paint: (houses: { id: string }[], floor?: unknown) => {
      painted.push(houses);
      if (floor) grounds.push(floor);
    },
    // the walls' shadows laid over it, and forgotten on a climb (FS-V8FT3 §E, §F): not under test here
    shade: () => {},
    unshade: () => {},
  };
  // the satchel a coffer opens into, closed: the state path only asks what it shows
  Object.assign(run, {
    containerView: { entityId: null, isOpen: false, open: vi.fn(), close: vi.fn(), setItems: vi.fn() },
  });
  const texts = () =>
    stage.made.filter((m) => m.kind === "text").map((m) => ({ content: m.args[2], style: m.args[3] as { fontFamily?: string; fontSize?: string; stroke?: string } }));
  // the UI scene up over the run, as the run's report brings it up: its notices drawn on the run's
  // stage, on the run's clock and tweens (FS-TQZ5J A2 R33), and its settlement record (§ Change: Phase 3, R57)
  uiSceneOn(run, "run", { row: false });
  recordOverRun(run);
  // and its HUD: the bars, the potion cell, the level bar and the ability card, drawn on the run's stage
  // from what the run hands through the bridge (FS-TQZ5J § Change: Batch 5, R67, R68)
  hudOver(run, "run");
  return { run, stage, lights, gates, painted, grounds, texts, cursor };
}

/** What the scene built of a floor: its walls, its perimeter and dressing once done, its size. */
export interface MapRun extends FloorRun {
  walls: Map<string, unknown>;
  perimeter?: unknown[];
  dressing?: unknown[];
  lastStamp?: { floor?: number; floor_change?: number };
  /** The shared arrival card (FS-PQ2TW R37): the dark first, then the card, while one is up. */
  arrivalCard: { parts: unknown[] };
  mapWidth: number;
  mapHeight: number;
  subscribeFloorMap(): void;
  floorMapUnsubscribe?: () => void;
}

/** `state` as the server sends a run's: no walls key (FS-KE075 §F.34). */
export const bare = (state: GameState): GameState => {
  const { walls: _walls, ...frame } = state;
  return frame as GameState;
};

/** The floor map of `state`'s floor, its walls the fixture's. */
export const mapOf = (state: GameState, size = { width: 1440, height: 960 }) => ({
  session_id: state.session_id,
  floor: state.floor!,
  ...size,
  walls: state.walls!,
});

/** A player as the broadcast lists them, at `x` on the row the ghoul stands on. */
export const player = (
  id: string,
  username: string,
  x: number,
  fields: { escape?: boolean; current_health?: number } = {},
) => ({
  id,
  entity_id: `e_${id}`,
  username,
  class: "warrior",
  position: at(x, 300),
  direction: { vx: 0, vy: 0, speed: 0 },
  escape: false,
  current_health: 100,
  max_health: 100,
  ...fields,
});

/** Floor 1 with this client's player at `meX` and an ally beside the living ghoul at x 100. */
export function partyState(
  me: ReturnType<typeof player> | null = player("me", "Aldric", 130),
  ally = player("ally", "Wenna", 160),
): GameState {
  return {
    ...floorState(1),
    current_player: me,
    other_players: [ally],
  } as GameState;
}

/**
 * A real party panel on a bare stand-in scene, refused by `refused`: the scene's own rule for T
 * and the Party icon (FS-R82NV R28; FS-3EBCA R8). Its invite field is a silent stand-in.
 */
const { partyPanelOn: panelOn } = await import("@/ui/partyPanel.standin");
export const partyPanelOn = (
  refused: () => boolean,
  wrapper?: { act(run: () => void): void },
  store?: import("@/ui/partyPanel.standin").PanelStore,
) => panelOn(refused, { wrapper, store });

const { hearWorld } = await import("@/ui/uiSceneSounds.standin");

/**
 * The run's interface sounds, as the UI scene plays them (FS-TQZ5J R22): its game lent a UI bridge with the
 * UI scene's player on a recording stand-in for the game's sound (every effect cached, the context
 * running, the level the default), and the world reported as create reports it. Returns the effects
 * played since the last read, by name (FS-WDM0X S10).
 */
export function hearOn(scene: Record<string, unknown>): () => string[] {
  return hearWorld(scene, "run");
}

export function onStage() {
  const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
  const scene = sceneOnStage();
  const sprites = () => scene.stage.made.filter((m) => m.kind === "sprite");
  /** The roster's sprites, in broadcast order: made bare, where players are made at a texture. */
  const monsters = () => sprites().filter((m) => m.args.length === 0);
  /** Player sprites, in the order the broadcast built them: this client's first. Not their head layers (FS-4X983 R19). */
  const players = () => sprites().filter((m) => m.args.length > 0 && m.name !== "head");
  return { ...scene, sent, monsters, players };
}

export const { HEAL_LOOK } = await import("@/render/effects/shimmer");

export const { artLoaderStandin, shippedManifest, RESIDENT_ART_PAGES } = await import("@/render/art/artLoader.standin");
export const { atlasTextureKey } = await import("@/render/art/library");

// The run loads its creatures and the boss at entry, for every floor (FS-C4JWH §B R9).
export const { withSpecLooks } = await import("@/render/art/artLoader.standin");

const fixture = (await import("@/render/world/dungeon.fixture.json")).default;
const await_dungeon = await import("@/render/world/dungeon");export const { RegionGrid } = await_dungeon;
export const { ChunkGrid, CHUNK_MAX, DUNGEON_CHUNK } = await import("@/render/world/chunks");
export const { FIXED_LIGHT_CAP } = await import("@/render/world/floorLights");
export const { GROUND_DEPTH, GROUND_MARGIN, GroundLayer } = await import("@/render/world/scene");
export const await_fog = await import("@/render/world/fog");
export const await_exploration = await import("@/render/world/exploration");
export const { TOWER_TRACK, MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, MUSIC_LEVEL_RAMP_MS } = await import("@/audio/worldMusic");

/**
 * The run's game as its music reaches it (FS-28DDG § Change: The tower's music on every floor of a
 * run): the tower track in the audio cache, a sound recording its volumes, plays, stops and destroy,
 * the game's step (which goes on past the scene's stop), and the scene's status.
 */
export function withTowerSound(run: object) {
  const audio = new Set([TOWER_TRACK.key]);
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
  const add = vi.fn((_key: string, _config: unknown) => sound);
  const events = new EventEmitter();
  const settings = { status: 5 };
  Object.assign(run, {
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
  /** The game steps on, in 16 ms frames. */
  const step = (ms: number) => {
    for (let t = 0; t < ms; t += 16) events.emit("step", t, 16);
  };
  return { audio, sound, add, step, settings, events };
}

/** The run's music, as the scene's wiring reaches it. */
export interface Musical {
  enterMusic(): void;
  resetRun(end: "shutdown" | "destroy"): void;
  leaveFloor(): void;
  endRun(): void;
  handleGameStateUpdate(state: unknown): void;
  input: unknown;
}

// The dungeon fixture floor (FS-KE075 §H.44–§H.47), its stage and what its tests read of it.
export const manifest = JSON.parse(readFileSync(join(__dirname, "../../public/art/manifest.json"), "utf8"));
export const { projectedBounds, screenToWorld } = await_iso;
type Dungeon = import("@/render/world/dungeon").DungeonMap;
export const grid = new RegionGrid(fixture as Dungeon);

export interface DungeonRun extends MapRun {
  worldLook: unknown;
  buildings: unknown[];
  view?: unknown;
  showNearChunks(): void;
}

/** The golden's floor as floor 1's map, and floor 1's snapshot with no walls, its chest in room 1. */
export const dungeonMap = { session_id: "run", floor: 1, ...(fixture as Dungeon & { walls: GameState["walls"] }) };
/** Who stands on the floor: this client's player and the rest of the party (none by default). */
export type Party = Pick<GameState, "current_player" | "other_players">;
export const dungeonState = (party: Partial<Party> = {}): GameState => ({
  ...bare(floorState(1)),
  ...party,
  doors: [],
  containers: [{ container_id: "c", entity_id: "c1", kind: "chest", position: at(4120, 1800), is_open: false, items: [] }],
  escape_doors: [{ entity_id: "e1", position: at(4000, 1200), is_open: false, is_locked: true }],
  switches: [{ entity_id: "s1", position: at(3000, 900), switch_id: 1, is_activated: false }],
  stairs: [{ entity_id: "st1", position: at(1000, 1200) }],
});

/**
 * The fixture floor on stage: its map, then its first snapshot (or, `late`, the snapshot first
 * and the map after it), `extra` laid over the snapshot.
 */
export function dungeonStage(
  party: Partial<Party> = {},
  extra: Partial<GameState> = {},
  {
    late = false,
    without,
    map = dungeonMap,
    arrival = false,
    spy,
  }: { late?: boolean; without?: string; map?: typeof dungeonMap; arrival?: boolean; spy?: (run: unknown) => void } = {},
) {
  const scene = sceneOnStage();
  const { stage } = scene;
  const run = scene.run as unknown as DungeonRun;
  run.worldLook = WORLD_THEMES.tower;
  // a start that is an arrival (FS-PQ2TW R8), not a return; and what a test watches before the first broadcast
  (run as unknown as { arrival: boolean }).arrival = arrival;
  spy?.(run);
  // `without`: the manifest's sheets whose name starts so are missing (a bake without them)
  const sheets = Object.fromEntries(Object.entries(manifest.sheets).filter(([name]) => !without || !name.startsWith(without)));
  run.art = new ArtLibrary({ ...manifest, sheets }, { warn: () => {} });
  // the ground is the scene's own, painted in the stage's render textures
  run.groundLayer = undefined;
  const camera = run.cameras as { main: Record<string, unknown> };
  Object.assign(camera.main, { scrollX: 0, scrollY: 0, displayWidth: 1280, displayHeight: 720, setBackgroundColor: vi.fn() });
  const handle = (Object.getPrototypeOf(run) as FloorRun).handleGameStateUpdate.bind(run);
  // every stamp into each render texture the stage makes (it keeps only the last call's args)
  const stamped = new Map<Made, unknown[][]>();
  const add = run.add as Record<string, (...a: unknown[]) => unknown>;
  run.add = new Proxy(add, {
    get: (target, kind) => {
      if (kind !== "renderTexture") return target[kind as string];
      return (...args: unknown[]) => {
        const rt = target.renderTexture(...args) as Record<string, (...a: unknown[]) => unknown>;
        const list: unknown[][] = [];
        stamped.set(stage.made.at(-1)!, list);
        return new Proxy(rt, {
          get: (o, prop) => (prop === "stamp" ? (...a: unknown[]) => (list.push(a), o) : o[prop as string]),
        });
      };
    },
  });
  if (late) {
    (run as unknown as { subscribeFloorMap(): void }).subscribeFloorMap();
    handle({ ...dungeonState(party), ...extra });
  }
  useGameStore.getState().receiveFloorMap(map as never);
  if (!late) handle({ ...dungeonState(party), ...extra });
  /** Looks at a screen point: the camera's view centred on it, and what stands near it shown. */
  const look = (x: number, y: number) => {
    Object.assign(camera.main, { scrollX: x - 640, scrollY: y - 360 });
    run.showNearChunks();
  };
  return { ...scene, run, handle, look, camera, stamped };
}

export const chunks = new ChunkGrid(projectedBounds(4800, 3200, GROUND_MARGIN), DUNGEON_CHUNK);
/** The sprites a sheet name starts with: its frame name is `{sheet}/…`. */
export const drawn = (made: Made[], prefix: string) =>
  made.filter((m) => m.kind === "sprite" && !m.destroyed && String(m.args[3] ?? "").startsWith(prefix));
export const chunkOf = (m: Made) => chunks.indexAt({ x: m.args[0] as number, y: m.args[1] as number });
/** Whether a recorded object is shown: as made, until setVisible says otherwise. */
export const shownNow = (m: Made) => (m as Made & { visible?: boolean }).visible !== false;

/** A chest standing at a world point, as a snapshot carries it. */
export const chestAt = (id: string, p: { x: number; y: number }) =>
  ({ container_id: id, entity_id: id, kind: "chest", position: at(p.x, p.y), is_open: false, items: [] }) as GameState["containers"][number];
interface Dressed {
  piece: { at: { x: number; y: number } };
  sprites: Made[];
  gone: boolean;
}
export const dressedOf = (run: unknown) => (run as { dungeon: { dressed: Dressed[] } }).dungeon.dressed;
export const placesOf = (run: unknown) => dressedOf(run).map(({ piece: { at: p } }) => `${p.x},${p.y}`);

/** A party member in every region, so the fog of war (FS-SRA9J) hides nothing. */
export const everyRegion = (): Partial<Party> => ({
  other_players: grid.regions.map(({ id, cells: [{ x, y }] }) => ({
    ...player(`m${id}`, `M${id}`, 0),
    position: at((x + 0.5) * 80, (y + 0.5) * 80),
  })) as GameState["other_players"],
});
