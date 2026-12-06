/**
 * The run's map marks for the floor's found objects (FS-310T5 §C R16–R17, R21; CONTEXT.md "Map
 * mark"): this broadcast's fixed floor objects as minimap fixtures, each with its family's glyph,
 * the object it is (what a hover names, §D), where it stands and, for a piece cut into the walls,
 * its cells. Pure: the minimap decides which of them stand in a seen region (`minimapContent`).
 *
 * Marked: detected traps, seal pieces (mechanisms, lore stones, keys lying), barriers (the gate,
 * the portcullis, pits, detected secret doors, shortcuts and mystery walls while shut), the
 * fountain, the hallowed altar, the Altar of Transferring Light (FS-544VP §E R27), the tome while
 * it lies, the altar, cages, the cage key lying, and sensed hidden caches. Never a monster, an
 * encounter NPC, the merchant, a chest (a locked reliquary is a chest on the wire), a sack, a drop
 * pile, nor a kind this client does not know. No floor memory: an object no longer
 * sent has no mark (R21). The switch, the escape door, the way out and the stairs are the scene's,
 * as before.
 *
 * And the name a hovered mark's tip gives (§D R25): one table by object, each a starting value to
 * tune freely, with its family's name for an object this client does not know.
 */

import type { Point } from "@/render/iso/projection";
import {
  knownBarrier,
  knownSealPiece,
  knownTrap,
  type BarrierKind,
  type CellState,
  type ClientGameState,
  type SealPieceKind,
  type TrapKind,
} from "@/types/gameState";
import type { MinimapFixture } from "./minimap";

/** What of a broadcast the marks are read from. */
export type MarkSource = Partial<
  Pick<
    ClientGameState,
    "traps" | "seal_pieces" | "barriers" | "fountain" | "hallowed_altar" | "transfer_altar" | "tome" | "altar" | "cages" | "encounter_keys" | "containers"
  >
>;

/** Each seal piece's family (R18): what the player works, reads, or picks up. */
const PIECE_FAMILY: Record<SealPieceKind, MinimapFixture["kind"]> = {
  lever: "mechanism",
  plate: "mechanism",
  block: "mechanism",
  brazier: "mechanism",
  bridge_lever: "mechanism",
  winch: "mechanism",
  mural: "lore",
  shrine: "lore",
  wall_clue: "lore",
  stair_key: "key",
  reliquary_key: "key",
};

/** Each barrier's family (R18, R19): a pit apart, since nothing acts on it, so it is not amber. */
const BARRIER_FAMILY: Record<BarrierKind, MinimapFixture["kind"]> = {
  gate: "barrier",
  portcullis: "barrier",
  pit: "pit",
  secret_door: "secret-door",
  secret_shortcut: "secret-door",
  // FS-36KZS §F R34: found and opened in the wall as a secret door is
  mystery_wall: "secret-door",
};

/** The barriers marked only while shut: open, the floor map draws what they hid. */
const SHUT_ONLY: readonly BarrierKind[] = ["secret_door", "secret_shortcut", "mystery_wall"];

/** A cell's middle, world px. */
const cellMiddle = (c: CellState, cell: number): Point => ({ x: (c.x + 0.5) * cell, y: (c.y + 0.5) * cell });

/** The middle of a barrier's cells, world px: the middle of the box they span. */
function cellsMiddle(cells: readonly CellState[], cell: number): Point {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  return { x: ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * cell, y: ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * cell };
}

/**
 * The floor's found objects in `state` as map marks (R16), `cell` world px to the floor's cell. A
 * trap or a stone block stands at its cell's middle, a barrier at its cells' middle, anything else at its
 * position (none of which moves).
 * Told (R17): a trap or barrier carrying `revealed`; a secret door, shortcut or mystery wall is marked only while shut.
 */
export function minimapMarks(state: MarkSource, cell: number): MinimapFixture[] {
  const marks: MinimapFixture[] = [];
  const told = (yes: boolean) => (yes ? { told: true } : {});
  for (const t of state.traps ?? []) {
    const kind = knownTrap(t.kind);
    if (kind) marks.push({ kind: "trap", object: kind, at: cellMiddle(t.cell, cell), cells: [t.cell], ...told(t.revealed) });
  }
  for (const p of state.seal_pieces ?? []) {
    const kind = knownSealPiece(p.kind);
    if (!kind) continue;
    // a block by its cell, which moves on once per push: its position slides every tick (Edge State)
    const where = kind === "block" ? cellMiddle(p.cell, cell) : { x: p.position.x, y: p.position.y };
    marks.push({ kind: PIECE_FAMILY[kind], object: kind, at: where });
  }
  for (const b of state.barriers ?? []) {
    const kind = knownBarrier(b.kind);
    if (!kind || b.cells.length === 0) continue;
    // a secret door, shortcut or mystery wall only while shut: open, it is a passage or a chamber the floor map
    // draws (FS-0CQS4 R41, FS-4EC7Z R35, FS-36KZS §F R34)
    if (SHUT_ONLY.includes(kind) && b.open) continue;
    marks.push({ kind: BARRIER_FAMILY[kind], object: kind, at: cellsMiddle(b.cells, cell), cells: b.cells, ...told(b.revealed === true) });
  }
  const place = (kind: MinimapFixture["kind"], object: string, o: { position: Point } | undefined) => {
    if (o) marks.push({ kind, object, at: { x: o.position.x, y: o.position.y } });
  };
  place("font", "fountain", state.fountain);
  place("font", "hallowed_altar", state.hallowed_altar);
  place("font", "transfer_altar", state.transfer_altar);
  place("lore", "tome", state.tome);
  place("font", "altar", state.altar);
  for (const c of state.cages ?? []) place("barrier", "cage", c);
  for (const k of state.encounter_keys ?? []) place("key", "cage_key", k);
  // a hidden cache by its own kind only: an unknown kind is a chest's, and no chest is marked
  for (const c of state.containers ?? []) if (c.kind === "hidden_cache") place("cache", "hidden_cache", c);
  return marks;
}

/** The objects a mark names apart from its family (R25): the wire's kinds, and the way out's. */
type NamedObject =
  | TrapKind
  | SealPieceKind
  | BarrierKind
  | "way_out"
  | "cage"
  | "tome"
  | "cage_key"
  | "hidden_cache"
  | "fountain"
  | "hallowed_altar"
  | "transfer_altar"
  | "altar";

/** Each object's name (R25), in the barrow's voice. */
const OBJECT_NAMES: Record<NamedObject, string> = {
  way_out: "Way Out",
  secret_door: "Secret Door",
  spike_plate: "Spike Plate",
  dart_wall: "Dart Wall",
  fire_jet: "Fire Jet",
  tripwire: "Tripwire",
  gas_vent: "Gas Vent",
  gate: "Seal Gate",
  pit: "Chasm",
  portcullis: "Portcullis",
  secret_shortcut: "Hidden Passage",
  mystery_wall: "Shifting Wall",
  cage: "Captives' Cage",
  lever: "Lever",
  plate: "Pressure Plate",
  block: "Stone Block",
  brazier: "Brazier",
  bridge_lever: "Bridge Lever",
  winch: "Winch",
  mural: "Mural",
  shrine: "Shrine",
  wall_clue: "Scratched Stone",
  tome: "Tome of Filth",
  stair_key: "Stair Key",
  reliquary_key: "Reliquary Key",
  cage_key: "Cage Key",
  hidden_cache: "Loose Stone",
  fountain: "Healing Fountain",
  hallowed_altar: "Hallowed Altar",
  transfer_altar: "Altar of Transferring Light",
  altar: "Altar",
};

/**
 * Each family's name (R25): today's switch, escape door and stairs, which carry no object, by it;
 * the rest only for an object this client does not know.
 */
const FAMILY_NAMES: Record<MinimapFixture["kind"], string> = {
  switch: "Escape Switch",
  "escape-door": "Escape Door",
  stairs: "Stairs Up",
  // FS-2A6D8 §G R37 (copy is a starting value)
  "stairs-down": "Stairs Down",
  "secret-door": "Secret Door",
  trap: "Trap",
  barrier: "Barred Way",
  pit: "Pit",
  mechanism: "Old Mechanism",
  lore: "Carved Stone",
  key: "Key",
  cache: "Hidden Cache",
  font: "Font",
};

/** A hovered mark's name (R25): its object's, else its family's. */
export function markName(mark: Pick<MinimapFixture, "kind" | "object">): string {
  const { object } = mark;
  if (object !== undefined && Object.hasOwn(OBJECT_NAMES, object)) return OBJECT_NAMES[object as NamedObject];
  return FAMILY_NAMES[mark.kind];
}
