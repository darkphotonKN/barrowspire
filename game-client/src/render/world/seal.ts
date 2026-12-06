/**
 * A sealed floor's seal pieces and barriers on the canvas (FS-5FZ4J §J R51, R52, R56): every
 * listed piece drawn from its baked sheet at its server position, every gate, pit and portcullis
 * cell at its cell's centre, each in the frame its state names. A challenge room's winch and
 * portcullis wear the lever's and the gate's looks under their casts (FS-9TR4A §F R38). The broadcast is the whole truth: a piece no
 * longer listed (a stair key or a reliquary key taken) goes. A stone block slides between cells
 * over the push time rather than snapping. A piece or barrier kind this client does not know draws
 * nothing.
 *
 * The looks are `sealLooks.ts`'s; this set only places them. It drives the scene's objects through
 * {@link SealStage}, the narrow slice of Phaser it needs, so it is tested without a canvas, as
 * `StairsSet` and `SummoningSet` are. A detected secret door (also a barrier) draws its cracks as
 * a decal over each wall piece of its face while it is shut, and is the Search target; open, it
 * draws nothing here: the floor map re-sent with its cells walkable draws the doorway (R56). A
 * detected secret shortcut is drawn and searched as one, its passage the map's once open (FS-0CQS4
 * §G R41). A detected mystery wall is the target of a shift, and is drawn over its wall row's
 * pieces by its own look (`mysteryWall.ts`, handed the row's pieces and the player's own shift): a
 * seam, then dust and cracks while it is worked, sinking once open, its chamber the map's (FS-36KZS
 * §F R35, R37).
 */

import { BASE_MOVE_SPEED, BLOCK_PUSH_SPEED_SHARE } from "@/data/pace";
import type { Point } from "@/render/iso/projection";
import type { FixedLightKind } from "./floorLights";
import {
  knownBarrier,
  knownSealPiece,
  type BarrierState,
  type CellState,
  type SealPieceKind,
  type SealPieceState,
  type TimedOpenState,
} from "@/types/gameState";
import { portcullisLook } from "./challengeLooks";
import type { MysteryWallSet, MysteryWallWorked } from "./mysteryWall";
import { bridgeLook, cracksLook, gateLook, glowsWhileActive, pieceLooks, pitLook, type CellAxis, type SealLook } from "./sealLooks";
import { INTERACT_RANGE } from "./stairs";
import type { WallPiece } from "./walls";

/**
 * World px a second a block slides at: the server's push speed, a player's paced walk at its push
 * share (`DefaultSpeed` × `BlockPushSpeedShare`, FS-5FZ4J §C R19), read from the pace golden
 * (FS-TAGWA R10), so a slide of one cell takes the push time at any pace.
 */
export const BLOCK_SLIDE_SPEED = BASE_MOVE_SPEED * BLOCK_PUSH_SPEED_SHARE;

/**
 * The ground band's depth for a pit, a bridge and a plate: over the floor's ground (`GROUND_DEPTH`,
 * -1), under the mist (-0.5) and the trails' beds (0), and under every body standing in the world band.
 */
export const SEAL_GROUND_DEPTH = -0.75;

/**
 * Farther than this, world px, a block's move is a jump (a reconnect's first sight), not a slide:
 * two of the server's 80 px cells. A push moves a block one cell.
 */
const SLIDE_MAX = 160;

/** The floor's cell grid as the set reads it: its cell size, and which cells are ground. */
export interface SealGrid {
  readonly cell: number;
  walkable(cx: number, cy: number): boolean;
}

/**
 * A wall piece of the floor as drawn: where it stands, what it sorts by, its axis and height. What a
 * secret door's cracks are laid over, from the floor's wall plan (`dungeonWalls`).
 */
export type WallFace = Pick<WallPiece, "at" | "depthAt" | "axis" | "height">;

/** Where a sprite sorts: on the ground under every body (a pit, a bridge, a plate), or standing among them. */
export type SealBand = "ground" | "standing";

/** A seal brazier's flame among the floor's fixed lights: a brazier, as the dressing's are (FS-8RBQY §C.6). */
const PIECE_LIGHT: FixedLightKind = "brazier";

/** What the set asks of the scene. `layer` stacks a piece's parts at one spot (a lever's glyph over it). */
export interface SealStage<S extends { destroy(): void }> {
  add(look: SealLook, at: Point, band: SealBand, layer: number): S;
  show(sprite: S, look: SealLook): void;
  stand(sprite: S, at: Point, layer: number): void;
  /**
   * Light or put out the flame a piece's sheet declares, as one of the floor's fixed lights of
   * `kind`: the seal's brazier while it is lit, the hallowed altar's candles while it is dormant.
   */
  glow(sprite: S, at: Point, on: boolean, kind: FixedLightKind): void;
  /** A decal over a wall piece at its own spot, sorted just over it by `depthAt`: a secret door's cracks. */
  decal(look: SealLook, at: Point, depthAt: Point): S;
}

/**
 * A barrier cut into the floor's walls, drawn over its wall pieces and worked with E while shut: a
 * secret door, a shortcut's passage (FS-0CQS4 §E R28), searched; or a mystery wall over a chamber's
 * wall row, shifted (FS-36KZS §F R35).
 */
type WallBarrierKind = "secret_door" | "secret_shortcut" | "mystery_wall";

/** A barrier drawn cell by cell over the grid: the gate, a pit, and a challenge vault's portcullis (FS-9TR4A §F R38). */
type CellBarrierKind = "gate" | "pit" | "portcullis";

/**
 * What E reaches here (R52): a piece to work, the shut gate or a shut portcullis (FS-9TR4A R40), or a
 * detected shut secret door or shortcut to Search, or mystery wall to shift (FS-36KZS §F R35).
 */
export type SealTarget = { kind: SealPieceKind | "gate" | "portcullis" | WallBarrierKind; entityId: string };

/** A shut gate as the minimap strokes it (R56): a cell of it, and its run through its cells' middle, in cell units. */
export interface GateStroke {
  at: Point;
  points: Point[];
}

interface DrawnPiece<S> {
  kind: SealPieceKind;
  sprites: S[];
  looks: SealLook[];
  /** Where it is drawn now; a sliding block's is on its way to `goal`. */
  pos: Point;
  goal: Point;
  active: boolean;
}

interface DrawnCell<S> {
  sprite: S;
  pos: Point;
  look: SealLook;
}

interface DrawnBarrier<S> {
  kind: CellBarrierKind;
  open: boolean;
  cells: CellState[];
  drawn: DrawnCell<S>[];
  axis: CellAxis;
}

interface DrawnDoor<S> {
  kind: WallBarrierKind;
  cells: CellState[];
  open: boolean;
  drawn: DrawnCell<S>[];
}

/**
 * Whether E has anything to do at a piece in this state. A plate and a block are pressed and pushed
 * with the body. A winch is pulled whatever its state: again while its window runs, to restart it
 * (FS-9TR4A R22, R23). A lore piece (the mural, a shrine, a wall clue: FS-0CQS4 §G R42) is read any time.
 */
function reachable(kind: SealPieceKind, active: boolean): boolean {
  switch (kind) {
    case "lever":
    case "brazier":
    case "bridge_lever":
      return !active;
    case "stair_key":
    case "reliquary_key":
    case "winch":
    case "mural":
    case "shrine":
    case "wall_clue":
      return true;
    case "plate":
    case "block":
      return false;
  }
}

const sameLook = (a: SealLook, b: SealLook) => a.sheet === b.sheet && a.frame === b.frame;

/**
 * The player's own timed interact if it shifts a mystery wall (FS-36KZS §F R33): what its look reads
 * as worked. Only `current_player` carries one (FS-MQYEX R19), so a teammate's shift is not seen.
 */
function shiftOf(open: TimedOpenState | undefined): MysteryWallWorked | undefined {
  return open?.target_kind === "shift" ? { entityId: open.entity_id, elapsed: open.elapsed, duration: open.duration } : undefined;
}

export class SealSet<S extends { destroy(): void }, F extends WallFace = WallFace> {
  private readonly pieces = new Map<string, DrawnPiece<S>>();
  private readonly barriers = new Map<string, DrawnBarrier<S>>();
  private readonly doors = new Map<string, DrawnDoor<S>>();
  /** The grid the barriers were laid over: a new one (the floor map re-sent) lays them again. */
  private laidOver?: SealGrid;
  /** The wall faces the secret doors' cracks were laid over: new ones (the walls rebuilt) lay them again. */
  private crackedOver?: readonly F[];
  /** The cells of each shut secret door the latest broadcast says was revealed (FS-4EC7Z §F R28). */
  private revealedShut: CellState[][] = [];

  /**
   * `mysteryWalls` is the mystery walls' own look (FS-36KZS §F R37), handed each detected one's wall
   * pieces; without one a mystery wall is still the shift's target, drawn by nothing here.
   */
  constructor(
    private readonly stage: SealStage<S>,
    private readonly mysteryWalls?: MysteryWallSet<S, F>,
  ) {}

  /**
   * Make the canvas match the broadcast. The barriers wait for the floor's `grid`, which places
   * their cells, and a secret door's cracks for its wall `faces` too; the pieces stand on their own
   * positions. A mystery wall's look reads the player's own timed interact too.
   */
  sync(
    state: {
      seal_pieces?: SealPieceState[];
      barriers?: BarrierState[];
      current_player?: { timed_open?: TimedOpenState } | null;
    },
    grid: SealGrid | undefined,
    faces?: readonly F[],
  ): void {
    this.syncPieces(state.seal_pieces ?? []);
    this.syncBarriers(state.barriers ?? [], grid);
    this.syncDoors(state.barriers ?? [], grid, faces, shiftOf(state.current_player?.timed_open));
  }

  /** A frame gone, `dtMs` long: each sliding block on toward its cell at the push speed, and a mystery wall's look on. */
  step(dtMs: number): void {
    this.mysteryWalls?.step(dtMs);
    const reach = (BLOCK_SLIDE_SPEED * dtMs) / 1000;
    for (const p of this.pieces.values()) {
      const dx = p.goal.x - p.pos.x;
      const dy = p.goal.y - p.pos.y;
      const left = Math.hypot(dx, dy);
      if (left === 0) continue;
      p.pos = left <= reach ? p.goal : { x: p.pos.x + (dx / left) * reach, y: p.pos.y + (dy / left) * reach };
      this.standPiece(p);
    }
  }

  /** The nearest piece or shut gate the interact key reaches from `me`, or `null` (R52). */
  nearby(me: Point): SealTarget | null {
    return this.reach(me)?.target ?? null;
  }

  /** {@link nearby}'s target with how far it stands from `me`: what E weighs against the other targets in reach. */
  reach(me: Point): { target: SealTarget; distance: number } | null {
    const inReach: { target: SealTarget; d: number }[] = [];
    for (const [entityId, p] of this.pieces)
      if (reachable(p.kind, p.active)) inReach.push({ target: { kind: p.kind, entityId }, d: Math.hypot(me.x - p.pos.x, me.y - p.pos.y) });
    const grid = this.laidOver;
    for (const [entityId, b] of this.barriers)
      if (grid && b.kind !== "pit" && !b.open) inReach.push({ target: { kind: b.kind, entityId }, d: rectDistance(me, b.cells, grid.cell) });
    for (const [entityId, door] of this.doors)
      if (grid && !door.open) inReach.push({ target: { kind: door.kind, entityId }, d: rectDistance(me, door.cells, grid.cell) });
    let best: { target: SealTarget; d: number } | undefined;
    for (const c of inReach) if (c.d < INTERACT_RANGE && (!best || c.d < best.d)) best = c;
    return best ? { target: best.target, distance: best.d } : null;
  }

  /** Each sprite drawn, with where it stands: what the hide rule and the blackout read. */
  placed(): { readonly sprite: S; readonly pos: Point }[] {
    const out: { sprite: S; pos: Point }[] = [];
    for (const p of this.pieces.values()) for (const sprite of p.sprites) out.push({ sprite, pos: p.pos });
    for (const b of this.barriers.values()) for (const { sprite, pos } of b.drawn) out.push({ sprite, pos });
    for (const d of this.doors.values()) for (const { sprite, pos } of d.drawn) out.push({ sprite, pos });
    out.push(...(this.mysteryWalls?.placed() ?? []));
    return out;
  }

  /** The sprites drawn for one listed entity: a piece's parts, a barrier's cells, a secret door's cracks, a mystery wall's section. */
  drawnFor(entityId: string): S[] {
    const piece = this.pieces.get(entityId);
    if (piece) return [...piece.sprites];
    const section = this.mysteryWalls?.drawnFor(entityId) ?? [];
    if (section.length > 0) return section;
    const drawn = this.barriers.get(entityId)?.drawn ?? this.doors.get(entityId)?.drawn ?? [];
    return drawn.map((d) => d.sprite);
  }

  /**
   * Each shut secret door the Cutthroats' tip revealed (FS-4EC7Z §F R28, §G R35), for the minimap's
   * door glyph: at its first cell's centre. None before the floor's grid stands.
   */
  revealedDoors(): { at: Point }[] {
    const grid = this.laidOver;
    if (!grid) return [];
    return this.revealedShut.filter((cells) => cells.length > 0).map((cells) => ({ at: cellCentre(cells[0], grid.cell) }));
  }

  /** Every shut gate's run, for the minimap's wall stroke (R56). */
  shutGates(): GateStroke[] {
    const grid = this.laidOver;
    if (!grid) return [];
    const strokes: GateStroke[] = [];
    for (const b of this.barriers.values()) {
      if (b.kind !== "gate" || b.open || b.cells.length === 0) continue;
      const xs = b.cells.map((c) => c.x);
      const ys = b.cells.map((c) => c.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1];
      const points =
        b.axis === "x"
          ? [{ x: x0, y: (y0 + y1) / 2 }, { x: x1, y: (y0 + y1) / 2 }]
          : [{ x: (x0 + x1) / 2, y: y0 }, { x: (x0 + x1) / 2, y: y1 }];
      strokes.push({ at: cellCentre(b.cells[0], grid.cell), points });
    }
    return strokes;
  }

  /** Destroy every piece and barrier and forget them. */
  clear(): void {
    for (const p of this.pieces.values()) this.dropPiece(p);
    for (const b of this.barriers.values()) for (const { sprite } of b.drawn) sprite.destroy();
    for (const d of this.doors.values()) for (const { sprite } of d.drawn) sprite.destroy();
    this.mysteryWalls?.clear();
    this.forget();
  }

  /** Forget everything without touching it: the scene has already destroyed its objects. */
  forget(): void {
    this.pieces.clear();
    this.barriers.clear();
    this.doors.clear();
    this.laidOver = undefined;
    this.crackedOver = undefined;
    this.revealedShut = [];
    this.mysteryWalls?.forget();
  }

  private syncPieces(listed: SealPieceState[]): void {
    const present = new Set(listed.map((p) => p.entity_id));
    for (const [id, p] of this.pieces) {
      if (present.has(id)) continue;
      this.dropPiece(p);
      this.pieces.delete(id);
    }
    for (const wire of listed) {
      const kind = knownSealPiece(wire.kind);
      if (!kind) continue;
      const looks = pieceLooks(kind, wire.active, wire.glyph);
      const goal = { x: wire.position.x, y: wire.position.y };
      const held = this.pieces.get(wire.entity_id);
      if (!held || held.kind !== kind || held.looks.length !== looks.length) {
        if (held) this.dropPiece(held);
        this.pieces.set(wire.entity_id, this.addPiece(kind, looks, goal, wire.active));
        continue;
      }
      this.turnPiece(held, looks, wire.active);
      this.movePiece(held, goal);
    }
  }

  private addPiece(kind: SealPieceKind, looks: SealLook[], at: Point, active: boolean): DrawnPiece<S> {
    const band: SealBand = kind === "plate" ? "ground" : "standing";
    const sprites = looks.map((look, layer) => this.stage.add(look, at, band, layer));
    if (active && glowsWhileActive(kind)) this.stage.glow(sprites[0], at, true, PIECE_LIGHT);
    return { kind, sprites, looks, pos: at, goal: at, active };
  }

  /** Each part to the frame its state names, and a brazier's flame lit or put out with it. */
  private turnPiece(p: DrawnPiece<S>, looks: SealLook[], active: boolean): void {
    looks.forEach((look, i) => {
      if (sameLook(look, p.looks[i])) return;
      this.stage.show(p.sprites[i], look);
    });
    p.looks = looks;
    if (p.active !== active && glowsWhileActive(p.kind)) this.stage.glow(p.sprites[0], p.pos, active, PIECE_LIGHT);
    p.active = active;
  }

  /** A block slides to its new place (stepped each frame); any other piece stands there at once, as does a block's jump. */
  private movePiece(p: DrawnPiece<S>, goal: Point): void {
    if (p.goal.x === goal.x && p.goal.y === goal.y) return;
    p.goal = goal;
    const jump = Math.hypot(goal.x - p.pos.x, goal.y - p.pos.y) > SLIDE_MAX;
    if (p.kind === "block" && !jump) return;
    p.pos = goal;
    this.standPiece(p);
  }

  private standPiece(p: DrawnPiece<S>): void {
    p.sprites.forEach((sprite, layer) => this.stage.stand(sprite, p.pos, layer));
  }

  private dropPiece(p: DrawnPiece<S>): void {
    if (p.active && glowsWhileActive(p.kind)) this.stage.glow(p.sprites[0], p.pos, false, PIECE_LIGHT);
    for (const sprite of p.sprites) sprite.destroy();
  }

  private syncBarriers(listed: BarrierState[], grid: SealGrid | undefined): void {
    if (grid !== this.laidOver) {
      for (const b of this.barriers.values()) for (const { sprite } of b.drawn) sprite.destroy();
      this.barriers.clear();
      this.laidOver = grid;
    }
    const drawable = listed.flatMap((b) => {
      const kind = knownBarrier(b.kind);
      return kind === "gate" || kind === "pit" || kind === "portcullis" ? [{ ...b, kind }] : [];
    });
    const present = new Set(drawable.map((b) => b.entity_id));
    for (const [id, b] of this.barriers) {
      if (present.has(id)) continue;
      for (const { sprite } of b.drawn) sprite.destroy();
      this.barriers.delete(id);
    }
    if (!grid) return;

    // a pit cell's neighbour is floor only if it is ground and no pit's, bridged or not
    const pits = new Set(drawable.filter((b) => b.kind === "pit").flatMap((b) => b.cells.map(cellKey)));
    const floorAt = (x: number, y: number) => grid.walkable(x, y) && !pits.has(`${x},${y}`);
    for (const wire of drawable) {
      const kind = wire.kind;
      const axis = kind === "pit" ? laneAxis(wire.cells, pits) : gateAxis(wire.cells, grid);
      const looks = wire.cells.map((c) => cellLook(kind, axis, wire.open, { north: floorAt(c.x, c.y - 1), west: floorAt(c.x - 1, c.y) }));
      const held = this.barriers.get(wire.entity_id);
      if (!held || !sameCells(held.cells, wire.cells)) {
        if (held) for (const { sprite } of held.drawn) sprite.destroy();
        const band: SealBand = kind === "pit" ? "ground" : "standing";
        const drawn = wire.cells.map((c, i) => {
          const pos = cellCentre(c, grid.cell);
          return { sprite: this.stage.add(looks[i], pos, band, 0), pos, look: looks[i] };
        });
        this.barriers.set(wire.entity_id, { kind, open: wire.open, cells: wire.cells, drawn, axis });
        continue;
      }
      held.drawn.forEach((d, i) => {
        if (sameLook(d.look, looks[i])) return;
        d.look = looks[i];
        this.stage.show(d.sprite, looks[i]);
      });
      held.open = wire.open;
      held.axis = axis;
    }
  }

  /**
   * Each detected secret door or shortcut, shut: its cracks over every wall piece standing in its
   * cells (a piece's centre lies in its wall cell); open, none, the floor map re-sent drawing the
   * doorway or passage. Laid again over new faces or a new grid. Each detected mystery wall, shut or
   * open, handed to its own look with the wall pieces in its row (none before the grid and walls
   * stand) and the player's own shift. Only a door is named here for the minimap: a shortcut shows
   * there once open (FS-0CQS4 §G R41), and a mystery wall is marked from the broadcast (FS-36KZS §F R34).
   */
  private syncDoors(
    listed: BarrierState[],
    grid: SealGrid | undefined,
    faces: readonly F[] | undefined,
    worked: MysteryWallWorked | undefined,
  ): void {
    const drop = (d: DrawnDoor<S>) => d.drawn.forEach(({ sprite }) => sprite.destroy());
    if (faces !== this.crackedOver || !grid) {
      this.doors.forEach(drop);
      this.doors.clear();
      this.crackedOver = faces;
    }
    const doors = listed.flatMap((b) => {
      const kind = knownBarrier(b.kind);
      return kind === "secret_door" || kind === "secret_shortcut" || kind === "mystery_wall" ? [{ ...b, kind }] : [];
    });
    this.revealedShut = doors.filter((b) => b.kind === "secret_door" && b.revealed === true && !b.open).map((b) => b.cells);
    const present = new Set(doors.map((b) => b.entity_id));
    for (const [id, d] of this.doors) {
      if (present.has(id)) continue;
      drop(d);
      this.doors.delete(id);
    }
    /** The wall pieces standing in a barrier's cells: a piece's centre lies in its wall cell. */
    const inCells = (cells: CellState[]): F[] => {
      if (!grid || !faces) return [];
      const keys = new Set(cells.map(cellKey));
      return faces.filter((f) => keys.has(`${Math.floor(f.at.x / grid.cell)},${Math.floor(f.at.y / grid.cell)}`));
    };
    this.mysteryWalls?.sync(
      doors.filter((b) => b.kind === "mystery_wall").map((b) => ({ entityId: b.entity_id, open: b.open, faces: inCells(b.cells) })),
      worked,
    );
    if (!grid || !faces) return;
    for (const wire of doors) {
      const held = this.doors.get(wire.entity_id);
      if (held && held.open === wire.open && sameCells(held.cells, wire.cells)) continue;
      if (held) drop(held);
      // a mystery wall is its own look's to draw
      const drawn =
        wire.open || wire.kind === "mystery_wall"
          ? []
          : inCells(wire.cells).map((f) => {
              const look = cracksLook(f.height, f.axis);
              return { sprite: this.stage.decal(look, f.at, f.depthAt), pos: f.at, look };
            });
      this.doors.set(wire.entity_id, { kind: wire.kind, cells: wire.cells, open: wire.open, drawn });
    }
  }
}

/** One barrier cell's look: the gate shut or open, a portcullis as the gate under its iron, a pit or the lane bridging it. */
function cellLook(kind: CellBarrierKind, axis: CellAxis, open: boolean, floorAt: { north: boolean; west: boolean }): SealLook {
  switch (kind) {
    case "gate":
      return gateLook(axis, open);
    case "portcullis":
      return portcullisLook(gateLook(axis, open));
    case "pit":
      return open ? bridgeLook(axis) : pitLook(floorAt);
  }
}

const cellKey = (c: CellState) => `${c.x},${c.y}`;

const cellCentre = (c: CellState, size: number): Point => ({ x: (c.x + 0.5) * size, y: (c.y + 0.5) * size });

function sameCells(a: CellState[], b: CellState[]): boolean {
  return a.length === b.length && a.every((c, i) => c.x === b[i].x && c.y === b[i].y);
}

/** How many columns and rows the cells span. */
function span(cells: CellState[]): { cols: number; rows: number } {
  return { cols: new Set(cells.map((c) => c.x)).size, rows: new Set(cells.map((c) => c.y)).size };
}

/**
 * The way a gate runs: along its cells when they span more than one; a one-cell gate across the
 * corridor its walls stand beside, so walls east and west of it make a gate running along x.
 */
function gateAxis(cells: CellState[], grid: SealGrid): CellAxis {
  const { cols, rows } = span(cells);
  if (cols !== rows) return cols > rows ? "x" : "y";
  const c = cells[0];
  if (!c) return "x";
  return !grid.walkable(c.x - 1, c.y) && !grid.walkable(c.x + 1, c.y) ? "x" : "y";
}

/**
 * The way a lane crosses its chasm: along its cells when they span more than one; a one-cell lane
 * across the pit cells beside it, so pit north or south of it makes a crossing along x.
 */
function laneAxis(cells: CellState[], pits: ReadonlySet<string>): CellAxis {
  const { cols, rows } = span(cells);
  if (cols !== rows) return cols > rows ? "x" : "y";
  const c = cells[0];
  if (!c) return "y";
  return pits.has(`${c.x},${c.y - 1}`) || pits.has(`${c.x},${c.y + 1}`) ? "x" : "y";
}

/** World px from `me` to the nearest point of the cells' bounding rect, as the server measures a barrier's reach. */
function rectDistance(me: Point, cells: CellState[], size: number): number {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const x0 = Math.min(...xs) * size;
  const x1 = (Math.max(...xs) + 1) * size;
  const y0 = Math.min(...ys) * size;
  const y1 = (Math.max(...ys) + 1) * size;
  const nx = Math.min(Math.max(me.x, x0), x1);
  const ny = Math.min(Math.max(me.y, y0), y1);
  return Math.hypot(me.x - nx, me.y - ny);
}
