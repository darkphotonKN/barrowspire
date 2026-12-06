---
id: I-94CK3-1
status: done
implements: FS-94CK3
blocked_by: [I-X2F2H-12]
labels: []
title: "FS-94CK3 slice 1: the castle floor kit: a floor plan of cells and doors derives its walls, and the plan is proved to tile, flood and fit its budget (game-service)"
---
Implements FS-94CK3 §B (R8, R10–R14), Decision log D8

**Lane: agent (AFK).** The kit the four floors are composed from (slices 7–10). No world uses it yet:
the tests drive it with small hand-made plans. Pure functions, no ECS, no wire.

## What to Build

1. **The plan types** (R10): a floor plan is bounds plus axis-aligned **cells** on the 40 px grid,
   each of kind `room`, `hall`, `corridor` (one side ≤ 400 px), `stair_hall` or `sealed`; a `hall`
   carries pillar rects (40 × 40) and furniture rects (each naming its kind); a `stair_hall` carries
   one stair gate slot against its north wall with its arrival 200 px south. **Doors** are 120 px gaps
   on a shared edge, named by the two cells and the gap's centre. Cells may carry furnishing slots,
   post points, a chest point and lore entries as plain data (later slices fill them).
2. **Walls are derived** (R11): a pure function plan → keep-out rects. Every shared cell edge becomes
   a 20 px wall straddling the edge, minus its door gaps, each shared edge emitted once, collinear
   touching segments merged; bounds edges emit nothing; pillars and furniture added as they are.
   Every rect names its dressing kind on the `FieldObstacle` kind I-X2F2H-12 lands: `wall`, `pillar`,
   or the furniture's own (`long_table`, `high_table`, `altar_dais`, `bookcase`, `reading_table`,
   `throne`).
3. **Plan checks, as reusable test helpers** (R12–R14) every floor slice calls: the cells tile the
   bounds with no gap or overlap; a door's gap lies on a real shared edge of its two cells; a flood
   fill on the 40 px grid from each arrival reaches every non-sealed cell and no sealed one; the rect
   count is at most a given budget (logged); posts stand `PlayerRadius` + 20 px clear of every rect;
   a route's segments stay clear by the same margin and cross walls only through door gaps; no post,
   route point, chest, lore entry or furnishing slot inside a door gap, and no spawn within 400 px of
   an arrival.
4. **Where it lives:** the kit beside the shared stamp data (`field_stamps.go` or a zone-named
   `castle_kit.go` next to it); a plan's furnishing slots are exported for the golden (slice 4's
   writer), never sent on the wire.

## Acceptance Criteria

- [ ] Two cells sharing an edge with one door derive exactly two wall segments with a 120 px gap; the
      same edge seen from both cells is emitted once; a cell on the bounds emits no bounds wall.
- [ ] Collinear touching walls merge into one rect; a T-junction leaves no gap a player could slip.
- [ ] Every derived rect carries its dressing kind.
- [ ] The tiling check fails on a gap and on an overlap; the flood check fails when a non-sealed cell
      has no door and when a sealed cell is reachable; the budget check fails above budget.
- [ ] The clearance helpers fail on a post too near a wall, a route crossing a wall outside a door gap,
      a chest in a door gap, a spawn within 400 px of an arrival.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/castle_kit.go` (new) + `castle_kit_test.go`
- `game-server/game-service/internal/game/field_stamps.go` (only if a shared stamp type is reused)

## Blocked By

- I-X2F2H-12: the shared stamp file and the keep-out `dressing` kind.

## Spec Reference

FS-94CK3 §B R8, R10–R14; D8; User Stories 29, 30; Acceptance Criteria (server) "cells tile",
"walls are derived".

## TDD Approach

- RED: a 2-cell plan with one door derives two segments and a 120 px gap. GREEN: the edge walk.
- RED: an L of three cells merges its collinear walls. GREEN: the merge.
- RED: a plan with a doorless room fails the flood. GREEN: the flood helper.
