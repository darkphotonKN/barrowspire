import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorldUi } from "@/ui/uiBridge";
import { resetHeldForTests } from "@/audio/sfxSetting";
import {
  socketManager,
  Made,
  palette,
  ActionType,
  useGameStore,
  NO_UI,
  loreOf,
  GameState,
  at,
  player,
  Party,
  dungeonState,
  dungeonStage,
  chestAt,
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

  // FS-5FZ4J §J R51–R53, R56 (I-5FZ4J-9): a sealed floor's pieces, gate and pits, E at them, and its lines
  describe("a sealed floor (FS-5FZ4J §J)", () => {
    interface SealedRun {
      checkBuildingStatus(): void;
      showNotification(text: string, backing: number): void;
      bindRunInput(): void;
      seal: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
      ui: { hud(message: unknown): void };
    }
    /** This client's player in room 1, at (4280, 1880). */
    const ME = at(4280, 1880);
    const inRoom = { current_player: { ...player("me", "Aldric", 0), position: ME } } as Partial<Party>;
    const lever = (active = false) => ({ entity_id: "lever-1", kind: "lever", position: ME, cell: { x: 53, y: 23 }, glyph: "crow", active });
    /** A mural far off, by the stairs, in a region the party has not seen. */
    const mural = { entity_id: "mural-1", kind: "mural", position: at(1000, 1200), cell: { x: 12, y: 15 }, active: false };
    const gate = { entity_id: "gate-1", kind: "gate", cells: [{ x: 30, y: 37 }], open: false };
    const sealOf = (over: Partial<NonNullable<GameState["seal"]>> = {}) => ({ kind: "lever_order", stage: 1, stages: 1, broken: false, ...over });
    const sealed = (over: Partial<GameState> = {}): Partial<GameState> => ({
      seal: sealOf(),
      seal_pieces: [lever(), mural],
      barriers: [gate],
      ...over,
    });
    const sealedStage = () => {
      const staged = dungeonStage(inRoom, sealed());
      const run = staged.run as unknown as SealedRun;
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      const lore = loreOf(run);
      const next = (over: Partial<GameState> = {}) => staged.handle({ ...dungeonState(inRoom), ...sealed(over) });
      return { ...staged, run, notified, ...lore, next };
    };

    it("should send one interact for the lever E reaches", () => {
      const { run } = sealedStage();
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos: ME,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact);
      sent.mockRestore();
      expect(interacts).toEqual([[ActionType.Interact, { entity_id: "lever-1" }]]);
    });

    // the review's fix round 1: E reaches the nearest of a seal piece, a respite and a chest
    it("should send the interact for the nearest in reach of a seal piece, the hallowed altar and a chest", () => {
      const pressAt = (playerPos: { x: number; y: number }) => {
        const staged = dungeonStage(inRoom, sealed({ containers: [chestAt("chest-1", at(ME.x + 50, ME.y))], hallowed_altar: { entity_id: "altar-1", position: at(ME.x, ME.y + 50), prayed: false } }));
        const run = staged.run as unknown as SealedRun;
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
      // the lever stands where ME is, the chest 50 px east, the altar 50 px south
      expect(pressAt(at(ME.x + 40, ME.y))).toEqual(["chest-1"]);
      expect(pressAt(at(ME.x, ME.y + 40))).toEqual(["altar-1"]);
      expect(pressAt(at(ME.x + 5, ME.y + 5))).toEqual(["lever-1"]);
    });

    // the review's fix round 1: floor 1's seal was never said; a lore line since FS-310T5 §A R1 (I-310T5-3)
    it("should name the floor's seal on an arrival's first broadcast as a lore line, and nothing on a return's (R53)", () => {
      const said = (arrival: boolean) => {
        let lines: unknown[] = [];
        let notices: unknown[] = [];
        dungeonStage(inRoom, sealed({ seal: sealOf({ kind: "weighted_plates" }) }), {
          arrival,
          spy: (run) => {
            notices = vi.spyOn(run as SealedRun, "showNotification").mockImplementation(() => {}).mock.calls;
            lines = loreOf(run as object).said.mock.calls;
          },
        });
        return { lines: lines.map((c) => (c as unknown[])[0]), notices };
      };
      expect(said(true)).toEqual({ lines: [{ text: "The stairs are sealed: Weighted Plates.", tone: "lore" }], notices: [] });
      expect(said(false)).toEqual({ lines: [], notices: [] });
    });
  });

  // FS-5FZ4J §J R51–R55 (I-5FZ4J-11): the healing fountain, the hallowed altar and Pray, and the Blessing
  describe("the respites and the Blessing (FS-5FZ4J §J)", () => {
    interface RespiteRun {
      bindRunInput(): void;
      checkBuildingStatus(): void;
      showNotification(text: string, backing: number): void;
      respites: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
      dungeon: { lights: { all: readonly { kind: string; light: { at?: { x: number; y: number } } }[] } };
      timedOpen?: { label?: Made };
      ui: { hud(message: unknown): void };
    }
    /** This client's player in room 1, at (4280, 1880). */
    const ME = at(4280, 1880);
    const mine = (over: Record<string, unknown> = {}) =>
      ({ current_player: { ...player("me", "Aldric", 0), position: ME, ...over } }) as Partial<Party>;
    /** The altar where the player stands; the fountain far off past the stairs, in a region not yet seen. */
    const altar = (prayed = false) => ({ entity_id: "altar-1", position: ME, prayed });
    const fountain = (dry = false) => ({ entity_id: "fountain-1", position: at(440, 1400), dry });
    const respiteStage = (party = mine(), extra: Partial<GameState> = {}) => {
      const staged = dungeonStage(party, { fountain: fountain(), hallowed_altar: altar(), ...extra });
      const run = staged.run as unknown as RespiteRun;
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      const said = loreOf(run).said;
      const next = (over: Partial<GameState> = {}, me = mine()) =>
        staged.handle({ ...dungeonState(me), fountain: fountain(), hallowed_altar: altar(), ...over } as GameState);
      return { ...staged, run, notified, said, next };
    };
    const pressE = (run: RespiteRun, playerPos: { x: number; y: number }) => {
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact);
      sent.mockRestore();
      return interacts;
    };

    it("should send one interact for the dormant altar E reaches, the Pray (R52)", () => {
      const { run } = respiteStage();
      expect(pressE(run, ME)).toEqual([[ActionType.Interact, { entity_id: "altar-1" }]]);
    });

    it("should make neither the fountain nor a prayed altar an E target (R52)", () => {
      const { run, next } = respiteStage();
      next({ hallowed_altar: altar(true) });
      expect(pressE(run, ME)).toEqual([]);
      expect(pressE(run, at(440, 1400))).toEqual([]);
    });

    it("should say the Blessing once, a hope lore line, when blessed turns true, and nothing on a first broadcast that finds it so (R53)", () => {
      const first = respiteStage(mine({ blessed: true }));
      first.next({}, mine({ blessed: true }));
      expect(first.said).not.toHaveBeenCalled();
      const { notified, said, next } = respiteStage();
      next({ hallowed_altar: altar(true) }, mine({ blessed: true }));
      next({ hallowed_altar: altar(true) }, mine({ blessed: true }));
      expect(said.mock.calls).toEqual([[{ text: "The altar's grace settles on you.", tone: "hope" }]]);
      expect(notified).not.toHaveBeenCalled();
    });
  });

  // FS-544VP §E R28–R31 (I-544VP-7): E opens the pick, Send offers the find, the offering's bar and its lines
  describe("the Altar of Transferring Light's pick and offering (FS-544VP §E R28–R31)", () => {
    interface PickRun {
      bindRunInput(): void;
      worldSide(): import("@/ui/uiBridge").WorldSide;
      timedOpen?: { label?: Made };
      ui: WorldUi;
      endRun(): void;
    }
    type Told = import("@/ui/offering").PickMessage;
    /** This client's player in room 1, at (4280, 1880), the altar beside them. */
    const ME = at(4280, 1880);
    /** A sword brought in, then two finds: a Runed ring and an axe. */
    const bag = [
      { item_id: "d-sword", entity_id: "sword-1", name: "Iron Sword", quantity: 1, attack_power: 9 },
      { item_id: "d-ring", entity_id: "ring-1", name: "Bone Ring", quantity: 1, item_type: "ring", rarity: "runed", unsafe: true },
      { item_id: "d-axe", entity_id: "axe-1", name: "Notched Axe", quantity: 1, weapon_type: "axe", attack_power: 7, unsafe: true },
    ];
    const mine = (over: Record<string, unknown> = {}) =>
      ({ current_player: { ...player("me", "Aldric", 0), position: ME, inventory: bag, ...over } }) as Partial<Party>;
    const transfer = { entity_id: "transfer-1", position: at(ME.x + 20, ME.y) };
    const pickStage = (party = mine()) => {
      const staged = dungeonStage(party, { transfer_altar: transfer });
      const run = staged.run as unknown as PickRun;
      const told: Told[] = [];
      run.ui = { ...NO_UI, pick: (message) => void told.push(message) };
      const { said } = loreOf(run);
      const next = (me = mine(), over: Partial<GameState> = { transfer_altar: transfer }) => staged.handle({ ...dungeonState(me), ...over } as GameState);
      const answer = (request: import("@/ui/uiBridge").UiRequest) => run.worldSide().answer(request);
      return { ...staged, run, told, said, next, answer };
    };
    const pressE = (run: PickRun, playerPos = ME) => {
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const calls = [...sent.mock.calls];
      sent.mockRestore();
      return calls;
    };
    const sending = () => vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
    const shownRows = (told: Told[]) => {
      const last = told.at(-1);
      return last?.kind === "show" ? last.pick.rows.map((r) => r.item) : null;
    };

    it("should open the pick on E, listing exactly the bag's unsafe items in bag order, and send nothing (R28, R29)", () => {
      const { run, told } = pickStage();
      expect(pressE(run)).toEqual([]);
      expect(told.map((m) => m.kind)).toEqual(["show"]);
      expect(shownRows(told)).toEqual(["ring-1", "axe-1"]);
    });

    it.each([
      ["already sent", { sent_home: true }, "The light has carried something of yours already."],
      ["holding no find", { inventory: [bag[0]] }, "The light carries only what this barrow gave you."],
    ])("should say why and open nothing, sending nothing, for a player %s (R28, R31)", (_, over, text) => {
      const { run, told, said } = pickStage(mine(over));
      expect(pressE(run)).toEqual([]);
      expect(told).toEqual([]);
      expect(said.mock.calls).toEqual([[{ text, tone: "lore" }]]);
    });

    it("should send one interact naming the altar and the item on Send, and close (R29)", () => {
      const { run, told, answer } = pickStage();
      pressE(run);
      const sent = sending();
      answer({ kind: "send", item: "axe-1" });
      answer({ kind: "send", item: "ring-1" });
      expect(sent.mock.calls).toEqual([[ActionType.Interact, { entity_id: "transfer-1", item_id: "axe-1" }]]);
      expect(told.map((m) => m.kind)).toEqual(["show", "close"]);
    });

    it("should close, sending nothing, on its × or Esc, as the menu opens, and as the player walks out of reach (R29)", () => {
      const closed = pickStage();
      pressE(closed.run);
      const sent = sending();
      closed.answer({ kind: "close", window: "pick" });
      expect(closed.told.map((m) => m.kind)).toEqual(["show", "close"]);
      const menu = pickStage();
      pressE(menu.run);
      menu.run.worldSide().heardUi?.({ menuOpen: true }, { menuOpen: false });
      expect(menu.told.at(-1)!.kind).toBe("close");
      const walked = pickStage();
      pressE(walked.run);
      walked.next();
      expect(walked.told.at(-1)!.kind).toBe("show");
      Object.assign(walked.run, { playerPos: at(ME.x + 300, ME.y) });
      walked.next();
      expect(walked.told.at(-1)!.kind).toBe("close");
      expect(sent).not.toHaveBeenCalled();
    });

    it("should close the pick, sending nothing, at the run's end (R29)", () => {
      const { run, told } = pickStage();
      pressE(run);
      const sent = sending();
      run.endRun();
      expect(told.map((m) => m.kind)).toEqual(["show", "close"]);
      expect(sent).not.toHaveBeenCalled();
    });
  });

  // FS-9JV5K §F R21–R24 (I-9JV5K-5): the wandering merchant, his wares panel, buying and drinking
  describe("the wandering merchant and his wares (FS-9JV5K §F)", () => {
    interface MerchantRun {
      bindRunInput(): void;
      checkBuildingStatus(): void;
      showNotification(text: string, backing: number): void;
      worldSide(): import("@/ui/uiBridge").WorldSide;
      merchant: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
      dungeon: { lights: { all: readonly { kind: string }[] } };
      ui: WorldUi;
      shimmers?: { playGranted: ReturnType<typeof vi.fn> };
      waresAnswered(reply: unknown): void;
      itemUsed(reply: unknown): void;
      endRun(): void;
    }
    /** This client's player in room 1, at (4280, 1880). */
    const ME = at(4280, 1880);
    const mine = (over: Record<string, unknown> = {}) =>
      ({ current_player: { ...player("me", "Aldric", 0), position: ME, ...over } }) as Partial<Party>;
    const wares = (antidotes = 3) => [
      { ware: "greater_health_potion", price: 60, left: 3, item: { name: "Greater Heal Potion", item_type: "consumable", healing_amount: 30 } },
      { ware: "antidote", price: 40, left: antidotes, item: { name: "Antidote", item_type: "consumable" } },
    ];
    /** He stands beside the player; or far off past the stairs, in a region not yet seen. */
    const merchant = (where = at(ME.x + 30, ME.y), antidotes = 3) => ({ entity_id: "merchant-1", position: where, wares: wares(antidotes) });
    const merchantStage = (extra: Partial<GameState> = { merchant: merchant() }) => {
      const staged = dungeonStage(mine(), extra);
      const run = staged.run as unknown as MerchantRun;
      const told: { kind: string; wares?: { rows: { action: string; left: string }[]; line?: string } }[] = [];
      run.ui = { ...NO_UI, wares: (message) => void told.push(message as (typeof told)[number]) };
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      const next = (over: Partial<GameState> = { merchant: merchant() }, me = mine()) => staged.handle({ ...dungeonState(me), ...over } as GameState);
      const answer = (request: import("@/ui/uiBridge").UiRequest) => run.worldSide().answer(request);
      return { ...staged, run, told, notified, next, answer };
    };
    const pressE = (run: MerchantRun, playerPos: { x: number; y: number }) => {
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const calls = [...sent.mock.calls];
      sent.mockRestore();
      return calls;
    };
    const sending = () => vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});

    it("should open his wares panel on E in reach, sending nothing to the server (R21, R22)", () => {
      const { run, told } = merchantStage();
      expect(pressE(run, ME)).toEqual([]);
      expect(told.map((m) => m.kind)).toEqual(["show"]);
      expect(told[0].wares!.rows.map((r) => r.left)).toEqual(["3 left", "3 left"]);
    });

    it("should not open it out of reach, nor for a player out of the delve", () => {
      const far = merchantStage({ merchant: merchant(at(ME.x + 200, ME.y)) });
      pressE(far.run, ME);
      expect(far.told).toEqual([]);
      const dead = dungeonStage(mine({ current_health: 0 }), { merchant: merchant() });
      const told: unknown[] = [];
      (dead.run as unknown as MerchantRun).ui = { ...NO_UI, wares: (m) => void told.push(m) };
      pressE(dead.run as unknown as MerchantRun, ME);
      expect(told).toEqual([]);
    });

    it("should follow his stock while open, and close, sending nothing, as the player walks out of reach", () => {
      const { run, told, next } = merchantStage();
      pressE(run, ME);
      next({ merchant: merchant(undefined, 0) });
      expect(told.at(-1)!.wares!.rows[1].left).toBe("Sold out");
      const sent = sending();
      Object.assign(run, { playerPos: at(ME.x + 300, ME.y) });
      next();
      expect(told.at(-1)!.kind).toBe("close");
      expect(sent).not.toHaveBeenCalled();
    });

    it("should send one buy for the open panel's merchant and show Paying… until the reply (R23)", () => {
      const { run, told, answer } = merchantStage();
      pressE(run, ME);
      const sent = sending();
      answer({ kind: "buy", ware: "antidote" });
      answer({ kind: "buy", ware: "greater_health_potion" });
      expect(sent.mock.calls).toEqual([[ActionType.Buy, { merchant_id: "merchant-1", ware: "antidote" }]]);
      expect(told.at(-1)!.wares!.rows.map((r) => r.action)).toEqual(["Buy", "Paying…"]);
    });

    it("should say Bought: on a success and have the purse read again (R23)", () => {
      const { run, told, notified, answer } = merchantStage();
      pressE(run, ME);
      sending();
      answer({ kind: "buy", ware: "antidote" });
      run.waresAnswered({ success: true, ware: "antidote" });
      expect(notified.mock.calls).toEqual([["Bought: Antidote.", palette.safe]]);
      expect(told.map((m) => m.kind)).toContain("answered");
      expect(told.at(-1)!.wares!.rows.map((r) => r.action)).toEqual(["Buy", "Buy"]);
    });

    it("should show a refusal's line on the open panel, in plain words (R23)", () => {
      const { run, told, notified, answer } = merchantStage();
      pressE(run, ME);
      sending();
      answer({ kind: "buy", ware: "antidote" });
      run.waresAnswered({ success: false, reason: "not_enough_gold", message: "not enough gold" });
      expect(told.at(-1)!.wares!.line).toBe("Not enough gold.");
      expect(notified).not.toHaveBeenCalled();
    });

    it("should send use_item for the gear's Drink (R24)", () => {
      const { answer } = merchantStage();
      const sent = sending();
      answer({ kind: "drink", item: "antidote-1" });
      expect(sent.mock.calls).toEqual([[ActionType.UseItem, { item_entity_id: "antidote-1" }]]);
    });

    it("should send one use_item for Drink pressed twice, and again once the state drops it or a refusal answers (R24)", () => {
      const { run, answer, next } = merchantStage();
      const antidote = { entity_id: "antidote-1", item_id: "a", name: "Antidote", quantity: 1, item_type: "consumable" };
      next(undefined, mine({ inventory: [antidote] }));
      const sent = sending();
      answer({ kind: "drink", item: "antidote-1" });
      next(undefined, mine({ inventory: [antidote] }));
      answer({ kind: "drink", item: "antidote-1" });
      expect(sent).toHaveBeenCalledTimes(1);
      run.itemUsed({ success: false, reason: "not_poisoned" });
      answer({ kind: "drink", item: "antidote-1" });
      expect(sent).toHaveBeenCalledTimes(2);
      next(undefined, mine({ inventory: [] }));
      answer({ kind: "drink", item: "antidote-2" });
      expect(sent).toHaveBeenCalledTimes(3);
    });

    // FS-9JV5K §Change: The Restoring Draught D6 (I-9JV5K-7)
    const draught = { entity_id: "draught-1", item_id: "d", name: "Restoring Draught", quantity: 1, item_type: "consumable" };
    const mage = { kind: "mana", current: 40, max: 150, ability_cost: 30 };

    it("should say You are already full. on resource_full, the draught kept and drinkable again (D4, D6)", () => {
      const { run, answer, next, notified } = merchantStage();
      next(undefined, mine({ inventory: [draught], resource: mage }));
      const sent = sending();
      answer({ kind: "drink", item: "draught-1" });
      run.itemUsed({ success: false, reason: "resource_full", message: "your resource is already full" });
      expect(notified.mock.calls).toEqual([["You are already full.", palette.damageBright]]);
      answer({ kind: "drink", item: "draught-1" });
      expect(sent).toHaveBeenCalledTimes(2);
    });
  });

  // FS-4EC7Z §G R29–R35 (I-4EC7Z-6): the encounters, the cage, hostile humans, the contract and the revealed door
  describe("the dungeon encounters (FS-4EC7Z §G)", () => {
    interface EncounterRun {
      bindRunInput(): void;
      checkBuildingStatus(): void;
      showNotification(text: string, backing: number): void;
      stepEncounters(time: number): void;
      encounters: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
      cages: { placed(): { sprite: Made; pos: { x: number; y: number } }[] };
      ui: WorldUi;
      dungeon: { minimap?: { show(...args: unknown[]): void } };
      time: { now: number };
    }
    const ME = at(4280, 1880);
    const mine = (over: Record<string, unknown> = {}) =>
      ({ current_player: { ...player("me", "Aldric", 0), position: ME, ...over } }) as Partial<Party>;
    const npc = (over: Record<string, unknown> = {}) => ({
      entity_id: "npc-1",
      kind: "pilgrim",
      look: "pilgrim_b",
      position: at(ME.x + 30, ME.y),
      facing: { x: 0, y: 1 },
      health: 40,
      max_health: 40,
      stance: "peaceful",
      action: "cower",
      ...over,
    });
    const encounterStage = (extra: Partial<GameState> = { encounter_npcs: [npc()] } as Partial<GameState>, opts: { without?: string } = {}) => {
      const staged = dungeonStage(mine(), extra, opts);
      const run = staged.run as unknown as EncounterRun;
      const notified = vi.spyOn(run, "showNotification").mockImplementation(() => {});
      const said = loreOf(run).said;
      const next = (over: Record<string, unknown> = {}, me = mine()) => staged.handle({ ...dungeonState(me), ...over } as GameState);
      return { ...staged, run, notified, said, next };
    };
    const pressE = (run: EncounterRun, playerPos: { x: number; y: number }) => {
      const sent = vi.spyOn(socketManager, "sendMessage").mockImplementation(() => {});
      const keyHandlers: Record<string, () => void> = {};
      Object.assign(run, {
        input: { setDefaultCursor: vi.fn(), keyboard: { on: (event: string, fn: () => void) => (keyHandlers[event] = fn) }, on: vi.fn() },
        playerPos,
      });
      run.bindRunInput();
      keyHandlers["keydown-E"]();
      const interacts = sent.mock.calls.filter(([a]) => a === ActionType.Interact);
      sent.mockRestore();
      return interacts;
    };    const texts = (made: Made[], words: string) => made.filter((m) => m.kind === "text" && !m.destroyed && (m.args[2] === words || m.last.setText?.[0] === words));

    it("should keep the cutthroats' turn line where they stood once they become monsters (R30, amended)", () => {
      const cut = (over: Record<string, unknown> = {}) => npc({ kind: "cutthroat", look: "cutthroat_a", action: "idle", ...over });
      const { run, stage, next } = encounterStage({ encounter_npcs: [cut()] } as Partial<GameState>);
      run.time.now = 500;
      next({ encounter_npcs: [cut({ line: "cutthroat_turn", line_at: 4 })] });
      const placed = vi.spyOn((run as unknown as { encounterBodies: { place(...a: unknown[]): void } }).encounterBodies, "place");
      run.stepEncounters(516);
      const [line] = texts(stage.made, "Bad luck for you.");
      const where = placed.mock.calls.at(-1)![1];
      next({
        monsters: [{ entity_id: "m-1", archetype: "cutthroat", look: "cutthroat_a", name: "Cutthroat", level: 4, elite: false, boss: false, position: at(ME.x + 30, ME.y), facing: { x: 0, y: 1 }, action: "idle", current_health: 50, max_health: 50 }],
      });
      run.stepEncounters(1500);
      expect(line.destroyed).toBe(false);
      expect(placed.mock.calls.at(-1)![1]).toBe(where);
    });

    it("should draw the cage shut and its key where it lies; E takes the key, then opens the cage (R31)", () => {
      const cage = (open = false) => ({ entity_id: "cage-1", position: at(ME.x + 200, ME.y), open });
      const key = { entity_id: "key-1", position: at(ME.x + 20, ME.y) };
      const { run, next } = encounterStage({ cages: [cage()], encounter_keys: [key] } as Partial<GameState>);
      expect(pressE(run, ME)).toEqual([[ActionType.Interact, { entity_id: "key-1" }]]);
      next({ cages: [cage()], cage_key_carried: true });
      expect(pressE(run, at(ME.x + 160, ME.y))).toEqual([[ActionType.Interact, { entity_id: "cage-1" }]]);
    });

    it("should hand the UI scene the contract's heading while active, and say its end, once (R34)", () => {
      const { run, notified, next } = encounterStage({}, {});
      const hud = vi.spyOn(run.ui, "hud");
      next({}, mine({ contract: { state: "active", heading: "east" } }));
      next({}, mine({ contract: { state: "active", heading: "east" } }));
      next({}, mine({ contract: { state: "active", heading: "north" } }));
      next({}, mine({ contract: { state: "settled" }, contract_settled: true }));
      const lines = hud.mock.calls.map(([m]) => m as { kind: string; line?: unknown; marks?: unknown });
      expect(lines.filter((m) => m.kind === "contract").map((m) => m.line)).toEqual([
        "Mark: last seen to the east",
        "Mark: last seen to the north",
        null,
      ]);
      expect(lines.filter((m) => m.kind === "statusMarks").at(-1)?.marks).toEqual(["contract_settled"]);
      expect(notified.mock.calls).toEqual([["Contract Settled.", palette.safe]]);
    });

    it("should say Contract lost. when it is lost, and nothing of a contract a first broadcast finds settled (R34)", () => {
      const a = encounterStage({}, {});
      a.next({}, mine({ contract: { state: "active", heading: "east" } }));
      a.next({}, mine({ contract: { state: "lost" } }));
      expect(a.notified.mock.calls).toEqual([["Contract lost.", palette.damageBright]]);
      const b = dungeonStage(mine({ contract: { state: "settled" } }));
      const told = vi.spyOn(b.run as unknown as EncounterRun, "showNotification").mockImplementation(() => {});
      b.handle({ ...dungeonState(mine({ contract: { state: "settled" } })) } as GameState);
      expect(told).not.toHaveBeenCalled();
    });

    it("should take the encounters down with their floor", () => {
      const { run } = encounterStage({ encounter_npcs: [npc()], cages: [{ entity_id: "cage-1", position: ME, open: true }] } as Partial<GameState>);
      (run as unknown as { leaveFloor(): void }).leaveFloor();
      expect(run.encounters.placed()).toEqual([]);
    });
  });
});

