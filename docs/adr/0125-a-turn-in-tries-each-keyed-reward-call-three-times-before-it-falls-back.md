# ADR-0125 — A turn-in tries each keyed reward call three times before it falls back

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (how many times a quest turn-in makes each reward call, and when
it falls back to the mailbox or to the next seat). Calls `items-service`, `wallet-service` and
`character-service` exactly as before, only more than once.
Specified by: [FS-VHYYH](../specs/VHYYH-quests.md) §F R39, R44, R45.
Amends: [ADR-0124](0124-owed-quest-gold-is-mailed-under-its-original-credit-key.md) — Decision 1:
a turn-in's gold is mailed after its third credit fails, not after its first.
Builds on: [ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md)
Decision 3 (one derived key, the same on every attempt) and Decision 4 (a call of unknown outcome
is retried as the same call with the same key).

## Context

Decided by the owner on 2026-12-11, at the browser check of FS-VHYYH: "Try 3 times; only if it
still fails, send it by mail."

Under ADR-0124 a turn-in made one gold credit. If it failed, or its outcome was unknown, the gold
was mailed at once. A blip in wallet-service, such as a pod restarting or a dropped connection,
turned into a letter the player had to open, even though a second credit a moment later would
have landed. The item grant and the experience grant had the same weakness. One failed item grant
answered `try_again`, so the player had to turn in again. One failed experience grant left the
experience owed until the next seat.

Every reward call is keyed. Each owning service answers a repeated key as already applied. So
repeating the call within the turn-in is the retry ADR-0123 Decision 4 allows: the same call with
the same key, not another path. If a try landed but its answer was lost, the next try is answered
as already applied, and nothing is paid twice.

A turn-in runs under the member's guard. A seat's load waits for that guard, up to
`loadTimeout`, so every extra try lengthens the longest time the guard can be held. The tries
therefore needed a time bound, and `loadTimeout` had to grow to match.

## Decision

1. **Three tries per keyed reward call, at a turn-in.** The item grant into the bag, the gold
   credit and the experience grant are each made up to three times. Every try is the same call
   with the same key. Tries stop at the first success.
2. **A definite refusal is not tried again.** A full bag, an unknown item template, a character
   that is gone or not the member's, a rejected token (`Unauthenticated`, `PermissionDenied`), a
   malformed call (`InvalidArgument`), a missing wallet (`NotFound`), and `FailedPrecondition`,
   `AlreadyExists`, `OutOfRange` and `Unimplemented` would all get the same answer a moment
   later. Everything else is tried again: unavailable, a try that ran out of time, a conflict
   (`Aborted`), `Internal`, `Unknown`, `ResourceExhausted`, and any non-gRPC error, all of which
   are failures that may land or may answer differently on a second call.
3. **After the third failure, the fallback is unchanged.**
   - Items: the turn-in answers `try_again` and the quest stays ready to turn in. Items are never
     mailed.
   - Gold: mailed under its own credit key, as in ADR-0124.
   - Experience: stays owed for the next seat, as in ADR-0123 Decision 5.
4. **Each try has its own time bound.** A try gets 1 s on a context of its own. The waits are
   250 ms before the second try and 500 ms before the third. One reward's tries therefore take at
   most 3.75 s. The items' tries run inside the command's own 5 s. The gold's and the
   experience's tries run inside the payout's context, which is now 10 s: two sets of tries plus
   2.5 s to record them. Mailing keeps its own 2 s. A turn-in can now hold the member's guard for
   at most 5 + 10 + 2 = 17 s, and `loadTimeout` is 19 s.
5. **A seat makes one try.** Gold found owed at a seat is still mailed without a credit. Owed
   experience is granted once per seat. By the time a seat finds a reward owed, the turn-in has
   already made its three tries.
6. **Every failed try that will be retried is logged** at WARN with its attempt number, the
   reward kind and its key. The existing final lines (landed, stays owed, mailed, given up) are
   kept, with the number of tries made.

## Consequences

- A short outage in a reward service no longer sends gold to the mailbox, refuses the turn-in
  with `try_again`, or leaves experience owed. The player is paid directly, slightly later.
- A turn-in against a service that is down for good takes up to about 4 s longer before it
  answers. Its gold and experience can take up to 10 s, where they used to take 5 s. During that
  time the player's quest commands answer busy, and a seat waits for the guard for up to 19 s.
- A slow call that would have landed after 1 s is cut short and tried again. It has not been
  lost: the next try is answered as already applied.
- Each reward service now gets up to three calls per reward per turn-in. Each call is keyed and
  answered from its idempotency record.
- The retry classification lives in the quest module and reads gRPC codes through the clients'
  wrapping. A client that starts mapping a new definite refusal to a plain error would make that
  refusal be tried three times. That costs time, never a double payment.
