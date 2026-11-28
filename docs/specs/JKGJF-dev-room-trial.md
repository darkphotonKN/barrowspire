# FS-JKGJF: Dev room trial

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (dev-only room trial); `game-client/SPECIFICATION.md` "### Dev tooling" (dev-only room trial entry) → this FS · Related: [FS-BDRTJ](BDRTJ-dev-test-room.md) (the dev test room and its gating), [FS-9TR4A](9TR4A-challenge-rooms.md), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (what it lays out), [FS-5FZ4J](5FZ4J-sealed-floors.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti: "all the different rooms, just put them in
the base as well, like where we do the testing ... in dev mode, of course, with the flag, just like
our DPS check test and looting test, like endgame test already in town ... not the random endgame
test, because that one's random, but the one that's fixed with the items ... a quarter for each
type that we've made. Just copy paste it there. It doesn't have to be complex."

### What today does

- The **Dev Test Room** (FS-BDRTJ, `dev_test_room.go`) is a **field world**: 900×600, level 20, no
  gear, four refilling chests and three still enemies, visits never settle. Its layout is a
  hard-coded Go table. Kranti calls this the "DPS check / looting test".
- The **Endgame test run** (`dev_endgame_run.go`) is a real run on a fixed plan but random layouts.
- Spire systems (blocks, seals, traps, detection, reveal) only run in a run world with a nav grid
  (`session.go:966-978`), and pages are refused outside runs. **So none of the new rooms can work
  in the dev test room.**
- Gating: server `ENVIRONMENT=development`; client `NODE_ENV !== "production"` filters dev gates.

### Decisions

- **A new fixed dev Spire floor** (recommended, accepted over extending the field world): a third
  dev gate in town opens a one-floor solo run on a **fixed layout** with one room (a "quarter") per
  new kind: the three challenge rooms (FS-9TR4A) and the hidden finds (FS-0CQS4: a cache, a clue,
  a shortcut). The real Spire systems run there unchanged.
- **Simple.** A scripted layout (the test-only `scriptedGenerator` in `dungeon_fixture_test.go`
  shows the seam), not a generator change. Copy-paste rooms. Adding a kind later adds a quarter.
- Same dev gating as the other two gates.
- Lean: like the dev test room, the trial never settles (no finds kept, no currency banked) and
  seats the character at a fixed level so every page is unlocked (level 20 unlocks every page).

### Alternatives considered

- **Extend the dev test room** (teach the field world seals, traps, detection and pages).
  Rejected: more work, and a second home for the Spire's systems.
- **Use the endgame test run.** Rejected by Kranti: it's random.

### Open questions

- Class choice inside the trial: the seated character's own class (switch character in the hub to
  try another) vs a class picker at the gate.
- Does the trial refill its rooms (as the dev test room's chests refill) or reset on re-entry only?
- Its gate's place in the hub beside the other two dev gates.

### Lane

The run, layout and gate are game-service (Kranti's lane); the client gate filter is the agent
lane.
