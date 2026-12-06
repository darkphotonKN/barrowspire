---
id: I-RSRDG-3
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-2, I-W7RM2-1, I-JMQ16-2, I-JMQ16-8]
labels: []
title: "FS-RSRDG slice 3: the Road's south gate and the Sands' north gate, landed as one pair, and the client knows the Sands (game-service + game-client)"
---
Implements FS-RSRDG §A R4 (the north gate), §E R37 (the Sands' name, signposts, field table); FS-W7RM2 §B R5–R6 (the south gate pair)

**Lane: agent (AFK).** One change for both sides, as FS-JMQ16 R4's boot check requires. This slice
owns the Road's south gate too: FS-W7RM2's own slicing must not add a second south-gate issue.

## What to Build

- **Sands side:** the north gate at (3000, 60), destination `wayfarers_road`, arrival point
  (3000, 240), outside its range.
- **Road side:** the Road's south gate at its south road end with its own arrival point, placed as
  FS-W7RM2 §B lays it (that FS owns the coordinates, R6–R8); destination `ashmar_sands`.
- **Client field table:** `FieldId` gains `ashmar_sands`; `FIELD_SIZE` 6000 × 4800, held to
  `ashmarSands.golden.json`; display name "The Ashmar Sands", which the arrival card plays and the
  Road's south signpost reads; the Sands' north signpost reads "The Wayfarers' Road" (FS-JMQ16 R33).
  The look stays the default field look until I-RSRDG-9.

## Acceptance Criteria

- [ ] Boot passes FS-JMQ16 R4 with the pair; each arrival point is outside its own gate's range.
- [ ] A body crossing Road → Sands → Road lands at each arrival point, the same body, no settlement.
- [ ] The Sands' placement tests still flood from (3000, 240) and pass; the Road's still pass.
- [ ] The client's `FIELD_SIZE` entry matches the golden; the signposts and arrival card read the
      names above.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/ashmar_sands_map.go` + test
- `game-server/game-service/internal/game/wayfarers_road_map.go` + test (I-W7RM2-1's file)
- `game-client/src/types/gameState.ts` (`FieldId`), the client's field size / display-name tables (as I-JMQ16-8 lands them) + tests

## Blocked By

- I-RSRDG-2: the Sands place.
- I-W7RM2-1: the Road place.
- I-JMQ16-2, I-JMQ16-8: crossing a gate (server) and walking through any gate with signposts (client).

## Spec Reference

FS-RSRDG §A R4 (north gate), §E R37 (the Sands' entries); FS-W7RM2 §B R5–R6 (south gate); User
Story 1; Acceptance Criteria (server) "the Sands' gates" (north half), (client) `FIELD_SIZE` and
names for the Sands.

## TDD Approach

- RED: a crossing test Road → Sands → Road. GREEN: the two gates.
- RED: the client's `FIELD_SIZE.ashmar_sands` against the golden. GREEN: the table entries.
