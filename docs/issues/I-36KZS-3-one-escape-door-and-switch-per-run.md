---
id: I-36KZS-3
status: done
implements: FS-36KZS
blocked_by: [I-36KZS-1, I-36KZS-2]
labels: [ready-for-agent]
title: "FS-36KZS slice 3: one escape door and one switch a run, on split floors, each in its floor's owed chamber; the per-floor escape roles retire (game-service)"
---
Implements FS-36KZS §A (Requirements 1-8), §B (Requirement 17), §D (Requirements 26-29), §H (Requirements 41-42)

**Lane: agent (AFK).** Server work is In under the hidden-escape charter. This is the slice that
changes live floors: after it, no floor lays its own escape door and switch.

## What to Build

- The escape plan (R1-R4): an `EscapePlanComponent` (door floor, switch floor, pulled) on the
  run-level entity, rolled in `InitialSystems` (`session.go`) beside the tome and hallowed-altar
  plans: door uniform 2..top, switch uniform 1..door-1; the endgame test run draws from its first
  floor (door from max(2, first+1), switch from first); none when the first floor is the top; the
  room trial none.
- The floor build (R26-R27): `generateDungeonFloor` asks the generator for an owed chamber on the
  door's or the switch's floor; `placeFixtures` / `layDungeon` (`dungeon_floor.go`) stand the escape
  door or the switch on the chamber's back-row middle cell, held in the occupied areas, before the
  mystery walls are laid (slice 2 conceals them).
- The switch (R5): the handler writes the plan's pulled flag and unlocks the escape door on the
  floor in play if one stands there; `exitDoorEntityID` and `switchEntityIDs` go (`session.go`,
  `dev_room_trial.go`, `dungeon_floor.go`). The room trial's door keeps working unlocked.
- The door's lock (R6): laid locked unless the plan is pulled, set from the plan on every arrival
  on the door's floor before the first state is sent. Put this in one function the build calls,
  and name it in the PR so FS-2A6D8's kept-floor arrival can call it too.
- The fallback (R8): `layBuildings` lays the door only on the door's floor (locked by the plan) and
  the switch only on the switch's floor, neither otherwise.
- Retire the roles (R17, R29): `Roles.EscapeDoor`, `Roles.Switch`, `DungeonParams.EscapeDoor`,
  `HasEscapeDoor` go (`levelgen/roles.go`, `dungeon.go`); `fixedRoles` is 2; `rectangularRooms` and
  `spareRooms` drop them; `isRoleRoom` (`room_contents.go`) drops them. Re-cut the property test and
  any golden layout or fixture test that pinned the old roles.

Expected files: `game-server/game-service/internal/components/escape.go` (or a new
`escape_plan.go` beside `tome.go`); new `internal/game/escape_plan.go`, `escape_plan_test.go`;
`internal/game/session.go` (`InitialSystems`, the switch and escape-door interact branches,
`layBuildings`, the two fields), `dungeon_floor.go` (`dungeonParams`, `generateDungeonFloor`,
`dungeonFixtures`, `placeFixtures`, `layDungeon`), `dev_room_trial.go` (the ids only),
`room_contents.go`; `internal/levelgen/roles.go`, `dungeon.go`, `dungeon_validate.go`,
`roles_test.go`, `dungeon_test.go`; existing game tests that read the escape roles
(`dungeon_floor_test.go`, `dungeon_fixture_test.go`, `extraction_test.go`, others found by grep).
Hotspots: `session.go`, `dungeon_floor.go` (FS-2A6D8 touches both), `levelgen/dungeon.go`.

## Acceptance Criteria

- [x] Over many seeds the plan's door floor covers 2..top and the switch floor 1..door-1, never outside; height 3 included.
- [x] The endgame test run's plan starts from its first floor; a run whose first floor is its top has no plan and lays neither.
- [x] Only the door's floor lays an escape door and only the switch's floor a switch, each on its owed chamber's back-row middle cell, concealed until its wall opens.
- [x] Pulling the switch marks the plan pulled and is refused once pulled; a door floor built after the pull lays the door unlocked; calling the arrival function on a built door floor after a pull unlocks it.
- [x] A floor of buildings lays the door only on the door's floor (locked by the plan), the switch only on the switch's floor, neither otherwise, and no mystery wall.
- [x] `Roles` has no escape door or switch; the former switch and door rooms roll contents as ordinary rooms.
- [x] The room trial's door still lets a delver escape.
- [x] `make test` (game-service) green.

## Blocked By

I-36KZS-1 (owed chambers in the layout), I-36KZS-2 (the mystery wall that hides them)

## Spec Reference

FS-36KZS §A R1-R8, §B R17, §D R26-R29, §H R41-R42; user stories 1-7, 25, 30.

## TDD Approach

- RED: `escape_plan_test.go`: a seeded run's plan has a door floor in 2..top and a switch floor below it; building every floor of the run, exactly one escape door and one switch exist, on those floors.
- GREEN: the plan, the owed-chamber ask, the placement, the switch and lock, the fallback, then retire the roles.
