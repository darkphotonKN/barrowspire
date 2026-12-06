---
id: I-THHST-2
status: done
implements: FS-THHST
blocked_by: [I-THHST-1]
labels: []
title: "FS-THHST slice 2: a camp pulled off its fire or left with no target resets, heals and returns home untouchable (game-service)"
---
Implements FS-THHST §B (R10), §C

**Author: agent**

## What to Build

The tether rule camps use now and field bosses reuse in slice 6.

- **Tether (R11):** the monster component gains a tether (anchor, radius) and a group key; a camp
  member's tether is its camp centre at the camp's radius (600 px default; a camp may name its own).
- **When a group resets (R12):** on the tick any living member stands beyond the tether radius of
  the anchor, or every living member has no target while any member is beyond `MonsterHomeRadius`
  of its home.
- **A reset (R13):** for every living member at once: target, retaliation, wind-up and pending
  ability dropped; health set to full; returning.
- **Returning (R14):** walks home at move speed; until within `MonsterHomeRadius` of home or 8 s
  have passed it takes no damage (a hit lands for nothing and sets no `LastAttacker`), acquires
  nobody by aggro and is not stunned. Then it is an ordinary monster.
- **Unchanged (R15):** the ordinary leash still applies; untethered monsters (runs, spawn points,
  patrols) behave exactly as today.

Where the damage refusal lives is the implementer's call (the CombatSystem's monster-damage path
is the natural seam); keep it a single check on the returning flag.

## Acceptance Criteria

- [ ] A camp member dragged past 600 px from its centre resets the whole camp that tick: every
      living member at full health, targetless, returning.
- [ ] A returning monster takes no damage from a hit, ignores a player inside its aggro radius,
      and is ordinary again within `MonsterHomeRadius` of home or after 8 s.
- [ ] A camp whose only target fell resets when any member is away from home.
- [ ] A member hit from beyond its leash chases under the retaliation exemption but still resets
      at the tether.
- [ ] A stun on a returning monster is not applied.
- [ ] Run monsters and untethered field monsters: every existing monster AI and combat test passes unchanged.
- [ ] `make test` in game-service: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go` (tether, group key, returning)
- `game-server/game-service/internal/systems/monster_ai.go` + `monster_ai_test.go` (**hotspot**)
- `game-server/game-service/internal/systems/combat.go` or `damage.go` + test (the returning check)
- `game-server/game-service/internal/game/field_population.go` (sets the camp tether at spawn) (**hotspot**)

## Blocked By

- I-THHST-1: camps and their group tag.

## Spec Reference

FS-THHST §B R10, §C R11–R15; User Stories 5, 6, 19; Acceptance Criteria 5–7; Edge States
"Retaliation vs tether", "Stun on a returning monster", "A player crosses a gate mid-pull",
"Empty field".

## TDD Approach

- RED: drag a member to 650 px from the centre; one AI tick; assert all members full health,
  targetless, returning.
- GREEN: the group reset pass in `MonsterAISystem`.
- RED: hit a returning monster; assert its health unchanged and no `LastAttacker`.
- GREEN: the returning check in the damage path.
