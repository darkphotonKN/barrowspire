---
id: I-JKGJF-17
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10, I-2A6D8-1, I-2A6D8-2]
labels: [blocked]
title: "FS-JKGJF slice 17: floor 2 of the trial has FS-2A6D8's stairs down, and the trial's floors are kept (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R42), R44

**Lane: agent, server work In by the charter.** **Blocked on a sibling FS:** `FS-2A6D8` in
`blocked_by` stands for its issues that build the kept-floor store and floor change (§A-§C) and
the stairs down (§D); the coordinator replaces it with those ids. FS-2A6D8 R25 leaves placing a
trial floor's stairs down to this slice and applies its store to a trial floor unchanged.
**Hotspot:** `dev_room_trial.go` and its test are shared by slices 10-17: one at a time.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: floor
  2's build lays its stairs down at its arrival point through FS-2A6D8's builder
- Maybe `game-server/game-service/internal/game/session.go`: only if FS-2A6D8's restore path sits
  after `buildFloor`'s trial branch, so a kept trial floor is restored rather than rebuilt
- `game-server/game-service/internal/game/escape_plan.go` (FS-36KZS's file, coordinator-added after
  I-JKGJF-15's review): `lockEscapeDoorFromPlan` / `lockEscapeDoors` relock every escape door on a
  restored floor before the pull, the trial's doors home included (FS-JKGJF R30). Mark the door
  home so the lock skips it, or limit the lock to the plan's door on its door floor
- Not expected: FS-2A6D8's store files, any client file

## What to Build

Floor 2's stairs down stand at its arrival point. Taking them with the party gathered restores
floor 1 exactly as left (opened rooms open, dead monsters dead, hired allies there), never rebuilt
or rerolled; climbing again restores floor 2. Entering the trial afresh still builds a fresh
trial.

## Acceptance Criteria

- [ ] Floor 2 holds stairs down at its arrival point; floor 1 has none.
- [ ] Open a chest on floor 1, climb, go down: the chest is still open and nothing new stands.
- [ ] Climb again: floor 2 is as left.
- [ ] Before the pull, go down to floor 1 and climb back: both floors' doors home are still
      unlocked (R30), and floor 2's run escape door is still locked.
- [ ] A new trial after leaving is fresh on both floors.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10; FS-2A6D8's kept-floor store, floor change and stairs-down issues (coordinator fills
the ids).

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: R15, R33 (the stairs down), R42; AC "With FS-2A6D8
in"; Edge State: allies stay behind and are there on return.
