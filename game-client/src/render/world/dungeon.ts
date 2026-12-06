/**
 * A dungeon floor (FS-KE075 §H, CONTEXT.md "Floor map", "Region", "Void"): a floor whose map
 * carries regions on a grid of cells. Every walkable cell is in one region, a room or a corridor
 * segment; the non-walkable cells 8-adjacent to one are the shell, which the map's walls cover;
 * everything else is void.
 *
 * Pure data and maths, no Phaser: what the scene needs to draw the floor without buildings, from
 * the map alone.
 */

// by path, not the barrel: the barrel pulls in the Phaser drawing helpers
import type { Point, Rect } from "@/render/iso/projection";
import type { FloorMap, FloorRegion, WallState } from "@/types/gameState";
import { intoWall, planEdgeWalls, TOWARDS_WALL, type WallAxis, type WallHeight, type WallPiece, type WallPost, type WallSheets } from "./walls";

/**
 * The dungeon's cell, world px: the server's first floor's (`DungeonFloor1Params.CellSize`). A run floor's
 * before its map is in, and a field's, which has no cell grid of its own: there a page's range, a rune's size
 * and an armed page's reticle are in this cell, as the server's `bookCellSize` falls back to it (FS-X2CMM §B
 * R12; §Change: Owner review 2026-12-06 OR7).
 */
export const DUNGEON_CELL = 80;

/** A floor map that carries a cell grid and its regions. */
export type DungeonMap = Pick<FloorMap, "width" | "height"> & {
  cell_size: number;
  regions: readonly FloorRegion[];
};

/** Whether a floor map is a dungeon floor's: built on a cell grid, with its regions (§F.31). */
export function isDungeon<M extends { cell_size?: number; regions?: readonly FloorRegion[] }>(
  map: M,
): map is M & DungeonMap {
  return !!map.cell_size && (map.regions?.length ?? 0) > 0;
}

/**
 * Whether two floor maps' regions are the same, each region's id, kind and cells alike, in any
 * order: a map re-sent with the same regions draws nothing new (FS-5FZ4J §J R56).
 */
export function sameRegions(a: readonly FloorRegion[], b: readonly FloorRegion[]): boolean {
  if (a.length !== b.length) return false;
  const key = (r: FloorRegion) => `${r.id}:${r.kind}:${r.cells.map((c) => `${c.x},${c.y},${c.w},${c.h}`).join(";")}`;
  const keys = new Set(a.map(key));
  return b.every((r) => keys.has(key(r)));
}

/** The floor's cells, each with the region it lies in (0: none, a shell or void cell). */
export class RegionGrid {
  /** World px per cell side. */
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  private readonly ids: Uint16Array;
  private readonly kinds = new Map<number, FloorRegion["kind"]>();
  private readonly listed: readonly FloorRegion[];

  constructor(map: DungeonMap) {
    this.listed = [...map.regions].sort((a, b) => a.id - b.id);
    this.cell = map.cell_size;
    this.cols = Math.ceil(map.width / this.cell);
    this.rows = Math.ceil(map.height / this.cell);
    this.ids = new Uint16Array(this.cols * this.rows);
    for (const region of map.regions) {
      this.kinds.set(region.id, region.kind);
      for (const r of region.cells)
        for (let cx = r.x; cx < r.x + r.w; cx++)
          for (let cy = r.y; cy < r.y + r.h; cy++)
            if (this.inside(cx, cy)) this.ids[cy * this.cols + cx] = region.id;
    }
  }

  /** The id of the region cell (cx, cy) lies in; 0 for a shell or void cell, or off the grid. */
  region(cx: number, cy: number): number {
    return this.inside(cx, cy) ? this.ids[cy * this.cols + cx] : 0;
  }

  /** The kind of region cell (cx, cy) lies in; none for a shell or void cell. */
  kind(cx: number, cy: number): FloorRegion["kind"] | undefined {
    return this.kinds.get(this.region(cx, cy));
  }

  /** Whether cell (cx, cy) is walkable: in a region. */
  walkable(cx: number, cy: number): boolean {
    return this.region(cx, cy) !== 0;
  }

  /**
   * Whether ground is painted at a world point (FS-XK2B6 §E): on a walkable cell only. A wall cell
   * beyond its walls is as the void is, where nothing is painted.
   */
  hasGround(at: Point): boolean {
    const { cx, cy } = this.cellOf(at);
    return this.walkable(cx, cy);
  }

  /**
   * Whether cell (cx, cy) is a doorway: a room's cell where another region meets it side on, as
   * the generator places a corridor's mouth (FS-KE075 §A).
   */
  doorway(cx: number, cy: number): boolean {
    const id = this.region(cx, cy);
    if (this.kinds.get(id) !== "room") return false;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const other = this.region(cx + dx, cy + dy);
      return other !== 0 && other !== id;
    });
  }

  /** Every region, by id, with its cells. */
  get regions(): readonly FloorRegion[] {
    return this.listed;
  }

  /** The cell a world point lies in. */
  cellOf(p: Point): { cx: number; cy: number } {
    return { cx: Math.floor(p.x / this.cell), cy: Math.floor(p.y / this.cell) };
  }

  private inside(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows;
  }
}

/**
 * Which side of a wall edge its wall cell lies on (FS-XK2B6, CONTEXT.md "Wall edge"). `south`: the
 * wall cell is south of the edge and the walkable cell it faces north of it, so the edge is the
 * wall cell's north side and the south bound of the region it faces.
 */
export type EdgeSide = "north" | "south" | "west" | "east";

/** A wall edge: the side wall cell (cx, cy) shares with the walkable cell directly beside it. */
export interface WallEdge {
  cx: number;
  cy: number;
  /** The side of the edge the wall cell lies on; the walkable cell it faces lies on the other. */
  wallSide: EdgeSide;
}

/**
 * The height of the wall on a wall edge (FS-XK2B6 §B.8): **front** (cut away, low) when the edge
 * bounds the region it faces on that region's south or east side, so its wall cell lies south or
 * east of it; and front as well when its wall cell has a walkable cell directly north or west of
 * it (the owner's ruling E1): that wall cell stands in front of a region, and a full wall on it
 * would hide who stands there. Every other edge is **back** (full height). So no wall cell carries
 * a front wall and a back wall. The one place a dungeon wall's height is decided: asked of the
 * edge, never of the place a piece or a post stands (§B.9).
 */
export function edgeHeight(edge: WallEdge, grid: RegionGrid): WallHeight {
  const facesCamera = edge.wallSide === "south" || edge.wallSide === "east";
  const beforeARegion = grid.walkable(edge.cx, edge.cy - 1) || grid.walkable(edge.cx - 1, edge.cy);
  return facesCamera || beforeARegion ? "front" : "back";
}

/**
 * Whether the wall on a wall edge may hold a kind that carries a light (FS-XK2B6 §D.13): only a
 * back edge facing a room. One run may face a room along part of it and a corridor along the rest,
 * so this is asked edge by edge.
 */
export function edgeLit(edge: WallEdge, grid: RegionGrid): boolean {
  const [dx, dy] = TOWARDS_WALL[edge.wallSide];
  return edgeHeight(edge, grid) === "back" && grid.kind(edge.cx - dx, edge.cy - dy) === "room";
}

/**
 * An edge run (FS-XK2B6 §A.3, CONTEXT.md "Wall edge"): a straight line of wall edges facing the
 * same way and drawn at one height, one after another, from one corner of the walkable outline to
 * the next, or to where the wall changes height. The wall's
 * face towards the walkable cells stands on the line from `from` to `to`; its thickness lies on
 * the `wallSide` of it.
 */
export interface EdgeRun {
  /** The map wall its first wall cell is in. */
  wallId: string;
  /** The world axis the run lies along. */
  axis: WallAxis;
  /** The run's two ends, cell corners in world px, `from` before `to` along the axis. */
  from: Point;
  to: Point;
  /** The side of the line its wall cells lie on. */
  wallSide: EdgeSide;
  height: WallHeight;
  /** World px, from the line towards `wallSide`. */
  thickness: number;
}

/** The post at a cell corner where edge runs end (FS-XK2B6 §A.4). */
export interface EdgePost {
  /** The map wall of the first run that ends here. */
  wallId: string;
  /** The cell corner the runs end at, world px. */
  corner: Point;
  /**
   * Where the post stands: the corner, set half a thickness to the wall side along each axis,
   * where the walls' thicknesses cross. On the corner itself along an axis with walls on both
   * sides, or with none: where one straight wall changes height, the post stands on its line.
   */
  at: Point;
  /** As tall as the tallest run ending here. */
  height: WallHeight;
}

/** What a dungeon floor's walls are drawn from, as data (FS-XK2B6 §I.27). */
export interface WallPlan {
  edges: WallEdge[];
  runs: EdgeRun[];
  posts: EdgePost[];
}

const EDGE_SIDES: readonly EdgeSide[] = ["north", "south", "west", "east"];

/**
 * A dungeon floor's wall plan (FS-XK2B6 §A, §B): a wall edge wherever a cell of the map's walls has
 * a walkable cell directly north, south, west or east of it, so a wall cell carries up to four and
 * one with no walkable cell directly beside it carries none; the edges gathered into edge runs,
 * each ending at the cell corner where the walkable outline turns or the wall changes height
 * (§B.8); and one post at every corner a run ends at. From the wall cells and the sides they show, never from how the server merged them.
 * `thickness` is the material's, in world px (`thicknessPx`).
 */
export function wallPlan(walls: readonly WallState[], grid: RegionGrid, thickness: number): WallPlan {
  const c = grid.cell;
  const owners = wallOwners(walls, grid);
  const shows = (cx: number, cy: number, wallSide: EdgeSide): boolean => {
    const [dx, dy] = TOWARDS_WALL[wallSide];
    return owners.has(`${cx},${cy}`) && grid.walkable(cx - dx, cy - dy);
  };

  const edges: WallEdge[] = [];
  const runs: EdgeRun[] = [];
  for (const wallSide of EDGE_SIDES) {
    const [dx, dy] = TOWARDS_WALL[wallSide];
    const axis: WallAxis = dx === 0 ? "x" : "y";
    // a lane is a row of wall cells for a run along x, a column for one along y
    const lanes = axis === "x" ? grid.rows : grid.cols;
    const steps = axis === "x" ? grid.cols : grid.rows;
    const cell = (lane: number, step: number): [number, number] => (axis === "x" ? [step, lane] : [lane, step]);
    for (let lane = 0; lane < lanes; lane++)
      for (let step = 0; step < steps; step++) {
        if (!shows(...cell(lane, step), wallSide)) continue;
        const first = step;
        const [cx, cy] = cell(lane, first);
        const height = edgeHeight({ cx, cy, wallSide }, grid);
        // the run goes on while the next cell shows the same side at the same height
        for (; step < steps; step++) {
          const [nx, ny] = cell(lane, step);
          const edge = { cx: nx, cy: ny, wallSide };
          if (!shows(nx, ny, wallSide) || edgeHeight(edge, grid) !== height) break;
          edges.push(edge);
        }
        // the cell the run stopped at is looked at again: it may start the next run
        step--;
        // the cell line the edges lie on: the wall cells' near side, or their far side when they lie before it
        const line = (lane + (dx + dy < 0 ? 1 : 0)) * c;
        const end = (along: number): Point => (axis === "x" ? { x: along * c, y: line } : { x: line, y: along * c });
        runs.push({
          wallId: owners.get(`${cx},${cy}`)!,
          axis,
          from: end(first),
          to: end(step + 1),
          wallSide,
          height,
          thickness,
        });
      }
  }
  return { edges, runs, posts: postsOf(runs) };
}

/**
 * A dungeon floor's walls as they are drawn (FS-XK2B6 §A–§D): the plan's runs cut into pieces on
 * their edges and its posts, in a material's sheets. A piece may be a kind that carries a light
 * only on an edge that may (`edgeLit`); a piece's centre lies in its wall cell, so the cell it
 * stands in and its run's side name its edge.
 */
export function dungeonWalls(
  plan: WallPlan,
  grid: RegionGrid,
  seed: number,
  sheets: WallSheets,
): { pieces: WallPiece[]; posts: WallPost[] } {
  return planEdgeWalls(plan, seed, sheets, (run, at) => edgeLit({ ...grid.cellOf(at), wallSide: run.wallSide }, grid));
}

/**
 * The map wall each wall cell is in, keyed `cx,cy`. A shut secret door's cells are wall too: the
 * floor map cuts them from their corridor while the server's walls stay the whole floor's shell
 * (FS-5FZ4J §F R37), so they are cells no map wall covers that face a walkable cell, in a straight
 * line of such cells capped by map walls at both ends (the corridor's own walls). Each is owned by
 * a cap, so it draws as plain rock until the map is re-sent with its cells walkable. A cell left
 * uncovered any other way is not wall.
 */
function wallOwners(walls: readonly WallState[], grid: RegionGrid): Map<string, string> {
  const c = grid.cell;
  const owners = new Map<string, string>();
  for (const w of walls)
    for (let cx = Math.round(w.position.x / c); cx < Math.round((w.position.x + w.width) / c); cx++)
      for (let cy = Math.round(w.position.y / c); cy < Math.round((w.position.y + w.height) / c); cy++)
        owners.set(`${cx},${cy}`, w.entity_id);
  const inside = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < grid.cols && cy < grid.rows;
  const rock = (cx: number, cy: number) => inside(cx, cy) && !grid.walkable(cx, cy) && !owners.has(`${cx},${cy}`);
  /** The map wall a line of uncovered rock from (cx, cy) ends at, stepping (dx, dy); none at the edge or the floor. */
  const capOf = (cx: number, cy: number, dx: number, dy: number): string | undefined => {
    let [x, y] = [cx + dx, cy + dy];
    while (rock(x, y)) [x, y] = [x + dx, y + dy];
    return owners.get(`${x},${y}`);
  };
  const cut: [string, string][] = [];
  for (let cx = 0; cx < grid.cols; cx++)
    for (let cy = 0; cy < grid.rows; cy++) {
      if (!rock(cx, cy)) continue;
      if (!EDGE_SIDES.some((side) => grid.walkable(cx - TOWARDS_WALL[side][0], cy - TOWARDS_WALL[side][1]))) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const ends = [capOf(cx, cy, dx, dy), capOf(cx, cy, -dx, -dy)];
        if (ends[0] === undefined || ends[1] === undefined) continue;
        cut.push([`${cx},${cy}`, ends[0]]);
        break;
      }
    }
  for (const [key, id] of cut) owners.set(key, id);
  return owners;
}

/** One post per cell corner a run ends at, however many end there (§A.4). */
function postsOf(runs: readonly EdgeRun[]): EdgePost[] {
  const meeting = new Map<string, { corner: Point; runs: EdgeRun[] }>();
  for (const run of runs)
    for (const corner of [run.from, run.to]) {
      const key = `${corner.x},${corner.y}`;
      const met = meeting.get(key) ?? { corner, runs: [] };
      meeting.set(key, met);
      met.runs.push(run);
    }
  return [...meeting.values()].map(({ corner, runs: ending }) => {
    return {
      wallId: ending[0].wallId,
      corner,
      // half a thickness towards every side a wall ending here lies on: opposite sides cancel
      at: intoWall(corner, ending.map((r) => r.wallSide), ending[0].thickness),
      height: ending.some((r) => r.height === "back") ? "back" : "front",
    };
  });
}

/** A room of a dungeon floor, as its dressing sees it (§H.47). */
export interface DressingRoom {
  id: number;
  /** The room's cells' bounding rect, world px. */
  rect: Rect;
  /**
   * Whether a footprint square (world px) may stand here: every cell it touches is this room's,
   * so never in a corridor or over the shell, and none lies within one cell of a doorway.
   */
  clear(square: Rect): boolean;
  /** One the floor map names in `quiet_rooms` (FS-KE075 §Change: Room variety R84). */
  quiet: boolean;
  /** Its walkable area, world px²: a shaped room's cells, never its cut ones (R86). */
  area: number;
}

/** Every room of the floor, by region id: where run dressing may stand (§H.47); `quiet` the floor map's quiet rooms. */
export function dressingRooms(grid: RegionGrid, quiet: ReadonlySet<number> = new Set()): DressingRoom[] {
  const c = grid.cell;
  const nearDoorway = (cx: number, cy: number) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) if (grid.doorway(cx + dx, cy + dy)) return true;
    return false;
  };
  return grid.regions
    .filter((r) => r.kind === "room")
    .map((region) => {
      const x0 = Math.min(...region.cells.map((r) => r.x));
      const y0 = Math.min(...region.cells.map((r) => r.y));
      const x1 = Math.max(...region.cells.map((r) => r.x + r.w));
      const y1 = Math.max(...region.cells.map((r) => r.y + r.h));
      const clear = (sq: Rect): boolean => {
        // the cells the square touches: one ending on a cell edge does not touch the next
        const from = grid.cellOf({ x: sq.x, y: sq.y });
        const to = { cx: Math.ceil((sq.x + sq.width) / c) - 1, cy: Math.ceil((sq.y + sq.height) / c) - 1 };
        for (let cx = from.cx; cx <= to.cx; cx++)
          for (let cy = from.cy; cy <= to.cy; cy++)
            if (grid.region(cx, cy) !== region.id || nearDoorway(cx, cy)) return false;
        return true;
      };
      return {
        id: region.id,
        rect: { x: x0 * c, y: y0 * c, width: (x1 - x0) * c, height: (y1 - y0) * c },
        clear,
        quiet: quiet.has(region.id),
        area: region.cells.reduce((sum, r) => sum + r.w * r.h, 0) * c * c,
      };
    });
}
