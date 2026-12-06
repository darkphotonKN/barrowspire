---
id: I-RSRDG-4
status: done
implements: FS-RSRDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-RSRDG slice 4: the mummy, a slow sturdy archetype the server spawns awake, elite or from a dormant slot, and the client draws (game-service + game-client)"
---
Implements FS-RSRDG §D R22–R23, §E R36 (the `mummy` row)

**Lane: agent (AFK).** No zone uses it yet; the tomb slices (I-RSRDG-6 / -7 / -8) put it on their
creature tables and dormant slots. The sheet names below are the contract I-RSRDG-15's bake fills.

## What to Build

- **Archetype (R22):** `mummy` ("Mummy") in `components/monster.go` and `monsterSheets`: HP 110,
  damage 13, interval 1.6, wind-up 0.6, range 50, speed 85, defense 8, MR 3, aggro 220, leash 480;
  no ability. `FieldDropsAs` the troll; `killExperienceBase` 28.
- **Elite (R23):** nothing new on the server: an elite mummy is the Spire's elite multipliers with
  the place's prefix. Asserted by a test that an elite-rolled mummy carries them.
- **Dormant (R24):** nothing new on the server: a dormant slot naming `mummy` in its creature table
  rolls it through FS-THHST §E. That case is tested in I-RSRDG-6, over a real tomb, so this slice
  waits on nothing.
- **Client row (R36):** `MONSTER_LOOKS.mummy`, fodder band's top, sheet `creature_mummy_base`, elite
  sheet `creature_mummy_elite`; `MonsterArchetype` in `gameState.ts` gains the id. Stand-in until
  baked.

## Acceptance Criteria

- [ ] A mummy at level 1 carries R22's numbers × the field stat factor; elite-rolled it carries the
      elite multipliers; the troll's row is unchanged.
- [ ] It drops through the troll's row at the place's drop factor and pays 28 × the kill formula.
- [ ] The client draws `mummy` and an elite mummy (stand-in until baked) with marker and nameplate.
- [ ] `make test` in game-service and `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**) + test
- `game-server/game-service/internal/game/field_drops.go` (only if `FieldDropsAs` lives there) + test
- `game-client/src/render/creatures/monsters.ts` + test (**hotspot**)
- `game-client/src/types/gameState.ts`

## Blocked By

None.

## Spec Reference

FS-RSRDG §D R22–R23 (R24 is tested in I-RSRDG-6), §E R36 (`mummy` and its elite sheet); User Stories 18–19; Acceptance Criteria
(server) "five new archetypes" (the mummy), (client) `MONSTER_LOOKS` (the mummy).

## TDD Approach

- RED: `statsAt(mummy, 1)` equals R22's sheet; `fieldDropFor` maps it to the troll row.
- GREEN: the rows.
- RED: `ownLook("mummy")` names its sheets and fodder tier. GREEN: the client row.
