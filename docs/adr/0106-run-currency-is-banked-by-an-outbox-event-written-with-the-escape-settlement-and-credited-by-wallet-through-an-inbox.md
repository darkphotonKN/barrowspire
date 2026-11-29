# ADR-0106 — Run currency is banked by an outbox event written with the escape settlement and credited by wallet through an inbox

Status: accepted
Date: 2026-11-29
Scope: `game-server/game-service` (the escape settlement's outbox write), `game-server/common`
(the event's proto and routing key), `game-server/wallet-service` (the consumer, its inbox, the
credit)
Realized by: [FS-T60CR](../specs/T60CR-run-currencies.md) (banking at escape)
Builds on: [ADR-0040](0040-players-settle-on-resolve-one-event-pair-per-player-applied-at-once.md)
(per-player settlement, deterministic event ids, Rollback on pod death),
[ADR-0069](0069-the-outbox-relay-locks-its-batch-with-skip-locked-and-may-publish-inside-the-transaction.md)
(the outbox relay), [ADR-0009](0009-idempotency-belongs-to-the-caller.md) (the caller mints the key)
Related: [ADR-0104](0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md)
(the pouch the merchant spends first), [ADR-0005](0005-wallet-owns-balance-ledger-is-a-reconciliation-record.md)
(wallet owns the balance), [ADR-0006](0006-only-balanced-movements-are-recorded.md) (no ledger entry
for gold with no counterparty)

## Context

FS-T60CR makes gold, diamonds and fulgurite findable in the Spire. Found currency sits in the
delver's run state (gold in their **pouch**, gems beside it) and is unsafe like a run find: lost on
death, banked to their wallet account only when they escape. game-service has no wallet credit
today; it only debits for the merchant (ADR-0093, over gRPC, off the tick).

Two shapes were on the table at scoping:

- **A direct gRPC `Credit` from game-service** at the delver's escape, off the tick, keyed by run
  and member, as the merchant's debit is.
- **An event written with the settlement**, consumed by wallet through an inbox.

A settlement already rides game-service's outbox: each delver's `items.extracted` and
`match.ended` pair is written in one transaction under ids derived from run, member and event
type (ADR-0040), and the pod retries that write until it commits or the pod goes away. A pod that
dies before a delver's settlement commits rolls the run back for them (FS-GV8WN §C R10). The
banking has to agree with that settlement: a delver whose finds are carried out must have their
currency banked, and one whose run rolled back must not.

The user's standing preference is the standard pattern: outbox and inbox, all or nothing.

Recorded without adversarial review: approved 2026-11-29 under the slow-crawl-rewards charter as
its default for FS-T60CR, with no `challenge-me` pass. The scoping session's notes carried it
`(not challenged)`.

## Decision

1. **Banking rides the escape settlement's outbox transaction.** When a delver is settled as
   escaped and carries any run currency, game-service writes one `currency.banked` row in the same
   transaction as that delver's settlement pair, on the game events exchange. The settlement and
   the banking commit together or not at all. A death writes none.
2. **One event per delver per run, under a deterministic id**, derived from run id, member id and
   the routing key, exactly as the pair's ids are (ADR-0040 Decision 2). A settlement written twice
   collapses onto one row. The event carries the member, the run and the three amounts: gold,
   diamonds, fulgurite.
3. **wallet consumes it through its inbox.** wallet-service's own queue, bound to the routing key,
   marks the event id in `processed_events` and credits the member's account (gold, diamonds and
   fulgurite) in **one** database transaction. A redelivered event finds its mark and credits
   nothing. Failures follow wallet's existing retry topology: delayed retries, then the parking
   queue.
4. **Pod death before the commit loses the currency.** It is the same Rollback a settlement has
   (FS-GV8WN §C R10): no row, no banking, and the delver's run never happened for them. Nothing
   tries to recover a pouch from memory.
5. **No synchronous apply.** Unlike items (ADR-0040 Decision 3), nothing waits on the wallet:
   banked currency appears whenever the relay and the consumer have run. No player flow needs the
   balance at the moment of escape.

## Rejected

- **Direct gRPC `Credit` at escape.** It is a second write beside the settlement with its own
  failure modes: the settlement can commit and the credit fail (a pod dying in between loses the
  currency of a run that was carried out), or the credit can land for a settlement that then rolls
  back. Agreement would need retries and a recovery path, which is what the outbox already gives.
- **Folding the amounts into `items.extracted`** and having wallet consume that. It couples wallet
  to the items payload and its partial and sweep semantics, and every items consumer would carry
  wallet's fields.

## Consequences

- A banked balance is eventually consistent: just after escape, the purse line and gem counts may
  still show the old balance until the event is consumed. The client reads the wallet on each open
  of the gear overlay, so it catches up without a push.
- wallet gains its first game-events consumer: a queue, its binding, retry and parking queues, and
  an account write that credits three balances under one inbox mark. The composite
  `(event_id, event_type)` key of `processed_events` already allows a second event type.
- An event parked after its retries (no account for the member, a bad payload) is currency that
  never landed. It is visible in the parking queue and can be replayed; it is never silently lost.
- Banked gold enters the economy with no counterparty, as a mail credit does: it writes no ledger
  entry (ADR-0006).
- Pouch gold spent at the merchant (ADR-0104) is never in the event: only what is left at escape
  is banked.
- Any world whose visits never settle (the dev test room, the dev room trial) never banks, by
  construction: no settlement, no row.
