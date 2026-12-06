---
id: I-THHST-1
status: done
implements: FS-THHST
blocked_by: []
labels: [ready-for-agent]
title: "FS-THHST slice 1: camps are placed, pull as one and respawn as one, with the dev test room's yard (game-service, game-client one line)"
---
Implements FS-THHST §A, §B (R7–R9), §H

**Author: agent**

## What to Build

The first placed-enemy behaviour end to end, and the dev yard every later slice adds to.

- **Placements in the layout (§A R1–R5):** `FieldLayout` gains `Camps` (a centre, 2–4 member
  spots, an optional creature table, an optional respawn delay). `fieldPopulation` fills each camp
  at boot and runs it on the tick as one unit: it respawns all members together
  `FieldCampRespawnDelay` (180 s, new constant beside `FieldRespawnDelay`; a camp may name its own)
  after its **last** member dies, waiting under X2F2H D26 while a player in play stands within
  `MonsterDelverExclusion` of the camp centre. Members roll from the camp's table, else the
  place's, under the place's band and `StandardElites` (`rollFieldSpawn`). A creature with no sheet
  leaves the camp empty and retries, loudly, as `refill` does.
- **The pull (R8):** the monster component gains a camp tag (in-process only, never on the wire).
  In `MonsterAISystem`, after targets are settled, every living camp-mate with no target takes up
  the target a member took this tick, as if hit by that player (the existing `Retaliating`
  exemption). A mate already hunting someone keeps its target. Monsters with no camp tag are
  untouched.
- **Layout validation (R7):** a test helper that fails a layout with a camp of <2 or >4 spots,
  for zone layouts to call.
- **The dev yard (§H R34–R35, camp part):** the dev test room grows to 1800 × 600 (server
  `devTestRoomWidth` and the client's `FIELD_SIZE.dev_test_room` in `FieldScene.ts`); its west half
  is unchanged. The room's layout now returns a yard in the east half holding a camp of 3 level-20
  ghouls with a 10 s respawn. The yard's monsters keep their Velocity. The three west-half enemies
  still stand still. `DropFactor` stays 0.

## Acceptance Criteria

- [ ] A place with no camps builds and ticks exactly as before; existing `field_population`,
      `monster_ai` and dev test room tests pass unchanged.
- [ ] A camp of 3 fills at boot on its 3 spots, from the camp's own table when named, else the place's.
- [ ] Hitting one member from beyond its aggro radius targets every other living member on the
      hitter by the next tick; a member already hunting another player keeps its target.
- [ ] Killing 2 of 3 respawns nothing; killing the third respawns all 3 exactly the delay later,
      and not while a player in play is within `MonsterDelverExclusion` of the centre (retried each
      `FieldRespawnRetry`).
- [ ] The layout helper rejects camps of 1 and 5 spots.
- [ ] The dev test room is 1800 × 600; BDRTJ's room tests pass; the yard's camp moves and fights.
- [ ] `make test` in game-service and `npm test` / `npx tsc --noEmit` in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_place.go` (`FieldLayout.Camps`, `FieldCamp`)
- `game-server/game-service/internal/game/field_population.go` + `field_population_test.go` (**hotspot**: every server slice here touches it)
- `game-server/game-service/internal/systems/monster_ai.go` + `monster_ai_test.go` (**hotspot**: monster AI system)
- `game-server/game-service/internal/components/monster.go` (camp tag)
- `game-server/game-service/internal/game/monster_tuning.go` (`FieldCampRespawnDelay`)
- `game-server/game-service/internal/game/dev_test_room.go` + `dev_test_room_test.go` (**hotspot** for slices 1, 3, 4, 6)
- `game-client/src/scenes/FieldScene.ts` (one line: `FIELD_SIZE.dev_test_room`)

## Blocked By

None

## Spec Reference

FS-THHST §A R1–R6, §B R7–R9 (R10 the tether is slice 2), §H R34–R35 (camp); User Stories 1–4,
20, 22, 23, 25–27; Acceptance Criteria 1–4, last server criterion (yard size); Edge States
"Two players, one camp", "Pulled while mates are dead", "A creature with no sheet".

## TDD Approach

- RED: a test place with one camp of 3; kill two, tick past the delay, assert none respawned; kill
  the third, tick the delay, assert three new members on the spots.
- GREEN: a camp unit in `fieldPopulation` keyed on its members' liveness.
- RED: hit one member from 400 px; assert both mates target the hitter after one AI tick.
- GREEN: the camp pull pass in `MonsterAISystem.Update`.
