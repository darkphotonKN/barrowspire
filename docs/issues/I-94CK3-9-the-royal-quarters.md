---
id: I-94CK3-9
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-8]
labels: []
title: "FS-94CK3 slice 9: Castle Varnhold's third floor, the Royal Quarters, joined to the Galleries by the south-west grand stair (game-service)"
---
Implements FS-94CK3 §A (R4–R6), §F (R27 SW stair, R30, R32, R33), §K R60–R61 (F3)

**Lane: agent (AFK).** Content on the kit. F3's NE up stair lands with F4 (slice 10); its two corridor
patrols are slice 12.

## What to Build

- **The floor** (R30): `FieldVarnholdQuarters FieldID = "varnhold_quarters"`, cells and doors as §F
  R30 lays them (the closet sealed), levels 17–18, interior numbers; chests in the bedchamber,
  wardrobe and study; 8 posts (bedchamber ×2 one elite, solar ×1, study ×2 one elite, wardrobe ×1,
  nursery ×2); added to `FieldPlaces`.
- **The SW stair pair** (R27): F2's up stair at (200, 1 320) → F3's down-stair arrival (200, 1 520);
  F3's down stair → F2's up-stair arrival (200, 1 520).
- **Golden:** F3 joins `varnhold.golden.json`.

## Acceptance Criteria

- [ ] F3 tiles, floods from its down-stair arrival without reaching the closet, ≤ 120 rects, clearances hold.
- [ ] The SW stair pairs across F2/F3; arrivals ≥ 100 px outside range.
- [ ] A fall on F3 rises at its down-stair arrival when entered from below (R5).
- [ ] 8–12 knights on F3; elite posts always elite.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/varnhold_floors.go` + test
- `game-server/game-service/internal/game/field_place.go` (**hotspot**)
- `varnhold.golden.json` (generated)

## Blocked By

- I-94CK3-8: F2.

## Spec Reference

FS-94CK3 §A R4–R6, §F R27, R30, R32–R33; User Stories 13, 14, 18, 19, 20.

## TDD Approach

- RED: the SW stair pairs F2 ↔ F3 at (200, 1 320). GREEN: the floor and the pair.
