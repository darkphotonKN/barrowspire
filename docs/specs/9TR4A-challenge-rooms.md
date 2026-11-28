# FS-9TR4A: Challenge rooms

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (challenge rooms); `game-client/SPECIFICATION.md` "### Escape run" (challenge rooms) → this FS · Related: [FS-X2CMM](X2CMM-class-books.md) (the pages that get new targets; it carries `## Change: Challenge rooms → FS-9TR4A`), [FS-5FZ4J](5FZ4J-sealed-floors.md) (seals, the chasm, traps and the room roll these reuse), [FS-KE075](KE075-floor-1-dungeon.md) (room roles and contents), [FS-KX24C](KX24C-scarce-plunder.md) (the reward chest's contents), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (wall clues), [FS-JKGJF](JKGJF-dev-room-trial.md) (where each kind can be tried) · Related ADRs: [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md), [ADR-0061](../adr/0061-floor-layout-conventions-later-floors-follow.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti wants more randomness of challenge (a
labyrinth RPG vibe), challenges that use the class skills so each class and its book pages are
worth having, "maybe at least 3 different new random stuff that appears". Chests become rarer and
tied to effort (FS-KX24C), and these rooms are where much of that effort pays.

### What today does

- The only puzzles are the five seals (Lever Order, Weighted Plates, Hidden Key, Braziers, Chasm),
  which gate the stairs. Ordinary rooms roll quiet 30%, monsters 40%, trap 12%, container 18%.
- Some book pages have no target: **Pick the Lock** opens only cages (there are no locked chests
  or doors). **Heave** only shoves stone blocks (there is no portcullis). **Levitate** crosses
  the chasm and floats over traps; **Far Hand** works a lever, chest or door, or springs a trap
  within 6 cells.

### Decisions

- **A challenge room is an optional room holding a reward chest** (FS-KX24C: always gold, 1 item
  usually, 2 sometimes, one rarity step up, a diamond chance). It is never on the way up, so
  ADR-0092 binds it only in spirit. Its last bullet allows an optional reward to be easier with a
  page.
- **Any class can get in, slower; the class page skips the cost** (recommended, accepted). Every
  room has a real one-delver way for any class. The matching page removes the ambush, the
  damage or the clock. No class-only rooms: a solo delver never walks past a chest they can see
  but can never have.
- **Three kinds** (content under this system; the list grows by content):
  1. **Locked reliquary.** A chest under lock. **Mercenary: Pick the Lock** opens it quietly.
     Anyone else either finds its key elsewhere on the floor (a scratched wall clue points the
     way, FS-0CQS4) or forces it open slowly, which wakes an ambush (the seals' ambush rules).
  2. **Portcullis vault.** The chest sits behind a portcullis. **Warrior: Heave** lifts it. Anyone
     else pulls a winch lever in a nearby room that holds the gate open for a few seconds, then
     has to walk there before it drops. A travel budget, so it is sized over `PaceScale`
     (ADR-0099, FS-TAGWA R15), and widened for one delver as the braziers' window is.
  3. **Pit-ringed dais.** The chest stands on an island in a pit. **Mage: Levitate** crosses;
     **Far Hand** opens the chest from the edge. Anyone else takes a hidden spiked ledge around the
     rim (the chasm's ledge pieces, FS-5FZ4J), where the roll's i-frames save a careless step.
- **The archer** has no room of their own here. Their value comes through cache sensing
  (FS-0CQS4) and Tracker's Eye on the rooms' traps.
- **Rolled from the ordinary rooms' roll** (exact share is tuning). Lean: about one challenge room
  on a floor, sometimes none, never in the start room, and they can appear from floor 1.
- **Each kind gets a room in the dev room trial** (FS-JKGJF).

### Alternatives considered

- **Trap gauntlet** (a dead-end hall of dart walls and fire jets, the chest at the end; Tracker's
  Eye lights it, Hardened shrugs it off, anyone can roll through). Offered; **not taken this pass.
  Parked.**
- **Some class-only rooms.** Rejected (above).

### Edge cases raised

- A party with the class: anyone can use the shortcut path; the page only saves the class's own
  cost.
- A forced reliquary's ambush on a floor where only one delver lives: ambush size follows the
  seals' living-count rules.
- Far Hand opening a dais chest from the edge: the loot lands where? (lean: at the rim, by the
  caster, so nobody has to cross).
- Levitate ending mid-pit: the pit's normal fall rule (as the chasm).
- The winch's window and a disconnect: the gate drops on its timer.

### Open questions

- Each room's share in the room roll, and per-floor gating.
- Ambush sizes for the forced reliquary.
- The winch window's length.
- Does a challenge room ever hold a monster guard as well?

### Lane

Room build, pieces and page targets are game-service (Kranti's lane); their looks are the client
(agent lane, art built in code).
