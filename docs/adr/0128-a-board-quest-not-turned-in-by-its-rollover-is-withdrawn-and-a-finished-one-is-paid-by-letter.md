# ADR-0128 — A board quest not turned in by its rollover is withdrawn; a finished one is paid by letter under the mailbox's own key

Status: accepted
Date: 2026-12-12
Amended by: ADR-0129 — a ready quest whose reward was attempted is never withdrawn
Scope: `game-server/game-service` (the quest module: what becomes of a held board quest when its
board period ends, and the board periods a weekly board quest is numbered by). Reaches
`notification-service` only through the `mail.letter.requested` event it already consumes, and
`items-service` and `wallet-service` only through the mailbox's existing claim. No proto, schema or
notification-service change.
Specified by: [FS-S7HGK](../specs/S7HGK-notice-board-quests.md) §Change: Board quests expire at the
rollover; weekly quests.
Amends: [ADR-0127](0127-each-posting-of-a-board-quest-is-its-own-instance-keyed-by-its-board-period.md)
— its Consequences' "a quest held across rollovers is only finished once, under the period it was
accepted in" (a held board quest no longer outlives its period), and Decision 1's single period
(each cadence, daily or weekly, has its own).
Builds on: [ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md)
(rewards paid under one derived key; never another path after a call of unknown outcome),
[ADR-0124](0124-owed-quest-gold-is-mailed-under-its-original-credit-key.md) (owed gold mailed under
its credit key, through the outbox), [ADR-0126](0126-quest-items-are-derived-from-quest-progress-not-items.md)
(quest items are progress), [ADR-0044](0044-the-mailbox-lives-in-notification-and-a-claim-is-idempotent-by-caller-keys.md)
(the mailbox's keyed claim), [ADR-0069](0069-the-outbox-relay-locks-its-batch-with-skip-locked-and-may-publish-inside-the-transaction.md)
(the outbox relay).

## Context

Decided by the owner on 2026-12-12, while FS-S7HGK was still a work-order on feat/quests.

FS-S7HGK R13 and ADR-0127 let a board quest held when it leaves the posting stay held: it counts
on, and is turned in at the board whenever it is finished, under the period it was accepted in.
The owner wants daily semantics instead: the board labels its notices "Daily" with the time left,
and a notice not handed in by the rollover comes down. He also asked for weekly notices, posted on
Monday, with larger counts and larger rewards.

Three things had to be settled:

- **What comes down.** An unfinished quest's progress is the only thing it holds; its quest items
  are derived from that progress (ADR-0126), so deleting the row takes them too. A quest whose
  objectives are all met but not turned in has earned its reward; deleting it with nothing paid
  would punish a player for being offline at midnight. A quest whose turn-in has started is mid
  payout under ADR-0123 and must finish as it is.
- **How a finished quest is paid without a turn-in.** The rollover push runs on a pod's own loop,
  with no member credential and no bag to grant into. ADR-0123 forbids paying "another way" after a
  reward call of unknown outcome, because two paths dedupe separately. But a ready quest at its
  rollover has had no reward call at all: it was never turned in. There is no earlier attempt to
  replay, so the mailbox's own claim key is safe.
- **When it runs for a player who is not there.** A character offline at the rollover has no
  tracker on any pod. Nothing is scheduled or stored (ADR-0127), so the rule has to be read from
  the clock when the character is next loaded.

Experience can never be mailed (ADR-0123, ADR-0124). No shipped board quest gives any.

Recorded without adversarial review.

## Decision

1. **A held board quest is withdrawn at its rollover.** When the period it was accepted in ends
   (its completion number is below its cadence's current period number):
   - **in progress**: its row is deleted, its progress and its quest items with it;
   - **ready to turn in**: its whole quest reward is sent to the character's member as one mailbox
     letter, and its row is deleted;
   - **paying out**: left alone; it finishes as ADR-0123 and ADR-0124 say, under its own period's
     key.

   A done row is untouched (ADR-0127 Decision 3 reads it). From the rollover on, no fact counts
   toward a quest so withdrawn, even before the withdrawal has run.
2. **It runs at the rollover push and at load.** The rollover push withdraws each seated
   character's ended board quests before it sends their list. A character not seated at the rollover
   has theirs withdrawn when their tracker is next loaded, before the seat's list is sent. Both run
   under the member's guard, after the tracker's unsaved progress has been saved, so a quest made
   ready before the rollover is paid even if its save had not yet landed. Each pod judges by its own
   clock (ADR-0127).
3. **The letter is written with the deletion, in one transaction, and only over a ready row.** The
   transaction locks the quest's row and applies only while it is still ready to turn in under that
   completion number. The `mail.letter.requested` goes to game-service's outbox in it, under an id
   (outbox row and `event_id`) that is a UUIDv5 of the quest's reward key
   `quest:<character>:<quest>:<completion>` in a namespace of its own, so a request written or
   relayed again is one letter. A turn-in that moved the row to paying out first wins: the letter is
   not written and the turn-in pays.
4. **The letter is claimed under the mailbox's own key.** Its enclosures are the gold and each
   reward item as a template enclosure, with no `credit_key`. The claim credits and grants under
   `mail:<letter>:<member>` (ADR-0044), lands items in the stash, and leaves the letter unclaimed
   when the stash is full, as every letter does. The letter never expires (9999-12-31T23:59:59Z, as
   ADR-0124's), is sent by `game.quest`, and names the quest.
5. **A board quest may not give experience.** Startup refuses one that does, and one with more
   reward items than a letter holds beside its gold.
6. **Each board quest has a cadence, daily or weekly, and each cadence its own board periods.**
   ADR-0127 holds for each cadence unchanged: a posting per cadence, drawn and numbered from the
   clock and nothing stored; a weekly quest's completion number is the weekly period it was
   accepted in. Daily periods start at 00:00 UTC+8, weekly ones at Monday 00:00 UTC+8.

## Consequences

- A notice not handed in by the rollover is gone from the log and the tracker; the player starts the
  next period's postings fresh. Progress made on it, and the quest items it carried, are lost.
- A player who finished a notice but was away at the rollover finds its pay in the mailbox and takes
  it from there into the stash. No reward is paid twice: either the turn-in moved the row first and
  pays under the quest's key, or the letter's transaction did and the turn-in finds nothing ready.
- An expired ready quest is paid under a key unrelated to its reward key. That is safe only because
  no reward call was ever made for it; if a later change ever let a reward call precede the
  withdrawal, this decision would need ADR-0124's credit-key route instead.
- No proto, column, migration, scheduler or leader. game-service already publishes to
  `mailbox.events` (ADR-0124).
- The withdrawal deletes the row, and with it, through the foreign key's ON DELETE CASCADE, the
  owed-reward rows of earlier completions of the same quest, as an abandon already does (FS-S7HGK
  Edge States). They are settled before the quest can be taken again.
- A quest's cadence numbers its instances. Changing a shipped quest's cadence renumbers its periods
  (a weekly number is about a seventh of a daily one) and would block it or reuse a key, as a
  period retune would (ADR-0127): a quest that changes cadence ships under a new id.
- A seated player in a run at midnight keeps playing, but kills after the rollover no longer count
  for the withdrawn quest.
- A withdrawal that fails (the database unreachable) leaves the quest held and counting nothing; it
  is tried again at the next seat or the next rollover push.
