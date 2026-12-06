import { describe, expect, it } from "vitest";
import { RegionGrid } from "@/render/world/dungeon";
import { Exploration } from "@/render/world/exploration";
import type { ContainerState, FloorRegion, SealPieceState } from "@/types/gameState";
import { inView, revealTargets, type RevealState } from "./revealTargets";

// FS-0CQS4 §F R33 (I-0CQS4-5): what the reveal key outlines, each while the state says it can still be
// worked: one pure list over the game state, every kind with its id, kind and drawn place.

const CELL = 80;
const at = (x: number, y: number) => ({ x, y });

const piece = (entity_id: string, kind: string, active = false): SealPieceState => ({
  entity_id,
  kind,
  position: at(400, 240),
  cell: { x: 5, y: 3 },
  active,
});

const container = (entity_id: string, kind: string, is_open = false, items = 0): ContainerState => ({
  container_id: `c-${entity_id}`,
  entity_id,
  kind: kind as ContainerState["kind"],
  position: at(100, 200),
  is_open,
  items: Array.from({ length: items }, (_, i) => ({ item_id: `i${i}`, entity_id: `e${i}`, name: "Bone", quantity: 1 })),
});

const ids = (state: RevealState) => revealTargets(state, CELL).map((t) => t.id);

describe("revealTargets (FS-0CQS4 §F R33)", () => {
  it("should list a shut chest and the way out, never an open empty sack or a lever down", () => {
    const targets = revealTargets(
      {
        containers: [container("chest", "chest"), container("sack", "sack", true)],
        seal_pieces: [piece("lever", "lever", true)],
        way_out: { entity_id: "out", position: at(900, 700) },
      },
      CELL,
    );
    expect(targets).toEqual([
      { id: "chest", kind: "container", at: at(100, 200) },
      { id: "out", kind: "way_out", at: at(900, 700) },
    ]);
  });

  // FS-T60CR §B R8: currency left in it is loot to take, as an item is
  it("should list an open pile or coffer that holds only currency", () => {
    const pile = { ...container("pile", "drop_pile", true), currency: { gold: 9 } };
    const hollow = { ...container("hollow", "hidden_cache", true), currency: { gem: "fulgurite" as const } };
    expect(ids({ containers: [pile, hollow] })).toEqual(["pile", "hollow"]);
  });

  it("should list every kind E can work, in the state it can still be worked", () => {
    const state: RevealState = {
      containers: [container("chest", "chest"), container("pile", "drop_pile", true, 1), container("cache", "hidden_cache")],
      doors: [{ entity_id: "door", position: at(300, 500), width: 80, height: 16, is_open: true }],
      switches: [{ entity_id: "switch", position: at(1, 1), switch_id: 1, is_activated: false }],
      escape_doors: [{ entity_id: "exit", position: at(2, 2), is_open: false, is_locked: true }],
      stairs: [{ entity_id: "stairs", position: at(3, 3) }],
      barriers: [
        { entity_id: "gate", kind: "gate", cells: [{ x: 1, y: 2 }, { x: 2, y: 2 }], open: false },
        { entity_id: "secret", kind: "secret_door", cells: [{ x: 4, y: 0 }], open: false },
        { entity_id: "shortcut", kind: "secret_shortcut", cells: [{ x: 6, y: 0 }], open: false },
      ],
      seal_pieces: [
        piece("lever", "lever"),
        piece("bridge", "bridge_lever"),
        piece("brazier", "brazier"),
        piece("key", "stair_key"),
        piece("mural", "mural"),
        piece("shrine", "shrine"),
        piece("clue", "wall_clue"),
        piece("reliquary", "reliquary_key"),
        piece("winch", "winch"),
        // a winch pulled while its window runs restarts the window (FS-9TR4A R22)
        piece("held", "winch", true),
      ],
      tome: { entity_id: "tome", position: at(4, 4) },
      altar: { entity_id: "altar", position: at(5, 5), burned: false },
      hallowed_altar: { entity_id: "hallowed", position: at(6, 6), prayed: false },
      merchant: { entity_id: "merchant", position: at(7, 7), wares: [] },
      encounter_npcs: [
        { entity_id: "pilgrim", kind: "pilgrim", look: "p", position: at(8, 8), facing: at(0, 1), health: 5, max_health: 5, stance: "peaceful", action: "idle" },
      ],
      cages: [{ entity_id: "cage", position: at(9, 9), open: false }],
      encounter_keys: [{ entity_id: "cage_key", position: at(10, 10) }],
      book_effects: [{ id: "draught", kind: "draught", x: 11, y: 11, remaining: 30 }],
      way_out: { entity_id: "out", position: at(12, 12) },
    };
    const targets = revealTargets(state, CELL);
    expect(targets.map((t) => [t.id, t.kind])).toEqual([
      ["chest", "container"],
      ["pile", "container"],
      ["cache", "container"],
      ["door", "door"],
      ["switch", "switch"],
      ["exit", "escape_door"],
      ["stairs", "stairs"],
      ["gate", "barrier"],
      ["secret", "barrier"],
      ["shortcut", "barrier"],
      ["lever", "seal_piece"],
      ["bridge", "seal_piece"],
      ["brazier", "seal_piece"],
      ["key", "seal_piece"],
      ["mural", "seal_piece"],
      ["shrine", "seal_piece"],
      ["clue", "seal_piece"],
      ["reliquary", "seal_piece"],
      ["winch", "seal_piece"],
      ["held", "seal_piece"],
      ["tome", "tome"],
      ["altar", "altar"],
      ["hallowed", "hallowed_altar"],
      ["merchant", "merchant"],
      ["pilgrim", "encounter_npc"],
      ["cage", "cage"],
      ["cage_key", "cage_key"],
      ["draught", "draught"],
      ["out", "way_out"],
    ]);
    // a door at its doorway's middle; a barrier at its first cell's centre, outlined round its cells
    expect(targets.find((t) => t.id === "door")?.at).toEqual(at(340, 508));
    expect(targets.find((t) => t.id === "gate")).toEqual({ id: "gate", kind: "barrier", at: at(120, 200), cells: [{ x: 1, y: 2 }, { x: 2, y: 2 }] });
  });

  it("should leave out plates, blocks, traps, the fountain, open empty containers, levers down, open secret doors and shortcuts and what is spent", () => {
    const state: RevealState & Record<string, unknown> = {
      containers: [container("empty", "chest", true)],
      seal_pieces: [piece("plate", "plate"), piece("block", "block"), piece("down", "lever", true), piece("lowered", "bridge_lever", true), piece("lit", "brazier", true)],
      barriers: [
        { entity_id: "open", kind: "secret_door", cells: [{ x: 4, y: 0 }], open: true },
        { entity_id: "passage", kind: "secret_shortcut", cells: [{ x: 6, y: 0 }], open: true },
        { entity_id: "raised", kind: "gate", cells: [{ x: 1, y: 2 }], open: true },
        { entity_id: "pit", kind: "pit", cells: [{ x: 3, y: 3 }], open: false },
      ],
      traps: [{ entity_id: "trap", kind: "spike_plate", cell: { x: 1, y: 1 }, armed: true, revealed: false }],
      fountain: { entity_id: "fountain", position: at(1, 1), dry: false },
      altar: { entity_id: "burned", position: at(5, 5), burned: true },
      hallowed_altar: { entity_id: "prayed", position: at(6, 6), prayed: true },
      encounter_npcs: [
        { entity_id: "dead", kind: "pilgrim", look: "p", position: at(8, 8), facing: at(0, 1), health: 0, max_health: 5, stance: "peaceful", action: "dead" },
        { entity_id: "caged", kind: "captive", look: "c", position: at(8, 8), facing: at(0, 1), health: 5, max_health: 5, stance: "caged", action: "cower" },
        { entity_id: "ally", kind: "cutthroat", look: "c", position: at(8, 8), facing: at(0, 1), health: 5, max_health: 5, stance: "ally", action: "idle" },
      ],
      cages: [{ entity_id: "opened", position: at(9, 9), open: true }],
      book_effects: [{ id: "light", kind: "witchlight", x: 1, y: 1, remaining: 10 }],
    };
    expect(ids(state)).toEqual([]);
  });

  // FS-36KZS §F R34 (I-36KZS-5): a detected shut mystery wall is outlined round its cells with no new rule; open, it is spent
  it("should outline a detected shut mystery wall round its cells, and leave out an open one", () => {
    const wall = (open: boolean) => ({ entity_id: "wall", kind: "mystery_wall", cells: [{ x: 7, y: 4 }, { x: 8, y: 4 }], open });
    expect(revealTargets({ barriers: [wall(false)] }, CELL)).toEqual([
      { id: "wall", kind: "barrier", at: at(600, 360), cells: [{ x: 7, y: 4 }, { x: 8, y: 4 }] },
    ]);
    expect(ids({ barriers: [wall(true)] })).toEqual([]);
  });

  // R33: a switch thrown is spent, and a portcullis is raised by its winch, never by E (FS-9TR4A R25)
  it("should leave out a switch thrown and a shut portcullis", () => {
    expect(
      ids({
        switches: [{ entity_id: "thrown", position: at(1, 1), switch_id: 1, is_activated: true }],
        barriers: [{ entity_id: "portcullis", kind: "portcullis", cells: [{ x: 1, y: 2 }], open: false }],
      }),
    ).toEqual([]);
  });

  // R33: what takes E and is not spent is outlined, even while E would be answered with a refusal line
  describe("should outline what takes E while the server would refuse it", () => {
    const sealed = { seal: { kind: "lever_order", stage: 1, stages: 1, broken: false } } as const;
    it("the escape door, locked", () => {
      expect(ids({ escape_doors: [{ entity_id: "locked", position: at(2, 2), is_open: false, is_locked: true }] })).toEqual(["locked"]);
    });
    it("the stairs, while a seal holds them (`stairs_sealed`)", () => {
      expect(ids({ ...sealed, stairs: [{ entity_id: "sealed", position: at(3, 3) }] } as RevealState)).toEqual(["sealed"]);
    });
    it("the shut gate, with the Hidden Key not carried (`gate_sealed`)", () => {
      const seal = { kind: "hidden_key", stage: 1, stages: 1, broken: false, key_carried: false };
      expect(ids({ seal, barriers: [{ entity_id: "gate", kind: "gate", cells: [{ x: 2, y: 2 }], open: false }] } as RevealState)).toEqual(["gate"]);
    });
    it("the altar, with no tome carried (its lore line)", () => {
      expect(ids({ tome_carried: false, altar: { entity_id: "altar", position: at(5, 5), burned: false } } as RevealState)).toEqual(["altar"]);
    });
    it("a shut cage, with no key carried (`cage_locked`)", () => {
      expect(ids({ cage_key_carried: false, cages: [{ entity_id: "cage", position: at(9, 9), open: false }] } as RevealState)).toEqual(["cage"]);
    });
    // FS-544VP §E R28 (I-544VP-7): never spent; with the sending spent, E says `already_sent`
    it("the Altar of Transferring Light, the player's sending spent or not", () => {
      const transfer_altar = { entity_id: "transfer", position: at(6, 6) };
      expect(revealTargets({ transfer_altar }, CELL)).toEqual([{ id: "transfer", kind: "transfer_altar", at: at(6, 6) }]);
    });
  });

  // FS-2A6D8 §D R22, §G R37 (I-2A6D8-4): stairs whichever way they go
  it("should outline the stairs down as stairs, beside the stairs up", () => {
    const state: RevealState = {
      stairs: [{ entity_id: "up", position: at(3, 3) }],
      stairs_down: [{ entity_id: "down", position: at(7, 7) }],
    };
    expect(revealTargets(state, CELL).map((t) => [t.id, t.kind])).toEqual([
      ["up", "stairs"],
      ["down", "stairs"],
    ]);
  });

  it("should list today's interactables from a server that sends none of the new kinds", () => {
    expect(ids({ containers: [container("chest", "chest")], stairs: [{ entity_id: "stairs", position: at(3, 3) }] })).toEqual(["chest", "stairs"]);
    expect(ids({})).toEqual([]);
  });
});

// FS-0CQS4 §F R34: in view is on the camera and, on a floor with regions, in a visible region
describe("inView (FS-0CQS4 §F R34)", () => {
  const region = (kind: FloorRegion["kind"]) => (id: number, x: number, y: number, w: number, h: number): FloorRegion => ({ id, kind, cells: [{ x, y, w, h }] });
  const room = region("room");
  const corridor = region("corridor");
  const mid = (cx: number, cy: number) => at((cx + 0.5) * CELL, (cy + 0.5) * CELL);
  const shut = (entity_id: string, kind: string, cells: { x: number; y: number }[]) => ({ entity_id, kind, cells, open: false });

  /**
   * A dungeon floor as its map is sent: room A (1) over cells 1–4 × 1–4, a corridor (2) over 5–8 × 2–3
   * running east to a hidden room over 10–13 × 1–4, room B (3) over 1–4 × 6–9 and room C (4) over
   * 1–4 × 13–16. Cut out of the regions, as a shut one's cells are (FS-5FZ4J §F R37, FS-0CQS4 §E R29):
   * the hidden room, the secret door over the corridor's last cells (9, 2–3), a one-cell secret
   * shortcut (2, 5) between A and B and a three-cell one (2, 10–12) between B and C.
   */
  const grid = new RegionGrid({
    width: 15 * CELL,
    height: 18 * CELL,
    cell_size: CELL,
    regions: [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 4, 2), room(3, 1, 6, 4, 4), room(4, 1, 13, 4, 4)],
  });
  const targets = revealTargets(
    {
      // the chest in room A
      containers: [{ ...container("chest", "chest"), position: mid(2, 2) }],
      barriers: [
        shut("door", "secret_door", [{ x: 9, y: 2 }, { x: 9, y: 3 }]),
        shut("short", "secret_shortcut", [{ x: 2, y: 5 }]),
        shut("long", "secret_shortcut", [{ x: 2, y: 10 }, { x: 2, y: 11 }, { x: 2, y: 12 }]),
      ],
    },
    CELL,
  );
  /** The party's exploration with a member standing at each of `cells`. */
  const exploredFrom = (...cells: [number, number][]) => {
    const seen = new Exploration(grid);
    seen.see(cells.map(([cx, cy]) => mid(cx, cy)));
    return seen;
  };
  const shown = (seen: Exploration, onCamera: (p: { x: number; y: number }) => boolean = () => true) =>
    inView(targets, { onCamera, regions: { grid, visible: (r) => seen.state(r) === "visible" } }, CELL).map((t) => t.id);

  it("should keep what is on the camera on a floor without regions", () => {
    const onCamera = (p: { x: number; y: number }) => p.y < 6 * CELL;
    expect(inView(targets, { onCamera }, CELL).map((t) => t.id)).toEqual(["chest", "door", "short"]);
  });

  it("should judge a thing by its region's state, and leave out one in an explored or unexplored region", () => {
    // the party at the corridor's mouth: room A and the corridor are visible, B and C are not
    expect(shown(exploredFrom([5, 2]))).toEqual(["chest", "door", "short"]);
    expect(shown(exploredFrom([2, 15]))).toEqual(["long"]);
  });

  it("should judge a cut-out barrier by the regions of the walkable cells it borders, either side", () => {
    // the party in room B only: the shortcut up to A borders B too, as the long one down to C does
    expect(shown(exploredFrom([2, 8]))).toEqual(["short", "long"]);
  });

  it("should keep a barrier any of whose cells is on the camera, its regions read off the whole barrier", () => {
    // only the long shortcut's middle cell on the camera, and it borders rock alone: its ends border B and C
    const middle = (p: { x: number; y: number }) => p.x === mid(2, 11).x && p.y === mid(2, 11).y;
    expect(shown(exploredFrom([2, 8]), middle)).toEqual(["long"]);
    expect(shown(exploredFrom([5, 2]), middle)).toEqual([]);
  });
});
