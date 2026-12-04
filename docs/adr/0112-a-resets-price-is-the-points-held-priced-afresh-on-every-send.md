# ADR-0112 — A reset's price is the points held, priced afresh on every send; a refund is what that send debited

Status: accepted
Date: 2026-12-02
Scope: `game-server/common/passivetree` (the reset price), game-service's `reset_passive_tree`
flow (how a reset is priced, checked, charged and refunded) and the price its serializer puts in
the hub state.
Amends: [ADR-0110](0110-passive-ranks-fall-at-a-reset-and-game-service-serialises-a-members-passive-writes.md),
its Decision 4 ("`passivetree.ResetPrice(level)` is the level times a per-level rate") and the
amount in Decision 3's refund clause ("idempotent **Credit** under the same key when the reset
failed for certain"). Decisions 1 and 2, and the rest of 3 (who coordinates, the key, the order,
no refund of an unknown outcome, no server retries), stand unchanged.
Realized by: [FS-8RZ51](../specs/8RZ51-passive-skill-tree.md) § Change: Reset price by points
spent (P1–P17).
Builds on: [ADR-0009](0009-idempotency-belongs-to-the-caller.md) (idempotency belongs to the
caller), [ADR-0093](0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md)
and [ADR-0096](0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md)
(the idempotent debit, and an unknown outcome logged rather than re-driven).

## Context

ADR-0110 priced a reset from the character's level at a rate of 0, so the charge it describes was
built and tested but never moved gold. On 2026-12-02 the owner asked for the price to follow what
the player has put into the tree, at a token rate, through that same money flow
("現在就規劃重置的費用吧根據已點的天賦增加費用 先象徵性的每點1元有金錢流程", "專精也是點數").

A price worked out from the points held differs from a level price in one way that matters: **the
reset changes its own price's input**. After a reset the character holds no point, so the price is
0, and a point spent between two sends of one reset id moves it. ADR-0110's flow prices every send
afresh, which was harmless while the level could not move under it.

What wallet-service does with a known key was read before deciding: `Debit` and `Credit` mark only
the caller's key in `processed_activities`; a key already marked answers `applied = false` and
moves nothing, and the amount of the call is neither stored nor compared. So the first debit's
amount stands, and nothing outside the send that made it can say what it was.

Two answers were weighed. One had game-service remember each reset id's amount in memory from its
first charge until it settled, and price every re-send at it: every re-send on one pod would
converge at one amount, at the cost of new state, rules for forgetting it, and a gap of its own
when the memory is lost. The other keeps game-service stateless per reset and accepts the cases
where a re-send no longer matches its first debit. The owner chose the second on 2026-12-02, for a
price of 1 gold a point. The charter also bounds the change to `common/passivetree`, game-service
and the client: no wallet-service, character-service, proto, table or gateway change, no ledger
entry and no completion worker, so nowhere durable could carry the amount either.

## Decision

1. **The reset price is the points held times a per-point rate.** `passivetree.ResetPrice(held)`
   is `Spent(held)` × `ResetGoldPerPoint`: every rank of every node the tree definition knows is
   one point, the tree ability and the specialization included, counted as `Unspent` counts them.
   The rate is one named constant, 1 gold. The level no longer enters the price; the per-level
   rule is removed, not kept beside this one. It is computed by game-service from the character
   in play (the HUB world body's ranks), by one function read by both the hub state and the
   reset's check, and the client still sends the price it showed.
2. **Every send is priced afresh, once.** A send works its price out once, before the debit, from
   the points held then. A re-send of the same reset id is a send like any other. game-service
   remembers nothing about a reset id between sends, and the amount is stored nowhere.
3. **A refund is the amount that same send debited.** The credit carries the figure the send
   priced before its debit; nothing prices the reset again between the debit and the credit.
4. **The points are what make a re-send converge, so the record must keep saying what the reset
   did.** A reset that failed for certain left the points as they were: the re-send is priced the
   same and reaches the idempotent debit and credit again. A reset that landed left none: the
   re-send is refused "nothing held" before any call. Two rules keep that true without memory: a
   stale record (character-service cleared nothing) is emptied only once its refund has landed,
   and a reset of unknown outcome whose re-read finds no rank held is answered as landed.

## Consequences

- Gold now moves on every reset of a character holding points, so the gap ADR-0110 accepted (a
  debit that lands while the reset never runs) can open live. It is still logged by the reset id,
  with the price, for support.
- **Accepted by the owner at 1 gold a point** (2026-12-02): when a debit landed, its reset failed
  or is unknown, no refund landed, and the player spends more points before re-sending, the
  honest client is refused "the price has changed", takes a new id and is debited again; the
  first debit stays out, logged. A modded client can re-send the old id at the new shown price:
  wallet answers the known key `applied = false` whatever the amount, so that reset clears the
  larger tree for the first amount, and a refund of it would be the new amount rather than the
  one debited. A stale record whose reset is also unanswered keeps its debit. None of these can
  be caused by the player alone; each needs a wallet or character-service failure first.
- **Corrected 2026-12-02 (review), a mechanism inside Decision 3, not a new decision.** "None by
  the player alone" was not true as first built: an old id whose reset had landed and been paid
  for could be re-sent with points held again while character-service refused the reset for
  certain (the character soft-deleted under a body still seated in town); the debit answered
  `applied = false` and the price was credited with no debit behind it. The rule that makes
  Decision 3 hold: **a reset refused for certain is refunded only when that same send's debit
  answered `applied = true`**; otherwise nothing is credited and a Warn line says so. The stale
  record's credit (Decision 4) is outside the rule: one key is credited once, and only for an id
  whose reset cleared nothing. One more accepted gap follows: a debit that landed, a reset
  refused for certain, a credit that failed, and the same id re-sent is no longer credited on
  the re-send; that gold stays out, logged. It needs a not-found character and a wallet failure
  together.
- **The fix when the rate is raised** is to store the amount beside the reset id (on
  `passive_resets`, or on the pending-reset record the deferred completion worker will need) and
  price a known id from it. It was left out here on purpose; raising `ResetGoldPerPoint` to a
  price worth exploiting should not happen before it.
- After a failed refund of a stale record, the record goes on showing ranks character-service
  does not hold until the re-send or the next entry. That is the price of keeping the re-send
  priced the same.
- A re-read that finds no rank is trusted as "the reset landed" without character-service saying
  which reset id cleared them. It rests on ADR-0110 Decision 1 (ranks fall only at a reset) and
  on the member's guard.
- Retuning the price is a one-constant change. A price that differs by node, by tier or by
  specialization would be a new decision.
- The log line of a reset can no longer be checked against the level on it, so it carries the
  points counted.
- This is still one instant trade's rule. The general pattern ADR-0110 left to be recorded should
  say where a trade's amount lives between the debit and the goods; "nowhere" is acceptable here
  only because the price is a token one.
