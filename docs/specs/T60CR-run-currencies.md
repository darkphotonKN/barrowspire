# FS-T60CR: Run currencies

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Gameplay actions" (currency plunder kept only by escaping); `game-server/wallet-service/SPECIFICATION.md` "### Account" (non-trade currency balances · idempotent currency credit for an escape); `game-client/SPECIFICATION.md` "### Escape run" (currency plunder from coffers and the slain), "### Character" (gem counts in the gear overlay) → this FS · Related: [FS-KX24C](KX24C-scarce-plunder.md) (the rolls and rates), [FS-18Z5F](18Z5F-run-gear-checkout-and-unsafe-finds.md) (unsafe finds lost on death), [FS-GV8WN](GV8WN-settle-on-resolve.md) (settlement), [FS-9JV5K](9JV5K-wandering-merchant.md) §Change: Pouch and potion sizes at the merchant, [FS-7TGZ3](7TGZ3-gold-in-the-gear-overlay.md) (gold in the gear overlay), [FS-8EGFA](8EGFA-marketplace-web-page.md) (the typed wallet balance read), [FS-Q18Q3](Q18Q3-ability-bar.md) (the ability bar's potion square), [FS-3R0CV](3R0CV-smithy-enchanting.md) (where diamonds will be spent), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (hidden caches, a later currency source), [FS-JKGJF](JKGJF-dev-room-trial.md) (the dev room trial) · Related ADRs: [ADR-0106](../adr/0106-run-currency-is-banked-by-an-outbox-event-written-with-the-escape-settlement-and-credited-by-wallet-through-an-inbox.md) (banking: outbox event, wallet inbox), [ADR-0104](../adr/0104-an-in-run-purchase-spends-the-pouch-first-and-debits-the-wallet-only-for-the-rest.md) (the pouch pays first), [ADR-0040](../adr/0040-players-settle-on-resolve-one-event-pair-per-player-applied-at-once.md) (per-player settlement, deterministic ids), [ADR-0005](../adr/0005-wallet-owns-balance-ledger-is-a-reconciliation-record.md), [ADR-0006](../adr/0006-only-balanced-movements-are-recorded.md), [ADR-0093](../adr/0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md), [ADR-0096](../adr/0096-an-in-run-purchase-whose-debit-outcome-is-unknown-is-released-and-logged-not-re-driven.md) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Plunder and run currencies", [`wallet-service/CONTEXT.md`](../../game-server/wallet-service/CONTEXT.md) (*non-trade balance*, *escape credit*), [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) (*pouch*, *gem*, *purse line*)

## Summary

The Spire now pays in coin and stone. A coffer or a slain monster's drop pile shows the gold,
diamond or fulgurite it holds as loot, each with its own icon, and a delver picks each one up with
a click, like an item: gold goes into the **pouch** and is split across the living party on the
floor, and a gem goes whole to whoever took it. Run currency is unsafe
like a run find. A player who dies loses it. A player who escapes the barrow has it banked to
their account, where diamonds and fulgurite sit beside gold as counts that are credited but never
traded. The run HUD shows the pouch beside the potion square, and the gear overlay shows the banked
gems beside the purse line.

Kranti, at scoping: "We don't have a way to get gold, and we need to escape to get the gold
permanently in us, so they can't just come in, get some, and just leave. So you have to still
play the game."

## Requirements

Wording: **pouch** is a delver's run gold, never "purse". The **purse** is banked account gold,
which the purse line shows (FS-7TGZ3). A delver's **run currency** is their pouch plus the gems
they carry. A **gem** is a diamond or fulgurite.

### A. The pouch and run gems (game-service)

1. **Every delver in a run has run currency**: pouch gold, a diamond count and a fulgurite count,
   each a whole number ≥ 0, all 0 when they are seated. It is run state on the server, held with
   the delver's body. Nothing about it is persisted until banking (§C).
2. **Run currency is the recipient's alone on the wire.** Every state a run sends a delver carries
   their own `run_currency` on `current_player`: `{gold, diamonds, fulgurite}`, zeros present.
   It is never on an `other_players` entry. The hub and the fields leave the key out.
3. **A reconnect restores it.** The pouch lives on the server, so a delver who reconnects inside
   their grace sees the same counts on the first state they receive. The client never keeps its own
   copy.
4. **Lost on death, never dropped.** A delver settled as a death (FS-GV8WN §A R1–R2, a forfeit and
   removal after an in-play disconnect included) loses their whole run currency. Nothing of it lands
   on the floor, in a drop pile or with a teammate. From that moment their state carries
   `run_currency` with zeros.
5. **Kept by escaping.** A delver settled as escaped, by whatever path (their own escape, a
   disconnected delver settled as escaped, the run's end), has their run currency banked as it
   stands at that settlement (§C).
6. **The pouch is spent by the merchant first.** An in-run purchase takes pouch gold before the
   wallet (ADR-0104). The rules of that sale, its share held on the tick and restored on a refused
   or unknown remainder, are FS-9JV5K §Change: Pouch and potion sizes at the merchant. This FS
   provides the pouch that change takes from and restores to. Gems are never spent in a run.

### B. Collection and the party split (game-service)

7. **What a source holds.** A loot source in a run rolls a gold amount (0 or more) and at most one
   gem (diamond or fulgurite), beside its items and potions. The rates, the amounts, the floor
   factor and the party bonus are FS-KX24C's. This FS takes the rolled amounts as given.
8. **Held by the source, picked up by a click.** **(owner, 2026-11-30: "clicking items to pick up,
   except it's physically pickupable instead of automatic"; this replaces collect-on-open, a
   misreading of the scoping note "each have their own icon when plundered".)** Opening a source
   takes nothing. Its currency lies in it as loot, shown in the container view beside its items
   (R29a), and a delver in reach takes it with a click, as an item is looted. Currency is still
   not an item: it never takes a bag slot, so a full bag can still take it.
   - A **chest or sack**: its contents are rolled on its first open, as today, and its rolled gold
     and gem are **held** on it.
   - A **drop pile**: its currency is rolled at the kill and held on the pile.
   - **A kill whose roll yields currency and no items still lays a drop pile** where the monster
     fell, holding the currency. A pile that still holds currency is not empty; once its currency
     and items are taken it is an empty pile as today.
   - **The gold and the gem are taken separately**, each with its own click. The first delver to
     take one takes it, once: a later click on it takes nothing. Whoever takes it is the **taker**
     of R9–R11, at that moment; the delver who opened the source has no claim on it.
   - Untaken currency stays in the source for anyone to take later, through a death or a teammate
     leaving, until the floor is left behind.
   - **The take** is `interact` with the container's `entity_id` and `currency` (`"gold"` or
     `"gem"`), under the same rules as an item's loot: the container open, within interact reach,
     on the tick. A take of currency the container no longer holds is refused quietly, as a loot of
     an item already taken is.
   - A later source (a hidden cache, FS-0CQS4; a challenge room's reward, FS-9TR4A) holds its
     currency the same way. A dais chest emptied into a drop pile at a far opener's feet (FS-9TR4A
     R30) moves its held currency into that pile with its items.
9. **Gold is split among the living party on the floor.** The delvers who share it are the taker's
   party members in play on the taker's floor at the moment of the take: alive, not escaped, not
   left behind. A delver whose body is still on the floor during a disconnect grace is in play and
   shares. A delver in no party is a party of one. Each sharer receives `floor(gold / n)` into
   their pouch. The remainder, `gold mod n`, goes to the taker.
10. **A gem goes whole to the taker**, into their diamond or fulgurite count. It is never split or
    shared.
11. **The take is told.** On the tick of the take, every sharer (and, for a gem, every party member
    in play on the floor) is sent a `currency_plunder` message: `{taker, gold, gem, yours}`.
    - `taker` is the taker's username.
    - `gold` is the recipient's own share, 0 when they received none.
    - `gem` is `diamond` or `fulgurite` on a gem's take, and absent on a gold take (gold and a gem
      are taken separately, R8).
    - `yours` is true for the taker's own message.
    - A take that takes nothing (refused, R8) sends nothing.
    The client writes its own words from these fields (§E).
12. **Fields and the hub never hold currency.** Fields roll no gold or gems (FS-KX24C), so no field
    source holds any and there is nothing to take. The hub has no loot sources.

### C. Banking at escape (game-service, common, wallet-service; ADR-0106)

*Charter default (slow-crawl-rewards, T60CR): banking is an outbox event written with the escape
settlement and consumed by wallet through an inbox. Reason: the settlement and the banking must
commit together or not at all, and the settlement already rides game-service's outbox under
deterministic ids. Recorded as ADR-0106.*

13. **One `currency.banked` event per escaped delver who carries any run currency**, written as an
    outbox row on the game events exchange **in the same transaction** as that delver's settlement
    pair (FS-GV8WN §B). An escaped delver whose run currency is all zero writes no row. A death
    writes none.
14. **Its id is deterministic**, derived from the run id, the member id and the `currency.banked`
    routing key under the settlement namespace, as the pair's ids are (FS-GV8WN §B R7). A settlement
    written twice (a retried commit) leaves one row.
15. **Its payload** is a protobuf `CurrencyBankedEvent`: `event_id`, `session_id` (the run),
    `member_id`, `character_id` (whose run it was, for logs only), `gold`, `diamonds`, `fulgurite`.
    Amounts are what the delver's run currency held at the settlement, after any merchant spend.
16. **The settlement's existing retry carries it.** The row is part of the settlement's
    transaction, so the settlement writer's retries (FS-GV8WN §C R8–R9) retry it too, and a pod
    that dies before the commit loses it with the settlement: a **Rollback** (FS-GV8WN §C R10).
    *Charter default: pod death before commit loses the pouch; reason: it is the same rollback
    the delver's finds get, and no pouch is recovered from memory.*
17. **wallet consumes it through its inbox.** wallet-service declares its own durable queue bound to
    `currency.banked` on the game events exchange (declaring the exchange too, as its signup
    consumer does for auth's). For each delivery it marks `(event_id, currency.banked)` in
    `processed_events` and credits the member's account, in **one** database transaction.
    - An event already marked is acked and credits nothing.
    - A transient failure (the database down, a concurrent-modification retry exhausted) goes to
      the delayed retry queues and then the parking queue, by the same topology as the signup
      consumer, under this queue's own names.
    - No account for the member, or a payload that does not decode or carries a negative amount,
      is parked. Nothing is credited, and the event stays in the parking queue to be replayed.
18. **Banking writes no ledger entry.** It is gold entering the economy with no counterparty, as a
    mail credit is (ADR-0006).
19. **Worlds that never settle never bank.** The dev test room (FS-BDRTJ) and the dev room trial
    (FS-JKGJF) never settle, so they never write a `currency.banked` row, whatever their pouch
    shows. *Charter default: the dev test room and the room trial never bank; reason: they are
    test worlds whose visits never settle, and banking rides the settlement.* The dev Endgame test
    run settles as any run does (FS-BDRTJ §Change: Endgame test run), so it banks.

### D. The wallet's balances (wallet-service)

20. **The account gains two non-trade balances**, `diamonds` and `fulgurite`, beside `gold`: whole
    numbers, each ≥ 0, 0 on every account at the migration and at birth. A migration adds both
    columns `NOT NULL DEFAULT 0` with a `CHECK (≥ 0)` each.
21. **They are credit-only.** No hold, no `available`, no debit, no marketplace, no NPC price. Only
    the escape credit (R22) writes them.
22. **The escape credit is an Account verb.** It adds gold, diamonds and fulgurite in one save.
    Each amount must be ≥ 0 and at least one > 0, or it is refused as an invalid amount. It goes
    through the account's optimistic concurrency and `withRetry`, as every account write does.
    Reconstitution re-checks `diamonds ≥ 0` and `fulgurite ≥ 0` (`ErrCorruptAccountState`
    otherwise).
23. **The balance read returns them.** `GetAccount` (the query and `GetAccountResponse`) gains
    `diamonds` and `fulgurite`. A hold-less account still returns its row (the LEFT JOIN stands).
24. **Shared across the account's characters**, as gold is: currencies follow gold, not items
    (ADR-0072).

### E. The contract (api-gateway, game-client)

25. **The typed balance read gains the two fields.** `get-wallet-account`'s `WalletAccount` gains
    `diamonds` and `fulgurite`, required, zeros present, no `omitempty`. It is an additive change.
    The openapi document and the generated client are regenerated together, never hand-edited
    (`docs/contract-guide.md`). See §API surface.

### F. The client (game-client)

26. **The pouch counter on the run HUD.** *Charter default: a small counter by the potion cell on
    the run HUD; reason: the pouch is in-run money, read at the moment of a purchase or a risk.*
    The potion cell is now the ability bar's potion square (FS-Q18Q3 R35), so the counter sits
    beside the potion square. It shows the gold icon and the pouch's gold, always, 0 included,
    and a diamond or fulgurite icon with its count only while that count is above 0.
    - Shown only in a run, while the player is in play. Hidden in the hub and the fields, and
      once the player has died or escaped.
    - Read only from `current_player.run_currency`. A state without it (an older server) shows 0.
27. **Pickup notices.** Each `currency_plunder` message shows a HUD notice in the run, written by
    the client in the lore voice from its fields. Suggested copy, the client's to tune:
    - taker, gold only: "You take 14 gold."
    - sharer: "{taker} takes the coffer. Your share: 5 gold."
    - taker, gem: "A diamond glints in the dark. It is yours." / "Fulgurite, still crackling. It is
      yours."
    - another's gem: "{taker} has found a diamond." / "{taker} has found fulgurite."
    One message with gold and a gem shows both parts in one notice. A message with gold 0 and no
    gem shows nothing.
28. **A gem find feels different.** A diamond notice plays its own short sound and its icon glints
    once. Fulgurite plays a stronger sound and a brighter, longer glint. The sounds are
    code-synthesised recipes beside the existing gameplay effects. Gold plays no new sound.
29. **Gem counts in the gear overlay.** Beside the purse line (FS-7TGZ3), the gear overlay shows the
    banked diamonds and fulgurite, each with its icon. They are read from the same
    `get-wallet-account` read the purse line makes, at the same moments (each open of the overlay,
    and after a Take that carries gold). When the read fails, a 404 included, each shows "—", as
    the purse line does, with no notice of its own.
29a. **Currency in the container view, picked up with a click.** **(owner, 2026-11-30, with R8.)**
    The run's container state carries what an open container still holds:
    `containers[].currency` `{gold?, gem?}`, `gold` the amount, `gem` `"diamond"` or
    `"fulgurite"`, the key absent when it holds none (and on every closed container). The
    container view (every face: chest, sack, pile, hollow) shows each as a slot before the items:
    the gold icon with its amount, and the diamond or fulgurite icon (R30). A click sends the take
    (R8) with the optimistic pending guard an item's loot uses, and the slot goes once the next
    state no longer lists it. Hover names it ("14 gold", "A diamond", "Fulgurite"). The pickup
    notice and the gem's sound and glint (R27–R28) play on the `currency_plunder` the take
    sends, as before.
30. **The currency icons.** Gold, diamond and fulgurite each have their own icon: simple code-built
    art in its own file behind the renderer, so a look can be swapped without touching logic. The
    existing `coins` and `gem` item icons may be reused with a tint, a scale or a glow. No baked
    sheet. The three icons are shown in the dev gallery under the item-icons family.
31. **Wording.** In-run copy says "pouch" for run gold and never calls it the purse. Banked gold
    stays "purse" (the purse line). No emoji.

## User Stories

1. As a player, I want gold in the coffers I open, so that a coffer with no gear in it still pays.
2. As a player, I want gold from the monsters I slay, so that fighting is worth the risk.
3. As a player, I want the gold I find to be lost if I die, so that escaping the barrow matters.
4. As a player, I want the gold, diamonds and fulgurite I carry out to be banked when I escape, so
   that a good delve leaves me richer.
5. As a player, I want to see my pouch on the HUD during a run, so that I know what I stand to lose
   and what I can spend at the merchant.
6. As a player, I want the pouch to sit beside my potions, so that I read gold and healing in one
   glance.
7. As a player, I want a short notice when I take gold, so that I know what I found without opening
   anything.
8. As a party member, I want gold a teammate takes split with me, so that whoever opens the coffer
   doesn't take it all.
9. As a party member, I want to be told my share of a teammate's find, so that the split feels fair
   and visible.
10. As a taker, I want the odd coin of a split to come to me, so that the split never loses gold.
11. As a player who opens a chest, I want the diamond inside to be mine whole, so that a gem never
    turns into three.
12. As a party member, I want to be told who found a gem, so that the party shares the moment.
13. As a player, I want a diamond find to sound and glint differently, so that it is exciting.
14. As a player, I want fulgurite to feel rarer still, so that I know I found something special.
15. As a player who disconnects, I want my pouch back when I reconnect, so that a dropped
    connection does not cost me my finds.
16. As a player settled as escaped while disconnected, I want my pouch banked, so that I am not
    punished for a lost connection after escaping.
17. As a player, I want a teammate's death not to drop their gold for me, so that a death is a real
    loss and not a hand-off.
18. As a player, I want my banked diamonds and fulgurite shown beside my purse in the gear overlay,
    so that I can see what I have saved.
19. As a player with several characters, I want my gems shared across them like gold, so that
    whichever character I play can spend them later.
20. As a player, I want my pouch gold spent before my banked gold at the merchant, so that found
    gold buys healing first (ADR-0104).
21. As a player who dies after spending my pouch at the merchant, I want to keep what I bought, so
    that a sale is never clawed back.
22. As a player, I want banking to never credit me twice, so that the economy stays honest.
23. As a player, I want banking to never lose my currency silently when a service hiccups, so that an
    escape always pays out in the end.
24. As a developer, I want the dev test room and the dev room trial never to bank, so that test
    worlds cannot mint currency.
25. As a player, I want a coffer's coin and stones shown as loot I pick up with a click, as I
    loot an item, and taken once, so that a find feels found and a second click is harmless.
26. As a developer, I want the pouch only on the recipient's own state, so that nobody sees another
    delver's purse strings.
27. As a frontend developer, I want the new balances on the typed wallet read, so that the generated
    client gives me the fields with no hand edits.
28. As an operator, I want an unbankable event parked, not dropped, so that it can be replayed once
    the cause is fixed.

## Acceptance Criteria

### A. The pouch

- [ ] A delver seated in a run receives `current_player.run_currency` `{gold: 0, diamonds: 0,
      fulgurite: 0}` on their first state. A hub or field state has no `run_currency` key.
- [ ] No `other_players` entry ever carries `run_currency`.
- [ ] A delver who reconnects inside their grace receives the same `run_currency` they had before
      the disconnect.
- [ ] A delver settled as a death has `run_currency` all zeros afterwards, no drop pile or container
      gains their currency, and no teammate's pouch changes.

### B. Collection and split

- [ ] A chest whose roll holds 30 gold, opened by a solo delver, adds nothing to their pouch and
      lists `currency.gold` 30 in its state. Their take of the gold adds 30, the key goes, and a
      second take adds nothing.
- [ ] Gold and a gem in one source are two takes: taking the gold leaves the gem listed, and the
      reverse.
- [ ] A drop pile's currency is rolled at the kill, held on the pile, and added to the pouch of the
      first delver to take it, once. The delver who opened it has no claim.
- [ ] A kill whose roll yields gold and no items lays a drop pile holding the gold, which stays
      until it is taken.
- [ ] A take out of reach, of a closed container, or of currency already taken is refused and
      changes no pouch. A full bag does not refuse a take.
- [ ] In a party of three in play on the floor, a take of 31 gold gives the taker 11 and each other
      member 10.
- [ ] A dead, escaped or left-behind party member receives no share, and the divisor counts only
      the sharers.
- [ ] A party member in a disconnect grace whose body is on the floor receives a share.
- [ ] A gem goes to the taker's count only. Teammates' counts are unchanged.
- [ ] Each sharer receives one `currency_plunder` with their own share and `yours` true only for
      the taker. For a gem, every party member in play on the floor receives the message, with the
      gem named.
- [ ] A source with no currency sends no `currency_plunder`.
- [ ] A field and the hub never change any `run_currency`.

### C. Banking

- [ ] An escaped delver carrying 40 gold and 1 diamond produces exactly one `currency.banked` outbox
      row in the same transaction as their settlement pair, with the deterministic id for (run,
      member).
- [ ] Writing the same settlement twice leaves one `currency.banked` row.
- [ ] An escaped delver with all-zero run currency produces no `currency.banked` row. A death
      produces none.
- [ ] A disconnected delver settled as escaped, and a delver settled as escaped at the run's end,
      each produce their row.
- [ ] The banked amounts are the pouch after any merchant spend, not the gold found.
- [ ] wallet, on a `currency.banked` delivery, credits gold, diamonds and fulgurite and marks the
      inbox in one transaction. A redelivery credits nothing and is acked.
- [ ] A transient wallet failure is retried through the delay queues, and the credit lands once the
      database answers.
- [ ] An event for a member with no account, or with a negative amount, lands in the parking queue,
      and nothing is credited.
- [ ] Banking writes no ledger entry.
- [ ] The dev test room and a never-settling world write no `currency.banked` row.

### D. Wallet balances

- [ ] After the migration every existing account reads `diamonds 0, fulgurite 0`. The columns
      refuse a negative value.
- [ ] The escape credit refuses a negative amount and an all-zero credit, and adds all three
      amounts in one save otherwise.
- [ ] Reconstituting an account with a negative gem balance answers `ErrCorruptAccountState`.
- [ ] `GetAccount` returns `diamonds` and `fulgurite`, for a hold-less account too.
- [ ] No hold, debit, withdraw or marketplace path reads or writes the gem balances.

### E. Contract

- [ ] `GET /api/wallet/account` answers `{gold, heldGold, availableGold, diamonds, fulgurite}`,
      zeros present.
- [ ] `openapi.yaml` and `src/api/generated/schema.d.ts` are regenerated in the same change, and
      the contract diff check passes.

### F. Client

- [ ] In a run the pouch counter shows the gold icon and the pouch's gold beside the potion square,
      0 included. A gem icon and count appear only while that count is above 0.
- [ ] The counter is hidden in the hub, in the fields and once the player has died or escaped.
- [ ] Each `currency_plunder` shows one HUD notice with words for the taker, a sharer and another's
      gem. A message with no gold share and no gem shows nothing.
- [ ] A diamond notice plays its own sound and glints. Fulgurite plays a stronger sound with a
      brighter, longer glint. Gold plays no new sound.
- [ ] The gear overlay shows diamonds and fulgurite beside the purse line from the wallet read, and
      "—" for each when the read fails.
- [ ] The gold, diamond and fulgurite icons live in their own art file and have gallery cards under
      item-icons.
- [ ] An open container holding currency shows a gold slot with its amount and a diamond or
      fulgurite slot before its items, in every face. A click on one sends `interact` with the
      container's `entity_id` and `currency`; the slot is not takeable again while the take is
      pending, and goes when the state no longer lists it.
- [ ] No in-run copy calls the pouch a purse.

## Edge States

- **Empty pouch at escape.** No `currency.banked` row. Nothing to credit.
- **Gold smaller than the party.** A take of 2 gold in a party of three gives the taker 2 and the
  others 0. Each sharer is still sent a message (R11), with gold 0. The client shows it only when
  it names a gem, so a sharer with 0 gold and no gem sees no notice (R27).
- **The taker alone on the floor.** A party whose other members are dead or escaped: the taker gets
  it all.
- **Two delvers take the same gold on one tick.** The first take the tick applies is the taker;
  the other's is refused quietly. The source's currency is taken once.
- **The opener walks away.** The currency stays in the source for any delver in reach to take.
- **A purchase pending at escape.** The pouch share a pending purchase holds is not in the pouch at
  the settlement and is not banked. What happens to it if the remainder's debit is then refused is
  FS-9JV5K §Change's rule. *(Coordinator question: see that change.)*
- **Death after spending the pouch.** The ware was paid for and is kept or lost by the unsafe-find
  rules. Nothing is clawed back. The unspent pouch is lost.
- **Disconnect, then reconnect.** The pouch is restored from the next state. A grace that runs out
  is a death (R4).
- **Pod dies or drains before the settlement commits.** Rollback: no row, no banking, the pouch is
  lost with the run (FS-GV8WN §C R10, ADR-0106 Decision 4). A drain that refuses a settlement
  does the same.
- **The relay or the broker is down.** The row waits in the outbox. Banking lands when the relay
  publishes it. The purse line and gem counts lag until then.
- **wallet down for a long time.** The delivery walks the delay queues and is parked. It is
  replayed from the parking queue. It is never credited twice, thanks to the inbox mark.
- **Concurrent writes to the account** (a merchant debit, a mail credit, an escape credit at once).
  Optimistic concurrency retries. The inbox mark and the credit commit together, so a retried
  transaction never half-applies.
- **Account not yet born** (the signup gap). The event is parked at once, never dropped, and never
  retried: no account is no transient failure (R17). It is replayed from the parking queue once the
  account exists. *(stage-6 reconcile, 2026-11-30: as built, the charter default "DLQ on
  no-account"; this said "retried, then parked".)*
- **An older client** without `run_currency` handling ignores the key and the message. An older
  server without the key shows a pouch of 0.
- **The gear overlay opened right after an escape.** It may show the old balance until wallet has
  consumed the event. The next open reads it again.
- **The dev Endgame test run** banks like any run. It exists only in development builds.

## API surface

The one HTTP change is additive, on FS-8EGFA's established typed read.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `get-wallet-account` **(gains two fields)** | GET `/api/wallet/account` | — | — | 200 `WalletAccount`: `gold`, `heldGold`, `availableGold` as today, plus `diamonds` (int64, required, ≥ 0, "Diamonds banked on the account.") and `fulgurite` (int64, required, ≥ 0, "Fulgurite banked on the account."). No `omitempty`. | unchanged: `401 · UNAUTHENTICATED`; `404 · NOT_FOUND` (account not yet created); `500 · INTERNAL_ERROR`; `503 · SERVICE_UNAVAILABLE` |

Internal surfaces, for reference (not HTTP):

- gRPC `wallet.GetAccountResponse` gains `diamonds` and `fulgurite` (new field numbers, additive).
- Event `currency.banked` on `game.events`: `CurrencyBankedEvent` (R15). Producer game-service,
  consumer wallet-service.
- WebSocket: `current_player.run_currency` `{gold, diamonds, fulgurite}` on run states (R2), and the
  `currency_plunder` message `{taker, gold, gem?, yours}` (R11).

## Out of Scope

- The rates, amounts, floor factor and party bonus of gold and gems (FS-KX24C).
- The merchant's pouch-first sale, its prices and its stock (FS-9JV5K §Change: Pouch and potion
  sizes at the merchant, ADR-0104).
- Spending diamonds (FS-3R0CV, enchanting rules deferred). Any use for fulgurite.
- Gems on the marketplace, in trade, in the mailbox or at any NPC.
- Currency lines on the settlement record (banked or lost). The record is unchanged in v1.
- The party loot rule (FS-V780R) and allocated pickup notices. Revisit the split once it ships.
- The pouch in the merchant's wares panel. That panel's purse line is FS-9JV5K's.
- Hidden caches and challenge-room rewards as sources (FS-0CQS4, FS-9TR4A): they hold their
  currency for a take by §B R8, as every source.
- A banked-currency push to the client. The client reads the wallet when it shows a balance.
- Pouch art beyond the three icons, a pouch panel, or a currency history.
