---
id: I-0CQS4-2
status: done
implements: FS-0CQS4
blocked_by: []
labels: [ready-for-agent]
title: "FS-0CQS4 slice 2: secret shortcuts carved between far rooms, found and searched like a secret door"
---
Implements FS-0CQS4 §E (R23-R30), §H R45 (`laySecretShortcut`)

**Lane: AFK (game-service).** Wire: a detected one rides `barriers` as `kind: "secret_shortcut"`;
the passage reaches the client only through the floor map once open. **Hotspots:**
`levelgen/dungeon.go` (I-KX24C-5, and FS-9TR4A's room work) and `hidden_room.go` (`drawFloor`).

## What to Build

- `drawFloor` gains a last draw: a secret shortcut at `SecretShortcutFloorChance` (0.4) on a
  dungeon floor. `DungeonParams` gains the ask; seeded tests that move are re-pinned.
- `levelgen`: when asked, find candidates (a straight, one-cell-wide run of 1 to
  `SecretShortcutMaxRockCells` (3) rock cells between floor cells of two rooms, neither a doorway,
  neither room hidden nor the stairs room), keep those whose walk between the two end cells without
  the passage is at least `SecretShortcutMinWalkCells` (24) and 4 x its length, take the one saving
  the most walk (ties by lower room indices), carve it as its own corridor region and report it as
  `DungeonLayout.Shortcut` (rooms, cells, region, segments). No candidate: none, logged. The layout
  validator accepts it; the 1 000-seed property test covers it.
- **`laySecretShortcut(cells []components.Cell, cellSize float64) *ecs.Entity`** (§H R45): stands
  one shut, undetected `BarrierSecretShortcut` barrier over the cells, `Detectable` spots at the two
  end cells' centres. It reads no `dungeonFloor` (so not through `layBarrier` as it stands), so the
  dev room trial can call it. The dungeon floor build calls it for its layout's shortcut.
- Detection: today's 2-cell `DetectionRadius`; Witchlight and Tracker's Eye reveal it unchanged.
  Interact in reach of a detected shut one starts the 2 s search (`TimedTargetSearch`); completion
  opens it for everyone (generalise `openSecretDoor`'s guard to both kinds); open one refused
  `door_open`; Far Hand refused (a barrier). The hound does not bay at it; the Cutthroats' tip does
  not name it.
- `shownRegions` leaves the passage region out while shut; opening re-publishes and re-sends the
  floor map with it.
- A helper on `dungeonFloor` naming the shortcut's two rooms, for FS-9TR4A's challenge-room pick to
  skip (wire it into that pick if it has landed; else leave the helper and say so in the PR).

## Files expected

- `game-server/game-service/internal/levelgen/dungeon.go`, `levelgen/shortcut.go` (new) +
  `shortcut_test.go`, `levelgen/dungeon_validate.go`, `levelgen/dungeon_test.go`
- `internal/components/seal.go` (`BarrierSecretShortcut`)
- `internal/game/hidden_room.go` (`drawFloor`, `openSecretDoor`, `shownRegions`), `internal/game/secret_shortcut.go`
  (new: `laySecretShortcut`, the tunables) + test, `internal/game/seal.go` (`reachBarrier` for the
  new kind), `internal/game/dungeon_floor.go` (the call)
- Not expected: the serializer beyond what `barrierState` already sends, any client file

## Acceptance Criteria

- [ ] About 40% of seeded dungeon floors ask for one; floors of buildings never.
- [ ] Over the 1 000-seed test, every shortcut is straight, one cell wide, 1-3 long, between two
      rooms neither hidden nor the stairs room, with a walk without it of at least 24 cells and 4 x
      its length; every layout validates; a floor with no candidate has none.
- [ ] `laySecretShortcut` on a session with no `dungeonFloor` stands one that is detected, searched
      and opened as on a dungeon floor; the floor build makes it only through it.
- [ ] Shut, it blocks bodies and monster paths and is not on the wire until a delver is within 2
      cells of an end; then it rides `barriers` as `secret_shortcut`.
- [ ] A 2 s search opens it for everyone; the floor map then carries the passage region and before
      that does not; an open one is refused `door_open`; Far Hand is refused; the tip never names it.
- [ ] `make test` (with lint and check) passes in game-service.

## Blocked By

None (serialise with I-KX24C-5 on `levelgen/dungeon.go` if both run at once)

## Spec Reference

FS-0CQS4 §E R23-R30, §H R45; user stories 15-18, 26-28; Edge States: a monster at one end, found
from one end only, a reconnect.

## TDD Approach

- RED: a fixture layout with two rooms two rock cells apart and a 30-cell walk between them reports
  a shortcut of those two cells; with a 10-cell walk, none.
- GREEN: the candidate search and carve in `levelgen`, then the barrier, search and floor map.
