# ADR-0124 — Owed quest gold is mailed under its original credit key

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (what becomes of a quest turn-in's gold when its credit does not
land) and `game-server/notification-service` (a requested letter's gold may name the credit key its
claim uses). Experience and items are untouched.
Specified by: [FS-VHYYH](../specs/VHYYH-quests.md) §F R45, R47.
Amends: [ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md)
— Decision 5, for gold only.
Amended by: [ADR-0125](0125-a-turn-in-tries-each-keyed-reward-call-three-times-before-it-falls-back.md)
— Decision 1: a turn-in tries each keyed reward call up to three times before the gold is mailed.
Builds on: [ADR-0044](0044-the-mailbox-lives-in-notification-and-a-claim-is-idempotent-by-caller-keys.md)
(the mailbox and its keyed claim), [ADR-0009](0009-idempotency-belongs-to-the-caller.md) (the caller
mints the key), [ADR-0069](0069-the-outbox-relay-locks-its-batch-with-skip-locked-and-may-publish-inside-the-transaction.md) (the
outbox relay).

## Context

Decided by the owner on 2026-12-11, at the browser check of FS-VHYYH.

ADR-0123 Decision 5 finishes a turn-in's owed rewards at the player's next connection, paid
silently. Locally the wallet credit of a turn-in timed out (wallet unreachable within the 5 s
payout). The gold stayed owed and would have been credited quietly at a later seat. The owner's
objection: players will not notice gold that appears later in the wallet, and will think the quest
paid nothing.

ADR-0123 ruled out sending a reward "another way" after a call of unknown outcome, because two
paths dedupe separately: if the first credit landed, the second path pays again. A mailbox letter
is another path. Its claim credits gold under `mail:<letter id>:<member id>` (ADR-0044), a key
unrelated to the quest's, so mailing the gold as it stands would break that rule.

Wallet-service's credit dedupes on the caller's key alone and answers a key already credited as a
success that applied nothing. If the letter's claim credits under the quest's own gold key, the
claim *is* the original credit, repeated: the same call, the same key, which is what ADR-0123
Decision 4 asks.

## Decision

1. **Gold that a turn-in could not credit is mailed, not retried.** When a turn-in's gold credit
   fails or its outcome is unknown, and whenever a seat finds gold still owed (a letter that could
   not be written, a pod gone mid-payout, a row from before this decision), the quest module asks
   for a mailbox letter holding that gold and marks the gold `mailed`. The quest module never
   credits that gold again.
2. **The letter's gold carries the original credit key.** The gold enclosure of
   `mail.letter.requested` gains an optional `credit_key`, here
   `quest:<character>:<quest>:<completion>:gold`. notification-service stores it with the gold and
   its claim credits that gold under it instead of the claim's own key. If the turn-in's credit had
   landed after all, the claim's credit is a replay: the claim succeeds and nothing is paid twice.
   A letter without the key behaves as before. The key is refused unless it is beside gold, in a
   letter to one member, 1–255 bytes, without whitespace and outside the `mail:` key space.
3. **Written with the gold's move to mailed, under a derived id.** The letter request goes to
   game-service's outbox in the transaction that moves the gold row from `owed` to `mailed`. Its
   outbox id and event id are a UUIDv5 of the gold key, so a request written or relayed again is
   one letter, deduplicated by notification's inbox.
4. **The letter names its quest and does not expire.** Title "Owed for <quest name>", body "The
   reward for <quest name> could not be paid when you turned it in. It is enclosed here.", sent by
   `game.quest`, to the member, expiring at 9999-12-31T23:59:59Z (the mailbox sets no cap; that is
   the end of the event's timestamp range).
5. **Mailed gold no longer keeps a quest paying out.** A quest whose only remaining reward is
   mailed gold is done. Experience still owed keeps it paying out and is finished at the next seat
   as ADR-0123 Decision 5 says.
6. **The player is told.** `quest_rewarded` carries `mailed: { gold }` beside `given`, and the
   client's notice says the gold was sent to the mailbox.

## Consequences

- A player whose gold credit failed sees, at once, where the gold is, and takes it from the
  mailbox when they choose. Gold is never paid twice, whichever way the first credit went.
- If the first credit did land, the player holds a letter whose Take credits nothing new: the
  claim reports the gold, the balance does not move again. This is the price of never paying
  twice, and is rare (a credit that landed but answered nothing, or landed and was not recorded).
- The claim's gold step now depends on a key minted by another service. wallet-service must keep
  deduplicating credit keys for as long as such a letter can be claimed, which is indefinitely.
- An owed-gold letter shows a days-left count in the millions in the letter panel, which reads the
  expiry literally.
- game-service now publishes to the `mailbox.events` exchange and declares it at startup.
- Experience keeps ADR-0123 Decision 5 unchanged: letters cannot carry experience. A member who
  never returns still keeps experience owed indefinitely.
