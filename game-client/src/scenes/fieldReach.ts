/**
 * The field's E (FS-6J5F3 §A R7, §B R15; FS-B0H2D R28's "nearest answers", extended): of everything
 * the player can reach, each within its own range, the nearest by world distance answers: the drop
 * piles, chests and sacks ({@link FieldPiles}, its own nearest, never copied), the lore objects
 * ({@link FieldLoreObjects}, within 60) and the residents ({@link FieldResidentViews}, within 80,
 * whose telling opens with nothing sent). Nothing in reach, E does nothing. Whether E may reach at all
 * (fallen, a card, the inventory or menu open) is the scene's to ask.
 */

import type { Point } from "@/render/iso";
import type { FieldLoreObjects } from "./fieldLoreObjects";
import type { FieldPiles } from "./fieldPiles";
import type { FieldResidentViews } from "./fieldResidentViews";

/** Something standing at a world point. */
type Placed = { position: Point };

/**
 * What the reach asks of each piece: its nearest within its own range, and how to reach it. The
 * field's own are {@link FieldPiles}, {@link FieldLoreObjects} and {@link FieldResidentViews}.
 */
export interface FieldReachables<P extends Placed, L extends Placed, R extends Placed = Placed> {
  piles?: { nearest(at: Point): P | undefined; interact(at: Point): boolean };
  lore?: { nearest(at: Point): L | undefined; read(piece: L): void };
  residents?: { nearest(at: Point): R | undefined; talk(resident: R): void };
}

interface Candidate {
  position: Point;
  reach(): void;
}

/** E from `at`: the nearest of the pieces' nearest answers. Whether anything was in reach. */
export function reachInField<P extends Placed, L extends Placed, R extends Placed = Placed>(
  at: Point,
  { piles, lore, residents }: FieldReachables<P, L, R>,
): boolean {
  const pile = piles?.nearest(at);
  const object = lore?.nearest(at);
  const resident = residents?.nearest(at);
  const candidates: Candidate[] = [];
  if (pile && piles) candidates.push({ position: pile.position, reach: () => piles.interact(at) });
  if (object && lore) candidates.push({ position: object.position, reach: () => lore.read(object) });
  if (resident && residents) candidates.push({ position: resident.position, reach: () => residents.talk(resident) });

  let best: Candidate | undefined;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const d = Math.hypot(at.x - candidate.position.x, at.y - candidate.position.y);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  best?.reach();
  return best !== undefined;
}
