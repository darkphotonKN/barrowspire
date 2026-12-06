---
id: I-W7RM2-4
status: done
implements: FS-W7RM2
blocked_by: []
labels: [ready-for-agent]
title: "FS-W7RM2 slice 4: three bandit archetypes, cutthroat, archer and brute, with their sheets, kill XP, drops and looks (game-service)"
---
Implements FS-W7RM2 §D (R15)

**Lane: agent (AFK).** The monsters only; slice 6 places them in camps.

## What to Build

1. **Archetypes** (R15): `bandit_cutthroat`, `bandit_archer`, `bandit_brute` in
   `components/monster.go`, beside the hostile humans, commented as field outlaws, never in a
   floor's pool.
2. **Sheets** (R15's table): names "Bandit Cutthroat", "Bandit Archer", "Bandit Brute"; the archer's
   sheet carries `boneArrowShot`, so it shoots the existing `bone_arrow`; the brute has no ability.
3. **Kill XP** 15 / 11 / 20; **`FieldDropsAs`** all three → ghoul (the always-elite brute drops as
   `EliteMonsterDrop` through the existing elite path).
4. **Looks** (R15): a bandit's `MonsterComponent.Look` is drawn from its archetype's list
   (cutthroat `a`|`b`, archer `a`|`b`, brute `a`) by the world's spawn source at every spawn and
   respawn; a small helper the field population calls (slice 6), so a field spawn of any other
   archetype is unchanged.

## Acceptance Criteria

- [ ] Each archetype has R15's sheet values, name, XP base and drop reference; a level-10 field bandit's stats are the sheet x the level curve x 0.75.
- [ ] A bandit archer in range looses a `bone_arrow` projectile with the Bone Archer's shot values.
- [ ] Spawned bandits carry a look from their archetype's list; the draw uses the spawn source (deterministic under a seeded source).
- [ ] No Spire roster, floor pool or other field's creature table can roll a bandit.
- [ ] `make test` passes, including any every-archetype-has-a-sheet/XP-row test.

## Files expected

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: sheets, `killExperienceBase`, `FieldDropsAs`)
- `game-server/game-service/internal/game/field_population.go` (**hotspot**: only the look helper, if it lives here) or a new `bandit_looks.go`
- tests beside each

## Blocked By

None.

## Spec Reference

FS-W7RM2 §D R15; User Stories 12, 13, 14, 17, 18; Acceptance Criteria 10.

## TDD Approach

- RED: `monsterSheets[bandit_archer].Shot == boneArrowShot`; the three XP rows and drop references.
- GREEN: the constants and sheets; then the look draw.
