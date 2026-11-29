---
id: I-9JV5K-9
status: done
implements: FS-9JV5K
blocked_by: [I-T60CR-3, I-T60CR-4, I-9JV5K-8]
labels: [ready-for-agent]
title: "FS-9JV5K slice 9: a purchase spends the buyer's pouch first and debits the wallet only for the rest"
---
Implements FS-9JV5K §Change: Pouch and potion sizes at the merchant

**Lane: agent** (game-service). ADR-0104 is the rule; ADR-0096 governs the wallet part.

## What to Build
The payment half (P4–P11), in the purchase book.

- After every R6 refusal passes, on the tick: take `min(pouch, price)` from the buyer's own pouch
  (the take/restore methods I-T60CR-3 put on run currency) with the stock reserve. Record the
  **pouch share** and the **remainder** (`price − share`) on the purchase. Gems never spent; no
  teammate's pouch touched.
- Remainder 0: no wallet call; grant on the same tick by the existing success path (bag, at the feet,
  tome carried), reply `{success: true, ware}`; nothing left in flight. Works with no wallet.
- Remainder > 0: debit it off the tick as today, same key, `amount` = remainder. No wallet configured:
  refuse `wallet_unavailable` before any take (pouch and stock untouched).
- Every sale counts toward the key's `n`, pouch-paid ones too (P7).
- Refusal or `outcome_unknown` with the buyer present (a body in a disconnect grace counts): add the
  share back to their pouch on the tick that applies the answer, then release the reserve by R10–R12
  (after a floor change: share restored, no stock released).
- Buyer gone (escaped, died, removed, or the run ended and the book closed) with a refusal or unknown
  answer: the share is **lost**; log at warn with key, buyer, ware, price, share and remainder.
  The closed book logs a lost share as it logs a paid purchase today.
- Every purchase log line naming a price also names the share and the remainder; never the token.
- Banking is untouched: the share is out of the pouch, so a settlement during a pending purchase
  banks without it (I-T60CR-6 reads the pouch as it stands).

## Acceptance Criteria
- [ ] Pouch 100, Greater: pouch 40, a fake wallet counts 0 calls, granted and `success` replied on the same tick; the same with no wallet configured
- [ ] Pouch 50, Greater: pouch 0 on the tick, one `Debit` of 10 under the purchase key; on success granted, pouch stays 0
- [ ] Pouch 50, the remainder answered `not_enough_gold`, `no_wallet`, `wallet_unavailable` or `outcome_unknown`: pouch 50 again, stock back, reason replied (ADR-0104's pinned test)
- [ ] A take giving the buyer 12 while pending, then a refusal: pouch 62
- [ ] A floor change while pending, then a refusal: share restored, no stock released
- [ ] Pouch 0: the full price debited, as before
- [ ] No wallet, pouch 50, Greater: refused `wallet_unavailable`, pouch 50, stock 3
- [ ] The buyer escapes while pending: run currency at the settlement excludes the share; a later refusal restores nothing and logs at warn with key, buyer, ware, price, share, remainder; the same for a buyer who died and for a run that ended
- [ ] No sale changes a diamond or fulgurite count
- [ ] A pouch-paid sale then a wallet sale by one buyer carry keys `…:1` and `…:2`
- [ ] `make test` (lint and check included) passes in game-service

## Blocked By
I-T60CR-3 (the pouch and its take/restore methods), I-T60CR-4 (the last T60CR edit to
`run_currency.go` and the split, serialized ahead so a needed method lands on a settled file),
I-9JV5K-8 (`purchase.go`, serialized).

## Spec Reference
FS-9JV5K §Change: Pouch and potion sizes at the merchant P4–P11; Acceptance Criteria (game-service:
the pouch rows); Edge States (exact pouch, two buyers, pouch grows, death, escape, grace, restart).

## TDD Approach
- RED: pouch 50, Greater (60), fake wallet answering `not_enough_gold`: after the answer's tick the
  pouch is 50 and the stock 3.
- GREEN: the share and remainder on the purchase, the take in `buy`, the restore in `settlePurchase`.

## Files it expects to touch
`game-server/game-service/internal/game/purchase.go`, `internal/game/purchase_test.go`; only if a
take/restore method is missing, `internal/game/run_currency.go`.
