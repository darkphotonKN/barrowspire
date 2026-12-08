import { afterEach, describe, expect, it, vi } from "vitest";import { resetHeldForTests } from "@/audio/sfxSetting";
import {
  socketManager,
  Made,
  ArtLibrary,
  palette,
  ActionType,
  WORLD_THEMES,
  useGameStore,
  loreOf,
  GameState,
  at,
  floorState,
  sceneOnStage,
  bare,
  mapOf,
  player,
  RegionGrid,
  CHUNK_MAX,
  FIXED_LIGHT_CAP,
  GROUND_DEPTH,
  manifest,
  screenToWorld,
  grid,
  DungeonRun,
  dungeonMap,
  Party,
  dungeonState,
  dungeonStage,
  chunks,
  drawn,
  chunkOf,
  shownNow,
  chestAt,
  dressedOf,
  placesOf,
  everyRegion,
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

  it("should stand no building, roof, stone cap, blackout or perimeter wall on a dungeon floor", () => {
    const { run, stage } = dungeonStage();
    expect(run.walls.size).toBe(dungeonMap.walls!.length);
    expect(run.buildings).toEqual([]);
    expect(run.view).toBeUndefined();
    expect(run.perimeter ?? []).toEqual([]);
    for (const sheet of ["tower_cap", "tower_perimeter", "tower_wall_exterior", "roof_"])
      expect(drawn(stage.made, sheet)).toEqual([]);
    expect(drawn(stage.made, "tower_wall_").length).toBeGreaterThan(1000);
  });

  it("should paint the ground in chunks no larger than 2048 px, under every tile of every walkable cell and no tile of a wall cell or the void (FS-XK2B6 §E)", () => {
    const { stage, stamped } = dungeonStage();
    const rts = stage.made.filter((m) => m.kind === "renderTexture" && m.depth === GROUND_DEPTH);
    expect(rts.length).toBeGreaterThan(1);
    for (const rt of rts) expect(Math.max(rt.args[2] as number, rt.args[3] as number)).toBeLessThanOrEqual(CHUNK_MAX);
    // each stamp back to the world tile it was laid for: the frame's top-left plus its anchor
    const sheet = manifest.sheets.ground_flags;
    const tiles = new Set<string>();
    const offFloor: string[] = [];
    for (const rt of rts)
      // the tiles' stamps: a chunk's wall shadows are stamped in too, as one scratch (FS-V8FT3 §E)
      for (const [, , x, y] of (stamped.get(rt) ?? []).filter(([key]) => key !== "ground-wall-shadows")) {
        const sx = (rt.args[0] as number) + (x as number) + sheet.anchor.x * sheet.frameWidth;
        const sy = (rt.args[1] as number) + (y as number) + sheet.anchor.y * sheet.frameHeight;
        const at = screenToWorld(sx, sy);
        const { cx, cy } = grid.cellOf(at);
        if (!grid.walkable(cx, cy)) offFloor.push(`${cx},${cy}`);
        tiles.add(`${Math.floor(at.x / 40)},${Math.floor(at.y / 40)}`);
      }
    // no piece laid by a point on a wall cell or the void
    expect(offFloor).toEqual([]);
    // and every walkable cell's four tiles, each once
    const walkable = new Set<string>();
    for (let cx = 0; cx < grid.cols; cx++)
      for (let cy = 0; cy < grid.rows; cy++) {
        if (!grid.walkable(cx, cy)) continue;
        for (const [tx, ty] of [[0, 0], [1, 0], [0, 1], [1, 1]]) walkable.add(`${cx * 2 + tx},${cy * 2 + ty}`);
      }
    expect([...tiles].sort()).toEqual([...walkable].sort());
  });

  it("should build floor 2 as a floor of buildings after a climb from the dungeon, the dungeon gone", () => {
    const { run, stage, handle } = dungeonStage();
    const dungeonWalls = drawn(stage.made, "tower_wall_");
    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    handle(bare(floorState(2)));

    expect(dungeonWalls.every((m) => m.destroyed)).toBe(true);
    expect((run as unknown as { dungeon?: unknown }).dungeon).toBeUndefined();
    expect(run.perimeter!.length).toBeGreaterThan(0);
    expect(run.buildings).toHaveLength(1);
    expect(run.view).toBeDefined();
  });

  it("should strew a dungeon floor's dressing from its map alone, the same whatever containers a member's snapshot holds (review M1)", () => {
    const bare = dungeonStage({}, { containers: [] });
    const plan = placesOf(bare.run);
    expect(plan.length).toBeGreaterThan(16);
    // another member's first snapshot holds chests, one of them right where a piece would stand
    const [first, second] = dressedOf(bare.run).map((d) => d.piece.at);
    const crowded = dungeonStage({}, { containers: [chestAt("x1", first), chestAt("x2", { x: second.x + 30, y: second.y })] });
    expect(placesOf(crowded.run)).toEqual(plan);
  });

  it("should build floor 2 as a floor of buildings when a reconnect's scene was sized by the store's floor-1 map (review M3)", () => {
    // the store still holds floor 1's map: the scene's create sizes the run by it
    useGameStore.getState().receiveFloorMap(dungeonMap as never);
    const scene = sceneOnStage();
    const run = scene.run as unknown as DungeonRun & { dungeon?: unknown; create?: () => void };
    const fit = (Object.getPrototypeOf(run) as { fitFloor(map: unknown): void }).fitFloor.bind(run);
    run.worldLook = WORLD_THEMES.tower;
    run.art = new ArtLibrary(manifest, { warn: () => {} });
    run.groundLayer = undefined;
    const camera = run.cameras as { main: Record<string, unknown> };
    Object.assign(camera.main, { scrollX: 0, scrollY: 0, displayWidth: 1280, displayHeight: 720, setBackgroundColor: vi.fn() });
    fit(dungeonMap);
    expect(run.dungeon).toBeDefined();
    // the party is on floor 2: its map and its snapshot
    useGameStore.getState().receiveFloorMap(mapOf(floorState(2)));
    run.handleGameStateUpdate(floorState(2));
    expect(run.dungeon).toBeUndefined();
    expect(run.buildings).toHaveLength(1);
    expect(run.view).toBeDefined();
    expect(camera.main.setBackgroundColor).toHaveBeenLastCalledWith(palette.mapEdge);
  });

  it("should show wall pieces, dressing and wall lights only within one chunk of the view, as the camera pans", () => {
    const { run, stage, lights, look } = dungeonStage(everyRegion());
    const walls = drawn(stage.made, "tower_wall_");
    const dressing = (run.dressing ?? []) as unknown as Made[];
    expect(dressing.length).toBeGreaterThan(16);
    const sconces = () =>
      (lights as { x: number; y: number; radius: number }[]).filter((l) => l.radius === manifest.sheets.tower_wall_back_sconce_x.light.radius);
    let lit = 0;
    for (const [x, y] of [[0, 600], [-2400, 1400], [2400, 1400], [600, 2800], [-600, 3400], [3000, 2000]]) {
      look(x, y);
      const near = new Set(chunks.near({ x: x - 640, y: y - 360, width: 1280, height: 720 }));
      for (const m of [...walls, ...dressing]) expect(shownNow(m)).toBe(near.has(chunkOf(m)));
      for (const l of sconces()) expect(near.has(chunks.indexAt(l))).toBe(true);
      expect(lights.length).toBeLessThanOrEqual(FIXED_LIGHT_CAP);
      lit += sconces().length;
    }
    // some of the floor's wall lights were lit along the way, never all of them at once
    expect(lit).toBeGreaterThan(0);
    expect(walls.filter(shownNow).length).toBeLessThan(walls.length);
  });

  // FS-R82P4 §E R18, R19, R23 (I-R82P4-2): the way out at the fallen top boss, drawn and stepped through with E
  describe("the way out (FS-R82P4 §E)", () => {
    interface WayOutRun {
      bindRunInput(): void;
      wayOut: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
    }
    /** This client's player in room 1, at (4280, 1880); the way out 30 px east of them. */
    const ME = at(4280, 1880);
    const WAY_OUT = { entity_id: "wo-1", position: at(ME.x + 30, ME.y) };
    const inRoom = { current_player: { ...player("me", "Aldric", 0), position: ME } } as Partial<Party>;
    const opened = (over: Partial<GameState> = {}) => ({ ...dungeonState(inRoom), way_out: WAY_OUT, ...over }) as GameState;
    const wayOutStage = (extra: Partial<GameState> = { way_out: WAY_OUT }) => {
      const staged = dungeonStage(inRoom, extra);
      return { ...staged, run: staged.run as unknown as WayOutRun };
    };
    /** What one E sends as interacts, the player standing at `playerPos`. */
    const pressE = (run: WayOutRun, playerPos: { x: number; y: number }) => {
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact).map(([, p]) => (p as { entity_id: string }).entity_id);
      sent.mockRestore();
      return interacts;
    };

    it("should send the way out's interact for E in reach of it alone, the chest's with a chest in reach too, and none out of reach (R19)", () => {
      expect(pressE(wayOutStage().run, ME)).toEqual(["wo-1"]);
      // a chest farther than the way out still takes E: the way out is last in E's order
      const withChest = wayOutStage({ way_out: WAY_OUT, containers: [chestAt("chest-1", at(ME.x - 50, ME.y))] });
      expect(pressE(withChest.run, ME)).toEqual(["chest-1"]);
      expect(pressE(wayOutStage().run, at(ME.x + 30, ME.y + 60))).toEqual([]);
    });

    // R21: said once on absent → present; a first broadcast that already carries it is the baseline
    it("should say the way out's opening once as a hope line, never on a first broadcast that already carries it (R21)", () => {
      const line = { text: "It falls. A way out opens where it lay.", tone: "hope" };
      const linesOf = (run: object) => {
        const { said } = loreOf(run);
        return () => said.mock.calls.map(([l]) => l).filter((l) => l.text === line.text);
      };

      const joined = wayOutStage({});
      const lines = linesOf(joined.run);
      joined.handle(opened());
      joined.handle(opened());
      expect(lines()).toEqual([line]);

      const { run: late } = sceneOnStage();
      const lateLines = linesOf(late);
      const withIt = { ...floorState(1), way_out: WAY_OUT } as GameState;
      late.handleGameStateUpdate(withIt);
      late.handleGameStateUpdate(withIt);
      expect(lateLines()).toEqual([]);
    });
  });

  // FS-5FZ4J §J R51, R52, R54, R56 (I-5FZ4J-10): traps, a secret door and its hidden room, the floor map re-sent
  describe("traps and a secret door (FS-5FZ4J §J)", () => {
    type Region = (typeof dungeonMap.regions)[number];
    interface HiddenRun {
      bindRunInput(): void;
      showNotification(text: string, backing: number): void;
      dungeon: { grid: InstanceType<typeof RegionGrid>; seen: { state(id: number): string }; minimap?: unknown };
      timedOpen?: { label?: Made };
    }
    /** This client's player in room 1, at (4280, 1880). */
    const ME = at(4280, 1880);
    const inRoom = (p = ME) => ({ current_player: { ...player("me", "Aldric", 0), position: p } }) as Partial<Party>;
    /** The hidden room: room 16, and the door the corridor cells next to it (4-adjacent), as the server's barrier. */
    const HIDDEN = 16;
    const cellsOf = (r: Region) => r.cells.flatMap((c) => Array.from({ length: c.w * c.h }, (_, i) => ({ x: c.x + (i % c.w), y: c.y + Math.floor(i / c.w) })));
    const room = dungeonMap.regions.find((r) => r.id === HIDDEN)!;
    const roomCells = new Set(cellsOf(room).map((c) => `${c.x},${c.y}`));
    const doorCells = dungeonMap.regions
      .filter((r) => r.kind === "corridor")
      .flatMap(cellsOf)
      .filter((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => roomCells.has(`${c.x + dx},${c.y + dy}`)));
    const doorKeys = new Set(doorCells.map((c) => `${c.x},${c.y}`));
    /** The floor's map with the door shut: the room left out, the door's cells cut from their corridor (FS-5FZ4J §F R37). */
    const shutMap = {
      ...dungeonMap,
      regions: dungeonMap.regions
        .filter((r) => r.id !== HIDDEN)
        .map((r) => (r.kind !== "corridor" ? r : { ...r, cells: cellsOf(r).filter((c) => !doorKeys.has(`${c.x},${c.y}`)).map((c) => ({ ...c, w: 1, h: 1 })) })),
    };
    const door = (open = false) => ({ entity_id: "door-1", kind: "secret_door", cells: doorCells, open });    const hiddenStage = (party = inRoom()) => {
      const staged = dungeonStage(party, { barriers: [door()] }, { map: shutMap });
      const run = staged.run as unknown as HiddenRun;
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      return { ...staged, run, notified, said: loreOf(run).said };
    };

    it("should send one interact for the secret door E reaches, the Search (R52)", () => {
      const { run } = hiddenStage();
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      // on a corridor cell beside the door's first cell
      const beside = doorCells
        .flatMap((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })))
        .find((c) => run.dungeon.grid.walkable(c.x, c.y))!;
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos: at((beside.x + 0.5) * 80, (beside.y + 0.5) * 80),
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact);
      sent.mockRestore();
      expect(interacts).toEqual([[ActionType.Interact, { entity_id: "door-1" }]]);
    });
    it("should draw the floor again from its map re-sent for the same floor: the room in, the door a doorway, what was explored kept (R56)", () => {
      // the player stands in room 1, then in room 9: room 1 explored
      const elsewhere = inRoom(at(31 * 80 + 40, 33 * 80 + 40));
      const { run, handle } = hiddenStage();
      handle({ ...dungeonState(elsewhere), barriers: [door()] } as GameState);
      expect(run.dungeon.seen.state(1)).toBe("explored");
      const minimap = run.dungeon.minimap;
      const [roomCell] = cellsOf(room);
      expect(run.dungeon.grid.walkable(roomCell.x, roomCell.y)).toBe(false);
      // the door opened: the server sends the map whole again, then the door open
      useGameStore.getState().receiveFloorMap({ ...dungeonMap } as never);
      handle({ ...dungeonState(elsewhere), barriers: [door(true)] } as GameState);
      expect(run.dungeon.grid.walkable(roomCell.x, roomCell.y)).toBe(true);
      expect(doorCells.every((c) => run.dungeon.grid.walkable(c.x, c.y))).toBe(true);
      expect(run.dungeon.minimap).toBeDefined();
      expect(run.dungeon.minimap).not.toBe(minimap);
      expect(run.dungeon.seen.state(1)).toBe("explored");
      expect(run.dungeon.seen.state(9)).toBe("visible");
      expect(run.dungeon.seen.state(HIDDEN)).toBe("unexplored");
    });

    // FS-0CQS4 §G R41 (I-0CQS4-7): the passage, rock from room 2 down to room 1, left out of the map while shut
    it("should Search a detected shut secret shortcut with E, and open its passage as floor from the map re-sent once open", () => {
      const passage = [{ x: 48, y: 17 }, { x: 48, y: 18 }, { x: 48, y: 19 }];
      const shortcut = (open = false) => ({ entity_id: "short-1", kind: "secret_shortcut", cells: passage, open });
      const staged = dungeonStage(inRoom(), { barriers: [shortcut()] });
      const { handle } = staged;
      const run = staged.run as unknown as HiddenRun;
      // E from room 1's floor at the passage's south end
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos: at(48.5 * 80, 20.5 * 80),
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact);
      sent.mockRestore();
      expect(interacts).toEqual([[ActionType.Interact, { entity_id: "short-1" }]]);
      // it opens: the map is re-sent with the passage as its own corridor region (FS-0CQS4 §E R24, R29)
      expect(passage.some((c) => run.dungeon.grid.walkable(c.x, c.y))).toBe(false);
      const corridor = { id: 40, kind: "corridor", cells: [{ x: 48, y: 17, w: 1, h: 3 }] };
      useGameStore.getState().receiveFloorMap({ ...dungeonMap, regions: [...dungeonMap.regions, corridor] } as never);
      handle({ ...dungeonState(inRoom()), barriers: [shortcut(true)] } as GameState);
      expect(passage.every((c) => run.dungeon.grid.walkable(c.x, c.y))).toBe(true);
    });
  });
});

