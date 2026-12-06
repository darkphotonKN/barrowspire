---
id: I-544VP-3
status: done
implements: FS-544VP
blocked_by: []
labels: [ready-for-agent]
title: "FS-544VP slice 3: the settlement event carries sent_home and items-service stores each sent item in the stash (common, items-service)"
---
Implements FS-544VP §C (R17–R21), §API surface

**Lane: agent (AFK), charter Bounds: items-service for the stash target.** No HTTP change. A proto
change in `common` (flagged to the coordinator).

## What to Build

- `common/api/proto/events/game.proto`: `PlayerItems` gains `repeated Item sent_home = 7;` with a
  comment naming FS-544VP R17. `make gen` in `game-server/common`; the regenerated `game.pb.go` is
  never hand-edited.
- `items-service/internal/items/service.go` `storeExtractedPlayerItems`: map `GetSentHome()` with
  `MapProtoItemToItemInstances`, skip (warn log) any entry with an `instance_id` (R20), set
  `Location = LocationStash` and `CharacterID = nil`, and insert with
  `repo.InsertItemInstancesAtTx(ctx, tx, sent, LocationStash)` **before** the early returns (no
  character, `loadout_unknown`, fence skips), so it is stored whatever they say (R18). Not capped
  (R19: FS-VPD8Y R5, R7, R9). Debug log of the count.
- Nothing else in `settleRun` changes: lock, store, consumed deletes, release.

Expected files: `game-server/common/api/proto/events/game.proto`,
`game-server/common/api/proto/events/game.pb.go` (generated),
`game-server/items-service/internal/items/service.go`,
`game-server/items-service/internal/items/extraction_test.go` and/or `apply_settlement_test.go`,
plus an opt-in DB test beside the existing extraction DB tests (`docs/db-tests-guide.md`). No
game-service code (slice 4 fills the field).

## Acceptance Criteria

- [ ] A `sent_home` item is stored as a new instance: AVAILABLE, `run_id` NULL, `location` STASH,
      no character, with its template, rarity, level, required level and affixes.
- [ ] Stored for a partial event of a dead member, with `loadout_unknown`, with no character, and
      beside a fence-skipped brought-in item.
- [ ] A stash already at 60 takes it (61); nothing is refused or dropped.
- [ ] A `sent_home` entry with an `instance_id` is skipped and logged; the rest of the event applies.
- [ ] `ApplySettlement` then the async consumer copy: stored once.
- [ ] An event with no `sent_home` applies exactly as before (existing tests green).
- [ ] `make gen` output in the change; `make test` green in common and items-service;
      `make test-db` covers the stash insert.

## Blocked By

None

## Spec Reference

FS-544VP §C R17–R21, §API surface (settlement event row); Edge States (full stash, later checkout,
rollout); user stories 3, 20, 24.

## TDD Approach

- RED: `ProcessItemsExtracted` with one `PlayerItems.sent_home` find and `loadout_unknown: true`;
  assert an insert at STASH with no character.
- GREEN: the proto field, regenerate, the stash insert.
