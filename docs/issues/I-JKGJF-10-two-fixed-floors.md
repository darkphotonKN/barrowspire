---
id: I-JKGJF-10
status: done
implements: FS-JKGJF
blocked_by: []
labels: [ready-for-agent]
title: "FS-JKGJF slice 10: the trial is two fixed floors, a door home on each, each floor's monster pool set, and no wallet (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §F (R27-R32), R29, R43

**Lane: agent, server work In by the charter.** The foundation every row slice (11-17) builds on.
Independent of the sibling FSs. **Hotspot:** `internal/game/dev_room_trial.go` and its test are
touched by every slice 10-17: run them one at a time, this one first. `server.go` is shared with
I-JKGJF-9.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go`: `roomTrialHeight` = 2; the one
  seed and parameter set become a per-floor table (floor 1, floor 2), each floor naming its rows;
  `buildRoomTrialFloor(depth, ...)` reads its floor's row; floor 1 lays its stairs (stairs room,
  no gate, no seal); the escape door in every floor's start room; each floor's monster pool set at
  the build (`setFloorPool(floorPoolFor(roomTrialLevel, depth))`), lifted out of the reliquary row
- `game-server/game-service/internal/game/dev_room_trial_test.go`: the height-1 / no-stairs
  assertions become two-floor ones
- `game-server/game-service/internal/game/session.go`: only if `InitialSystems` or the climb needs
  it for the trial (expected: no change beyond the constant it already reads)
- `game-server/game-service/internal/gameserver/server.go`: `createRun` gives a trial run no
  wallet (no `UseWallet`)
- Not expected: any kind's own file, `internal/levelgen`, any client file

## What to Build

Height 2: floor 1 with stairs (laid as a Spire floor's, no gate, no seal, climbable once the
party is gathered), floor 2 the top with none. One seed and one parameter set per floor in one
table, the tunables (`Tunes FS-JKGJF`), both larger than today's so the later rows fit; floor 1
keeps today's six rows. Climbing builds floor 2 through the trial's own build from its row
(still no monster population). Each floor's start room holds an unlocked escape door with no
switch. Each floor sets its monster pool at its build at level 20 and its depth. A trial run is
built without the wallet: a buy is paid from the pouch or refused `wallet_unavailable` (no
purchase code changes).

If today's floor-1 seed no longer fits all six rows with stairs laid, retune it and say so in the
PR.

## Acceptance Criteria

- [ ] A trial's height is 2; floor 1 has a stairs entity, no gate barrier and no seal, and a
      gathered party climbs at once; floor 2 has no stairs.
- [ ] Two trials build the same floor 1 and the same floor 2 (same rooms, same walls).
- [ ] Floor 1 still holds the six rows of §B R13, each in its own room, none in the start room.
- [ ] Each floor's start room holds an unlocked escape door; stepping through it settles nothing.
- [ ] Each floor's monster pool is set at its build; no monster stands after either build.
- [ ] A trial session has no wallet (server test on `createRun` / `CreateRoomTrial`); a Spire run
      and the endgame test run still get it.
- [ ] Spire runs and the endgame test run unchanged (their tests green).
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

None.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: C11, C12, R27-R32; ACs "height is 2", "start room
holds an unlocked escape door", "monster pool is set", "no wallet"; Edge States: climbing with a
delver dead or away, a buy the pouch does not cover.

## TDD Approach

- RED: a trial session's floor 1 has a stairs entity and `isTopFloor(2)` is true.
- GREEN: height 2 and the per-floor table, floor 1 laying its stairs.
