import { describe, expect, it } from "vitest";
import type { BarrierState, ContainerState, SealPieceState, TrapState } from "@/types/gameState";
import { RUN_MARKS } from "./minimap";
import { markName, minimapMarks, type MarkSource } from "./minimapMarks";

// FS-310T5 §C R16, R17, R21 (I-310T5-6): the floor's found objects, from this broadcast alone

const CELL = 80;
const at = (x: number, y: number) => ({ x, y });
/** A cell's middle, world px. */
const mid = (cx: number, cy: number) => at((cx + 0.5) * CELL, (cy + 0.5) * CELL);

const trap = (over: Partial<TrapState> = {}): TrapState => ({
  entity_id: "t1",
  kind: "spike_plate",
  cell: { x: 3, y: 4 },
  armed: true,
  revealed: false,
  ...over,
});
const piece = (kind: string, over: Partial<SealPieceState> = {}): SealPieceState => ({
  entity_id: `p-${kind}`,
  kind,
  position: at(500, 600),
  cell: { x: 6, y: 7 },
  active: false,
  ...over,
});
const barrier = (kind: string, over: Partial<BarrierState> = {}): BarrierState => ({
  entity_id: `b-${kind}`,
  kind,
  cells: [
    { x: 10, y: 2 },
    { x: 11, y: 2 },
  ],
  open: false,
  ...over,
});
const container = (kind: string, id = kind): ContainerState =>
  ({ container_id: id, entity_id: id, kind, position: at(900, 100), is_open: false, items: [] }) as unknown as ContainerState;

describe("minimapMarks (FS-310T5 §C R16)", () => {
  it("should mark a detected trap at its cell's middle, in the trap family, and nothing for a monster", () => {
    const state = {
      traps: [trap()],
      monsters: [{ entity_id: "m1", position: at(100, 100) }],
    } as unknown as MarkSource;
    expect(minimapMarks(state, CELL)).toEqual([{ kind: "trap", object: "spike_plate", at: mid(3, 4), cells: [{ x: 3, y: 4 }] }]);
  });

  it.each([
    ["lever", "mechanism"],
    ["plate", "mechanism"],
    ["brazier", "mechanism"],
    ["bridge_lever", "mechanism"],
    ["winch", "mechanism"],
    ["mural", "lore"],
    ["shrine", "lore"],
    ["wall_clue", "lore"],
    ["stair_key", "key"],
    ["reliquary_key", "key"],
  ])("should mark a %s lying at its position in the %s family", (kind, family) => {
    expect(minimapMarks({ seal_pieces: [piece(kind)] }, CELL)).toEqual([{ kind: family, object: kind, at: at(500, 600) }]);
  });

  it.each([
    ["gate", "barrier"],
    ["portcullis", "barrier"],
    ["pit", "pit"],
    ["secret_door", "secret-door"],
    ["secret_shortcut", "secret-door"],
  ])("should mark a %s at the middle of its cells, with its cells, in the %s family", (kind, family) => {
    const b = barrier(kind);
    expect(minimapMarks({ barriers: [b] }, CELL)).toEqual([{ kind: family, object: kind, at: at(11 * CELL, 2.5 * CELL), cells: b.cells }]);
  });

  // FS-36KZS §F R34 (I-36KZS-5): a detected shut mystery wall, in the secret-door family; open, its chamber is on the map
  it("should mark a detected shut mystery wall in the secret-door family, named a shifting wall, and none once open", () => {
    const wall = barrier("mystery_wall");
    const marks = minimapMarks({ barriers: [wall] }, CELL);
    expect(marks).toEqual([{ kind: "secret-door", object: "mystery_wall", at: at(11 * CELL, 2.5 * CELL), cells: wall.cells }]);
    expect(markName(marks[0])).toBe("Shifting Wall");
    expect(minimapMarks({ barriers: [barrier("mystery_wall", { open: true })] }, CELL)).toEqual([]);
  });

  it("should mark the fountain, the hallowed altar, the tome lying, the altar, a cage, the cage key lying and a sensed hidden cache", () => {
    const marks = minimapMarks(
      {
        fountain: { entity_id: "f", position: at(1, 2), dry: false },
        hallowed_altar: { entity_id: "h", position: at(3, 4), prayed: false },
        tome: { entity_id: "t", position: at(5, 6) },
        altar: { entity_id: "a", position: at(7, 8), burned: false },
        cages: [{ entity_id: "c", position: at(9, 10), open: false }],
        encounter_keys: [{ entity_id: "k", position: at(11, 12) }],
        containers: [container("hidden_cache")],
      },
      CELL,
    );
    expect(marks).toEqual([
      { kind: "font", object: "fountain", at: at(1, 2) },
      { kind: "font", object: "hallowed_altar", at: at(3, 4) },
      { kind: "lore", object: "tome", at: at(5, 6) },
      { kind: "font", object: "altar", at: at(7, 8) },
      { kind: "barrier", object: "cage", at: at(9, 10) },
      { kind: "key", object: "cage_key", at: at(11, 12) },
      { kind: "cache", object: "hidden_cache", at: at(900, 100) },
    ]);
  });

  // FS-544VP §E R27 (I-544VP-6): marked as the hallowed altar is, with its own name on hover
  it("should mark the Altar of Transferring Light at its position as a font, named on hover", () => {
    const marks = minimapMarks({ transfer_altar: { entity_id: "x", position: at(13, 14) } }, CELL);
    expect(marks).toEqual([{ kind: "font", object: "transfer_altar", at: at(13, 14) }]);
    expect(markName(marks[0])).toBe("Altar of Transferring Light");
  });

  it("should mark no chest (a locked reliquary included), sack, drop pile or container of a kind this client does not know", () => {
    const locked = { ...container("chest", "reliquary"), locked: true };
    const state: MarkSource = { containers: [container("chest"), locked, container("sack"), container("drop_pile"), container("vault")] };
    expect(minimapMarks(state, CELL)).toEqual([]);
  });

  it("should mark no merchant, encounter NPC or other player, whatever the state sends", () => {
    const state = {
      merchant: { entity_id: "m", position: at(1, 1), wares: [] },
      encounter_npcs: [{ entity_id: "n", position: at(2, 2) }],
      other_players: [{ id: "p", position: at(3, 3) }],
    } as unknown as MarkSource;
    expect(minimapMarks(state, CELL)).toEqual([]);
  });

  it("should mark no trap, seal piece or barrier of a kind this client does not know", () => {
    const state: MarkSource = { traps: [trap({ kind: "pendulum" })], seal_pieces: [piece("bell")], barriers: [barrier("moat")] };
    expect(minimapMarks(state, CELL)).toEqual([]);
  });

  it("should mark nothing for a state with none of the floor's objects", () => {
    expect(minimapMarks({}, CELL)).toEqual([]);
  });
});

// R17: told is a revealed trap or barrier, a secret door or shortcut only while it is shut
describe("what the party was told of (FS-310T5 §C R17)", () => {
  it("should tell a revealed trap and a revealed gate, and not an unrevealed one", () => {
    const marks = minimapMarks({ traps: [trap({ revealed: true }), trap({ entity_id: "t2" })], barriers: [barrier("gate", { revealed: true })] }, CELL);
    expect(marks.map((m) => m.told === true)).toEqual([true, false, true]);
  });

  it("should tell a revealed secret door or shortcut while it is shut, and mark neither once open, a passage the floor map draws", () => {
    for (const kind of ["secret_door", "secret_shortcut"]) {
      expect(minimapMarks({ barriers: [barrier(kind, { revealed: true })] }, CELL)[0].told).toBe(true);
      expect(minimapMarks({ barriers: [barrier(kind, { revealed: true, open: true })] }, CELL)).toEqual([]);
      expect(minimapMarks({ barriers: [barrier(kind, { open: true })] }, CELL)).toEqual([]);
    }
    // an open gate is still a gate standing raised
    expect(minimapMarks({ barriers: [barrier("gate", { open: true })] }, CELL)).toHaveLength(1);
  });
});

// R21: no floor memory; the marks are this broadcast's
describe("marks follow the current state (FS-310T5 §C R21)", () => {
  it("should drop a key once it is no longer sent", () => {
    const key = piece("stair_key");
    expect(minimapMarks({ seal_pieces: [key] }, CELL)).toHaveLength(1);
    expect(minimapMarks({ seal_pieces: [] }, CELL)).toEqual([]);
  });

  // Edge State: a block pushed moves its mark once per move, not each tick of its slide
  it("should stand a block at its cell's middle while it slides, and move its mark once its cell moves on", () => {
    const block = piece("block", { cell: { x: 2, y: 3 }, position: at(150, 260) });
    const before = minimapMarks({ seal_pieces: [block] }, CELL);
    expect(before).toEqual([{ kind: "mechanism", object: "block", at: mid(2, 3) }]);
    // mid-slide (or drifting home): its position moves, its cell does not
    for (const x of [170, 190, 230]) expect(minimapMarks({ seal_pieces: [{ ...block, position: at(x, 260) }] }, CELL)).toEqual(before);
    // the push lands: its cell moves on
    expect(minimapMarks({ seal_pieces: [{ ...block, cell: { x: 3, y: 3 }, position: at(200, 260) }] }, CELL)).toEqual([
      { kind: "mechanism", object: "block", at: mid(3, 3) },
    ]);
  });
});

// FS-310T5 §D R25 (I-310T5-7): the name a hovered mark's tip gives, one table
describe("markName (FS-310T5 §D R25)", () => {
  it.each([
    [{ kind: "switch" }, "Escape Switch"],
    [{ kind: "escape-door" }, "Escape Door"],
    [{ kind: "escape-door", object: "way_out" }, "Way Out"],
    [{ kind: "stairs" }, "Stairs Up"],
    // FS-2A6D8 §G R37 (I-2A6D8-4)
    [{ kind: "stairs-down" }, "Stairs Down"],
    [{ kind: "secret-door", object: "secret_door" }, "Secret Door"],
    [{ kind: "secret-door", object: "secret_shortcut" }, "Hidden Passage"],
    [{ kind: "trap", object: "spike_plate" }, "Spike Plate"],
    [{ kind: "trap", object: "dart_wall" }, "Dart Wall"],
    [{ kind: "trap", object: "fire_jet" }, "Fire Jet"],
    [{ kind: "trap", object: "tripwire" }, "Tripwire"],
    [{ kind: "trap", object: "gas_vent" }, "Gas Vent"],
    [{ kind: "barrier", object: "gate" }, "Seal Gate"],
    [{ kind: "pit", object: "pit" }, "Chasm"],
    [{ kind: "barrier", object: "portcullis" }, "Portcullis"],
    [{ kind: "barrier", object: "cage" }, "Captives' Cage"],
    [{ kind: "mechanism", object: "lever" }, "Lever"],
    [{ kind: "mechanism", object: "plate" }, "Pressure Plate"],
    [{ kind: "mechanism", object: "block" }, "Stone Block"],
    [{ kind: "mechanism", object: "brazier" }, "Brazier"],
    [{ kind: "mechanism", object: "bridge_lever" }, "Bridge Lever"],
    [{ kind: "mechanism", object: "winch" }, "Winch"],
    [{ kind: "lore", object: "mural" }, "Mural"],
    [{ kind: "lore", object: "shrine" }, "Shrine"],
    [{ kind: "lore", object: "wall_clue" }, "Scratched Stone"],
    [{ kind: "lore", object: "tome" }, "Tome of Filth"],
    [{ kind: "key", object: "stair_key" }, "Stair Key"],
    [{ kind: "key", object: "reliquary_key" }, "Reliquary Key"],
    [{ kind: "key", object: "cage_key" }, "Cage Key"],
    [{ kind: "cache", object: "hidden_cache" }, "Loose Stone"],
    [{ kind: "font", object: "fountain" }, "Healing Fountain"],
    [{ kind: "font", object: "hallowed_altar" }, "Hallowed Altar"],
    [{ kind: "font", object: "altar" }, "Altar"],
  ] as const)("should name %o %s", (mark, name) => {
    expect(markName(mark)).toBe(name);
  });

  it("should give every trap, seal piece and barrier the marks give a name of its own", () => {
    const marks = minimapMarks(
      {
        traps: ["spike_plate", "dart_wall", "fire_jet", "tripwire", "gas_vent"].map((kind) => trap({ kind })),
        seal_pieces: ["lever", "plate", "block", "brazier", "bridge_lever", "winch", "mural", "shrine", "wall_clue", "stair_key", "reliquary_key"].map((k) => piece(k)),
        barriers: ["gate", "portcullis", "pit", "secret_door", "secret_shortcut"].map((k) => barrier(k)),
      },
      CELL,
    );
    expect(marks.length).toBe(21);
    expect(new Set(marks.map(markName)).size).toBe(21);
  });

  it("should fall back on the family's name for an object this client does not know, never a blank or the wire's kind", () => {
    for (const kind of RUN_MARKS) {
      const name = markName({ kind, object: "a_kind_from_a_newer_server" });
      expect(name).toMatch(/^[A-Z][A-Za-z' ]+$/);
    }
    expect(markName({ kind: "trap", object: "soul_snare" })).toBe("Trap");
    expect(markName({ kind: "font", object: "toString" })).toBe("Font");
  });
});
