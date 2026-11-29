---
id: I-0CQS4-3
status: done
implements: FS-0CQS4
blocked_by: [I-0CQS4-1]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 3: wall clues that point at a hidden room or a hidden cache, read on interact"
---
Implements FS-0CQS4 §D (R16-R22, hidden room and hidden cache targets), §H R45 (`layWallClue`)

**Lane: AFK (game-service).** Wire: a wall clue rides `seal_pieces` as a lore piece, `kind:
"wall_clue"`; its read is an interact reply, `reason: "wall_clue"`, `target`, `toward {x, y}`.

## What to Build

- `LoreWallClue` (`"wall_clue"`) on `LorePieceComponent`, with its target kind and target point.
- **`layWallClue(at point, target point, kind clueTarget) *ecs.Entity`** (§H R45): stands one
  wall clue at `at` pointing at `target`. It reads no `dungeonFloor`, so the dev room trial can call
  it. Target kinds: `hidden_room`, `hidden_cache`, `reliquary_key` (slice 4 lays the last).
- The dungeon floor build, last of all: targets are each hidden room (its secret door's first
  cell) and each hidden cache; shuffle, take up to `WallCluesMax` (2); place each on a free
  wall-adjacent cell (slice 1's spot finder) in the eligible room nearest the target (not hidden,
  not the stairs room, not a challenge room, not the target's room). No target or no room: none,
  logged at debug. Leave the target gathering as one function slice 4 extends.
- Reading: a living delver's interact in reach replies `{success: true, reason: "wall_clue",
  target, toward}`, `toward` the unit vector clue to target rounded to 2 places, the same for the
  floor's life. It wakes and breaks nothing; never detected or concealed.

## Files expected

- `game-server/game-service/internal/components/seal.go` (`LoreWallClue`, the target fields)
- `internal/game/wall_clue.go` (new: `layWallClue`, the floor's laying, `WallCluesMax`, the reply) +
  `wall_clue_test.go`
- `internal/game/factory.go` (`LorePieceConfig` carries the target), `internal/game/session.go`
  (the lore-piece branch of `interactFrom` answers a clue), `internal/game/dungeon_floor.go` (the
  call, last)
- `internal/serializer/state_serializer.go` only if `lorePieceState` needs the kind passed through
- Not expected: any client file, `levelgen`

## Acceptance Criteria

- [ ] A floor lays at most 2 clues, each pointing at a hidden room or a hidden cache on that floor;
      a floor with neither lays none.
- [ ] Each stands wall-adjacent in the eligible room nearest its target, never in a hidden, stairs
      or challenge room or the target's own room, and is in `seal_pieces` as `wall_clue` with no
      detection.
- [ ] Reading in reach replies `wall_clue`, the target kind and a unit `toward` within 0.01 of the
      true direction; the same after the target is found; out of reach is refused as any interact.
- [ ] `layWallClue` on a session with no `dungeonFloor` stands one that reads as on a dungeon floor;
      the floor build makes clues only through it.
- [ ] `make test` (with lint and check) passes in game-service.

## Blocked By

I-0CQS4-1 (hidden caches as targets, and the wall-adjacent spot finder)

## Spec Reference

FS-0CQS4 §D R16-R22 (less the reliquary key), §H R45; user stories 11, 12, 14, 26, 28; Edge States:
a clue whose target is found, a clue at an undetected secret door.

## TDD Approach

- RED: `layWallClue` at (0,0) toward (100,0) as `hidden_cache`; an interact in reach replies
  `toward {1, 0}`, `target: hidden_cache`.
- GREEN: the kind, the lay call, the reply; then the floor's target gathering and placement.
