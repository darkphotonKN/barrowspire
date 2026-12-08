import { describe, expect, it } from "vitest";
import type { BarrierState, SealPieceState } from "@/types/gameState";
import { BLOCK_SLIDE_SPEED, SealSet, type SealBand, type SealGrid, type WallFace } from "./seal";
import { MysteryWallSet } from "./mysteryWall";
import type { SealLook } from "./sealLooks";
import { INTERACT_RANGE } from "./stairs";

type Point = { x: number; y: number };

/** A stand-in for the scene: each sprite drawn and every call made on it. */
function recording() {
  type Piece = {
    look: SealLook;
    at: Point;
    band: SealBand;
    layer: number;
    calls: string[];
    lit: boolean;
    lightKind?: string;
    destroyed: boolean;
    destroy(): void;
  };
  const made: Piece[] = [];
  const set = new SealSet<Piece>({
    add: (look, at, band, layer) => {
      const piece: Piece = {
        look,
        at,
        band,
        layer,
        calls: [],
        lit: false,
        destroyed: false,
        destroy: () => void (piece.destroyed = true),
      };
      made.push(piece);
      return piece;
    },
    show: (piece, look) => {
      piece.look = look;
      piece.calls.push(`show ${look.sheet}/${look.frame}`);
    },
    stand: (piece, at) => {
      piece.at = at;
      piece.calls.push(`stand ${at.x},${at.y}`);
    },
    glow: (piece, _at, on, kind) => {
      piece.lit = on;
      piece.lightKind = kind;
      piece.calls.push(on ? "light" : "dark");
    },
    decal: (look, at, depthAt) => {
      const piece: Piece = {
        look,
        at,
        band: "standing",
        layer: -1,
        calls: [`decal over ${depthAt.x},${depthAt.y}`],
        lit: false,
        destroyed: false,
        destroy: () => void (piece.destroyed = true),
      };
      made.push(piece);
      return piece;
    },
  });
  const live = () => made.filter((p) => !p.destroyed);
  return { set, made, live };
}

const CELL = 80;
/** A floor of open ground 20 × 20 cells but for the cells named as rock. */
function grid(rock: string[] = []): SealGrid {
  const shut = new Set(rock);
  return { cell: CELL, walkable: (x, y) => x >= 0 && y >= 0 && x < 20 && y < 20 && !shut.has(`${x},${y}`) };
}
const centre = (cx: number, cy: number) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });

const piece = (over: Partial<SealPieceState> & Pick<SealPieceState, "kind">): SealPieceState => ({
  entity_id: `${over.kind}-1`,
  position: centre(2, 2),
  cell: { x: 2, y: 2 },
  active: false,
  ...over,
});
const barrier = (over: Partial<BarrierState> & Pick<BarrierState, "kind" | "cells">): BarrierState => ({
  entity_id: `${over.kind}-1`,
  open: false,
  ...over,
});

describe("SealSet: the pieces (FS-5FZ4J §J R51)", () => {
  it("should turn a piece to the frame its state names, in place, drawn once", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [piece({ kind: "lever", glyph: "crow" }), piece({ kind: "plate", entity_id: "p" })] }, grid());
    set.sync({ seal_pieces: [piece({ kind: "lever", glyph: "crow", active: true }), piece({ kind: "plate", entity_id: "p", active: true })] }, grid());
    expect(made).toHaveLength(3);
    expect(made[0].look).toMatchObject({ sheet: "seal_lever", frame: "down" });
    expect(made[2].look).toMatchObject({ sheet: "pressure_plate", frame: "pressed" });
  });

  it("should light a brazier's flame only while it is lit", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [piece({ kind: "brazier" })] }, grid());
    expect(made[0].lit).toBe(false);
    set.sync({ seal_pieces: [piece({ kind: "brazier", active: true })] }, grid());
    expect(made[0]).toMatchObject({ lit: true, look: { sheet: "seal_brazier", frame: "lit" } });
    set.sync({ seal_pieces: [piece({ kind: "brazier" })] }, grid());
    expect(made[0].lit).toBe(false);
  });

  it("should take away a piece no longer listed, its light first: the stair key taken", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [piece({ kind: "stair_key" }), piece({ kind: "brazier", entity_id: "b", active: true })] }, grid());
    set.sync({ seal_pieces: [] }, grid());
    expect(made.every((p) => p.destroyed)).toBe(true);
    expect(made[1].lit).toBe(false);
  });

  it("should draw nothing for a piece kind it does not know, and not throw", () => {
    const { set, made } = recording();
    expect(() => set.sync({ seal_pieces: [piece({ kind: "statue" })] }, grid())).not.toThrow();
    expect(made).toHaveLength(0);
    expect(set.nearby(centre(2, 2))).toBeNull();
  });

  // FS-0CQS4 §G R42 (I-0CQS4-8): a lore piece of its own kind, and what the reveal key outlines (§F R33)
  it("should draw a wall clue standing, the mural's sprite under its cast at its size, and name it for the reveal key", () => {
    const { set, live } = recording();
    set.sync({ seal_pieces: [piece({ kind: "wall_clue", entity_id: "clue" })] }, grid());
    expect(live()).toMatchObject([{ look: { sheet: "mural", frame: "default", scale: 0.5 }, band: "standing" }]);
    expect(set.drawnFor("clue")).toEqual(live());
  });
});

describe("SealSet: a stone block slides (FS-5FZ4J §C R19, §J R51)", () => {
  const block = (cx: number) => piece({ kind: "block", position: centre(cx, 2), cell: { x: cx, y: 2 } });

  it("should slide a pushed block between cells over the push time rather than snapping", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [block(2)] }, grid());
    set.sync({ seal_pieces: [block(3)] }, grid());
    expect(made[0].at).toEqual(centre(2, 2));
    const pushTimeMs = (CELL / BLOCK_SLIDE_SPEED) * 1000;
    set.step(pushTimeMs / 2);
    expect(made[0].at.x).toBeCloseTo(centre(2, 2).x + CELL / 2);
    expect(made[0].at.y).toBe(centre(2, 2).y);
    set.step(pushTimeMs);
    expect(made[0].at).toEqual(centre(3, 2));
  });

  it("should snap a block that jumps farther than a slide, as a reconnect's would", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [block(2)] }, grid());
    set.sync({ seal_pieces: [block(9)] }, grid());
    expect(made[0].at).toEqual(centre(9, 2));
  });
});

describe("SealSet: the gate, pits and the bridge (FS-5FZ4J §J R51)", () => {
  it("should lay one gate piece centred on each gate cell, gate_x for a gate running along world x", () => {
    const { set, live } = recording();
    set.sync({ barriers: [barrier({ kind: "gate", cells: [{ x: 4, y: 7 }, { x: 5, y: 7 }] })] }, grid());
    expect(live().map(({ look, at, band }) => ({ look, at, band }))).toMatchObject([
      { look: { sheet: "gate_x", frame: "shut" }, at: centre(4, 7), band: "standing" },
      { look: { sheet: "gate_x", frame: "shut" }, at: centre(5, 7), band: "standing" },
    ]);
  });

  it("should read a one-cell gate's run from the corridor's walls beside it", () => {
    const across = recording();
    across.set.sync({ barriers: [barrier({ kind: "gate", cells: [{ x: 4, y: 7 }] })] }, grid(["3,7", "5,7"]));
    expect(across.live()[0].look.sheet).toBe("gate_x");
    const along = recording();
    along.set.sync({ barriers: [barrier({ kind: "gate", cells: [{ x: 4, y: 7 }] })] }, grid(["4,6", "4,8"]));
    expect(along.live()[0].look.sheet).toBe("gate_y");
  });

  it("should paint pit cells, the rock face where floor lies north or west of them", () => {
    const { set, live } = recording();
    // a 2 × 2 chasm at (5..6, 5..6): its north-west cell has floor north and west of it
    const cells = [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 6 }];
    set.sync({ barriers: [barrier({ kind: "pit", cells })] }, grid());
    expect(live().map(({ look }) => look.frame)).toEqual(["nw", "n", "w", "open"]);
  });

  it("should lay a lowered lane's cells as bridge, along the crossing", () => {
    const { set, made } = recording();
    const lane = [{ x: 5, y: 5 }, { x: 5, y: 6 }, { x: 5, y: 7 }];
    const floor = grid();
    set.sync({ barriers: [barrier({ kind: "pit", cells: lane })] }, floor);
    set.sync({ barriers: [barrier({ kind: "pit", cells: lane, open: true })] }, floor);
    expect(made).toHaveLength(3);
    expect(made.map((p) => p.look)).toMatchObject(lane.map(() => ({ sheet: "bridge_cell", frame: "y" })));
  });

  // FS-9TR4A §F R38 (I-9TR4A-6): a challenge vault's portcullis is the gate's look under the iron
  it("should lay a portcullis as the gate's pieces under the iron, standing, and raise it in place when it opens", () => {
    const { set, made } = recording();
    const cells = [{ x: 4, y: 7 }, { x: 5, y: 7 }];
    const floor = grid();
    set.sync({ barriers: [barrier({ kind: "portcullis", cells })] }, floor);
    expect(made.map(({ look, at, band }) => ({ look, at, band }))).toMatchObject(
      cells.map((c) => ({ look: { sheet: "gate_x", frame: "shut", occludes: true }, at: centre(c.x, c.y), band: "standing" })),
    );
    set.sync({ barriers: [barrier({ kind: "portcullis", cells, open: true, closes_in: 19 })] }, floor);
    expect(made).toHaveLength(2);
    expect(made.map((p) => p.look)).toMatchObject(cells.map(() => ({ sheet: "gate_x", frame: "open" })));
  });

  it("should lay the barriers again over a new grid for the same floor (a floor map re-sent)", () => {
    const { set, made, live } = recording();
    const gate = barrier({ kind: "gate", cells: [{ x: 4, y: 7 }] });
    set.sync({ barriers: [gate] }, grid(["3,7", "5,7"]));
    set.sync({ barriers: [gate] }, grid(["4,6", "4,8"]));
    expect(made).toHaveLength(2);
    expect(live().map((p) => p.look.sheet)).toEqual(["gate_y"]);
  });

  it("should name every shut gate's run for the minimap, in cell units, and none once open (R56)", () => {
    const { set } = recording();
    const row = [{ x: 4, y: 7 }, { x: 5, y: 7 }];
    const floor = grid();
    set.sync({ barriers: [barrier({ kind: "gate", cells: row })] }, floor);
    expect(set.shutGates()).toEqual([{ at: centre(4, 7), points: [{ x: 4, y: 7.5 }, { x: 6, y: 7.5 }] }]);
    set.sync({ barriers: [barrier({ kind: "gate", cells: row, open: true })] }, floor);
    expect(set.shutGates()).toEqual([]);
  });
});

describe("SealSet: E targets (FS-5FZ4J §J R52)", () => {
  it.each(["lever", "winch"] as const)("should reach a %s in range", (kind) => {
    const { set } = recording();
    set.sync({ seal_pieces: [piece({ kind })] }, grid());
    const at = centre(2, 2);
    expect(set.nearby({ x: at.x + INTERACT_RANGE - 1, y: at.y })).toEqual({ kind, entityId: `${kind}-1` });
    expect(set.nearby({ x: at.x + INTERACT_RANGE + 1, y: at.y })).toBeNull();
  });

  it("should not reach a lever once it is down: there is nothing left to do at it", () => {
    const { set } = recording();
    set.sync({ seal_pieces: [piece({ kind: "lever", active: true })] }, grid());
    expect(set.nearby(centre(2, 2))).toBeNull();
  });

  // FS-9TR4A R22, R23 (I-9TR4A-6): a pull while the window runs restarts it
  it("should still reach the winch while its portcullis stands open", () => {
    const { set } = recording();
    set.sync({ seal_pieces: [piece({ kind: "winch", active: true })] }, grid());
    expect(set.nearby(centre(2, 2))).toEqual({ kind: "winch", entityId: "winch-1" });
  });

  // a portcullis is reached as the gate is: its reply is the server's (FS-9TR4A R40, I-9TR4A-6)
  it("should reach a shut gate from beside any of its cells, and not once it is open", () => {
    const { set } = recording();
    const cells = [{ x: 4, y: 7 }, { x: 5, y: 7 }];
    const floor = grid();
    set.sync({ barriers: [barrier({ kind: "gate", cells })] }, floor);
    // south of the gate's east cell, a little short of reach from its edge
    const below = { x: centre(5, 7).x, y: 8 * CELL + INTERACT_RANGE - 1 };
    expect(set.nearby(below)).toEqual({ kind: "gate", entityId: "gate-1" });
    expect(set.nearby({ x: below.x, y: 8 * CELL + INTERACT_RANGE + 1 })).toBeNull();
    set.sync({ barriers: [barrier({ kind: "gate", cells, open: true })] }, floor);
    expect(set.nearby(below)).toBeNull();
  });

  it("should destroy everything on clear and draw anew after, and touch nothing on forget", () => {
    const { set, made } = recording();
    set.sync({ seal_pieces: [piece({ kind: "mural" })], barriers: [barrier({ kind: "gate", cells: [{ x: 4, y: 7 }] })] }, grid());
    set.clear();
    expect(made.every((p) => p.destroyed)).toBe(true);
    set.sync({ seal_pieces: [piece({ kind: "mural" })] }, grid());
    expect(made).toHaveLength(3);
    set.forget();
    expect(made[2].destroyed).toBe(false);
    expect(set.placed()).toEqual([]);
  });
});

describe("SealSet: a detected secret door (FS-5FZ4J §J R51, R52)", () => {
  // the door's cell (6, 3) is rock while it is shut: a corridor runs north to south through it, so its
  // wall plan shows a back piece on its north edge and a cut-away piece on its south edge, two tiles each
  const door = (open = false) => barrier({ kind: "secret_door", cells: [{ x: 6, y: 3 }], open });
  const floor = grid(["6,3"]);
  const faces: WallFace[] = [
    { at: { x: 500, y: 245 }, depthAt: { x: 480, y: 240 }, axis: "x", height: "back" },
    { at: { x: 540, y: 245 }, depthAt: { x: 520, y: 240 }, axis: "x", height: "back" },
    { at: { x: 500, y: 315 }, depthAt: { x: 500, y: 320 }, axis: "x", height: "front" },
    { at: { x: 540, y: 315 }, depthAt: { x: 540, y: 320 }, axis: "x", height: "front" },
    // a wall piece of another cell: no cracks
    { at: { x: 100, y: 100 }, depthAt: { x: 100, y: 100 }, axis: "y", height: "back" },
  ];

  it("should lay its cracks over every wall piece of its face, by the piece's height and axis", () => {
    const { set, live } = recording();
    set.sync({ barriers: [door()] }, floor, faces);
    expect(live().map((p) => [p.look.sheet, p.look.frame, p.at.x, p.at.y])).toEqual([
      ["secret_cracks", "x", 500, 245],
      ["secret_cracks", "x", 540, 245],
      ["secret_cracks", "front_x", 500, 315],
      ["secret_cracks", "front_x", 540, 315],
    ]);
  });

  it("should take its cracks away once it opens: the floor map re-sent draws it as a doorway", () => {
    const { set, live } = recording();
    set.sync({ barriers: [door()] }, floor, faces);
    set.sync({ barriers: [door(true)] }, floor, faces);
    expect(live()).toHaveLength(0);
  });

  it("should be the Search target while shut and in reach, measured to its cells, and none once open (R52)", () => {
    const { set } = recording();
    set.sync({ barriers: [door()] }, floor, faces);
    const below = { x: centre(6, 3).x, y: 4 * CELL + INTERACT_RANGE - 1 };
    expect(set.nearby(below)).toEqual({ kind: "secret_door", entityId: "secret_door-1" });
    expect(set.nearby({ x: below.x, y: 4 * CELL + INTERACT_RANGE + 1 })).toBeNull();
    set.sync({ barriers: [door(true)] }, floor, faces);
    expect(set.nearby(below)).toBeNull();
  });

  // FS-4EC7Z §G R35 (I-4EC7Z-6): the Cutthroats' tip revealed it; the minimap marks it while it is shut
  it("should name a revealed shut door for the minimap, at its cell", () => {
    const { set } = recording();
    set.sync({ barriers: [door()] }, floor, faces);
    expect(set.revealedDoors()).toEqual([]);
    set.sync({ barriers: [{ ...door(), revealed: true }] }, floor, faces);
    expect(set.revealedDoors()).toEqual([{ at: centre(6, 3) }]);
    set.sync({ barriers: [{ ...door(true), revealed: true }] }, floor, faces);
    expect(set.revealedDoors()).toEqual([]);
  });
});

describe("SealSet: a detected secret shortcut (FS-0CQS4 §G R41)", () => {
  // the passage (5, 8) to (7, 8) is rock while it is shut, one cell wide between two rooms west and east:
  // its wall plan shows a piece at the west end facing one room and one at the east end facing the other
  const passage = [{ x: 5, y: 8 }, { x: 6, y: 8 }, { x: 7, y: 8 }];
  const shortcut = (open = false) => barrier({ kind: "secret_shortcut", cells: passage, open });
  const floor = grid(["5,8", "6,8", "7,8"]);
  const faces: WallFace[] = [
    { at: { x: 405, y: 660 }, depthAt: { x: 400, y: 660 }, axis: "y", height: "back" },
    { at: { x: 635, y: 660 }, depthAt: { x: 640, y: 660 }, axis: "y", height: "front" },
    // a wall piece of the rock beside it: no cracks
    { at: { x: 405, y: 580 }, depthAt: { x: 400, y: 580 }, axis: "y", height: "back" },
  ];

  it("should lay the secret door's cracks over the wall pieces in its cells while shut, and none once open", () => {
    const { set, live } = recording();
    set.sync({ barriers: [shortcut()] }, floor, faces);
    expect(live().map((p) => [p.look.sheet, p.look.frame, p.at.x, p.at.y])).toEqual([
      ["secret_cracks", "y", 405, 660],
      ["secret_cracks", "front_y", 635, 660],
    ]);
    set.sync({ barriers: [shortcut(true)] }, floor, faces);
    expect(live()).toHaveLength(0);
  });
});

describe("SealSet: a detected mystery wall (FS-36KZS §F)", () => {
  // the wall row (6, 3) to (7, 3) is rock while it is shut, the chamber north of it left out of the map:
  // the host room's floor runs south of it, so each of its cells shows a front piece on its south edge
  const row = [{ x: 6, y: 3 }, { x: 7, y: 3 }];
  const wall = (open = false) => barrier({ kind: "mystery_wall", cells: row, open });
  const floor = grid(["6,3", "7,3"]);
  const faces: WallFace[] = [
    { at: { x: 500, y: 315 }, depthAt: { x: 500, y: 320 }, axis: "x", height: "front" },
    { at: { x: 580, y: 315 }, depthAt: { x: 580, y: 320 }, axis: "x", height: "front" },
    // a wall piece of the room's wall beyond the row: no seam
    { at: { x: 660, y: 315 }, depthAt: { x: 660, y: 320 }, axis: "x", height: "front" },
  ];

  // FS-36KZS §F R37 (I-36KZS-6): its own look draws it, never the secret door's cracks
  /** A seal set handed the mystery walls' look, over a stage that records each section it lays and each shift it is told of. */
  function withLook() {
    type Copy = { at: Point; destroyed: boolean; destroy(): void };
    const sections: Copy[] = [];
    const painter = { clear() {}, lineStyle() {}, lineBetween() {}, fillStyle() {}, fillRect() {}, setVisible() {}, destroy() {} };
    const look = new MysteryWallSet<Copy>(
      {
        section: (face) => {
          const copy: Copy = { at: face.at, destroyed: false, destroy: () => void (copy.destroyed = true) };
          sections.push(copy);
          return copy;
        },
        sink: () => {},
        overlay: () => painter,
        shown: () => true,
      },
      { reducedMotion: true },
    );
    const decals: Copy[] = [];
    const stage = { add: () => ({ at: { x: 0, y: 0 }, destroyed: false, destroy() {} }), show() {}, stand() {}, glow() {} };
    const set = new SealSet<Copy>(
      {
        ...stage,
        decal: (_l, at) => {
          const copy: Copy = { at, destroyed: false, destroy: () => void (copy.destroyed = true) };
          decals.push(copy);
          return copy;
        },
      },
      look,
    );
    return { set, look, sections, decals, live: () => sections.filter((c) => !c.destroyed) };
  }

  it("should hand its row's wall pieces to its own look, name its section for the open bar, and draw nothing once open", () => {
    const { set, look, live, decals } = withLook();
    set.sync({ barriers: [wall()] }, floor, faces);
    expect(decals).toHaveLength(0);
    expect(look.look("mystery_wall-1")).toBe("seam");
    expect(live().map((p) => p.at)).toEqual([faces[0].at, faces[1].at]);
    expect(set.drawnFor("mystery_wall-1")).toEqual(live());
    expect(set.placed().map(({ pos }) => pos)).toEqual([faces[0].at, faces[1].at]);
    set.sync({ barriers: [wall(true)] }, floor, faces);
    expect(live()).toHaveLength(0);
    expect(set.drawnFor("mystery_wall-1")).toEqual([]);
  });

  it("should tell its look the player's own shift on it, and nothing for a search or another wall", () => {
    const { set, look } = withLook();
    const shift = { entity_id: "mystery_wall-1", target_kind: "shift", elapsed: 1, duration: 5 };
    set.sync({ barriers: [wall()], current_player: { timed_open: shift } }, floor, faces);
    expect(look.look("mystery_wall-1")).toBe("worked");
    set.sync({ barriers: [wall()], current_player: { timed_open: { ...shift, target_kind: "search" } } }, floor, faces);
    expect(look.look("mystery_wall-1")).toBe("seam");
    set.sync({ barriers: [wall()], current_player: null }, floor, faces);
    expect(look.look("mystery_wall-1")).toBe("seam");
  });

  it("should be the E target while shut and in reach from the room, and none once open", () => {
    const { set } = recording();
    set.sync({ barriers: [wall()] }, floor, faces);
    const inRoom = { x: centre(7, 4).x, y: 4 * CELL + INTERACT_RANGE - 1 };
    expect(set.nearby(inRoom)).toEqual({ kind: "mystery_wall", entityId: "mystery_wall-1" });
    set.sync({ barriers: [wall(true)] }, floor, faces);
    expect(set.nearby(inRoom)).toBeNull();
  });
});
