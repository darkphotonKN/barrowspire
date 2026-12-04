# ADR-0110 — Passive ranks fall at a reset; game-service serialises a member's passive writes and coordinates the reset's charge

Status: accepted
Amended by: [ADR-0112](0112-a-resets-price-is-the-points-held-priced-afresh-on-every-send.md) — Decision 4 (the price is computed from the points held, not the level, afresh on every send) and the amount of Decision 3's refund (the credit is what that same send debited). Decisions 1 and 2 and the rest of 3 stand unchanged.
Date: 2026-12-02
Scope: `game-server/common/passivetree` (the reset price), character-service's `ResetPassiveRanks`
RPC and its `passive_resets` table, game-service's `reset_passive_tree` action, its per-member
guard over passive writes, and the reset's wallet calls.
Amends: [ADR-0083](0083-character-service-owns-passive-ranks-and-the-spend-rule-is-one-shared-package.md),
its Consequences "concurrent spends are serialised by the row lock, and the character in play
merges answers by higher rank per node" and "A change that would invalidate saved ranks needs a
refund path first, which does not exist". Its Decision stands unchanged.
Realized by: [FS-8RZ51](../specs/8RZ51-passive-skill-tree.md) § Change: A reset at the Confessor
(U1–U38; §U-B the reset, §U-C the charge, U28 the guard).
Builds on: [ADR-0009](0009-idempotency-belongs-to-the-caller.md) (idempotency belongs to the
caller), [ADR-0093](0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md),
[ADR-0096](0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md),
[ADR-0104](0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md)
(the in-run purchase's idempotent debit, unknown outcomes logged not re-driven, no wallet call
for nothing owed).

## Context

ADR-0083 was written when ranks could only rise. Two of its Consequences rest on that:

- concurrent spends are safe because the row lock serialises them in character-service, and the
  character in play merges each answer by keeping the higher rank per node, so answers arriving
  out of order still leave it right;
- nothing could take a rank back, so there was no refund path.

On 2026-11-24 the owner asked for the chapel's Confessor to reset the whole tree for a
level-based price ("跟教堂牧師說話可以選擇重置天賦", "根據等級來算費用"), and on 2026-12-02 for
that price to be charged through the same instant-trade flow as the in-run merchant: debit first,
reset, refund if the reset fails, no hold and no ledger entry.

A reset makes ranks fall. A higher-rank merge would undo it: a spend answer that arrives after
the reset would put a rank back on the character in play that character-service no longer holds.
And a price means the reset has to be paid for exactly once, by the right member, with the gold
returned when the reset does not happen.

## Decision

1. **Ranks fall only at a reset, and a reset is idempotent by its own id.** character-service's
   `ResetPassiveRanks` takes a caller-minted reset id. In one transaction under the same
   character row lock a spend takes, it records `(character_id, reset_id)` in `passive_resets`
   and deletes every rank only when the id is new. A known id deletes nothing and answers with
   the ranks held now, so a re-sent reset never wipes points spent after it. The target rank
   stays the spend's key (ADR-0083 Decision 4).
2. **game-service serialises a member's passive writes.** A spend and a reset for one member never
   run at the same time: a per-member guard in game-service holds each until its answer has been
   applied. The character in play **replaces** its ranks with the reset's answer rather than
   merging by higher rank. The row lock in character-service stays the truth; the guard keeps the
   copy in play from being rewound by an answer that arrives late.
3. **game-service coordinates the reset's charge, not character-service.** It already holds the
   member's token and calls wallet as the member, as the in-run purchase does (ADR-0093). The
   order is: idempotent **Debit** keyed `passive-reset:<character id>:<reset id>` (only when the
   price is above 0) → `ResetPassiveRanks` under the same reset id → idempotent **Credit** under
   the same key when the reset failed **for certain**. An unknown reset outcome is not refunded,
   because refunding a reset that did land would make it free; it is logged for support (ADR-0096)
   and the player re-sends the same id, which converges. The server retries nothing.
4. **The price is computed, not stored.** `passivetree.ResetPrice(level)` is the level times a
   per-level rate, computed by game-service from the character in play and shown in the hub
   state; the client sends the price it showed and a mismatch is refused. A price of 0 makes no
   wallet call.

## Consequences

- character-service stays the owner of ranks only; it never talks to wallet. The rank owner and
  the payment coordinator are different services, as the merchant's goods and gold are.
- The refund path ADR-0083 said did not exist now exists, for the reset only. A future change that
  would invalidate saved ranks can use the reset as its tool.
- The higher-rank merge still applies to spend answers; only a reset's answer replaces the record,
  and the guard makes sure no spend answer for that member is in flight when it lands.
- `passive_resets` grows by one row per reset, a handful in a character's life.
- A refunded reset id that is re-sent finds its debit already taken and counts as paid. That is
  safe only because character-service's definite failures (character not found, a malformed id)
  are deterministic; if one ever became retryable, the re-send would be a free reset.
- Every stage of a priced reset writes one log line in the merchant's format, keyed by the reset
  id, so a reset can be traced without a ledger entry. Recording gold movements in the ledger
  belongs to a later decision in which wallet emits every balance change.
- This is the second instant trade on the debit → goods → credit shape. The general pattern for
  every instant trade (NPC buy and sell, repairs) is still to be recorded when the next one adopts
  it.
