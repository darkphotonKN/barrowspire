---
id: I-94CK3-4
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-2, I-JMQ16-1, I-X2F2H-12]
labels: []
title: "FS-94CK3 slice 4: the Greywold Barrens, a hand-laid 5600 x 4800 field of ash, ruins and roads round Castle Varnhold's footprint, with fallen soldiers, chests and its golden file (game-service)"
---
Implements FS-94CK3 §A (R1, R6, R7), §B (R9, R13, R14), §C (R15–R20, road knights excepted), §E (R22, R23 footprint only), §K R60 (golden, the Barrens' part)

**Lane: agent (AFK).** The outdoor world, built at boot with **no gates** (legal under FS-JMQ16
R4): the castle door lands with F1 (slice 7), the south gate with the Road (slice 6). Lore and the
Gatewarden are slice 14, the road knights' patrols slice 12: reserve their points as clear ground now.

## What to Build

- **The place** (R1, R19): `FieldGreywoldBarrens FieldID = "greywold_barrens"` in `barrens_map.go`,
  5 600 × 4 800 (named constants), levels 12–16, `FieldStatFactor`, drop 0.65, respawn 90 s, rolled
  elites at `FieldEliteRolled`, `VarnholdElitePrefixes`; added to `FieldPlaces`. Its creature table:
  Fallen Soldier 0.6, Fallen Ghoul 0.4.
- **Outdoor stamps** (R9): `ruin`, `watchtower`, `statue`, `cairn`, `dead_grove`, `rock` and
  `castle` added to the shared stamp data (I-X2F2H-12), each keep-out naming its dressing kind where
  it has one; the stamp's lore-object point is reserved now and filled in slice 14.
- **The plan** (R15–R17, R22): the castle footprint as six rects (`castle_curtain`, four
  `castle_tower`, `castle_gatehouse`) at §E R22's coordinates; the clear ring ≥ 240 px; the south,
  west and east roads as polylines held as clearance data only; west ruins, east ruins (round a
  fallen bell), the battlefield north of the castle, three watchtowers, groves and rocks reading
  bleak, never mazy; the grass patch south-east of the castle. The south arrival (2 800, 4 580) and
  the castle-door arrival (2 800, 2 880) named as constants now, for slices 6 and 7.
- **Population** (R18, R20): ~22 standard spawn points, 2 elite points (one per ruin), ≥ 260 px apart,
  none within 500 px of the south arrival or 300 px of the castle-door arrival, none in the Gatewarden's
  reserved clearance at (2 600, 2 820); 3 chests (west ruins, east ruins, battlefield) restocking at
  300 s under its own name.
- **Golden** (R60): a Go golden test writes `game-client/src/render/world/varnhold.golden.json`
  (`-update` to rewrite) with the Barrens' size, keep-outs by kind, arrivals, road polylines, castle
  footprint, furnishing slots, and empty lore/resident lists the later slices fill. One file for all
  five worlds; floors join it in slice 7.

## Acceptance Criteria

- [ ] The Barrens is built on every pod at boot with its field id, levels, factors and respawn.
- [ ] At most 160 keep-out rects (count logged); the footprint is six rects with a 240 px clear
      ring; no keep-out within 100 px of a road centreline (R13, R16, R22).
- [ ] Spawn counts, spacing and distances as above; elites always elite with a Varnhold prefix.
- [ ] Every point a later slice reserves (lore points, the resident spot, the road knights' route
      points) is open ground; the reachability origin is the south arrival (R14) and FS-6J5F3 §D's
      flood reaches every spawn point and chest from it.
- [ ] The golden test writes the file and fails when the layout drifts.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/barrens_map.go` (new) + `barrens_map_test.go`
- `game-server/game-service/internal/game/field_stamps.go` (shared; I-X2F2H-12's file)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: `FieldPlaces`)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: Barrens constants, chest restock)
- `game-server/game-service/internal/game/varnhold_golden_test.go` (new), `game-client/src/render/world/varnhold.golden.json` (generated)
- `game-server/game-service/internal/constants/` (map size)

## Blocked By

- I-94CK3-2: the fallen soldiers on its creature table.
- I-JMQ16-1: a place declares its gates (an empty list here).
- I-X2F2H-12: shared stamps and the keep-out `dressing` kind.

## Spec Reference

FS-94CK3 §A R1, R6–R7, §B R9, R13–R14, §C R15–R20, §E R22–R23, §K R60; D2, D3, D18, D19; User
Stories 3–5, 7, 9, 10, 30; Acceptance Criteria (server) "built on every pod", "at most 160",
"castle footprint", "Barrens: levels 12–16", "golden".

## TDD Approach

- RED: `GreywoldBarrens()` has 5 600 × 4 800, levels 12–16 and ≤ 160 keep-outs. GREEN: the place and plan.
- RED: no keep-out within 100 px of any road polyline or inside the ring. GREEN: the placements.
