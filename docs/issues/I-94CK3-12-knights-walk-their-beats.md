---
id: I-94CK3-12
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-4, I-94CK3-10, I-THHST-3]
labels: []
title: "FS-94CK3 slice 12: undead knights walk patrols: three lone knights on the Barrens' roads and the corridor beats on every castle floor (game-service)"
---
Implements FS-94CK3 §C R18 (road knights), §F R28–R31 (patrols), §G R35, §B R14 (route clearances)

**Lane: agent (AFK).** Content on FS-THHST's patrol routes: no new placement kind.

## What to Build

- **Road knights** (R18, R35): three FS-THHST patrols in the Barrens, each 2 points ~300 px apart
  along its road (south road's middle stretch, east road, west road), each naming its own creature
  table (the knight alone, FS-THHST §A R3).
- **Floor patrols** (R28–R31): F1 north corridor (300, 640)–(1 700, 640); F2 north gallery
  (200, 160)–(1 600, 160) and east gallery (2 200, 760)–(2 200, 1 600); F3 north corridor
  (300, 120)–(1 800, 120) and central corridor (600, 880)–(1 500, 880)–(2 200, 880); F4 north
  corridor (300, 200)–(1 700, 200). Each rolls from its floor's knight-only table.
- **Clearances** (R14): every route clears every rect by `PlayerRadius` + 20, crosses walls only
  through door gaps, and stays 400 px from arrivals (500 px from the Barrens' south arrival).
- **Goldens:** rewritten if routes are exported.

## Acceptance Criteria

- [ ] Each patrol spawns at its first point as `undead_knight`, walks its loop with 2 s pauses, and
      after a leash returns to the nearest route point and resumes (FS-THHST).
- [ ] Route clearance tests pass for all nine routes.
- [ ] Knight counts per floor stay within 8–12 with patrols added.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/barrens_map.go` + test
- `game-server/game-service/internal/game/varnhold_floors.go` + test

## Blocked By

- I-94CK3-4, I-94CK3-10: the Barrens and all four floors.
- I-THHST-3: patrol routes.

## Spec Reference

FS-94CK3 §C R18, §F R28–R31, §G R35, §B R14; D10; User Stories 8, 16; Edge States "A patrol
interrupted mid-route by a leash", "A patrol's route crossing a player who just rose".

## TDD Approach

- RED: F2's east-gallery patrol has 2 points, the knight table, and clears every rect. GREEN: the routes.
