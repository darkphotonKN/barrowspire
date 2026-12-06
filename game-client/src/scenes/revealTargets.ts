/**
 * What the reveal key outlines (FS-0CQS4 §F R33, R34): every interactable the latest state holds that
 * can still be worked, each with its id, what it is and where it is drawn (world px), and a barrier with
 * its cells, which the look outlines in place of a sprite. One pure function over the game state, as
 * `aimInteractables.ts` is: it reveals nothing the server has not sent (R32), and the look that draws it
 * (`render/world/revealLook.ts`) swaps without touching it (R35).
 *
 * What counts is what E can act on (R33's promotion default). A kind is left out by a rule, never listed
 * in: so a container of a kind this client does not know (a hidden cache before its slice) reads as a
 * chest through `placedKind`, a lore piece of a new kind (a wall clue) and a secret barrier of a new kind
 * (a secret shortcut) are listed as they arrive, with no change here.
 *
 * Phaser-free, and so is {@link inView}, the in-view rule the scene applies each frame.
 */

import type { Point } from "@/render/iso/projection";
import type { RegionGrid } from "@/render/world/dungeon";
import { regionAt } from "@/render/world/exploration";
import { holdsPlunder, type CellState, type ClientGameState } from "@/types/gameState";

/** What a revealed thing is: the run scene finds what it drew for it by this and its id. */
export type RevealKind =
  | "container"
  | "door"
  | "switch"
  | "escape_door"
  | "stairs"
  | "barrier"
  | "seal_piece"
  | "tome"
  | "altar"
  | "hallowed_altar"
  | "transfer_altar"
  | "merchant"
  | "encounter_npc"
  | "cage"
  | "cage_key"
  | "draught"
  | "way_out";

/** One thing the reveal key outlines: where it is drawn, and a barrier's cells, outlined round them (R35). */
export interface RevealTarget {
  readonly id: string;
  readonly kind: RevealKind;
  /** World px: a door's doorway middle, a barrier's first cell's centre. */
  readonly at: Point;
  readonly cells?: readonly CellState[];
}

/** The parts of a state the reveal reads. */
export type RevealState = Partial<
  Pick<
    ClientGameState,
    | "containers"
    | "doors"
    | "switches"
    | "escape_doors"
    | "stairs"
    | "stairs_down"
    | "barriers"
    | "seal_pieces"
    | "tome"
    | "altar"
    | "hallowed_altar"
    | "transfer_altar"
    | "merchant"
    | "encounter_npcs"
    | "cages"
    | "encounter_keys"
    | "book_effects"
    | "way_out"
  >
>;

/**
 * Seal pieces E works only while they are up: a lever, the bridge lever, an unlit brazier. Never the winch,
 * pulled again while its window runs to restart it and any number of times once it drops (FS-9TR4A R22, R23).
 */
const WHILE_UP: readonly string[] = ["lever", "bridge_lever", "brazier"];
/** Seal pieces E never works: pressed and pushed with the body (R33). Every other kind is listed. */
const NEVER_PIECES: readonly string[] = ["plate", "block"];
/**
 * Barriers E never works: a pit is bridged by its lever, a portcullis refuses a hand shut or open and is
 * raised by its winch (FS-9TR4A R25). Every other kind is listed while it is shut, the gate sealed or not.
 */
const NEVER_BARRIERS: readonly string[] = ["pit", "portcullis"];

const point = (p: Point): Point => ({ x: p.x, y: p.y });
const cellCentre = (c: CellState, cell: number): Point => ({ x: (c.x + 0.5) * cell, y: (c.y + 0.5) * cell });

/** Every interactable of `state` the reveal key outlines, kind by kind; `cell` is the floor's cell edge. */
export function revealTargets(state: RevealState, cell: number): RevealTarget[] {
  const out: RevealTarget[] = [];
  const add = (id: string, kind: RevealKind, at: Point) => out.push({ id, kind, at: point(at) });
  // shut, or open and still holding items or currency: chests, sacks, drop piles, a reliquary, any kind
  for (const c of state.containers ?? []) if (!c.is_open || holdsPlunder(c)) add(c.entity_id, "container", c.position);
  // a door is stored by its top-left corner: its doorway's middle is where it stands
  for (const d of state.doors ?? []) add(d.entity_id, "door", { x: d.position.x + d.width / 2, y: d.position.y + d.height / 2 });
  // a thrown switch is spent; the escape door and the stairs take E locked or sealed, refused with a line
  for (const s of state.switches ?? []) if (!s.is_activated) add(s.entity_id, "switch", s.position);
  for (const e of state.escape_doors ?? []) add(e.entity_id, "escape_door", e.position);
  for (const s of state.stairs ?? []) add(s.entity_id, "stairs", s.position);
  // the stairs down are stairs too, gathered or not (FS-2A6D8 §D R22)
  for (const s of state.stairs_down ?? []) add(s.entity_id, "stairs", s.position);
  // the shut gate, key carried or not (else `gate_sealed`), and every detected shut secret door or passage:
  // a secret barrier is sent once detected
  for (const b of state.barriers ?? []) {
    if (b.open || NEVER_BARRIERS.includes(b.kind) || b.cells.length === 0) continue;
    out.push({ id: b.entity_id, kind: "barrier", at: cellCentre(b.cells[0], cell), cells: b.cells.map((c) => ({ x: c.x, y: c.y })) });
  }
  // levers up, unlit braziers, the keys while they lie, lore pieces of any kind
  for (const p of state.seal_pieces ?? []) {
    if (NEVER_PIECES.includes(p.kind) || (WHILE_UP.includes(p.kind) && p.active)) continue;
    add(p.entity_id, "seal_piece", p.position);
  }
  if (state.tome) add(state.tome.entity_id, "tome", state.tome.position);
  // the altar until the tome burns on it, tome carried or not (else its lore line); the hallowed altar while it can be prayed at
  if (state.altar && !state.altar.burned) add(state.altar.entity_id, "altar", state.altar.position);
  if (state.hallowed_altar && !state.hallowed_altar.prayed) add(state.hallowed_altar.entity_id, "hallowed_altar", state.hallowed_altar.position);
  // the Altar of Transferring Light is never spent: a spent sending is said by its line (FS-544VP §E R28)
  if (state.transfer_altar) add(state.transfer_altar.entity_id, "transfer_altar", state.transfer_altar.position);
  if (state.merchant) add(state.merchant.entity_id, "merchant", state.merchant.position);
  // a living peaceful encounter NPC: never a caged one (its cage is the interactable), an ally or the dead
  for (const n of state.encounter_npcs ?? [])
    if (n.stance === "peaceful" && n.action !== "dead" && n.health > 0) add(n.entity_id, "encounter_npc", n.position);
  // a shut cage, key carried or not (else `cage_locked`, FS-4EC7Z §D R13)
  for (const c of state.cages ?? []) if (!c.open) add(c.entity_id, "cage", c.position);
  for (const k of state.encounter_keys ?? []) add(k.entity_id, "cage_key", k.position);
  for (const e of state.book_effects ?? []) if (e.kind === "draught") add(e.id, "draught", { x: e.x, y: e.y });
  if (state.way_out) add(state.way_out.entity_id, "way_out", state.way_out.position);
  return out;
}

/** What the in-view rule asks of the scene (R34). */
export interface RevealView {
  /** Whether world point `at` is on the camera. */
  onCamera(at: Point): boolean;
  /**
   * On a floor whose map carries regions: its grid, and whether the party's exploration holds a region
   * visible. Absent on a floor without regions (a floor of buildings), where on the camera is enough.
   */
  regions?: { grid: RegionGrid; visible(region: number): boolean };
}

/** A cell's own and its four neighbours' offsets. */
const AROUND = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * The regions a barrier stands in or borders: a gate's cells keep their region, a shut secret door's or
 * shortcut's are cut out of the map (FS-5FZ4J §F R37, FS-0CQS4 §E R29), so it is read off the walkable
 * cells round it, on either side.
 */
function regionsOf(grid: RegionGrid, cells: readonly CellState[]): Set<number> {
  const out = new Set<number>();
  for (const c of cells)
    for (const [dx, dy] of AROUND) {
      const region = grid.region(c.x + dx, c.y + dy);
      if (region !== 0) out.add(region);
    }
  return out;
}

/**
 * Whether a thing drawn at `at` is in view (R34): on the camera and, on a floor with regions, in a visible
 * region. `region` is the one `at` stands in (`regionAt`); a caller that asks every frame reads it once
 * and hands it in.
 */
export function pointInView(at: Point, view: RevealView, region = view.regions ? regionAt(view.regions.grid, at) : 0): boolean {
  if (!view.onCamera(at)) return false;
  return !view.regions || (region !== 0 && view.regions.visible(region));
}

/**
 * The targets in view (R34): on the camera and, on a floor with regions, in a visible region. A barrier
 * is in view when any of its cells is on the camera and any region it stands in or borders is visible.
 */
export function inView(targets: readonly RevealTarget[], view: RevealView, cell: number): RevealTarget[] {
  const { onCamera, regions } = view;
  const visible = (region: number) => region !== 0 && !!regions?.visible(region);
  return targets.filter((t) => {
    if (!t.cells) return pointInView(t.at, view);
    if (!t.cells.some((c) => onCamera(cellCentre(c, cell)))) return false;
    return !regions || [...regionsOf(regions.grid, t.cells)].some(visible);
  });
}
