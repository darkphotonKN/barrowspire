import { describe, expect, it } from "vitest";
import { RegionGrid, type DungeonMap } from "@/render/world/dungeon";
import fixture from "@/render/world/dungeon.fixture.json";
import { Exploration, regionAt, type ExplorationState } from "@/render/world/exploration";
import { palette } from "@/utils/canvasPalette";
import {
  MINIMAP,
  Minimap,
  minimapContent,
  minimapPanel,
  minimapProjection,
  minimapRect,
  shownStrokes,
  type MinimapFixture,
  type MinimapStage,
} from "./minimap";
import { minimapMarks } from "./minimapMarks";

// FS-SRA9J §E.19–25 (I-SRA9J-3): the top-right iso minimap of a dungeon floor.
// FS-56CKV §A (I-56CKV-1): its look, candle-lit stone in its unchanged frame.

const grid = new RegionGrid(fixture as DungeonMap);
const at = (x: number, y: number) => ({ x, y });
/** A cell's middle, in world px. */
const cellAt = (cx: number, cy: number) => at((cx + 0.5) * grid.cell, (cy + 0.5) * grid.cell);
/** Room 1 of the fixture (cells 47–54 × 20–26, a pillar at 49,22). */
const ROOM = 1;
const IN_ROOM = at(3840, 1960);
/** The fixture's switch, escape door and stairs, none of them in room 1. */
const FIXTURES: MinimapFixture[] = [
  { kind: "switch", at: at(3000, 900) },
  { kind: "escape-door", at: at(4000, 1200) },
  { kind: "stairs", at: at(1000, 1200) },
];

/** A region with no fixture in it, apart from room 1 and its group and from what the fixtures' places show: somewhere to walk to. */
const ELSEWHERE = (() => {
  const taken = new Set([ROOM, ...FIXTURES.map((f) => regionAt(grid, f.at))]);
  const seen = new Exploration(grid);
  // the escape door's corridor shows room 2 beside it, so a walk there would show nothing new
  seen.see([IN_ROOM, ...FIXTURES.map((f) => f.at)]);
  const r = grid.regions.find((g) => !taken.has(g.id) && seen.state(g.id) === "unexplored")!;
  return cellAt(r.cells[0].x, r.cells[0].y);
})();

/** A stand-in for `this.add.graphics()`: records each call, in order, as it was made. */
function fakeGraphics() {
  const calls: { name: string; args: unknown[] }[] = [];
  const g = {
    calls,
    visible: true,
    depth: 0,
    scrollFactor: 1,
    position: at(0, 0),
    destroyed: false,
    /** The calls made since the last clear. */
    drawn: () => calls.slice(calls.map((c) => c.name).lastIndexOf("clear") + 1),
  };
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push({ name, args });
      return g;
    };
  return Object.assign(g, {
    clear: record("clear"),
    fillStyle: record("fillStyle"),
    fillRect: record("fillRect"),
    fillPoints: record("fillPoints"),
    fillCircle: record("fillCircle"),
    lineStyle: record("lineStyle"),
    strokeRect: record("strokeRect"),
    beginPath: record("beginPath"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    closePath: record("closePath"),
    strokePath: record("strokePath"),
    setPosition: (x: number, y: number) => ((g.position = at(x, y)), g),
    setDepth: (d: number) => ((g.depth = d), g),
    setScrollFactor: (f: number) => ((g.scrollFactor = f), g),
    setVisible: (v: boolean) => ((g.visible = v), g),
    destroy: () => {
      g.destroyed = true;
    },
  });
}

/** A 2D canvas context as far as a canvas texture is painted: its gradients and the rects filled. */
function fakeContext() {
  type Gradient = { from: { x: number; y: number }; to: { x: number; y: number }; stops: [number, string][] };
  const gradients: Gradient[] = [];
  const rects: { x: number; y: number; w: number; h: number; fill: unknown }[] = [];
  const calls: string[] = [];
  const ctx = {
    fillStyle: undefined as unknown,
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      calls.push("createLinearGradient");
      const grad: Gradient & { addColorStop(at: number, colour: string): void } = {
        from: at(x0, y0),
        to: at(x1, y1),
        stops: [],
        addColorStop: (offset, colour) => void grad.stops.push([offset, colour]),
      };
      gradients.push(grad);
      return grad;
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      calls.push("fillRect");
      rects.push({ x, y, w, h, fill: ctx.fillStyle });
    },
  };
  return { ctx, gradients, rects, calls };
}

/** A camera-fixed image of a canvas texture, as the stage makes it. */
function fakeImage(key: string, width: number, height: number) {
  const g = fakeGraphics();
  return Object.assign(g, { key, width, height });
}

function fakeStage() {
  const made: ReturnType<typeof fakeGraphics>[] = [];
  const images: ReturnType<typeof fakeImage>[] = [];
  const painted: ReturnType<typeof fakeContext>[] = [];
  /** What the stage made, in the order it made it: the order Phaser draws a depth's objects in. */
  const order: string[] = [];
  /** Who hears the camera's frames, and a frame set up at a scroll: what the game's camera does. */
  const hearing = new Set<(scroll: { x: number; y: number }) => void>();
  const frame = (scroll: { x: number; y: number }) => {
    for (const listener of [...hearing]) listener(scroll);
  };
  const stage: MinimapStage = {
    frames: (listener) => {
      hearing.add(listener);
      return () => hearing.delete(listener);
    },
    graphics: () => {
      const g = fakeGraphics();
      made.push(g);
      order.push(`graphics${made.length - 1}`);
      return g;
    },
    canvasImage: (key, width, height, paint) => {
      const c = fakeContext();
      paint(c.ctx as unknown as CanvasRenderingContext2D, width, height);
      painted.push(c);
      const image = fakeImage(key, width, height);
      images.push(image);
      order.push("image");
      return image;
    },
  };
  return { stage, made, images, painted, order, frame, hearing };
}

/** A minimap over `on` (the fixture floor by default), with the party's exploration of it; at `renderScale` if given. */
function mapped(on: RegionGrid = grid, renderScale?: number) {
  const { stage, made, images, painted, order, frame, hearing } = fakeStage();
  const map = renderScale === undefined ? new Minimap(stage, on) : new Minimap(stage, on, () => renderScale);
  const seen = new Exploration(on);
  const show = (positions: { x: number; y: number }[], fixtures = FIXTURES) => {
    seen.see(positions);
    map.show((id) => seen.state(id), fixtures);
  };
  const [panel, marks, dots] = made;
  return { map, seen, show, panel, marks, dots, made, images, painted, order, frame, hearing };
}/** The whole px a run of `fillRect` calls covers, as "x,y" keys. */
/** The fillRect calls made in each colour, in a layer's last draw. */
/** The alpha of an `rgba(…)` stop, if it is the ink's. */
// FS-56CKV §B.9 supersedes FS-SRA9J §E.20 in part: the minimap is the column's first part, its top
describe("minimapProjection (§E.21)", () => {
  const project = minimapProjection(grid);
  const corners = [at(0, 0), at(4800, 0), at(0, 3200), at(4800, 3200)].map(project);

  it("should fit the whole floor's iso diamond inside the panel's inset, centred", () => {
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(MINIMAP.inset - 1e-9);
    expect(Math.max(...xs)).toBeLessThanOrEqual(MINIMAP.width - MINIMAP.inset + 1e-9);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(MINIMAP.inset - 1e-9);
    expect(Math.max(...ys)).toBeLessThanOrEqual(MINIMAP.height - MINIMAP.inset + 1e-9);
    // centred both ways, and filling one of them
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(MINIMAP.width);
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(MINIMAP.height);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(MINIMAP.height - MINIMAP.inset * 2);
  });

  it("should keep the world's iso directions: the origin at the top, +x down-right, +y down-left", () => {
    const [top, right, left, bottom] = corners;
    expect(top.y).toBeLessThan(right.y);
    expect(right.x).toBeGreaterThan(top.x);
    expect(left.x).toBeLessThan(top.x);
    expect(bottom.y).toBeGreaterThan(Math.max(right.y, left.y));
  });
});

describe("minimapContent (§E.22)", () => {
  const states = (visible: number[], explored: number[] = []) => (id: number): ExplorationState =>
    visible.includes(id) ? "visible" : explored.includes(id) ? "explored" : "unexplored";

  it("should hold nothing for a floor the party has not explored", () => {
    expect(minimapContent(grid, () => "unexplored", FIXTURES)).toEqual({ regions: [], fixtures: [] });
  });

  it("should hold the explored and visible regions' cells, each with its state, and no unexplored one", () => {
    const content = minimapContent(grid, states([ROOM], [2, 3]), []);
    expect(content.regions.map((r) => [r.id, r.state])).toEqual([
      [1, "visible"],
      [2, "explored"],
      [3, "explored"],
    ]);
    for (const r of content.regions) expect(r.cells).toEqual(grid.regions.find((g) => g.id === r.id)!.cells);
  });

  it("should hold the switch, escape door and stairs only once their region is explored", () => {
    const [lever, door, stairs] = FIXTURES.map((f) => regionAt(grid, f.at));
    expect(minimapContent(grid, states([ROOM]), FIXTURES).fixtures).toEqual([]);
    expect(minimapContent(grid, states([ROOM], [door]), FIXTURES).fixtures).toEqual([FIXTURES[1]]);
    expect(minimapContent(grid, states([stairs], [lever, door]), FIXTURES).fixtures).toEqual(FIXTURES);
  });

  // FS-4EC7Z §G R35, §D R14 (I-4EC7Z-6): the Cutthroats' tip tells the party where the door is; its
  // glyph stands whether or not the ground by it is explored, though its wall cell is in no region
  it("should hold a fixture the party was told of wherever it stands, explored or not", () => {
    const door: MinimapFixture = { kind: "secret-door", at: at(-500, -500), told: true };
    expect(minimapContent(grid, () => "unexplored", [door]).fixtures).toEqual([door]);
    expect(minimapContent(grid, states([ROOM]), [door]).fixtures).toEqual([door]);
  });

  it("should hold no fixture standing in no region", () => {
    const off = { kind: "stairs" as const, at: at(-500, -500) };
    expect(regionAt(grid, off.at)).toBe(0);
    expect(minimapContent(grid, () => "visible", [off]).fixtures).toEqual([]);
  });

  // FS-310T5 §C R17 (I-310T5-6): a shut secret door's cells are cut from the floor map
  it("should hold a piece whose cells lie in no region once a cell beside one of them is seen, and by its own cells' region otherwise", () => {
    // cell 55,22 is wall, beside room 1's 54,22; 57,22 is beside nothing walkable
    expect([grid.region(55, 22), grid.region(54, 22), grid.region(57, 22)]).toEqual([0, ROOM, 0]);
    const door: MinimapFixture = { kind: "secret-door", object: "secret_door", at: cellAt(56, 22), cells: [{ x: 57, y: 22 }, { x: 55, y: 22 }] };
    expect(minimapContent(grid, states([ROOM]), [door]).fixtures).toEqual([door]);
    expect(minimapContent(grid, states([2]), [door]).fixtures).toEqual([]);
    // a pit's cells are ground: its own region decides, never a neighbour's
    const pit: MinimapFixture = { kind: "pit", object: "pit", at: cellAt(48, 21), cells: [{ x: 48, y: 21 }] };
    expect(minimapContent(grid, states([ROOM]), [pit]).fixtures).toEqual([pit]);
    expect(minimapContent(grid, states([8]), [{ ...pit, cells: [{ x: 47, y: 21 }] }]).fixtures).toEqual([]);
  });
});

// FS-5FZ4J §J R56: a shut gate draws as a wall stroke while shut, as a wall does, once its corridor is seen
describe("the shut gate's wall stroke (FS-5FZ4J §J R56)", () => {
  /** A stroke across room 1's first cell row, standing in room 1. */
  const inRoom = { at: IN_ROOM, points: [at(47, 21.5), at(49, 21.5)] };
  const unseen = { at: ELSEWHERE, points: [at(0, 0.5), at(1, 0.5)] };

  it("should keep a stroke standing in a seen region, and none in an unexplored one or off the floor", () => {
    const seen = new Exploration(grid);
    seen.see([IN_ROOM]);
    expect(shownStrokes(grid, (id) => seen.state(id), [inRoom, unseen, { at: at(-500, -500), points: [] }])).toEqual([inRoom]);
  });

  it("should draw the stroke in the walls' line, and take it away when the gate opens", () => {
    const { map, panel } = mapped();
    const seen = new Exploration(grid);
    seen.see([IN_ROOM]);
    const state = (id: number) => seen.state(id);
    map.show(state, [], []);
    const without = panel.drawn().filter((c) => c.name === "lineTo").length;
    map.show(state, [], [inRoom]);
    const drawn = panel.drawn();
    expect(drawn.filter((c) => c.name === "lineTo")).toHaveLength(without + 1);
    const redraws = map.redraws;
    map.show(state, [], [inRoom]);
    expect(map.redraws).toBe(redraws);
    map.show(state, [], []);
    expect(panel.drawn().filter((c) => c.name === "lineTo")).toHaveLength(without);
  });
});

describe("Minimap (§E.19–25)", () => {
  it("should fill every explored and visible region's cells in the one fill, the two drawn the same, and nothing more for unexplored ones (FS-56CKV §A.4)", () => {
    const { map, panel, show } = mapped();
    // in room 1, then out to another region: room 1 explored, that one visible
    show([IN_ROOM]);
    show([ELSEWHERE]);
    const fills = panel.drawn().filter((c) => c.name === "fillPoints");
    const visible = map.content.regions.filter((r) => r.state === "visible");
    const explored = map.content.regions.filter((r) => r.state === "explored");
    expect(explored.map((r) => r.id)).toContain(ROOM);
    expect(visible.length).toBeGreaterThan(0);
    const cells = (rs: typeof visible) => rs.reduce((n, r) => n + r.cells.length, 0);
    expect(fills).toHaveLength(cells(visible) + cells(explored));
    // every region's cells in the one fill, explored and visible alike: the fill style in force at each fill
    let style: unknown[] = [];
    const filledIn = panel.drawn().flatMap((c) => {
      if (c.name === "fillStyle") style = c.args;
      return c.name === "fillPoints" ? [style] : [];
    });
    expect(filledIn).toEqual(Array(fills.length).fill([palette.minimapExplored, 1]));
    // every corner within the panel
    for (const { args } of fills)
      for (const p of args[0] as { x: number; y: number }[]) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(MINIMAP.width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(MINIMAP.height);
      }
  });

  it("should redraw the map only when a region's state or a found fixture changes (§E.23)", () => {
    const { map, show } = mapped();
    show([IN_ROOM]);
    const once = map.redraws;
    expect(once).toBe(1);
    // the player walks about room 1: nothing changes state
    for (const dx of [0, 40, 80, 120]) show([at(IN_ROOM.x + dx, IN_ROOM.y)]);
    expect(map.redraws).toBe(once);
    // out of the room: it is left explored, another visible
    show([ELSEWHERE]);
    expect(map.redraws).toBe(once + 1);
    // a fixture not yet found leaves the snapshot: nothing shown changes
    show([ELSEWHERE], FIXTURES.slice(1));
    expect(map.redraws).toBe(once + 1);
    // a member finds the escape door, which then leaves the snapshot
    show([ELSEWHERE, FIXTURES[1].at], FIXTURES.slice(1));
    expect(map.redraws).toBe(once + 2);
    show([ELSEWHERE, FIXTURES[1].at], FIXTURES.slice(2));
    expect(map.redraws).toBe(once + 3);
  });

  it("should redraw the map once per push of a stone block, not on each tick of its slide (FS-310T5 Edge State)", () => {
    const { map, show } = mapped();
    const block = { entity_id: "blk", kind: "block", cell: { x: 50, y: 23 }, position: cellAt(50, 23), active: false };
    const marks = (b: typeof block) => [...FIXTURES, ...minimapMarks({ seal_pieces: [b] }, grid.cell)];
    show([IN_ROOM], marks(block));
    const once = map.redraws;
    // the push lands: its cell moves on, and it slides there a tick at a time
    const moved = { ...block, cell: { x: 51, y: 23 } };
    for (const t of [0, 0.25, 0.5, 0.75, 1]) show([IN_ROOM], marks({ ...moved, position: at(block.position.x + t * grid.cell, block.position.y) }));
    expect(map.redraws).toBe(once + 1);
  });

  it("should not redraw the map when a seen region only turns visible or explored, since both are drawn the same (FS-56CKV §A.8)", () => {
    const { map, show } = mapped();
    show([IN_ROOM]);
    show([ELSEWHERE]);
    const shown = (s: "visible" | "explored") => map.content.regions.filter((r) => r.state === s).map((r) => r.id);
    expect(shown("explored")).toContain(ROOM);
    const once = map.redraws;
    // back into room 1: it turns visible and the region left explored, every one already seen
    show([IN_ROOM]);
    expect(shown("visible")).toContain(ROOM);
    expect(map.redraws).toBe(once);
  });

  it("should draw a dot per living member on its own layer, the local player distinct, and redraw it only when a dot moves a px", () => {
    const { map, dots, panel } = mapped();
    map.party({ self: IN_ROOM, allies: [at(3000, 900), at(1000, 1200)] });
    const fills = dots.drawn().filter((c) => c.name === "fillStyle").map((c) => c.args[0]);
    expect(fills.filter((c) => c === palette.markerAlly)).toHaveLength(2);
    expect(fills.filter((c) => c === palette.markerSelf)).toHaveLength(1);
    // the self dot is drawn last, over the rest, and larger
    expect(fills.at(-1)).toBe(palette.markerSelf);
    const circles = dots.drawn().filter((c) => c.name === "fillCircle");
    expect(circles.at(-1)!.args[2] as number).toBeGreaterThan(circles[1].args[2] as number);
    expect(map.dotRedraws).toBe(1);
    // the dots on whole logical px
    for (const c of circles) for (const v of c.args.slice(0, 2)) expect(Number.isInteger(v)).toBe(true);
    // a step too small to move a dot a px redraws nothing; one that does, only the dots
    map.party({ self: at(IN_ROOM.x + 1, IN_ROOM.y), allies: [at(3000, 900), at(1000, 1200)] });
    expect(map.dotRedraws).toBe(1);
    const mapCalls = panel.calls.length;
    map.party({ self: at(IN_ROOM.x + 400, IN_ROOM.y), allies: [at(3000, 900), at(1000, 1200)] });
    expect(map.dotRedraws).toBe(2);
    expect(panel.calls.length).toBe(mapCalls);
  });

  it("should draw no self dot for a local player out of play, the allies' still", () => {
    const { map, dots } = mapped();
    map.party({ allies: [at(3000, 900)] });
    const fills = dots.drawn().filter((c) => c.name === "fillStyle").map((c) => c.args[0]);
    expect(fills).not.toContain(palette.markerSelf);
    expect(fills).toContain(palette.markerAlly);
    map.party({ allies: [] });
    expect(dots.drawn().filter((c) => c.name === "fillCircle")).toEqual([]);
  });

  it("should start normal, hold a panel in the corner in normal and enlarged and none in the overlay, and go with destroy (FS-1SEF0 §A.1, §C.20)", () => {
    const { map, made, images } = mapped();
    const layers = [...made, ...images];
    expect(map.mode).toBe("normal");
    expect(map.panel).toEqual({ width: 216, height: 108 });
    map.setMode("overlay");
    expect(map.mode).toBe("overlay");
    expect(map.panel).toBeNull();
    map.setMode("normal");
    expect(map.panel).toEqual({ width: 216, height: 108 });
    map.destroy();
    expect(layers.every((g) => g.destroyed)).toBe(true);
  });
});

// FS-310T5 §D R24 (I-310T5-7): the mark under the pointer, by its seated glyph box, in logical units
describe("the mark under the pointer (FS-310T5 §D R24)", () => {
  const TRAP: MinimapFixture = { kind: "trap", object: "spike_plate", at: IN_ROOM };
  /** `fixtures` found in room 1, the map placed at the column's top in `mode`, and each one's glyph box on the HUD. */
  const hovered = (fixtures: MinimapFixture[], mode: "normal" | "enlarged" | "overlay" = "normal") => {
    const on = mapped();
    on.show([IN_ROOM], fixtures);
    on.map.setMode(mode);
    const panel = minimapPanel(mode === "overlay" ? "normal" : mode);
    const rect = minimapRect(1070, 44, panel);
    on.map.place(rect);
    const project = minimapProjection(grid, panel);
    /** Where a lone glyph's 9 × 9 box stands on the HUD: about its seat, the projected point's px. */
    const boxOf = (p: { x: number; y: number }) => {
      const m = project(p);
      return { x: rect.x + Math.round(m.x) - 4, y: rect.y + Math.round(m.y) - 4, width: 9, height: 9 };
    };
    return { ...on, rect, project, boxOf };
  };

  it.each(["normal", "enlarged"] as const)("should hit a seated trap glyph anywhere in its 9 × 9 box in the %s mode, and nothing 1 px outside", (mode) => {
    const { map, rect, boxOf } = hovered([TRAP], mode);
    const box = boxOf(TRAP.at);
    const hit = { mark: { kind: "trap", object: "spike_plate" }, box, map: rect };
    expect(map.markAt(box.x, box.y)).toEqual(hit);
    // a fractional logical point, as a pointer at render scale 1.5 gives
    expect(map.markAt(box.x + 8.5, box.y + 8.9)).toEqual(hit);
    for (const [x, y] of [
      [box.x - 0.01, box.y],
      [box.x + 9, box.y],
      [box.x, box.y - 0.5],
      [box.x, box.y + 9],
    ])
      expect(map.markAt(x, y)).toBeNull();
  });

  it("should hit nothing in the overlay, which takes no hover, wherever its glyphs stand", () => {
    const { map, boxOf } = hovered([TRAP], "overlay");
    const box = boxOf(TRAP.at);
    expect(map.markAt(box.x + 4, box.y + 4)).toBeNull();
  });

  it("should hit marks set side by side by their own seats, not where they would have stood (R20)", () => {
    const lever = FIXTURES[0];
    const trap: MinimapFixture = { kind: "trap", object: "spike_plate", at: at(lever.at.x + 20, lever.at.y) };
    const { map, show, boxOf } = hovered([]);
    show([lever.at], [trap, lever]);
    // the switch first, then the trap a glyph and a px to its right, about their mean
    const [l, t] = [boxOf(lever.at), boxOf(trap.at)];
    const x0 = Math.round((l.x + t.x) / 2 - 5);
    expect(map.markAt(x0 + 4, l.y + 4)?.mark).toEqual({ kind: "switch" });
    expect(map.markAt(x0 + 14, l.y + 4)?.mark).toEqual({ kind: "trap", object: "spike_plate" });
    expect(map.markAt(x0 + 9, l.y + 4)).toBeNull();
  });

  it("should give the later drawn where two seated boxes would both hold the point", () => {
    // two marks on one spot set side by side, a third 10 px right of the spot: the row's right glyph overlaps it
    const { project } = hovered([]);
    const unit = { x: project(at(IN_ROOM.x + 1, IN_ROOM.y - 1)).x - project(IN_ROOM).x };
    const d = 10 / unit.x;
    const third = at(IN_ROOM.x + d, IN_ROOM.y - d);
    const marks: MinimapFixture[] = [
      { kind: "lore", object: "mural", at: IN_ROOM },
      { kind: "key", object: "stair_key", at: IN_ROOM },
      { kind: "cache", object: "hidden_cache", at: third },
    ];
    const { map, boxOf } = hovered(marks);
    const [spot, right] = [boxOf(IN_ROOM), boxOf(third)];
    expect(right.x - spot.x).toBe(10);
    expect(right.y).toBe(spot.y);
    // the key stands at spot + 5, its box over x spot+5 … spot+13; the cache's from spot+10
    expect(map.markAt(spot.x + 7, spot.y + 4)?.mark.object).toBe("stair_key");
    expect(map.markAt(spot.x + 11, spot.y + 4)?.mark.object).toBe("hidden_cache");
  });

  it("should answer a point outside the placed panel without testing any mark, as it is asked on every move", () => {
    const { map, rect, boxOf } = hovered([TRAP]);
    // counts each look at the seated marks, the real list still read and written through
    let looks = 0;
    let seated = (map as unknown as { seated: unknown }).seated;
    Object.defineProperty(map, "seated", {
      get: () => (looks++, seated),
      set: (v) => (seated = v),
    });
    for (const [x, y] of [
      [0, 0],
      [rect.x - 0.01, rect.y + 4],
      [rect.x + rect.width, rect.y + 4],
      [rect.x + 4, rect.y + rect.height],
    ])
      expect(map.markAt(x, y)).toBeNull();
    expect(looks).toBe(0);
    const box = boxOf(TRAP.at);
    expect(map.markAt(box.x + 4, box.y + 4)?.mark.kind).toBe("trap");
    expect(looks).toBeGreaterThan(0);
  });

  it("should hit nothing before it is placed, or once a mark is no longer sent", () => {
    const on = mapped();
    on.show([IN_ROOM], [TRAP]);
    const project = minimapProjection(grid);
    const m = project(TRAP.at);
    expect(on.map.markAt(Math.round(m.x), Math.round(m.y))).toBeNull();
    const { map, show, boxOf } = hovered([TRAP]);
    const box = boxOf(TRAP.at);
    show([IN_ROOM], []);
    expect(map.markAt(box.x + 4, box.y + 4)).toBeNull();
  });
});

// FS-1SEF0 §B (I-1SEF0-2): the enlarged minimap, 1.5 × in the same corner, drawn at its size so
// FS-1SEF0 §C (I-1SEF0-3): the map overlay, the floor over the whole view as in Path of Exile 2:
// world-space, 1/8 of the world's projection about the followed figure, see-through, moved each
