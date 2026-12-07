---
id: I-JKGJF-12
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10]
labels: [blocked]
title: "FS-JKGJF slice 12: floor 1 of the trial holds all three encounters (the floor's encounter record becomes a list) and the contract mark works there (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R37, R38), R43, R44

**Lane: agent, server work In by the charter.** Existing kinds only; independent of the sibling
FSs. **Hotspot:** `dev_room_trial.go` and its test are shared by slices 10-17: one at a time.
This slice also changes Spire code paths (the encounter record): a Spire floor must stay at most
one encounter.

## Files it expects to touch

- `game-server/game-service/internal/game/dungeon_floor.go`: `dungeonFloor.encounter` becomes a
  list, as `challenges` is
- `game-server/game-service/internal/game/encounter.go` (`planEncounter`, `layEncounter`),
  `captives.go` (`handCageKey`, `floorEncounter`, `advanceCaptives`), `room_contents.go`,
  `trap.go`, `weighted_plates.go`: every reader of the record checks every encounter
- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: three
  floor-1 rows (Lost Pilgrims, Captives, Cutthroats)
- Tests beside the readers above for the list (a Spire floor still plans at most one)
- Not expected: `contract.go` (Take a Contract already works on a floor with stairs; the slice
  only proves it in the trial), any client file

## What to Build

The floor's encounter record holds a list: a second, different kind is added to it; every lookup
checks every encounter; a Spire floor is unchanged, at most one. The trial lays Lost Pilgrims,
Captives and Cutthroats on floor 1, each through its kind's plan and lay, forced on, each in a
room of its own (not the start room, not another row's). The Captives' key lies on its planned
spot (no elite stands in the trial). Their waves, calls and ambushes draw from the floor pool
I-JKGJF-10 sets. A Mercenary's Take a Contract on floor 1 spawns its mark; on floor 2 it is refused
as on any top floor.

## Acceptance Criteria

- [x] Floor 1 holds all three encounters at once, each in its own room, each found by the
      encounter lookups (talk, cage, hire, waves).
- [x] The Captives' key lies on its spot and opens their cage.
- [x] A Spire floor still plans at most one encounter (existing encounter tests green).
- [x] Take a Contract on trial floor 1 spawns a mark in a far room; on floor 2 it is refused
      `ErrContractNoStairs`.
- [x] Every earlier floor-1 row still stands; nothing settles.
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: C9, C13, R33, R37, R38, R43; ACs "three encounters
stand at once", "Take a Contract on floor 1"; Edge State: the Captives freed or Cutthroats hired,
then the party climbs.

## TDD Approach

- RED: a scripted floor planned with two encounter kinds holds both, and a talk to each is
  answered by its own kind.
- GREEN: the list and its readers.
