---
id: I-JKGJF-14
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10, I-JKGJF-13]
labels: [blocked]
title: "FS-JKGJF slice 14: floor 2 of the trial holds all five seals, standalone and unchained, gating nothing (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R35), R29, R44

**Lane: agent, server work In by the charter.** Existing kinds only; independent of the sibling
FSs. **Hotspot:** `dev_room_trial.go` and its test are shared by slices 10-17: one at a time.
After I-JKGJF-13 (floor 2's two hidden rooms, one of them the stair key's).

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: the five
  seal rows on floor 2: each kind's `plan` (via `sealKinds`) and its pieces laid at once; the
  gate laid at floor 2's stairs-room doorway (`layout.Stairs.Barrier`) while any gate-holding seal
  stands; the Chasm dug across floor 2's stairs room (`digChasm`, `layChasm`) with its bridge lever
  on the far side; the stair key in its hidden room
- Maybe `game-server/game-service/internal/game/seal.go`: a lay that stands every seal's pieces
  from the build with no chain (today `laySeals` lays only stage 1's and `layNextStage` lays the
  next on a break), called by the trial; a Spire floor's chain unchanged
- Not expected: the seal kinds' own files (`lever_order.go`, `weighted_plates.go`,
  `hidden_key.go`, `chasm.go`, `braziers.go`) beyond a call they already expose, any client file

## What to Build

Lever Order, Weighted Plates, Hidden Key, Chasm and Braziers on floor 2, one seal each, each
through its own kind's plan and work, forced on. None chained: every seal's pieces stand from the
build, and breaking one lays nothing and wakes only its own ambush (from I-JKGJF-10's floor pool).
They stand where their kinds put them on a Spire floor, each in quarters of their own; the key in
its hidden room; the Chasm across floor 2's stairs room with the gate at its doorway, shut while a
gate-holding seal stands and opened on the tick the last one breaks. Floor 2 is the top: its stairs
room holds no stairs, so nothing is gated; floor 1's climb is never refused by a seal.

If floor 2's stairs room is too small for the Chasm, or any seal's plan finds no room, retune floor
2's seed or set (`Tunes FS-JKGJF`, R28) and say so in the PR.

## Acceptance Criteria

- [x] Floor 2 holds five seals, one of each kind, at once; no seal has a later stage waiting.
- [x] Each breaks by its own working (one test per kind through its public interact path);
      breaking one lays no other seal's pieces.
- [x] The gate opens on the tick the last gate-holding seal breaks; the Chasm's bridge lowers its
      lane.
- [x] Floor 1 has no seal and its stairs climb once the party is gathered.
- [x] A Spire floor's seals and chain unchanged (seal tests green).
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10, I-JKGJF-13.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: C10, R33 (floor 2: the five seals), R35; AC "Floor
2's five seals stand at once"; Edge States: every seal broken, a two-body seal with one delver.
