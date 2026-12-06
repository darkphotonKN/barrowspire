---
id: I-94CK3-8
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-7]
labels: []
title: "FS-94CK3 slice 8: Castle Varnhold's second floor, the Galleries, joined to the Great Hall by the north-east grand stair (game-service)"
---
Implements FS-94CK3 §A (R4–R6), §F (R27 NE stair, R29, R32, R33), §K R60–R61 (F2)

**Lane: agent (AFK).** Content on the kit. F2's south-west up stair lands with F3 (slice 9); its two
gallery patrols are slice 12.

## What to Build

- **The floor** (R29): `FieldVarnholdGalleries FieldID = "varnhold_galleries"`, its cells and doors as
  §F R29 lays them (bookcase and reading-table furniture rects in the library), levels 16–17, the
  interior numbers (R32); chests in the armoury and strongroom; 8 posts (library ×3 one elite,
  armoury ×2 one elite, strongroom ×1, south gallery ×2); added to `FieldPlaces`.
- **The NE stair pair** (R4, R27): F1's up stair at (2 200, 100) → F2's down-stair arrival
  (2 200, 300); F2's down stair at (2 200, 100) → F1's up-stair arrival (2 200, 300).
- **Golden:** F2 joins `varnhold.golden.json`.

## Acceptance Criteria

- [ ] F2 tiles, floods from its down-stair arrival, ≤ 120 rects, clearances hold.
- [ ] The stair pairs across F1/F2 at the same position (R27 test); each arrival ≥ 100 px outside range.
- [ ] F1 → F2 → F1 carries the body; a fall on F2 after coming up rises at F2's down-stair arrival.
- [ ] 8–12 knights on F2 (posts now, patrols later); elite posts always elite.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/varnhold_floors.go` + test
- `game-server/game-service/internal/game/field_place.go` (**hotspot**)
- `varnhold.golden.json` (generated)

## Blocked By

- I-94CK3-7: F1 and the floor file.

## Spec Reference

FS-94CK3 §A R4–R6, §F R27, R29, R32–R33; D9; User Stories 13, 14, 19, 27; Edge States "Two players
taking the same stair together", "A knight chasing a player to a stair".

## TDD Approach

- RED: F1's up stair and F2's down stair stand at (2 200, 100) and land on each other's arrival. GREEN: the pair.
