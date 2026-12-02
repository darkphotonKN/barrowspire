# FS-P9G8R: Drink health potions

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Gameplay actions" (drink an equipped health potion); `game-server/items-service/SPECIFICATION.md` "## Run extraction" (consumed items removed at extraction); `game-client/SPECIFICATION.md` "### Escape run" (potion count and drink key on the HUD) → this FS · Related ADRs: [ADR-0004](../adr/0004-game-traffic-bypasses-the-application-gateway.md) (game-service owns the WebSocket contract) · Builds on: [FS-F8T3H](F8T3H-fantasy-loot-and-dev-seed.md) (Lesser / Greater Heal Potion templates), [FS-8AY7S](8AY7S-class-resources-and-combat-hud.md) (the Health and resource HUD; mana potions stay out there too), [FS-BVM9H](BVM9H-match-end-consumer-inboxes.md) (extracted items applied once, in one transaction), [FS-9K8EZ](9K8EZ-die-by-choice.md) (the run's ESC menu owns keys 1/2 while open; `forfeit_run` routing), [FS-77AB6](77AB6-monsters-and-combat.md) §Requirements 17 (resolved delvers act no more), [FS-4R9M9](4R9M9-item-levels-affixes-and-uniques.md) ("death loses everything") · Vocabulary: **Consumed item** ([`items-service/CONTEXT.md`](../../game-server/items-service/CONTEXT.md)); no other new terms

## Summary

Healing potions exist, drop, rarity-scale and ride the loadout into a run, but nothing in the
game ever applies them. This feature gives the delver one key: **1 drinks a health potion**
from their consumable slots and heals them at once. The server decides everything (which slot,
whether the drink is allowed, how much it heals). A drunk potion is gone for good: the run
reports it as a **consumed item** in its extraction event and items-service deletes its
instance in the same transaction as the rest of the extraction, so it never returns to the
stash or the marketplace. The run's HUD shows how many health potions the delver carries, with
the key that drinks them.

**Lane:** every slice is agent-built, server included (decided at `/spec-to-issues`; no human
blocks).

**Scoping record.** Scoped 2026-10-31 from a "healing potions don't work" report, **not
challenged** (the persistence decision converged without pushback; the user chose to lock
without a challenge-me pass). The draft's open questions were settled by user-approved charter
defaults; each is marked *(charter default)* below with its reason.

**Why this is a feature, not a fix** (verified in code at promotion):
- `HealingAmount` travels items-service template → `item_pool.go` → `loot_roll.go`
  (rarity-scaled) → `factory.go` → `components.ItemComponent` → `serializer/state_serializer.go`
  → `extracted_item.go`. No ECS system reads it.
- There is no client → server "drink" message. (`ActionUseItem = "use_item"` in
  `game-service/common/constants/game.go` and `ActionType.Use = "use"` in the client are dead
  constants nothing handles; this FS does not reuse them.)
- No stacking exists: `item_instances` has no quantity column, `max_stack_size` lives only on
  the `consumables` template, and the serializer hard-codes `Quantity = 1` on every loadout
  item. Each potion is its own instance.
- Extraction (`items-service ProcessItemsExtracted` → `storeExtractedPlayerItems`) upserts the
  extracted items and the loadout and deletes nothing, so a potion that merely vanished from its
  slot would keep its `item_instances` row: still in the stash, still sellable. Persistence is
  therefore in scope.

## Requirements

### A. Drinking (game-service)

1. **A health potion** is an item of type consumable whose `HealingAmount` is above 0. A
   consumable with only `ManaAmount` (a mana potion) is not one: never drunk by this feature,
   never counted. The client counts by the same rule (R23).
2. **A new inbound WebSocket action `drink_potion`, with no payload fields of its own**
   *(charter default: an intent-only message keeps the slot rule on the server, the one place
   it can be trusted; a general `use_consumable` was rejected as premature until mana potions
   are scoped)*. The client's `SocketManager` stamps `player_id` onto every send as usual; the
   server ignores it. **Who drinks comes from the connection's player record**
   (`GetPlayerFromConn`), routed on the message hub's loop beside `forfeit_run` (FS-9K8EZ), not
   from the payload.
3. **Escape runs only** *(charter default: the HUD and the key are a run's; the hub is a safe
   zone with no damage, and field worlds have their own death/respawn rules that this v1 does not
   reason about)*. A `drink_potion` from a player whose record names the hub, a field world, or
   no world is a silent no-op.
4. **The drink is an intent applied on the run's tick.** The hub hands the run a drink request
   for the member; the run queues it and applies it at the start of the next tick, as other
   client actions are (`queueIntent` / `applyIntents`), so it never races the systems. All
   checks (R5–R7) are made when it is applied, against the world as it is then.
5. **Which potion:** the lowest consumable slot holding a health potion, in the order
   Consumable1 → Consumable2 → Consumable3 *(charter default: the player controls order by how
   they equip; "smallest heal first" was rejected in scoping because one key could then never
   force a Greater potion in an emergency)*. Empty slots and slots holding a non-health
   consumable are skipped.
6. **Refusals are a silent server no-op**: nothing changes, the potion is kept, the cooldown is
   not started, and no reply or error message is sent (debug log only) *(charter default: every
   refusal is one the HUD already explains, by a full Health bar, a resolved card or a count of
   0, so a notice would only add noise)*. The drink is refused when:
   - the delver is not in play: dead, escaped or left behind (`systems.InPlay` false, FS-77AB6
     R17), which includes a delver whose run has resolved;
   - the delver is at full health (`CurrentHealth >= MaxHealth`);
   - the delver's drink cooldown is running (R9);
   - no consumable slot holds a health potion.
7. **A drink that is allowed:** `CurrentHealth` becomes `min(MaxHealth, CurrentHealth +
   HealingAmount)` using the potion's own `HealingAmount` (already rarity-scaled at its roll).
   A heal that overshoots is capped; the remainder is lost (no partial potion is kept).
8. **The potion is used up in the same application:** its item entity is removed from the
   world and its slot on the delver's `EquipmentComponent` is emptied. Health and the emptied
   slot reach the client through the normal state broadcast (the serializer already sends
   `current_player.equipment.consumable_1..3`); no new outbound message.
9. **Cooldown: 1.0 s, shared across all three slots, per delver, server-enforced, measured in
   simulation time** (ticks), started by an allowed drink only *(charter default: long enough
   that three potions cannot be chugged in one frame, short enough not to feel like a lockout;
   no HUD indicator in v1 to keep v1 small)*. Two drinks applied in the same tick: the first is
   judged, the second meets the cooldown.
10. **A consumed item is recorded on the delver.** When the drunk potion carries an
    `InstanceID` (it came from the stored loadout and has an `item_instances` row), that id is
    added to the delver's record of consumed items for this run. A potion with no `InstanceID`
    (looted in this run) is drunk the same way but records nothing: it has no row to delete.
11. **The record lives with the delver's body**, so it survives everything the body survives:
    a floor change (`persistentEntityIDs` keeps player entities), death, escape, leaving the
    barrow early after dying (FS-QPDKN: the body stays for settlement).
12. **ECS shape:** the cooldown and the consumed record are plain data on the delver (a
    component); the decision (R5–R9) and the cooldown countdown are system/session behaviour,
    tested through the run. No component grows methods beyond `Type()`.

### B. Consumed items leave the stash (game-service settlement, proto, items-service)

13. **Proto:** `PlayerItems` in `common/api/proto/events/game.proto` gains `repeated string
    consumed_item_ids = 5;` (canonical UUID strings) *(charter default: an additive proto3 field
    is backward compatible with events already in the outbox, which read as "nothing
    consumed")*. `game.pb.go` is regenerated from the `.proto` (`make gen` in `common/`), never
    hand-edited.
14. **The run's end carries them.** `getRawMatchState` reads each delver's consumed record onto
    their `RawPlayerState`; `rankPlayers` carries it onto `RankedPlayerState` (it already copies
    each settled field by hand, so a forgotten copy silently drops the ids); `formatMatchData`
    writes it to `PlayerItems.consumed_item_ids`. Order is not significant; ids are unique.
15. **The death path is not changed** *(charter default: consumed ids ride whatever per-player
    extraction entry the run already sends)*. Verified at promotion: a dead delver's body stays
    in the world until the run ends and `getRawMatchState` builds an entry for every player body,
    dead or escaped, so a dead delver's consumed ids are carried exactly like a survivor's. No
    gap for death. (See Edge States for the separate, pre-existing removed-body gap.)
16. **Field visits carry none.** `PublishFieldVisit` sends no consumed ids (nothing can be drunk
    in a field, R3); its event shape is otherwise unchanged.
17. **items-service deletes consumed items in the extraction transaction.** In
    `storeExtractedPlayerItems`, for each `PlayerItems`, the consumed ids are deleted with
    `DELETE FROM item_instances WHERE id = ANY($ids) AND owner_member_id = $member` inside the
    existing transaction opened by the FS-BVM9H inbox mark *(charter default: the inbox already
    dedups the event and the transaction already makes extraction all-or-nothing, so the delete
    inherits both for free)*. The query lives in the repository layer (a `tx`-taking method), the
    call in the service.
18. **The delete is the member's last write**, after the item upsert and after the loadout
    upsert. The loadout's slot columns are `REFERENCES item_instances(id) ON DELETE SET NULL`, so
    deleting last can never trip a foreign key and clears any slot still pointing at the consumed
    instance.
19. **Applied when `loadout_unknown` is set too**: the items are upserted, the consumed ids are
    deleted, the stored loadout is left as it is (its now-dangling slot is nulled by the FK). The
    early return for an unknown loadout must not skip the delete.
20. **Idempotent and owner-scoped.** An id that no longer exists, or belongs to another member,
    matches nothing and is not an error. An empty list issues no query. A redelivered event is
    already turned away by the inbox (FS-BVM9H).
21. **A consumed id that is not a UUID fails the event** as a malformed event, the same way a
    malformed member id or instance id does today (`ErrUUIDCouldNotBeParsed`), so the producer
    bug surfaces instead of half-applying.
22. **No schema change** *(charter default)*. No migration; `item_instances` and
    `player_loadouts` are used as they are.

### C. The potion cell and the key (game-client)

23. **The count** is the number of health potions (R1) in the current player's
    `equipment.consumable_1..3` from the latest state: 0 to 3. It updates live with every state;
    a drunk potion's emptied slot lowers it, an in-run equip raises it. Teammates' potions are
    never shown.
24. **The potion cell** sits beside the existing `ResourceHud` bars at the bottom left: the
    `potion_health` icon (`itemIcons.ts`, the same art the gear overlay uses), the count, and the
    key label `[1]` signalling "this key drinks". It is shown exactly when the Health / resource
    panel is (in the delve: up from the first state, down once resolved) and never overlaps the
    ability card or the leave button. Neutral HUD register, per `game-client/docs/design-guideline.md`.
    *(Amended 2026-11-06, user: "when glancing my party i can see a tiny health and mana version of me in comparison so it needs to be spaced out". The bars moved to the top left
    (FS-8AY7S R20), so the cell stands right of them, top-aligned with them, at x 196, y 84. Was:
    beside the bars at the bottom left, bottom-aligned with them.)*
25. **At 0 the cell stays, dimmed, showing "0"** *(charter default: a stable layout, and the key
    stays learnable even with no potion equipped)*. It is not hidden.
26. **A named action `drinkPotion` mapped to key ONE in one place** *(charter default:
    keybind-ready; a future rebinding layer changes the one mapping and nothing else)*. The HUD's
    `[1]` label and the controls panel's "1" are read from that mapping, never typed again.
27. **Pressing the key sends `drink_potion` once per press**, with an empty payload, while the
    player is in the delve. The client may skip the send when the count is 0 or the player is
    resolved (the server would refuse it anyway); it never predicts the heal or the slot. Holding
    the key does not repeat.
28. **The key does nothing while the run's ESC menu (or its confirm) is open** (FS-9K8EZ R5: the
    menu owns the keyboard; there ONE picks a row). The menu polls ONE with `JustDown` every
    frame, so the drink must be an event binding (`keydown-ONE`) gated on `this.menu`, like E/F/
    I/Q/H, not a second `JustDown` poll of the same key (one poll would steal the other's press).
29. **The controls panel (H) lists "1 — Drink potion"**.
30. **Feedback is the Health bar.** The client has no floating heal or combat text to reuse
    (checked at promotion), so per the charter there is none: no new art, sound, animation or
    notice. Refusals show nothing *(charter default)*.
31. **BarrowspireScene only** *(charter default)*. The hub scene and `FieldScene` get no potion
    cell and do not bind the key.

## User Stories

1. As a delver, I want to press 1 to drink a health potion, so that I can recover mid-fight
   without opening my gear.
2. As a delver, I want the drink to heal me at once, so that it can save me from the next hit.
3. As a delver, I want the heal to stop at my maximum health, so that I understand a potion
   cannot over-heal me.
4. As a delver at full health, I want pressing 1 to do nothing and keep my potion, so that a
   stray key press does not waste it.
5. As a dead or escaped delver, I want key 1 to do nothing, so that I cannot spend potions from
   beyond the run.
6. As a delver, I want a short cooldown between drinks, so that the game stays a fight and not
   a one-frame triple chug.
7. As a delver who mashes 1, I want only the first press inside the cooldown to count, so that I
   do not lose all three potions to one panic.
8. As a delver, I want key 1 to drink from my first potion slot first, so that I control which
   potion goes next by how I equip.
9. As a delver carrying a mana potion in slot 1 and a health potion in slot 2, I want key 1 to
   skip the mana potion, so that it always heals.
10. As a delver, I want to see how many health potions I carry next to my Health bar, so that I
    know how much healing I have left.
11. As a delver, I want the potion cell to show the key that drinks, so that I learn the key
    without opening the controls panel.
12. As a delver with no health potion, I want the cell to stay, dimmed at 0, so that the HUD
    does not jump around and I remember the key exists.
13. As a delver who drinks, I want the count to drop with the next state, so that the HUD stays
    honest.
14. As a delver who equips a potion I looted in the run, I want the count to rise and key 1 to
    drink it, so that found potions are useful at once.
15. As a delver with the ESC menu open, I want key 1 to pick the menu row and not drink, so that
    I never drink by accident while choosing to fall.
16. As a new player, I want the controls panel to list "1 — Drink potion", so that I can find
    the key.
17. As a delver, I want a potion I drank to be gone from my stash after the run, so that drinking
    costs me something.
18. As a delver who dies after drinking, I want the drunk potion gone too, so that dying is
    never a way to keep potions.
19. As a delver who drinks on floor 1 and extracts from floor 3, I want the potion still recorded
    as consumed, so that floors never resurrect it.
20. As a marketplace buyer, I want never to see a potion that was already drunk listed for sale,
    so that I am not sold an item that no longer exists.
21. As the economy owner, I want drunk potions deleted in the same transaction as the rest of the
    extraction, so that a partial failure never leaves a potion both consumed and kept.
22. As the economy owner, I want a redelivered extraction event to delete nothing twice and fail
    nothing, so that retries are safe.
23. As the economy owner, I want consumed items deleted even when the run never read the stored
    loadout, so that an unknown loadout is never a duplication hole.
24. As the economy owner, I want the delete scoped to the member who drank, so that a bad id can
    never remove another player's item.
25. As a game-service developer, I want the drinker taken from the connection rather than the
    payload, so that nobody can drink another delver's potion.
26. As a game-service developer, I want the drink applied on the tick, so that it never races the
    systems mid-update.
27. As a client developer, I want the drink key defined once as a named action, so that a later
    rebinding feature changes one mapping.
28. As a player in the hub or a field, I want key 1 to do nothing and no potion cell to show, so
    that runs alone have potions in v1.
29. As a teammate, I do not want to see my party's potion counts, so that the HUD stays mine.
30. As an operator, I want an older extraction event without consumed ids to apply exactly as
    before, so that the rollout needs no drain.

## Acceptance Criteria

### Drinking (game-service)
- [ ] `drink_potion` from a delver in play in a run, below max health, off cooldown, with a
      health potion in Consumable1, heals them by its `HealingAmount` on the next tick, removes
      the item entity and empties Consumable1.
- [ ] A heal that would pass `MaxHealth` stops at `MaxHealth`.
- [ ] With Consumable1 empty or a mana potion and health potions in 2 and 3, slot 2 is drunk.
- [ ] Each refusal leaves health, slots, item entities, cooldown and consumed record untouched
      and sends no message: full health; dead; escaped; left behind; on cooldown; no health
      potion equipped; world is the hub; world is a field; no world.
- [ ] Two `drink_potion` in the same tick drink one potion; a third 1.0 s of simulation time
      after the first is allowed (table test: 0.99 s refused, 1.0 s allowed).
- [ ] The drinker is the connection's player; a `player_id` in the payload naming someone else
      changes nothing about who drinks.
- [ ] Drinking a stored-loadout potion records its instance id on the delver; drinking a potion
      looted this run records nothing.
- [ ] The consumed record survives a floor change.
- [ ] `go test ./...` and lint pass in game-service.

### Consumed items leave the stash
- [ ] `PlayerItems.consumed_item_ids = 5` exists in `game.proto`; `game.pb.go` is regenerated,
      not hand-edited, and both game-service and items-service build against it.
- [ ] A run in which a delver drank two stored potions publishes an `items.extracted` whose
      `PlayerItems` for that member lists both ids; for a delver who died after drinking, too.
- [ ] A field visit's `items.extracted` carries no consumed ids.
- [ ] items-service, given an event with consumed ids, deletes exactly those instances owned by
      that member, in the extraction transaction, after the item and loadout upserts.
- [ ] With `loadout_unknown` set, the consumed instances are still deleted and the stored
      loadout's slot that pointed at one reads empty afterwards.
- [ ] An id already deleted, or owned by another member, deletes nothing and does not fail the
      event; an empty list issues no delete.
- [ ] A redelivered event deletes nothing and returns `ErrAlreadyProcessed` (FS-BVM9H).
- [ ] A failure later in the transaction rolls the delete back with everything else.
- [ ] A consumed id that is not a UUID fails the event as malformed.
- [ ] An event without the field (older producer) applies exactly as before.
- [ ] `go test ./...` and lint pass in items-service.

### The potion cell and the key (game-client)
- [ ] In a run, a potion cell (icon, count, `[1]`) sits beside the Health / resource bars,
      shown and taken down with them.
- [ ] The count equals the health potions in `current_player.equipment.consumable_1..3`
      (0–3), mana potions excluded, updated on every state.
- [ ] At 0 the cell is dimmed and reads 0.
- [ ] Pressing 1 in play sends one `drink_potion` with an empty payload; holding 1 sends one.
- [ ] With the ESC menu or its confirm open, 1 picks the row and sends no `drink_potion`.
- [ ] The controls panel lists "1 — Drink potion"; the HUD label and the panel row both read
      the key from the single `drinkPotion` mapping.
- [ ] The hub and field scenes show no potion cell and send nothing on 1.
- [ ] Client tests, typecheck and lint pass.

## Edge States

- **Empty:** no consumable equipped, or only mana potions → count 0, cell dimmed, key sends
  nothing (or sends and is refused silently).
- **Full health:** refused, potion kept. The delver sees a full Health bar and an unchanged
  count.
- **Concurrent presses:** queued intents apply in arrival order on one goroutine; the cooldown
  makes the second and later inside 1.0 s no-ops. Two delvers drinking on the same tick are
  independent.
- **Drink and lethal hit on the same tick:** the intent applies before combat (`applyIntents`
  runs first), so a drink can save a delver from a hit landing that tick; a delver already at 0
  health and eliminated on an earlier tick is not in play and cannot drink.
- **Disconnected mid-cooldown, reconnected (grace hold):** the body and its component kept the
  cooldown and the record; nothing resets.
- **Body removed before the run's end (pre-existing gap, not fixed here):** a member whose body
  is taken out of the run before its end snapshot (`removePlayerLocked`, e.g. the disconnect
  cleanup path in `gameserver/handler.go` for a member not held for settlement) gets no
  `PlayerItems` entry at all, so their consumed ids are lost with it and the drunk potion keeps
  its row in the untouched stored loadout. Resolved delvers are kept for settlement
  (FS-QPDKN R18–R22) and are not affected; only an in-play member whose body is removed is.
  Recorded here per the charter; fixing settlement for removed bodies is its own work.
- **Death:** handled; the body stays and is settled with the run (R15). Note, separately, that
  the extraction event carries no escape/death flag and items-service stores what a dead delver
  wore exactly as for a survivor; whether "death loses everything" (FS-4R9M9) is enforced
  anywhere is outside this FS.
- **Floor change:** player entities and their worn items persist; the consumed record rides the
  body (R11). A drunk potion's entity is already removed, so it is not "kept" onto the new floor.
- **Run resolved / shutting down:** a world already shut down applies no intents; a resolved
  delver is not in play. Either way a late drink is a no-op.
- **Extraction failure / retry:** the delete is inside the inbox transaction; a failed attempt
  rolls back with the loot and is retried whole; a duplicate is turned away by the inbox.
- **Unknown loadout:** consumed ids deleted all the same; the stored loadout is otherwise
  untouched (R19).
- **Fenced (listed) items — assumption:** no `listing_id` check is made on drink. Assumed: an
  item listed or frozen on the marketplace cannot be in a run loadout, so a drinkable potion is
  never fenced. If that assumption is ever broken, R17's owner-scoped delete would still remove
  a listed instance; the listing fence (`item_instances.listing_id`) would need a check here.
- **Teammates:** never shown, never drinkable by another member (identity from the connection).
- **Unauthorized:** a connection with no player record, or a player in another world, is a
  silent no-op.
- **Hub / field:** no cell, no binding, server no-op (R3, R31).
- **A potion with both healing and mana:** no template exists today; by R1 it counts and drinks
  as a health potion, and its mana part stays unapplied (FS-8AY7S keeps `ManaAmount` unapplied).

## WebSocket message surface

No HTTP endpoint changes; the gateway and `openapi.yaml` are untouched.

| Direction | Action | Payload | Reply |
|---|---|---|---|
| client → server | `drink_potion` | none of its own (`player_id` auto-stamped by `SocketManager`, ignored) | none; the effect arrives in the next state broadcast (health, `equipment.consumable_N`) |

Event contract (RabbitMQ, `items.extracted`): `PlayerItems.consumed_item_ids` (`repeated
string`, field 5), canonical UUIDs of consumed item instances, empty when none.

## Out of Scope

- Mana potions / restoring a class resource (`ManaAmount` stays unapplied, as in FS-8AY7S).
- Real stacking: quantity on instances, `max_stack_size`.
- A keybind settings UI or any rebinding (only the single named mapping is built).
- Potion keys 2 and 3, a per-slot quick bar, choosing which potion to drink.
- Buffs (`buff_duration`), heal-over-time.
- A cooldown indicator on the HUD (radial sweep or otherwise).
- Drink animation, sound, new art, floating heal text, refusal notices.
- Drinking in the hub or in field worlds; field-world settlement changes.
- Fixing the pre-existing removed-body settlement gap (Edge States) or enforcing "death loses
  everything".
- The matchmaker / `match_queue` (user-owned), the marketplace, the api-gateway and its
  `openapi.yaml`.
- Any `SPECIFICATION.md` / `CONTEXT.md` edit (the thin lines and the *Consumed item* term exist).

## Change: The party death flow and the spectate switcher → FS-QPDKN

## Change: Ability bar → FS-Q18Q3

## Change: Potion sizes
Status: work-order
Date: 2026-11-29

> Item P9G8R of the 2026-11-29 slow-crawl-rewards charter, promoted `--from-thread` from the
> section's scoping notes and the charter's P9G8R defaults. **(owner)** marks Kranti's locked
> words; **(charter default)** what the charter settled, with its reason; **(v1 pick)** a gap
> neither settled, decided the smaller way. Where and how often a potion drops is
> [FS-KX24C](KX24C-scarce-plunder.md)'s; what the merchant stocks is FS-9JV5K §Change: Pouch and
> potion sizes at the merchant. This change owns the four sizes, their names, the heal percent on
> templates and the drink. Vocabulary: **Potion size** (`game-service/CONTEXT.md`,
> `game-client/CONTEXT.md`, already written at scoping).

**Why.** A potion heals a flat amount (Lesser 10, rolled about 8–14; Greater 25, about 20–35),
scaled by rarity. Max HP runs from 115 (a level 1 mage) to 613 (a level 20 warrior, naked), so a
potion heals about 2–9 % and goes stale as the delver levels. Kranti: "strip the rarity from the
potions and make it so that there's just different potion types that heal you more ... the lowest
tier potion should heal like maybe 10%, and then like maybe 30, 50, 70 ... no fabled tier".

### Requirements

#### items-service (schema and data)

S1. **The template gains a heal percent:** migration `000034_potion_sizes` adds
    `consumables.heal_percent INT NOT NULL DEFAULT 0 CHECK (heal_percent BETWEEN 0 AND 100)`
    (charter Bounds: the one schema change this change may make). Item instances gain nothing: an
    instance's heal percent is always its template's.
S2. **Four potion sizes (owner: 10 / 30 / 50 / 70 %), named (charter default — reason: the names
    the welcome letter, the merchant and every stash already use stay valid):**

    | Size | Template name | heal_percent | max_stack_size | Template |
    |---|---|---|---|---|
    | Lesser | Lesser Heal Potion | 10 | 20 | existing (seed-dev), keeps id and name |
    | Greater | Greater Heal Potion | 30 | 10 | existing (seed-dev), keeps id and name |
    | Superior | Superior Heal Potion | 50 | 5 | new, fixed ids |
    | Grand | Grand Heal Potion | 70 | 3 | new, fixed ids |

    Stack sizes are the charter default (reason: rarer sizes hold fewer). They are template data
    only; stacking itself stays out of scope (the parent FS's Out of Scope stands). All four are
    Normal rarity, `required_level` 1, `min_item_level` 1 (charter default: no level
    requirement).
S3. **The migration, idempotent by name, on any database:** sets `heal_percent` and
    `max_stack_size` on the Lesser and Greater templates' consumable rows where they exist;
    inserts the Superior and Grand consumable and template rows with fixed ids
    (`9a000000-…-000000000003/4`, `aa900000-…-000000000003/4`) as 000032 and 000033 did, Normal
    rarity by its fixed id, a barrow-voice description each, `icon_url`
    `/icons/consumable/<slug>.png` (unused by the client's resolver).
S4. **One heal number per potion (v1 pick — reason: the old flat value would otherwise linger as a
    second, wrong heal on every surface that prints it):** on the four templates and on every
    existing instance of them, `healing_amount` is set equal to the size's percent (10 / 30 / 50 /
    70). From here on `healing_amount > 0` only marks "this heals" for the code that already asks
    (the client's potion count and icon, `getItemType`, the merchant's smallest-potion pick); no
    code reads it as an amount of health for a health potion.
S5. **Existing potions become their size (owner, migration lean confirmed):** every
    `item_instances` row of the Lesser or Greater template, in bags, stashes, loadouts or listed,
    is set to Normal rarity, its template's name, `item_level` 1 and `required_level` 1. A Lesser
    potion is now the 10 % size, a Greater the 30 %. Nothing is deleted or re-ided, so loadouts,
    listings and grants keep pointing at the same rows.
S6. **The down migration** removes the Superior and Grand templates and their instances (as
    000032's down does, marked destructive), then drops the column. The instance rarity, name and
    heal rewrites of S4–S5 are not undone (logged in the down's header).
S7. **The template read carries it:** `ItemTemplate` in `common/api/proto/items/items.proto` gains
    `int32 heal_percent = 24;` (additive proto3; an older reader sees nothing). The repository's
    template queries select `c.heal_percent`; the handler maps it. `make gen` regenerates the Go,
    never hand-edited. The HTTP contract (`openapi.yaml`, the gateway, the generated client) is
    untouched (charter Bounds): the gateway's template and instance shapes gain no field.
S8. **Seeds follow:** `seed-dev.sh` creates Lesser and Greater with healing 10 / 30 and stack 20 /
    10, then sets their `heal_percent` by SQL after create (as it already sets `min_item_level`),
    since its create endpoint takes no heal percent (S7); its hand-authored potion instances are
    Normal, item level 1, healing equal to the percent. `seed-endgame-mercenary.sh`'s three
    Greater potions are inserted at Normal with healing 30, apart from its Runed gear. The
    Superior and Grand templates come from the migration, so neither script counts them (as the
    antidote and the draught are left out).

#### game-service (the roll and the drink)

S9. **The catalogue carries the percent:** the item pool reads `heal_percent` onto the template's
    `ItemConfig.HealPercent`, and the factory onto `ItemComponent.HealPercent`. A stored loadout
    potion takes its `HealPercent` from the session's catalogue by its template id (the instance
    has none of its own, S1); a template the catalogue lacks gives 0.
S10. **A health potion is a consumable whose `HealPercent` is above 0** (replaces R1's
    `HealingAmount > 0` on the server). The antidote and the Restoring Draught have 0 and stay out.
S11. **The heal (owner: a share of the drinker's own max HP; charter default: exact, no roll
    spread):** an allowed drink heals `round(MaxHealth × HealPercent / 100)`, at least 1, where
    `MaxHealth` is the delver's Health max at the moment the drink is applied (gear and passives
    included), then capped at `MaxHealth` as R7 caps it. Halves round up (v1 pick — reason: the
    plain `math.Round`; 10 % of 115 heals 12). Everything else about the drink is R2–R12 unchanged:
    the key, slots 1 → 3, the 1.0 s cooldown, silent refusals, the consumed record.
S12. **No rarity on a potion (owner):** a roll that yields a health potion gives it at Normal, its
    template's name, base stats unscaled (no spread, no multiplier), item level 1, required level
    1, no affixes. A Fabled hit or a rarity step (`RaritySteps`) never lifts a potion; a Fabled hit
    on a consumable drop still becomes a unique as today (FS-M8CSE §G R31).
S13. **Rarer as they grow (owner: the size draw reuses the rarity weights):** whenever a roll
    yields a health potion, its size is drawn from the catalogue's health potion templates ordered
    by heal percent, ascending, weighted by the session's rarity rows' base `drop_rate_multiplier`
    in ladder order (Normal, Uncommon, Rare, Runed: today 1.00 · 0.40 · 0.15 · 0.05, so about
    62.5 / 25 / 9.4 / 3.1 %), with no item-level, floor, elite, demon or Blessing factor. A pool of
    k potions takes the first k weights; none yields no potion. The weights are read, not copied,
    so a rarity re-tune moves both. It is one pure pick (injected rand) that FS-KX24C's potion roll
    calls; until KX24C lands, today's consumable pick (the item-type split) uses it in place of its
    uniform pick. How often a potion drops is not changed here.
S14. **The wire is unchanged:** no WebSocket message or field is added. `ItemState` keeps sending
    `healing_amount` (now equal to the percent, S4) and `rarity` (Normal). The heal is decided by
    the server alone.

#### game-client (names, look and words)

S15. **One potion size table** in the client (`potionSize(item)`): an item whose name is one of the
    four template names (S2) is that size, with its percent and its look; any other item is no
    size. The size is read from the name because neither wire carries the template or the percent
    (S7, S14), the same way the antidote and the draught are known (FS-9JV5K R25). The table's
    percents mirror the templates' and are display only.
S16. **Shown by size, never by rarity (charter default: shown as Normal, rarity glow off):** a
    sized potion is drawn and named as Normal everywhere, with no rarity label, tint or FS-QE2QW
    emphasis, whatever `rarity` an item on the wire still carries.
S17. **The heal line reads the size:** wherever an item's heal is printed (the one-line summary,
    the stat list, the marketplace detail, the relic picker, chat item links), a sized potion reads
    **"Heals 30% of max health"** (the summary: **"Heals 30%"**); `healing_amount` is never
    printed for it. An item that heals but is no size keeps today's lines.
S18. **One potion icon, tinted and scaled per size (charter default — reason: Bounds allow tint
    and scale of existing art, no new bake):** the `potion_health` icon drawn with a per-size tint
    (multiplied, alpha kept) and scale, from one look file under `src/render/art/` beside
    `itemIcons.ts`, so a look swaps without touching logic. As built (stage-6 reconcile,
    2026-11-30): the look file is `src/render/art/potionLooks.ts` (`POTION_LOOKS`, the scales and
    the draw), and the three tints are art values, not palette colours, held as `POTION_TINT` in
    `src/utils/theme.ts` (read by the look file); `docs/design-guideline.md` carries the
    one-icon-by-size rule. Starting values, tunable there:
    Lesser untinted at 0.80 · Greater `#ffb0a8` at 0.88 · Superior `#e0a0ff` at 0.95 · Grand
    `#ffd870` at 1.00. Every surface that draws an item's icon applies it: the canvas (bag,
    containers, gear overlay, wares) and the DOM (`ItemIcon`: stash, marketplace, mailbox). The
    icon resolver's choice (`potion_health`) is unchanged.
S19. **The ability bar's potion square is unchanged (v1 pick):** its plain icon, count (0–3, still
    `healing_amount > 0`, now equal to S10 for every real potion) and copy stay as FS-Q18Q3 left
    them; it does not show which size key 1 drinks next.

### User Stories

1. As a delver, I want a potion to heal a share of my own max health, so that it stays useful as I
   level.
2. As a level 20 warrior, I want the same Lesser potion to heal me as much of my bar as it heals a
   level 1 mage, so that no class or level is short-changed.
3. As a delver, I want four sizes that heal 10, 30, 50 and 70 %, so that I know at once what a
   potion is worth.
4. As a delver, I want the bigger sizes to be rarer, so that a Grand potion feels like a find.
5. As a delver, I want potions named by size, not rarity, so that "Uncommon Lesser Heal Potion" is
   never a thing I have to read.
6. As a delver, I want each size to look different in my bag, so that I can tell them apart without
   a tooltip.
7. As a delver, I want a potion's tooltip to say "Heals 30% of max health", so that I can plan
   around it.
8. As a delver, I want key 1, the slot order and the cooldown to stay as they are, so that nothing
   I learned changes.
9. As a delver, I want a heal to stop at my max, so that a Grand potion on a scratch is my own
   waste, as today.
10. As a delver with gear that raises my max health, I want the potion to heal a share of that
    max, so that my gear counts.
11. As a returning player, I want my old Lesser and Greater potions to become the 10 % and 30 %
    sizes, so that nothing I own is lost.
12. As a returning player with a "Runed" Greater potion, I want it shown as a plain Greater potion,
    so that the stash reads by size.
13. As a returning player, I want my loadout and listings to keep pointing at the same potions, so
    that the change breaks nothing I set up.
14. As a new player, I want the welcome letter's three Lesser potions to be the 10 % size, so that
    the gift still works.
15. As a marketplace buyer, I want a listed potion to show its size and heal, so that I know what I
    am bidding on.
16. As a chat reader, I want a linked potion to show its size's heal line, so that a link reads
    like the item.
17. As the economy owner, I want the size drawn by fixed weights with no Blessing or elite lift, so
    that big potions stay scarce.
18. As the economy owner, I want no Fabled or Runed potion to exist, so that rarity means gear only.
19. As a game-service developer, I want the heal percent on the template, so that tuning a size is
    one row.
20. As a game-service developer, I want the size draw in one function, so that FS-KX24C's potion
    roll calls it rather than copying the weights.
21. As an operator, I want the migration to run on any items database, seeded or not, so that dev,
    KinD and GKE all end up the same.
22. As an operator, I want the proto change additive, so that services roll out without a lockstep.
23. As a client developer, I want the size looks in one art file, so that a look swaps without
    touching logic.
24. As a client developer, I want one size table, so that every surface names and draws a size the
    same way.

### Acceptance Criteria

#### items-service
- [ ] Migration 000034 adds `consumables.heal_percent` (default 0, 0..100); on a database with the
      seed-dev catalogue it sets Lesser 10 % / stack 20 and Greater 30 % / stack 10, and on any
      database inserts Superior (50 %, stack 5) and Grand (70 %, stack 3) at Normal, required level
      1, min item level 1, with the fixed ids. A migration test pins the rows, as 000032's does.
- [ ] Running the up on an already-migrated database changes nothing further (idempotent by name
      and id).
- [ ] After the up, every Lesser and Greater instance is Normal, named by its template, item level
      1, required level 1, `healing_amount` equal to its percent; templates' `healing_amount` are
      10 / 30 / 50 / 70.
- [ ] The down removes Superior and Grand (instances first) and drops the column.
- [ ] `ListItemTemplates` returns `heal_percent` for each consumable; 0 for the antidote and the
      draught. `items.pb.go` regenerated by `make gen`, not hand-edited.
- [ ] `openapi.yaml` and `game-client/src/api/generated/` are unchanged.
- [ ] seed-dev.sh on a fresh database ends with Lesser and Greater at 10 / 30 %; both seed scripts'
      potion instances are Normal; their template counts pass.
- [ ] `make test` passes in items-service.

#### game-service
- [ ] Table test of the heal: a 115-max mage drinking Lesser at 50 HP heals 12 (to 62); a 613-max
      warrior drinking Grand at 100 heals 429; Superior at 400/613 caps at 613; Lesser on max 4 at 1
      heals 1 (0.4 rounds to 0, at least 1).
- [ ] A stored loadout Greater potion (instance row, template id known to the catalogue) heals
      30 % and is recorded consumed as before; a loadout potion whose template the catalogue lacks
      is not a health potion and is refused silently.
- [ ] A consumable with `HealPercent` 0 (antidote, draught, or `healing_amount > 0` alone) is not
      drunk by key 1 and is skipped for the next slot.
- [ ] A roll yielding a health potion gives Normal, base name, `healing_amount` equal to the
      percent, item level 1, required level 1, no affixes, even with `RaritySteps` > 0 or from an
      elite or demon source.
- [ ] The size pick over a seeded rand gives the 10 / 30 / 50 / 70 % sizes in the proportion
      1.00 / 0.40 / 0.15 / 0.05 within tolerance; a two-potion pool draws 1.00 / 0.40; with no
      health potion template it yields none.
- [ ] Today's consumable drop calls the size draw; the antidote and the draught still never drop.
- [ ] The key, slot order, cooldown and refusals pass the parent FS's existing tests unchanged.
- [ ] `make test` (lint and check included) passes in game-service.

#### game-client
- [ ] `potionSize` maps the four names to Lesser 10 / Greater 30 / Superior 50 / Grand 70 and any
      other item to none.
- [ ] A sized potion with `rarity: "rare"` on the wire shows no rarity label or emphasis.
- [ ] The summary reads "Heals 30%" and the stat list "Heals 30% of max health" for a Greater
      potion in the item view, the marketplace detail, the relic picker and a chat link; an
      unsized healer keeps "+N HP" / "Healing N".
- [ ] The bag, containers, gear overlay, wares and the DOM `ItemIcon` draw each size with its tint
      and scale from the one look file; a non-potion icon is drawn as before.
- [ ] The ability bar's potion square is unchanged.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` pass.

### Edge States

- **Over-heal:** capped at max; the excess is lost, as R7.
- **Max health 0 or 1:** at least 1 is healed; a delver at max is refused, as today.
- **Gear swapped in the run before drinking:** the share is of the max at the moment the drink
  applies.
- **Template missing from the catalogue** (a catalogue fetch that left it out, or a stale loadout
  instance): `HealPercent` 0, so it is not a health potion on the server. The client still counts
  it (`healing_amount > 0`) and the press is refused silently. Logged at warn when the loadout is
  hydrated.
- **Rollout order:** items-service (migration and proto) before game-service. A new game-service
  against an old items-service reads `heal_percent` 0 for every template and no potion is
  drinkable; an old game-service against the new items-service heals the flat `healing_amount`,
  which is now 10 / 30 HP. Both are transient; the deploy order avoids the first.
- **An instance of an unknown consumable template that heals** (none exist today): not a size on
  the client, not drinkable on the server.
- **A potion listed on the marketplace during the migration:** rewritten in place like any other
  instance (S5); the listing reads the instance live, so it shows the size. `listing_id` is not
  touched.
- **A potion in an in-flight run's loadout at deploy:** runs are in memory and end with the
  game-service restart; extraction writes back to the same rows.
- **A name typed differently** (an admin-created template): it is no size on the client and has
  `heal_percent` 0 unless set by SQL; it is neither drawn nor drunk as a size.
- **Fields:** potions are never drunk in a field (R3); a field roll that yields one uses the same
  size draw (fields derive from the run tables, FS-X2F2H).

### Out of Scope

- Where and how often potions drop, the potion roll's chances, the party bonus (FS-KX24C).
- What the merchant stocks and charges (FS-9JV5K §Change: Pouch and potion sizes at the merchant).
  Until it lands the merchant still sells the smallest potion, Lesser.
- Real stacking (quantity on instances); `max_stack_size` stays data only.
- A heal percent on the HTTP contract, or on item instances; retiring `healing_amount` as the
  "heals" marker.
- New potion art or a bake; mana potions; the ability bar square showing the next size.
- The drink key, slot order, cooldown and refusals (unchanged).
- Any `SPECIFICATION.md` or `CONTEXT.md` edit (the lines and the *Potion size* term stand).

## Change: Destroy a bag item → FS-DQ0VV
