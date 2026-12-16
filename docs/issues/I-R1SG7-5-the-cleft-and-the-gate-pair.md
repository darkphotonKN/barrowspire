---
id: I-R1SG7-5
status: open
implements: FS-R1SG7
blocked_by: [I-R1SG7-4]
labels: []
title: "FS-R1SG7 slice 5: the Sands' cleft and the gate pair to Ain Veshan, landed in one change (game-service)"
---
Implements FS-R1SG7 §B

**Lane: agent (AFK), game-service by the charter. `/code-review` on.** Additions to the Sands'
layout recorded in FS-R1SG7, never an edit of FS-RSRDG's text.

## What to Build

- **`StampCleft`** in `field_stamps.go` (§B R7): on its gate point, two `cliff` flanks
  `(-300, -200, 200, 360)` and `(100, -200, 200, 360)`, a `cliff` back `(-100, 100, 200, 60)`, and
  eight `dune` dressing entries heaped round the flanks' outer sides. New kind `cliff` in
  `components/wall.go`. No lore object, no stele.
- **The pair, in one change (§B R6):** the Sands' cleft gate at (5240, 4140) to `ain_veshan`, arrival
  (5240, 3980); the town's north gate at (1600, 60) to `ashmar_sands`, arrival (1600, 240). The cleft
  stamp placed in `ashmarSandsStamps()`.
- **The Sands' tests (§B R8):** the cleft gate ≥1800 px from every tomb door (a named constant); the
  spawn exclusion (`AshmarSandsArrivalExclusion`) applies to its arrival too; its arrival reachable
  from (3000, 240); no obstacle in its range or over its arrival; wall (150) and dressing (160) budgets
  still hold. Rewrite `ashmarSands.golden.json` with `-update` (the eight dunes).
- **The town:** its gate test (the north gate's arrival outside its range; buildings 200 px from the
  gate and its arrival, FS-6J5F3 R29), and the pod's gate check passing with both sides.

## Acceptance Criteria

- [ ] Crossing at the town's north gate sets a player at (5240, 3980) in the Sands; crossing at the cleft sets them at (1600, 240) in the town, carrying body, bag and XP with no settlement.
- [ ] `CheckFieldGates` passes; both arrivals lie outside their gates' ranges.
- [ ] `StampCleft` lays its three `cliff` keep-outs 100 px clear of the gate and its eight dunes (stamp test).
- [ ] The cleft gate is ≥1800 px from each tomb door; no Sands spawn within 450 px of its arrival; its arrival reachable from (3000, 240); the Sands keeps ≤150 walls and ≤160 dressing.
- [ ] `TestAshmarSands_MatchesTheGolden` passes against the rewritten golden.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Files expected to touch

- `game-server/game-service/internal/game/field_stamps.go` + `field_stamps_test.go`
- `game-server/game-service/internal/game/ashmar_sands_map.go` + `ashmar_sands_map_test.go` (**hotspot**: the Sands layout file)
- `game-server/game-service/internal/game/ain_veshan_map.go` + test (the north gate)
- `game-server/game-service/internal/components/wall.go` (`cliff`)
- `game-server/game-service/internal/game/monster_tuning.go` (the tomb-distance constant beside the Sands' others)
- `game-client/src/render/world/ashmarSands.golden.json` (generated)

## Blocked By

I-R1SG7-4 (the town's place must exist for the boot gate check).

## Spec Reference

FS-R1SG7 §B R6–R8; User Stories 1–4, 28, 29, 33.

## TDD Approach

- RED: `TestAshmarSands_CleftGateKeepsFromTheTombs` and the crossing test both ways.
- GREEN: the stamp, then the two gates together.
