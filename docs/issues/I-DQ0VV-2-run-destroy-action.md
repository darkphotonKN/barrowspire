---
id: I-DQ0VV-2
status: done
implements: FS-DQ0VV
blocked_by: []
labels: [ready-for-agent]
title: "FS-DQ0VV slice 2: destroy_item in a run or a field world, struck off at settlement, \"Destroyed\" in the record (game-service)"
---
Implements FS-DQ0VV §E (Requirements 32–35), §F R36 (as amended 2026-12-02), §API surface (WebSocket rows, field-visit event), §Vocabulary

*(Amended 2026-12-02, owner: 「野外也一起做」, FS-DQ0VV R36. A field world destroys as a run does;
only the hub refuses `not_in_run`; the field visit's settlement carries the destroyed ids. The
title, the refusal bullet, the field-visit bullet and the acceptance rows below are corrected; the
"No proto, items-service or migration change" line still holds.)*

**Lane: agent (AFK), by the owner's charter Bounds (2026-12-02).** game-service plus the client's
message types and record mark. No proto, items-service or migration change: the ids ride the
existing `consumed_item_ids`.

## What to Build

- `common/constants/game.go`: `ActionDestroyItem = "destroy_item"`; add it to the metrics allowlist
  (`internal/components/metrics/prom.go`).
- `internal/gameserver/hub.go`: add it to `gameActions`, so it reaches the player's session as
  `use_item` does.
- `internal/types/messages.go` `ParsePayload`: `destroy_item` requires `item_entity_id`.
- `internal/game/session.go` `manageClientMessages`: parse, then `queueIntent(s.destroyItem)`.
- New `internal/game/destroy_item.go` (shape of `use_item.go`): refuse `not_in_run` when the world is
  the hub or the player is not `InPlay` (*amended 2026-12-02; was: "not a run (hub, field)"*);
  `item_not_found` when the entity is not in
  the player's bag (unknown, worn, already gone). Replies on the same action name, only to the
  actor: `{success: false, reason}` / `{success: true}`.
- The system step (beside `PotionSystem.UseItem` in `internal/systems/`): in **one intent**, when
  the item has an `InstanceID`, append it to the body's consumed record marked destroyed; remove
  the item entity; drop its id from the bag with a fresh slice. **The id must leave the bag in the
  same intent** (else items-service releases it before the fenced delete; FS-DQ0VV Facts).
- `internal/components/potion.go`: `ConsumedItem` gains the destroyed mark; `consumedItemIDsOf` is
  unchanged (destroyed ids are sent like drunk ones).
- Field visits *(amended 2026-12-02)*: `FieldVisit` gains `ConsumedItemIDs`, filled from the
  consumed record in `endVisitLocked` (`internal/game/field_visit.go`), and `PublishFieldVisit`
  (`internal/game/service.go`) sends it as the event's `consumed_item_ids`. items-service is
  unchanged: it deletes consumed ids whatever the world. Drunk potions are run-only, so only
  destroyed ids ride a visit.
- `internal/types/game.go`: `SettlementLostDestroyed = "destroyed"`; `settle_on_resolve.go` lists a
  destroyed entry under `lost` with that reason (a drunk one stays `consumed`).
- Tests per outcome that a destroyed checked-out instance id is in that player's
  `consumed_item_ids`: escape, death, death by choice, removal on disconnect, per-player settlement
  in a party, and the run's end sweep for an unsettled player. A find joins nothing.
- game-client: `src/assets/types/client.ts` gains `ActionType.DestroyItem`, the payload, the reply
  and `"destroyed"` in the lost reasons; `src/ui/settlement.ts` `LOST_MARK.destroyed = "Destroyed"`
  in the consumed tone (+ test).
- Fold § Vocabulary's *destroy* into `game-server/game-service/CONTEXT.md` ("Carried items").

Expected files: `game-server/game-service/common/constants/game.go`,
`internal/gameserver/hub.go`, `internal/types/messages.go`, `internal/game/session.go`, new
`internal/game/destroy_item.go` (+ test), `internal/systems/use_item.go` or a new
`internal/systems/destroy_item.go` (+ test), `internal/components/potion.go`,
`internal/game/settle_on_resolve.go` (+ test), `internal/types/game.go`,
`internal/components/metrics/prom.go`, `game-service/CONTEXT.md`;
`game-client/src/assets/types/client.ts`, `game-client/src/ui/settlement.ts` (+ test).
**Hotspot:** `session.go` and the settlement files.

## Acceptance Criteria

- [ ] `destroy_item` on a bag item in a run removes it from the next state's `inventory` and replies `{success: true}`; a stack goes whole.
- [ ] A checked-out item's instance id reaches items-service in that player's `consumed_item_ids` in every outcome listed above (tests per outcome); a find's does not exist and nothing is recorded.
- [ ] In the hub → `{success: false, reason: "not_in_run"}`, nothing changes; after the player escaped, fell or was left behind → `not_in_run`. *(Amended 2026-12-02; was: "In the hub or a field world".)*
- [ ] In a field world *(amended 2026-12-02)* `destroy_item` removes the item and replies `{success: true}`; a destroyed checked-out item's instance id is in the visit's `FieldVisit.ConsumedItemIDs` and the published event's `consumed_item_ids`; a field find joins nothing.
- [ ] An unknown, worn or already destroyed entity → `item_not_found`, nothing changes.
- [ ] The settlement record's `lost` lists a destroyed checked-out item with `reason: "destroyed"`; a drunk potion keeps `consumed`; the client marks it "Destroyed".
- [ ] `make test` (lint and check included) in game-service, `npm test` and `npx tsc --noEmit` in game-client pass.

## Blocked By

None

## Spec Reference

FS-DQ0VV §E R32–R35, §F R36, §API surface (WebSocket), § Vocabulary, §Edge States ("Destroy
pressed, then the player dies", "pending pickup", "Dev room trial", "Disconnect with a run destroy
in flight"); user stories 2, 24–26, 32.

## TDD Approach

- RED: a session test where `destroy_item` on a checked-out bag item leaves the bag empty and the escape settlement's `consumed_item_ids` names its instance.
- GREEN: the intent and the system step; then the refusals; then each outcome's test and the record reason.
