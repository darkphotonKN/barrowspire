---
id: I-8RZ51-33
status: done
implements: FS-8RZ51
blocked_by: [I-8RZ51-32]
labels: [blocked]
title: "FS-8RZ51 slice 33: the reset price is the points spent × 1 gold, in the shared package, on the wire and in the reset's check (common/passivetree, game-service)"
---
Implements FS-8RZ51 §Change: Reset price by points spent, §P-A (P1–P3), §P-B (P4–P7), P9, P12, P13, §API surface

**Author: agent, server lane by the charter.** The price rule itself, end to end on the server:
the shared function, the hub state's price and the reset's check. After this slice a reset of a
character holding points moves real gold. **Not touched:** wallet-service, character-service,
any `.proto`, any migration, the gateway, `openapi.yaml`.

## Files it expects to touch

- `game-server/common/passivetree/reset.go`, `reset_test.go`: `ResetGoldPerPoint = 1`,
  `ResetPrice(held Ranks)`; `ResetGoldPerLevel` and the price by level removed
- `game-server/common/passivetree/spend.go` and its test: `Spent(held)`, the count `Unspent`
  already takes, shared by both
- `game-server/game-service/internal/gameserver/passive_reset.go`: `resetPricing` takes the ranks
  held; the send prices the HUB body's ranks; "Nothing to unlearn." before any call at every
  price; `points` on every log line
- `game-server/game-service/internal/game/session.go`: reading the seated HUB body's ranks beside
  its level (`SeatedLevel`)
- `game-server/game-service/internal/gameserver/server.go`: `newResetPricing(passivetree.ResetPrice)`
  and `newStateSerializer`
- `game-server/game-service/internal/serializer/state_serializer.go`, `passive_test.go`:
  `PricingResets` and `passiveState` price the body's ranks
- `game-server/game-service/internal/types/messages.go`: the field's comment
- `game-server/game-service/internal/gameserver/passive_reset_test.go`,
  `passive_reset_charge_test.go`: the priced rig prices by points

## What to Build

`passivetree.Spent(held)`: one point per rank of every known node, each node at most its max
rank, nothing for an unknown id. `passivetree.ResetPrice(held)` = `Spent(held)` ×
`ResetGoldPerPoint` (1). The per-level constant and function go. game-service's price function
takes the ranks held; the reset's check and every world's serializer read it and both price the
HUB world body's ranks, so `current_player.passive_reset_price` is the price of the
`passive_ranks` in the same frame and the price shown is the price checked. The level is read for
the log line only. A character in play holding no rank is refused "Nothing to unlearn."
(`nothing_held`) before any call at every price, on every send. Ranks under unknown ids alone
reset at price 0 with no wallet call. A re-send is priced afresh; one whose points changed is
refused "The price has changed." (the owner-accepted gap, P12: assert the refusal, do not work
around it). Every log line carries `points` after `stage`. The flow, the key, the words and the
reasons do not change.

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: Reset price by points spent §Acceptance Criteria, "Price (common)" and
      "Pricing (game-service)", every line.
- [ ] "Priced per send" holds with the production price function: the stale record's failed
      refund is retried by the same id at the same price (slice 32's rule keeps the record); a
      debit of unknown outcome, then a spend, then the same id at the old shown price is refused
      "The price has changed." with nothing called; the convergence test ends charged, reset and
      refunded at most once each.
- [ ] Every line carries `points` after `stage`; U20's leading fields and their order unchanged.
- [ ] `grep -r ResetGoldPerLevel game-server` finds nothing.
- [ ] No change under `wallet-service`, `character-service`, `common/api/proto`, `api-gateway`
      or any migration.
- [ ] `make test` green in `game-server/common` and in game-service (lint and check included).

## Blocked By

I-8RZ51-32 (without it, a failed stale-record refund and a landed-but-unanswered reset stop
converging as soon as the price follows the points).

## Spec Reference

FS-8RZ51 §Change: Reset price by points spent: P1–P7, P9, P12, P13, §Edge States (nothing spent,
not enough gold, a point spent while the card is open, level-up in town, a specialization held,
unknown ids), §API surface. User stories 1, 4, 5, 8, 10–13. ADR-0112 Decision 1.

## TDD Approach

- RED: `ResetPrice` of seven ranks over known nodes, a specialization among them, is 7; of none,
  0.
- GREEN: `Spent`, the rate, the function. Then RED: a hub frame with those ranks carries
  `passive_reset_price: 7` at any level; GREEN: the serializer and the check price the body's
  ranks.
