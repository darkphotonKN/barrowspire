---
id: I-JKGJF-11
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10]
labels: [blocked]
title: "FS-JKGJF slice 11: floor 1 of the trial holds a trap quarter and the wandering merchant (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R34), R29, R44

**Lane: agent, server work In by the charter.** Existing kinds only; independent of the sibling
FSs. **Hotspot:** `dev_room_trial.go` and its test are shared by slices 10-17: one at a time.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: two
  floor-1 rows (traps, merchant)
- Maybe `game-server/game-service/internal/game/trap.go`: a call that lays the traps' builder on
  one room's trap ground only (called, not copied; R44)
- Maybe `game-server/game-service/internal/game/respite.go` / `merchant.go`: only if the
  respite's planning needs the trial's claimed rooms excluded
- Not expected: `purchase.go` (the no-wallet rule is I-JKGJF-10's), any client file

## What to Build

A floor-1 trap quarter: one room whose content is traps, its traps laid by the traps' builder on
that room's trap ground only, their kinds and spacing as shipped (FS-KE075 §Change: Room variety
R80). The wandering merchant (FS-9JV5K) in a room of its own (respite planning, `layMerchant` at
depth 1), its stock floor 1's; buys follow I-JKGJF-10's no-wallet rule. Both in quarters no other
row holds, never the start room, laid in the Spire floor's order (wall clue still last).

## Acceptance Criteria

- [ ] Floor 1 holds exactly one trap quarter, every trap the traps' builder lays inside that room (a challenge's own pieces, such as the dais's ledge plates, excepted) (the
      floor-2 Chasm's spike plates, when I-JKGJF-14 lands, are on floor 2).
- [ ] Floor 1 holds the merchant in a room of its own; a buy the pouch covers is granted, one it
      does not is refused `wallet_unavailable`.
- [ ] Every earlier floor-1 row still stands.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: R33 (floor 1: trap quarter, merchant), R34, R44;
AC "Floor 1 holds every floor-1 row".
