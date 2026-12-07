---
id: I-JKGJF-16
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-10, I-544VP-1, I-544VP-2]
labels: [blocked]
title: "FS-JKGJF slice 16: floor 2 of the trial holds FS-544VP's altar of transferring light, and an offering there settles nothing (game-service)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §G (R33, R41), R44

**Lane: agent, server work In by the charter.** **Blocked on a sibling FS:** `FS-544VP` in
`blocked_by` stands for its issues that build the altar's placement and the offering; the
coordinator replaces it with those ids. **Hotspot:** `dev_room_trial.go` and its test are shared
by slices 10-17: one at a time.

## Files it expects to touch

- `game-server/game-service/internal/game/dev_room_trial.go` and `dev_room_trial_test.go`: one
  floor-2 row laying the altar through FS-544VP's builder, forced on (its floor chance is a
  `floorTuning` value the trial can set to 1, or its placement called directly)
- Not expected: FS-544VP's own files, `settle_on_resolve.go` (the trial already never settles),
  items-service, any client file

## What to Build

The altar of transferring light on floor 2 through FS-544VP's builder, forced on, in a room
FS-544VP's placement accepts. An offering works as shipped (the item leaves the bag, the
delver's use is spent) and nothing settles: no settlement record, no stash write.

## Acceptance Criteria

- [x] Floor 2 holds one altar of transferring light.
- [x] An offering of a run find takes it from the bag and spends the delver's use; a second is
      refused as FS-544VP refuses it.
- [x] Leaving the trial afterwards (escape, death, forfeit) makes no settlement and no stash write.
- [x] Every earlier row on both floors still stands.
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-10; FS-544VP's altar placement and offering issues (coordinator fills the ids).

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: R33 (the altar), R41; AC "With FS-544VP in".
