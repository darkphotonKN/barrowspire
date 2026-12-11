# ADR-0129 — A ready quest whose reward was attempted is never withdrawn

Status: accepted
Date: 2026-12-12
Scope: `game-server/game-service` (the quest module: a turn-in's first write, and which ready board
quests the rollover withdraws). One nullable column on `quest_states` (migration 000006). No proto,
event or other service changes.
Specified by: [FS-S7HGK](../specs/S7HGK-notice-board-quests.md) §Change: Board quests expire at the
rollover; weekly quests (Edge States, review 2026-12-12).
Amends: [ADR-0128](0128-a-board-quest-not-turned-in-by-its-rollover-is-withdrawn-and-a-finished-one-is-paid-by-letter.md)
— Decision 1's "ready to turn in: … sent … as one mailbox letter, and its row is deleted", and
Decision 3, for a ready quest a turn-in has already tried to pay.
Builds on: [ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md)
(rewards under one derived key; never another path after a call of unknown outcome),
[ADR-0125](0125-a-turn-in-tries-each-keyed-reward-call-three-times-before-it-falls-back.md) (three
tries per reward call).

## Context

Found by code review of FS-S7HGK §Change on 2026-12-12; the fix was decided by the owner's agent
lead the same day.

ADR-0128 pays a ready board quest withdrawn at its rollover by a letter claimed under the mailbox's
own key, and its Consequences say why that is safe: "no reward call was ever made for it". That
premise does not hold. A turn-in grants the quest's items under `quest:…:items` while the row is
still ready to turn in, and only then moves it to paying out. Two outcomes leave the row ready
after a call that may have landed:

- the grant answers nothing certain after its three tries (ADR-0125): the turn-in answers
  try_again and the quest stays ready, by design, so the next turn-in replays the same key;
- the grant lands but the move to paying out fails (the command's 5 s budget, the database).

If the rollover push or another pod's load reaches that row before the player turns in again, the
letter encloses every reward item a second time, claimed under `mail:<letter>:<member>`, which
items-service's dedup on `quest:…:items` never sees. The items land twice: exactly the "another
path after a call of unknown outcome" ADR-0123 forbids.

## Decision

1. **A turn-in marks the quest before it calls any service.** After its save and before the item
   grant, a conditional write sets `quest_states.reward_attempted_at` (kept if already set) while
   the row is ready to turn in under the completion read. A write that fails refuses the turn-in
   try_again; a row no longer stored ready is answered from what is stored, as a payout that did
   not begin is. Either way nothing has been called. Every turn-in marks, items or not: the rule is
   "attempted", not "has items".
2. **A marked ready quest is never withdrawn.** Neither the rollover push nor a load withdraws it,
   and `WithdrawReady`'s conditional delete requires the mark to be absent, so a mark and a
   withdrawal racing on two pods are serialised by the row's lock and exactly one applies. The
   quest stays held, ready to turn in, past its rollover, until the player turns it in; that turn-in
   replays the same reward keys, and each service's dedup pays it once.
3. **An unmarked ready quest is withdrawn as ADR-0128 says**, with its letter. Counting stops at the
   rollover as before; in-progress quests are withdrawn as before.
4. **The mark belongs to one instance.** Taking a board quest again (`AcceptAgain`, ADR-0127) clears
   it with the rest of the row; abandoning deletes the row and the mark with it.

## Consequences

- ADR-0128's premise now holds by construction: a ready quest paid by letter is one no reward call
  was ever made for.
- A ready board quest whose turn-in failed part-way can outlive its period. It still takes a slot of
  the cap, and while it is held the same quest's new posting cannot be taken (one row per character
  and quest); once turned in it is done under its old period, and the new posting is available
  again. The client draws it from the list as any held ready quest; its time left counts to the
  next rollover, which does not end it.
- One more database write per turn-in, before the first reward call.
- The tracker carries the mark, so a pod that wrote it, or loaded it, skips the row without a
  write. A pod whose tracker read the row before another pod marked it is refused by the
  conditional delete and re-reads the row.
