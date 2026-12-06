---
id: I-94CK3-6
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-4, I-W7RM2-1, I-JMQ16-2, I-JMQ16-8]
labels: []
title: "FS-94CK3 slice 6: the Barrens' south gate and the Road's north gate, landed as one pair (game-service + game-client)"
---
Implements FS-94CK3 §A R2 (the south gate), §J R49 (south signpost); FS-W7RM2 §B R5–R6 (the north gate pair)

**Lane: agent (AFK).** One change for both sides, as FS-JMQ16 R4's boot check requires. FS-W7RM2 has
no gate slice for its north gate by design: this slice builds both halves, mirroring I-RSRDG-3's
south pair.

## What to Build

- **Barrens side:** the south gate at (2 800, 4 760), destination `wayfarers_road`, arrival
  (2 800, 4 580), ≥ 100 px outside `GateRange`.
- **Road side:** the Road's north gate at its north road end, placed as FS-W7RM2 §B lays it (that FS
  owns its coordinates), destination `greywold_barrens`, with its own arrival point, in the Road's
  own map file, `wayfarers_road_map.go` (I-W7RM2-1).
- **Goldens:** both worlds' goldens rewritten with `-update`.
- **Client:** the Barrens' south signpost reads "The Wayfarers' Road"; the Road's north signpost reads
  "The Greywold Barrens" (from the display-name table, R49).

## Acceptance Criteria

- [ ] Boot passes FS-JMQ16 R4 with the pair; the Barrens' arrival point is ≥ 100 px outside its gate's
  range (FS-94CK3 R6, its own worlds), and the Road's arrival is outside its gate's range (FS-W7RM2's
  just-inside rule). (Reworded 2026-12-06: "each arrival" was stricter than both FSs.)
- [ ] A body crossing Road → Barrens → Road lands at each arrival point, the same body, no settlement.
- [ ] A fall in the Barrens after entering from the Road rises at the south arrival.
- [ ] The signposts and arrival card read the names above.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/barrens_map.go` + test
- `game-server/game-service/internal/game/wayfarers_road_map.go` + test, and the Road's golden
- `varnhold.golden.json`, the Road's golden (generated)
- the client's field display-name / signpost table (as I-JMQ16-8 lands it)

## Blocked By

- I-94CK3-4: the Barrens place.
- I-W7RM2-1: the Road place.
- I-JMQ16-2, I-JMQ16-8: crossing a gate (server) and walking through any gate (client).

## Spec Reference

FS-94CK3 §A R2, R5–R6, §J R49; FS-W7RM2 §B R5–R6; User Stories 1, 2; Acceptance Criteria (server)
"south gate leads to the Road's north arrival".

## TDD Approach

- RED: a crossing test Road → Barrens → Road. GREEN: the two gates.
