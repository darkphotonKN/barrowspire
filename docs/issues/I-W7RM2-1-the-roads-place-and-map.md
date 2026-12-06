---
id: I-W7RM2-1
status: done
implements: FS-W7RM2
blocked_by: [I-JMQ16-1, I-X2F2H-12]
labels: []
title: "FS-W7RM2 slice 1: the Wayfarers' Road is a field place, 6400 x 4000, hand-laid from stamps with winding roads and a stream, held to a golden (game-service)"
---
Implements FS-W7RM2 §A (R1–R4), §C (R9–R14)

**Lane: agent (AFK).** The foundation: every later slice adds to this map. No gates yet (§B R6: each lands in
a pair with its far side: the west gate in slice 3 with I-X2F2H-17, the south gate in I-RSRDG-3,
the north gate in FS-94CK3's pair slice), no monsters (slice 6), no lore or resident (slice 9). Lay the
whole plan now so later slices only add: reserve the seven camp sites, four den sites, the boar
ground and the waystation as clear ground meeting §B R8, §D R16–R19's distances.

> Coordination: lay from the shared stamp data in `internal/game/field_stamps.go` (I-X2F2H-12)
> and the keep-out `dressing` kind it puts on the wire; add the Road's stamps there, never in the
> map file. Road-only placements live in `wayfarers_road_map.go`.

## What to Build

1. **The place** (R1–R4): `FieldWayfarersRoad = "wayfarers_road"`; `constants.WayfarersRoadMapWidth`
   / `Height` = 6400 / 4000; `WayfarersRoad()` in a new `wayfarers_road_map.go` with a fixed
   `LayoutProvider` returning copies; band 8–12, `FieldStatFactor`, `WayfarersRoadDropFactor` 0.6,
   `WayfarersRoadRespawnDelay` 90, `FieldElitePrefixes`, `StandardElites: FieldEliteRolled`,
   creature table the boar (slice 6 places its points), no chests, **no gates and no hub gate**
   (FS-JMQ16 D20), and a named **reachability origin** at the west road end (R12). The flood
   helper FS-6J5F3 R25 / R30's placement tests use reads a place's origin as its hub gate's
   arrival when it has one, else the named origin, so those tests run over the Road (and the
   Barrens and Sands, which name theirs) instead of failing on a place with no hub gate. Added to
   `FieldPlaces`, so every pod builds and boots it (FS-JMQ16 R4's graph check accepts a gateless
   place; if it does not, say so rather than adding a gate early).
2. **Stamps** (R10): add `copse`, `stream run` (water rects with a crossing gap, `dressing: water`)
   and the `bandit camp` stamp's shape (a `camp_fire` keep-out, 1–2 `tent` keep-outs, 2–4 member
   spots; slice 6 places camps, so here only the stamp type and its test). Reuse grove and rock
   outcrop.
3. **The map** (R9–R11): the roads as polylines in the layout data (160 px wide), a main road from
   the west road end winding east and forking so at least two routes reach each of the north and
   south road ends; the stream north to south through the eastern half, gapped at every road
   crossing plus the ruined bridge's ford; copses, clusters and rocks, open country.
4. **Tests** (R12–R13): no keep-out or reserved site in a road corridor (half-width + 40); at least
   two distinct routes to each of the north and south road ends; every road joined; no straight
   run over 900 px; every road end, reserved camp, den and waystation site reachable from the origin
   by a 40 px flood fill; at most 200 keep-outs; every keep-out inside the map; two `Layout()` calls
   equal and unshared.
5. **The golden** (R14): `TestWayfarersRoad_MatchesTheGolden` writes / holds
   `game-client/src/render/world/wayfarersRoad.golden.json`: map size, road polylines, crossings
   (centre, run direction, `bridge` | `ford`). `-update` rewrites it. Never hand-edited.

## Acceptance Criteria

- [ ] A pod's boot builds a `wayfarers_road` channel, 6400 x 4000, with the layout above; boot passes FS-JMQ16's graph check.
- [ ] Every test in What to Build 4 passes; the Meadows' and the Forest's layouts are unchanged.
- [ ] The stream's rects carry `dressing: water` on the wire; trees and rocks carry none.
- [ ] The golden is written by the test and matches; a deliberate layout change fails it until `-update`.
- [ ] `make test` in `game-server/game-service` passes (lint and check included).

## Files expected

- `game-server/game-service/internal/game/wayfarers_road_map.go` + `_test.go` (new)
- `game-server/game-service/internal/game/wayfarers_road_golden_test.go` (new) and `game-client/src/render/world/wayfarersRoad.golden.json` (generated)
- `game-server/game-service/internal/game/field_stamps.go` + test (**shared hotspot** with I-X2F2H-12 and every zone FS)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: `FieldID` const, `FieldPlaces`, the reachability origin field)
- `game-server/game-service/common/constants/game.go` (map size)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: the Road's tuning block)
- `game-server/game-service/internal/gameserver/fields.go` (only if `FieldPlaces` wiring needs it)

## Blocked By

- I-JMQ16-1: a place's gate list (the place shape this builds on).
- I-X2F2H-12: `field_stamps.go` and the keep-out `dressing` kind on the wire.

## Spec Reference

FS-W7RM2 §A R1–R4, §C R9–R14; User Stories 3, 4, 5, 6, 25, 32, 33, 34; Acceptance Criteria 1, 2, 6, 7, 8, 9.

## TDD Approach

- RED: `WayfarersRoad()` is 6400 x 4000 with band 8–12 and drop 0.6; then the route-count test over the road graph.
- GREEN: the place and the road polylines; then keep-outs placed until the clearance and flood-fill tests pass.
