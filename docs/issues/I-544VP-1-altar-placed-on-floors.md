---
id: I-544VP-1
status: done
implements: FS-544VP
blocked_by: []
labels: [ready-for-agent]
title: "FS-544VP slice 1: the Altar of Transferring Light rolls onto floors 2..top on its own stream and is listed on the wire (game-service)"
---
Implements FS-544VP §A (R1–R7), §D R22 (`transfer_altar`)

**Lane: agent (AFK), server work In under the hidden-escape charter.** game-service only. No proto,
no HTTP.

## What to Build

The altar as a run object, placed additively, and listed in the run state.

- A new component (`TransferAltarComponent`, data only) and its `ecs` component type;
  `CreateTransferAltarEntity(em, x, y)`: component, transform, interactable at the default range
  (as `CreateHallowedAltarEntity`). The interact dispatch is slice 2's; this slice only stands it.
- `floorTuning.transferAltarFloorChance`, default `TransferAltarFloorChance = 0.20`, beside the
  respites' odds (R3).
- `layTransferAltar(depth, d)` called in `layDungeon` right after `layHallowedAltar` (R6). On a
  dungeon floor 2..top (top inclusive, never floor 1, never a floor of buildings): one generator
  `rand.New(rand.NewPCG(d.layout.Seed^transferAltarStream, uint64(depth)))` draws the chance, then
  shuffles the floor's ordinary rooms (`d.content(room)` is quiet, monsters, trap or container) and
  finds the spot with `d.spot` on that same generator, footing off doorways and `isFree`, the
  object's half size with `containerPadding` as `placeRunObject` uses; holds the area in
  `objectOccupiedPlaceAreas`. Never `s.spawnRand` (R4). No room fits: skip with a warning (R5).
  Must not stand inside an FS-36KZS mystery-wall chamber (if that sibling has landed, respect its
  chamber cells; if not, say so in the closing note).
- `monster_population.go`'s object list gains the new component so monsters keep off it (R6).
- Serializer: `transfer_altar: { entity_id, position }` on its floor, sent whole like
  `hallowed_altar`, cleared where `hallowed_altar` is cleared (`state_serializer.go` ~185, ~961,
  ~1077), with its type in `types/game.go`.

Expected files: new `game-server/game-service/internal/game/transfer_altar.go` (+ `_test.go`), new
`internal/components/transfer_altar.go`, `internal/ecs/entity.go` (component type),
`internal/game/dungeon_floor.go` (one call in `layDungeon`), `internal/game/seal_tuning.go`
(tunable), `internal/game/monster_population.go`, `internal/serializer/state_serializer.go`,
`internal/types/game.go`. **Hotspots:** `dungeon_floor.go` and likely `seal_tuning.go` are also
edited by FS-36KZS; `state_serializer.go` and `types/game.go` by every state-adding sibling. Does
not touch `session.go`.

## Acceptance Criteria

- [ ] Chance 1: every dungeon floor 2..top has exactly one altar, in an ordinary room; floor 1,
      a field and a floor of buildings have none. Chance 0: none.
- [ ] Default chance over many seeds: about 20% of floors 2..top, never two on a floor.
- [ ] Same seed with the chance at 1 and at 0: every other entity stands at the same position.
- [ ] The altar overlaps no fixture, container, tome or altar; monsters spawn clear of it.
- [ ] The state carries `transfer_altar` on its floor only; absent in the hub and a field.
- [ ] `make test`, `make lint`, `make check` green in game-service.

## Blocked By

None

## Spec Reference

FS-544VP §A R1–R7, §D R22; user stories 22, 23, 25, 26.

## TDD Approach

- RED: with the tunable at 1, build floor 2 of a seeded run and assert one transfer altar in a room
  whose content is ordinary.
- GREEN: the stream, the room draw, the spot and the `layDungeon` call.
