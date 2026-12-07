---
id: I-JKGJF-15
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10, I-36KZS-1, I-36KZS-2, I-36KZS-3, I-36KZS-4]
labels: [blocked]
title: "FS-JKGJF slice 15: the trial lays FS-36KZS's switch and escape-door chambers and one reward chamber of each content (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R40), R28, R44

**Lane: agent, server work In by the charter.** **Blocked on a sibling FS:** `FS-36KZS` in
`blocked_by` stands for its issues that build the run's escape plan (§A), mystery chambers in the
layout (§B), the mystery wall (§C), the door and switch in their chambers (§D) and reward chambers
(§E); the coordinator replaces it with those ids. **Hotspot:** `dev_room_trial.go` and its test
are shared by slices 10-17: one at a time.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: the
  trial sets its escape plan (door floor 2, switch floor 1, no draw); both floors' parameter sets
  ask for an owed chamber and a reward chamber; rows that lay the switch's chamber (floor 1), the
  escape door's chamber (floor 2), the better-chest reward chamber (floor 1) and the merchant
  reward chamber (floor 2), each through FS-36KZS's builders forced on, with no roll; the trial's
  own start-room doors stay unlocked
- Maybe the per-floor seeds (`Tunes FS-JKGJF`, R28): the chamber carve may need a retune for every
  row to fit
- Also reconcile what FS-36KZS retires that the trial reads today: `p.EscapeDoor = false` in the
  trial's params and `isRoleRoom` in `planRoomTrialContents` (FS-36KZS §B R17, §D R29)
- Not expected: FS-36KZS's own files, any client file (the wall's and door's looks are FS-36KZS's)

## What to Build

Through FS-36KZS's builders, forced on: the switch behind a mystery wall on floor 1, the escape
door in its chamber on floor 2, a reward chamber holding the better chest on floor 1 and one
holding the merchant on floor 2. Each wall stands where FS-36KZS allows one and is found, opened
and shown as FS-36KZS has it. Pulling floor 1's switch unlocks floor 2's escape door and raises the
run-wide line; stepping through it is an escape, unsettled. The chamber merchant's buys follow the
no-wallet rule. The trial's start-room doors stay unlocked and no switch changes them.

## Acceptance Criteria

- [x] Floor 1 holds the switch's chamber and a better-chest reward chamber; floor 2 the escape
      door's chamber and a merchant reward chamber; each behind a mystery wall.
- [x] Pulling floor 1's switch, then climbing: floor 2's escape door is unlocked; stepping through
      settles nothing.
- [x] The start-room doors on both floors stay unlocked before and after the pull.
- [x] Every earlier row on both floors still stands.
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10; FS-36KZS's escape plan, chamber, mystery wall, door/switch and reward chamber issues
(coordinator fills the ids).

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: R30, R33 (FS-36KZS rows), R40; AC "With FS-36KZS
in"; Edge States: a sibling not yet built, a sibling's generator change moves a layout.
