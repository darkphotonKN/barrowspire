/**
 * The run's tutorial card trigger (FS-PG5A4 §E R31): the Left Alt card is due the first time, in a run, a
 * chest or a detected trap is in view by the reveal key's own rule (`revealTargets.ts`, FS-0CQS4 R34).
 *
 * A chest is a container drawn as a chest (`placedKind() === "chest"`: a reliquary and any unknown kind
 * count, a sack, drop pile or hidden cache never) that the reveal would outline (its own rule, shut or open
 * still holding plunder); a trap is any in `state.traps`, all detected (FS-5FZ4J §I R46).
 *
 * The UI scene's gate admits a card only once the account's seen cards are read, and keeps nothing it
 * refused, so the run asks on every frame its condition holds. What is watched, and the region each stands
 * in, is read once per state and floor map; a frame's judgement allocates nothing. Phaser-free.
 */

import type { Point } from "@/render/iso/projection";
import type { RegionGrid } from "@/render/world/dungeon";
import { regionAt } from "@/render/world/exploration";
import { placedKind, type ClientGameState } from "@/types/gameState";
import { pointInView, revealTargets, type RevealState, type RevealView } from "./revealTargets";

/** The parts of a state the trigger reads. */
export type RevealCardState = Pick<RevealState, "containers"> & Partial<Pick<ClientGameState, "traps">>;

/** One chest or trap watched: where it is drawn, and the region it stands in (0: none, or a floor without). */
interface Sight {
  readonly at: Point;
  readonly region: number;
}

/** The chests the reveal outlines and the detected traps of `state`, each with its region on `grid`. */
function sightsOf(state: RevealCardState, cell: number, grid: RegionGrid | undefined): Sight[] {
  const chests = (state.containers ?? []).filter((c) => placedKind(c) === "chest");
  const points = revealTargets({ containers: chests }, cell).map((t) => t.at);
  for (const t of state.traps ?? []) points.push({ x: (t.cell.x + 0.5) * cell, y: (t.cell.y + 0.5) * cell });
  return points.map((at) => ({ at, region: grid ? regionAt(grid, at) : 0 }));
}

/** Judges the Left Alt card's trigger each frame, reading what it watches afresh only as the state or the floor's map changes. */
export class RevealCardTrigger {
  private state?: RevealCardState;
  private grid?: RegionGrid;
  private sights: Sight[] = [];

  /** Whether a chest or a detected trap of `state` is in `view` now; `cell` is the floor's cell edge. */
  due(state: RevealCardState, view: RevealView, cell: number): boolean {
    const grid = view.regions?.grid;
    if (state !== this.state || grid !== this.grid) {
      this.sights = sightsOf(state, cell, grid);
      this.state = state;
      this.grid = grid;
    }
    const sights = this.sights;
    for (let i = 0; i < sights.length; i++) if (pointInView(sights[i].at, view, sights[i].region)) return true;
    return false;
  }

  /** Lets go of the last state, floor map and what was read off them: a run's stop holds nothing of it. */
  reset(): void {
    this.state = undefined;
    this.grid = undefined;
    this.sights = [];
  }
}
