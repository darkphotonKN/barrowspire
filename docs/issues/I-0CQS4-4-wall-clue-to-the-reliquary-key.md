---
id: I-0CQS4-4
status: done
implements: FS-0CQS4
blocked_by: [I-0CQS4-3, I-9TR4A-1]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 4: on a floor holding a locked reliquary, a wall clue always points at its key"
---
Implements FS-0CQS4 §D R16-R17 (the reliquary key target)

**Lane: AFK (game-service).** `I-9TR4A-1` in `blocked_by` is a placeholder for **the
FS-9TR4A reliquary issue** (the one that lays the reliquary and its key as run state); the
coordinator replaces it with that issue's id.

## What to Build

- Slice 3's target gathering gains the reliquary's key, **only when a locked reliquary stands on
  the floor**: its position where FS-9TR4A lays it, kind `reliquary_key`. It is always taken first,
  ahead of the shuffle; the rest fill up to `WallCluesMax`.
- Read through FS-9TR4A's own accessor for the key's place (whatever its slice exposes); add none of
  its run state here.
- A key in a hidden room is pointed at where it lies.

## Files expected

- `game-server/game-service/internal/game/wall_clue.go` (the target gathering) + `wall_clue_test.go`
- Not expected: FS-9TR4A's files beyond reading its accessor, any client file

## Acceptance Criteria

- [ ] A floor with a reliquary has a clue whose reply says `target: reliquary_key` and points at the
      key; with two other targets, it has exactly 2 clues, the key's among them.
- [ ] A floor without one never replies `reliquary_key`.
- [ ] `make test` (with lint and check) passes in game-service.

## Blocked By

I-0CQS4-3 (wall clues) and the FS-9TR4A reliquary issue (the key as run state).

## Spec Reference

FS-0CQS4 §D R16, R17; user story 13; Edge States: a key in a hidden room, no reliquary on the floor.

## TDD Approach

- RED: a fixture floor with a reliquary and two hidden caches lays 2 clues, one `reliquary_key`.
- GREEN: the conditional target, first in the list.
