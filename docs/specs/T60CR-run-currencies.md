# FS-T60CR: Run currencies

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Gameplay actions" (currency plunder kept only by escaping); `game-server/wallet-service/SPECIFICATION.md` "### Account" (non-trade currency balances · idempotent currency credit for an escape); `game-client/SPECIFICATION.md` "### Escape run" (currency plunder from coffers and the slain), "### Character" (gem counts in the gear overlay) → this FS · Related: [FS-KX24C](KX24C-scarce-plunder.md) (the rolls and rates), [FS-18Z5F](18Z5F-run-gear-checkout-and-unsafe-finds.md) (unsafe finds lost on death), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settlement), [FS-9JV5K](9JV5K-wandering-merchant.md) §Change: Pouch and potion sizes at the merchant, [FS-7TGZ3](7TGZ3-gold-in-the-gear-overlay.md) (gold in the gear overlay), [FS-8EGFA](8EGFA-marketplace-web-page.md) (the typed wallet balance read), [FS-3R0CV](3R0CV-smithy-enchanting.md) (where diamonds will be spent) · Related ADRs: [ADR-0005](../adr/0005-wallet-owns-balance-ledger-is-a-reconciliation-record.md), [ADR-0093](../adr/0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md), [ADR-0096](../adr/0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md), [ADR-0104](../adr/0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti: "We don't have a way to get gold, and we
need to escape to get the gold permanently in us, so they can't just come in, get some, and just
leave. So you have to still play the game."

### What today does

- No gold is earned in runs or fields. game-service's wallet client implements Debit only (the
  merchant, `grpc/wallet/client.go`, `purchase.go:19-37`). Gold reaches a wallet through the
  mailbox claim's `Credit` (FS-1GZGD, on the caller's own token), the marketplace's `CreditSeller`
  (Temporal), and the dev-only `Deposit`.
- Run finds are item entities marked `Unsafe`. `settleEscape` takes everything out;
  `settleDeath` keeps only safe items (`settle_on_resolve.go`). Gold is not an item, so it needs
  its own path out of settlement, and a credit client game-service doesn't have.

### Decisions

- **Three currencies, found only in the Spire:**
  - **Gold.** The common filler that keeps a coffer from feeling empty. Spent at NPCs and the
    marketplace, as today.
  - **Diamond.** A rare gem. **Not** spendable at the marketplace or any NPC shop. Its one use is
    enchanting at the smithy (FS-3R0CV, rules deferred). About as rare as a Runed item, but
    with fewer places to drop: **max 1 per source**, only from certain chests (guarded treasure,
    reward chests) and bosses, through its own special-currency slot (FS-KX24C). "Diamond should
    be exciting to find."
  - **Fulgurite.** Lightning-infused stone, **rarer than a Fabled item**. No use yet: just stored
    and counted. Kranti: "the one with no use, just stored."
- **Lost on death, kept on escape.** Run currency is unsafe exactly like run finds (FS-18Z5F): an
  eliminated, unescaped delver loses it; an escaped one banks it. Fields never drop any
  (FS-KX24C), so the "fields lose nothing" rule never meets currency.
- **Where it lives once banked: wallet-service, per account (recommended, accepted).** Diamonds and
  fulgurite are two more balances on the wallet account beside gold: **credit-only, no holds, no
  marketplace, no trade**. Kranti: "no marketplace / DDD complex stuff, just straight deposit for
  now and tracked as a counter." Shared by all the account's characters, like gold (ADR-0072:
  items per character, ownership per account; currencies follow gold, not items).
  **(not challenged: the pre-lock challenge-me was offered and declined.)**
- **Banking: one idempotent credit per delver per escape**, keyed by run and member, carrying
  gold, diamonds and fulgurite together. Shape to settle in write-a-spec: game-service gains a
  wallet `Credit` client called off the tick at the delver's escape (as the merchant's debit is,
  ADR-0093), or settlement emits an event that wallet consumes through an inbox. Kranti's
  standing preference is the standard pattern (outbox/inbox, all-or-nothing). Note
  `GameMatchEnded` / `ItemsExtracted` already ride game-service's outbox (FS-9TNJA).
  **(not challenged.)**
- **The pouch.** Gold found in the run sits in the delver's **pouch** until escape. Not the
  client's *purse*, which is banked account gold (the purse line, FS-7TGZ3); renamed from "run
  purse" during the vocabulary pass to keep the two apart. The merchant takes **pouch gold first,
  then the wallet** for any remainder (FS-9JV5K §Change). This amends ADR-0093's "debits the
  wallet at the moment of sale": [ADR-0104](../adr/0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md).
  **(not challenged.)**
- **Party: gold is split evenly** among the party's living delvers on that floor the moment it's
  taken (remainder to the taker). The party bonus (+20% per extra member, +40% at 3, FS-KX24C)
  raises the gold first. **Gems go to whoever takes them** (opens the chest, loots the corpse),
  with a line telling the party who found it. Revisit once the party loot rule (FS-V780R) ships.
- **Loot presentation.** Gold, diamond and fulgurite each have their own icon when plundered. A
  diamond find should feel exciting (a distinct sound and glint), fulgurite more so. Art is built
  in code under the design guideline; the look is picked in parallel via /variants and never
  blocks the chain.
- **Counts shown in player stats.** The gear overlay shows the banked gold (FS-7TGZ3 today) plus
  diamonds and fulgurite. The pouch shows somewhere on the run HUD or in the bag (open: where).

### API surface (flag)

- The wallet balance read is already typed (`Typed wallet balance read → FS-8EGFA`). It gains
  diamond and fulgurite fields. That is an additive contract change through the gateway; regenerate
  the openapi and the client together.
- wallet-service gains the two balances (migration), a credit verb carrying them, and the account
  aggregate's invariants (each ≥ 0).

### Alternatives considered

- **Per-character gem counters (character-service).** Rejected: currencies follow gold, per account.
- **Gems split or given to every member.** Rejected: one gem would turn into three in a full party.
- **A random living member wins the gem.** Rejected for now: the taker is simpler and readable.
- **Run gold not spendable until escape (wallet only).** Rejected: spending found gold on healing
  is the choice that makes the merchant matter.
- **Merchant takes run gold only.** Rejected: banked gold stays useful in runs.

### Edge cases raised

- A delver who dies after spending pouch gold at the merchant: the ware was paid for, nothing to
  claw back. An unspent pouch is lost.
- The pouch is short of a price: the pouch empties, the wallet is debited for the rest, under the
  existing unknown-outcome rule (ADR-0096). A refused or unknown remainder restores the pouch
  (ADR-0104).
- A delver who disconnects and is settled as escaped (FS-QPDKN, FS-GV8WN) banks their pouch.
- The credit failing at escape: the idempotency key lets it be retried without double credit.
- A reconnect mid-run restores the pouch from the server's state.

### Open questions

- Credit path: direct gRPC from game-service vs event and inbox.
- Where the pouch shows during a run.
- Exact drop rates of diamond and fulgurite per source (FS-KX24C owns the numbers).
- Do the dev test room and the dev room trial mint any currency? (lean: the trial rolls the real
  tables but never banks, like the dev test room's visits that never settle).

### Lane

game-service, wallet-service and the gateway are Kranti's lane; the client pieces are the agent
lane.
