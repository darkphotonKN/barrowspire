import { describe, expect, it } from "vitest";
import { MysteryWallSet, SINK_MS, wallFrame, type MysteryWallStage, type WallPainter } from "./mysteryWall";
import type { WallFace } from "./seal";

type Point = { x: number; y: number };

/** A stand-in for the scene: each section copy laid, how far it was sunk, and whether it stands. */
function recording(reducedMotion = false) {
  type Copy = { at: Point; drop: number | null; destroyed: boolean; destroy(): void };
  const made: Copy[] = [];
  const painters: (WallPainter & { destroyed: boolean })[] = [];
  const stage: MysteryWallStage<Copy, WallFace> = {
    section: (face) => {
      const copy: Copy = { at: face.at, drop: null, destroyed: false, destroy: () => void (copy.destroyed = true) };
      made.push(copy);
      return copy;
    },
    sink: (copy, _face, drop) => void (copy.drop = drop),
    overlay: () => {
      const painter = {
        destroyed: false,
        clear: () => painter,
        lineStyle: () => painter,
        lineBetween: () => painter,
        fillStyle: () => painter,
        fillRect: () => painter,
        setVisible: () => painter,
        destroy: () => void (painter.destroyed = true),
      };
      painters.push(painter);
      return painter;
    },
    shown: () => true,
  };
  const set = new MysteryWallSet(stage, { reducedMotion });
  const live = () => made.filter((c) => !c.destroyed);
  return { set, made, live, painters };
}

// a chamber's wall row of two front pieces along world x, the host room south of it
const faces: WallFace[] = [
  { at: { x: 500, y: 315 }, depthAt: { x: 500, y: 320 }, axis: "x", height: "front" },
  { at: { x: 540, y: 315 }, depthAt: { x: 540, y: 320 }, axis: "x", height: "front" },
];
const ID = "mystery_wall-1";
const wall = (open = false, on: readonly WallFace[] = faces) => [{ entityId: ID, open, faces: on }];
const worked = (elapsed = 1) => ({ entityId: ID, elapsed, duration: 5 });

/** Steps the set `ms` on, a frame at a time. */
const run = (set: { step(dt: number): void }, ms: number) => {
  for (let t = 0; t < ms; t += 16) set.step(16);
};

// FS-36KZS §F R37 (I-36KZS-6): the look's own state, from the wall's and the player's timed interact's
describe("MysteryWallSet: the mystery wall's look", () => {
  it("should draw nothing for a wall not listed: undetected, it is rock and drawn as rock", () => {
    const { set, made } = recording();
    set.sync([], undefined);
    expect(set.look(ID)).toBeUndefined();
    expect(made).toHaveLength(0);
  });

  it("should show the seam on a detected shut wall, its section laid over each of its wall pieces for the open bar", () => {
    const { set, live } = recording();
    set.sync(wall(), undefined);
    expect(set.look(ID)).toBe("seam");
    expect(live().map((c) => c.at)).toEqual(faces.map((f) => f.at));
    // the wall itself shows while it stands: its copies stand over it unseen
    expect(live().every((c) => c.drop === null)).toBe(true);
    expect(set.drawnFor(ID)).toHaveLength(2);
    expect(set.placed().map((p) => p.pos)).toEqual(faces.map((f) => f.at));
  });

  it("should show it worked while the player's timed interact shifts it, and the seam again once that ends", () => {
    const { set } = recording();
    set.sync(wall(), worked());
    expect(set.look(ID)).toBe("worked");
    set.sync(wall(), { ...worked(), entityId: "another-wall" });
    expect(set.look(ID)).toBe("seam");
    set.sync(wall(), worked(2));
    set.sync(wall(), undefined);
    expect(set.look(ID)).toBe("seam");
  });

  it("should sink the section into the floor once it opens, then be gone, its copies destroyed", () => {
    const { set, live, painters } = recording();
    set.sync(wall(), worked(4.9));
    set.sync(wall(true), undefined);
    expect(set.look(ID)).toBe("sinking");
    run(set, SINK_MS / 2);
    expect(live()).toHaveLength(2);
    expect(live().every((c) => c.drop !== null && c.drop > 0)).toBe(true);
    run(set, SINK_MS);
    expect(set.look(ID)).toBe("gone");
    expect(live()).toHaveLength(0);
    expect(painters.every((p) => p.destroyed)).toBe(true);
    expect(set.drawnFor(ID)).toEqual([]);
    // later broadcasts keep it gone
    set.sync(wall(true), undefined);
    expect(set.look(ID)).toBe("gone");
    expect(live()).toHaveLength(0);
  });

  it("should show its section standing in the wall's place when the re-sent map takes its wall pieces before the open arrives, then sink it", () => {
    const { set, live } = recording();
    set.sync(wall(), worked(4.9));
    set.sync(wall(false, []), undefined);
    expect(set.look(ID)).toBe("seam");
    // the real pieces are gone: the copies show, standing on the floor, so the row never gapes
    expect(live().map((c) => c.drop)).toEqual([0, 0]);
    set.sync(wall(true, []), undefined);
    expect(set.look(ID)).toBe("sinking");
    expect(live()).toHaveLength(2);
    run(set, SINK_MS / 2);
    expect(live().every((c) => c.drop !== null && c.drop > 0)).toBe(true);
  });

  it("should lay its section again over new wall pieces in its row (the walls rebuilt)", () => {
    const { set, live } = recording();
    set.sync(wall(), undefined);
    const moved = faces.map((f) => ({ ...f, at: { x: f.at.x, y: f.at.y - 2 } }));
    set.sync(wall(false, moved), undefined);
    expect(live().map((c) => c.at)).toEqual(moved.map((f) => f.at));
  });

  it("should draw nothing for a wall first seen open (a reconnect): it never sinks", () => {
    const { set, made } = recording();
    set.sync(wall(true), undefined);
    expect(set.look(ID)).toBe("gone");
    expect(made).toHaveLength(0);
  });

  it("should drop a wall no longer listed, and everything on clear", () => {
    const { set, made, live } = recording();
    set.sync(wall(), undefined);
    set.sync([], undefined);
    expect(live()).toHaveLength(0);
    expect(set.look(ID)).toBeUndefined();
    set.sync(wall(), undefined);
    set.clear();
    expect(made.every((c) => c.destroyed)).toBe(true);
    expect(set.look(ID)).toBeUndefined();
  });

  it("should play no sink under reduced motion: the section is simply gone on opening", () => {
    const { set, live } = recording(true);
    set.sync(wall(), worked());
    set.sync(wall(true), undefined);
    expect(set.look(ID)).toBe("gone");
    expect(live()).toHaveLength(0);
  });
});

describe("wallFrame: what one frame of the look paints", () => {
  const at = { seed: 7, progress: 0, sunkMs: 0, clockMs: 400, reducedMotion: false };

  it("should paint the hairline seam alone on a detected shut wall: no cracks, no dust", () => {
    expect(wallFrame("seam", at)).toEqual({ seam: true, cracks: [], dust: [], sink: 0 });
  });

  it("should spread the cracks as the timed interact runs, with dust sifting down", () => {
    const early = wallFrame("worked", { ...at, progress: 0.2 });
    const late = wallFrame("worked", { ...at, progress: 0.8 });
    expect(early.seam).toBe(true);
    expect(early.cracks.length).toBeGreaterThan(0);
    expect(late.cracks.length).toBeGreaterThan(early.cracks.length);
    // the same wall cracks the same way on every client: the early cracks are where the late ones start
    expect(late.cracks.slice(0, 1)).toEqual(early.cracks.slice(0, 1));
    expect(early.dust.length).toBeGreaterThan(0);
    for (const m of early.dust) {
      expect(m.u).toBeGreaterThanOrEqual(0);
      expect(m.u).toBeLessThanOrEqual(1);
      expect(m.v).toBeGreaterThanOrEqual(0);
      expect(m.v).toBeLessThanOrEqual(1);
    }
  });

  it("should sift the dust downward as time runs", () => {
    const now = wallFrame("worked", { ...at, progress: 0.5, clockMs: 1000 });
    const soon = wallFrame("worked", { ...at, progress: 0.5, clockMs: 1100 });
    const fell = now.dust.filter((m, i) => soon.dust[i].v < m.v);
    expect(fell.length).toBeGreaterThan(now.dust.length / 2);
  });

  it("should play no dust under reduced motion, the cracks still spreading", () => {
    const still = wallFrame("worked", { ...at, progress: 0.6, reducedMotion: true });
    expect(still.dust).toEqual([]);
    expect(still.cracks.length).toBeGreaterThan(0);
  });

  it("should sink from nothing to the whole height over the sink, the seam and cracks gone with it", () => {
    const start = wallFrame("sinking", { ...at, sunkMs: 0 });
    const mid = wallFrame("sinking", { ...at, sunkMs: SINK_MS / 2 });
    const end = wallFrame("sinking", { ...at, sunkMs: SINK_MS });
    expect(start.sink).toBe(0);
    expect(mid.sink).toBeGreaterThan(0);
    expect(mid.sink).toBeLessThan(1);
    expect(end.sink).toBe(1);
    expect(mid.seam).toBe(false);
    expect(mid.cracks).toEqual([]);
  });
});
