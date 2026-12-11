import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "eventemitter3";
import type { RecordView } from "@/ui/settlement";
import type { QuestNotice } from "@/ui/questNotices";

/** A scene's textures where the notice board's art counts as painted already: nothing is painted ahead in these tests. */
const PAINTED = { exists: () => true, getTextureKeys: () => [], remove: () => true, createCanvas: () => null };

// Only the UI scene's own config and its fit are under test: a Phaser stand-in whose Scene records
// the config it was made with, and the scene plugin base ViewportFit extends.
vi.mock("phaser", () => {
  class Scene {
    static configs: unknown[] = [];
    constructor(config: unknown) {
      Scene.configs.push(config);
    }
  }
  class ScenePlugin {
    systems: unknown;
    constructor(scene: { sys: unknown }) {
      this.systems = scene.sys;
    }
  }
  const phaser = {
    Scene,
    Plugins: { ScenePlugin },
    Scenes: { Events: { READY: "ready", DESTROY: "destroy", SHUTDOWN: "shutdown", SLEEP: "sleep", WAKE: "wake" } },
    Input: {
      Keyboard: {
        // Phaser's JustDown: true once per press, and reading it clears the press
        JustDown: (key: { justDown: boolean }) => {
          const pressed = key.justDown;
          key.justDown = false;
          return pressed;
        },
        KeyCodes: { ESC: 27, ENTER: 13, ONE: 49, TWO: 50, THREE: 51, FOUR: 52, LEFT: 37, RIGHT: 39, E: 69, I: 73, B: 66, C: 67, TAB: 9 },
      },
    },
  };
  return { ...phaser, default: phaser };
});

// The party panel itself is PartyPanel.test's: here a recording stand-in for what the UI scene mounts
// for each world (FS-TQZ5J § Change: Phase 2: the party, R36), its refusal, opening and wrapper kept.
const partyMounts = vi.hoisted(
  () =>
    [] as {
      blocked: () => boolean;
      opening?: () => void;
      wrapper?: { act(run: () => void): void };
      open: boolean;
      destroyed: boolean;
      keeps: boolean;
      play?: (effect: string) => void;
      covered?: (field: { x: number; y: number; width: number; height: number }) => boolean;
    }[],
);
vi.mock("@/ui/PartyPanel", () => ({
  mountPartyPanel: (
    _scene: unknown,
    {
      blocked,
      opening,
      wrapper,
      play,
      covered,
    }: {
      blocked: () => boolean;
      opening?: () => void;
      wrapper?: { act(run: () => void): void };
      play?: (effect: string) => void;
      covered?: (field: { x: number; y: number; width: number; height: number }) => boolean;
    },
  ) => {
    const panel = { blocked, opening, wrapper, open: false, destroyed: false, keeps: false, play, covered };
    partyMounts.push(panel);
    return {
      isOpen: () => panel.open,
      close: () => {
        const was = panel.open;
        panel.open = false;
        return was;
      },
      toggle: () => {
        if (!panel.blocked()) panel.open = !panel.open;
      },
      relayout: () => {},
      keepsField: () => panel.keeps,
      destroy: () => void (panel.destroyed = true),
    };
  },
}));

// The invite prompt and the ready check themselves are their own tests': here recording stand-ins for
// what the UI scene mounts for each world (§ Change: Phase 2: the party, R36), their wiring kept.
const popupMounts = vi.hoisted(
  () =>
    [] as {
      kind: "prompt" | "ready";
      hidden: () => boolean;
      floor?: () => number | undefined;
      destroyed: boolean;
      play?: (effect: string) => void;
    }[],
);
vi.mock("@/ui/PartyInvitePrompt", () => ({
  mountPartyInvitePrompt: (
    _scene: unknown,
    hidden: () => boolean,
    floor?: () => number | undefined,
    play?: (effect: string) => void,
  ) => {
    const made = { kind: "prompt" as const, hidden, floor, destroyed: false, play };
    popupMounts.push(made);
    return { relayout: () => {}, destroy: () => void (made.destroyed = true) };
  },
}));
vi.mock("@/ui/PartyReadyCheck", () => ({
  mountPartyReadyCheck: (_scene: unknown, hidden: () => boolean, play?: (effect: string) => void) => {
    const made = { kind: "ready" as const, hidden, destroyed: false, play };
    popupMounts.push(made);
    return { relayout: () => {}, destroy: () => void (made.destroyed = true) };
  },
}));

// The party frames themselves are PartyFrames.test's: here a recording stand-in, the ticks it was shown kept.
const frameMounts = vi.hoisted(() => [] as { shown: unknown[]; destroyed: boolean; play?: (effect: string) => void }[]);
vi.mock("@/ui/PartyFrames", () => ({
  mountPartyFrames: (_scene: unknown, _art: unknown, play?: (effect: string) => void) => {
    const made = { shown: [] as unknown[], destroyed: false, play };
    frameMounts.push(made);
    return { show: (state: unknown) => void made.shown.push(state), destroy: () => void (made.destroyed = true) };
  },
}));

// The gear overlay, its source and the container view themselves are their own tests': here a recording
// stand-in for what the UI scene builds for each world (FS-TQZ5J § Change: Phase 3, R50), its wiring kept.
const gearMounts = vi.hoisted(
  () =>
    [] as {
      world: string;
      wiring: {
        wrapper: { act(run: () => void): void };
        take(item: unknown): void;
        link(item: unknown): void;
        tipsAvoid(): unknown;
        askDestroy(item: unknown): void;
      };
      inventory: boolean;
      character: boolean;
      released: boolean;
      log: string[];
      container?: { open?: string; destroyed: boolean; ground: object; log: string[] };
    }[],
);
vi.mock("@/ui/gearPieces", () => ({
  mountGearPieces: (_scene: unknown, _art: unknown, world: string, wiring: (typeof gearMounts)[number]["wiring"]) => {
    const made: (typeof gearMounts)[number] = { world, wiring, inventory: false, character: false, released: false, log: [] };
    gearMounts.push(made);
    const gear = {
      isInventoryOpen: () => made.inventory,
      isCharacterOpen: () => made.character,
      stashOpen: () => false,
      toggle: () => (made.inventory = !made.inventory),
      toggleCharacter: () => (made.character = !made.character),
      hide: () => {
        const was = made.inventory || made.character;
        made.inventory = made.character = false;
        return was;
      },
      equipKey: () => (made.inventory ? (made.log.push("E"), true) : false),
      openStash: () => false,
      seen: () => void made.log.push("seen"),
      setCharacterLevel: () => {},
      taken: () => {},
      roomForOne: () => true,
      release: () => void (made.released = true),
      destroy: (item: { entity_id: string }) => void made.log.push(`destroy ${item.entity_id}`),
    };
    // the overlay as the destroy confirm holds it (FS-DQ0VV R20)
    const overlay = {
      setInert: (on: boolean) => void made.log.push(`inert ${on}`),
      markDestroying: (id: string) => void made.log.push(`mark ${id}`),
      clearDestroying: (id?: string) => void made.log.push(`clear ${id}`),
    };
    if (world === "hub") return { gear, overlay };
    const box = { open: undefined as string | undefined, destroyed: false, ground: {}, log: [] as string[] };
    made.container = box;
    return {
      gear,
      overlay,
      container: {
        get isOpen() {
          return box.open !== undefined;
        },
        get entityId() {
          return box.open;
        },
        open: (id: string) => void (box.open = id),
        close: () => void (box.open = undefined),
        closeNow: () => void (box.open = undefined),
        setItems: () => {},
        lootFirst: () => void box.log.push("F"),
        pointerMove: (x: number, y: number) => void box.log.push(`move ${x},${y}`),
        pointerDown: (x: number, y: number) => (box.log.push(`down ${x},${y}`), true),
        owns: (o: unknown) => o === box.ground,
        relayout: () => {},
        destroy: () => void (box.destroyed = true),
      },
    };
  },
}));

// The destroy confirm's drawing is DestroyConfirm.test's: here a recording stand-in, its answers kept (FS-DQ0VV R16).
const confirmsShown = vi.hoisted(() => [] as { spec: { destroy(): void; keep(): void }; down: boolean }[]);
vi.mock("@/ui/DestroyConfirm", () => ({
  showDestroyConfirm: (_scene: unknown, spec: (typeof confirmsShown)[number]["spec"]) => {
    const drawn = { spec, down: false };
    confirmsShown.push(drawn);
    return { relayout: () => {}, destroy: () => void (drawn.down = true) };
  },
}));

// The tutorial card's drawing is TutorialCard.test's: here a recording stand-in, its press kept (FS-PG5A4 R6).
const cardsShown = vi.hoisted(() => [] as { spec: { card: { id: string }; press(): void }; closed: boolean }[]);
vi.mock("@/ui/TutorialCard", () => ({
  showTutorialCard: (_scene: unknown, spec: (typeof cardsShown)[number]["spec"]) => {
    const drawn = { spec, closed: false };
    cardsShown.push(drawn);
    return { relayout: () => {}, close: () => void (drawn.closed = true), destroy: () => void (drawn.closed = true) };
  },
}));

// The account's seen cards are tutorialStore.test's: here a stand-in that owes every card, its reads and
// marks kept (FS-PG5A4 §D).
const seenCards = vi.hoisted(() => ({ loads: 0, pressed: [] as string[] }));
vi.mock("@/stores/tutorialStore", () => ({
  useTutorialStore: {
    getState: () => ({
      load: () => void (seenCards.loads += 1),
      claim: () => true,
      pressed: (id: string) => void seenCards.pressed.push(id),
    }),
  },
}));

// The passive tree's overlay itself is PassiveTreeOverlay.test's: here a recording stand-in for what the UI
// scene builds for each world (FS-8RZ51 R32–R36), its wiring kept.
const treeMounts = vi.hoisted(
  () =>
    [] as {
      wiring: { world: string; dismiss(): void };
      open: boolean;
      shown: unknown[];
      log: string[];
      ground: object;
      destroyed: boolean;
    }[],
);
vi.mock("@/ui/PassiveTreeOverlay", () => ({
  mountPassiveTree: (_scene: unknown, wiring: (typeof treeMounts)[number]["wiring"]) => {
    const made = { wiring, open: false, shown: [] as unknown[], log: [] as string[], ground: {}, destroyed: false };
    treeMounts.push(made);
    return {
      isOpen: () => made.open,
      open: () => void (made.open = true),
      close: () => void (made.open = false),
      show: (source: unknown) => void made.shown.push(source),
      pointerMove: (x: number, y: number) => void made.log.push(`move ${x},${y}`),
      pointerDown: (x: number, y: number) => (made.log.push(`down ${x},${y}`), true),
      owns: (o: unknown) => o === made.ground,
      relayout: () => {},
      destroy: () => void (made.destroyed = true),
    };
  },
}));

// The class book's window itself is ClassBookPanel.test's: here a recording stand-in for what the UI scene
// builds for the run (FS-X2CMM R36–R39), its wiring kept.
const bookMounts = vi.hoisted(
  () =>
    [] as {
      wiring: { dismiss(): void };
      open: boolean;
      shown: unknown[];
      frames: number[];
      log: string[];
      ground: object;
      destroyed: boolean;
    }[],
);
vi.mock("@/ui/ClassBookPanel", () => ({
  mountClassBook: (_scene: unknown, wiring: (typeof bookMounts)[number]["wiring"]) => {
    const made = { wiring, open: false, shown: [] as unknown[], frames: [] as number[], log: [] as string[], ground: {}, destroyed: false };
    bookMounts.push(made);
    return {
      isOpen: () => made.open,
      open: () => void (made.open = true),
      close: () => void (made.open = false),
      show: (source: unknown) => void made.shown.push(source),
      frame: (now: number) => void made.frames.push(now),
      pointerMove: (x: number, y: number) => void made.log.push(`move ${x},${y}`),
      pointerDown: (x: number, y: number) => (made.log.push(`down ${x},${y}`), true),
      owns: (o: unknown) => o === made.ground,
      relayout: () => {},
      destroy: () => void (made.destroyed = true),
    };
  },
}));

// The quest log's window itself is QuestLogPanel.test's: here a recording stand-in for what the UI scene
// builds for each world (FS-VHYYH R48–R51), its wiring kept.
const questMounts = vi.hoisted(() => [] as { open: boolean; shown: unknown[]; wheeled: number[]; destroyed: boolean }[]);
vi.mock("@/ui/QuestLogPanel", () => ({
  mountQuestLog: () => {
    const made = { open: false, shown: [] as unknown[], wheeled: [] as number[], destroyed: false };
    questMounts.push(made);
    return {
      isOpen: () => made.open,
      open: () => void (made.open = true),
      close: () => void (made.open = false),
      show: (view: unknown) => void made.shown.push(view),
      pointerMove: () => {},
      pointerDown: () => made.open,
      pointerWheel: (_x: number, _y: number, dy: number) => (made.wheeled.push(dy), made.open),
      owns: (o: unknown) => o === "the quest log's ground",
      relayout: () => {},
      destroy: () => void (made.destroyed = true),
    };
  },
}));

// The quest tracker itself is QuestTracker.test's: here a recording stand-in, its wiring kept (FS-VHYYH §G,
// owner 2026-12-11).
const trackerMounts = vi.hoisted(
  () => [] as { wiring: { reveal(id: string): void; fold(): void }; frames: { y: number }[]; destroyed: boolean }[],
);
vi.mock("@/ui/QuestTracker", () => ({
  mountQuestTracker: (_scene: unknown, wiring: { reveal(id: string): void; fold(): void }) => {
    const made = { wiring, frames: [] as { y: number }[], destroyed: false };
    trackerMounts.push(made);
    return {
      show: (_view: unknown, frame: { y: number }) => void made.frames.push(frame),
      pointerMove: () => {},
      pointerDown: () => false,
      owns: () => false,
      destroy: () => void (made.destroyed = true),
    };
  },
}));

// The lore line's dust is loreDust.test's: here a stand-in that plays nothing, so the UI scene's lore
// lines need no art (FS-XWHZP R6, R7).
vi.mock("@/render/effects/loreDust", () => ({
  LoreDust: class {
    start = () => false;
    burst = () => false;
    move = () => {};
    stop = () => {};
    clear = () => {};
    forget = () => {};
  },
}));

// The mailbox itself is LetterPanel.test's and MailboxEnvelope.test's: here a recording stand-in for what
// the UI scene builds for the town (FS-TQZ5J § Change: Batch 4: the mailbox, R101), the scene it is built
// on and its wiring kept.
const mailboxMounts = vi.hoisted(
  () =>
    [] as {
      scene: unknown;
      wiring: {
        blocked(): boolean;
        opening(): void;
        level(): number | undefined;
        wrapper: { act(run: () => void): void };
        play(effect: string): void;
      };
      relayouts: number;
      destroyed: boolean;
    }[],
);
vi.mock("@/ui/mailboxHud", () => ({
  mountMailbox: (scene: unknown, _art: unknown, wiring: (typeof mailboxMounts)[number]["wiring"]) => {
    const made = { scene, wiring, relayouts: 0, destroyed: false };
    mailboxMounts.push(made);
    return { relayout: () => void made.relayouts++, destroy: () => void (made.destroyed = true) };
  },
}));

// The chat window itself is ChatWindow.test's: here a recording stand-in for what the UI scene builds for
// each world (FS-TQZ5J § Change: Batch 6, R125), the scene it is built on and its wiring kept.
const chatMounts = vi.hoisted(
  () =>
    [] as {
      scene: unknown;
      wiring: {
        mayOpen(): boolean;
        keepsDraft(): boolean;
        typing(on: boolean): void;
        play(effect: string): void;
      };
      keeps: boolean;
      /** Whether a press lies on the window by its place (R129). */
      holds: boolean;
      top: number;
      synced: number;
      destroyed: boolean;
      /** The items linked into the window (FS-KBA4Q R3). */
      linked: unknown[];
      /** Where its text field is shown; null while hidden. */
      field: unknown;
    }[],
);
vi.mock("@/ui/chatPiece", () => ({
  mountChat: (scene: unknown, wiring: (typeof chatMounts)[number]["wiring"]) => {
    const made = { scene, wiring, keeps: false, holds: false, top: 468, synced: 0, destroyed: false, linked: [] as unknown[], field: null as unknown };
    chatMounts.push(made);
    return {
      link: (item: unknown) => void made.linked.push(item),
      fieldRow: () => made.field,
      holds: () => made.holds,
      keepsField: () => made.keeps,
      topEdge: () => made.top,
      sync: () => void made.synced++,
      destroy: () => void (made.destroyed = true),
    };
  },
}));

const Phaser = await import("phaser");
const { UIScene } = await import("./UIScene");
const { UI_SCENE } = await import("@/components/uiSceneLifecycle");
const { ViewportFit } = await import("@/render/viewport/ViewportFit");
const { fitGame, viewport } = await import("@/render/viewport");
const { Viewport } = await import("@/render/viewport/viewport");
const { GameUiBridge, NO_FACTS, lendUiBridge } = await import("@/ui/uiBridge");
const { cornerIconFrame } = await import("@/ui/hudCornerLayout");
const { questNotices } = await import("@/ui/questNotices");
const { QUEST_BANNER } = await import("@/ui/questBannerModel");

/** A camera that records its size and zoom as the viewport fits it. */
function camera() {
  const fitted: string[] = [];
  const cam = {
    width: 0,
    height: 0,
    zoomX: 1,
    displayWidth: 1080,
    displayHeight: 720,
    scrollX: 0,
    scrollY: 0,
    roundPixels: true,
    renderRoundPixels: true,
    useBounds: false,
    setSize: (w: number, h: number) => void fitted.push(`size ${w}x${h}`),
    setZoom: (z: number) => void fitted.push(`zoom ${z}`),
    setOrigin: () => undefined,
    setBounds: () => undefined,
    setScroll: () => undefined,
    setFollowOffset: () => undefined,
    startFollow: () => undefined,
    clampX: (x: number) => x,
    clampY: (y: number) => y,
    preRender: () => undefined,
    getViewMatrix: () => ({ translate: () => undefined }),
    matrixCombined: { translate: () => undefined },
  };
  return { cam, fitted };
}

describe("UIScene (FS-TQZ5J R1, R6)", () => {
  const before = viewport.current();
  afterEach(() => viewport.set(before));

  it("should be the scene keyed UIScene, and name no scene plugins of its own: the game's, ViewportFit among them, are its (R1, R6)", () => {
    const configs = (Phaser.Scene as unknown as { configs: unknown[] }).configs;

    new UIScene();

    // a `plugins` list in a scene's config replaces the game's default scene plugins
    // (Phaser 4.2.1 scene/GetScenePlugins.js), so the UI scene would go unfitted
    expect(configs.at(-1)).toEqual({ key: UI_SCENE });
  });

  it("should have its camera fitted as it starts, and re-fitted on a render-scale change while it sleeps (R6)", () => {
    const { cam, fitted } = camera();
    const sys = { events: new EventEmitter(), cameras: { main: cam } };
    viewport.set({ width: 1080, height: 720, renderScale: 1.5 });
    new ViewportFit({ sys } as never, {} as never, "viewportFit").boot();

    sys.events.emit("ready");
    expect(fitted).toEqual(["size 1620x1080", "zoom 1.5"]);

    // fitGame re-fits every scene in the game's list, a sleeping one included (getScenes(false))
    const view = new Viewport();
    fitGame(
      {
        scale: { resize: () => undefined, setZoom: () => undefined },
        scene: {
          getScenes: (isActive: boolean) =>
            isActive ? [] : [{ sys: { settings: { status: 7 } }, cameras: { main: cam } }],
        },
      },
      view,
    );
    view.set({ width: 1080, height: 720, renderScale: 2 });

    expect(fitted.slice(2)).toEqual(["size 2160x1440", "zoom 2"]);
  });
});

// FS-TQZ5J R22: the game's one UiSounds is the UI scene's, made as it is created and lent to its
// game's UI bridge, which the worlds' player actions and their minimap's step reach it through
describe("the UI scene's interface sounds (FS-TQZ5J R22, FS-WDM0X S10–S13)", () => {
  /** The UI scene on its game: the registry with the bridge lent, the game's audio cache and sound. */
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const added: string[] = [];
    const played: string[] = [];
    // the corner row it builds for the world reported, on a factory that makes anything
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      add: any,
      cache: { audio: { exists: (key: string) => key.startsWith("sfx:") } },
      sound: {
        locked: false,
        context: { state: "running" },
        get: () => null,
        add: (key: string) => (added.push(key), { play: () => (played.push(key), true) }),
      },
    });
    scene.create();
    return { bridge, added, played };
  }

  it("should make the game's one player as it is created, lent to its game's bridge: a world's action and its minimap's step play on it", () => {
    const { bridge, played } = created();
    let open = false;
    bridge.report({
      world: "hub",
      windows: () => ({ letter: open }),
      blockers: () => ({ dialogue: false }),
      facts: () => NO_FACTS,
      answer: () => {},
    });

    bridge.act(() => void (open = true));
    bridge.play("map_mode_switch");

    expect(played).toEqual(["sfx:mailbox_open", "sfx:map_mode_switch"]);
  });
});

// FS-TQZ5J §C R13–R15 (I-TQZ5J-3): the corner row is the UI scene's own, built as it is created from
// the world reported then, rebuilt on each world's report, taken down as the world leaves, and held
// each frame under the town's dialogue; the ESC menu, its own since I-TQZ5J-4, stands in the same scene.
describe("the UI scene's corner row (FS-TQZ5J R6, R13; I-TQZ5J-3)", () => {
  type Obj = Record<string, unknown>;
  interface Zone {
    x: number;
    y: number;
    handlers: Record<string, () => void>;
    enabled: boolean;
    destroyed: boolean;
  }
  interface Label {
    words: string;
    resolution: number;
    destroyed: boolean;
  }

  /** The UI scene on its game, on a stand-in for Phaser's factory that keeps a display list. */
  function created(world?: "hub" | "field" | "run") {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const windows = { letter: false };
    const blockers: { dialogue: boolean; arrival?: boolean } = { dialogue: false };
    const facts = { ...NO_FACTS };
    const asked: string[] = [];
    const report = (w: "hub" | "field" | "run") =>
      bridge.report({
        world: w,
        windows: () => windows,
        blockers: () => blockers,
        facts: () => facts,
        answer: (request) => void asked.push(request.kind === "pickDialogue" ? `pickDialogue ${request.id}` : request.kind),
      });
    if (world) report(world);
    const list: unknown[] = [];
    const zones: Zone[] = [];
    const labels: Label[] = [];
    /** Anything else it makes: every call returns it, chained. */
    const any = (): unknown => {
      const self: unknown = new Proxy(() => self, {
        get: (_t, prop) => (prop === "then" ? undefined : () => self),
      });
      list.push(self);
      return self;
    };
    const zone = (x: number, y: number) => {
      const z: Zone = { x, y, handlers: {}, enabled: false, destroyed: false };
      zones.push(z);
      const self: Obj = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === "on") return (event: string, fn: () => void) => ((z.handlers[event] = fn), self);
            if (prop === "setInteractive") return () => ((z.enabled = true), self);
            if (prop === "disableInteractive") return () => ((z.enabled = false), self);
            if (prop === "setPosition") return (nx: number, ny: number) => ((z.x = nx), (z.y = ny), self);
            if (prop === "destroy") return () => void (z.destroyed = true);
            return () => self;
          },
        },
      );
      list.push(self);
      return self;
    };
    const text = (_x: number, _y: number, words: string) => {
      const l: Label = { words, resolution: 1, destroyed: false };
      labels.push(l);
      const self: Obj = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === "width") return words.length * 6;
            if (prop === "style") return { resolution: l.resolution };
            if (prop === "setResolution") return (r: number) => ((l.resolution = r), self);
            if (prop === "destroy") return () => void ((l.destroyed = true), list.splice(list.indexOf(self), 1));
            return () => self;
          },
        },
      );
      list.push(self);
      return self;
    };
    const events = new EventEmitter();
    const sys = { settings: { status: 5 } };
    const timers: { ms: number; fn: () => void }[] = [];
    const tweens: object[] = [];
    // its keyboard: the keys it adds, each with whether it captured it, and the game's captures
    const keys = new Map<number, { justDown: boolean; captured: boolean }>();
    const captures = new Set<number>();
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: (code: number, capture = true) => {
        const key = { justDown: false, captured: capture };
        keys.set(code, key);
        if (capture) captures.add(code);
        return key;
      },
      removeKey: (key: object) => keys.forEach((held, code) => held === key && keys.delete(code)),
      addCapture: (codes: number | number[]) => [codes].flat().forEach((code) => captures.add(code)),
      removeCapture: (codes: number | number[]) => [codes].flat().forEach((code) => captures.delete(code)),
    });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events,
      sys,
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [] },
      children: { list },
      add: new Proxy({}, { get: (_t, kind) => (kind === "zone" ? zone : kind === "text" ? text : any) }),
      // its own clock and tweens, which its notices keep time on (A2 R33)
      time: { now: 0, delayedCall: (ms: number, fn: () => void) => (timers.push({ ms, fn }), { remove: () => {} }) },
      tweens: { add: (config: object) => (tweens.push(config), { remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    const live = () => zones.filter((z) => !z.destroyed);
    const plate = (icon: "menu" | "inventory" | "character" | "party" | "mail" | "tree" | "book" | "quests") => {
      const f = cornerIconFrame(icon, viewport);
      return live().find((z) => z.x === f.x && z.y === f.y);
    };
    /** A key pressed since the last frame, then the frame. */
    const press = (code: number) => {
      keys.get(code)!.justDown = true;
      scene.update();
    };
    return {
      scene,
      bridge,
      report,
      windows,
      blockers,
      facts,
      asked,
      events,
      sys,
      live,
      plate,
      labels,
      keys,
      keyboard,
      captures,
      press,
      timers,
      tweens,
    };
  }

  afterEach(() => viewport.set({ width: 1080, height: 720, renderScale: 1 }));

  it("should build the row of the world reported as it is created: the town's five, no Mailbox of its own", () => {
    const { live, plate } = created("hub");

    // Menu, Inventory, Character, Party, the passive tree's Tree (FS-8RZ51 R32) and the class book's Book,
    // greyed outside a run (FS-X2CMM R36), and the quest log's (FS-VHYYH R52)
    expect(live()).toHaveLength(7);
    expect(plate("tree")).toBeDefined();
    expect(plate("quests")).toBeDefined();
    expect(plate("book")).toBeDefined();
    expect(plate("mail")).toBeUndefined();
  });

  it("should build each later world's row on its report, and take the row down as it leaves", () => {
    const { bridge, report, live, plate } = created("hub");
    bridge.left("hub");
    expect(live()).toEqual([]);

    report("field");

    expect(live()).toHaveLength(8);
    expect(plate("mail")).toBeDefined();
  });

  it("should build nothing as it is created with no world reported", () => {
    const { live } = created();

    expect(live()).toEqual([]);
  });

  it("should hold no icon on its update while the town reports a dialogue open: the card over the row takes its rows by depth (A2 R32)", () => {
    const { scene, blockers, live } = created("hub");
    blockers.dialogue = true;
    scene.update();

    expect(live().every((z) => z.enabled)).toBe(true);
  });

  it("should stop hearing the worlds with the game: a report after its destroy builds nothing (R4)", () => {
    const { bridge, report, events, live } = created("hub");
    events.emit("destroy");
    expect(live()).toEqual([]);
    bridge.left("hub");

    report("field");

    expect(live()).toEqual([]);
  });

  // FS-TQZ5J R16–R21 (I-TQZ5J-4): the ESC menu stands in the UI scene's one slot, and the scene reads Esc
  // from its own key once a frame in its update.
  describe("the UI scene's menu slot and keys (FS-TQZ5J R16–R21; I-TQZ5J-4)", () => {
    const ESC = 27;
    const ENTER = 13;
    const ONE = 49;

    it("should open the world's menu on an Esc read in its update, the slot reported filled (R10, R17)", () => {
      const { bridge, press } = created("field");

      press(ESC);

      expect(bridge.ui.menuOpen).toBe(true);
      press(ESC);
      expect(bridge.ui.menuOpen).toBe(false);
    });

    it("should ask the world for a row on its key while the menu is open, and act on none while it is shut (R18)", () => {
      const { asked, press } = created("hub");

      press(ENTER);
      press(ONE);
      expect(asked).toEqual([]);

      press(ESC);
      press(ONE);
      expect(asked).toEqual(["changeCharacter"]);
    });
  });

  // FS-TQZ5J Amendment A2 R29–R32 (I-TQZ5J-7): the town's NPC dialogue card is the UI scene's, drawn
  // from the data the town shows through the bridge (uiSceneDialogue.ts holds its rules); E, Enter and
  // 1–3 on a shown card are read here once a frame, as the menu's keys are.
  describe("the UI scene's dialogue card and its keys (FS-TQZ5J A2 R29–R32; I-TQZ5J-7)", () => {
    const ENTER = 13;
    const TWO = 50;
    const E = 69;
    const door = {
      speaker: { name: "The Spire's door" },
      text: "The Spire's door stands open.",
      options: [
        { id: "solo", label: "Challenge the Spire Alone", register: "actionable" as const, enabled: true },
        { id: "enter", label: "Challenge the Spire with Party", register: "actionable" as const, enabled: true },
        { id: "queue", label: "Challenge the Spire with Randoms [Two Player]", register: "actionable" as const, enabled: true },
        { id: "dismiss", label: "Not yet", register: "cancel" as const, enabled: true },
      ],
    };

    it("should pick the shown card's first row on E or Enter read in its update, and its second on 2 (A2 R31)", () => {
      const { bridge, blockers, asked, press } = created("hub");
      bridge.showDialogue(door);
      blockers.dialogue = true;

      press(E);
      press(ENTER);
      press(TWO);

      expect(asked).toEqual(["pickDialogue solo", "pickDialogue solo", "pickDialogue enter"]);
    });

    // The owner's quests browser check (I-VHYYH-19, 2026-12-11): the Elder offers three quests over its
    // "Go on", four actionable rows, so the card's number keys reach 4.
    it("should pick a card's fourth actionable row on 4, and read 4 as nothing on a card of three", () => {
      const FOUR = 52;
      const elder = {
        speaker: { name: "Elder" },
        text: "The barrow wakes. There is work for a steady hand.",
        options: [
          { id: "quest:a", label: "Rats in the cellar", register: "actionable" as const, enabled: true },
          { id: "quest:b", label: "The drowned bell", register: "actionable" as const, enabled: true },
          { id: "quest:c", label: "A lantern for the dead", register: "actionable" as const, enabled: true },
          { id: "on", label: "Go on", register: "actionable" as const, enabled: true },
          { id: "farewell", label: "Farewell", register: "cancel" as const, enabled: true },
        ],
      };
      const { bridge, blockers, asked, press } = created("hub");
      bridge.showDialogue(door);
      blockers.dialogue = true;
      press(FOUR);
      expect(asked).toEqual([]);

      bridge.showDialogue(elder);
      press(FOUR);

      expect(asked).toEqual(["pickDialogue on"]);
    });

    // FS-S7HGK §Change: The notice board window W9, W16 (I-S7HGK-19): the window's E closes it and its Tab
    // flips its tabs, silently, sending nothing; a card has no Tab
    it("should hand E and Tab to the open notice board window, and read Tab as nothing on a card", () => {
      const TAB = 9;
      const E = 69;
      const { bridge, blockers, asked, press, scene } = created("hub");
      bridge.showDialogue(door);
      blockers.dialogue = true;
      press(TAB);
      expect(asked).toEqual([]);
      bridge.closeDialogue();
      blockers.dialogue = false;

      bridge.noticeBoard({ kind: "open" });
      const board = (scene as unknown as { board: { isOpen(): boolean } }).board;
      expect(board.isOpen()).toBe(true);
      press(TAB);
      expect(asked).toEqual([]);
      press(E);
      expect(asked).toEqual(["close"]);
    });

    // FS-6J5F3 §B R15, R16: a field's resident card answers E as the town's does. A field's E is heard on
    // its key event, which Phaser hands every scene's keyboard before any scene's update, in an order a
    // world switch turns round; so the press that opened the card (shown before or after the UI scene
    // heard it) is never the card's, and a held E's auto-repeat turns no page, as the town's polled E.
    const telling = {
      speaker: { name: "Old Mosswick" },
      text: "The meadow keeps its own counsel.",
      options: [
        { id: "on", label: "Go on", register: "actionable" as const, enabled: true },
        { id: "farewell", label: "Farewell", register: "cancel" as const, enabled: true },
      ],
    };
    const lastPassage = { ...telling, options: [telling.options[1]] };

    it("should turn a field's card on an E key event heard after it stood, and not on the press that opened it, shown before the UI scene heard it", () => {
      const { bridge, blockers, asked, keyboard, scene } = created("field");
      bridge.showDialogue(telling);
      blockers.dialogue = true;
      keyboard.emit("keydown-E", { repeat: false });
      scene.update();
      expect(asked).toEqual([]);

      keyboard.emit("keydown-E", { repeat: false });
      scene.update();
      keyboard.emit("keydown-E", { repeat: true });
      scene.update();

      expect(asked).toEqual(["pickDialogue on"]);
    });

    it("should close a field's last passage on E, its only row Farewell, as the town's", () => {
      const { bridge, blockers, asked, keyboard, scene } = created("field");
      bridge.showDialogue(lastPassage);
      blockers.dialogue = true;
      scene.update();

      keyboard.emit("keydown-E", { repeat: false });
      scene.update();

      expect(asked).toEqual(["close"]);
    });

    it("should take a field's E for its card no more once the card is taken down: the next press opening one is never the card's", () => {
      const { bridge, asked, keyboard, scene } = created("field");
      bridge.showDialogue(telling);
      scene.update();
      bridge.closeDialogue();

      keyboard.emit("keydown-E", { repeat: false });
      bridge.showDialogue(telling);
      scene.update();

      expect(asked).toEqual([]);
    });
  });

  // FS-TQZ5J Amendment A2 R33, R34 (I-TQZ5J-8): the worlds' screen notices are the UI scene's, drawn as
  // each world says them through the bridge (uiSceneNotices.ts holds their look and timing), on its own
  // clock, and taken down as the world that said them leaves.
  describe("the UI scene's notices (FS-TQZ5J A2 R33, R34; I-TQZ5J-8)", () => {
    const shown = (labels: { words: string; destroyed: boolean }[]) => labels.filter((l) => !l.destroyed).map((l) => l.words);

    it("should draw a notice the world says, timed on its own clock and tweens", () => {
      const { bridge, labels, timers } = created("hub");

      bridge.notice({ text: "A line.", look: { world: "hub" } });
      bridge.notice({ text: "Escape door opened!", look: { world: "run", backing: 0x3a7d44 } });

      expect(shown(labels)).toEqual(["A line.", "Escape door opened!"]);
      timers[0].fn();
      expect(shown(labels)).toEqual(["Escape door opened!"]);
    });

    // FS-VHYYH R57: a quest notice the socket says is drawn as the reported world's notices are. The
    // channel is the app's, which every earlier test's scene still hears, so this scene's ears are caught.
    const hearing = (world: "hub" | "field" | "run") => {
      const ears: ((notice: QuestNotice) => void)[] = [];
      const listen = vi.spyOn(questNotices, "listen").mockImplementation((listener) => {
        ears.push(listener);
        return () => {};
      });
      const made = created(world);
      listen.mockRestore();
      const hear = (notice: QuestNotice) => ears.forEach((ear) => ear(notice));
      return { ...made, hear };
    };

    it.each(["hub", "field", "run"] as const)("should draw a quest notice said on the quest notice channel in the %s", (world) => {
      const { labels, hear } = hearing(world);

      hear({ kind: "progress", text: "Spire monsters put down: 4 / 15" });

      expect(shown(labels)).toEqual(["Spire monsters put down: 4 / 15"]);
    });

    // FS-VHYYH R57 (owner, 2026-12-11, at the browser check): a quest made ready shows its notice line and,
    // at the top centre, the quest complete banner, on the UI scene's clock, in every world.
    it.each(["hub", "field", "run"] as const)("should draw the quest complete banner beside the turn-in line in the %s", (world) => {
      const { labels, hear, timers } = hearing(world);

      hear({ kind: "rewarded", text: "Thin the Dead turned in: 150 gold.", quest: "Thin the Dead" });

      expect(shown(labels)).toEqual([
        "Thin the Dead turned in: 150 gold.",
        QUEST_BANNER.title,
        "Thin the Dead",
      ]);
      expect(timers.map((t) => t.ms)).toContain(QUEST_BANNER.enterMs + QUEST_BANNER.holdMs);
    });

    // FS-VHYYH R57 (owner, 2026-12-11, at the browser check): the line and the banner wait while the
    // world's arrival card is up, and are drawn together on the first frame after it has left.
    it.each(["hub", "field", "run"] as const)("should hold the turn-in line and its banner while the %s's arrival card is up", (world) => {
      const { labels, hear, blockers, scene } = hearing(world);
      blockers.arrival = true;

      hear({ kind: "rewarded", text: "The First Stair turned in: 75 gold.", quest: "The First Stair" });
      scene.update();
      expect(shown(labels)).toEqual([]);

      blockers.arrival = false;
      scene.update();
      expect(shown(labels)).toEqual([
        "The First Stair turned in: 75 gold.",
        QUEST_BANNER.title,
        "The First Stair",
      ]);
    });

    it("should draw no banner for an objective's progress or a turn-in", () => {
      const { labels, hear } = hearing("field");

      hear({ kind: "progress", text: "Spire monsters put down: 4 / 15" });
      hear({ kind: "rewarded", text: "Thin the Dead turned in." });

      expect(shown(labels)).not.toContain(QUEST_BANNER.title);
    });
  });
});

// FS-TQZ5J § Change: Phase 3 (I-TQZ5J-14): the gear overlay and the container view on the UI scene, built
// for each world and fed through the bridge (uiSceneGear.ts holds the wiring, gearPieces.ts the building):
// here what the UI scene hands them, its keys and its pointer.
describe("the UI scene's gear and container view (FS-TQZ5J § Change: Phase 3, R50–R56, R60)", () => {
  const I = 73;

  /** The UI scene on its game, a world reported; its keyboard's events emitted as Phaser's would be. */
  function created(world: "hub" | "field" | "run") {
    gearMounts.length = 0;
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const asked: string[] = [];
    const report = (w: "hub" | "field" | "run") =>
      bridge.report({
        world: w,
        windows: () => ({ letter: false }),
        blockers: () => ({ dialogue: false }),
        facts: () => NO_FACTS,
        answer: (request) => void asked.push(request.kind),
      });
    report(world);
    const any = (): unknown => {
      const self: unknown = new Proxy(() => self, { get: (_t, prop) => (prop === "then" ? undefined : () => self) });
      return self;
    };
    // its keyboard as Phaser 4.2.1's: `addKey` hands back the Key held for a code, `removeKey` lets it go,
    // and a key down is told to the Key held for its code first, its `keydown-X` emitted only when no
    // Key is held for it or the Key was not down already: a held key's auto-repeat reaches no
    // `keydown-X` while the scene holds a Key for it (KeyboardPlugin.update, KeyboardPlugin.js 789–797)
    type HeldKey = { keyCode: number; isDown: boolean; justDown: boolean };
    const keys = new Map<number, HeldKey>();
    const captures = new Set<number>();
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: (code: number) => {
        const key = keys.get(code) ?? { keyCode: code, isDown: false, justDown: false };
        keys.set(code, key);
        return key;
      },
      removeKey: (key: HeldKey | number) => void keys.delete(typeof key === "number" ? key : key.keyCode),
      addCapture: (codes: number | number[]) => [codes].flat().forEach((c) => captures.add(c)),
      removeCapture: (codes: number | number[]) => [codes].flat().forEach((c) => captures.delete(c)),
    });
    /** The browser's keydown for `name`, its first or (`repeat`) an auto-repeat while held, as Phaser hands it on. */
    const keydown = (name: "E" | "I" | "B" | "C") => {
      const key = keys.get(name.charCodeAt(0));
      const wasDown = key?.isDown ?? false;
      if (key && !wasDown) Object.assign(key, { isDown: true, justDown: true });
      if (!key || !wasDown) keyboard.emit(`keydown-${name}`);
    };
    /** `name` held: its first keydown and `repeats` auto-repeats, a frame of the UI scene after each, then its keyup. */
    const hold = (name: "E" | "I" | "B" | "C", repeats: number) => {
      for (let i = 0; i <= repeats; i++) {
        keydown(name);
        scene.update();
      }
      const key = keys.get(name.charCodeAt(0));
      if (key) Object.assign(key, { isDown: false, justDown: false });
    };
    const input = Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      sys: { settings: { status: 5 } },
      game: {},
      input,
      cameras: { cameras: [] },
      children: { list: [] },
      add: new Proxy({}, { get: () => any }),
      time: { delayedCall: () => ({ remove: () => {} }) },
      tweens: { add: () => ({ remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    /** A key pressed since the last frame, where the scene holds a Key for it, then the frame. */
    const poll = (code: number) => {
      const key = keys.get(code);
      if (key) key.justDown = true;
      scene.update();
    };
    return { scene, bridge, report, asked, keyboard, captures, input, poll, keys, hold };
  }

  it("should build the gear in each world reported and the container view outside the town, letting each go as it leaves", () => {
    const { bridge, report } = created("hub");
    expect(gearMounts.map((m) => [m.world, !!m.container])).toEqual([["hub", false]]);
    bridge.left("hub");
    report("run");
    expect(gearMounts.map((m) => [m.world, !!m.container])).toEqual([
      ["hub", false],
      ["run", true],
    ]);
    expect(gearMounts[0].released).toBe(true);
  });

  it("should repeat a held E over the open inventory, and a held I, B or C, in a field", () => {
    const { hold } = created("field");
    hold("I", 0);
    expect(gearMounts[0].inventory).toBe(true);
    hold("E", 3);
    expect(gearMounts[0].log.filter((l) => l === "E")).toHaveLength(4);
    hold("I", 2);
    expect(gearMounts[0].inventory).toBe(false);
    hold("B", 1);
    expect(gearMounts[0].inventory).toBe(false);
    hold("C", 2);
    expect(gearMounts[0].character).toBe(true);
  });

  it("should hand the gear its data and the container view its own, from the world through the bridge (R52)", () => {
    const { bridge } = created("run");
    bridge.gear({ kind: "seen", carried: {}, character: {} as never });
    bridge.container({ kind: "open", entityId: "chest-1", container: "chest" });
    expect(gearMounts[0].log).toEqual(["seen"]);
    expect(bridge.ui.container).toBe("chest-1");
    bridge.endPopped();
    expect(bridge.ui.container).toBeUndefined();
  });

  it("should ask the world for a take the container view made (R54)", () => {
    const { asked } = created("run");
    gearMounts[0].wiring.take({ entity_id: "ring-1" });
    expect(asked).toEqual(["take"]);
  });

  // FS-DQ0VV §C R17, R18 (I-DQ0VV-4): the destroy confirm owns the screen's keys; Esc is its Keep
  describe("the destroy confirm on the UI scene (FS-DQ0VV R17, R18, R22)", () => {
    const ESC = 27;
    const ENTER = 13;
    const ONE = 49;
    const sword = { entity_id: "sword-1", name: "Sword", quantity: 1 };

    /** `world` with its inventory open and the sword dropped on the trash. */
    function asking(world: "hub" | "field" | "run") {
      const t = created(world);
      if (world === "hub") t.poll(I);
      else t.keyboard.emit("keydown-I");
      expect(gearMounts[0].inventory).toBe(true);
      gearMounts[0].wiring.askDestroy(sword);
      expect(t.bridge.ui.destroyConfirm).toBe(true);
      return t;
    }

    it("should close it as Keep on one Esc, before the gear and the menu, and read Enter and 1–3 as nothing", () => {
      const t = asking("run");
      const asked = t.asked.length;
      t.poll(ENTER);
      t.poll(ONE);
      expect(t.bridge.ui.destroyConfirm).toBe(true);
      expect(t.asked).toHaveLength(asked);
      t.poll(ESC);
      expect(t.bridge.ui).toMatchObject({ destroyConfirm: false, menuOpen: false, inventory: true });
      expect(gearMounts[0].log).toEqual(["mark sword-1", "inert true", "inert false", "clear sword-1"]);
      // the next Esc is the gear's step again
      t.poll(ESC);
      expect(gearMounts[0].inventory).toBe(false);
    });

    it("should hand Destroy to the gear's destroy, the gear's own seam (I-DQ0VV-5, I-DQ0VV-6)", () => {
      const t = asking("field");
      const drawn = confirmsShown.at(-1)!;
      drawn.spec.destroy();
      expect(drawn.down).toBe(true);
      expect(gearMounts[0].log).toContain("destroy sword-1");
      expect(t.bridge.ui.destroyConfirm).toBe(false);
    });

    // FS-PG5A4 §A R6, §B R10, R14 (I-PG5A4-3): a tutorial card a world says is due owns the screen's keys the
    // same way; Enter is its press, Esc nothing
    it("should raise a tutorial card a world says is due, read Esc and the gear keys as nothing, and go on Enter once in", () => {
      const t = created("run");
      const clock = t.scene.time as unknown as { now: number };
      clock.now = 0;
      t.bridge.tutorialDue("reveal_key");
      t.scene.update();
      expect(cardsShown.at(-1)?.spec.card.id).toBe("reveal_key");
      t.poll(ESC);
      t.keyboard.emit("keydown-I");
      expect(t.bridge.ui).toMatchObject({ menuOpen: false, tutorial: true });
      expect(gearMounts[0].inventory).toBe(false);
      clock.now = 500;
      t.poll(ENTER);
      expect(t.bridge.ui.tutorial).toBe(false);
      expect(cardsShown.at(-1)?.closed).toBe(true);
    });

    // FS-PG5A4 §D R21, R22 (I-PG5A4-4): the account's seen cards are read as the scene is made, and the press marks
    it("should read the account's seen cards as it is made, and mark a card seen on its press", () => {
      seenCards.pressed.length = 0;
      const loadsBefore = seenCards.loads;
      const t = created("hub");
      expect(seenCards.loads).toBe(loadsBefore + 1);
      const clock = t.scene.time as unknown as { now: number };
      clock.now = 0;
      t.bridge.tutorialDue("welcome");
      t.scene.update();
      expect(seenCards.pressed).toEqual([]);
      clock.now = 500;
      t.poll(ENTER);
      expect(seenCards.pressed).toEqual(["welcome"]);
    });
  });
});

// FS-TQZ5J Amendment A1 (I-TQZ5J-6): the UI scene's pointer beside the worlds', wired to Phaser's own
// scene-wide events on its input. The rules are uiScenePointer.ts's; the harness proves them against
// real Phaser 4.2.1.
describe("the UI scene's pointer beside the worlds' (FS-TQZ5J A1 R25–R27)", () => {
  /** The UI scene on its game, its input and cameras stand-ins, a world reported that hears moves. */
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    bridge.report({
      world: "run",
      windows: () => ({ letter: false, inventory: false, character: false }),
      blockers: () => ({ dialogue: false }),
      facts: () => NO_FACTS,
      answer: () => {},
      hearMove: () => {},
    });
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    const pointer = { x: 900, y: 680, isDown: false, event: {} as object };
    const input = Object.assign(new EventEmitter(), { manager: { pointers: [pointer] } });
    const cameras = { cameras: [{ inputEnabled: true }] };
    // the game's text field inside the frame, holding focus
    const field = { blurred: false, blur: () => void (field.blurred = true) };
    const holder = { contains: (el: unknown) => el === field };
    const body = {};
    vi.stubGlobal("document", { activeElement: field, body, documentElement: {} });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      add: any,
      input,
      cameras,
      game: { canvas: { parentElement: holder } },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    return { scene, bridge, input, cameras, pointer, field };
  }

  afterEach(() => void vi.unstubAllGlobals());

  it("should take its cameras out of the hit test for a press begun in the world, and put them back as it ends (R25)", () => {
    const { input, cameras, pointer } = created();

    pointer.isDown = true;
    input.emit("pointerdown", pointer, []);
    expect(cameras.cameras[0].inputEnabled).toBe(false);

    pointer.isDown = false;
    input.emit("pointerup", pointer, []);
    expect(cameras.cameras[0].inputEnabled).toBe(true);

    pointer.isDown = true;
    input.emit("pointerdown", pointer, []);
    pointer.isDown = false;
    input.emit("pointerupoutside", pointer);
    expect(cameras.cameras[0].inputEnabled).toBe(true);
  });

  // FS-TQZ5J § Change: Phase 2: the party, R42: the party panel keeps its own field by its own rule
  it("should keep the game's text field for a press the party panel says keeps it, and let it go for any other (R42)", () => {
    const { input, pointer, field } = created();
    const panel = partyMounts.at(-1)!;

    panel.keeps = true;
    input.emit("pointerdown", pointer, [{ name: "the party panel's ground" }]);
    expect(field.blurred).toBe(false);
    panel.keeps = false;
    input.emit("pointerdown", pointer, [{ name: "the Party icon" }]);

    expect(field.blurred).toBe(true);
  });

  // FS-KBA4Q R4 (I-KBA4Q-6): a link press is the one press on a piece that does not let go of the field,
  // amending R26 and R131 for it alone; the modifiers are the press's own event's
  it("should keep the game's text field for a Ctrl+Alt left-press on a piece, and let it go for any other press there (FS-KBA4Q R4)", () => {
    const { input, pointer, field } = created();
    const overlay = [{ name: "the gear overlay's ground" }];
    const event = { ctrlKey: true, altKey: true };

    input.emit("pointerdown", Object.assign(pointer, { button: 0, event }), overlay);
    expect(field.blurred).toBe(false);
    // the right button with the modifiers held links nothing (R6), and lets go like any press
    input.emit("pointerdown", Object.assign(pointer, { button: 2, event }), overlay);
    expect(field.blurred).toBe(true);
    field.blurred = false;
    input.emit("pointerdown", Object.assign(pointer, { button: 0, event: { ctrlKey: true } }), overlay);
    expect(field.blurred).toBe(true);
  });

  // batch 6 review (LOW): with left held on a monster the UI scene's cameras stand aside (R25), so a right
  // press over the chat window hits nothing here and Phaser hands it to the world; the UI scene claims it,
  // and the world refuses a claimed press: never an attack, a cast or a hold
  it("should claim a right press over the chat window while left is held in the world (§ Change: Batch 6, R129)", () => {
    const { bridge, input, cameras, pointer, field } = created();
    const chat = chatMounts.at(-1)!;
    // left held on a monster: the world's press, the cameras aside
    pointer.isDown = true;
    pointer.event = { type: "mousedown", button: 0 };
    input.emit("pointerdown", pointer, []);
    expect(cameras.cameras[0].inputEnabled).toBe(false);
    expect(bridge.pressClaimed(pointer)).toBe(false);

    // right over the chat window: nothing of the UI scene's hit, the window there by its place
    chat.holds = true;
    pointer.event = { type: "mousedown", button: 2 };
    input.emit("pointerdown", pointer, []);
    expect(bridge.pressClaimed(pointer)).toBe(true);
    expect(cameras.cameras[0].inputEnabled).toBe(false);
    expect(field.blurred).toBe(false);

    // the next press beside the window is the world's again
    chat.holds = false;
    pointer.event = { type: "mousedown", button: 2 };
    input.emit("pointerdown", pointer, []);
    expect(bridge.pressClaimed(pointer)).toBe(false);
  });

  it("should let go of the game's focused text field for a press on one of its pieces (R26)", () => {
    const { input, pointer, field } = created();

    input.emit("pointerdown", pointer, [{ name: "the Party icon" }]);

    expect(field.blurred).toBe(true);
  });
});

// FS-TQZ5J § Change: Phase 2: the party (I-TQZ5J-9, I-TQZ5J-10): the UI scene builds the party pieces for
// each world reported, the ready check in the town only, and takes them down as the world leaves; their
// wiring reads the world's report
describe("the UI scene's party pieces (FS-TQZ5J § Change: Phase 2: the party, R36, R38)", () => {
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    // its keyboard, for the run's H (§ Change: Phase 3, R56)
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      add: any,
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [] },
      game: {},
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    const blockers = { dialogue: false, party: false, popups: false };
    // a field and the run report their invites stacked above the chat window, the town none (R132)
    const report = (world: "hub" | "field" | "run") =>
      bridge.report({
        world,
        windows: () => ({ letter: false, inventory: false, character: false }),
        blockers: () => ({ ...blockers }),
        facts: () => NO_FACTS,
        answer: () => {},
        invitesAboveChat: world !== "hub",
      });
    return { bridge, report, blockers, keyboard };
  }
  const since = (n: number) => popupMounts.slice(n);

  it("should build the town's panel, invite prompt and ready check, and the field's and the run's panel and prompt alone", () => {
    const { bridge, report } = created();
    const panels = partyMounts.length;
    const popups = popupMounts.length;

    report("hub");
    expect(since(popups).map((m) => m.kind)).toEqual(["prompt", "ready"]);
    bridge.left("hub");
    report("field");
    bridge.left("field");
    report("run");

    expect(partyMounts.length - panels).toBe(3);
    expect(since(popups).map((m) => [m.kind, m.destroyed])).toEqual([
      ["prompt", true],
      ["ready", true],
      ["prompt", true],
      ["prompt", false],
    ]);
  });

  it("should build the frames for each world, show them the world's state ticks, and take them down as it leaves", () => {
    const { bridge, report } = created();
    const before = frameMounts.length;
    const tick = { current_player: { id: "me", current_health: 40, max_health: 100 } };

    report("hub");
    bridge.partySeen(tick);
    bridge.left("hub");
    bridge.partySeen(tick);
    report("run");

    const made = frameMounts.slice(before);
    expect(made.map((m) => [m.shown.length, m.destroyed])).toEqual([
      [1, true],
      [0, false],
    ]);
    expect(made[0].shown[0]).toBe(tick);
  });

  // the integrator's call on phase 3's review: the invite field is a DOM element above the canvas, so with
  // the run's controls panel (1200) open over the party panel (1110) its placeholder showed through; the
  // panel hears that its field is covered while the controls panel is open, and uncovered as it closes
  it("should tell the party panel its invite field is covered while the run's controls panel is open, and not after", () => {
    const { report, keyboard } = created();
    report("run");
    const panel = partyMounts.at(-1)!;

    // a field where the controls panel stands, at the view's centre (FS-84N1G R20: by the rects)
    const under = { x: viewport.centerX - 10, y: viewport.centerY - 10, width: 20, height: 20 };
    expect(panel.covered?.(under)).toBe(false);
    keyboard.emit("keydown-H");
    expect(panel.covered?.(under)).toBe(true);
    keyboard.emit("keydown-H");
    expect(panel.covered?.(under)).toBe(false);
  });
});

// FS-84N1G R16–R18 (I-84N1G-2): on the UI scene, another window opening closes the run's controls panel by
// the next update, with only its own sound; Esc and Q close the controls panel first
describe("the run's controls panel's close rules on the UI scene (FS-84N1G R16–R18)", () => {
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    // a Phaser object as deep as the settlement record reaches into one: every property and call another
    const deep: unknown = new Proxy(() => deep, {
      get: (_t, prop) => (prop === "then" || typeof prop === "symbol" ? undefined : deep),
    });
    const keys = new Map<number, { justDown: boolean }>();
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: (code: number) => {
        const key = { justDown: false };
        keys.set(code, key);
        return key;
      },
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const played: string[] = [];
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      // the settlement record's scroll area masks its layer by a shape it makes, to the main camera
      add: new Proxy({}, { get: (_t, prop) => (prop === "layer" ? () => deep : any) }),
      make: deep,
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [], main: deep },
      game: {},
      cache: { audio: { exists: (key: string) => key.startsWith("sfx:") } },
      sound: {
        locked: false,
        context: { state: "running" },
        get: () => null,
        add: (key: string) => ({ play: () => (played.push(key.replace("sfx:", "")), true) }),
      },
    });
    scene.create();
    bridge.report({
      world: "run",
      windows: () => ({ letter: false }),
      blockers: () => ({ dialogue: false }),
      facts: () => NO_FACTS,
      answer: () => {},
    });
    const controls = () => (scene as unknown as { controls: { isOpen(): boolean } }).controls;
    const esc = () => {
      keys.get(Phaser.Input.Keyboard.KeyCodes.ESC)!.justDown = true;
      scene.update();
    };
    return { scene, bridge, keyboard, played, controls, esc, gear: () => gearMounts.at(-1)!, panel: () => partyMounts.at(-1)! };
  }

  it("should close the open controls panel by the next update as the inventory opens, with inventory_open alone", () => {
    const { scene, keyboard, played, controls } = created();
    keyboard.emit("keydown-H");
    scene.update();
    keyboard.emit("keydown-I");
    scene.update();
    expect(controls().isOpen()).toBe(false);
    expect(played).toEqual(["dialog_open", "inventory_open"]);
  });

  it("should close it as the party panel or the menu opens", () => {
    const party = created();
    party.keyboard.emit("keydown-H");
    party.scene.update();
    party.panel().open = true;
    party.scene.update();
    expect(party.controls().isOpen()).toBe(false);

    const menu = created();
    menu.keyboard.emit("keydown-H");
    menu.scene.update();
    expect(menu.controls().isOpen()).toBe(true);
    menu.esc();
    expect(menu.controls().isOpen()).toBe(false);
    menu.esc();
    menu.scene.update();
    expect(menu.played.slice(-1)).toEqual(["settings_open"]);
  });

  // the review of FS-84N1G: Phaser steps the scene list from the top, so the UI scene's update runs before
  // the world's, and a window the world opens in its own update is first seen on the next frame
  it("should keep the panel H opened over the container view the world opened in its update the frame before", () => {
    const { scene, bridge, keyboard, played, controls } = created();
    scene.update();
    // the world's update, after the UI scene's: E opens the container view
    bridge.container({ kind: "open", entityId: "chest-1", container: "chest" });
    // the next frame: H on its key event, then the UI scene's update
    keyboard.emit("keydown-H");
    scene.update();
    expect(controls().isOpen()).toBe(true);
    expect(played).toEqual(["dialog_open"]);
  });

  // the review of FS-84N1G: this frame's sync before its keys, so Esc never steps a panel the sync closes
  it("should hand Esc to the menu the Menu icon opened between frames, the panel closed silently first", () => {
    const { scene, bridge, keyboard, played, controls, esc } = created();
    keyboard.emit("keydown-H");
    scene.update();
    // the Menu icon's release, between frames
    (scene as unknown as { menu: { pressMenu(): void } }).menu.pressMenu();
    expect(bridge.ui.menuOpen).toBe(true);
    esc();
    expect(controls().isOpen()).toBe(false);
    expect(played).not.toContain("dialog_cancel");
    expect(bridge.ui.menuOpen).toBe(false);
  });

  // FS-84N1G R16, end to end: the run's record, shown by the run in its own update, closes the open panel
  it("should close the open panel, silently, as the run shows its settlement record", () => {
    const { scene, bridge, keyboard, played, controls } = created();
    keyboard.emit("keydown-H");
    scene.update();
    const view: RecordView = { title: "Escaped the barrow", status: { text: "Settled.", tone: "settled" }, carried: [], lost: [], earned: "", delve: "" };
    bridge.record({ view, open: true });
    scene.update();
    expect(controls().isOpen()).toBe(false);
    expect(played).toEqual(["dialog_open"]);
  });
});

// FS-TQZ5J § Change: Batch 4: the mailbox (I-TQZ5J-40): the town's envelope and letter panel are the UI
// scene's, built on it as the town is reported and taken down as it leaves and with the game (R101,
// R110); the envelope's opening closes the UI scene's own gear overlay and party panel (R104)
describe("the UI scene's mailbox (FS-TQZ5J § Change: Batch 4, R101–R104, R110)", () => {
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const events = new EventEmitter();
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events,
      add: any,
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [] },
      game: {},
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    const blockers = { dialogue: false };
    const report = (world: "hub" | "field" | "run") =>
      bridge.report({
        world,
        windows: () => ({ letter: false }),
        blockers: () => ({ ...blockers }),
        facts: () => NO_FACTS,
        answer: () => {},
      });
    return { bridge, scene, events, report, blockers };
  }
  const since = (n: number) => mailboxMounts.slice(n);

  it("should build the town's mailbox on itself as the town is reported, keep it while the town stands, and build none in a field or the run", () => {
    const { bridge, scene, report } = created();
    const before = mailboxMounts.length;
    report("hub");
    bridge.changed();
    expect(since(before)).toHaveLength(1);
    expect(since(before)[0].scene).toBe(scene);
    bridge.left("hub");
    expect(since(before)[0].destroyed).toBe(true);
    report("field");
    bridge.left("field");
    report("run");
    expect(since(before)).toHaveLength(1);
  });

  it("should refuse the envelope under the town's dialogue, and close its own gear overlay and party panel as it opens", () => {
    const { report, blockers } = created();
    report("hub");
    const { wiring } = mailboxMounts.at(-1)!;
    expect(wiring.blocked()).toBe(false);
    blockers.dialogue = true;
    expect(wiring.blocked()).toBe(true);
    blockers.dialogue = false;
    const gear = gearMounts.at(-1)!;
    const panel = partyMounts.at(-1)!;
    gear.inventory = gear.character = true;
    panel.open = true;
    wiring.opening();
    expect([gear.inventory, gear.character, panel.open]).toEqual([false, false, false]);
  });
});

// FS-TQZ5J § Change: Batch 6, R125, R126, R128: the UI scene builds the chat window for each world reported,
// on itself, and takes it down as the world leaves; its wiring reads the world's report and the UI's state
describe("the UI scene's chat window (FS-TQZ5J § Change: Batch 6, R125–R128)", () => {
  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const events = new EventEmitter();
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events,
      add: any,
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [] },
      game: {},
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    const blockers: { dialogue: boolean; chat?: boolean } = { dialogue: false };
    const report = (world: "hub" | "field" | "run") =>
      bridge.report({
        world,
        windows: () => ({ letter: false }),
        blockers: () => ({ ...blockers }),
        facts: () => NO_FACTS,
        answer: () => {},
      });
    return { bridge, scene, events, report, blockers };
  }
  const since = (n: number) => chatMounts.slice(n);

  it("should build the window on itself for each world reported, and take it down as each leaves", () => {
    const { bridge, scene, report } = created();
    const before = chatMounts.length;
    report("hub");
    bridge.left("hub");
    report("field");
    bridge.left("field");
    report("run");
    expect(since(before).map((c) => c.destroyed)).toEqual([true, true, false]);
    expect(since(before)[0].scene).toBe(scene);
  });

  // FS-KBA4Q review (round 1): the gear overlay's tips keep clear of the chat window's shown text field
  it("should tell the field's gear overlay where that world's chat window shows its text field (FS-KBA4Q)", () => {
    const { report } = created();
    report("field");
    expect(gearMounts.at(-1)!.wiring.tipsAvoid()).toBeNull();
    chatMounts.at(-1)!.field = { x: 109, y: 665, width: 232, height: 30 };
    expect(gearMounts.at(-1)!.wiring.tipsAvoid()).toEqual({ x: 109, y: 665, width: 232, height: 30 });
  });

  // FS-KBA4Q §A (I-KBA4Q-6): the gear slot's link is joined to the chat slot here, world by world
  it("should hand an item linked on the run's gear overlay to that world's chat window (FS-KBA4Q R2, R3)", () => {
    const { report } = created();
    report("run");
    const item = { entity_id: "e-1", name: "Rusty Blade" };
    gearMounts.at(-1)!.wiring.link(item);
    expect(chatMounts.at(-1)!.linked).toEqual([item]);
  });
});

// FS-XWHZP §A–§C on the UI scene, at the owner's word (2026-11-14, 「蓋在面板上方」; FS-TQZ5J § Change:
// Merge with main, appended note): the run says its lore lines through the bridge as plain data, and the
// UI scene draws them at 1990, over every panel it holds, under the menu, the dialogue and the run's
// notices; the queue, the timing and the dust are its own, the world's camera trembles on its request.
describe("the UI scene's lore lines (FS-XWHZP; FS-TQZ5J § Change: Merge with main, 2026-11-14)", () => {
  interface Drawn {
    words: string;
    depth?: number;
    destroyed: boolean;
  }

  function created() {
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const any: unknown = new Proxy(() => any, { get: (_t, prop) => (prop === "then" ? undefined : () => any) });
    const drawn: Drawn[] = [];
    const text = (_x: number, _y: number, words: string) => {
      const d: Drawn = { words, destroyed: false };
      drawn.push(d);
      const self: object = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === "width") return words.length * 6;
            if (prop === "height") return 26;
            if (prop === "active") return !d.destroyed;
            if (prop === "setDepth") return (depth: number) => ((d.depth = depth), self);
            if (prop === "destroy") return () => void (d.destroyed = true);
            return () => self;
          },
        },
      );
      return self;
    };
    const timers: { ms: number; fn: () => void; removed: boolean }[] = [];
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const ownShake = vi.fn();
    const events = new EventEmitter();
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events,
      sys: { settings: { status: 5 } },
      add: new Proxy({}, { get: (_t, kind) => (kind === "text" ? text : any) }),
      input: Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } }),
      cameras: { cameras: [], main: { shake: ownShake } },
      game: {},
      time: {
        delayedCall: (ms: number, fn: () => void) => {
          const t = { ms, fn, removed: false };
          timers.push(t);
          return { remove: () => void (t.removed = true) };
        },
      },
      tweens: { add: () => ({ remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    const report = (world: "hub" | "field" | "run") =>
      bridge.report({
        world,
        windows: () => ({ letter: false }),
        blockers: () => ({ dialogue: false }),
        facts: () => NO_FACTS,
        answer: () => {},
      });
    /** Each timer still to come, fired in the order set: the line's fade, its end, the gap. */
    const runClock = () => {
      for (let t = timers.find((x) => !x.removed); t; t = timers.find((x) => !x.removed)) {
        t.removed = true;
        t.fn();
      }
    };
    const lore = (words: string) => drawn.filter((d) => d.words === words);
    const standing = (words: string) => lore(words).some((d) => !d.destroyed);
    return { bridge, report, drawn, lore, standing, runClock, ownShake, events };
  }

  const said = (text: string, tone: "lore" | "dread" | "hope" = "hope") =>
    ({ world: "run", kind: "say", line: { text, tone } }) as const;

  it("should draw a line the run says on the UI scene, over every panel and under the menu and the notices", async () => {
    // the party panel is a stand-in here: its depth is the real module's
    const { PARTY_PANEL_DEPTH } = await vi.importActual<typeof import("@/ui/PartyPanel")>("@/ui/PartyPanel");
    const { GEAR_OVERLAY_DEPTH } = await import("@/ui/GearOverlay");
    const { CONTROLS_PANEL_DEPTH } = await import("@/ui/controlsPanel");
    const { RECORD_DEPTH } = await import("@/ui/SettlementRecord");
    const { MENU_DEPTH } = await import("@/ui/menuPanel");
    const { bridge, report, lore } = created();
    report("run");

    bridge.lore(said("The way out stands open."));

    const [line] = lore("The way out stands open.");
    expect(line?.depth).toBeDefined();
    // the gear overlay's panels (to 1103), the party panel, the controls panel, the record (to 1601), the
    // letter panel (1800): all under it; the menu, the dialogue card and the run's notices (2000) over it
    for (const panel of [GEAR_OVERLAY_DEPTH + 3, PARTY_PANEL_DEPTH, CONTROLS_PANEL_DEPTH, RECORD_DEPTH + 1, 1800])
      expect(line!.depth!).toBeGreaterThan(panel);
    expect(line!.depth!).toBeLessThan(MENU_DEPTH);
  });

  it("should show one line at a time, the next said after it on its own clock", () => {
    const { bridge, report, standing, runClock } = created();
    report("run");

    bridge.lore(said("a"));
    bridge.lore(said("b"));
    expect([standing("a"), standing("b")]).toEqual([true, false]);

    runClock();
    expect([standing("a"), standing("b")]).toEqual([false, false]);
  });

  it("should take the line down and empty the queue on the run's floor change (R15)", () => {
    const { bridge, report, standing, lore, runClock } = created();
    report("run");
    bridge.lore(said("a"));
    bridge.lore(said("b"));

    bridge.lore({ world: "run", kind: "clear" });
    runClock();

    expect(standing("a")).toBe(false);
    expect(lore("b")).toEqual([]);
  });

  it("should take the run's lines down as it leaves, the queue with them, and draw none it says late", () => {
    const { bridge, report, standing, lore, runClock } = created();
    report("run");
    bridge.lore(said("a"));
    bridge.lore(said("b"));

    bridge.left("run");
    bridge.lore(said("late"));
    report("hub");
    bridge.lore(said("later"));
    runClock();

    expect(standing("a")).toBe(false);
    expect([...lore("b"), ...lore("late"), ...lore("later")]).toEqual([]);
  });
});

// FS-X2CMM §G R36–R39 (I-X2CMM-10): the class book on the UI scene, its K on the UI scene's keyboard in a run
// only, its icon in the corner row, fed the gear's `seen` character, stepping aside for every other window
describe("the UI scene's class book (FS-X2CMM R36–R39)", () => {
  function created(world: "hub" | "field" | "run") {
    gearMounts.length = 0;
    treeMounts.length = 0;
    bookMounts.length = 0;
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const facts = { ...NO_FACTS };
    const heard: { book?: boolean }[] = [];
    const report = (w: "hub" | "field" | "run") =>
      bridge.report({
        world: w,
        windows: () => ({ letter: false }),
        blockers: () => ({ dialogue: false }),
        facts: () => facts,
        heardUi: (ui) => void heard.push({ book: ui.book }),
        answer: () => {},
      });
    report(world);
    const any = (): unknown => {
      const self: unknown = new Proxy(() => self, { get: (_t, prop) => (prop === "then" ? undefined : () => self) });
      return self;
    };
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ isDown: false, justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const input = Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } });
    const time = { now: 500, delayedCall: () => ({ remove: () => {} }) };
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      sys: { settings: { status: 5 } },
      game: {},
      input,
      cameras: { cameras: [] },
      children: { list: [] },
      add: new Proxy({}, { get: () => any }),
      time,
      tweens: { add: () => ({ remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    return { scene, bridge, report, keyboard, input, facts, heard, time };
  }

  it("should open and close the book on K in a run, reported in the UI's state, and tell the world so an aim ends", () => {
    const { keyboard, bridge, heard } = created("run");
    keyboard.emit("keydown-K");
    expect(bookMounts[0].open).toBe(true);
    expect(bridge.ui.book).toBe(true);
    expect(heard.at(-1)?.book).toBe(true);
    keyboard.emit("keydown-K");
    expect(bookMounts[0].open).toBe(false);
    expect(bridge.ui.book).toBe(false);
  });

  it("should take no K while the player types in chat", () => {
    const { keyboard, bridge } = created("run");
    bridge.reportUi({ typing: true });
    keyboard.emit("keydown-K");
    expect(bookMounts[0].open).toBe(false);
  });

  it("should hand the book the character the world hands the gear, and run its frame on the scene's clock", () => {
    const { keyboard, bridge, scene, time } = created("run");
    keyboard.emit("keydown-K");
    bridge.gear({ kind: "seen", carried: {}, character: { username: "Ash", class: "mage", level: 4, book: { pages: [] } } as never });
    expect(bookMounts[0].shown.at(-1)).toMatchObject({ class: "mage", level: 4, book: { pages: [] } });
    time.now = 900;
    scene.update();
    expect(bookMounts[0].frames.at(-1)).toBe(900);
  });

  it("should close the book at the run's end, and refuse K after it", () => {
    const { keyboard, bridge, facts } = created("run");
    keyboard.emit("keydown-K");
    bridge.endPopped();
    expect(bookMounts[0].open).toBe(false);
    facts.ended = true;
    keyboard.emit("keydown-K");
    expect(bookMounts[0].open).toBe(false);
  });
});

// FS-VHYYH §G R48, R51 (I-VHYYH-13): the quest log on the UI scene, its J on the UI scene's keyboard in every
// world, in the windows' family
describe("the UI scene's quest log (FS-VHYYH R48–R51)", () => {
  function created(world: "hub" | "field" | "run") {
    gearMounts.length = 0;
    bookMounts.length = 0;
    questMounts.length = 0;
    trackerMounts.length = 0;
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const facts = { ...NO_FACTS };
    const blockers = { dialogue: false, gear: false };
    const heard: { quests?: boolean }[] = [];
    bridge.report({
      world,
      windows: () => ({ letter: false }),
      blockers: () => ({ ...blockers }),
      facts: () => facts,
      heardUi: (ui) => void heard.push({ quests: ui.quests }),
      answer: () => {},
      topRightBottom: () => 240,
    });
    const any = (): unknown => {
      const self: unknown = new Proxy(() => self, { get: (_t, prop) => (prop === "then" ? undefined : () => self) });
      return self;
    };
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ isDown: false, justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const input = Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } });
    const time = { now: 500, delayedCall: () => ({ remove: () => {} }) };
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      sys: { settings: { status: 5 } },
      game: {},
      input,
      cameras: { cameras: [] },
      children: { list: [] },
      add: new Proxy({}, { get: () => any }),
      time,
      tweens: { add: () => ({ remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    return { scene, bridge, keyboard, input, facts, blockers, heard };
  }

  it("should stand the quest tracker under the world's column, a name pressed opening the log (owner 2026-12-11)", () => {
    const { scene } = created("hub");
    scene.update();
    expect(trackerMounts).toHaveLength(1);
    expect(trackerMounts[0].frames.at(-1)!.y).toBeGreaterThan(240);
    trackerMounts[0].wiring.reveal("thin_the_dead");
    expect(questMounts[0].open).toBe(true);
  });

  it("should hand the wheel over the open log to it, its pane scrolling (R49, owner 2026-12-11)", () => {
    const { keyboard, input } = created("hub");
    keyboard.emit("keydown-J");
    input.emit("wheel", { x: 600, y: 300 }, ["the quest log's ground"], 0, 100);
    input.emit("wheel", { x: 600, y: 300 }, [{ name: "a piece over it" }], 0, -100);
    expect(questMounts[0].wheeled).toEqual([100]);
  });

  it.each(["hub", "field", "run"] as const)("should open and close the log on J in the %s, reported in the UI's state", (world) => {
    const { keyboard, bridge, heard } = created(world);
    keyboard.emit("keydown-J");
    expect(questMounts[0].open).toBe(true);
    expect(bridge.ui.quests).toBe(true);
    expect(heard.at(-1)?.quests).toBe(true);
    keyboard.emit("keydown-J");
    expect(questMounts[0].open).toBe(false);
    expect(bridge.ui.quests).toBe(false);
  });

  it("should take no J while the player types in chat, nor under a dialogue card", () => {
    const { keyboard, bridge, blockers } = created("hub");
    bridge.reportUi({ typing: true });
    keyboard.emit("keydown-J");
    expect(questMounts[0].open).toBe(false);
    bridge.reportUi({ typing: false });
    blockers.dialogue = blockers.gear = true;
    keyboard.emit("keydown-J");
    expect(questMounts[0].open).toBe(false);
  });

  it("should close the log at the run's end, and refuse J after it", () => {
    const { keyboard, bridge, facts } = created("run");
    keyboard.emit("keydown-J");
    bridge.endPopped();
    expect(questMounts[0].open).toBe(false);
    facts.ended = true;
    keyboard.emit("keydown-J");
    expect(questMounts[0].open).toBe(false);
  });

  it("should close the inventory as the log opens, and step aside as the inventory opens after it", () => {
    const { keyboard, scene } = created("field");
    keyboard.emit("keydown-I");
    keyboard.emit("keydown-J");
    expect([gearMounts[0].inventory, questMounts[0].open]).toEqual([false, true]);
    scene.update();
    keyboard.emit("keydown-I");
    scene.update();
    expect([gearMounts[0].inventory, questMounts[0].open]).toEqual([true, false]);
  });

  it("should close the class book as the log opens in a run", () => {
    const { keyboard } = created("run");
    keyboard.emit("keydown-K");
    keyboard.emit("keydown-J");
    expect([bookMounts[0].open, questMounts[0].open]).toEqual([false, true]);
  });
});

// FS-8RZ51 §G R32, R33, R36, R41 (I-8RZ51-7): the passive tree on the UI scene, its P on the UI scene's
// keyboard, its icon in the corner row, fed the gear's `seen` character, in the gear overlay's family
describe("the UI scene's passive tree (FS-8RZ51 R32–R36, R41)", () => {
  function created(world: "hub" | "field" | "run") {
    gearMounts.length = 0;
    treeMounts.length = 0;
    const bridge = new GameUiBridge();
    const held = new Map<string, unknown>();
    const registry = { get: (key: string) => held.get(key), set: (key: string, value: unknown) => void held.set(key, value) };
    lendUiBridge(registry, bridge);
    const facts = { ...NO_FACTS };
    const heard: { tree?: boolean; inventory?: boolean }[] = [];
    const report = (w: "hub" | "field" | "run") =>
      bridge.report({
        world: w,
        windows: () => ({ letter: false }),
        blockers: () => ({ dialogue: false }),
        facts: () => facts,
        heardUi: (ui) => void heard.push({ tree: ui.tree, inventory: ui.inventory }),
        answer: () => {},
      });
    report(world);
    const any = (): unknown => {
      const self: unknown = new Proxy(() => self, { get: (_t, prop) => (prop === "then" ? undefined : () => self) });
      return self;
    };
    const keyboard = Object.assign(new EventEmitter(), {
      addKey: () => ({ isDown: false, justDown: false }),
      removeKey: () => {},
      addCapture: () => {},
      removeCapture: () => {},
    });
    const input = Object.assign(new EventEmitter(), { keyboard, manager: { pointers: [] } });
    const scene = Object.assign(new UIScene(), {
      textures: PAINTED,
      registry,
      events: new EventEmitter(),
      sys: { settings: { status: 5 } },
      game: {},
      input,
      cameras: { cameras: [] },
      children: { list: [] },
      add: new Proxy({}, { get: () => any }),
      time: { delayedCall: () => ({ remove: () => {} }) },
      tweens: { add: () => ({ remove: () => {} }) },
      cache: { audio: { exists: () => false } },
      sound: { locked: false, context: { state: "running" }, get: () => null, add: () => ({ play: () => true }) },
    });
    scene.create();
    return { scene, bridge, report, keyboard, input, facts, heard };
  }

  it.each(["run"] as const)("should open and close the tree on P in the %s, reported in the UI's state", (world) => {
    const { keyboard, bridge } = created(world);
    keyboard.emit("keydown-P");
    expect(treeMounts[0].open).toBe(true);
    expect(bridge.ui.tree).toBe(true);
    keyboard.emit("keydown-P");
    expect(treeMounts[0].open).toBe(false);
    expect(bridge.ui.tree).toBe(false);
  });

  it("should close the inventory as the tree opens, and the tree as the inventory opens (R36)", () => {
    const { keyboard } = created("field");
    keyboard.emit("keydown-I");
    expect(gearMounts[0].inventory).toBe(true);
    keyboard.emit("keydown-P");
    expect([gearMounts[0].inventory, treeMounts[0].open]).toEqual([false, true]);
    keyboard.emit("keydown-C");
    expect([gearMounts[0].character, treeMounts[0].open]).toEqual([true, false]);
  });

  it("should tell the world the tree opening, so an aim ends through gearOpened", () => {
    const { keyboard, heard } = created("run");
    keyboard.emit("keydown-P");
    expect(heard.at(-1)?.tree).toBe(true);
  });

  it("should close the tree at the run's end, and on Esc before the gear (R36)", () => {
    const { keyboard, bridge, facts } = created("run");
    keyboard.emit("keydown-P");
    bridge.endPopped();
    expect(treeMounts[0].open).toBe(false);
    facts.ended = true;
    keyboard.emit("keydown-P");
    expect(treeMounts[0].open).toBe(false);
  });

  it("should build the tree for each world reported, told its world", () => {
    const { bridge, report } = created("hub");
    bridge.left("hub");
    report("field");
    expect(treeMounts.map((m) => [m.wiring.world, m.destroyed])).toEqual([
      ["hub", true],
      ["field", false],
    ]);
  });
});
