---
id: I-94CK3-10
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-9]
labels: []
title: "FS-94CK3 slice 10: Castle Varnhold's fourth floor, the Keep and its throne room, with the throne guards at their posts (game-service)"
---
Implements FS-94CK3 §A (R4–R6), §F (R27 NE stair, R31, R32, R33), §H R44 (guards), §K R60–R61 (F4)

**Lane: agent (AFK).** Content on the kit. Sir Corvane is slice 13; the north-corridor patrol is
slice 12. Keep the boss point (1 200, 1 560) and the chamber (centre (1 200, 1 100), radius 650,
the great doors outside it) clear now.

## What to Build

- **The floor** (R31): `FieldVarnholdKeep FieldID = "varnhold_keep"`, cells and doors as §F R31 lays
  them, two rows of four pillars and the throne rect in the throne room, levels 18–19, interior
  numbers; the chest in the east guardroom; added to `FieldPlaces`.
- **Posts** (R31, R44): north corridor ×2 outside the great doors, west corridor ×2, east guardroom ×2
  (one elite), and the throne guards: (1 000, 1 500), (1 400, 1 500), and the elite at (1 200, 520).
  Ordinary posts, untethered, not a camp.
- **The NE stair pair** (R27): F3's up stair at (2 200, 100) ↔ F4's down stair, arrivals (2 200, 300).
- **Golden:** F4 joins `varnhold.golden.json`.

## Acceptance Criteria

- [ ] F4 tiles, floods from its down-stair arrival, ≤ 120 rects, clearances hold.
- [ ] The NE stair pairs across F3/F4; arrivals ≥ 100 px outside range.
- [ ] 9 posts including the 3 guards; the elite guard always elite; 8–12 knights on F4.
- [ ] All five worlds build at boot and FS-JMQ16 R4 passes over the whole zone.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/varnhold_floors.go` + test
- `game-server/game-service/internal/game/field_place.go` (**hotspot**)
- `varnhold.golden.json` (generated)

## Blocked By

- I-94CK3-9: F3.

## Spec Reference

FS-94CK3 §A R4–R6, §F R27, R31–R33, §H R44; D14; User Stories 13, 15, 17, 18, 21; Edge State "Sir
Corvane killed with his guards alive" (the guards' half).

## TDD Approach

- RED: F4 has the three guard posts at §H R44's points and passes the kit's helpers. GREEN: the floor.
