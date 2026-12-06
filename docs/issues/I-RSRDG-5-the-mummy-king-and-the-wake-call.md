---
id: I-RSRDG-5
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-4, I-THHST-4, I-THHST-6]
labels: []
title: "FS-RSRDG slice 5: the mummy-king, a field boss that at half health calls its chamber's sarcophagi awake (wake_court), on the wire (game-service + game-client types)"
---
Implements FS-RSRDG §D R25–R30, §D′ R31, §E R36 (the `mummy_king` row)

**Lane: agent (AFK).** The archetype and its signature move, proven in tests against a test layout
with one boss point, a chamber and dormant slots inside and outside it. No tomb yet: the tomb slices
(I-RSRDG-6 / -7 / -8) place the three kings' boss points. The sheet name below is the contract
I-RSRDG-15's bake fills; the `call` clip and the dread line are drawn by I-RSRDG-11.

## What to Build

- **Archetype (R25):** `mummy_king` in `components/monster.go` and `monsterSheets`: HP and damage
  never authored (FS-THHST R25's champion promotion at the boss point's level); interval 1.8,
  wind-up 0.7, range 70, speed 90, defense 14, MR 10, aggro 300; `killExperienceBase` 28 (the boss
  multiplier does the rest, FS-THHST R26).
- **The ability (R31):** `MonsterAbilityWakeCourt = "wake_court"` with a new shape `call`: lands no
  hit, never chosen by range, wind-up 1.0 s, no cooldown use beyond once per engagement. Named
  constants for the 50 % threshold and the 1.0 s.
- **The trigger (R26, R30):** the first time in an engagement the king's HP falls to half or below
  (damage taken only; nothing about fallen players counts), it starts the call: it does not move or
  attack during the wind-up; stuns and controls apply as to any monster ability (C8VM7 §B).
- **The landing (R26–R27, R29):** when the wind-up ends, every dormant slot within its boss point's
  chamber that is occupied at that moment wakes through FS-THHST R20's seam with the king's current
  target as the waker; if that target has fallen or left, the nearest player in play inside the
  chamber; with none, nothing wakes and the king is armed again. Unoccupied slots are skipped (the
  seam's rule). The systems side reaches the seam through an interface it owns, never by importing
  the population.
- **Arming (R28–R29):** once per engagement. A reset (FS-THHST R13: wind-up dropped) arms it again;
  a respawn arms it; a death during the wind-up lands nothing.
- **Wire (R31):** the existing ability fields carry `wake_court` during the wind-up; no new field.
- **Client types (R36):** the monster ability kind union in `gameState.ts` gains `wake_court`;
  `MONSTER_LOOKS.mummy_king`, boss tier and size, sheet `creature_mummy_king_base`; stand-in until
  baked.

## Acceptance Criteria

- [ ] A boss point naming `mummy_king` at level 20 builds a `Boss: true` king with the champion HP
      and damage and R25's other numbers.
- [ ] At ≤ 50 % HP it starts `wake_court`, holds still 1.0 s, then every occupied slot inside the
      chamber rises and none outside it; unoccupied slots are skipped; it deals no damage.
- [ ] The call fires once per engagement; after a reset or a respawn it fires again and wakes only
      slots occupied again since.
- [ ] Killed or reset during the wind-up: nothing wakes. Target gone at landing: the nearest player
      in play in the chamber wakes them; nobody in play there: nothing wakes and the king is armed.
- [ ] A fallen player beside a slot or the king wakes nothing.
- [ ] The state broadcast shows the king's ability with kind `wake_court` during the wind-up
      (serializer test).
- [ ] The client accepts `wake_court`, and draws `mummy_king` at boss size (stand-in until baked).
- [ ] `make test`, `make lint`, `make check` in game-service; `npm test` / lint / tsc in game-client:
      no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go`, `components/monster_ability.go`
- `game-server/game-service/internal/systems/monster_ability.go` (+ the monster AI system where an ability is chosen) + tests
- `game-server/game-service/internal/game/field_population.go` (**hotspot**: expose the seam to the interface) + test
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**) + test
- `game-server/game-service/internal/serializer/state_serializer_test.go` (**hotspot**: test only, if the kind already flows)
- `game-client/src/types/gameState.ts`, `game-client/src/render/creatures/monsters.ts` + test (**hotspot**)

## Blocked By

- I-RSRDG-4: the mummy (the court, and the king's experience base).
- I-THHST-4: dormant slots and the wake seam (R20).
- I-THHST-6: boss points, their chamber and the champion promotion.

## Spec Reference

FS-RSRDG §D R25–R30, §D′ R31, §E R36 (`mummy_king`); User Stories 21–23; Acceptance Criteria
(server) "five new archetypes" (the king), "the wake call", the `wake_court` half of the wire
bullet; Edge States (reset, death or a fallen target during the wind-up; the court already up).

## TDD Approach

- RED: a test layout with a boss point and two slots in its chamber, one outside; damage the king to
  half; after 1.0 s the two inside are unoccupied and their mummies `rise`, the outside one is not.
- GREEN: the ability kind, trigger and landing.
- RED: reset mid-wind-up wakes nothing and re-arms; a second engagement wakes only respawned slots.
- GREEN: arming.
