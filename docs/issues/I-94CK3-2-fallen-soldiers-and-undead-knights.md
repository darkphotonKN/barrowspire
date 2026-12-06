---
id: I-94CK3-2
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 2: the Fallen Soldier, the Fallen Ghoul and the Undead Knight, as field-only archetypes the server spawns and the client draws (game-service + game-client)"
---
Implements FS-94CK3 §D (R21), §G (R34, R36), §C R19 (elite prefixes), §J R53

**Lane: agent (AFK).** No world uses them yet; the Barrens (slice 4) and the floors (7–10) put them
on their creature tables. The knight-lord is slice 13.

## What to Build

- **Archetypes** (R21, R34): `fallen_soldier`, `fallen_ghoul`, `undead_knight`, each its own sheet in
  `monster_tuning.go` with every number as §D's table and §G R34 state (speed × `PaceScale`).
  Field-only: never in the Spire's roster or pools.
- **Drops and XP** (R21, R34): `FieldDropsAs` soldier and ghoul → ghoul, knight → troll; kill
  experience base 17, 12, 20.
- **Elite prefixes** (R19, R36): `VarnholdElitePrefixes` = "Oathbroken", "Rusted", "Forsworn", named
  beside the Forest's; the knight's elite draws from its own elite sheet as the shipped elite rule does.
- **Client rows** (R53): `MONSTER_LOOKS` gains the three, fodder tier (the knight at the top of the
  band), pointing at `creature_fallen_soldier_base`, `creature_fallen_ghoul_base`,
  `creature_undead_knight_base` / `_elite`; until slices 16 and 19 bake them each draws its stand-in
  (zombie, ghoul, dark warrior). The `MonsterArchetype` union gains the ids.

## Acceptance Criteria

- [ ] Each archetype spawned at level 1 in a field carries its sheet × the field stat factor.
- [ ] Each drops through its `FieldDropsAs` row and pays its experience base.
- [ ] None of the three appears in the Spire's roster, floor pools or champion rolls (a test).
- [ ] The client draws each id (stand-in until baked) with the right tier; the knight's elite names
      its elite sheet.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: every zone FS adds rows)
- `game-server/game-service/internal/game/field_drops.go`, `field_kill_experience.go` (or their tables)
- a new `varnhold_creatures_test.go`
- `game-client/src/render/creatures/monsters.ts` + test (**hotspot**), `game-client/src/types/gameState.ts`

## Blocked By

None.

## Spec Reference

FS-94CK3 §D R21, §G R34, R36, §C R19, §J R53; User Stories 7, 8, 17; Acceptance Criteria (server)
"sheets, drop rows and kill experience", (client) "monster looks".

## TDD Approach

- RED: `statsAt` for `undead_knight` at level 1 equals §G's sheet; `fieldDropFor` maps it to the troll.
- GREEN: the rows. Then the same for the two fallen soldiers and the client looks.
