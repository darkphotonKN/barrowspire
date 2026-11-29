---
id: I-KX24C-5
status: done
implements: FS-KX24C
blocked_by: []
labels: [ready-for-agent]
title: FS-KX24C slice 5: one treasure room a floor and sacks only in ordinary rooms
---
Implements FS-KX24C §D R16–R18

## What to Build
- `levelgen/dungeon.go`: `DungeonFloor1Params.TreasureRooms` becomes 1–1 (every floor copies it), its
  doc comment updated. Still guarded (`treasureGuards`), still the farther half first. The 1 000-seed
  property test passes; layout tests that hard-code 3–4 treasure rooms read 1.
- `game/dungeon_floor.go` (`layDungeonContainers`): a room that rolled `contentContainer` places a sack,
  always, with no `SackShare` draw in the Spire. The room roll's shares unchanged. A field's clearing
  points keep `spawnedContainerKind` and `SackShare` (`field_place.go` untouched).
- No new placement: chests stand only in the treasure room, hidden rooms, the pilgrim encounter and
  (later) FS-9TR4A's challenge rooms.

Files: `internal/levelgen/dungeon.go`, levelgen tests (`dungeon_test.go`, `roles_test.go`,
`validate_test.go` as needed), `internal/game/dungeon_floor.go`, `internal/game/container_roll.go`
(comment only), game tests that count treasure rooms or ordinary chests.

## Acceptance Criteria
- [ ] Every dungeon floor has exactly one treasure room, guarded, its chest's refusal and timed open unchanged
- [ ] The 1 000-seed property test passes
- [ ] No ordinary Spire room holds a chest; every one that rolled a container holds a sack
- [ ] Field clearing points still hold a sack at `SackShare`
- [ ] The monster total's top-up still reaches `DungeonMonstersMin` with fewer treasure guards
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
None

## Spec Reference
FS-KX24C §D R16–R18. User story 3.

## TDD Approach
- RED: a layout test over seeds asserting `len(Roles.Treasure) == 1`; a floor build asserting no ordinary-room chest
- GREEN: the param and the placement
