import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@/render/iso/projection";
import { BARRENS_CASTLE } from "./barrensRoads";
import {
  CURTAIN_SEGMENT,
  CURTAIN_THICK,
  castleBase,
  planCastleExterior,
  splitCastle,
  type CastleLook,
} from "./castleExterior";
import type { KeepOut } from "./fieldDressing";

const LOOK: CastleLook = {
  curtain: { x: "castle_curtain_x", y: "castle_curtain_y" },
  tower: "castle_tower",
  gatehouse: "castle_gatehouse",
  keep: "castle_keep",
  roof: { sheet: "castle_roof", ridges: ["x", "y", "flat"] },
  base: 0,
};
const SEED = 0x4649_4531;
const inside = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const CURTAIN_SHEETS = new Set([LOOK.curtain.x, LOOK.curtain.y]);

describe("planCastleExterior: a curtain rect alone (FS-94CK3 §E R24, R26)", () => {
  const curtain: KeepOut = { x: 0, y: 0, width: 1400, height: 1000, dressing: "castle_curtain" };
  const segments = planCastleExterior([curtain], LOOK, SEED).filter((p) => CURTAIN_SHEETS.has(p.sheet));
  /** How far `p` lies in from the rect's nearest edge. */
  const inFrom = (p: Point) => Math.min(p.x, p.y, curtain.width - p.x, curtain.height - p.y);

  it("should line all four sides with segments, x along the north and south, y along the west and east", () => {
    const north = segments.filter((p) => p.at.y < curtain.height / 2 && inFrom(p.at) === p.at.y);
    const south = segments.filter((p) => curtain.height - p.at.y === inFrom(p.at));
    const west = segments.filter((p) => p.at.x === inFrom(p.at));
    const east = segments.filter((p) => curtain.width - p.at.x === inFrom(p.at));
    for (const side of [north, south]) expect(side.every((p) => p.sheet === LOOK.curtain.x && p.animation === "variants")).toBe(true);
    for (const side of [west, east]) expect(side.every((p) => p.sheet === LOOK.curtain.y)).toBe(true);
    // 160 px a segment, no gap: as many as it takes, a touch closer where the side does not divide
    expect(north).toHaveLength(Math.ceil(curtain.width / CURTAIN_SEGMENT));
    expect(west).toHaveLength(Math.ceil(curtain.height / CURTAIN_SEGMENT));
    expect(north.length + south.length + west.length + east.length).toBe(segments.length);
  });

  it("should leave no gap along a side: every point of it within half a segment of one", () => {
    for (let x = 0; x <= curtain.width; x += 20)
      expect(segments.some((p) => p.at.y < CURTAIN_THICK && Math.abs(p.at.x - x) <= CURTAIN_SEGMENT / 2), `x ${x}`).toBe(true);
    for (let y = 0; y <= curtain.height; y += 20)
      expect(segments.some((p) => p.at.x < CURTAIN_THICK && Math.abs(p.at.y - y) <= CURTAIN_SEGMENT / 2), `y ${y}`).toBe(true);
  });

  it("should stand no segment inside the curtain, only on its edge, within the wall's thickness", () => {
    for (const p of segments) {
      expect(inside(p.at, curtain)).toBe(true);
      expect(inFrom(p.at)).toBeLessThanOrEqual(CURTAIN_THICK);
    }
  });
});

describe("planCastleExterior: the Barrens' footprint from the golden (FS-94CK3 §E R22, R24, R26)", () => {
  const pieces = planCastleExterior(BARRENS_CASTLE, LOOK, SEED);
  const curtain = BARRENS_CASTLE.find((r) => r.dressing === "castle_curtain")!;

  it("should stand a piece on every castle rect, and none off the footprint", () => {
    for (const rect of BARRENS_CASTLE) expect(pieces.some((p) => inside(p.at, rect)), JSON.stringify(rect)).toBe(true);
    for (const p of pieces) expect(BARRENS_CASTLE.some((r) => inside(p.at, r)), `${p.sheet} ${JSON.stringify(p.at)}`).toBe(true);
  });

  it("should stand a round tower on each tower rect and the gatehouse on its rect, each on the rect's middle", () => {
    const middle = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const towers = BARRENS_CASTLE.filter((r) => r.dressing === "castle_tower");
    expect(pieces.filter((p) => p.sheet === LOOK.tower).map((p) => p.at)).toEqual(towers.map(middle));
    const gatehouse = BARRENS_CASTLE.find((r) => r.dressing === "castle_gatehouse")!;
    expect(pieces.filter((p) => p.sheet === LOOK.gatehouse).map((p) => p.at)).toEqual([middle(gatehouse)]);
  });

  it("should run the curtain only between the towers and either side of the gatehouse, never under them", () => {
    const covers = BARRENS_CASTLE.filter((r) => r.dressing !== "castle_curtain");
    for (const p of pieces.filter((q) => CURTAIN_SHEETS.has(q.sheet)))
      expect(covers.some((r) => inside(p.at, r)), JSON.stringify(p.at)).toBe(false);
  });

  it("should fill the curtain's inside with the keep's mass and the inner roofs, so no ground shows within it", () => {
    const keep = pieces.filter((p) => p.sheet === LOOK.keep);
    expect(keep).toHaveLength(1);
    expect(keep[0].at).toEqual({ x: curtain.x + curtain.width / 2, y: curtain.y + curtain.height / 2 });
    const roofs = pieces.filter((p) => p.sheet === LOOK.roof.sheet);
    for (const r of roofs) expect(LOOK.roof.ridges).toContain(r.animation);
    // every point inside the wall is under the keep's 320 px block or a 160 px roof cell
    const under = (p: Point) =>
      (Math.abs(p.x - keep[0].at.x) <= 160 && Math.abs(p.y - keep[0].at.y) <= 160) ||
      roofs.some((r) => Math.abs(p.x - r.at.x) <= 80 && Math.abs(p.y - r.at.y) <= 80);
    for (let x = curtain.x + CURTAIN_THICK; x <= curtain.x + curtain.width - CURTAIN_THICK; x += 40)
      for (let y = curtain.y + CURTAIN_THICK; y <= curtain.y + curtain.height - CURTAIN_THICK; y += 40)
        expect(under({ x, y }), `${x},${y}`).toBe(true);
    // and no roof stands on the keep
    for (const r of roofs) expect(Math.abs(r.at.x - keep[0].at.x) < 160 && Math.abs(r.at.y - keep[0].at.y) < 160).toBe(false);
  });

  // FS-9PN7X's occlusion rule: each piece fades while it stands over the player (FS-94CK3 §E R25)
  it("should make every piece tall, so each joins the occluders", () => {
    expect(pieces.every((p) => p.tall)).toBe(true);
  });

  it("should lay the same castle on every client", () => {
    expect(planCastleExterior(BARRENS_CASTLE, LOOK, SEED)).toEqual(pieces);
  });
});

describe("splitCastle and castleBase (FS-94CK3 §E R22, R26)", () => {
  const grove: KeepOut = { x: 0, y: 0, width: 200, height: 120 };
  const ruin: KeepOut = { x: 400, y: 0, width: 30, height: 180, dressing: "ruin" };

  it("should take the castle's rects by kind from the wire's keep-outs, and hand the rest back in order", () => {
    const { castle, rest } = splitCastle([grove, ...BARRENS_CASTLE, ruin]);
    expect(castle).toEqual(BARRENS_CASTLE);
    expect(rest).toEqual([grove, ruin]);
    expect(splitCastle([grove])).toEqual({ castle: [], rest: [grove] });
  });

  it("should lay the dark stone base on each curtain rect only", () => {
    expect(castleBase(BARRENS_CASTLE)).toEqual([{ x: 2100, y: 1500, width: 1400, height: 1000 }]);
    expect(castleBase([])).toEqual([]);
  });
});
