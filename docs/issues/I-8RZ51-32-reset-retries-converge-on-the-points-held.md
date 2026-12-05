---
id: I-8RZ51-32
status: done
implements: FS-8RZ51
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RZ51 slice 32: a stale record empties only after its refund, and a re-read that finds no rank is a reset landed (game-service)"
---
Implements FS-8RZ51 §Change: Reset price by points spent, §P-C (P8, P10, P11)

**Author: agent, server lane by the charter.** The two rules that let a re-sent reset converge
with nothing remembered between sends, once the price follows the points. Built first, against
the price function seam game-service already has (`resetPricing`, still by level in this slice),
so that slice 33 can change the price rule without breaking a retry. **game-service keeps no
state per reset id.** wallet-service and character-service are not touched; no table, no proto.

## Files it expects to touch

- `game-server/game-service/internal/gameserver/passive_reset.go`: `resetPassiveTree` (on
  `cleared = false` after a debit, credit first and take the answered ranks only once the credit
  landed; at price 0 take them at once), `unlearn` and `resyncRanks` (a re-read answering no rank
  is the reset landed: a success with `resynced: true` on "Reset applied", the Warn "outcome
  unknown" line kept), the comments on `refundReset` (the credit is the send's own price, set
  once before the debit)
- `game-server/game-service/internal/gameserver/passive_reset_test.go`,
  `passive_reset_charge_test.go`

## What to Build

1. A send's price is set once, before the debit, and the credit carries that figure whatever the
   price function would answer by then (P8). The code already reads `reset.price` for both; pin
   it with a test and make sure no path sets it again.
2. After a debit, `cleared = false`: credit first. Landed → the record and the HUB body take the
   ranks answered, "Nothing to unlearn.". Failed → record and body left as they were, the Warn
   "charged but not reset" line, "Could not reset. Try again." (P10).
3. A reset of unknown outcome: after the re-read, no rank held → the send succeeds, nothing sent,
   nothing credited; ranks held or no answer → refused as today (P11).

**The existing test `TestResetPassiveTree_Priced_AFailedRefundIsRetriedByTheSameID`
(`passive_reset_charge_test.go`) must be rewritten, not kept.** Its first case asserts "the
record empties all the same" after the failed credit and then expects the re-send to reach the
credit over an empty record. Under per-send pricing that cannot hold once the price follows the
points (an empty record prices 0 and is refused before any call). The case that still makes sense
is the one P10 describes: after the failed credit the record still holds its ranks, the re-send at
the same shown price finds the debit taken and the reset recorded, the credit lands, the record
empties, "Nothing to unlearn.", charged once, refunded once. Its second case ("the record gained
ranks before the re-send … still refunded") no longer holds in general: a spend that changes the
points changes the price and the re-send is refused (FS P12, owner-accepted); drop it here and
let slice 33 assert the refusal. Its third case (a known id that cleared ranks is never refunded)
stands.

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: Reset price by points spent §Acceptance Criteria, "Priced per send": the
      credit is the amount debited with the price function changed before the credit; the stale
      record with the credit landing and with it failing then landing on the re-send; the unknown
      outcome with the re-read answering no rank (at a price above 0 and at 0), answering ranks,
      and not answering; a landed reset's id sent again.
- [ ] game-service holds no state per reset id between sends.
- [ ] The convergence test still ends charged, reset and refunded at most once each.
- [ ] No change under `wallet-service`, `character-service`, `common/api/proto` or any migration.
- [ ] `make test` (lint and check included) green in game-service.

## Blocked By

None.

## Spec Reference

FS-8RZ51 §Change: Reset price by points spent: P8, P10, P11, §Edge States (character-service down
after the debit, the refund fails, a stale record never re-sent, double press). User stories 6, 7.
ADR-0112 Decisions 2–4.

## TDD Approach

- RED: a stale record priced at 20 whose credit fails still holds its ranks; the same id re-sent
  credits 20 and then empties it.
- GREEN: credit before taking the answered ranks.
- RED: a reset answering Unavailable whose re-read answers no rank returns no refusal.
- GREEN: the re-read's answer decides.
