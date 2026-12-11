# ADR-0123 — A quest's rewards are paid items first, then under one derived key, and finished at the player's next connection

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (the order, the keys and the recovery of a quest turn-in's
rewards). Reaches `items-service`, `wallet-service` and `character-service` only as keyed calls.
Not which rewards a quest gives (FS-VHYYH).
Specified by: [FS-VHYYH](../specs/VHYYH-quests.md).
Builds on: [ADR-0121](0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md).
Amended by: [ADR-0124](0124-owed-quest-gold-is-mailed-under-its-original-credit-key.md) — Decision 5,
for gold only: gold still owed is mailed to the member in a letter whose claim credits it under its
original key, not credited at the next connection (Decision 4 holds: the claim is the same keyed
call).
Related: [ADR-0093](0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md)
and [ADR-0096](0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md)
(a debit of unknown outcome is released, not re-driven; here a credit of unknown outcome is
re-driven), [ADR-0046](0046-grant-items-trusts-its-caller-until-a-service-credential-exists.md)
(no service credential exists yet),
[ADR-0106](0106-run-currency-is-banked-by-an-outbox-event-written-with-the-escape-settlement-and-credited-by-wallet-through-an-inbox.md)
(the outbox path considered and not used here).

## Context

Challenged with `/challenge-me` on 2026-12-11.

A turn-in gives gold, experience and items, each owned by a different service, with no
transaction across them. The owner's rule is that a full bag refuses the turn-in. Four forces
shaped the answer.

- Only the item grant can refuse. Gold and experience have no "does not fit".
- A check followed later by a grant leaves a gap in which the bag can fill.
- A call can end three ways: done, certainly not done, or unknown (a timeout, a dropped
  connection, a crash). Treating unknown as not done and sending the reward by another path gives
  it twice, since two paths dedupe separately. With a marketplace, a duplicated item is costly
  and can be provoked on purpose.
- game-service calls wallet as the member, with the member's bearer token. A service credential
  does not exist (I-GV8WN-11 is open), so nothing can pay a member who is offline.

Mail was considered twice, as the only path for items and as a fallback when the direct grant
fails, and dropped: with the items granted first, the case the fallback covered cannot arise. An
outbox row per reward was considered and dropped: "published" is not "applied", and game-service
has no consumer to hear an acknowledgement.

## Decision

1. Items go first, into the bag, in one call that grants all of them or none. A definite refusal
   (the bag is full) refuses the whole turn-in: nothing is given and the quest stays ready to
   turn in.
2. Only when the items have landed does the quest enter a stored **paying out** state, with what
   is still owed. Gold and experience are then given; each reward that lands is recorded; the
   quest is done when all have landed.
3. Every reward call carries a key derived from character, quest and completion number. The key
   is never drawn per attempt.
4. A call of unknown outcome is retried as the same call with the same key. It never moves to
   another delivery path.
5. Rewards still owed are finished the next time the player connects, with that connection's
   credential. There is no standing worker and no service credential.

## Consequences

- A full bag behaves as players expect, and no reward is ever half-given in a way that stays
  half-given: either nothing was given, or the rest is owed and recorded.
- A crash between the item grant and the paying-out state is safe: the player turns in again and
  the item call answers that it was already applied.
- A member who never returns keeps rewards owed indefinitely. Nothing reports on old owed
  rewards.
- items-service needs a keyed, all-or-nothing grant into the bag; it grants into the stash today.
  character-service needs a keyed experience grant outside a run. Both are new entries.
- The design leans on each owning service deduplicating by the caller's key for as long as a
  reward can stay owed.
- When a service credential exists, finishing owed rewards without the player becomes possible;
  that would be a new decision.
