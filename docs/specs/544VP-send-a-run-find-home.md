# FS-544VP: Send a run find home

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (send one run find to the stash from inside a run); `game-client/SPECIFICATION.md` "### Escape run" (send a run find to the stash at an altar) → this FS · Siblings (same scoping session, 2026-12-05): [FS-36KZS](36KZS-mystery-walls-and-the-hidden-escape.md), [FS-2A6D8](2A6D8-kept-floors-and-stairs-down.md), [FS-JKGJF](JKGJF-dev-room-trial.md) `## Change: Every variant in the trial` (lands after this FS and places the altar in the trial) · Builds on: [FS-18Z5F](18Z5F-run-gear-checkout-and-unsafe-finds.md) (unsafe finds, lost on death; settlement inserts finds), [FS-GV8WN](GV8WN-settle-on-resolve.md) (each delver settled once, on resolve or at the run's end; one event pair per player; `ApplySettlement`), [FS-VPD8Y](VPD8Y-town-stash.md) (the stash, `location`, the caps and which writes they never refuse), [FS-50MTX](50MTX-per-character-gear.md) (a stash item has no holding character), [FS-3103M](3103M-vorsk-summoned-by-tome-and-altar.md) (the Altar of Consecration's model), [FS-5FZ4J](5FZ4J-sealed-floors.md) §G, §I, §K (the hallowed altar: a recoloured altar placed in a room, prayed at by a 2 s timed interact, listed whole on the wire), [FS-MQYEX](MQYEX-timed-container-opening.md) (timed interacts), [FS-KE075](KE075-floor-1-dungeon.md) §Change: Room variety (ordinary rooms and their roll), [FS-310T5](310T5-spire-objects-speak.md) (interact refusals name their reason; carried keys; minimap marks), [FS-XWHZP](XWHZP-spire-messages-as-lore-lines.md) (lore lines and tones), [FS-9JV5K](9JV5K-wandering-merchant.md) (the wares panel, the client-opened run panel this copies) · Excluded: [FS-T60CR](T60CR-run-currencies.md) (run currency is never sent), [FS-V780R](V780R-party-loot-rule.md) (the party loot rule does not apply) · Related ADRs: [ADR-0040](../adr/0040-players-settle-on-resolve-one-event-pair-per-player-applied-at-once.md) (per-player settlement pair, applied at once), [ADR-0032](../adr/0032-run-gear-is-checked-out-synchronously-to-in-run-not-escrowed-by-a-saga.md) (checkout, run fence), [ADR-0004](../adr/0004-game-traffic-bypasses-the-application-gateway.md) (game-service owns the WS contract), [ADR-0060](../adr/0060-the-floor-map-is-sent-once-and-snapshots-are-cut-per-recipient.md) (per-recipient state), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) · Surface: game-service, game-client, `common` (one proto field on the settlement event), items-service (the settlement consumer); no HTTP contract change

> Promoted 2026-12-05 by write-a-spec `--from-thread` under the hidden-escape charter (approved by
> Kranti 2026-12-05). **(owner)** = Kranti said it in scoping; **(charter default)** = carried by
> the charter approval, reason after it; **(write-a-spec)** = a gap the notes left open, decided
> here under the charter from the code, reason after it.

## Summary

Some floors hold an **Altar of Transferring Light**, the Altar of Consecration recoloured. A
delver can offer it one item they found in this run. A short offering later the item leaves their
bag and is gone for the rest of the run, and it lands in their town **stash** however their delve
ends: escape, death, leaving or a dropped connection. It is a third way to bring something home,
after the escape door and the boss: "they escaped with that one item, but can't use it anymore in
the run. It's a choice." (owner). Each delver gets one sending per run.

## Requirements

### §A. The altar on the floor (game-service)

1. **The Altar of Transferring Light** is a new run object: an interactable entity with its own
   component, standing on a dungeon floor. Its model is the Altar of Consecration's, recoloured
   and renamed (§F) **(owner: "reusing the art but recolored and renamed")**.
2. **A small encounter that takes no slot** **(owner: "doesn't take up the slots of a large
   encounter like a puzzle room, trap room etc.")**. Its presence is an independent roll that
   changes no other roll and no room's content: it stands inside an ordinary room that keeps what
   that room rolled (FS-KE075 §Change: Room variety R77), so a floor's encounters only go up on
   average. Same additive rule as FS-36KZS's reward chambers.
3. **The roll** **(charter default: the same odds a floor's other small finds use; one a floor
   keeps it rare)**: on every dungeon floor from 2 to the top floor inclusive, **20%** a floor, at
   most one a floor. Never floor 1, a field, the hub or a floor fallen back to buildings. The
   chance is a floor tunable (`floorTuning`, default `TransferAltarFloorChance = 0.20`) so a test
   or the room trial (FS-JKGJF) can set it to 1.
4. **Its own stream** **(charter default: additive means no other draw moves)**. The roll, the
   room draw and the spot are drawn from one generator seeded from the floor layout's seed and
   the depth under a fixed stream constant of its own, as `planContents` does
   (`d.layout.Seed ^ <stream>`, depth), never the session's spawn source. With the same seed, the
   floor's layout and its planned contents (its seals, its respites, the encounter, the challenge
   and every room's rolled content) are identical with the altar on or off. Placements laid after
   it almost always stand where they did: a floor short of its monster minimum may top up into a
   quiet or container room and redraw on the shared spawn source if it lands on the altar (about
   1 floor in 100 at chance 1), and the run's later floors then differ too, since the next floor's
   seed comes from the shared spawn source. This is the standard FS-36KZS's reward chambers use
   (§E R32). (amended 2026-12-06, coordinator ruling under the charter: R5 as written moved other
   placements on 17 of 60 floors)
5. **Where it stands** **(charter default: placed as the hallowed altar is; never the start,
   stairs, a respite or a hidden room)**. Rooms are drawn in the stream's order from the floor's
   **ordinary rooms** whose rolled content is **quiet or container**: rooms whose content
   `planContents` rolled, never a monsters or trap room, a role or a claimed room. That excludes
   the start, the stairs, the escape door's and switch's rooms, a treasure room, a respite's, a
   hidden room, a challenge's rooms and an encounter's. The spot is found as the hallowed altar's
   is (FS-5FZ4J §G R42, `placeRunObject`): the object's half size with its padding, on the room's
   own cells, off doorways, clear of everything already placed and of every wall-cell spot a
   hidden cache or wall clue could take (FS-0CQS4), then held. It never stands inside a
   mystery-wall chamber (FS-36KZS). A floor where no such room has a free spot gets no altar; a
   warning is logged. (write-a-spec: "ordinary room" is the stricter of the notes' two phrasings,
   and keeps it out of every room a role or a large encounter owns.) (amended 2026-12-06,
   coordinator ruling under the charter: R5 as written moved other placements on 17 of 60
   floors)
6. **Build order.** It is laid right after the hallowed altar, before the traps (FS-5FZ4J §H R45),
   so it never takes the hallowed altar's, the tome's or a container's spot. It stands only in a
   quiet or container room (R5), so the traps and the monster rooms' draws never reach it; a
   monster top-up into such a room that lands on it draws again on the shared spawn source, the
   drift of about 1 floor in 100 that R4 accepts. Monsters spawn clear of it as they do of the
   other altars (`monster_population.go`'s object list). (amended 2026-12-06 to match R4 and R5)
7. **Kept floors.** The altar is part of its floor: a floor kept for the run (FS-2A6D8) keeps it
   where it stood. Nothing about it is rerolled on a return.

### §B. The offering (game-service)

8. **What may be sent** **(owner: "one new item"; "no resource allowed")**: one item entity that
   is in the delver's own bag (their `ItemIDList`, not a worn slot), carries `Unsafe` (an unsafe
   run find, FS-18Z5F §D R19) and has no `InstanceID`. Never gold, diamonds or fulgurite (run
   currency lives in the pouch, FS-T60CR, not the bag); never a carried key (keys are party flags
   drawn as key cells, FS-310T5 §B, not item entities) **(charter default: keys never leave the
   barrow)**; never gear brought into the run, which is safe **(charter default: a "new" item)**.
   A worn find is not offered: the delver unequips it first.
9. **One sending per delver per run** **(owner: "one time per member of a party, so essentially
   scoped to a single member")**. The limit is the delver's, across every altar of the run. The
   altar is never spent: other delvers may use the same altar, before or after.
10. **The request.** The client opens the pick itself (§E) and sends the existing `interact`
    action on the altar with a new optional field, `item_id`: the chosen item's entity id. The
    payload is `{ "entity_id": <altar>, "item_id": <item> }`, the same way `currency` already
    modifies an interact (FS-T60CR §B R8). **(write-a-spec: the merchant's wares panel opens on
    the client and only the purchase reaches the server, FS-9JV5K; one optional field on the
    existing action keeps the wire to one message and puts the altar on the interact path with
    its reach and in-play checks.)**
11. **Checks, in order**, each refused on `interact` with its reason and nothing changed:
    - the delver is not in play (dead, escaped, spectating, resolved): refused as every interact
      from such a delver is today (`delverInPlay`);
    - out of reach: refused as every interact is today (`inReachOf`);
    - the delver has already sent an item this run: `already_sent`;
    - no `item_id`, or it does not name an item R8 allows in this delver's bag: `not_sendable`.
12. **The offering** **(charter default: the hallowed altar's prayer pattern)**: a passing request
    starts a **2 s** timed interact on the FS-MQYEX rules (`TimedOpenSystem.Start`), with a new
    target kind `offer` that also records the offered item's entity id on the delver's
    `TimedOpenComponent`. It is cancelled, as every timed interact is, by moving, being hit,
    attacking or leaving reach. A cancelled offering sends nothing and spends nothing.
13. **Each offering is the delver's own.** FS-MQYEX R16's "first to finish completes it for every
    delver working the target" does not apply to `offer`: two delvers offering at one altar at
    once each complete on their own, each sending their own item. A second request from a delver
    whose offering at that altar is already running is ignored, as `Start` ignores one today.
14. **Completion**, on the tick the offering's time has passed (`advanceTimedOpens`): the item
    named is checked again against R8 and R9. If it no longer qualifies (it was equipped,
    destroyed, drunk, or the delver sent another meanwhile), nothing is sent and the use is not
    spent. Otherwise, in one step under the tick:
    - the item is taken out of the bag and its entity removed from the world, so its bag space
      frees at once **(owner: "can't use it anymore in the run")**;
    - a copy of the item as it would extract (`extractedItemFrom`: template, stats, rarity, item
      level, required level, affixes) is kept on the delver's body in a new component, the
      **sent-home record**, which also marks the delver's one use spent;
    - an info log names the session, member, item template and altar.
    Completion sends no message of its own: the next state shows the item gone and `sent_home`
    true (§D R22), as a prayer's end shows `blessed`.
15. **The record follows the body.** The sent-home record rides the delver's body like the drunk
    potion record (`PotionComponent.Consumed`, FS-P9G8R), so it crosses floor changes, kept floors
    and reconnects with the body, and nothing in the world clears it.

### §C. Settlement: the sent item lands in the stash (game-service, common, items-service)

The path as it stands (verified 2026-12-05): every delver is settled once (FS-GV8WN R4), at
escape (`settleEscape`, everything), at death or removal (`settleDeath`, `safeItems` only), or at
the run's end for anyone still unsettled (`getRawMatchState`, finds dropped for the dead). All
three read the body through `rawPlayerStateOf`, then `PublishSettlement` / `PublishMatchComplete`
format one `ItemsExtractedEvent` (`formatMatchData`), write it to the outbox and apply it at once
through `ApplySettlement`, with the `items.extracted` copy deduped by the same inbox. In
items-service, `storeExtractedPlayerItems` inserts every find (no `instance_id`) as AVAILABLE in
the member's character's **BAG** (FS-50MTX R31), or the stash with no holder when the event names
no character (R32). The event has no way to say "this find goes to the stash": a proto field and
a consumer change are needed, inside the charter's Bounds.

16. **Every settlement of the delver carries the sent item, whatever its outcome** **(owner: "to
    their stash"; at death, escape, leaving or a disconnect)**. `rawPlayerStateOf` reads the
    sent-home record off the body into the raw player state's new `SentHome` list, independent of
    the `held` filter, so escape, death, removal (a disconnect past its grace) and the run's end
    all carry it; `PublishSettlement`, `rankPlayers` and `formatMatchData` copy it through to the
    event. A delver is settled once, so the item is carried once. A dead delver's other finds are
    still lost (FS-18Z5F R23); the sent one is not, since it is no longer on them.
17. **The event field** **(write-a-spec, needed by R16)**: `PlayerItems` in
    `common/api/proto/events/game.proto` gains `repeated Item sent_home = 7;`, the items this
    member sent home from inside the run, each a find (no `instance_id`). Repeated so the
    one-a-run limit stays tuning, not a proto change. Regenerated with `make gen`, never
    hand-edited. `ApplySettlement` takes the event as is, so its request carries the field too.
    Empty means nothing sent; an event from an older producer reads as empty.
18. **items-service stores each sent item as a new instance in the member's stash**, inside the
    existing settlement transaction behind the FS-BVM9H inbox, alongside the finds: `AVAILABLE`,
    `run_id` NULL, `location = 'STASH'`, no holding character (a stash item has none, FS-50MTX
    R31–R32), with the template, rarity, level, required level and affixes it carries. It is
    stored whatever else the event says: a dead member, `loadout_unknown`, a fence-skipped
    brought-in item, or no character. Nothing about the loadout, the fence, consumed items or the
    release changes.
19. **A full stash: the path's existing rule holds** **(charter default: write-a-spec verifies the
    path and names the rule)**. The rule is FS-VPD8Y R5 with R7 and R9: *the caps refuse growth by
    a move; they never refuse a settlement or a purchase.* An extraction is never refused and never
    drops an item, and a purchase lands in the stash uncapped, so a stash may read over 60. The
    sent item is inserted the same way: never refused, never dropped, and the stash may read over
    60 (`StashCapacity`). Only the bag ↔ stash move (R10) refuses growth into a stash at or over
    its cap. game-service makes no stash check (it cannot see the stash's fill, and needs none).
20. **A sent-home entry carrying an `instance_id`** cannot come from game-service (R8). If one
    arrives, items-service skips it and logs a warning: an instance id names an owned item, and a
    second copy of it must never be inserted.
21. **Redelivery and retries are harmless as today**: the inbox drops a repeat (FS-BVM9H), the
    settlement's ids are deterministic per run and member (FS-GV8WN R7), and the async copy after
    `ApplySettlement` is `ErrAlreadyProcessed`.

### §D. The wire (game-service → game-client)

22. **New run-only state:**
    - `transfer_altar`: `{ entity_id, position }` on its floor, sent whole with no interest cut, as
      `hallowed_altar` is (FS-5FZ4J §I R46). Absent everywhere else.
    - `sent_home`: `true` on the delver's player state once they have sent an item, absent before,
      beside `blessed` (FS-5FZ4J §I R47). Survives reconnect because the body holds it.
    - `current_player.timed_open.target_kind` gains `offer`.
23. **The interact payload** gains the optional `item_id` (R10). Refusal reasons `already_sent`
    and `not_sendable` join the interact refusals (FS-310T5 §F R28–R29).
24. **The settlement record** (FS-GV8WN §G R19) lists the sent item in `carried`, with
    `found: true` and a new `sent_home: true` (omitted otherwise), on any outcome, so a dead
    delver's record shows what still came home.
25. No new message type and no HTTP change. game-service owns this contract (ADR-0004).

### §E. The client (game-client)

26. **Drawing.** The altar is drawn from its baked sheet (§F) at its position, depth-sorted as
    props are, with its own fixed light, as the hallowed altar's candles are. That light comes from
    code: a fixed light of kind `transfer_altar` (`transferAltarLight` in `floorLights.ts`), the
    same whether the sheet or the stand-in stands; the light the sheet's manifest declares (R34) is
    not read at runtime. Until its sheet lands it draws with a stand-in (art never blocks).
    (amended 2026-12-06, coordinator ruling under the charter)
27. **The minimap** marks it once seen, as the hallowed altar is marked (FS-310T5 §C), with its own
    name on hover, "Altar of Transferring Light" (§D there).
28. **E on the altar** in reach opens the pick on the client and sends nothing. The client draws
    no labels on E targets, so the altar carries none. Before opening:
    - with `sent_home` set, it shows the `already_sent` line and opens nothing;
    - with no item in the bag the server would take (bag items with `unsafe: true`), it shows the
      client's own `nothing_to_send` line and opens nothing.
29. **The pick** **(write-a-spec: a small list, as the merchant's wares panel, FS-9JV5K §F R22;
    a bag pick mode would overload the bag's drag, equip and destroy gestures)**: a small panel on
    the UI scene titled "Altar of Transferring Light", a line beneath ("Send one find home. It
    leaves you now and waits in your stash."), then one row per eligible bag item in bag order:
    its icon, its name in its rarity colour, its item tip on hover, and a **Send** button. ×, Esc
    or walking out of reach closes it and sends nothing. Send sends `interact` with the altar's
    `entity_id` and the item's `item_id` and closes the panel.
30. **The offering** shows the existing timed-open bar labelled *"Offering…"* while
    `timed_open.target_kind` is `offer`.
31. **Lines** (lore lines, FS-XWHZP; copy here, tone in brackets):
    - `sent_home` turns true: *"The light takes it home. It waits in your stash."* (`hope`);
    - `already_sent`: *"The light has carried something of yours already."* (`lore`);
    - `nothing_to_send` (client only): *"The light carries only what this barrow gave you."*
      (`lore`);
    - `not_sendable`: *"The light will not carry that."* (`lore`).
32. **The settlement record** shows a `sent_home` item among the carried ones with a small
    "Sent home" tag beside it, in the record's existing style.
33. The client `ItemState` in the record gains `sent_home?: boolean`; the run state gains
    `transfer_altar` and the player state `sent_home`.

### §F. Art (game-client bake)

34. **The altar's look**: the Altar of Consecration's `altar` model in a new look,
    `transferring`, beside `consecration` and `hallowed` (`ALTAR_LOOKS`), not a copy: cool pale
    stone, a silvered top, and a soft pale light held over the altar's top in place of candles.
    One state, `lit`. Baked as a `transfer_altar` sheet in the group the hallowed altar is in, with
    its light declared in the sheet's manifest; at runtime the client ignores that declared light
    and draws the code's `transfer_altar` fixed light instead (R26). Ultima Online fidelity,
    colours from `BARROW` tokens only (ADR-0013, ADR-0020, ADR-0021).
35. **Its own colour token** **(charter default: ADR-0013, one hue that is the altar's own)**:
    `BARROW.transferLight`, a pale moonlit silver-blue, used for the altar's light and glow and by
    nothing else. The design guideline (`game-client/docs/design-guideline.md`) records it.
36. The sheet is added to the contact sheet's review; the gallery shows it where the hallowed
    altar is shown (FS-1819Q, FS-310T5 §E).

## User Stories

1. As a delver, I want a third way to bring something out of a run, so that a run that won't
   reach the escape door or the boss can still pay.
2. As a delver, I want to send one find home from inside the run, so that the best thing I found
   is safe whatever happens next.
3. As a delver, I want the sent item to reach my stash even if I die afterwards, so that sending
   it is a real insurance choice.
4. As a delver, I want the sent item gone from my bag for the rest of the run, so that sending it
   costs me its use, as a choice should.
5. As a delver, I want the item's bag space back the moment it is sent, so that I can keep
   picking things up.
6. As a delver, I want only items I found this run to be sendable, so that the altar never
   becomes a way to move gear I brought in.
7. As a delver, I want gold, gems and keys left out of the pick, so that I don't mistake them for
   things the altar takes.
8. As a delver, I want one sending of my own per run, so that my teammates' choices never use up
   mine.
9. As a party member, I want to use an altar a teammate already used, so that one altar serves
   the whole party.
10. As a delver, I want to choose the item from a short list, so that I can see exactly what is
    eligible.
11. As a delver, I want to read an item's tip in the pick, so that I choose knowing its stats.
12. As a delver, I want a short offering I can see on the bar, so that sending is a commitment
    and I know when it is done.
13. As a delver, I want an interrupted offering to cost nothing, so that a monster's hit never
    wastes my one use.
14. As a delver, I want a lore line when the item is taken, so that I know it is on its way home.
15. As a delver who already sent an item, I want the altar to tell me so, so that I don't wonder
    why it won't open.
16. As a delver with nothing eligible, I want the altar to say why, so that I know it is not
    broken.
17. As a dead, escaped or spectating delver, I want the altar to refuse me, so that only those
    still delving make the choice.
18. As a delver whose connection drops after sending, I want the item still to land in my stash,
    so that a disconnect never undoes the sending.
19. As a delver, I want my settlement record to show the sent item, so that I can see it came home
    even when I died.
20. As a delver back in town, I want the item in my stash even when the stash was full, so that
    the altar never loses an item.
21. As a delver climbing back to a kept floor, I want the altar where I left it and my use still
    spent, so that a return changes nothing.
22. As a delver, I want the altar to stand in an ordinary room alongside what it rolled, so that
    it adds to the floor rather than replacing an encounter.
23. As a delver, I want the altar to be uncommon, so that finding one is a moment.
24. As the operator, I want a sent item stored through the one settlement path, so that it gets
    the inbox, retries and dedup every other item gets.
25. As the operator, I want an altar floor to plan every other roll as it would without the
    altar, and to place everything else where it would but for a rare monster top-up that redraws
    off it, so that the floor build stays reproducible from its seed.
26. As a developer, I want the altar's chance on the floor tuning, so that a test or the room
    trial can force one.

## Acceptance Criteria

### Server (Go tests next to the code)

- [x] With the chance at 1, every dungeon floor 2..top gets exactly one altar in an ordinary room
      (never a role or claimed room); floor 1, a field and a floor of buildings get none; with the
      chance at 0 none does.
- [x] Over many seeds at the default, about 20% of floors 2..top get one, and never two on one floor.
- [x] For the same seed, a floor with the altar and the same floor with the chance at 0 have the
      same layout and planned contents (seals, respites, the encounter, the challenge, every
      room's rolled content); placements laid after the altar stand where they did except where a
      monster top-up redraws off it (about 1 floor in 100 at chance 1), after which the run's
      later floors may differ (its own stream; R4). (amended 2026-12-06, coordinator ruling under
      the charter: R5 as written moved other placements on 17 of 60 floors)
- [x] The altar never overlaps the hallowed altar, the tome, a container or a fixture; monsters
      and traps keep off it.
- [x] An `interact` on the altar with a bag find's `item_id` starts a 2 s `offer` timed interact;
      moving, a hit or an attack cancels it and the delver's use is not spent.
- [x] On completion the item is gone from the bag and the world, the bag count drops by one, the
      body has the sent-home record, and the state shows `sent_home: true`.
- [x] Refusals: no `item_id`, a worn item, a safe (brought-in) item, another delver's item → `not_sendable`;
      a second sending → `already_sent`; a dead, escaped or spectating delver and an out-of-reach
      request → refused as any interact is today. None changes anything.
- [x] Two delvers offering at one altar at once both complete, each sending their own item.
- [x] An item equipped, destroyed or drunk during the offering is not sent and the use is not spent.
- [x] A settled escape, a death, a removal after a disconnect and a run's-end settlement each
      carry the sent item in `PlayerItems.sent_home`; a death still drops the other unsafe finds.
- [x] The settlement record lists the sent item in `carried` with `found` and `sent_home` true on
      both outcomes.
- [x] items-service stores a `sent_home` item as a new AVAILABLE instance with `location = STASH`,
      no character and its roll, for a dead member, with `loadout_unknown`, and with a stash
      already at 60 (it reads 61); a `sent_home` entry with an `instance_id` is skipped and logged.
- [x] The event redelivered (or applied by `ApplySettlement`, then consumed) stores the item once.
- [x] `game.proto` gains `sent_home`, regenerated with `make gen`; `make test` is green in
      common, game-service and items-service (game-service's `make lint` and `make check` too);
      the opt-in DB test covers the stash insert.

### Client (vitest)

- [x] The state parser keeps `transfer_altar`, `sent_home` and the record item's `sent_home`.
- [x] E on the altar opens the pick listing exactly the bag items with `unsafe: true`; Send sends
      `interact` with `entity_id` and `item_id` and closes; ×, Esc and leaving reach close it and
      send nothing.
- [x] With `sent_home` set, or no unsafe bag item, E shows the matching line and opens nothing.
- [x] `offer` shows "Offering…"; `sent_home` turning true shows the hope line; `already_sent` and
      `not_sendable` refusals show their lines.
- [x] The minimap marks the altar once seen; the settlement record tags a sent item "Sent home".
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

### Art

- [x] `npm run bake` produces the `transfer_altar` sheet (the `transferring` look of the altar
      model) with its light from `BARROW.transferLight`; `npm run bake -- --check` passes; the
      contact sheet is written; the design guideline records the token.

## Edge States

- **No eligible item:** the client shows `nothing_to_send` and sends nothing; a forged request is
  refused `not_sendable`.
- **Already sent:** the client shows `already_sent` from `sent_home`; a forged request is refused
  `already_sent`. The limit counts across every altar of the run, and across kept floors.
- **Dead, escaped, spectating, resolved:** refused as every interact from them is (`delverInPlay`);
  the client opens the pick only for a delver in play.
- **Offering interrupted** (move, hit, attack, out of reach): nothing sent, use not spent; the
  delver may offer again.
- **The item changes during the offering** (equipped, destroyed, drunk): completion re-checks;
  nothing sent, use not spent.
- **A second request while the offering runs** (for the same item or another): ignored, as R13
  says; the running offering keeps the item first named. One naming an item R8 does not allow is
  refused `not_sendable` by R11's checks before it reaches the offering.
- **Two delvers at one altar:** each offering completes on its own (R13).
- **Disconnect during the offering:** the body stands in its grace; the offering may complete,
  and the sending stands. Reconnect restores `sent_home` from the body.
- **An offering that finishes while the delver is disconnected:** on reconnect no hope line is
  shown (R31's line marks `sent_home` turning true, and the first state after reconnect is the
  baseline); the state still carries `sent_home` true, and the pick refuses with `already_sent`.
- **Disconnect after sending:** the removal settles as a death (FS-GV8WN R1–R2), and the sent item
  rides that settlement to the stash.
- **Death after sending:** the sent item lands in the stash; the other unsafe finds are lost.
- **Escape after sending:** everything carried comes home to the bag; the sent item to the stash.
- **Full stash (60 or more):** stored anyway, the stash reads over 60, rendered as an
  over-capacity stash; only moves into it are refused (R19, FS-VPD8Y R5, R10).
- **A later checkout before the settlement lands** (the next world entered first): finds are
  always inserted, the run fence touches only brought-in instances (FS-18Z5F Edge States), so the
  sent item still lands.
- **Pod dies before the settlement commits:** the run is rolled back for that player
  (FS-GV8WN R10): the sent item is lost with the run's finds, as every find is. Accepted, ADR-0040.
- **Room trial (FS-JKGJF):** a trial settles nobody (§C R16 there), so a sent item never lands;
  the trial only proves the altar works.
- **Kept floors (FS-2A6D8):** the altar stays where it stood; the use stays spent on the body.
- **Party loot rule (FS-V780R):** does not apply; the item is already the delver's.
- **A merchant purchase:** bought in the run, it is an unsafe find (FS-18Z5F R19) and may be sent.
- **Rollout:** an items-service without R18 ignores the new field and the sent item would be lost.
  items-service ships before game-service.
- **No ordinary room fits it:** no altar on that floor, a warning logged; the floor builds as normal.

## API surface

No HTTP endpoint changes. The internal surfaces:

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| Settlement event (internal, AMQP `items.extracted` and outbox) | `events.ItemsExtractedEvent` | — | `PlayerItems` gains `sent_home` (repeated `Item`, each a find, no `instance_id`; empty = nothing sent) | — | an entry with an `instance_id` is skipped and logged, never an event failure |
| Apply settlement (existing, gRPC, items-service) | `ItemsService.ApplySettlement` | — | unchanged; its embedded event carries `sent_home` | unchanged | unchanged |
| Interact (existing, WS, game-service) | `interact` | — | adds optional `item_id` (an item entity id) when the target is the Altar of Transferring Light | the next state (`sent_home`, the bag) | refusal reasons add `already_sent`, `not_sendable` |

WS state (game-service contract, ADR-0004): `transfer_altar` `{ entity_id, position }`; player
`sent_home` (true, omitted when false); `timed_open.target_kind` adds `offer`; settlement record
carried items add `sent_home` (true, omitted when false).

## Out of Scope

- Sending run currency, keys, gear brought into the run, or a worn item without unequipping it.
- More than one sending per delver per run (the limit is tuning; the proto already allows a list).
- An altar the party shares one use of (rejected by the owner), or one that takes a room's roll or
  the floor's encounter (rejected by the owner).
- Sending from a field world or the hub; an altar outside dungeon floors.
- Taking a sent item back during the run.
- A stash pre-check in game-service, a new items-service RPC, or any HTTP contract change.
- A mail or notice in town when the item lands; the stash shows it on its next read.
- Choosing bag or stash as the destination; the destination is always the stash.
- Changing the stash cap, the move refusals or any other write into the stash.
- Settling a run shut down without `endSession` (FS-18Z5F Out of Scope) or a crashed pod's run.
- The K2HKP matchmaker and `match_queue` (user-owned).
- New vocabulary in `CONTEXT.md` (*Altar of Transferring Light*, *send home*, *sent-home record*,
  *offering*): routed to domain-model, not written here.
