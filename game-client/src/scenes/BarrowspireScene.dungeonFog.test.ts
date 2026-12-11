import { afterEach, describe, expect, it, vi } from "vitest";import { resetHeldForTests } from "@/audio/sfxSetting";
import {
  socketManager,
  viewport,
  Made,
  MonsterRoster,
  ActionType,
  RUN_ACTIONS,
  await_minimap,
  await_minimapMode,
  MarkerModes,
  useGameStore,
  typeInChat,
  menuUpOver,
  EventEmitter,
  GameState,
  at,
  monster,
  floorState,
  bare,
  mapOf,
  player,
  await_fog,
  await_exploration,
  grid,
  DungeonRun,
  dungeonMap,
  Party,
  dungeonState,
  dungeonStage,
  shownNow,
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

describe("BarrowspireScene dungeon floor look (FS-KE075 §H.44–§H.47)", () => {

  afterEach(() => useGameStore.setState({ floorMap: null }));

  describe("the fog of war (FS-SRA9J §B, §C)", () => {
    const { Fog: FogClass } = await_fog;
    const { regionAt } = await_exploration;
    type Seen = { state(region: number): string };
    interface FoggedRun extends DungeonRun {
      dungeon?: {
        seen: Seen;
        fog?: InstanceType<typeof FogClass>;
        lights: { all: { light: { source: unknown }; region: number }[]; lit: ReadonlySet<unknown> };
      };
      chests: Map<string, { sprite: Made }>;
      escapeDoors: Map<string, { sprite: Made }>;
      switches: Map<string, { sprite: Made }>;
      stairs: { placed(): Iterable<{ sprite: Made }> };
      checkBuildingStatus(): void;
    }
    // room 1 (cells 47–54 × 20–26, a pillar at 49,22), the chest's: this client's player stands in it
    const ROOM = 1;
    const inRoom = { current_player: { ...player("me", "Aldric", 0), position: at(4280, 1880) } } as Partial<Party>;
    const stageIn = (party: Partial<Party>) => {
      const staged = dungeonStage(party);
      return { ...staged, run: staged.run as unknown as FoggedRun };
    };
    /** The fixed objects' regions in the fixture: none in room 1 but the chest. */
    const placedAt = { chest: at(4120, 1800), door: at(4000, 1200), lever: at(3000, 900), stairs: at(1000, 1200) };

    it("should hide the escape door, switch and stairs in unexplored regions and show the chest in the region the player stands in", () => {
      const { run } = stageIn(inRoom);
      run.checkBuildingStatus();
      expect(run.dungeon!.seen.state(ROOM)).toBe("visible");
      expect(shownNow(run.chests.get("c1")!.sprite)).toBe(true);
      expect(shownNow(run.escapeDoors.get("e1")!.sprite)).toBe(false);
      expect(shownNow(run.switches.get("s1")!.sprite)).toBe(false);
      expect([...run.stairs.placed()].map((s) => shownNow(s.sprite))).toEqual([false]);
    });

    it("should show them once a party member has uncovered their regions, the local player elsewhere", () => {
      const { run, handle } = stageIn(inRoom);
      const ally = (id: string, p: { x: number; y: number }) => ({ ...player(id, id, 0), position: p });
      handle(dungeonState({ ...inRoom, other_players: [ally("a", placedAt.door), ally("b", placedAt.stairs)] as GameState["other_players"] }));
      run.checkBuildingStatus();
      expect(shownNow(run.escapeDoors.get("e1")!.sprite)).toBe(true);
      expect([...run.stairs.placed()].map((s) => shownNow(s.sprite))).toEqual([true]);
      expect(shownNow(run.switches.get("s1")!.sprite)).toBe(false);
    });

    // FS-0CQS4 §F R34 (I-0CQS4-5): a shut secret door's or shortcut's cells are cut out of the map's regions
    it("should outline, while Left Alt is held, a cut-out barrier by the regions it borders and nothing in an unexplored region", () => {
      const { run, handle } = stageIn(inRoom);
      const keyHandlers: Record<string, (event?: unknown) => void> = {};
      Object.assign(run, {
        game: { events: new EventEmitter() },
        input: {
          setDefaultCursor: vi.fn(),
          keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn), resetKeys: vi.fn(), removeCapture: vi.fn() },
          on: vi.fn(),
        },
      });
      const revealing = run as unknown as {
        bindRunInput(): void;
        drawReveal(): void;
        cameras: { main: object };
        reveal: { show(shapes: unknown[]): void };
      };
      revealing.bindRunInput();
      Object.assign(revealing.cameras.main, { scrollX: -10000, scrollY: -10000, displayWidth: 20000, displayHeight: 20000 });
      const shut = (entity_id: string, kind: string, cells: { x: number; y: number }[]) => ({ entity_id, kind, cells, open: false });
      // the rock off room 1's east wall; a one-cell shortcut between corridor 28 (west) and room 1 (south),
      // which the cell's own nearest-walkable rule reads as 28's; and a door off room 3, unexplored
      const barriers = [
        shut("door", "secret_door", [{ x: 55, y: 22 }, { x: 55, y: 23 }]),
        shut("short", "secret_shortcut", [{ x: 48, y: 19 }]),
        shut("far", "secret_door", [{ x: 28, y: 5 }]),
      ];
      expect(regionAt(grid, { x: 48.5 * 80, y: 19.5 * 80 })).toBe(28);
      expect(run.dungeon!.seen.state(28)).not.toBe("visible");
      handle({ ...dungeonState(inRoom), barriers } as GameState);
      keyHandlers[`keydown-${RUN_ACTIONS.reveal.key}`]?.({ code: "AltLeft", repeat: false, preventDefault: vi.fn() });
      const show = vi.spyOn(revealing.reveal, "show");
      revealing.drawReveal();
      const shapes = (show.mock.calls.at(-1)?.[0] ?? []) as { sprites?: unknown[]; cells?: unknown[] }[];
      // room 1's chest, the door off it and the shortcut into it; never the far door, the switch or the stairs
      expect(shapes.filter((x) => x.cells).map((x) => x.cells)).toEqual([barriers[0].cells, barriers[1].cells]);
      const sprites = shapes.filter((x) => x.sprites).map((x) => x.sprites![0]);
      expect(sprites).toHaveLength(1);
      expect(sprites[0]).toBe(run.chests.get("c1")!.sprite);
    });

    // FS-2A6D8 §G R39 (I-2A6D8-5): each floor's explored fog is kept for the run
    describe("a floor left and come back to (FS-2A6D8 §G R39)", () => {
      const elsewhere = { current_player: { ...player("me", "Aldric", 0), position: placedAt.door } } as Partial<Party>;
      /** The party changes floor to `floor` (the fixture's cells on every floor), standing away from room 1. */
      const changeTo = (handle: (state: GameState) => void, floor: number, floor_change: number) => {
        useGameStore.getState().receiveFloorMap({ ...dungeonMap, floor, floor_change } as never);
        handle({ ...dungeonState(elsewhere), floor, floor_change });
      };
      /** Floor 1 on stage at the run's first floor change, this client's player in room 1. */
      const first = () => {
        const staged = dungeonStage(inRoom, { floor_change: 1 }, { map: { ...dungeonMap, floor_change: 1 } as typeof dungeonMap });
        return { ...staged, run: staged.run as unknown as FoggedRun };
      };

      it("should start a floor never visited unexplored, and show a floor come back to as it was explored, at once", () => {
        const { run, handle } = first();
        expect(run.dungeon!.seen.state(ROOM)).toBe("visible");
        changeTo(handle, 2, 2);
        expect(run.dungeon!.seen.state(ROOM)).toBe("unexplored");
        changeTo(handle, 1, 3);
        expect(run.dungeon!.seen.state(ROOM)).toBe("explored");
        expect(run.dungeon!.seen.state(regionAt(grid, placedAt.door))).toBe("visible");
        // the fog over floor 1 again, drawn from what was kept
        expect(run.dungeon!.fog).toBeDefined();
      });

      it("should start a floor over in a fresh scene (a reconnect), whatever the run kept of it before", () => {
        const { run, handle } = first();
        changeTo(handle, 2, 2);
        (run as unknown as { resetRun(end: "shutdown"): void }).resetRun("shutdown");
        changeTo(handle, 1, 3);
        expect(run.dungeon!.seen.state(ROOM)).toBe("unexplored");
      });
    });

    it("should draw the fog at the blackout's depth, redraw it only when a region's state changes, and take it down with the floor", () => {
      const { run, stage, handle } = stageIn(inRoom);
      const fog = run.dungeon!.fog!;
      const layers = stage.made.filter((m) => m.kind === "image" && !m.destroyed);
      expect(layers.length).toBeGreaterThan(0);
      const drawn = fog.redraws;
      for (let i = 0; i < 3; i++) handle(dungeonState(inRoom));
      expect(fog.redraws).toBe(drawn);
      // the climb to floor 2, a floor of buildings: no fog there
      useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
      handle(bare(floorState(2)));
      expect(layers.every((m) => m.destroyed)).toBe(true);
      expect(run.dungeon).toBeUndefined();
    });

    // FS-X2CMM §I R48 (I-X2CMM-12): a witchlight lifts every viewer's fog in its cells, as a delver would,
    // and what it lit stays explored once it goes
    it("should lift the fog round a witchlight in the state, no member near, and leave its region explored when it goes", () => {
      const { run, handle } = stageIn(inRoom);
      const doorRegion = regionAt(grid, placedAt.door);
      const light = { id: "w1", kind: "witchlight", x: placedAt.door.x, y: placedAt.door.y, remaining: 20 };
      handle({ ...dungeonState(inRoom), book_effects: [light] } as GameState);
      run.checkBuildingStatus();
      expect(run.dungeon!.seen.state(doorRegion)).toBe("visible");
      expect(shownNow(run.escapeDoors.get("e1")!.sprite)).toBe(true);
      handle(dungeonState(inRoom));
      expect(run.dungeon!.seen.state(doorRegion)).toBe("explored");
    });

    describe("monsters and drop piles (FS-SRA9J §D)", () => {
      const ME = at(4280, 1880);
      const { Exploration } = await_exploration;
      /** A cell's middle in a region the player's look leaves not visible, within 380 px of them. */
      const near = (() => {
        const seen = new Exploration(grid);
        seen.see([ME]);
        for (let cy = 0; cy < grid.rows; cy++)
          for (let cx = 0; cx < grid.cols; cx++) {
            const id = grid.region(cx, cy);
            const p = at((cx + 0.5) * 80, (cy + 0.5) * 80);
            if (id && seen.state(id) !== "visible" && Math.hypot(p.x - ME.x, p.y - ME.y) < 380) return p;
          }
        throw new Error("the fixture has no region beside room 1");
      })();
      /** Far off in an unexplored region: the escape door's. */
      const far = placedAt.door;
      const inRoomAt = at(4120, 1850);
      const beast = (entity_id: string, p: { x: number; y: number }, fields: Record<string, unknown> = {}) => ({
        ...monster(entity_id, 0),
        position: p,
        ...fields,
      });
      const elite = { elite: true, name: "Hollow Ghoul" };
      interface MonsterRun extends FoggedRun {
        monsters: InstanceType<typeof MonsterRoster>;
        projectiles?: unknown;
        fx?: unknown;
        trails: { placed(): Iterable<{ bed: Made; glow: Made }> };
        time: { now: number; delayedCall: unknown };
        createUI(): void;
        updateTargetFrame(deltaMs: number): void;
        targetFrame?: { texts(): Made[] };
        /** The marker-mode table the run reads: the shipped one unless a test names its own. */
        markerModes: MarkerModes;
      }
      const stageWith = (party: Partial<Party> = inRoom) => {
        const staged = stageIn(party);
        const run = staged.run as unknown as MonsterRun;
        /** One broadcast with these monsters and containers, then a frame: eased, then hidden. */
        const frame = (fields: Partial<GameState>, who: Partial<Party> = party) => {
          staged.handle({ ...dungeonState(who), ...fields } as GameState);
          run.monsters.update(16);
          run.checkBuildingStatus();
        };
        const shownMonsters = () => run.monsters.standing().map((m) => shownNow(m.parts[0] as unknown as Made));
        return { ...staged, run, frame, shownMonsters };
      };

      it("should show a monster in the player's room or within 400 px of them, and hide one beyond", () => {
        const { run, handle, shownMonsters } = stageWith();
        // floor 1 itself: its plates are overhead (FS-48CTQ § Change: Floor 1 carries overhead markers, 24)
        handle({
          ...dungeonState(inRoom),
          monsters: [beast("room", inRoomAt), beast("near", near, elite), beast("far", far, elite)],
        } as GameState);
        run.monsters.update(16);
        run.checkBuildingStatus();
        expect(shownMonsters()).toEqual([true, true, false]);
        expect(run.monsters.targetable().map((m) => m.entity_id)).toEqual(["room", "near"]);
      });

      it("should name no hidden monster in the target frame, not even an engaged boss, and name a shown one", () => {
        const { run, frame } = stageWith();
        // the dungeon floor opted in by the test's own entry: the shipped table names no floor
        // (FS-48CTQ § Change: Floor 1 carries overhead markers; no floor uses the target frame, 26)
        run.markerModes = { run: { 1: "frame" } };
        run.time.now = 0;
        run.createUI();
        const named = () => {
          const lines = run.targetFrame!.texts().filter((t) => t.shown && t.args[2] !== "");
          return lines.length ? lines.map((t) => t.args[2]).join(" ") : null;
        };
        // a demon below its maximum health is engaged (FS-48CTQ §D.10), wherever it stands
        const boss = (id: string, p: { x: number; y: number }) =>
          beast(id, p, { archetype: "demon", name: "Demon", boss: true, current_health: 50, max_health: 100 });
        frame({ monsters: [boss("hidden", far)] });
        run.updateTargetFrame(200);
        expect(named()).toBeNull();
        frame({ monsters: [boss("hidden", far), boss("shown", inRoomAt)] });
        run.updateTargetFrame(200);
        expect(named()).toBe("Demon · Lv 1");
      });

      it("should give a hidden monster no strike-mark and no attack, and drop the strike-mark when the hovered one is hidden", () => {
        const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
        const { run, frame, cursor } = stageWith();
        frame({ monsters: [beast("room", inRoomAt), beast("far", far)] });
        const [room, hidden] = run.monsters.standing().map((m) => m.parts[0] as unknown as Made);
        hidden.handlers.pointerover();
        hidden.handlers.pointerdown();
        expect(cursor).not.toHaveBeenCalledWith("strike");
        expect(sent).not.toHaveBeenCalledWith(ActionType.Attack, expect.anything());
        // the pointer rests on the room's monster while the player walks off and it goes dark
        room.handlers.pointerover();
        expect(cursor).toHaveBeenLastCalledWith("strike");
        frame({ monsters: [beast("room", inRoomAt), beast("far", far)] }, { current_player: { ...player("me", "Aldric", 0), position: placedAt.stairs } as Party["current_player"] });
        expect(cursor).toHaveBeenLastCalledWith("hand");
        expect(run.monsters.hoveredId).toBeUndefined();
        sent.mockRestore();
      });

    });

    describe("the minimap (FS-SRA9J §E, I-SRA9J-3)", () => {
      const { Minimap, minimapRect } = await_minimap;
      type Map = InstanceType<typeof Minimap>;
      interface MappedRun extends FoggedRun {
        dungeon?: FoggedRun["dungeon"] & { minimap?: Map };
        floorText?: object;
        escapedCountText?: object;
        positionReadout?: object;
        menu?: unknown;
        minimapMode: string;
        createUI(): void;
        relayoutHud(): void;
        bindRunInput(): void;
        resetRun(end: "shutdown" | "destroy"): void;
        updateFloorIndicator(state: Pick<GameState, "floor">): void;
      }
      type Key = (event?: { repeat?: boolean }) => void;
      const { Exploration } = await_exploration;
      /** What the party sees with only this client's player in room 1: the room and any tiny segment seen with it. */
      const roomOnly = (() => {
        const seen = new Exploration(grid);
        seen.see([at(4280, 1880)]);
        return grid.regions.filter((r) => seen.state(r.id) !== "unexplored").map((r) => [r.id, seen.state(r.id)]);
      })();
      /** The floor indicator's height: 21 px, as a 12 px line in 3 px padding is (FS-56CKV §B.10). */
      const FLOOR_LINE = { height: 21 };
      /** Where a column text was last stood: its x and its top (origin 1, 0). */
      const standing = (text: object | undefined) => {
        const { last } = text as Made;
        return [last.setX?.[0], last.setY?.[0]];
      };

      afterEach(() => {
        vi.restoreAllMocks();
        viewport.set({ width: 800, height: 600, renderScale: 1 });
      });

      /** This browser's store for the minimap's mode (FS-1SEF0 §A.4): what it holds, and what was written. */
      const browserStore = (held: string | null = null) => {
        const store = { held, writes: [] as string[] };
        const kv = {
          getItem: (key: string) => (key === await_minimapMode.MINIMAP_MODE_KEY ? store.held : null),
          setItem: (key: string, value: string) => {
            if (key !== await_minimapMode.MINIMAP_MODE_KEY) return;
            store.held = value;
            store.writes.push(value);
          },
          removeItem: vi.fn(),
        };
        return Object.assign(store, { read: () => kv });
      };

      /** Floor 1 with the run's HUD up and its keys bound, then a broadcast with `party`; the mode kept in `store`. */
      const mapped = (party: Partial<Party> = inRoom, store = browserStore()) => {
        const placed = vi.spyOn(Minimap.prototype, "place");
        const dots = vi.spyOn(Minimap.prototype, "party");
        const staged = stageIn(party);
        const run = staged.run as unknown as MappedRun;
        const keys: Record<string, Key> = {};
        /** The scene's own pointer listeners, by event, as Phaser calls them. */
        const pointers: Record<string, (pointer?: object) => void> = {};
        Object.assign(run, {
          minimapStore: store.read,
          input: {
            setDefaultCursor: vi.fn(),
            // as Phaser's: the UI scene's chat turns it off while typing (FS-TQZ5J § Change: Batch 6, R127)
            keyboard: { enabled: true, resetKeys: () => {}, on: (event: string, fn: Key) => (keys[event] = fn) },
            on: (event: string, fn: (pointer?: object) => void) => (pointers[event] = fn),
          },
        });
        run.createUI();
        run.bindRunInput();
        Object.assign(run.floorText!, FLOOR_LINE);
        Object.assign(run.escapedCountText!, FLOOR_LINE);
        const view = (width: number) => {
          viewport.set({ width, height: 720, renderScale: 1 });
          run.relayoutHud();
        };
        view(1080);
        const frame = (who: Partial<Party> = party, fields: Partial<GameState> = {}) =>
          staged.handle({ ...dungeonState(who), ...fields } as GameState);
        frame();
        const map = () => run.dungeon?.minimap;
        /** M pressed until the minimap is in `mode` (FS-1SEF0 §A.2). */
        const pressTo = (mode: string) => {
          for (let i = 0; i < 3 && map()?.mode !== mode; i++) keys["keydown-M"]();
          expect(map()?.mode).toBe(mode);
        };
        return { ...staged, run, keys, pointers, view, frame, map, placed, dots, store, pressTo };
      };
      const ally = (id: string, p: { x: number; y: number }, fields: { escape?: boolean; current_health?: number } = {}) => ({
        ...player(id, id, 0, fields),
        position: p,
      });

      it("should close the column up on a dungeon floor before its map is in, the floor line shown, and drop the line under the minimap once it is built (FS-56CKV §B.11; §Change: Map name, E9)", () => {
        const { run, map, handle } = mapped();
        // the party climbs to floor 2; its map has not come yet
        handle({ ...dungeonState(inRoom), floor: 2 });
        expect(map()).toBeUndefined();
        expect((run.floorText as Made).shown).toBe(true);
        expect((run.floorText as Made).args[2]).toBe("Floor 2");
        useGameStore.getState().receiveFloorMap({ ...dungeonMap, floor: 2 } as never);
        handle({ ...dungeonState(inRoom), floor: 2 });
        expect(map()).toBeDefined();
        expect((run.floorText as Made).shown).toBe(false);
      });

      it("should cycle it on M, normal, enlarged, overlay and round again, never off, and leave it alone while the menu is open, while typing in chat, and on a held key's repeats (FS-1SEF0 §A.2)", () => {
        const { run, keys, map, store } = mapped();
        const modes: string[] = [];
        for (let i = 0; i < 4; i++) {
          keys["keydown-M"]();
          modes.push(map()!.mode);
        }
        expect(modes).toEqual(["enlarged", "overlay", "normal", "enlarged"]);
        expect(store.writes).toEqual(modes);
        keys["keydown-M"]({ repeat: true });
        expect(map()!.mode).toBe("enlarged");
        menuUpOver(run);
        keys["keydown-M"]();
        expect(map()!.mode).toBe("enlarged");
        menuUpOver(run, false);
        typeInChat(run);
        keys["keydown-M"]();
        expect(map()!.mode).toBe("enlarged");
        typeInChat(run, false);
        expect(store.writes).toHaveLength(4);
      });

      it("should tell the UI scene where its column ends, the quest tracker under it, as the map changes size (FS-VHYYH §G, owner 2026-12-11)", () => {
        const { run, pressTo } = mapped();
        if (run.positionReadout) Object.assign(run.positionReadout, { height: 14 });
        const ends = () => (run as unknown as { worldSide(): { topRightBottom?: () => number | undefined } }).worldSide().topRightBottom?.();
        const normal = ends()!;
        expect(normal).toBe((standing(run.escapedCountText)[1] as number) + FLOOR_LINE.height);
        pressTo("enlarged");
        expect(ends()!).toBeGreaterThan(normal);
        pressTo("overlay");
        expect(ends()!).toBeLessThan(normal);
      });

      it("should change nothing on M where there is no minimap: a floor of buildings, a dungeon floor before its map (FS-1SEF0 §A.3)", () => {
        const { run, keys, handle, store } = mapped();
        useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
        handle(bare(floorState(2)));
        keys["keydown-M"]();
        handle({ ...dungeonState(inRoom), floor: 3 });
        expect(run.dungeon?.minimap).toBeUndefined();
        keys["keydown-M"]();
        expect(store.writes).toEqual([]);
        expect(run.minimapMode).toBe("normal");
        expect((run.floorText as Made).shown).toBe(true);
        expect(standing(run.floorText)).toEqual([1070, 10]);
      });

      it("should build the minimap in the mode this browser kept, and an old off or anything unknown as normal (FS-1SEF0 §A.4, §A.5)", () => {
        const kept = mapped(inRoom, browserStore("overlay"));
        expect(kept.map()!.mode).toBe("overlay");
        expect(standing(kept.run.escapedCountText)).toEqual([1070, 31]);
        for (const held of ["off", "huge", null]) expect(mapped(inRoom, browserStore(held)).map()!.mode).toBe("normal");
      });

      it("should start at normal and still cycle where this browser's storage throws (FS-1SEF0 §A.5)", () => {
        const blocked = Object.assign(browserStore(), {
          read: () => {
            throw new Error("SecurityError");
          },
        });
        const { keys, map } = mapped(inRoom, blocked);
        expect(map()!.mode).toBe("normal");
        expect(() => keys["keydown-M"]()).not.toThrow();
        expect(map()!.mode).toBe("enlarged");
      });

      // FS-56CKV §Change: Map mode icon (owner 2026-11-12: "右上角地圖左下角多加小icon hover顯示可以切換大小或
      // 是模式(M)"): the icon in the map's bottom-left, a press doing what M does
      describe("the map mode icon (FS-56CKV §Change: Map mode icon; I-56CKV-8)", () => {
        type IconRun = MappedRun & { combat: { cast: (...args: unknown[]) => void } };
        /** A press at logical (x, y), render scale 1: the primary button unless `button` says. */
        const pointerAt = (x: number, y: number, button = 0) => ({
          x,
          y,
          button,
          worldX: x,
          worldY: y,
          leftButtonDown: () => button === 0,
          rightButtonDown: () => button === 2,
        });

        it("should step the mode on a press in its hit area as M does, written to this browser, never an attack (D6)", () => {
          const { run, pointers, map, store } = mapped();
          const cast = vi.spyOn((run as IconRun).combat, "cast");
          pointers.pointerdown(pointerAt(862, 109));
          expect(map()!.mode).toBe("enlarged");
          expect(store.writes).toEqual(["enlarged"]);
          pointers.pointerdown(pointerAt(754, 163));
          // in the very corner, as the overlay is up (FS-T3DWX G4)
          pointers.pointerdown(pointerAt(1065, 14));
          expect(map()!.mode).toBe("normal");
          expect(store.writes).toEqual(["enlarged", "overlay", "normal"]);
          // a right press on it is its too: no class ability at the corner, and no step
          pointers.pointerdown(pointerAt(862, 109, 2));
          expect(map()!.mode).toBe("normal");
          expect(cast).not.toHaveBeenCalled();
        });

        it("should leave a press 1 px outside its hit area to the game, the map's own ground included (D5)", () => {
          const { run, pointers, map } = mapped();
          const cast = vi.spyOn((run as IconRun).combat, "cast");
          // the hit area x 856–869, y 103–116
          pointers.pointerdown(pointerAt(855, 109));
          pointers.pointerdown(pointerAt(862, 117));
          expect(map()!.mode).toBe("normal");
          expect(cast).toHaveBeenCalledTimes(2);
        });
      });

      // FS-310T5 §D R24–R25 (I-310T5-7; charter C4): hovering a mark names it, in the normal and
      // enlarged map only; the HUD is laid out in logical units, Phaser's pointer in backing px
      describe("a map mark's name on hover (FS-310T5 §D R24–R25; I-310T5-7)", () => {
        const { minimapPanel, minimapProjection } = await_minimap;
        type Tip = { shown: { name: string; box: { x: number; y: number; width: number; height: number } } | null };
        const tipOf = (run: MappedRun) => (run.dungeon as { markTip?: Tip } | undefined)?.markTip;
        /** The healing fountain in room 1, where the player stands. */
        const fountain = { fountain: { entity_id: "fountain-1", position: at(4280, 1880), dry: false } } as Partial<GameState>;
        /** Where a lone mark's 9 × 9 glyph box stands on the HUD in a 1080 view, logical px. */
        const boxOf = (p: { x: number; y: number }, mode: "normal" | "enlarged" = "normal") => {
          const panel = minimapPanel(mode);
          const rect = minimapRect(1070, 10, panel);
          const m = minimapProjection(grid, panel)(p);
          return { x: rect.x + Math.round(m.x) - 4, y: rect.y + Math.round(m.y) - 4, width: 9, height: 9 };
        };
        /** The fountain found on floor 1, the view at `renderScale`. */
        const hovering = (renderScale = 1) => {
          const on = mapped();
          on.frame(inRoom, fountain);
          viewport.set({ width: 1080, height: 720, renderScale });
          /** The pointer at logical (x, y), as Phaser gives it: in backing px. */
          const move = (x: number, y: number) => on.pointers.pointermove({ x: x * renderScale, y: y * renderScale });
          return { ...on, move, tip: () => tipOf(on.run)?.shown ?? null };
        };

        it("should show no tip in the overlay, and drop one as M steps into it (charter C4)", () => {
          const { move, tip, keys, pressTo } = hovering();
          const box = boxOf(fountain.fountain!.position);
          move(box.x + 4, box.y + 4);
          expect(tip()).not.toBeNull();
          keys["keydown-M"]();
          keys["keydown-M"]();
          expect(tip()).toBeNull();
          pressTo("overlay");
          move(box.x + 4, box.y + 4);
          expect(tip()).toBeNull();
        });
        it("should drop the tip as the mark drops off or the menu comes up, and bring it back on the mark", () => {
          const { run, move, tip, frame } = hovering();
          const box = boxOf(fountain.fountain!.position);
          move(box.x + 4, box.y + 4);
          expect(tip()).not.toBeNull();
          // the next broadcast no longer sends it
          frame(inRoom);
          expect(tip()).toBeNull();
          frame(inRoom, fountain);
          expect(tip()?.name).toBe("Healing Fountain");
          menuUpOver(run);
          move(box.x + 4, box.y + 5);
          expect(tip()).toBeNull();
          menuUpOver(run, false);
          move(box.x + 4, box.y + 4);
          expect(tip()).not.toBeNull();
        });
      });

      // FS-1SEF0 §C.14: the overlay stands about the figure the camera follows, each frame
      describe("the map overlay (FS-1SEF0 §C, I-1SEF0-3)", () => {
        type Followed = MappedRun & {
          playerPos?: { x: number; y: number };
          watchedPlayerId?: string;
          otherPlayersPos: { set(id: string, at: { x: number; y: number }): unknown };
          followMapOverlay(): void;
          update(time: number, delta: number): void;
        };

        it("should follow the player's drawn position, and the watched teammate's while spectating, with the party's dots where their figures are drawn", () => {
          const { run, pressTo } = mapped({
            ...inRoom,
            other_players: [ally("a", at(4000, 1200)), ally("dead", placedAt.lever, { current_health: 0 })] as GameState["other_players"],
          });
          const follow = vi.spyOn(Minimap.prototype, "follow");
          const r = run as Followed;
          pressTo("overlay");
          r.playerPos = { x: 2570, y: 3090 };
          r.otherPlayersPos.set("a", { x: 3990, y: 1205 });
          r.followMapOverlay();
          // the drawn positions, never the broadcast's; the dead have no dot
          const drawn = { self: { x: 2570, y: 3090 }, allies: [{ x: 3990, y: 1205 }] };
          expect(follow).toHaveBeenLastCalledWith({ x: 2570, y: 3090 }, drawn);
          // watching, the dots as the watched teammate's own minimap draws them (the owner, 2026-11-14)
          r.watchedPlayerId = "a";
          r.followMapOverlay();
          expect(follow).toHaveBeenLastCalledWith({ x: 3990, y: 1205 }, { self: { x: 3990, y: 1205 }, allies: [{ x: 2570, y: 3090 }] });
        });

        // the owner, 2026-11-12: "全畫面地圖人物的座標會一直抖動". Played as the game plays it: the
        // server's broadcasts at 30 Hz walking 200 world px a second, the scene at 60 fps easing
        // the drawn position toward each. The camera's scroll moves the world and the overlay
        // alike, so what the eye sees is where the dot and the map stand against the figure.
        it("should keep the player's dot on the figure and slide the map one way under it as the player walks, and hold both still once stopped (§C.14, §C.19)", () => {
          const { run, map, frame, pressTo } = mapped();
          const r = run as Followed;
          pressTo("overlay");
          const still = { isDown: false };
          const keys = { left: still, right: still, up: still, down: still };
          Object.assign(run, {
            cursors: keys,
            wasd: keys,
            updateLighting: vi.fn(),
            updateOtherPlayersSmooth: vi.fn(),
            checkBuildingStatus: vi.fn(),
            sendMovementIntent: vi.fn(),
            updateTargetFrame: vi.fn(),
          });
          const layers = map() as unknown as { map: Made; dots: Made };
          const figure = (run as unknown as { player: Made }).player;
          const sample = () => {
            const [fx, fy] = figure.last.setPosition as number[];
            const [mx, my] = layers.map.last.setPosition as number[];
            const [dx, dy] = layers.dots.last.setPosition as number[];
            // the self's dot is drawn last, over the allies'
            const [sx, sy] = layers.dots.last.fillCircle as number[];
            // the figure's point as drawn, on whole px (zoom 1, scroll on whole px)
            const f = at(Math.round(fx), Math.round(fy));
            return { dot: at(dx + sx - f.x, dy + sy - f.y), map: at(mx - f.x, my - f.y) };
          };
          const at30Hz = (p: { x: number; y: number }) =>
            frame({ current_player: { ...player("me", "Aldric", 0), position: p } as Party["current_player"] });
          // room 1's west half: the walk east stays in the room
          let server = at(3980, 1880);
          let t = 0;
          const tick = () => r.update((t += 1000 / 60), 1000 / 60);
          // settled on the start
          for (let i = 0; i < 120; i++) {
            if (i % 2 === 0) at30Hz(server);
            tick();
          }
          const walk: ReturnType<typeof sample>[] = [];
          for (let i = 0; i < 60; i++) {
            if (i % 2 === 0) at30Hz((server = at(server.x + 200 / 30, server.y)));
            tick();
            walk.push(sample());
          }
          // the dot lies on the figure, frame after frame, within the overlay's own whole px
          for (const s of walk) {
            expect(Math.abs(s.dot.x)).toBeLessThanOrEqual(0.5);
            expect(Math.abs(s.dot.y)).toBeLessThanOrEqual(0.5);
          }
          // walking +x in the world is right and down on screen: the map slides left and up under
          // the figure, at 1/8 of its pace, and never steps back
          for (let i = 1; i < walk.length; i++) {
            expect(walk[i].map.x).toBeLessThanOrEqual(walk[i - 1].map.x);
            expect(walk[i].map.y).toBeLessThanOrEqual(walk[i - 1].map.y);
          }
          // stopped: the drawn position eases in, and then nothing in the overlay moves
          for (let i = 0; i < 120; i++) {
            if (i % 2 === 0) at30Hz(server);
            tick();
          }
          const settled = sample();
          const [redraws, dotRedraws] = [map()!.redraws, map()!.dotRedraws];
          for (let i = 0; i < 30; i++) {
            if (i % 2 === 0) at30Hz(server);
            tick();
            expect(sample()).toEqual(settled);
          }
          expect([map()!.redraws, map()!.dotRedraws]).toEqual([redraws, dotRedraws]);
        });

        // the owner, 2026-11-12, again: "還是有抖動感 可以加一些平滑效果嗎". At render scale 1.5 and 2
        // the figure is drawn on whole backing px, finer than a logical px, so the overlay must
        // stand on that grid too or the map steps back and forth under the figure.
        it.each([1.5])(
          "should slide the map one way under the walking player and keep the dot on the figure's backing px at render scale %s (§C.14, §C.19)",
          (rs) => {
            const { run, map, frame, pressTo, view } = mapped();
            const r = run as Followed;
            pressTo("overlay");
            viewport.set({ width: 1080, height: 720, renderScale: rs });
            try {
              const still = { isDown: false };
              const keys = { left: still, right: still, up: still, down: still };
              Object.assign(run, {
                cursors: keys,
                wasd: keys,
                updateLighting: vi.fn(),
                updateOtherPlayersSmooth: vi.fn(),
                checkBuildingStatus: vi.fn(),
                sendMovementIntent: vi.fn(),
                updateTargetFrame: vi.fn(),
              });
              const layers = map() as unknown as { map: Made; dots: Made };
              const figure = (run as unknown as { player: Made }).player;
              const backing = (v: number) => Math.round(v * rs) / rs;
              const sample = () => {
                const [fx, fy] = figure.last.setPosition as number[];
                const [mx, my] = layers.map.last.setPosition as number[];
                const [dx, dy] = layers.dots.last.setPosition as number[];
                const [sx, sy] = layers.dots.last.fillCircle as number[];
                // the figure's point as drawn, on whole backing px (fullAuto, scroll on the 1/rs grid)
                const f = at(backing(fx), backing(fy));
                return { dot: at(dx + sx - f.x, dy + sy - f.y), map: at(mx - f.x, my - f.y) };
              };
              const at30Hz = (p: { x: number; y: number }) =>
                frame({ current_player: { ...player("me", "Aldric", 0), position: p } as Party["current_player"] });
              // room 1's west half: the walk east stays in the room
              let server = at(3980, 1880);
              let t = 0;
              const tick = () => r.update((t += 1000 / 60), 1000 / 60);
              for (let i = 0; i < 120; i++) {
                if (i % 2 === 0) at30Hz(server);
                tick();
              }
              const walk: ReturnType<typeof sample>[] = [];
              for (let i = 0; i < 90; i++) {
                if (i % 2 === 0) at30Hz((server = at(server.x + 200 / 30, server.y)));
                tick();
                walk.push(sample());
              }
              for (const s of walk) {
                expect(s.dot.x).toBeCloseTo(0, 9);
                expect(s.dot.y).toBeCloseTo(0, 9);
              }
              for (let i = 1; i < walk.length; i++) {
                expect(walk[i].map.x).toBeLessThanOrEqual(walk[i - 1].map.x + 1e-9);
                expect(walk[i].map.y).toBeLessThanOrEqual(walk[i - 1].map.y + 1e-9);
              }
            } finally {
              view(1080);
            }
          },
        );

        // the owner, 2026-11-12: "最大的全螢幕還是會有震動感", "人在左右移動時地圖點位不是直線 會鋸齒狀上下移動".
        // The figure dances a backing px each way on screen against the camera's floored scroll;
        // the map, held against the screen from each frame's scroll, does not dance with it.
        it("should hold the map against the screen from the main camera's frames, the dots left on the figure, and stop hearing them with the floor's minimap (§C.19)", () => {
          const { run, map, pressTo } = mapped();
          const r = run as Followed;
          pressTo("overlay");
          r.playerPos = { x: 2570, y: 3090 };
          r.followMapOverlay();
          const layers = map() as unknown as { map: Made; dots: Made };
          const stood = layers.map.last.setPosition as number[];
          const cam = (run as unknown as { cameras: { main: { frames?: Set<(scroll: { x: number; y: number }) => void> } } }).cameras.main;
          const frameAt = (x: number, y: number) => {
            for (const listener of [...(cam.frames ?? [])]) listener({ x, y });
          };
          frameAt(1000, 800);
          expect(layers.map.last.setPosition).toEqual(stood);
          // the camera a px on: on screen the figure's point steps a px back; the map holds there
          r.followMapOverlay();
          frameAt(1001, 800);
          expect(layers.map.last.setPosition).toEqual([stood[0] + 1, stood[1]]);
          expect(layers.dots.last.setPosition).toEqual(stood);
          map()!.destroy();
          expect(cam.frames?.size).toBe(0);
        });
      });

      it("should rebuild it on a floor change, the new floor unexplored, and take the old one down", () => {
        const { map, handle } = mapped({ current_player: { ...player("me", "Aldric", 0), position: placedAt.stairs } as Party["current_player"] });
        const first = map()!;
        const destroyed = vi.spyOn(first, "destroy");
        const stairsRoom = regionAt(grid, placedAt.stairs);
        expect(first.content.regions.map((r) => r.id)).toContain(stairsRoom);
        useGameStore.getState().receiveFloorMap({ ...dungeonMap, floor: 2 } as never);
        handle({ ...dungeonState(inRoom), floor: 2 });
        expect(destroyed).toHaveBeenCalled();
        expect(map()!.content.regions.map((r) => [r.id, r.state])).toEqual(roomOnly);
        expect(roomOnly).toContainEqual([ROOM, "visible"]);
      });

      it("should show explored and visible regions and the party's living dots, nothing for monsters or containers", () => {
        const { map, frame, dots } = mapped();
        const monsters = [monster("m_room", 0), monster("m_far", 0)].map((m, i) => ({ ...m, position: [at(4120, 1850), placedAt.door][i] }));
        frame(
          {
            ...inRoom,
            other_players: [
              ally("near", at(4320, 1900)),
              ally("dead", placedAt.lever, { current_health: 0 }),
              ally("gone", placedAt.lever, { escape: true }),
            ] as GameState["other_players"],
          },
          { monsters },
        );
        expect(map()!.content.regions.map((r) => [r.id, r.state])).toEqual(roomOnly);
        // the chest in room 1 and the monsters are never on it; the lever's region the dead and the
        // escaped stand in is not uncovered
        expect(map()!.content.fixtures).toEqual([]);
        expect(dots).toHaveBeenLastCalledWith({ self: at(4280, 1880), allies: [at(4320, 1900)] });
      });

      it("should mark the switch, escape door and stairs once a member has uncovered their regions", () => {
        const { map, frame } = mapped();
        frame({ ...inRoom, other_players: [ally("a", placedAt.door), ally("b", placedAt.stairs)] as GameState["other_players"] });
        expect(map()!.content.fixtures).toEqual([
          { kind: "escape-door", at: placedAt.door },
          { kind: "stairs", at: placedAt.stairs },
        ]);
        // they walk on: the regions stay explored, the marks stay
        frame(inRoom);
        expect(map()!.content.fixtures.map((f) => f.kind)).toEqual(["escape-door", "stairs"]);
        frame({ ...inRoom, other_players: [ally("c", placedAt.lever)] as GameState["other_players"] });
        expect(map()!.content.fixtures.map((f) => f.kind)).toEqual(["switch", "escape-door", "stairs"]);
      });

      // FS-R82P4 §E R20 (I-R82P4-3): the way out with the escape door's marker, no glyph of its own
      it("should mark the way out with the escape door's fixture at its position while it stands", () => {
        const { map, frame } = mapped();
        const wayOut = { entity_id: "wo-1", position: at(4310, 1880) };
        frame(inRoom, { way_out: wayOut });
        // named apart from the escape door for its hover (FS-310T5 §D R25)
        expect(map()!.content.fixtures).toEqual([{ kind: "escape-door", object: "way_out", at: wayOut.position }]);
        frame(inRoom);
        expect(map()!.content.fixtures).toEqual([]);
      });

      it("should keep it for a dead player watching the party, the living's dots only", () => {
        const { map, frame, dots } = mapped();
        frame({
          current_player: { ...player("me", "Aldric", 0, { current_health: 0 }), position: at(4280, 1880) } as Party["current_player"],
          other_players: [ally("a", placedAt.stairs)] as GameState["other_players"],
        });
        expect(map()).toBeDefined();
        expect(map()!.mode).toBe("normal");
        expect(dots).toHaveBeenLastCalledWith({ self: undefined, allies: [placedAt.stairs] });
        expect(map()!.content.regions.map((r) => r.id)).toContain(regionAt(grid, placedAt.stairs));
      });

      // the owner, 「觀看時應該會跟被觀看的人一模壹樣的視野狀態」 (2026-11-14): the regions are the party's already; the
      // dots as the watched teammate's own minimap draws them, theirs the self's and the rest allies
      it("should draw the watched teammate's dot as the self's while watching, the other living as allies", () => {
        const { run, frame, dots } = mapped();
        Object.assign(run, { watchedPlayerId: "a" });
        frame({
          current_player: { ...player("me", "Aldric", 0, { current_health: 0 }), position: at(4280, 1880) } as Party["current_player"],
          other_players: [ally("a", placedAt.stairs), ally("b", placedAt.door)] as GameState["other_players"],
        });
        expect(dots).toHaveBeenLastCalledWith({ self: placedAt.stairs, allies: [placedAt.door] });
      });

      // FS-56CKV §Change: Map name (owner 2026-11-12: "小地圖右上角顯示目前地圖的名字"): the floor's name
      // with its minimap; inside the enlarged map too (§Change: The enlarged map keeps its labels
      // inside, owner 2026-11-14: 「小地圖1.5倍時 區域名稱跟座標也要放在地圖內跟1倍時的位置一樣」)
      describe("the map name (FS-56CKV §Change: Map name; I-56CKV-9)", () => {
        type NameRun = MappedRun & { updateTargetFrame(deltaMs: number): void; targetFrame?: unknown };
        type Name = { words: string; shown: boolean };
        const nameOf = (run: MappedRun) => (run.dungeon as { mapName?: Name } | undefined)?.mapName;
        /** The name's text as the stage made it: 11 px, on its plate; the latest of its words. */
        const textOf = (made: Made[], words: string) =>
          made.filter((m) => m.kind === "text" && m.args[2] === words && (m.args[3] as { fontSize?: string })?.fontSize === "11px").at(-1);
        /** The text 80 × 17, as Phaser would measure it, and the corner laid out again. */
        const measured = (run: MappedRun, text: Made | undefined) => {
          Object.assign(text!, { width: 80, height: 17 });
          run.relayoutHud();
        };

        it("should keep it shown inside the enlarged map at 1080 while the boss frame stands, and hide it only while a frame meets it (E7, F4)", () => {
          const { run, stage, pressTo } = mapped();
          measured(run, textOf(stage.made, "The First Floor"));
          pressTo("enlarged");
          const frame = { rect: null as object | null, update: vi.fn(), relayout: vi.fn(), texts: () => [], shownRect: () => frame.rect };
          (run as NameRun).targetFrame = frame;
          // the boss frame at 1080, x 351–729: short of the map, which starts at x 746
          frame.rect = { x: 351, y: 10, width: 378, height: 54 };
          (run as NameRun).updateTargetFrame(16);
          expect(nameOf(run)?.shown).toBe(true);
          // the rule stands: a frame laid over the name (x 986–1066, y 14–31) hides it
          frame.rect = { x: 1000, y: 10, width: 50, height: 54 };
          (run as NameRun).updateTargetFrame(16);
          expect(nameOf(run)?.shown).toBe(false);
          frame.rect = null;
          (run as NameRun).updateTargetFrame(16);
          expect(nameOf(run)?.shown).toBe(true);
        });
      });

      describe("the dev position readout (FS-56CKV §C, I-56CKV-3)", () => {
        type ReadoutRun = MappedRun & { updateTargetFrame(deltaMs: number): void; targetFrame?: unknown };
        /** The readout 90 × 19, the name 80 × 17, as Phaser would measure them, and the corner laid out again. */
        const measured = (run: MappedRun, stage: { made: Made[] }) => {
          Object.assign(run.positionReadout!, { width: 90, height: 19 });
          const name = stage.made.filter((m) => m.kind === "text" && (m.args[3] as { fontSize?: string })?.fontSize === "11px").at(-1);
          if (name) Object.assign(name, { width: 80, height: 17 });
          run.relayoutHud();
        };
                it("should keep it shown inside the enlarged map at 1080 while the boss frame stands, and hide it only while a frame meets it (F4)", () => {
          const { run, stage, pressTo } = mapped();
          measured(run, stage);
          pressTo("enlarged");
          const frame = { rect: null as object | null, update: vi.fn(), relayout: vi.fn(), texts: () => [], shownRect: () => frame.rect };
          (run as ReadoutRun).targetFrame = frame;
          frame.rect = { x: 351, y: 10, width: 378, height: 54 };
          (run as ReadoutRun).updateTargetFrame(16);
          // never hidden (the stand-in reads undefined until setVisible is called)
          expect((run.positionReadout as Made).last.setVisible?.[0]).not.toBe(false);
          // the rule stands: over the readout (x 976–1066, y 149–168) but short of the name (y 14–31)
          frame.rect = { x: 1000, y: 140, width: 50, height: 20 };
          (run as ReadoutRun).updateTargetFrame(16);
          expect((run.positionReadout as Made).shown).toBe(false);
          expect((run.dungeon as { mapName?: { shown: boolean } }).mapName?.shown).toBe(true);
          frame.rect = null;
          (run as ReadoutRun).updateTargetFrame(16);
          expect((run.positionReadout as Made).shown).toBe(true);
        });
      });

    });
  });
});

