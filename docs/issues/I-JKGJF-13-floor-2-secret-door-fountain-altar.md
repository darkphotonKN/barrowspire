---
id: I-JKGJF-13
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10]
labels: [blocked]
title: "FS-JKGJF slice 13: floor 2 of the trial holds the corridor secret door and its hidden room, the healing fountain and the hallowed altar (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R36), R29, R44

**Lane: agent, server work In by the charter.** Existing kinds only; independent of the sibling
FSs. **Hotspot:** `dev_room_trial.go` and its test are shared by slices 10-17: one at a time. Run
before I-JKGJF-14: this slice sets floor 2's hidden-room count to two (this room and the stair
key's) and the hidden-use list that the seals slice then reads.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: floor
  2's parameter set asks for two hidden rooms; `dungeonFloor.hidden` set for the trial (the chest
  room and the stair key's room); three floor-2 rows (hidden rooms via `layHiddenRooms`, the
  fountain via respite planning and `layFountain`, the hallowed altar via `placeRunObject` with no
  run plan)
- Maybe `game-server/game-service/internal/game/respite.go` / `hidden_room.go`: only for a call
  the trial needs that the Spire build makes inline (called, not copied)
- Not expected: `seal.go` and the seal kinds' files (I-JKGJF-14), any client file

## What to Build

Floor 2 holds the corridor secret door and its hidden room holding the hidden room's chest
(FS-5FZ4J §F R35-R39), laid by the hidden rooms' own lay; the healing fountain (§G R40) in a room
of its own; the hallowed altar (§G R42) in the open in a quarter of its own, laid with no run plan.
The stair key's hidden room is generated now (the set asks for two) and left for I-JKGJF-14 to put
the key in.

## Acceptance Criteria

- [ ] Floor 2 holds a shut secret door; searching it opens it on a hidden room holding its chest.
- [ ] Floor 2 holds the fountain in a room of its own; drinking heals as shipped.
- [ ] Floor 2 holds the hallowed altar in the open; praying blesses as shipped.
- [ ] None in the start room, each in a quarter of its own; floor 1 unchanged.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: R33 (floor 2: secret door and hidden room,
fountain, hallowed altar), R36, R44; AC "floor 2 every floor-2 row".
