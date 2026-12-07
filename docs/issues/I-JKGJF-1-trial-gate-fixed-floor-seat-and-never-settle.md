---
id: I-JKGJF-1
status: done
implements: FS-JKGJF
blocked_by: []
labels: [ready-for-agent]
title: "FS-JKGJF slice 1: the trial's dev gate, its fixed one-floor run, the level-20 seat and never settling (no kinds yet)"
---
Implements FS-JKGJF §A (R1, R2, R5, R6), §B (R8-R12, R15), §C (R16-R19), §D (R20-R22)

**Lane: AFK (game-service).** No client change (slice 2). No schema, no proto, no HTTP contract,
no env var; never `internal/matchmaker` or `internal/match_queue`. **Hotspot:**
`internal/game/session.go` (only `InitialSystems`, `buildFloor`, `seatGearLocked`, `endSession`),
shared with other charter items; keep the trial's logic in `dev_room_trial.go`.

## What to Build

A third dev door, modelled on the endgame test run (`dev_endgame_run.go`, `endgameRunDoor`,
`CreateEndgameRun`):

- `GateDestinationDevRoomTrial = "dev_room_trial"` in `components/gate.go`;
  `ActionStartDevRoomTrial = "start_dev_room_trial"` in `common/constants/game.go` (and its
  metrics label in `components/metrics/prom.go`).
- `roomTrialHubGate` at about (160, 1080), arrival (300, 1080), kept out of `hubGates`, added by
  `AddRoomTrialGate` at boot beside `AddEndgameRunGate`, only when `boot.devTestRoom` is on.
- The hub routes `start_dev_room_trial`: `Unknown action` when off; otherwise `startRunOfOne`
  through a `roomTrialDoor` (`AtRoomTrialGate`, `Walk to the gate first.`, `CreateRoomTrial`).
- `CreateRoomTrial` seats a **copy** of the player whose `Character.Level` is
  `progression.MaxLevel`, through `createRun` with a new `NewRoomTrial` constructor (a session
  option marks the session a trial). The record and its `Character` are never written.
- In the session, when it is a trial:
  - `InitialSystems`: height 1, floor 1, no tome or hallowed-altar plan.
  - `seatGearLocked`: `GetLoadoutWithItems` (worn only, no bag), never `CheckOutRunGear`.
  - `buildFloor`: the trial's own build in `dev_room_trial.go`: the layout from
    `s.generateDungeon(trialParams, trialSeed)` (one table: floor 1's set with a fixed room count,
    a grid sized to it, `HiddenRooms` 0, `EscapeDoor` false), `setFloorLayout`, the shell walls,
    the escape door in the start room with its `Lockable` unlocked and no switch, then the kinds
    table (empty in this slice), `gatherParty`, `publishFloorMap`. No `generateDungeonFloor`, no
    `layDungeon`, no `populateMonsters`. A generation error falls back to `layBuildings` with no
    population.
  - `needsSettlingLocked` (in `settle_on_resolve.go`) is false, and `endSession` skips
    `ApplyRunProgress` and `PublishMatchComplete` but still returns everyone home and closes.
- The kinds table: an ordered slice of rows (`name`, `lay func(*Session, *dungeonFloor) bool`),
  empty here, each later slice adding one row. A row whose lay returns false logs a warning and
  the trial plays on.

## Files expected

- `game-server/game-service/internal/game/dev_room_trial.go` (new: the gate, the constructor and
  session option, the trial params and seed, the floor build, the kinds table) and
  `dev_room_trial_test.go` (new)
- `game-server/game-service/internal/game/session.go` (`InitialSystems`, `buildFloor`,
  `seatGearLocked`, `endSession`; the trial mark field)
- `game-server/game-service/internal/game/settle_on_resolve.go` (`needsSettlingLocked`)
- `game-server/game-service/internal/components/gate.go`, `common/constants/game.go`,
  `internal/components/metrics/prom.go`
- `game-server/game-service/internal/gameserver/server.go` (boot gate, `RoomTrialOn`,
  `AtRoomTrialGate`, `CreateRoomTrial`), `internal/gameserver/hub.go` (door, action case) and
  their tests
- Not expected: `internal/matchmaker`, `internal/match_queue`, `cmd/server/main.go`, levelgen,
  any migration, `api-gateway`, any client file

## Acceptance Criteria

- [x] Off: no `dev_room_trial` gate in the hub state; `start_dev_room_trial` answers
  `Unknown action`, no session made.
- [x] On: the gate test (as `TestEndgameRunHubGate_StandsClearOfEverything`, the endgame gate
  among the others) passes for (160, 1080) / (300, 1080), or the nearest passing point.
- [x] On: a solo character at the gate gets one run session and `world_entered`; the refusals are
  `start_solo`'s (no character, party, queued, away, `loadout_unavailable`); already in a run is
  resumed.
- [x] The trial is a `run` world with a nav grid, height 1, no stairs, no monsters at build, no
  seals, traps, fountain, merchant, encounter, containers or tome; the escape door is in the
  start room and unlocked, with no switch.
- [x] Two trials built from the real generator have the same layout.
- [x] The body is the entering class at level 20 in its worn gear; no `CheckOutRunGear` call.
- [x] Escape, death, forfeit, removal and the run's end: no `ApplyRunProgress`, no
  `PublishSettlement`, no `PublishMatchComplete`, no settlement record; the delver goes home; the
  record keeps its level and XP.
- [x] A Spire run and the endgame test run build and settle exactly as before (existing tests
  green).
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

None.

## Spec Reference

FS-JKGJF §A R1, R2, R5, R6; §B R8-R12, R15; §C R16-R19; §D R20-R22. User stories 1, 3-6, 9-12, 14,
16. Edge states: generator failure, disconnect, two developers, death.

## TDD Approach

- RED: `TestRoomTrial_NeverSettles`: a trial delver escapes; the capturing emitter sees no
  settlement and no match complete, and the closer saw no `ApplyRunProgress`.
- GREEN: the trial mark in `needsSettlingLocked` and `endSession`.
- Then the seat (level 20, no checkout), the floor build, the gate and the hub door.
