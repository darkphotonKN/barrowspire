import { describe, expect, it } from "vitest";
import type { Point, Rect } from "@/render/iso/projection";
import golden from "./fenDressing.golden.json";
import { FEN_LOOK } from "./fieldLook";
import { FEN_DRESSING, planFenGround, planFenKeepOuts, planFenLandmarks } from "./fenDressing";
import type { GroundPiece } from "./ground";
import type { KeepOut } from "./fieldDressing";

const T = 40;
const SEED = 7;
const fen = FEN_LOOK.fen;

/** Whether a ground tile, the world square of one tile about its centre, covers `p`. */
const covers = (piece: GroundPiece, p: Point) => Math.abs(piece.at.x - p.x) <= T / 2 && Math.abs(piece.at.y - p.y) <= T / 2;
/** Points every 20 px through a rect, edges included. */
function samples(r: Rect): Point[] {
  const out: Point[] = [];
  for (let x = r.x; x <= r.x + r.width; x += 20) for (let y = r.y; y <= r.y + r.height; y += 20) out.push({ x, y });
  return out;
}
const inside = (p: Point, r: Rect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** Keep-outs of each kind as fen_map.go lays them: a crossing's pool, a chapel wall, a dead stand. */
const POOL: KeepOut = { x: 2880, y: 1380, width: 420, height: 160, dressing: "water" };
const RUIN_X: KeepOut = { x: 300, y: 1200, width: 120, height: 30, dressing: "ruin" };
const RUIN_Y: KeepOut = { x: 300, y: 1200, width: 30, height: 260, dressing: "ruin" };
const STAND: KeepOut = { x: 3200, y: 2400, width: 320, height: 240 };

describe("the Fen's dressing golden (FS-T1V3G §C R24)", () => {
  it("should be the golden fen_map.go writes, read as data, rects in the client's shape", () => {
    expect(FEN_DRESSING.boardwalks).toEqual(golden.boardwalks.map(({ x, y, w, h, axis }) => ({ x, y, width: w, height: h, axis })));
    expect(FEN_DRESSING.wisps).toEqual(golden.wisps);
    expect(FEN_LOOK.fen.dressing).toBe(FEN_DRESSING);
  });
});

describe("planFenGround (FS-T1V3G §C R20, R21)", () => {
  const ground = planFenGround([POOL, RUIN_X, STAND], fen);
  const planks = ground.filter((p) => p.sheet === fen.boardwalk.sheet);
  const water = ground.filter((p) => p.sheet === fen.water.sheet);

  it("should lay every golden boardwalk strip in planks, edge to edge, running along the strip's axis", () => {
    expect(golden.boardwalks.length).toBeGreaterThan(0);
    for (const strip of golden.boardwalks) {
      const rect = { x: strip.x, y: strip.y, width: strip.w, height: strip.h };
      const own = planks.filter((p) => inside(p.at, rect));
      for (const p of samples(rect)) expect(own.some((piece) => covers(piece, p)), `${strip.x},${strip.y} at ${p.x},${p.y}`).toBe(true);
      // the baked planks run along world x: a strip along y lays them mirrored
      for (const piece of own) expect(!!piece.flip, `${strip.x},${strip.y}`).toBe(strip.axis === "y");
    }
    expect(planks.every((p) => p.shade === fen.boardwalk.shade)).toBe(true);
  });

  it("should lay bog water over every water keep-out, whole in its middle and soft at its banks, and none on another kind", () => {
    for (const p of samples(POOL)) expect(water.some((piece) => covers(piece, p)), `${p.x},${p.y}`).toBe(true);
    expect(water.every((p) => inside(p.at, POOL))).toBe(true);
    const middle = water.filter((p) => p.at.x > POOL.x + T && p.at.x < POOL.x + POOL.width - T && p.at.y > POOL.y + T && p.at.y < POOL.y + POOL.height - T);
    const bank = water.filter((p) => !middle.includes(p));
    expect(middle.length).toBeGreaterThan(0);
    expect(middle.every((p) => (p.alpha ?? 1) === 1)).toBe(true);
    expect(bank.length).toBeGreaterThan(0);
    expect(bank.every((p) => (p.alpha ?? 1) < 1)).toBe(true);
  });

  it("should plan the same ground on every client", () => {
    expect(planFenGround([POOL, RUIN_X, STAND], fen)).toEqual(ground);
  });
});

describe("planFenKeepOuts: the Fen's keep-outs by kind (FS-T1V3G §C R20, R22, R24)", () => {
  it("should fringe water with reeds inside it, and never stand a wall face on it", () => {
    const { pieces } = planFenKeepOuts([POOL], fen, SEED);
    expect(pieces.length).toBeGreaterThan(0);
    expect(new Set(pieces.map((p) => p.sheet))).toEqual(new Set(fen.water.reeds));
    expect(pieces.every((p) => inside(p.at, POOL))).toBe(true);
  });

  it.each([
    ["along x", RUIN_X, "_x"],
    ["along y", RUIN_Y, "_y"],
  ])("should break a ruin %s into chapel wall pieces and rubble fitted to its rect, no roof", (_name, ruin, axis) => {
    const { pieces } = planFenKeepOuts([ruin], fen, SEED);
    const walls = pieces.filter((p) => p.sheet.startsWith("chapel_wall_"));
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((p) => p.sheet.endsWith(axis))).toBe(true);
    expect(pieces.every((p) => inside(p.at, ruin))).toBe(true);
    expect(pieces.some((p) => p.sheet.includes("roof"))).toBe(false);
  });

  it("should leave a keep-out with no kind, or one it does not know, to the dead stands", () => {
    const odd: KeepOut = { ...STAND, x: 100, dressing: "hedge" };
    const { pieces, stands } = planFenKeepOuts([POOL, RUIN_X, STAND, odd], fen, SEED);
    expect(stands).toEqual([STAND, odd]);
    expect(pieces.some((p) => inside(p.at, STAND) || inside(p.at, odd))).toBe(false);
  });

  it("should dress the same keep-outs alike on every client", () => {
    expect(planFenKeepOuts([POOL, RUIN_X, RUIN_Y], fen, SEED)).toEqual(planFenKeepOuts([POOL, RUIN_X, RUIN_Y], fen, SEED));
  });
});

describe("planFenLandmarks: wisps, grave rows and drowned houses from the golden (FS-T1V3G §C R23, R25)", () => {
  const { wisps, pieces } = planFenLandmarks(fen, SEED);

  it("should stand a wisp on every golden wisp point, and nowhere else", () => {
    expect(wisps.map((w) => w.at)).toEqual(golden.wisps);
    expect(wisps.every((w) => w.sheet === fen.wisp && !w.tall)).toBe(true);
  });

  it("should raise a grave mound on every golden grave, wet", () => {
    const mounds = pieces.filter((p) => p.sheet === fen.graves.mound);
    expect(mounds.map((p) => p.at)).toEqual(golden.graves);
    expect(mounds.every((p) => p.tint === fen.wet)).toBe(true);
    expect(pieces.some((p) => p.sheet === fen.graves.wall)).toBe(true);
  });

  it("should stand each drowned house's roof ridge and wall stumps about its golden point", () => {
    for (const house of golden.houses) {
      const near = pieces.filter((p) => Math.abs(p.at.x - house.x) <= 80 && Math.abs(p.at.y - house.y) <= 80);
      expect(near.some((p) => p.sheet === fen.drowned.ridge), `${house.x},${house.y}`).toBe(true);
      expect(near.some((p) => p.sheet.startsWith(fen.drowned.stumps)), `${house.x},${house.y}`).toBe(true);
    }
  });

  it("should plan the same landmarks on every client", () => {
    expect(planFenLandmarks(fen, SEED)).toEqual({ wisps, pieces });
  });
});
