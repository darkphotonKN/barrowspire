import { describe, expect, it } from "vitest";
import { palette } from "@/utils/canvasPalette";
import {
  WorldMinimap,
  type MinimapMark,
  type MinimapPicture,
  type MinimapStage,
} from "./minimap";

// FS-P0HSP §A.4, §B, §E (I-P0HSP-1): the run's minimap drawing a world's plan: one look, one set
// of modes, the plan in place of a dungeon floor's region grid.

type Call = { name: string; args: unknown[] };

/** A stand-in for `this.add.graphics()`: records each call, in order. */
function fakeGraphics() {
  const calls: Call[] = [];
  const g = {
    calls,
    visible: true,
    depth: 0,
    scrollFactor: 1,
    position: { x: 0, y: 0 },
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
    setPosition: (x: number, y: number) => ((g.position = { x, y }), g),
    setDepth: (d: number) => ((g.depth = d), g),
    setScrollFactor: (f: number) => ((g.scrollFactor = f), g),
    setVisible: (v: boolean) => ((g.visible = v), g),
    destroy: () => {
      g.destroyed = true;
    },
  });
}

/** The scene as the minimap asks it: its graphics and vignette images, in the order made. */
function fakeStage() {
  const made: ReturnType<typeof fakeGraphics>[] = [];
  const images: ReturnType<typeof fakeGraphics>[] = [];
  const stage: MinimapStage = {
    graphics: () => {
      const g = fakeGraphics();
      made.push(g);
      return g;
    },
    canvasImage: () => {
      const image = fakeGraphics();
      images.push(image);
      return image;
    },
  };
  return { stage, made, images };
}

const TOWN = { width: 2000, height: 1000 };
const SQUARE = [
  { x: 0, y: 0 },
  { x: 2000, y: 0 },
  { x: 2000, y: 1000 },
  { x: 0, y: 1000 },
];
const HOUSE = [
  { x: 1130, y: 150 },
  { x: 1430, y: 150 },
  { x: 1430, y: 390 },
  { x: 1130, y: 390 },
];
const picture = (key = "a"): MinimapPicture => ({
  key,
  ground: [SQUARE],
  solids: () => [HOUSE],
  lines: [{ closed: true, points: SQUARE }],
  marks: [],
});

describe("WorldMinimap (FS-P0HSP §A.4, §B)", () => {
  it("should redraw the map only when its key changes, not as the party moves (§A.4; FS-56CKV §A.8)", () => {
    const { stage } = fakeStage();
    const map = new WorldMinimap(stage, TOWN);
    map.show(picture("a"));
    map.show(picture("a"));
    map.party({ self: { x: 500, y: 500 }, allies: [] });
    map.party({ self: { x: 900, y: 500 }, allies: [] });
    map.show(picture("a"));
    expect(map.redraws).toBe(1);
    map.show(picture("b"));
    expect(map.redraws).toBe(2);
  });
});

// FS-P0HSP §C.19 (I-P0HSP-2): marks that would overlap are set side by side, and marks that do not
// overlap stay where they stand.
describe("WorldMinimap marks (FS-P0HSP §C)", () => {
  type Box = { x: number; y: number; right: number; bottom: number };
  /** Each mark the marks layer drew, in order: its ring's box. */
  function glyphs(calls: Call[]): Box[] {
    const out: Box[] = [];
    let colour = -1;
    for (const c of calls) {
      if (c.name === "fillStyle") {
        colour = c.args[0] as number;
        if (colour === palette.markerStroke) out.push({ x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity });
      }
      if (c.name !== "fillRect" || colour !== palette.markerStroke) continue;
      const [x, y, w, h] = c.args as number[];
      const box = out[out.length - 1];
      box.x = Math.min(box.x, x);
      box.y = Math.min(box.y, y);
      box.right = Math.max(box.right, x + w);
      box.bottom = Math.max(box.bottom, y + h);
    }
    return out;
  }
  const marked = (marks: MinimapMark[]) => {
    const { stage, made } = fakeStage();
    const map = new WorldMinimap(stage, TOWN);
    map.show({ ...picture(), marks });
    return glyphs(made[1].drawn());
  };
  const SPREAD = [
    { kind: "tower", at: { x: 400, y: 200 } },
    { kind: "teleport", at: { x: 1700, y: 200 } },
    { kind: "chest", at: { x: 900, y: 500 } },
    { kind: "bag", at: { x: 1300, y: 300 } },
    { kind: "lozenge", at: { x: 1500, y: 800 } },
  ] as MinimapMark[];

  // the stash chest (1180, 245) and the Quartermaster (1280, 270): 5 × 4 px apart on the normal map
  const STASH_AND_QUARTERMASTER = [
    { kind: "bag", at: { x: 1280, y: 270 } },
    { kind: "chest", at: { x: 1180, y: 245 } },
  ] as MinimapMark[];

  it("should set two marks that would overlap side by side on one row, chest then bag, with no overlap", () => {
    const [bag, chest] = marked(STASH_AND_QUARTERMASTER);
    expect(chest.bottom).toBe(bag.bottom);
    expect(bag.x - chest.x).toBeGreaterThanOrEqual(9);
  });

  it("should leave marks that do not overlap where they stand", () => {
    const apart = marked(SPREAD);
    const alone = SPREAD.map((m) => marked([m])[0]);
    apart.forEach((b, i) => expect([b.x, b.y]).toEqual([alone[i].x, alone[i].y]));
  });
});
