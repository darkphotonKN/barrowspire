---
id: I-THHST-4
status: done
implements: FS-THHST
blocked_by: [I-THHST-1]
labels: []
title: "FS-THHST slice 4: dormant monsters lie in a sarcophagus, wake when approached and rise, on the wire (game-service)"
---
Implements FS-THHST §E, §E′, §H

**Author: agent**

## What to Build

- **Dormant slots (R18):** `FieldLayout` gains `Dormant`: a prop kind (`sarcophagus`), a point, a
  wake radius (180 px default), an optional creature table. Each slot builds a prop entity (a new
  component plus transform) with the field, never removed, not a wall, not interactable. While
  occupied no monster exists for it.
- **The wake (R19):** on the tick a player in play (never fallen) comes within the wake radius, the
  slot rolls its monster onto the prop's point and turns unoccupied. The monster's action is the
  new `rise` for 1.2 s: no move, no turn, no strike; it can be hit and killed. After the rise it
  hunts its last attacker if hit during the rise, else the waker (nearest in play inside the
  radius on the wake tick), as if hit by them.
- **The seam (R20):** one population method wakes a given set of slots on a waker with the same
  rise; unoccupied slots are skipped. Only tests call it here.
- **After the wake (R21):** the risen monster is a post monster with the prop as home and stays
  awake if it leashes back. When it dies the slot waits the place's respawn delay and the D26 wait
  at the prop, then is occupied again with no monster.
- **Wire (R22, R23):** `MonsterActionRise = "rise"`; a field's state carries `dormant_props`
  (`entity_id`, `prop`, `position`, `occupied`), absent in the hub, a run, and a field with none.
- **Dev yard (R35):** two slots, a level-20 ghoul and a zombie, each in a sarcophagus, re-armed 10 s
  after death.

## Acceptance Criteria

- [ ] An occupied slot has no monster entity; its prop is on the state with `occupied: true`.
- [ ] A player in play within 180 px wakes it: a monster on the prop with action `rise` for 1.2 s,
      never moving or striking in that time, damageable and killable; then it targets the waker or
      its last attacker; the prop shows `occupied: false`.
- [ ] A fallen player inside the radius wakes nothing.
- [ ] The seam rises every occupied slot named and skips an unoccupied one.
- [ ] A risen monster that leashes home stays awake; once it dies the slot is occupied again after
      the delay and wakes again on the next approach; re-arm waits while a player stands within
      `MonsterDelverExclusion`.
- [ ] A stun during the rise is applied and the rise clock keeps running.
- [ ] Serializer tests: `rise` on the wire; `dormant_props` present in a field with slots and absent in the hub and a run.
- [ ] `make test` in game-service: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_place.go` (`FieldLayout.Dormant`)
- `game-server/game-service/internal/game/field_population.go` + test (**hotspot**)
- `game-server/game-service/internal/components/monster.go` (`MonsterActionRise`, rise timer) and a new `components/dormant.go`
- `game-server/game-service/internal/game/factory.go` (prop entity constructor)
- `game-server/game-service/internal/systems/monster_ai.go` + test (**hotspot**: the rise hold)
- `game-server/game-service/internal/serializer/state_serializer.go` + test (**hotspot**: `dormant_props`)
- `game-server/game-service/internal/types/messages.go` (`DormantPropState`)
- `game-server/game-service/internal/game/dev_test_room.go` (**hotspot**)

## Blocked By

- I-THHST-1: placements in the layout and the dev yard.

## Spec Reference

FS-THHST §E R18–R21, §E′ R22–R23, §A R4, §H R35 (dormant); User Stories 10–14, 24; Acceptance
Criteria 9–13, 17 (server half); Edge States "Stun on a rising monster", "Killed during the rise",
"Two players at a sarcophagus at once", "Wake seam on a slot whose monster is up", "Player standing
on the prop at re-arm time".

## TDD Approach

- RED: a slot at (500, 500); a player at 300 px: no monster; move the player to 150 px; tick;
  assert one monster at (500, 500) with action `rise`, and none striking for 1.2 s.
- GREEN: dormant slots in `fieldPopulation`, the rise hold in `MonsterAISystem`.
