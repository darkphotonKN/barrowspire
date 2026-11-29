---
id: I-T60CR-5
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-3]
labels: [ready-for-agent]
title: "FS-T60CR slice 5: a kill's currency held on its drop pile, a currency-only kill lays one, the first opener collects"
---
Implements FS-T60CR §B R8 (drop piles)

## What to Build
- The KX24C seam, called from the kill consumer with the kill's position and killer, holds the
  kill's gold and gem on a drop pile: on the pile the kill laid for its items or potion, or on a new
  pile laid where the monster fell when the plunder held only currency (`CreateDropPileEntity` with no
  items, plus the held currency).
- The pile's currency is collected by the first delver to open it, through the same collection as
  slice 3 (and the split of slice 4 once merged), exactly once. An itemless pile whose currency was
  taken is an empty pile as today.
- No session lock on the tick (the kill consumer's rule).

Files: `game-server/game-service/internal/components/container.go` (or a held-currency component),
`internal/game/factory.go` (`CreateDropPileEntity`), `internal/game/monster_drops.go` (the seam call
site KX24C left), `internal/game/run_currency.go`, the drop pile's open path, tests.

## Acceptance Criteria
- [ ] A kill whose plunder holds gold and no item or potion lays a drop pile; opening it adds the gold to the opener's pouch
- [ ] A kill with items and gold: the pile shows the items and the opener collects the gold once
- [ ] A second open of the same pile collects nothing
- [ ] A kill with no items, potion or currency lays no pile (as KX24C)
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-T60CR-3

## Spec Reference
FS-T60CR §B R8 (drop piles, the currency-only pile). User stories 2, 25.

## TDD Approach
- RED: a kill record through the seam with 6 gold and no items yields one drop pile; its first open gives the opener 6
- GREEN: the held currency on the pile and the open-time collection
