import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { ArtLibrary } from "@/render/art/library";
import { MANIFEST_VERSION, type ArtManifest, type ArtSheet } from "@/render/art/manifest";
import type { LightMap, LightSource } from "@/render/lighting";
import type { WallState } from "@/types/gameState";
import { CASTLE_WALLS, planCastleWalls, type InteriorPiece } from "./castleDressing";
import { CASTLE_WALL_EASE_MS, CastleWalls, type CastleWallsPlan } from "./castleWalls";
import { FADED_ALPHA } from "./occlusion";
import { Occluders } from "./scene";

// FS-94CK3 §Change: Owner review 2026-12-06: the castle's partitions stand up round every cell but the
// player's; as the player steps into another, only the pieces whose height flips cross-fade over about
// 150 ms (OR4), fading over the player as any occluder (OR3); a hung piece shows and fades with its wall
// piece (OR6); the fixed lights go on nearest the player, within the budget (OR7).

interface Made {
  sheet: string;
  active: boolean;
  visible: boolean;
  alpha: number;
  alphaSets: number;
  bounds: number;
}

/** The slice of a Phaser scene the walls draw with, recording each sprite it makes. */
function stubScene() {
  const made: Made[] = [];
  const sprite = (_x: number, _y: number, _texture: string, frame?: string) => {
    const rec: Made = { sheet: (frame ?? "").split("/")[0], active: true, visible: true, alpha: 1, alphaSets: 0, bounds: 0 };
    made.push(rec);
    const o: Record<string, unknown> = {};
    for (const m of ["setOrigin", "setCrop", "setDepth", "setTint", "play", "setFrame"]) o[m] = () => o;
    o.setVisible = (v: boolean) => ((rec.visible = v), o);
    o.setAlpha = (a: number) => ((rec.alpha = a), rec.alphaSets++, o);
    o.destroy = () => (rec.active = false);
    Object.defineProperty(o, "active", { get: () => rec.active });
    Object.defineProperty(o, "visible", { get: () => rec.visible });
    Object.defineProperty(o, "alpha", { get: () => rec.alpha });
    o.depth = 100;
    o.getBounds = () => (rec.bounds++, { x: 0, y: 0, width: 10, height: 10 });
    return o;
  };
  return { scene: { add: { sprite } } as unknown as Phaser.Scene, made };
}

const frames = (n: number) => ({ fps: 0, loop: false, frames: [Array.from({ length: n }, () => ({ x: 0, y: 0 }))] });
const SHEET: Omit<ArtSheet, "animations"> = {
  atlas: "a",
  frameWidth: 52,
  frameHeight: 177,
  anchor: { x: 0.5, y: 0.9 },
  directions: 1,
  source: "stub",
  licence: "stub",
};
const LANTERN_RADIUS = 180;

/** The tower's wall pieces and posts, and a lit wall lantern. */
function library(): ArtLibrary {
  const sheets: Record<string, ArtSheet> = {};
  for (const kind of ["plain", "pillar", "sconce", "banner", "cobweb"])
    for (const height of ["back", "front"])
      for (const axis of ["x", "y"])
        sheets[`tower_wall_${height}_${kind}_${axis}`] = {
          ...SHEET,
          animations: { variants: frames(2) },
          ...(kind === "sconce" ? { light: { offset: { x: 0, y: -90 }, radius: 140, color: "amber", flicker: 0.3 } } : {}),
        };
  sheets.tower_post_back = { ...SHEET, animations: { default: frames(1) } };
  sheets.tower_post_front = { ...SHEET, animations: { default: frames(1) } };
  sheets.lantern = {
    ...SHEET,
    animations: { wall_s: frames(1), wall_e: frames(1) },
    light: { offset: { x: 0, y: -100 }, radius: LANTERN_RADIUS, color: "amberBright", flicker: 0.2 },
  };
  const manifest: ArtManifest = {
    version: MANIFEST_VERSION,
    tile: { width: 64, height: 32 },
    facings: [],
    atlases: { a: { image: "a.png", width: 1, height: 1, sha256: "" } },
    sheets,
  };
  return new ArtLibrary(manifest, { warn: vi.fn() });
}

// two rooms, north and south, the wall between them on the line y 200; and the north room's north wall
// on y 0, which no cell here ever cuts away
const NORTH = { x: 0, y: 0, width: 400, height: 200 };
const SOUTH = { x: 0, y: 200, width: 400, height: 200 };
const wall = (id: string, y: number): WallState =>
  ({ entity_id: id, position: { x: 0, y: y - 10 }, width: 400, height: 20, dressing: "wall" }) as WallState;
const BETWEEN = wall("between", 200);
const FAR = wall("far", 0);
const planOf = (seed: number) => planCastleWalls([BETWEEN, FAR], seed, CASTLE_WALLS, []);
/** A seed whose run between the rooms carries a sconce among its full-height pieces. */
const SEED = [...Array(400).keys()].find((seed) =>
  planOf(seed).pieces.some((p) => p.back.wallId === "between" && p.back.sheet.includes("sconce")),
)!;

function raise(plan: Partial<CastleWallsPlan> = {}, art = library()) {
  const { scene, made } = stubScene();
  const occluders = new Occluders();
  const on = new Set<LightSource>();
  const lightMap = { add: (s: LightSource) => on.add(s), remove: (s: LightSource) => on.delete(s) };
  const walls = CastleWalls.raise(scene, art, { occluders, lightMap: lightMap as unknown as LightMap }, {
    walls: [BETWEEN, FAR],
    seed: SEED,
    sheets: CASTLE_WALLS,
    cells: [NORTH, SOUTH],
    ...plan,
  });
  const tower = () => made.filter((m) => m.sheet.startsWith("tower_"));
  const shown = () => tower().filter((m) => m.visible);
  return { walls, made, occluders, on, tower, shown };
}

const NORTH_ROOM = { x: 200, y: 100 };
const SOUTH_ROOM = { x: 200, y: 300 };
/** A player behind every piece: the stub's pieces all stand over this. */
const BEHIND = { bounds: { x: 0, y: 0, width: 10, height: 10 }, depth: 0 };

describe("CastleWalls", () => {
  it("should stand every wall full height until the player is followed into a cell, each piece an occluder", () => {
    const { walls, shown, tower, occluders } = raise();
    expect(walls).not.toBeNull();
    expect(shown().length).toBeGreaterThan(0);
    expect(shown().every((m) => m.sheet.includes("_back"))).toBe(true);
    expect(occluders.size).toBe(tower().length);
  });

  it("should cut away at once the walls between the camera and the room the player is first placed in", () => {
    const { walls, shown } = raise();
    walls!.follow(NORTH_ROOM, 16);
    // the line y 200 is the north room's south wall: low; its north wall on y 0 stands
    const low = shown().filter((m) => m.sheet.includes("_front"));
    expect(low.length).toBeGreaterThan(0);
    expect(low.every((m) => m.alpha === 1)).toBe(true);
    expect(shown().filter((m) => m.sheet.includes("_back")).every((m) => m.alpha === 1)).toBe(true);
  });

  it("should cross-fade a wall that rises over about 150 ms, never popping, and keep every sprite it drew", () => {
    const { walls, made, tower } = raise();
    walls!.follow(NORTH_ROOM, 16);
    const drawn = made.length;
    const rising = tower().filter((m) => m.sheet.includes("_back") && !m.visible);
    const sinking = tower().filter((m) => m.sheet.includes("_front") && m.visible);
    expect(rising.length).toBeGreaterThan(0);
    expect(sinking.length).toBe(rising.length);

    walls!.follow(SOUTH_ROOM, 0);
    // the wall on y 200 is now the south room's north wall: its full-height face rises from nothing
    expect(rising.every((m) => m.visible && m.alpha === 0)).toBe(true);
    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS / 2);
    expect(rising.every((m) => m.alpha === 0.5)).toBe(true);
    expect(sinking.every((m) => m.visible && m.alpha === 0.5)).toBe(true);
    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS / 2);
    expect(rising.every((m) => m.alpha === 1)).toBe(true);
    expect(sinking.every((m) => !m.visible)).toBe(true);

    // back to the north room and on again: the same sprites, none destroyed, none drawn again
    walls!.follow(NORTH_ROOM, CASTLE_WALL_EASE_MS);
    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS);
    expect(made.length).toBe(drawn);
    expect(made.every((m) => m.active)).toBe(true);
  });

  it("should ease a rising wall toward the occluders' fade while the player stands behind it, never opaque over them", () => {
    const { walls, occluders, tower } = raise();
    walls!.follow(NORTH_ROOM, 16);
    occluders.update(BEHIND, 1000);
    const rising = tower().filter((m) => m.sheet.includes("_back") && !m.visible);
    walls!.follow(SOUTH_ROOM, 0);
    expect(rising.length).toBeGreaterThan(0);
    for (let t = 0; t < CASTLE_WALL_EASE_MS; t += 16) {
      walls!.follow(SOUTH_ROOM, 16);
      occluders.update(BEHIND, 16);
      expect(rising.every((m) => m.alpha <= FADED_ALPHA)).toBe(true);
    }
    expect(rising.every((m) => m.alpha === FADED_ALPHA)).toBe(true);
  });

  it("should rise and lower at once under reduced motion", () => {
    const { walls, tower } = raise({ still: true });
    walls!.follow(NORTH_ROOM, 16);
    walls!.follow(SOUTH_ROOM, 0);
    expect(tower().filter((m) => m.sheet.includes("_front")).every((m) => !m.visible)).toBe(true);
    expect(tower().filter((m) => m.sheet.includes("_back")).every((m) => m.visible && m.alpha === 1)).toBe(true);
  });

  it("should touch only the pieces whose height flips, taking each piece's bounds once", () => {
    const { walls, made, tower } = raise();
    const far = planOf(SEED).pieces.filter((p) => p.back.wallId === "far").length;
    walls!.follow(NORTH_ROOM, 16);
    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS);
    walls!.follow(NORTH_ROOM, CASTLE_WALL_EASE_MS);
    // the wall on y 0 never flips: drawn once, never eased by the walls, never hidden
    const untouched = tower().filter((m) => m.alphaSets === 0 && m.visible && m.sheet.includes("_back"));
    expect(untouched.length).toBeGreaterThanOrEqual(far);
    expect(made.every((m) => m.bounds <= 1)).toBe(true);
  });

  it("should take a sconce's light off the light-map as its wall lowers, and put it back as it rises", () => {
    const { walls, on } = raise();
    const sconces = planOf(SEED).pieces.filter((p) => p.back.wallId === "between" && p.back.sheet.includes("sconce")).length;
    expect(sconces, "the seed's run carries a sconce").toBeGreaterThan(0);
    walls!.follow(SOUTH_ROOM, 16);
    const standing = on.size;
    expect(standing).toBeGreaterThanOrEqual(sconces);
    walls!.follow(NORTH_ROOM, 16);
    expect(on.size).toBe(standing - sconces);
    walls!.follow(SOUTH_ROOM, 16);
    expect(on.size).toBe(standing);
  });

  it("should put on the light-map only the budget's worth of fixed lights, nearest the player first", () => {
    const { walls, on } = raise({ walls: [], lightCap: 1 });
    const near = { x: 20, y: 380, radius: 100, color: 0, intensity: 1, flicker: 0, seed: 1 } as LightSource;
    const far = { ...near, x: 9999 } as LightSource;
    walls!.fix(far, { x: 2000, y: 2000 });
    walls!.fix(near, { x: 20, y: 380 });
    expect(on.size, "nothing lit before the player is placed").toBe(0);
    walls!.follow({ x: 40, y: 360 }, 16);
    expect([...on]).toEqual([near]);
  });

  it("should show a hung piece while its wall stands full height and fade it with that piece, its lantern's light with it", () => {
    const lantern: InteriorPiece = {
      sheet: "lantern",
      index: 0,
      at: { x: 220, y: 240 },
      animation: "wall_s",
      tall: false,
      wall: { x: 220, y: 200 },
      decor: "lantern",
    };
    const bound: InteriorPiece = { ...lantern, at: { x: 380, y: 40 }, wall: undefined, decor: undefined };
    const { walls, made, on, occluders } = raise({ hung: [lantern, { ...lantern, sheet: "no_such_sheet" }, bound] });
    const [onWall, onBound] = made.filter((m) => m.sheet === "lantern");
    expect(made.filter((m) => m.sheet === "lantern")).toHaveLength(2);
    const lanterns = () => [...on].filter((s) => s.radius === LANTERN_RADIUS).length;

    walls!.follow(NORTH_ROOM, 16);
    expect(onWall.visible).toBe(false);
    expect(onBound.visible, "a lantern by the bounds always shows").toBe(true);
    expect(lanterns()).toBe(1);

    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS / 2);
    walls!.follow(SOUTH_ROOM, 0);
    expect(onWall.visible).toBe(true);
    expect(onWall.alpha, "rising with its piece").toBe(0.5);
    expect(lanterns()).toBe(2);

    walls!.follow(SOUTH_ROOM, CASTLE_WALL_EASE_MS);
    occluders.update(BEHIND, 1000);
    walls!.follow(SOUTH_ROOM, 16);
    expect(onWall.alpha, "faded over the player with its piece").toBe(FADED_ALPHA);
  });

  it("should be null without the tower's wall art: the scene draws its placeholder blocks", () => {
    const manifest: ArtManifest = { version: MANIFEST_VERSION, tile: { width: 64, height: 32 }, facings: [], atlases: {}, sheets: {} };
    expect(raise({}, new ArtLibrary(manifest, { warn: vi.fn() })).walls).toBeNull();
  });
});
