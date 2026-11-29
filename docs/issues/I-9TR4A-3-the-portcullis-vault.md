---
id: I-9TR4A-3
status: done
implements: FS-9TR4A
blocked_by: [I-9TR4A-2]
labels: [ready-for-agent]
title: "FS-9TR4A slice 3: the portcullis vault: spare dead ends, the winch window, Heave lifts it"
---
Implements FS-9TR4A §A (R4 vault, R5, R9 layVault), §C (R20-R26), §E (R32 winch, R33, R37)

**Lane: AFK (game-service).** Serial after slice 2: it shares `systems/book.go`, `class_book.go`
and `challenge*.go`. **Hotspot:** `levelgen/dungeon.go` (I-KX24C-5 must have landed, which slice 1
already waits on).

## What to Build

- **Spare dead ends (R5):** `levelgen.DungeonLayout.Spare []BarredRoom`: the barrable rooms that hold
  no role and are neither stairs nor hidden, with barrier segments (`withBarrierSegments`), in room
  order. It draws nothing, and every other output field is unchanged per seed. Validate it in
  `dungeon_validate.go` if the layout validator checks barred rooms.
- **`vaultFits(d) (vault BarredRoom, winchRoom int, ok)` and `layVault(d, vault, winchRoom) error`
  (R4, R9, R20, R21):** callable without the draw (the room trial calls `layVault` directly). The
  winch room is the nearest ordinary room by walk whose winch spot is 6–15 cells (4-neighbour) from
  the nearest portcullis cell. The vault's better chest goes at a fixture spot. A
  `BarrierPortcullis` barrier, shut, goes over the vault's barrier cells, and a `winch` piece at the
  winch spot. Register the vault in the draw's kind list. The vault room is a role room and the winch
  room claimed.
- **The window (R22-R23):** an interact with the winch opens the portcullis (`openBarrier`) and sets
  `WindowLeft` = `WinchWindow` (10 / PaceScale), or `WinchWindowSolo` (15 / PaceScale) when
  `delversInPlay() == 1`. A pull while it runs restarts it. A per-tick watch (as `braziers.watch`)
  runs it down. Once it has run out, the portcullis shuts (walkable false) on the first tick with no
  delver in play in the vault room and no body over its cells.
- **Heave (R24):** Heave's targets add a shut portcullis (only `BarrierPortcullis`, never the gate,
  a secret door or a pit). The effect for a portcullis is a new one-method port
  `PortcullisLifter.LiftPortcullis(portcullis, lifter uuid.UUID) error` in `PageEntryPoints`, which
  the session supplies. It opens the portcullis for good, clears any window, and refuses
  `portcullis_open` on one already lifted for good. Stone blocks keep today's resolver. Heave's
  range is measured to `TargetMiddle`.
- **Interacts (R25):** a shut portcullis is refused `portcullis_shut` and an open one `door_open`. Far
  Hand targets neither the portcullis nor the winch (no change to its lists beyond confirming by
  test).
- **Wire (R32, R33):** `winch` in `seal_pieces`, with `active` while its portcullis stands open.
  `barriers` kind `portcullis` with `closes_in` (omitempty) only while a window runs.

## Files expected

- `game-server/game-service/internal/levelgen/dungeon.go`, `barred_room.go` or `roles.go` (Spare),
  `dungeon_validate.go`, `dungeon_test.go`
- `game-server/game-service/internal/game/challenge_vault.go` (new), `challenge.go` (kind list, tick
  watch hook), `challenge_tuning.go` (`WinchWindow`, `WinchWindowSolo`, `WinchWalkMinCells`,
  `WinchWalkMaxCells`), `session.go` (interact routing, the tick hook), `seal.go` (a `closeBarrier`
  beside `openBarrier`, if none exists)
- `game-server/game-service/internal/components/seal.go` (`BarrierPortcullis`),
  `components/challenge.go` (window, lifted)
- `game-server/game-service/internal/systems/book_heave.go`, `systems/book.go`,
  `internal/game/class_book.go`
- `game-server/game-service/internal/types/game.go` (`BarrierState.ClosesIn`),
  `internal/serializer/state_serializer.go`
- Tests: `challenge_vault_test.go`, `class_book_heave_test.go`, `book_heave_test.go`, a levelgen
  golden or property test that `Spare` adds nothing else

## Acceptance Criteria

- [ ] For a fixed seed, `levelgen` output is identical but for the new `Spare`. Every spare room is a
      dead end with no role, not stairs and not hidden.
- [ ] `layVault` on a hand-built floor lays the chest, a shut portcullis and a winch 6–15 cells away.
- [ ] A pull opens the portcullis. After `10 / PaceScale` s (or `15 / PaceScale` solo) it shuts if
      the vault room has no delver and its cells no body. Otherwise it holds until they are clear. A
      pull mid-window restarts it.
- [ ] Heave on a shut portcullis lifts it for good, and no window shuts it again. Heave on an
      already-lifted one is refused `portcullis_open` with nothing spent. Heave on the stairs gate is
      no target.
- [ ] An interact on a shut portcullis is refused `portcullis_shut`.
- [ ] A solo delver with no page pulls the winch and walks into the vault inside the window.
- [ ] The wire carries the winch's `active`, and the portcullis's `closes_in` only while a window runs.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Blocked By

I-9TR4A-2

## Spec Reference

FS-9TR4A §A R4, R5, R9, §C R20-R26, §E R32, R33, R37. User stories 8-14, 21, 23, 25. Edge States:
puller disconnects, ally left inside, monster on the cells, Heave mid-window.

## TDD Approach

- RED: a fixture vault and a pull, then ticking past the window with a delver inside leaves it open.
  After they step out it shuts on the next tick.
- GREEN: the barrier kind and the lay, the watch, then Heave's port.
