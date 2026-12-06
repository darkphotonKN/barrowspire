---
id: I-THHST-6
status: done
implements: FS-THHST
blocked_by: [I-THHST-1, I-THHST-2]
labels: []
title: "FS-THHST slice 6: field bosses stand on a boss point, drop the boss row, reset in their chamber and respawn slowly (game-service)"
---
Implements FS-THHST §F, §H

**Author: agent**

## What to Build

- **Boss point (R24):** `FieldLayout` gains `Bosses`: creature, display name, fixed level, chamber
  (centre, radius, 600 px default), respawn delay (`FieldBossRespawnDelay`, 15 min default). The
  population holds one `Boss: true`, never-elite monster there, respawning on the delay under the
  D26 wait at the point.
- **Stats (R25):** the sheet at its level takes the champion promotion (`monsterStats.champion`),
  then the place's stat factor, in `CreateMonsterEntity` (today `scaled` runs before `champion`,
  so a field boss needs the factor after it; keep one place where stats are made).
- **Loot and XP (R26):** `fieldDropFor` gains a boss case before the archetype case:
  `BossMonsterDrop` read live at the place's drop factor; no Fabled, no currency, as every field
  kill. XP via the existing `record.Boss` case.
- **Chamber (R27):** the boss's tether is its chamber, using slice 2's reset (full heal, returning).
- **Validation:** the layout helper rejects a boss point with no name or creature.
- **Dev yard (R35):** a level-20 troll boss "Gorrath the Unburied", chamber 400 px, respawn 20 s.

## Acceptance Criteria

- [ ] A boss point fills with one monster named as the point names it, at its level, `Boss: true`,
      not elite; HP, damage and mitigation equal the champion promotion at its level × the place's factor.
- [ ] A boss kill rolls `BossMonsterDrop` at the place's drop factor into a pile reserved for the
      killer, with no Fabled and no currency; the killer gets boss-multiplied XP.
- [ ] Pulled past its chamber, or with its target fallen while away from home, it resets to full and returns.
- [ ] It respawns its delay after death (15 min default), waiting while a player is within `MonsterDelverExclusion`.
- [ ] Spire champions and bosses: existing champion, monster drop and kill experience tests unchanged.
- [ ] The yard's boss shows on the wire with `boss: true` and its name.
- [ ] `make test` in game-service: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_place.go` (`FieldLayout.Bosses`)
- `game-server/game-service/internal/game/field_population.go` + test (**hotspot**)
- `game-server/game-service/internal/game/factory.go` (stat order for a field boss)
- `game-server/game-service/internal/game/field_drops.go` + test (boss case)
- `game-server/game-service/internal/game/monster_tuning.go` (`FieldBossRespawnDelay`)
- `game-server/game-service/internal/game/dev_test_room.go` (**hotspot**)

## Blocked By

- I-THHST-1: placements and the dev yard.
- I-THHST-2: the tether reset the chamber uses.

## Spec Reference

FS-THHST §F R24–R29, §A R4, R6, §H R35 (boss); User Stories 15–19, 21; Acceptance Criteria 14–16;
Edge States "Boss and the ordinary leash".

## TDD Approach

- RED: a test place with stat factor 0.75 and a level-10 troll boss point; assert its HP equals
  round(champion(10).HP × 0.75).
- GREEN: the boss placement and the stat order.
- RED: a boss kill record in a field yields a pile from `BossMonsterDrop` at the drop factor.
- GREEN: the boss case in `fieldDropFor`.
