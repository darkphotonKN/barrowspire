/**
 * The escape door's look (FS-36KZS §G R38–R40): an arched barrow doorway set into the back wall of
 * its chamber (CONTEXT.md "Mystery chamber"). Locked, a stone slab in the arch, dim runes and an iron bar
 * across; unlocked, the slab sunk, the runes lit and cold light spilling onto the chamber's floor;
 * open, as the old door's `open` frame was.
 *
 * Which way it faces is read from the floor's cells: its cell's one rock neighbour is the back wall,
 * and it faces away from it. A door with no single rock neighbour (a floor of buildings, the map not
 * yet in) is the old free-standing door, which is also the way out's look (`wayOut.ts`).
 *
 * The unlock (bar drops, slab sinks, runes light) plays the first frame this client sees the door
 * unlocked, once a run (R39): the switch and the door are on different floors and the party moves
 * together, so the unlock itself is never seen. The memory is per run, not per floor: a floor change
 * forgets an unlock half played, never one played.
 *
 * Pure: the scene draws what {@link escapeDoorArt} names.
 */

import type { Point } from "@/render/iso/projection";
import type { LightSource } from "@/render/lighting/lighting";
import { palette } from "@/utils/canvasPalette";
import type { RegionGrid } from "./dungeon";

/** Which way the door faces, away from its back wall: n = -y, e = +x, s = +y, w = -x (world). */
export type DoorFacing = "n" | "e" | "s" | "w";

/** The four sides of a cell, each with the facing of a door whose back wall is that side. */
const SIDES: readonly { dx: number; dy: number; facing: DoorFacing }[] = [
  { dx: 0, dy: -1, facing: "s" },
  { dx: 0, dy: 1, facing: "n" },
  { dx: -1, dy: 0, facing: "e" },
  { dx: 1, dy: 0, facing: "w" },
];

/**
 * The door's facing at world point `at` (its cell's centre): away from the one rock cell beside it,
 * its back wall. None when its cell does not have exactly one (no chamber around it: a door standing
 * in the open).
 */
export function escapeDoorFacing(grid: Pick<RegionGrid, "cell" | "walkable">, at: Point): DoorFacing | undefined {
  const cx = Math.floor(at.x / grid.cell);
  const cy = Math.floor(at.y / grid.cell);
  const rock = SIDES.filter(({ dx, dy }) => !grid.walkable(cx + dx, cy + dy));
  return rock.length === 1 ? rock[0].facing : undefined;
}

/**
 * Where the door sorts (ADR-0074), and on which layer. Its feet stand at `at`, its cell's centre; in
 * a full back wall (north or west) it sorts there, before its wall's pieces, which sort by their back
 * corner. In a cut-away wall (south or east, the door facing north or west) each piece sorts by its
 * front corner, the far side of its thickness: the door, standing over the wall's outer face and top,
 * sorts on the front corner of the frontmost piece across its cell (half a cell along, half a cell
 * and the wall's `thickness` across, world px) and one layer over it, so the piece never draws on it.
 */
export function escapeDoorDepth(at: Point, facing: DoorFacing | undefined, cell: number, thickness: number): { at: Point; layer: number } {
  const half = cell / 2;
  if (facing === "n") return { at: { x: at.x + half, y: at.y + half + thickness }, layer: 1 };
  if (facing === "w") return { at: { x: at.x + half + thickness, y: at.y + half }, layer: 1 };
  return { at, layer: 0 };
}

/** The door's state as the server sends it: `is_open` first, then `is_locked`. */
export type EscapeDoorLook = "locked" | "unlocked" | "open";

/** The door's look from its broadcast. */
export const escapeDoorLook = (door: { is_open: boolean; is_locked: boolean }): EscapeDoorLook =>
  door.is_open ? "open" : door.is_locked ? "locked" : "unlocked";

/** What the door shows this frame: a still look, or the unlock `progress` (0..1) through. */
export type EscapeDoorShown = { state: EscapeDoorLook } | { state: "unlocking"; progress: number };

/** How long the unlock plays, ms: short. The baked `unlock_<facing>` frames span it. */
export const UNLOCK_MS = 1000;

/**
 * The per-run memory of the unlocks played (R39), and each one playing. A door shows its broadcast
 * look, but while its unlock is owed and unseen it still looks locked, and the first frame it is
 * seen unlocked it plays the unlock, once a run; under reduced motion it simply shows unlocked.
 */
export class EscapeDoorUnlocks {
  /** The doors whose unlock has played (or begun) this run. */
  private readonly played = new Set<string>();
  /** Each unlock playing, by door, from when it began (ms). Per floor. */
  private readonly playing = new Map<string, number>();

  constructor(private readonly options: { reducedMotion: boolean }) {}

  /**
   * What door `id` shows at `nowMs`: `look` as broadcast, `seen` whether the player sees it this
   * frame (set into its wall, shown by the hide rule, out of the fog, on the camera). An unlock begun
   * plays on out of sight.
   */
  shown(id: string, look: EscapeDoorLook, seen: boolean, nowMs: number): EscapeDoorShown {
    if (look !== "unlocked") {
      this.playing.delete(id);
      return { state: look };
    }
    let began = this.playing.get(id);
    // owed and not yet seen: it still looks locked, so its unlock starts from what was last seen
    if (began === undefined && !seen && !this.played.has(id)) return { state: "locked" };
    if (began === undefined && seen && !this.played.has(id)) {
      this.played.add(id);
      if (this.options.reducedMotion) return { state: "unlocked" };
      began = nowMs;
      this.playing.set(id, began);
    }
    if (began === undefined) return { state: "unlocked" };
    const progress = (nowMs - began) / UNLOCK_MS;
    if (progress >= 1) {
      this.playing.delete(id);
      return { state: "unlocked" };
    }
    return { state: "unlocking", progress: Math.max(0, progress) };
  }

  /** The floor left: an unlock half played is not played again, nor finished. */
  leaveFloor(): void {
    this.playing.clear();
  }

  /** The run over: every unlock forgotten. */
  reset(): void {
    this.playing.clear();
    this.played.clear();
  }
}

/**
 * The arch's baked sheet (tools/bake/page/models/escapeDoor.js): per facing, a still frame for each
 * look (`locked_s`, `unlocked_s`, `open_s`) and the unlock's frames (`unlock_s`).
 */
export const ARCH_SHEET = "escape_door_arch";
/** The unlock's baked frames: the first is the locked look, the last the unlocked one. */
export const UNLOCK_FRAMES = 8;
/** The old free-standing door: a door with no back wall, and the way out (`WAY_OUT_LOOK`). */
export const FREE_STANDING_SHEET = "escape_door_x";

/** What the scene draws: a baked sheet's frame, or its own code-drawn texture with no sheet baked. */
export type EscapeDoorArt = { sheet: string; animation: string; index: number } | { placeholder: string };

/**
 * The frame the door draws for what it shows and its facing: the arch's, set into its back wall;
 * with no facing, or before the arch is baked, the free-standing door's, which has no unlock (it
 * shows unlocked meanwhile); with neither baked (`has`), the scene's own texture.
 */
export function escapeDoorArt(shown: EscapeDoorShown, facing: DoorFacing | undefined, has: (sheet: string) => boolean): EscapeDoorArt {
  if (facing && has(ARCH_SHEET)) {
    if (shown.state !== "unlocking") return { sheet: ARCH_SHEET, animation: `${shown.state}_${facing}`, index: 0 };
    const index = Math.min(UNLOCK_FRAMES - 1, Math.floor(shown.progress * UNLOCK_FRAMES));
    return { sheet: ARCH_SHEET, animation: `unlock_${facing}`, index };
  }
  const still = shown.state === "unlocking" ? "unlocked" : shown.state;
  return has(FREE_STANDING_SHEET) ? { sheet: FREE_STANDING_SHEET, animation: still, index: 0 } : { placeholder: `escape_door_${still}` };
}

/**
 * The cold pool an unlocked door stands in, from its feet (screen px), so the light out of its arch
 * reaches the chamber's floor and walls: brighter and a little wider once open; none while locked.
 * Held light, not a flame: it barely stirs. One of the floor's fixed lights, kind `escape_door`,
 * which the budget never drops. Steady per place by `seed`.
 */
export function escapeDoorLight(feet: Point, seed: number, look: EscapeDoorLook): LightSource | undefined {
  if (look === "locked") return undefined;
  const open = look === "open";
  return {
    x: feet.x,
    y: feet.y - 28,
    radius: open ? 150 : 128,
    color: palette.escapeDoorLight,
    intensity: open ? 0.7 : 0.5,
    flicker: 0.04,
    seed,
  };
}
