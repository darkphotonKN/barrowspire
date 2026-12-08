import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FloorRegion, WallState } from "@/types/gameState";
import { GOLDEN } from "../../../tools/fixtures/dungeon-fixture.mjs";
import {
  RegionGrid,
  dressingRooms,
  dungeonWalls,
  edgeHeight,
  edgeLit,
  isDungeon,
  sameRegions,
  wallPlan,
  type DungeonMap,
  type EdgeRun,
  type EdgeSide,
  type WallEdge,
  type WallPlan,
} from "./dungeon";
import fixture from "./dungeon.fixture.json";
import { MASONRY_WALLS, thicknessPx, type WallAxis } from "./walls";

/** The levelgen golden layout the fixture is cut from (game-server levelgen testdata). */
interface GoldenLayout {
  rooms: { rect: { x: number; y: number; w: number; h: number }; region: number; doorways: { x: number; y: number }[] }[];
}
const layout = JSON.parse(readFileSync(GOLDEN, "utf8")) as GoldenLayout;

const CELL = 80;

/** A hand-made dungeon floor: `cols` × `rows` cells of 80 px, these regions walkable. */
const floor = (cols: number, rows: number, regions: FloorRegion[]) =>
  new RegionGrid({ width: cols * CELL, height: rows * CELL, cell_size: CELL, regions });

const room = (id: number, x: number, y: number, w: number, h: number): FloorRegion => ({
  id,
  kind: "room",
  cells: [{ x, y, w, h }],
});
const corridor = (id: number, x: number, y: number, w: number, h: number): FloorRegion => ({
  id,
  kind: "corridor",
  cells: [{ x, y, w, h }],
});

/** The world point at the middle of cell (cx, cy). */
const mid = (cx: number, cy: number) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });

/** Whether a cell is a shell cell: not walkable, and 8-adjacent to a walkable one (FS-KE075 R7). */
const isShell = (grid: RegionGrid, cx: number, cy: number) =>
  !grid.walkable(cx, cy) &&
  [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => grid.walkable(cx + dx, cy + dy)));

/**
 * A hand-made floor's walls as the server sends them (levelgen merge.go `mergeCells`): its shell
 * cells, each row split into runs, a run identical to one in the row above extending that rect.
 */
function serverWalls(grid: RegionGrid): WallState[] {
  const shell = (cx: number, cy: number) => isShell(grid, cx, cy);
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  let open: typeof rects = [];
  for (let cy = 0; cy <= grid.rows; cy++) {
    const next: typeof rects = [];
    for (let cx = 0; cy < grid.rows && cx < grid.cols; ) {
      if (!shell(cx, cy)) {
        cx++;
        continue;
      }
      const x = cx;
      while (cx < grid.cols && shell(cx, cy)) cx++;
      const same = open.find((o) => o.x === x && o.w === cx - x);
      if (same) {
        same.h++;
        next.push(same);
      } else next.push({ x, y: cy, w: cx - x, h: 1 });
    }
    rects.push(...open.filter((o) => !next.includes(o)));
    open = next;
  }
  return rects.map((r, i) => ({
    entity_id: `w-${i}`,
    position: { x: r.x * CELL, y: r.y * CELL },
    width: r.w * CELL,
    height: r.h * CELL,
  }));
}

/** The cells of a floor's walls, `cx,cy`. */
const wallCells = (walls: readonly WallState[]) =>
  walls.flatMap((w) => {
    const cells: string[] = [];
    for (let cx = w.position.x / CELL; cx < (w.position.x + w.width) / CELL; cx++)
      for (let cy = w.position.y / CELL; cy < (w.position.y + w.height) / CELL; cy++) cells.push(`${cx},${cy}`);
    return cells;
  });

/** Half the masonry's thickness, world px: how far a post stands from its cell corner on each axis. */
const THICK = thicknessPx(MASONRY_WALLS);
const HALF = THICK / 2;

/** A hand-made floor's plan, from its walls as the server would send them. */
const planOf = (grid: RegionGrid) => wallPlan(serverWalls(grid), grid, THICK);

/** A run without the wall it is named after: what must not depend on how the server merged. */
const shape = ({ axis, from, to, wallSide, height, thickness }: EdgeRun) => ({ axis, from, to, wallSide, height, thickness });

/** The run of a plan on one cell line, with its wall cells on one side, that covers a place along it. */
const runOn = (plan: WallPlan, wallSide: EdgeSide, line: number, along: number) => {
  const [axis, across] = wallSide === "north" || wallSide === "south" ? (["x", "y"] as const) : (["y", "x"] as const);
  return plan.runs.find(
    (r) => r.wallSide === wallSide && r.from[across] === line && r.from[axis] <= along && along < r.to[axis],
  );
};

/** The wall edges a run is made of, `cx,cy,wallSide`. */
function edgesOf(run: EdgeRun): string[] {
  const keys: string[] = [];
  for (let at = run.from[run.axis]; at < run.to[run.axis]; at += CELL) {
    const k = at / CELL;
    // the wall cell: on the line's far side when its cells lie south or east, the near side otherwise
    const lane = (run.axis === "x" ? run.from.y : run.from.x) / CELL - (run.wallSide === "north" || run.wallSide === "west" ? 1 : 0);
    keys.push(run.axis === "x" ? `${k},${lane},${run.wallSide}` : `${lane},${k},${run.wallSide}`);
  }
  return keys;
}

const edgeKey = (e: WallEdge) => `${e.cx},${e.cy},${e.wallSide}`;
const at = (x: number, y: number) => ({ x, y });

describe("a wall edge's height (FS-XK2B6 §B.8)", () => {
  // a room 4×4 at (2, 2), alone: no wall cell of it has a region on another side
  const alone = floor(10, 10, [room(1, 2, 2, 4, 4)]);

  it("an edge whose wall cell lies south of the cell it faces is front", () => {
    expect(edgeHeight({ cx: 3, cy: 6, wallSide: "south" }, alone)).toBe("front");
  });

  it("draws both edges of a wall cell with walkable cells north and south front: nothing behind it is hidden (ruling E1)", () => {
    // a room over rows 1–2 and a corridor under rows 4–5, the wall row 3 between them: the cell
    // lies south of the room it faces across its north edge, and north of the corridor
    const grid = floor(10, 8, [room(1, 1, 1, 6, 2), corridor(2, 1, 4, 6, 2)]);
    expect(edgeHeight({ cx: 3, cy: 3, wallSide: "south" }, grid)).toBe("front");
    expect(edgeHeight({ cx: 3, cy: 3, wallSide: "north" }, grid)).toBe("front");
  });
});

describe("whether a wall edge may carry a light (FS-XK2B6 §D.13)", () => {
  // a room 4×4 at (2, 2), a corridor 2 wide leaving its east side at rows 3–4
  const grid = floor(14, 10, [room(1, 2, 2, 4, 4), corridor(2, 6, 3, 6, 2)]);

  it("lets a light stand on a room's north edge (back)", () => {
    expect(edgeLit({ cx: 4, cy: 1, wallSide: "north" }, grid)).toBe(true);
  });

  it("lets no light stand on a room's south edge (front)", () => {
    expect(edgeLit({ cx: 4, cy: 6, wallSide: "south" }, grid)).toBe(false);
  });

  it("lets no light stand on a room's north edge drawn front for the corridor behind it (ruling E1)", () => {
    // a corridor over rows 1–2 and a room under rows 4–5: row 3 faces the room across its south edge
    const between = floor(10, 8, [corridor(2, 1, 1, 6, 2), room(1, 1, 4, 6, 2)]);
    expect(edgeLit({ cx: 3, cy: 3, wallSide: "north" }, between)).toBe(false);
  });
});

describe("a dungeon floor's wall plan (FS-XK2B6 §A, §B, §I)", () => {
  describe("a 3 × 3 room in a 5 × 5 grid", () => {
    const plan = planOf(floor(5, 5, [room(1, 1, 1, 3, 3)]));

    it("is four runs of three cells from room corner to room corner: north and west back, south and east front", () => {
      expect(plan.runs.map(shape)).toEqual([
        { axis: "x", from: at(80, 80), to: at(320, 80), wallSide: "north", height: "back", thickness: THICK },
        { axis: "x", from: at(80, 320), to: at(320, 320), wallSide: "south", height: "front", thickness: THICK },
        { axis: "y", from: at(80, 80), to: at(80, 320), wallSide: "west", height: "back", thickness: THICK },
        { axis: "y", from: at(320, 80), to: at(320, 320), wallSide: "east", height: "front", thickness: THICK },
      ]);
    });

    it("holds the twelve wall edges the room's sides are, and none on a corner's cell", () => {
      expect(plan.edges).toHaveLength(12);
      expect(new Set(plan.edges.map(edgeKey))).toEqual(new Set(plan.runs.flatMap(edgesOf)));
      for (const corner of ["0,0", "4,0", "0,4", "4,4"])
        expect(plan.edges.filter((e) => `${e.cx},${e.cy}` === corner)).toEqual([]);
    });

    it("stands four posts, each half a thickness outside its room corner; only the south-east one is front", () => {
      const posts = plan.posts.map(({ corner, at: place, height }) => ({ corner, at: place, height }));
      expect(posts).toHaveLength(4);
      expect(posts).toEqual(
        expect.arrayContaining([
          { corner: at(80, 80), at: at(80 - HALF, 80 - HALF), height: "back" },
          { corner: at(320, 80), at: at(320 + HALF, 80 - HALF), height: "back" },
          { corner: at(80, 320), at: at(80 - HALF, 320 + HALF), height: "back" },
          { corner: at(320, 320), at: at(320 + HALF, 320 + HALF), height: "front" },
        ]),
      );
    });
  });

  it("ends the walls either side of a one-cell doorway 80 px apart, each under a post", () => {
    // a room 4×4 at (1, 1), a corridor one cell wide leaving its east side at row 2
    const plan = planOf(floor(12, 6, [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 5, 1)]));
    const above = runOn(plan, "east", 5 * CELL, 1 * CELL)!;
    const below = runOn(plan, "east", 5 * CELL, 3 * CELL)!;
    expect(above.to).toEqual(at(5 * CELL, 2 * CELL));
    expect(below.from).toEqual(at(5 * CELL, 3 * CELL));
    expect(below.from.y - above.to.y).toBe(80);
    // the jambs: the room's east wall meets the corridor's north wall, and its south wall. The
    // corridor's north wall is front over its first cell, which stands east of the room (ruling E1)
    expect(plan.posts.find((p) => p.corner.x === 5 * CELL && p.corner.y === 2 * CELL)).toMatchObject({
      at: at(5 * CELL + HALF, 2 * CELL - HALF),
      height: "front",
    });
    expect(plan.posts.find((p) => p.corner.x === 5 * CELL && p.corner.y === 3 * CELL)).toMatchObject({
      at: at(5 * CELL + HALF, 3 * CELL + HALF),
      height: "front",
    });
  });

  it("ends a run where a straight wall changes height, under a post on the wall's line (ruling E1)", () => {
    // a room 4×4 at (1, 1), a corridor one cell wide leaving its east side at row 2: the corridor's
    // north wall is front on the cell east of the room, back from there on
    const plan = planOf(floor(12, 6, [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 5, 1)]));
    expect(shape(runOn(plan, "north", 2 * CELL, 5 * CELL)!)).toMatchObject({
      from: at(5 * CELL, 2 * CELL),
      to: at(6 * CELL, 2 * CELL),
      height: "front",
    });
    expect(shape(runOn(plan, "north", 2 * CELL, 6 * CELL)!)).toMatchObject({
      from: at(6 * CELL, 2 * CELL),
      to: at(10 * CELL, 2 * CELL),
      height: "back",
    });
    // half a thickness north of the line, on the corner along it; as tall as the taller wall
    expect(plan.posts.filter((p) => p.corner.x === 6 * CELL && p.corner.y === 2 * CELL)).toEqual([
      expect.objectContaining({ at: at(6 * CELL, 2 * CELL - HALF), height: "back" }),
    ]);
  });

  it("stands one post under the four runs that end where two walkable cells touch only by a corner", () => {
    // two rooms of one cell, (1, 1) and (2, 2), touching at the corner (160, 160)
    const plan = planOf(floor(4, 4, [room(1, 1, 1, 1, 1), room(2, 2, 2, 1, 1)]));
    const here = at(2 * CELL, 2 * CELL);
    const ending = plan.runs.filter((r) => [r.from, r.to].some((end) => end.x === here.x && end.y === here.y));
    expect(ending).toHaveLength(4);
    // walls lie on both sides of the corner along each axis, so the post stands on it; both wall
    // cells stand in front of a room, so all four walls are front (ruling E1) and the post with them
    expect(plan.posts.filter((p) => p.corner.x === here.x && p.corner.y === here.y)).toEqual([
      expect.objectContaining({ at: here, height: "front" }),
    ]);
  });

  describe("on the levelgen golden floor", () => {
    const grid = new RegionGrid(fixture as DungeonMap);
    const walls = (fixture as { walls: WallState[] }).walls;
    const plan = wallPlan(walls, grid, THICK);
    const cells = wallCells(walls);

    /** The sides a wall cell has a walkable cell directly on, as the side the wall cell lies on of each edge. */
    const sidesOf = (key: string): EdgeSide[] => {
      const [cx, cy] = key.split(",").map(Number);
      return [
        grid.walkable(cx, cy - 1) && "south",
        grid.walkable(cx, cy + 1) && "north",
        grid.walkable(cx - 1, cy) && "east",
        grid.walkable(cx + 1, cy) && "west",
      ].filter((s): s is EdgeSide => !!s);
    };

    it("holds one wall edge for every wall cell and walkable cell that share a side", () => {
      const want = cells.flatMap((key) => sidesOf(key).map((side) => `${key},${side}`));
      expect(new Set(plan.edges.map(edgeKey))).toEqual(new Set(want));
    });

    it("puts every edge in exactly one run, each a whole number of cells on one cell line", () => {
      const inRuns = plan.runs.flatMap(edgesOf);
      expect(new Set(inRuns)).toEqual(new Set(plan.edges.map(edgeKey)));
      for (const run of plan.runs) {
        const across = run.axis === "x" ? "y" : "x";
        expect(run.from[across]).toBe(run.to[across]);
        expect(run.to[run.axis]).toBeGreaterThan(run.from[run.axis]);
        for (const end of [run.from, run.to]) expect([end.x % CELL, end.y % CELL]).toEqual([0, 0]);
        expect(run.axis).toBe(run.wallSide === "north" || run.wallSide === "south" ? "x" : "y");
        expect(run.thickness).toBe(THICK);
      }
    });

    /** The height of the edge of a kind a cell shows, if it shows one. */
    const heightAt = (cx: number, cy: number, wallSide: EdgeSide) =>
      plan.edges.some((e) => edgeKey(e) === `${cx},${cy},${wallSide}`) ? edgeHeight({ cx, cy, wallSide }, grid) : undefined;

    it("ends a run only where the next cell along shows no such edge, or shows it at the other height", () => {
      for (const run of plan.runs) {
        const own = edgesOf(run);
        const [cx, cy] = own[0].split(",").map(Number);
        const [ex, ey] = own[own.length - 1].split(",").map(Number);
        const [dx, dy] = run.axis === "x" ? [1, 0] : [0, 1];
        expect(heightAt(cx - dx, cy - dy, run.wallSide)).not.toBe(run.height);
        expect(heightAt(ex + dx, ey + dy, run.wallSide)).not.toBe(run.height);
      }
    });

    it("makes an edge front when its wall cell lies south or east of the cell it faces, or has a walkable cell north or west of it; back otherwise (ruling E1)", () => {
      for (const edge of plan.edges) {
        const run = plan.runs.find((r) => edgesOf(r).includes(edgeKey(edge)))!;
        const low =
          edge.wallSide === "south" || edge.wallSide === "east" || grid.walkable(edge.cx, edge.cy - 1) || grid.walkable(edge.cx - 1, edge.cy);
        expect(edgeHeight(edge, grid)).toBe(low ? "front" : "back");
        expect(run.height).toBe(edgeHeight(edge, grid));
      }
      expect(new Set(plan.runs.map((r) => r.height))).toEqual(new Set(["front", "back"]));
    });

    /** The grid corners where the walkable outline turns: of the four cells round it, one or three are walkable. */
    const turns = new Set<string>();
    for (let vx = 0; vx <= grid.cols; vx++)
      for (let vy = 0; vy <= grid.rows; vy++) {
        const round = [grid.walkable(vx - 1, vy - 1), grid.walkable(vx, vy - 1), grid.walkable(vx - 1, vy), grid.walkable(vx, vy)];
        const n = round.filter(Boolean).length;
        if (n === 1 || n === 3) turns.add(`${vx * CELL},${vy * CELL}`);
      }
    /** The grid corners between two edges of one line and side that differ in height. */
    const steps = new Set<string>();
    for (const e of plan.edges) {
      const [dx, dy] = e.wallSide === "north" || e.wallSide === "south" ? [1, 0] : [0, 1];
      const next = heightAt(e.cx + dx, e.cy + dy, e.wallSide);
      if (next === undefined || next === edgeHeight(e, grid)) continue;
      // the corner the two edges share: the line's end of the first cell
      const line = e.wallSide === "south" ? e.cy : e.wallSide === "north" ? e.cy + 1 : e.wallSide === "east" ? e.cx : e.cx + 1;
      steps.add(dx ? `${(e.cx + 1) * CELL},${line * CELL}` : `${line * CELL},${(e.cy + 1) * CELL}`);
    }

    it("stands one post at every run end and nowhere else: where the walkable outline turns, and where a straight wall changes height", () => {
      const ends = new Set(plan.runs.flatMap((r) => [r.from, r.to]).map((p) => `${p.x},${p.y}`));
      const corners = plan.posts.map((p) => `${p.corner.x},${p.corner.y}`);
      expect(new Set(corners).size).toBe(corners.length);
      expect(new Set(corners)).toEqual(ends);
      expect(ends).toEqual(new Set([...turns, ...steps]));
      expect(steps.size).toBeGreaterThan(0);
      // never at a turn: the two cells such a corner lies between face the same way
      for (const key of steps) expect(turns.has(key)).toBe(false);
    });

    it("ends the room's wall at each jamb of every doorway, the two jambs the opening's walkable width apart", () => {
      // an opening: the cells of one room side, one after another, where another region meets it
      const sides: [EdgeSide, number, number][] = [
        ["north", 0, -1],
        ["south", 0, 1],
        ["west", -1, 0],
        ["east", 1, 0],
      ];
      let openings = 0;
      for (const region of grid.regions.filter((r) => r.kind === "room"))
        for (const r of region.cells)
          for (let cx = r.x; cx < r.x + r.w; cx++)
            for (let cy = r.y; cy < r.y + r.h; cy++)
              for (const [wallSide, dx, dy] of sides) {
                const [sx, sy] = dx ? [0, 1] : [1, 0];
                const mine = (i: number) => grid.region(cx + i * sx, cy + i * sy) === region.id;
                const beyond = (i: number) => grid.region(cx + i * sx + dx, cy + i * sy + dy);
                const open = (i: number) => mine(i) && beyond(i) !== 0 && beyond(i) !== region.id;
                const shut = (i: number) => mine(i) && beyond(i) === 0;
                if (!open(0) || open(-1)) continue;
                let n = 1;
                while (open(n)) n++;
                openings++;
                // the room side's line, and the opening's two ends along it
                const line = (dx ? cx + (dx > 0 ? 1 : 0) : cy + (dy > 0 ? 1 : 0)) * CELL;
                const from = (dx ? cy : cx) * CELL;
                const to = from + n * CELL;
                expect(runOn(plan, wallSide, line, from)).toBeUndefined();
                // where the room's side goes on past the opening, its wall ends exactly at the jamb
                const axis = dx ? "y" : "x";
                if (shut(-1)) expect(runOn(plan, wallSide, line, from - CELL)?.to[axis]).toBe(from);
                if (shut(n)) expect(runOn(plan, wallSide, line, to)?.from[axis]).toBe(to);
              }
      expect(openings).toBeGreaterThan(0);
    });

    it("is the same plan however the map's walls are merged", () => {
      // one wall per cell, and the cells merged column by column, against the server's rows
      const each = cells.map((key, i) => {
        const [cx, cy] = key.split(",").map(Number);
        return { entity_id: `c-${i}`, position: { x: cx * CELL, y: cy * CELL }, width: CELL, height: CELL };
      });
      const isWall = new Set(cells);
      const columns: WallState[] = [];
      for (let cx = 0; cx < grid.cols; cx++)
        for (let cy = 0; cy < grid.rows; cy++) {
          if (!isWall.has(`${cx},${cy}`)) continue;
          const from = cy;
          while (isWall.has(`${cx},${cy + 1}`)) cy++;
          columns.push({
            entity_id: `k-${columns.length}`,
            position: { x: cx * CELL, y: from * CELL },
            width: CELL,
            height: (cy - from + 1) * CELL,
          });
        }
      for (const merged of [each, columns]) {
        const other = wallPlan(merged, grid, THICK);
        expect(other.edges).toEqual(plan.edges);
        expect(other.runs.map(shape)).toEqual(plan.runs.map(shape));
        expect(other.posts.map(({ corner, at: place, height }) => ({ corner, at: place, height }))).toEqual(
          plan.posts.map(({ corner, at: place, height }) => ({ corner, at: place, height })),
        );
      }
    });
  });
});

describe("sameRegions: a floor map re-sent (FS-5FZ4J §J R56)", () => {
  const a = [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 5, 1)];
  it("should hold the same regions in another order the same", () => expect(sameRegions(a, [...a].reverse())).toBe(true));
});

describe("a shut secret door's cells in the wall plan (FS-5FZ4J §F R37, §J R51)", () => {
  // room A over 1–4 × 1–4, a corridor over 5–10 × 2, room B (the hidden room) over 11–13 × 1–4.
  // The server's walls are the whole floor's shell; with the door shut its map leaves B out and
  // cuts the door's cell (10, 2) from the corridor: a cell no wall covers, facing the corridor.
  const whole = floor(15, 6, [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 6, 1), room(3, 11, 1, 3, 4)]);
  const walls = serverWalls(whole);
  const shut = floor(15, 6, [room(1, 1, 1, 4, 4), corridor(2, 5, 2, 5, 1)]);

  it("should draw the cut cell as wall, facing the corridor's dead end, owned by a wall beside it", () => {
    const plan = wallPlan(walls, shut, THICK);
    const door = plan.edges.filter((e) => e.cx === 10 && e.cy === 2);
    expect(door.map((e) => e.wallSide)).toEqual(["east"]);
    const run = plan.runs.find((r) => r.wallSide === "east" && r.from.x === 10 * CELL && r.from.y <= 2 * CELL && r.to.y >= 3 * CELL);
    expect(run).toBeDefined();
    expect(walls.map((w) => w.entity_id)).toContain(run!.wallId);
  });

  it("should draw the door open as a doorway once the map is whole: no wall on its cell", () => {
    const plan = wallPlan(walls, whole, THICK);
    expect(plan.edges.some((e) => e.cx === 10 && e.cy === 2)).toBe(false);
  });
});

describe("a dungeon floor's walls drawn on their edges (FS-XK2B6 §A–§D)", () => {
  const grid = new RegionGrid(fixture as DungeonMap);
  const walls = (fixture as { walls: WallState[] }).walls;
  const plan = wallPlan(walls, grid, THICK);
  const { pieces } = dungeonWalls(plan, grid, 41, MASONRY_WALLS);
  /** Each run with the pieces cut from it. */
  const byRun = plan.runs.map((run) => ({ run, own: dungeonWalls({ edges: [], runs: [run], posts: [] }, grid, 41, MASONRY_WALLS).pieces }));
  const across = (axis: WallAxis) => (axis === "x" ? "y" : "x");

  it("cuts every run into two whole pieces per cell, none past a run's end, no two of the floor at one place", () => {
    expect(byRun.flatMap(({ own }) => own)).toEqual(pieces);
    for (const { run, own } of byRun) {
      expect(own).toHaveLength((2 * (run.to[run.axis] - run.from[run.axis])) / CELL);
      own.forEach((p) => {
        expect([p.keep, p.axis, p.height, p.wallId]).toEqual([1, run.axis, run.height, run.wallId]);
        expect(p.at[run.axis]).toBeLessThan(run.to[run.axis]);
      });
    }
    expect(new Set(pieces.map((p) => `${p.at.x},${p.at.y}`)).size).toBe(pieces.length);
  });

  it("draws a lit kind only on a back edge facing a room, and some there", () => {
    let sconces = 0;
    for (const { run, own } of byRun)
      for (const p of own) {
        if (!p.sheet.includes("sconce")) continue;
        sconces++;
        expect(p.sheet).toMatch(/^tower_wall_back_sconce_[xy]$/);
        expect(edgeLit({ ...grid.cellOf(p.at), wallSide: run.wallSide }, grid)).toBe(true);
      }
    expect(sconces).toBeGreaterThan(0);
    // a back edge that may hold none has no sconce, and every other kind
    const dark = byRun.filter(({ run }) => run.height === "back").flatMap(({ run, own }) => own.filter((p) => !edgeLit({ ...grid.cellOf(p.at), wallSide: run.wallSide }, grid)));
    expect(dark.length).toBeGreaterThan(0);
    expect(new Set(dark.map((p) => p.sheet.split("_")[3]))).toEqual(new Set(["plain", "pillar", "banner", "cobweb"]));
  });

  it("sorts a body pressed against any wall, anywhere along any piece, behind the piece when the wall cell lies south or east of the edge and in front of it otherwise (ADR-0074)", () => {
    const key = (p: { x: number; y: number }) => p.x + p.y;
    for (const { run, own } of byRun) {
      const behind = run.wallSide === "south" || run.wallSide === "east";
      // a body of radius 20 against the wall's face, on the walkable side of the line
      const line = run.from[across(run.axis)] + (behind ? -20 : 20);
      for (const p of own)
        for (const d of [-20, -10, 0, 10, 19.9]) {
          const body = run.axis === "x" ? { x: p.at.x + d, y: line } : { x: line, y: p.at.y + d };
          const { cx, cy } = grid.cellOf(body);
          expect(grid.walkable(cx, cy)).toBe(true);
          expect(key(body) < key(p.depthAt)).toBe(behind);
          expect(key(body)).not.toBe(key(p.depthAt));
        }
    }
  });
});

describe("where a dungeon floor has ground (FS-XK2B6 §E)", () => {
  // a room 2×2 at (3, 3): its shell is the ring around it, diagonals included
  const grid = floor(8, 8, [room(1, 3, 3, 2, 2)]);

  it.each([
    ["a walkable cell", true, mid(3, 3)],
    ["off the floor", false, { x: -40, y: 200 }],
  ] as const)("%s: %s", (_name, ground, at) => {
    expect(grid.hasGround(at)).toBe(ground);
  });
});

describe("a dungeon floor's rooms, for its dressing (FS-KE075 §H.47)", () => {
  /** The levelgen golden (dungeon_seed_20261106) as a floor map: its size, cells, regions, walls. */
  const golden = new RegionGrid(fixture as DungeonMap);

  it("finds a room's doorways where a corridor meets it, as the generator placed them", () => {
    // each room's doorways, as the golden's `rooms[].doorways` lists them
    for (const { rect, doorways } of layout.rooms) {
      const got: string[] = [];
      for (let cx = rect.x; cx < rect.x + rect.w; cx++)
        for (let cy = rect.y; cy < rect.y + rect.h; cy++) if (golden.doorway(cx, cy)) got.push(`${cx},${cy}`);
      expect(new Set(got)).toEqual(new Set(doorways.map(({ x, y }) => `${x},${y}`)));
    }
  });

  describe("where a room's dressing may stand", () => {
    // a room 6×6 at (2, 2) with a corridor leaving its east side at rows 4–5: doorways (7, 4), (7, 5)
    const grid = floor(16, 10, [room(1, 2, 2, 6, 6), corridor(2, 8, 4, 6, 2)]);
    const [inRoom] = dressingRooms(grid);
    const square = (cx: number, cy: number, side = 20) => ({
      x: (cx + 0.5) * CELL - side / 2,
      y: (cy + 0.5) * CELL - side / 2,
      width: side,
      height: side,
    });

    it.each([
      ["wholly in the room, clear of its doorways", true, square(3, 3)],
      ["in a corridor", false, square(10, 4)],
      ["on a doorway", false, square(7, 4)],
      ["two cells from a doorway", true, square(5, 4)],
    ] as const)("%s: %s", (_name, clear, sq) => {
      expect(inRoom.clear(sq)).toBe(clear);
    });
  });
});

describe("isDungeon (FS-KE075 §F.31, §H)", () => {
  it.each([
    ["a map with a cell size and regions", true, { cell_size: 80, regions: [room(1, 1, 1, 2, 2)] }],
    ["a floor of buildings: no cell size, no regions", false, {}],
  ] as const)("%s: %s", (_name, dungeon, map) => {
    expect(isDungeon(map)).toBe(dungeon);
  });
});

describe("a shaped room's walls (FS-KE075 §Change: Room variety R86)", () => {
  /** A room's region from a mask of its rows ('.' floor, '#' cut), its top-left at (x, y): one rect a floor cell. */
  const shaped = (id: number, x: number, y: number, rows: string[]): FloorRegion => ({
    id,
    kind: "room",
    cells: rows.flatMap((row, dy) =>
      [...row].flatMap((ch, dx) => (ch === "." ? [{ x: x + dx, y: y + dy, w: 1, h: 1 }] : [])),
    ),
  });
  // a pillared 7 × 6 hall at (2, 2) and an L 5 × 5 at (12, 2) notched north-west
  const grid = floor(20, 10, [
    shaped(1, 2, 2, [".......", "..#.#..", ".......", ".......", "..#.#..", "......."]),
    shaped(2, 12, 2, ["##...", "##...", ".....", ".....", "....."]),
  ]);
  const plan = planOf(grid);
  const edgesAt = (cx: number, cy: number) => plan.edges.filter((e) => e.cx === cx && e.cy === cy);

  it("stands the pillar at (4, 3) as a wall cell on its own: an edge on each of its four sides", () => {
    expect(edgesAt(4, 3).map((e) => e.wallSide).sort()).toEqual(["east", "north", "south", "west"]);
  });

  it("walls every cut cell that touches the floor, on every face it shows to the floor", () => {
    for (let cx = 0; cx < grid.cols; cx++)
      for (let cy = 0; cy < grid.rows; cy++) {
        if (grid.walkable(cx, cy)) continue;
        const faces = [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ].filter(([dx, dy]) => grid.walkable(cx + dx, cy + dy)).length;
        expect(edgesAt(cx, cy), `cell (${cx}, ${cy})`).toHaveLength(faces);
      }
  });

  it("dresses a quiet room as its floor map names it, the rest not", () => {
    const rooms = dressingRooms(grid, new Set([2]));
    expect(rooms.map((r) => [r.id, r.quiet])).toEqual([
      [1, false],
      [2, true],
    ]);
  });
});
