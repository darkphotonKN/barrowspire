---
id: I-T60CR-6
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-2, I-T60CR-3]
labels: [ready-for-agent]
title: "FS-T60CR slice 6: an escaped delver's run currency written as currency.banked in the settlement's outbox transaction"
---
Implements FS-T60CR §C R13–R16, R19 · ADR-0106 Decisions 1, 2, 4

## What to Build
- A delver settled as escaped (own escape, disconnected and settled as escaped, the run's end) with
  any non-zero run currency carries a `CurrencyBankedEvent` (slice 2's proto) in their settlement's
  formatted data. A death, or all zeros, carries none.
- `writeMatchEndOutbox` writes it as a third outbox row in the **same** transaction as the pair, on
  `game.events` with routing key `currency.banked`, id `settlementEventID(runID, memberID,
  currency.banked)` (always the member's own id, not the members key, so one row per run and member
  across paths). The settlement writer's retries carry it unchanged.
- Amounts are the run currency at the settlement, after any merchant spend.
- Worlds that never settle (the dev test room) never write it, by construction; pin with a test. The
  dev Endgame run banks like any run.

Files: `game-server/game-service/internal/types/game.go` (`FormattedMatchData` gains the event and
its member), `internal/game/settlement_id.go` (the id), `internal/game/service.go`
(`formatMatchData`, `writeMatchEndOutbox`), `internal/game/settle_on_resolve.go` (snapshot the run
currency with the settlement), tests beside each.

## Acceptance Criteria
- [ ] An escaped delver with 40 gold and 1 diamond produces exactly one `currency.banked` row in the pair's transaction, under the deterministic id
- [ ] Writing the same settlement twice leaves one row
- [ ] All-zero run currency, or a death, produces no row
- [ ] A disconnected delver settled as escaped and one settled as escaped at the run's end each produce their row
- [ ] The amounts are the pouch after a merchant spend (pin with the pouch's take)
- [ ] The dev test room writes no row
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-T60CR-2 (the event proto), I-T60CR-3 (run currency on the body)

## Spec Reference
FS-T60CR §C R13, R14, R15, R16, R19; ADR-0106. User stories 4, 16, 22–24.

## TDD Approach
- RED: `writeMatchEndOutbox` for an escaped delver carrying currency writes three rows in one tx, the third with routing key `currency.banked` and the derived id
- GREEN: the event on `FormattedMatchData`, its row in the tx
