---
id: I-2A6D8-2
status: done
implements: FS-2A6D8
blocked_by: [I-2A6D8-1]
labels: [ready-for-agent]
title: "FS-2A6D8 slice 2: stairs down above the first floor, the gathered party goes down and arrives beside the stairs, stairs_down and floor_change on the wire (game-service)"
---
Implements FS-2A6D8 §C R16–R17, §D, §F

**Lane: agent (AFK), server work In under the hidden-escape charter.** game-service only. A
WebSocket field change (`stairs_down`, `floor_change`); no HTTP contract.

## What to Build

- `components/stairs.go`: a direction on the stairs component (up / down); `factory.go`
  `CreateStairsEntity` takes it. Whatever reads `ComponentTypeStairs` (monster keep-clear, Far Hand,
  the reveal key) treats both the same (§D R22).
- Placement (§D R20–R21): on a dungeon floor above the run's first (`startFloor()`), the stairs down
  stand in the start room, placed with the fixtures (off doorways, free check) before the party's
  formation, never silently failing (centre, loudly); on a floor of buildings (`layBuildings`) at
  the nearest free spot to the formation by the occupied-area check. Floor 1 of a normal run and
  the endgame test run's first floor have none. A room trial floor is FS-JKGJF's (§D R25): leave
  `buildRoomTrialFloor` alone.
- `climbStairs` (or a sibling) for the stairs down: the same in-range check, the same gather check
  and `party_not_gathered` refusal with `missing`; the seal never holds the stairs down (§D
  R23–R24). The request carries the direction from the stairs' kind; the floor change of I-2A6D8-1
  goes to depth − 1.
- Arrival spot (§C R16–R17): going down, the living party stands in formation in the arrived floor's
  stairs-up room as near the stairs up as free walkable ground allows, clear of walls and the
  stairs' footprint; going up into a kept floor, beside its stairs down in its arrival room; a floor
  of buildings uses the nearest free spot to those stairs; no free spot → room centre, loudly. A kept
  monster is never moved to make room. A first arrival on a new floor keeps today's formation.
- Wire (§F): the run state's `stairs_down` (each `entity_id`, `position`; an empty list on a floor
  with none; absent in hub and fields); `stairs` lists the way up only, so the top floor's is still
  an empty list. The run state and every `floor_map` carry `floor_change` (the floor component's
  `FloorChange` count).

Expected files: `game-server/game-service/internal/components/stairs.go`,
`internal/game/{factory,session,dungeon_floor,party_spawn,floor_map,kept_floors}.go`,
`internal/serializer/state_serializer.go`, `internal/types/` (the state's stairs-down list and
`floor_change`), tests (`stairs_down_test.go`, `dungeon_floor_test.go`, serializer tests).
**Hotspots: `session.go`** (`climbStairs` ~2757, the floor change) **and `dungeon_floor.go`**
(`layDungeon`, `placeFixtures`), which FS-36KZS's floor-build issues also edit: not in the same
wave as them.

## Acceptance Criteria

- [ ] Every floor above the run's first has one stairs down in its start room (a floor of
      buildings: beside the formation); floor 1 and the endgame test run's floor 6 have none.
- [ ] Taking the stairs down with a delver out of range is refused `party_not_gathered` with
      `missing`; out of range of the stairs is refused as for the stairs up; a sealed floor's
      unbroken seal does not refuse the stairs down.
- [ ] Gathered, the party arrives on the floor below in formation beside its stairs up, on walkable
      cells, none inside a wall; climbing back up sets it beside the kept floor's stairs down.
- [ ] Two delvers pressing the stairs down and up on the same tick move the party once; the second
      request is dropped.
- [ ] The state carries `stairs_down` and `floor_change`; `floor_map` carries `floor_change`; the top floor's
      `stairs` is an empty list and its `stairs_down` has one entry.
- [ ] `make test`, `make lint` and `make check` in game-service are green.

## Blocked By

I-2A6D8-1 (the store and the generalised floor change).

## Spec Reference

FS-2A6D8 §C R16–R17, §D R20–R25, §F R34–R35, §I R44 (the gather rule both ways); user stories 1,
7–10, 21, 23.

## TDD Approach

- RED: a run on floor 3 with the party gathered at the stairs down: interact, assert depth 2 and
  every living delver within reach of floor 2's stairs up.
- GREEN: the stairs' direction, placement, the gather path for the stairs down, the arrival spot.
