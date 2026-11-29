---
id: I-T60CR-3
status: done
implements: FS-T60CR
blocked_by: [I-KX24C-1]
labels: [ready-for-agent]
title: "FS-T60CR slice 3: a delver's run currency on the server and the wire, collected from a chest or sack, lost on death"
---
Implements FS-T60CR §A R1–R5, §B R7–R8 (chests and sacks), R10, R12

## What to Build
Fill FS-KX24C's currency seam for containers, solo: run currency held with the delver's body,
sent on their own state, collected by the taker when a chest or sack opens, zeroed on death.

- A run-currency value on the delver's body (a small component or a field on the player's run
  state): pouch gold, diamonds, fulgurite, all 0 at seating. Methods to add and to take/restore gold
  so FS-9JV5K §Change can spend the pouch later; gems are never spent.
- The KX24C seam, called with the source and the taker on a container's first open (the delver whose
  timed open completed it), adds the source's gold to the taker's pouch and a gem to the taker's
  count. Collected once per source. **No split yet** (slice 4): the taker takes all.
- Wire: `current_player.run_currency {gold, diamonds, fulgurite}` on every run state, zeros
  present; never on `other_players`; absent in the hub and the fields.
- Death: a delver settled as a death (`settleDeath`, forfeit and grace-expiry included) has their
  run currency zeroed and nothing of it is dropped anywhere. Escape leaves it in place for slice 6.
- Fields and the hub never call the seam with currency (assert).

Files: `game-server/game-service/internal/components/` (a run-currency component or `player.go`),
`internal/game/` (a new `run_currency.go` with the seam's body, `timed_open.go` call site if KX24C left
the taker out, `settle_on_resolve.go`), `internal/types/messages.go` (`CurrencyState` on
`CurrentPlayerState`), `internal/serializer/state_serializer.go`, tests beside each
(`internal/serializer/` a `run_currency_test.go`).

## Acceptance Criteria
- [ ] A delver's first run state carries `run_currency` all zeros; a hub or field state has no key; no `other_players` entry carries it
- [ ] A solo delver opening a chest whose plunder holds 30 gold has pouch 30; reopening adds nothing
- [ ] A plunder gem goes to the taker's diamond or fulgurite count
- [ ] A reconnect inside the grace receives the same `run_currency`
- [ ] A delver settled as a death has all zeros afterwards; no container, pile or teammate gains it
- [ ] A field container never changes any run currency
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-KX24C-1 (the currency seam)

## Spec Reference
FS-T60CR §A R1–R5; §B R7, R8 (chests and sacks), R10, R12. User stories 1, 3, 5, 11, 15, 17, 25, 26.

## TDD Approach
- RED: a chest opened through the seam with 30 gold by delver A gives A's state `run_currency.gold == 30`
- GREEN: the component, the seam's add, the serializer field
