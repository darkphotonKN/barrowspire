---
id: I-94CK3-3
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 3: the charge, a monster ability that winds up rooted, rushes to a fixed point and lands a cone facing the rush (game-service + game-client)"
---
Implements FS-94CK3 §H (R40, R41), Decision log D13

**Lane: agent (AFK).** The ability alone, proved on a test sheet; Sir Corvane carries it in slice 13.
One new wire value: `kind: "charge"`.

## What to Build

- **Server** (R40): `MonsterAbilityCharge = "charge"` and a new shape `AbilityCharge` in
  `components/monster_ability.go`; the ability system resolves it as the leap's travel
  (`AbilityLeap`) followed by the cleave's cone (`AbilityCone`): chosen only with its target between
  `MinRange` 160 and `MaxRange` 420 px; a 0.9 s rooted wind-up fixed on the point the target stood
  on; a 0.45 s rush to that point (no more untargetable than the leap already is); on arrival a cone
  of reach 130 px and arc 140° facing the rush's direction hits everyone in it for 1.8 × damage;
  cooldown 9 s. A landing point inside a rect is pulled to open ground as the pounce's is. Every
  number a named constant in `monster_tuning.go`.
- **Wire** (R41): a pending charge is sent like every ability: `kind: "charge"`, `x, y` the landing
  point, `radius` the cone's reach, `arc` 140, `remaining`; the monster's facing is the rush's
  direction.
- **Client** (R41): `MonsterAbilityKind` gains `"charge"`; `abilityShape` draws a pending charge as
  a cone from the landing point along the monster's facing (the cleave's cone, moved).

## Acceptance Criteria

- [ ] With the target at 100 px or 500 px the charge is not chosen; at 300 px it is.
- [ ] Wind-up 0.9 s rooted, rush 0.45 s to the point fixed at wind-up start (the target moving away
      does not move it), cone 140° / 130 px in the rush's direction, 1.8 × damage, 9 s cooldown.
- [ ] A target behind the landing point (outside the cone) takes nothing.
- [ ] A pending charge serializes with `kind: "charge"`, landing point, radius and arc.
- [ ] The client draws its cone from the landing point along the facing.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster_ability.go`
- `game-server/game-service/internal/systems/monster_ability.go` + test
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: constants only)
- `game-server/game-service/internal/serializer/` (monster ability state) + test
- `game-client/src/types/gameState.ts`, `game-client/src/render/effects/monsterAbility.ts` + test

## Blocked By

None.

## Spec Reference

FS-94CK3 §H R40–R41; D13; User Story 22; Acceptance Criteria (server) "the charge chooses only
inside 160–420 px", "a pending charge is sent", (client) "`charge` is a `MonsterAbilityKind`".

## TDD Approach

- RED: a monster with a charge and a target at 300 px winds up, then lands 1.8 × damage on a player
  in its 140° cone at the fixed point. GREEN: the shape.
- RED: `abilityShape` of a charge with facing (1, 0) is a cone opening east from (x, y). GREEN: the client case.
