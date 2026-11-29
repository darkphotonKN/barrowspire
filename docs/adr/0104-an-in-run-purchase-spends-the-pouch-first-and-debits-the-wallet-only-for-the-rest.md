# ADR-0104 — An in-run purchase spends the pouch first and debits the wallet only for the rest

Status: accepted
Date: 2026-11-29
Scope: `game-server/game-service` (the pouch, the merchant's sale), `game-server/wallet-service`
(the debit, unchanged)
Realized by: [FS-9JV5K](../specs/9JV5K-wandering-merchant.md) § Change: Pouch and potion sizes;
[FS-T60CR](../specs/T60CR-run-currencies.md) (the pouch and banking at escape)
Amends: [ADR-0093](0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md) — its
Decision's "paid by one idempotent debit to wallet-service": the debit now covers only what the
pouch does not
Builds on: [ADR-0096](0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md)
(an unknown debit outcome is released and logged)

## Context

Until now no gold was found in runs, so the merchant could only be paid from the wallet. On
2026-11-29 the user scoped run currencies (FS-T60CR): gold found in coffers and on the slain sits
in the delver's **pouch** (not the client's *purse*, which is banked account gold), is lost if they die and is banked to the wallet only when they
escape. Loot also turned scarce (FS-KX24C), with potions rare, so the merchant becomes the reliable
place to buy healing.

That raises a question ADR-0093 never faced: can unbanked run gold pay the merchant? Three shapes
were weighed:

- **Wallet only.** Found gold is spendable only after escape. The merchant stays as it is, but found
  gold is purely an escape reward and never a choice inside the run.
- **Run gold only.** Each run's economy stands alone; banked gold is useless in the Spire.
- **Pouch first, then the wallet** for any remainder.

The user chose pouch first. Spending found gold on healing now, or carrying it out at the risk of
losing it, is the choice that makes both the merchant and the pouch matter, and banked gold still
works in a run.

Recorded without adversarial review: the pre-lock `challenge-me` pass was offered and declined;
the decision arrived with a `(not challenged)` marker from the 2026-11-29 scoping session.

## Decision

**An in-run purchase takes the buyer's pouch first. Only the remainder, if any, is debited
from the wallet, by ADR-0093's idempotent debit.**

- The pouch is run state on the server, so its share is taken **on the tick**, at the moment of
  sale, together with the stock reservation. A purchase the pouch covers in full makes no wallet
  call and is granted on that tick.
- A purchase the pouch covers in part takes the whole pouch on the tick and debits the remainder
  off the tick, as ADR-0093 says, under the same key derived from the purchase.
- **A refused debit, or one whose outcome is unknown (ADR-0096), restores the pouch share** along
  with the stock. Nothing is granted, and the buyer loses nothing.
- Pouch gold spent in a run never reaches the wallet. Banking at escape (FS-T60CR) credits only
  what is left in the pouch.

## Consequences

- Most early purchases are paid from the pouch, so they resolve on the tick with no network
  round trip and none of ADR-0093's accepted gap (the debit succeeds while the session has gone).
  That gap remains only for the wallet remainder.
- The pouch share and the debit are two steps, so the release path must restore both. A test
  must pin that a refused or unknown remainder leaves the pouch as it was before the sale.
- A delver who spends their pouch and then dies has lost nothing they would not have lost anyway:
  unbanked pouch gold is forfeit on death.
- The wallet sees only the remainder. Gold found and spent inside one run never shows in the
  wallet or any reconciler's view. That is correct, since it was never banked, but anyone auditing
  gold flow must know the pouch exists.
- Another in-run vendor follows this same order (pouch, then wallet) without a new decision.
