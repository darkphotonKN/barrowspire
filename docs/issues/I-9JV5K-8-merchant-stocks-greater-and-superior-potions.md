---
id: I-9JV5K-8
status: done
implements: FS-9JV5K
blocked_by: [I-P9G8R-7]
labels: [ready-for-agent]
title: "FS-9JV5K slice 8: the merchant stocks the Greater and Superior potions in place of the smallest"
---
Implements FS-9JV5K §Change: Pouch and potion sizes at the merchant

**Lane: agent** (game-service).

## What to Build
The stock half (P1–P3), still paid from the wallet as today (the pouch is slice 9).

- Replace the one health potion line with two, first in the stock: `greater_health_potion`
  (60 gold, 3) and `superior_health_potion` (120 gold, 2). Each takes the catalogue's health potion
  template (FS-P9G8R S10: consumable, `HealPercent > 0`) whose `HealPercent` is the line's (30, 50).
  A catalogue without that percent sells no line for it and logs at warn, as for the antidote.
- Each line's percent, price and stock are tunables in `seal_tuning.go` beside the other wares'.
  `MerchantPotionPrice`/`MerchantPotionStock` and the `merchantPotion` smallest-healer pick go.
- The two `WareKind`s in `components/merchant.go`; `WareHealthPotion` retired. `knownWare` accepts
  the two and no longer `health_potion`, so a `buy` of it is refused `sold_out` at once (the
  unknown-ware path).
- The sold item comes from `wareItem` (Normal, item level 1, required level 1) and carries the
  template's `HealPercent` (I-P9G8R-7 put it on `ItemConfig`).
- Antidote, draught and tome lines unchanged. No other wire change.

## Acceptance Criteria
- [ ] A merchant's wares are Greater (60, 3), Superior (120, 2), antidote, draught, then the tome when offered; no line is the Lesser potion
- [ ] A catalogue with no 50 % template sells Greater only and logs at warn; one with no health potion sells neither (warn)
- [ ] Buying a Greater puts a Greater Heal Potion in the bag at Normal, item level 1, `HealPercent` 30; a Superior at 50
- [ ] A `buy` of `health_potion` is refused `sold_out` with no reserve and no wallet call
- [ ] Existing merchant and purchase tests updated to the new kinds and pass
- [ ] `make test` (lint and check included) passes in game-service

## Blocked By
I-P9G8R-7 (`HealPercent` on `ItemConfig` and the item pool; it also edits `merchant.go`). Through it,
I-P9G8R-6 (the Superior template, migration 000034).

## Spec Reference
FS-9JV5K §Change: Pouch and potion sizes at the merchant P1–P3; Acceptance Criteria (game-service:
the stock, the bought item, `health_potion` refused); Edge States (older client, rollout).

## TDD Approach
- RED: `merchantWares` over a catalogue holding Lesser, Greater and Superior gives Greater (60, 3)
  then Superior (120, 2) then antidote and draught, no Lesser.
- GREEN: the percent lookup, the tunables, the two kinds.

## Files it expects to touch
`game-server/game-service/internal/game/merchant.go`, `internal/game/seal_tuning.go`,
`internal/components/merchant.go`, `internal/game/purchase.go` (`knownWare` only),
`internal/game/merchant_test.go`, `internal/game/purchase_test.go`.
