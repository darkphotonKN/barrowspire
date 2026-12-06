/**
 * A mystery wall's look (FS-36KZS §F R37, CONTEXT.md "Mystery wall"): a section of the room's wall
 * in the floor's wall theme. Undetected it is rock and drawn as rock: the server sends nothing of
 * it, so nothing is drawn here. Detected and shut, a hairline seam outlines the section; while the
 * player's timed interact shifts it, cracks spread across it with the timed interact's progress and
 * dust sifts down from them; on opening, the section sinks into the floor in a short animation, then
 * is gone, the re-sent floor map showing the chamber behind it. Under reduced motion there is no
 * dust and no sink: the section is simply gone on opening.
 *
 * The section is the wall's own pieces: a copy of each wall piece in the wall's row stands over it,
 * unseen while the wall itself shows, so the open bar and the hide rule have the section's sprites to
 * read; when the wall opens the copies show and sink, outliving the real pieces the re-sent map
 * takes away. The seam, the cracks and the dust are drawn in code over them, from tokens.
 *
 * `seal.ts` hands each detected mystery wall here in place of the secret door's cracks: the reveal,
 * the minimap's marks and the timed interact's bar read nothing of this module, so the look swaps
 * without touching them. It drives the scene through {@link MysteryWallStage}, so it is tested
 * without a canvas.
 */

import { WORLD_PX_PER_TILE, worldToScreen, type Point } from "@/render/iso/projection";
import { palette } from "@/utils/canvasPalette";
import { BAKE } from "./bake";
import type { WallFace } from "./seal";

/** The look's state: the seam on a detected shut wall, worked while shifted, sinking once open, then gone. */
export type MysteryWallLook = "seam" | "worked" | "sinking" | "gone";

/** How long the section takes to sink into the floor once the wall opens: short, ms. */
export const SINK_MS = 900;

/** A detected mystery wall as `seal.ts` hands it over: its id, whether it is open, and the wall pieces standing in its row. */
export interface MysteryWallWire<F extends WallFace = WallFace> {
  entityId: string;
  open: boolean;
  faces: readonly F[];
}

/** The player's own timed interact on a mystery wall (`target_kind` `shift`), as the server counts it. */
export interface MysteryWallWorked {
  entityId: string;
  elapsed: number;
  duration: number;
}

/** The slice of Phaser's Graphics the look paints with. */
export interface WallPainter {
  clear(): unknown;
  lineStyle(width: number, color: number, alpha?: number): unknown;
  lineBetween(x1: number, y1: number, x2: number, y2: number): unknown;
  fillStyle(color: number, alpha?: number): unknown;
  fillRect(x: number, y: number, width: number, height: number): unknown;
  setVisible(visible: boolean): unknown;
  destroy(): void;
}

/** What the look asks of the scene. */
export interface MysteryWallStage<S extends { destroy(): void }, F extends WallFace = WallFace> {
  /** A copy of one wall piece of the section standing just over it, unseen: the wall itself shows while it stands. */
  section(face: F): S;
  /**
   * Shows a copy lowered `drop` screen px into the floor, the part sunk below the floor cut away; at
   * 0 it stands shown in the wall's place, the wall's own pieces gone ahead of the open.
   */
  sink(sprite: S, face: F, drop: number): void;
  /** The section's code-drawn overlay (seam, cracks, dust) in screen px, sorted just over the piece sorting by `depthAt`. */
  overlay(depthAt: Point): WallPainter;
  /** Whether a copy is shown by the hide rule: the overlay shows and hides with its section. */
  shown(sprite: S): boolean;
}

/** One crack's stroke in the section's own space: `u` along it from end to end, `v` up it from the floor, each 0..1. */
export interface CrackStroke {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Screen px: wider at the crack's root. */
  width: number;
}

/** One grain of dust in the section's own space, how strongly it shows, and its size in screen px. */
export interface DustMote {
  u: number;
  v: number;
  alpha: number;
  size: number;
}

/** What one frame of the look paints. */
export interface WallFrame {
  seam: boolean;
  cracks: readonly CrackStroke[];
  dust: readonly DustMote[];
  /** How far the section has sunk, 0 standing to 1 gone below the floor. */
  sink: number;
}

/** How many cracks run from the seam and the floor, and how many strokes each spreads in. */
const CRACKS = 5;
const CRACK_STEPS = 5;
/** Grains sifting at once while the wall is worked, and kicked up along the floor as it sinks. */
const MOTES = 10;
/** Screen px a copy sinks past the wall's height, so its top face goes under too. */
const SINK_OVER = 16;

/** One frame of the look: its state, the wall's seed, the timed interact's progress, the sink's time, and the clock. */
export function wallFrame(
  look: MysteryWallLook,
  at: { seed: number; progress: number; sunkMs: number; clockMs: number; reducedMotion: boolean },
): WallFrame {
  switch (look) {
    case "seam":
      return { seam: true, cracks: [], dust: [], sink: 0 };
    case "worked":
      return {
        seam: true,
        cracks: cracksAt(at.seed, at.progress),
        dust: at.reducedMotion ? [] : siftingDust(at.seed, at.clockMs),
        sink: 0,
      };
    case "sinking": {
      const share = Math.min(1, Math.max(0, at.sunkMs / SINK_MS));
      // it eases in: the stone gives slowly, then drops
      return { seam: false, cracks: [], dust: at.reducedMotion ? [] : sinkingDust(at.seed, share), sink: share * share };
    }
    case "gone":
      return { seam: false, cracks: [], dust: [], sink: 1 };
  }
}

interface Held<S, F> {
  look: MysteryWallLook;
  faces: readonly F[];
  sections: S[];
  painter?: WallPainter;
  seed: number;
  /** The timed interact's share done, run on between broadcasts so the cracks spread smoothly. */
  progress: number;
  duration: number;
  sunkMs: number;
}

export class MysteryWallSet<S extends { destroy(): void }, F extends WallFace = WallFace> {
  private readonly walls = new Map<string, Held<S, F>>();
  private clockMs = 0;

  constructor(
    private readonly stage: MysteryWallStage<S, F>,
    private readonly options: { reducedMotion: boolean },
  ) {}

  /**
   * Make the look match the broadcast: each detected mystery wall listed, and the player's own
   * timed interact if it shifts one. A wall whose row's pieces are gone while it is still shut (the
   * floor map is re-sent mid-tick, ahead of the state that opens it) shows its section standing in
   * their place, so the row never gapes, and it sinks when the open arrives.
   */
  sync(walls: readonly MysteryWallWire<F>[], worked: MysteryWallWorked | undefined): void {
    const present = new Set(walls.map((w) => w.entityId));
    for (const [id, held] of this.walls) {
      if (present.has(id)) continue;
      this.drop(held);
      this.walls.delete(id);
    }
    for (const wire of walls) {
      let held = this.walls.get(wire.entityId);
      if (!held) {
        held = this.lay(wire.entityId, wire.open ? [] : wire.faces);
        // first seen open (a reconnect): its chamber is the map's already, and nothing sinks
        if (wire.open) held.look = "gone";
        this.walls.set(wire.entityId, held);
      }
      if (held.look === "gone" || held.look === "sinking") continue;
      if (!wire.open && wire.faces.length > 0 && !sameFaces(held.faces, wire.faces)) this.relay(held, wire.faces);
      // the real pieces gone ahead of the open: the copies stand in for them
      if (wire.faces.length === 0) this.standIn(held);
      if (wire.open) {
        this.open(held);
        continue;
      }
      const mine = worked?.entityId === wire.entityId && worked.duration > 0 ? worked : undefined;
      held.look = mine ? "worked" : "seam";
      held.progress = mine ? Math.min(1, Math.max(0, mine.elapsed / mine.duration)) : 0;
      held.duration = mine?.duration ?? 0;
      this.paint(held);
    }
  }

  /** A frame gone, `dtMs` long: the cracks run on, the dust sifts, a sinking section sinks, and each overlay follows its section's showing. */
  step(dtMs: number): void {
    this.clockMs += dtMs;
    for (const held of this.walls.values()) {
      if (held.look === "worked" && held.duration > 0) held.progress = Math.min(1, held.progress + dtMs / 1000 / held.duration);
      if (held.look === "sinking") {
        held.sunkMs += dtMs;
        if (held.sunkMs >= SINK_MS) {
          this.gone(held);
          continue;
        }
        this.sink(held);
      }
      if (held.look === "seam") this.show(held);
      else if (held.look !== "gone") this.paint(held);
    }
  }

  /** The look a listed wall shows; none for a wall not listed. */
  look(entityId: string): MysteryWallLook | undefined {
    return this.walls.get(entityId)?.look;
  }

  /** The section's copies while it stands or sinks: what the open bar stands over. */
  drawnFor(entityId: string): S[] {
    return [...(this.walls.get(entityId)?.sections ?? [])];
  }

  /** Each copy drawn, with where it stands: what the hide rule reads. */
  placed(): { readonly sprite: S; readonly pos: Point }[] {
    const out: { sprite: S; pos: Point }[] = [];
    for (const held of this.walls.values()) held.sections.forEach((sprite, i) => out.push({ sprite, pos: held.faces[i].at }));
    return out;
  }

  /** Destroy every section and overlay and forget them. */
  clear(): void {
    for (const held of this.walls.values()) this.drop(held);
    this.forget();
  }

  /** Forget everything without touching it: the scene has already destroyed its objects. */
  forget(): void {
    this.walls.clear();
  }

  private lay(entityId: string, faces: readonly F[]): Held<S, F> {
    const held: Held<S, F> = { look: "seam", faces: [], sections: [], seed: hashId(entityId), progress: 0, duration: 0, sunkMs: 0 };
    this.relay(held, faces);
    return held;
  }

  /** The section laid again over `faces`: its copies and its overlay. */
  private relay(held: Held<S, F>, faces: readonly F[]): void {
    this.drop(held);
    held.faces = [...faces];
    held.sections = faces.map((f) => this.stage.section(f));
    held.painter = faces.length > 0 ? this.stage.overlay(frontmost(faces).depthAt) : undefined;
  }

  private open(held: Held<S, F>): void {
    if (this.options.reducedMotion || held.sections.length === 0) {
      this.gone(held);
      return;
    }
    held.look = "sinking";
    held.sunkMs = 0;
    this.sink(held);
    this.paint(held);
  }

  private gone(held: Held<S, F>): void {
    this.drop(held);
    held.look = "gone";
    held.faces = [];
    held.sections = [];
    held.painter = undefined;
  }

  private frame(held: Held<S, F>): WallFrame {
    return wallFrame(held.look, {
      seed: held.seed,
      progress: held.progress,
      sunkMs: held.sunkMs,
      clockMs: this.clockMs,
      reducedMotion: this.options.reducedMotion,
    });
  }

  /** Shows the section's copies standing on the floor, unsunk: the wall's own pieces are gone. */
  private standIn(held: Held<S, F>): void {
    held.sections.forEach((sprite, i) => this.stage.sink(sprite, held.faces[i], 0));
  }

  private sink(held: Held<S, F>): void {
    const { sink } = this.frame(held);
    held.sections.forEach((sprite, i) => {
      const face = held.faces[i];
      this.stage.sink(sprite, face, sink * (wallHeight(face) + SINK_OVER));
    });
  }

  private paint(held: Held<S, F>): void {
    const painter = held.painter;
    if (!painter) return;
    painter.clear();
    paintWall(painter, sectionQuad(held.faces), this.frame(held));
    this.show(held);
  }

  private show(held: Held<S, F>): void {
    held.painter?.setVisible(held.sections.some((s) => this.stage.shown(s)));
  }

  private drop(held: Held<S, F>): void {
    for (const sprite of held.sections) sprite.destroy();
    held.painter?.destroy();
  }
}

/** A wall piece's height on screen, px: the bake's full-height back piece or its cut-away front one. */
const wallHeight = (face: WallFace): number => (face.height === "back" ? BAKE.WALL_BACK : BAKE.WALL_FRONT) * BAKE.VPX;

/** The section's face on screen: its floor line end to end, and its height. One wall row: one axis, one height. */
interface SectionQuad {
  base0: Point;
  base1: Point;
  height: number;
}

function sectionQuad(faces: readonly WallFace[]): SectionQuad {
  const { axis } = faces[0];
  const along = faces.map((f) => f.at[axis]);
  const half = WORLD_PX_PER_TILE / 2;
  const [from, to] = [Math.min(...along) - half, Math.max(...along) + half];
  const across = faces[0].at[axis === "x" ? "y" : "x"];
  const point = (a: number) => (axis === "x" ? worldToScreen(a, across) : worldToScreen(across, a));
  return { base0: point(from), base1: point(to), height: wallHeight(faces[0]) };
}

/** The piece that sorts nearest the camera: the overlay sorts just over it. */
const frontmost = <F extends WallFace>(faces: readonly F[]): F =>
  faces.reduce((a, b) => (b.depthAt.x + b.depthAt.y > a.depthAt.x + a.depthAt.y ? b : a));

/** Paints one frame over the section: the seam's joints, the cracks, and the dust. Strokes on whole px, 1 px hairlines. */
function paintWall(g: WallPainter, quad: SectionQuad, frame: WallFrame): void {
  const drop = frame.sink * quad.height;
  const at = (u: number, v: number, lowered = drop): Point => ({
    x: quad.base0.x + (quad.base1.x - quad.base0.x) * u,
    y: quad.base0.y + (quad.base1.y - quad.base0.y) * u - v * quad.height + lowered,
  });
  const line = (a: Point, b: Point, dx = 0, dy = 0) => g.lineBetween(a.x + dx, a.y + dy, b.x + dx, b.y + dy);
  if (frame.seam) {
    // the joints at the section's two ends and along its foot, each with the lip the key light catches
    const joints: [Point, Point][] = [
      [at(0, 0), at(0, 1)],
      [at(1, 0), at(1, 1)],
      [at(0, 0), at(1, 0)],
    ];
    g.lineStyle(1, palette.mysteryWallSeamLit, 0.45);
    joints.forEach(([a, b], i) => (i < 2 ? line(a, b, 1, 0) : line(a, b, 0, 1)));
    g.lineStyle(1, palette.mysteryWallSeam, 0.9);
    for (const [a, b] of joints) line(a, b);
  }
  for (const c of frame.cracks) {
    const [a, b] = [at(c.u0, c.v0), at(c.u1, c.v1)];
    g.lineStyle(1, palette.mysteryWallSeamLit, 0.3);
    line(a, b, 1, 0);
    g.lineStyle(c.width, palette.mysteryWallCrack, 0.85);
    line(a, b);
  }
  // the dust never sinks: a grain falls on, and the sink's dust banks up along the floor
  for (const m of frame.dust) {
    const p = at(m.u, m.v, 0);
    g.fillStyle(palette.mysteryWallDust, m.alpha);
    g.fillRect(Math.round(p.x), Math.round(p.y), m.size, m.size);
  }
}

/**
 * The cracks shown at `progress`: every crack's strokes in the order they spread, all the cracks a
 * stroke at a time, the last stroke drawn part way. Seeded by the wall, so every client cracks it
 * the same way, and an early crack is where a later one starts.
 */
function cracksAt(seed: number, progress: number): CrackStroke[] {
  const all = crackStrokes(seed);
  const shown = Math.min(1, Math.max(0, progress)) * all.length;
  const whole = Math.floor(shown);
  const out = all.slice(0, whole);
  const part = shown - whole;
  const next = all[whole];
  if (next && part > 0)
    out.push({ ...next, u1: next.u0 + (next.u1 - next.u0) * part, v1: next.v0 + (next.v1 - next.v0) * part });
  return out;
}

/** Every stroke of the wall's cracks in spreading order: the cracks start from the seam's ends and from the floor, and run inward. */
function crackStrokes(seed: number): CrackStroke[] {
  const rand = random(seed);
  const cracks: CrackStroke[][] = [];
  for (let k = 0; k < CRACKS; k++) {
    // from the left joint, the right joint, or the foot, in turn
    const from = k % 3;
    let u = from === 0 ? 0 : from === 1 ? 1 : 0.25 + rand() * 0.5;
    let v = from === 2 ? 0 : 0.2 + rand() * 0.6;
    const du = from === 0 ? 1 : from === 1 ? -1 : rand() < 0.5 ? -1 : 1;
    const strokes: CrackStroke[] = [];
    for (let s = 0; s < CRACK_STEPS; s++) {
      const u1 = clamp01(u + du * (0.04 + rand() * 0.08));
      const v1 = clamp01(from === 2 ? v + 0.08 + rand() * 0.14 : v + (rand() - 0.5) * 0.3);
      strokes.push({ u0: u, v0: v, u1, v1, width: s === 0 ? 2 : 1 });
      [u, v] = [u1, v1];
    }
    cracks.push(strokes);
  }
  const order: CrackStroke[] = [];
  for (let s = 0; s < CRACK_STEPS; s++) for (const strokes of cracks) order.push(strokes[s]);
  return order;
}

/** The grains sifting down the worked wall at `clockMs`: each falls from its height to the floor, fading, and starts again. */
function siftingDust(seed: number, clockMs: number): DustMote[] {
  const rand = random(seed ^ 0x9e3779b9);
  const motes: DustMote[] = [];
  for (let i = 0; i < MOTES; i++) {
    const u = 0.05 + rand() * 0.9;
    const top = 0.4 + rand() * 0.6;
    const period = 1100 + rand() * 800;
    const phase = rand() * period;
    const size = rand() < 0.3 ? 2 : 1;
    const fall = ((clockMs + phase) % period) / period;
    motes.push({ u, v: top * (1 - fall), alpha: 0.85 * (1 - fall), size });
  }
  return motes;
}

/** The dust the sinking section kicks up along the floor: low, thinning as it goes under. */
function sinkingDust(seed: number, share: number): DustMote[] {
  const rand = random(seed ^ 0x85ebca6b);
  const motes: DustMote[] = [];
  for (let i = 0; i < MOTES * 2; i++) {
    const u = rand();
    const rise = rand() * 0.25;
    motes.push({ u, v: clamp01(rise * Math.sqrt(share)), alpha: 0.9 * (1 - share), size: rand() < 0.5 ? 2 : 1 });
  }
  return motes;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Two faces lists stand the same pieces: the same spots, heights and axes, in order. */
function sameFaces(a: readonly WallFace[], b: readonly WallFace[]): boolean {
  return (
    a.length === b.length &&
    a.every((f, i) => f.at.x === b[i].at.x && f.at.y === b[i].at.y && f.height === b[i].height && f.axis === b[i].axis)
  );
}

/** A wall's id to its seed: FNV-1a, so every client draws the same cracks and dust for one wall. */
function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small seeded random (mulberry32): the same run of numbers from the same seed. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
