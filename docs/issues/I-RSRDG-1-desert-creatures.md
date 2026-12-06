---
id: I-RSRDG-1
status: done
implements: FS-RSRDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-RSRDG slice 1: the husk, the jackal and the dust ghost, as monster archetypes the server spawns and the client draws (game-service + game-client)"
---
Implements FS-RSRDG §C, §E R36 (desert creatures)

**Lane: agent (AFK).** No zone uses them yet; the Sands (I-RSRDG-2) puts them on its creature table.
The sheet names below are the contract I-RSRDG-14's bake fills.

## What to Build

- **Archetypes (R18–R20):** `sun_husk` ("Husk", the zombie's sheet under its own name, as the
  Barrow Thrall's row is), `jackal` ("Jackal", its own quick, frail sheet), `dust_ghost` ("Dust
  Ghost", the ghost's sheet) in `components/monster.go` and `monsterSheets`, every number as §C
  states it.
- **Drops and XP (R21):** each in `FieldDropsAs` as the ghoul; `killExperienceBase` husk 15, jackal
  9, dust ghost 20.
- **Client rows (R36):** `MONSTER_LOOKS` gains the three, fodder tier, pointing at
  `creature_sun_husk_base`, `creature_jackal_base`, `creature_dust_ghost_base`. Until I-RSRDG-14 bakes
  them, each draws the art loader's stand-in; the `MonsterArchetype` union in `gameState.ts` gains
  the ids.

## Acceptance Criteria

- [ ] A monster of each archetype spawned at level 1 in a field carries §C's numbers × the field
      stat factor; the zombie's and ghost's rows are unchanged.
- [ ] Each drops through the ghoul's row at the place's drop factor and pays its experience row.
- [ ] The client draws each id (stand-in until baked) with the field marker and nameplate.
- [ ] `make test` in game-service and `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: every zone FS adds rows)
- `game-server/game-service/internal/game/monster_tuning_test.go` or a new `desert_creatures_test.go`
- `game-client/src/render/creatures/monsters.ts` + test (**hotspot**)
- `game-client/src/types/gameState.ts`

## Blocked By

None.

## Spec Reference

FS-RSRDG §C R18–R21, §E R36; User Stories 9–11; Acceptance Criteria (server) "five new archetypes",
(client) "MONSTER_LOOKS".

## TDD Approach

- RED: `statsAt` for each new archetype at level 1 equals §C's sheet; `fieldDropFor` maps each to the ghoul row.
- GREEN: the rows.
- RED: `ownLook("jackal")` names its sheet and fodder tier. GREEN: the client rows.
