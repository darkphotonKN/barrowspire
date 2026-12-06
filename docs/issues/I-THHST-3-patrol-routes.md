---
id: I-THHST-3
status: done
implements: FS-THHST
blocked_by: [I-THHST-1]
labels: []
title: "FS-THHST slice 3: patrols walk a fixed loop, fight, and go back to their beat (game-service)"
---
Implements FS-THHST §D, §H

**Author: agent**

## What to Build

- **Patrol placement (R16):** `FieldLayout` gains `Patrols`: a route of 2–4 points, an optional
  pause (2 s default), an optional creature table. The population spawns each at its first point
  and respawns it there on the place's respawn delay, under the D26 wait at the first point.
- **Walking (R16):** the monster component gains a patrol (route, next point, pause left). With no
  target, a patrol walks its points in order as a closed loop, standing the pause at each, at its
  move speed with the same steering wandering uses, in place of wandering round home.
- **Aggro and leash (R17):** it fights as any monster; with no target again it walks to the route
  point nearest where it stands and resumes the loop from there. Never tethered, never in a camp.
- **Validation:** the layout helper from slice 1 also rejects routes of 1 or 5 points.
- **Dev yard (R35):** one level-20 troll patrol on a 4-point loop in the yard.

## Acceptance Criteria

- [ ] A patrol spawns at its first point, visits its points in order as a loop and stands 2 s at each.
- [ ] Chased off and leashed, it walks to its nearest route point and continues from there.
- [ ] It respawns at its first point on the place's delay, waiting while a player is within
      `MonsterDelverExclusion` of that point.
- [ ] The layout helper rejects routes of 1 and 5 points.
- [ ] Monsters without a patrol still wander as before (existing wander and AI tests unchanged).
- [ ] The yard's patrol walks its loop in the dev test room.
- [ ] `make test` in game-service: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_place.go` (`FieldLayout.Patrols`)
- `game-server/game-service/internal/game/field_population.go` + test (**hotspot**)
- `game-server/game-service/internal/components/monster.go` (patrol)
- `game-server/game-service/internal/systems/monster_ai.go` + test (**hotspot**), possibly `wander.go`
- `game-server/game-service/internal/game/dev_test_room.go` (**hotspot**)

## Blocked By

- I-THHST-1: placements in the layout, the layout helper and the dev yard.

## Spec Reference

FS-THHST §D R16–R17, §A R4, §H R35 (patrol); User Stories 7–9; Acceptance Criteria 8; Edge
States "Patrol route crossing a camp or a post", "Patrol leashed far from its route".

## TDD Approach

- RED: a patrol on a 3-point route; tick; assert it reaches point 2, stands 2 s, then heads to point 3, then point 1.
- GREEN: patrol walking in place of `wander` when the monster has a route.
