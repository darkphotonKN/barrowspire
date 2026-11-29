---
id: I-T60CR-2
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-1]
labels: [ready-for-agent]
title: "FS-T60CR slice 2: the currency.banked event and wallet's inbox consumer that credits it"
---
Implements FS-T60CR §C R15, R17–R18 · ADR-0106 Decisions 2–3

## What to Build
The event contract and its consumer. Producing it is slice 6.

- `common/api/proto/events/game.proto`: `CurrencyBankedEvent { event_id, session_id, member_id,
  character_id, gold, diamonds, fulgurite }`; `make gen` in `game-server/common`, generated Go
  committed with it. `common/constants/events.go`: routing key `CurrencyBanked = "currency.banked"`
  and wallet's queue name for it.
- wallet-service: a new consumer beside the signup one. Its own durable queue bound to
  `currency.banked` on `game.events` (declare the exchange too, as the signup consumer does for
  auth's), its own retry delay queues and parking queue named off this queue, same topology and
  `x-retry-count` handling as `amqp_consumer.go`.
- A usecase `BankEscapeUC`: in **one** transaction, `MarkEventProcessed(event_id, currency.banked)` in
  `processed_events`, load the member's account, `CreditEscape` (slice 1), save, under `withRetry`.
  Already marked → ack, credit nothing. No ledger entry (ADR-0006).
- Error routing: transient (DB down, `ErrMaxRetries`) → retry queues then park; no account for the
  member, a payload that will not decode, a negative amount → park at once, nothing credited.
- Wire it in `internal/config/services.go` and `cmd/server/main.go`. Log with `slog`.

Files: `game-server/common/api/proto/events/game.proto` + generated Go,
`game-server/common/constants/events.go`, `game-server/wallet-service/internal/account/`
(a new `currency_banked_consumer.go` + test), `internal/account/usecase/bank_escape_usecase.go` (+ test,
and a trace wrapper if the usecase layer's pattern needs one), `internal/config/services.go`,
`cmd/server/main.go`.

## Acceptance Criteria
- [ ] A delivery credits gold, diamonds and fulgurite and marks the inbox in one transaction
- [ ] A redelivery of the same event id credits nothing and is acked
- [ ] A transient failure walks the delay queues; the credit lands once the database answers
- [ ] No account, an undecodable payload or a negative amount lands in the parking queue with nothing credited
- [ ] A failure after the mark rolls the mark back with the credit (no half-apply)
- [ ] No ledger entry is written
- [ ] `make test` passes in wallet-service and common

## Blocked By
I-T60CR-1

## Spec Reference
FS-T60CR §C R15, R17, R18; ADR-0106. User stories 22, 23, 28.

## TDD Approach
- RED: `BankEscapeUC.Handle` with a fresh event id credits the account; the same id again leaves it unchanged
- GREEN: the inbox mark and `CreditEscape` in one tx, then the consumer's routing
