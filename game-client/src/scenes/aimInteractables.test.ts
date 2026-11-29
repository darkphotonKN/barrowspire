import { describe, expect, it } from "vitest";
import type { BarrierState, CageState, ContainerState, DoorState, EncounterNPCState, SealPieceState, TrapState } from "@/types/gameState";
import { AimCandidates, aimInteractables } from "./aimInteractables";

// FS-X2CMM §H R41, §J R50, R52 (I-X2CMM-15): the run's interactables an interactable page may name, each
// with what it is, where it is drawn (world px) and the id the cast sends. Which a page takes is the
// page's own (`PAGE_COPY[page].targets`); this only names them.

const CELL = 80;

const piece = (entity_id: string, kind: string, active = false): SealPieceState => ({
  entity_id,
  kind,
  position: { x: 400, y: 240 },
  cell: { x: 5, y: 3 },
  active,
});

const container = (entity_id: string, kind: ContainerState["kind"], is_open = false): ContainerState => ({
  container_id: `c-${entity_id}`,
  entity_id,
  kind,
  position: { x: 100, y: 200 },
  is_open,
  items: [],
});

const trap = (entity_id: string, armed = true): TrapState => ({
  entity_id,
  kind: "spike_plate",
  cell: { x: 2, y: 7 },
  armed,
  revealed: false,
});

const door: DoorState = { entity_id: "door", position: { x: 300, y: 500 }, width: 80, height: 16, is_open: false };

describe("aimInteractables (FS-X2CMM R41)", () => {
  it("should name an up lever and an up bridge lever as levers, and a stone block as a stone block", () => {
    const named = aimInteractables(
      { seal_pieces: [piece("l", "lever"), piece("b", "bridge_lever"), piece("s", "block")], containers: [], doors: [] },
      CELL,
    );
    expect(named).toEqual([
      { id: "l", at: { x: 400, y: 240 }, kind: "lever" },
      { id: "b", at: { x: 400, y: 240 }, kind: "lever" },
      { id: "s", at: { x: 400, y: 240 }, kind: "stone_block" },
    ]);
  });

  it("should name no lever already down, no plate, brazier, stair key, mural or shrine", () => {
    const pieces = [
      piece("down", "lever", true),
      piece("lowered", "bridge_lever", true),
      ...["plate", "brazier", "stair_key", "mural", "shrine", "unknown"].map((k) => piece(k, k)),
    ];
    expect(aimInteractables({ seal_pieces: pieces, containers: [], doors: [] }, CELL)).toEqual([]);
  });

  it("should name a shut chest or sack, never an open one or a drop pile", () => {
    const named = aimInteractables(
      {
        containers: [container("chest", "chest"), container("sack", "sack"), container("open", "chest", true), container("pile", "drop_pile", true)],
        doors: [],
      },
      CELL,
    );
    expect(named.map((b) => [b.id, b.kind])).toEqual([
      ["chest", "chest"],
      ["sack", "chest"],
    ]);
  });

  // FS-9TR4A §F R39 (I-9TR4A-5): a locked reliquary is Pick the Lock's, never Far Hand's chest
  it("should name a shut locked chest as a locked chest and never as a chest, and an unlocked or open one as before", () => {
    const named = aimInteractables(
      {
        containers: [
          { ...container("reliquary", "chest"), locked: true },
          { ...container("unlocked", "chest"), locked: false },
          { ...container("opened", "chest", true), locked: true },
        ],
        doors: [],
      },
      CELL,
    );
    expect(named).toEqual([
      { id: "reliquary", at: { x: 100, y: 200 }, kind: "locked_chest" },
      { id: "unlocked", at: { x: 100, y: 200 }, kind: "chest" },
    ]);
  });

  // I-X2CMM-27: a container's kind is read through placedKind, as everywhere on the client
  it("should name a shut container of a kind this client does not know as a chest, never a shut drop pile", () => {
    const unknown = { ...container("new", "chest"), kind: "reliquary" } as unknown as ContainerState;
    const named = aimInteractables({ containers: [unknown, container("pile", "drop_pile")], doors: [] }, CELL);
    expect(named.map((b) => [b.id, b.kind])).toEqual([["new", "chest"]]);
  });

  // I-0CQS4-6: Far Hand works a detected hidden cache as it works a sack (FS-0CQS4 §C R11, §G R40)
  it("should name a shut hidden cache as a chest, never an opened one", () => {
    const named = aimInteractables(
      { containers: [container("cache", "hidden_cache"), container("looted", "hidden_cache", true)], doors: [] },
      CELL,
    );
    expect(named.map((b) => [b.id, b.kind])).toEqual([["cache", "chest"]]);
  });

  it("should name a door at its doorway's middle, as the server measures its reach", () => {
    expect(aimInteractables({ containers: [], doors: [door] }, CELL)).toEqual([{ id: "door", at: { x: 340, y: 508 }, kind: "door" }]);
  });

  // I-X2CMM-19: Pick the Lock's cage (FS-X2CMM §J R55; FS-4EC7Z §F R23)
  it("should name a shut cage as a cage, never an open one", () => {
    const cage = (entity_id: string, open: boolean): CageState => ({ entity_id, position: { x: 640, y: 320 }, open });
    const named = aimInteractables({ containers: [], doors: [], cages: [cage("shut", false), cage("open", true)] }, CELL);
    expect(named).toEqual([{ id: "shut", at: { x: 640, y: 320 }, kind: "cage" }]);
  });

  // I-X2CMM-20: Strike a Deal's willing group, named by any of its NPCs (FS-X2CMM §J R56; FS-4EC7Z §D R15, §F R22)
  it("should name a living peaceful Cutthroat as a willing one, never a hired or dead one, a captive or a pilgrim", () => {
    const npc = (entity_id: string, kind: string, stance: string, action = "idle"): EncounterNPCState => ({
      entity_id,
      kind,
      look: "a",
      position: { x: 720, y: 400 },
      facing: { x: 0, y: 1 },
      health: 50,
      max_health: 50,
      stance,
      action,
    });
    const npcs = [
      npc("willing", "cutthroat", "peaceful"),
      npc("hired", "cutthroat", "ally"),
      npc("dead", "cutthroat", "peaceful", "dead"),
      npc("caged", "captive", "caged"),
      npc("pilgrim", "pilgrim", "peaceful"),
    ];
    const named = aimInteractables({ containers: [], doors: [], encounter_npcs: npcs }, CELL);
    expect(named).toEqual([{ id: "willing", at: { x: 720, y: 400 }, kind: "willing_cutthroat" }]);
  });

  it("should name a detected trap still armed at its cell's centre, never one waiting to re-arm", () => {
    const named = aimInteractables({ containers: [], doors: [], traps: [trap("armed"), trap("waiting", false)] }, CELL);
    expect(named).toEqual([{ id: "armed", at: { x: 2.5 * CELL, y: 7.5 * CELL }, kind: "trap" }]);
  });

  // FS-9TR4A §C R24, §E R33 (I-9TR4A-6): Heave lifts a shut portcullis, or one open on a winch window, for good;
  // one lifted for good is spent. Never the gate, a secret door or a pit
  it("should name a shut portcullis and one open on a window at the middle of their cells, never one lifted for good, the gate, a secret door or a pit", () => {
    const cells = [{ x: 4, y: 7 }, { x: 5, y: 7 }];
    const barrier = (entity_id: string, kind: string, open = false): BarrierState => ({ entity_id, kind, cells, open });
    const barriers = [
      barrier("shut", "portcullis"),
      { ...barrier("window", "portcullis", true), closes_in: 9 },
      barrier("lifted", "portcullis", true),
      barrier("gate", "gate"),
      barrier("door", "secret_door"),
      barrier("pit", "pit"),
    ];
    const middle = { x: 5 * CELL, y: 7.5 * CELL };
    expect(aimInteractables({ containers: [], doors: [], barriers }, CELL)).toEqual([
      { id: "shut", at: middle, kind: "portcullis" },
      { id: "window", at: middle, kind: "portcullis" },
    ]);
  });
});

// I-X2CMM-27: the aim asks every frame a page is armed; the list is named once per state
describe("AimCandidates", () => {
  const state = () => ({ containers: [container("chest", "chest")], doors: [door] });

  it("should not rebuild the list on a frame with the same state and cell", () => {
    const candidates = new AimCandidates();
    const s = state();
    const first = candidates.of(s, CELL);
    expect(first).toEqual(aimInteractables(s, CELL));
    expect(candidates.of(s, CELL)).toBe(first);
  });

  it("should name the list afresh for a new state or a new cell", () => {
    const candidates = new AimCandidates();
    const s = state();
    const first = candidates.of(s, CELL);
    const next = { ...s, doors: [] };
    expect(candidates.of(next, CELL)).not.toBe(first);
    expect(candidates.of(next, CELL)).toEqual([{ id: "chest", at: { x: 100, y: 200 }, kind: "chest" }]);
    expect(candidates.of(next, CELL * 2)).not.toBe(candidates.of(next, CELL));
  });

  it("should name none without a state", () => {
    expect(new AimCandidates().of(undefined, CELL)).toEqual([]);
  });
});
