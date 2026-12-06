---
id: I-94CK3-7
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-1, I-94CK3-4, I-JMQ16-2, I-JMQ16-3]
labels: []
title: "FS-94CK3 slice 7: Castle Varnhold's first floor, the Great Hall, composed from the kit and entered by the gatehouse door (game-service)"
---
Implements FS-94CK3 §A (R1, R3, R5, R6), §F (R27 entry door, R28, R32, R33), §B R13–R14 (per floor), §K R60–R61 (F1)

**Lane: agent (AFK).** The first floor proves the kit end to end; floors 2–4 (slices 8–10) are content
in the same file. F1's up stair lands with F2 (slice 8): a stair to a world that does not exist
fails boot. The north-corridor patrol is slice 12: keep its line clear.

## What to Build

- **The floor** (R1, R28): `FieldVarnholdHall FieldID = "varnhold_hall"` in `varnhold_floors.go`,
  2 400 × 1 800, its plan from the kit as §F R28 lays its cells and doors (the store sealed), the
  pillars, high table, long tables and altar dais as hall furniture rects; added to `FieldPlaces`.
- **Numbers** (R32): levels 15–16, `FieldStatFactor`, drop 0.75, respawn 240 s, creature table the
  undead knight alone, `VarnholdElitePrefixes`; chests in the vestry and guardroom restocking at 600 s.
- **Posts** (R28): 9 posts as §F R28 places them (high table ×2, barracks A ×2, barracks B ×1 elite,
  chapel ×1 + 1 elite, kitchens ×2); none in a stair hall.
- **The castle door** (R3): the Barrens' gatehouse door gate at (2 800, 2 700) → F1's entry arrival
  (1 200, 1 580); F1's entry door at (1 200, 1 760) → the Barrens' castle-door arrival (2 800, 2 880).
- **Golden** (R60): F1 joins `varnhold.golden.json` (size, rects by kind, gates and arrivals,
  furnishing slots).

## Acceptance Criteria

- [ ] F1 is built at boot; its cells tile, its flood from the entry arrival reaches every non-sealed
      cell and not the store; ≤ 120 rects (count logged); clearances hold (slice 1's helpers).
- [ ] The door pair passes FS-JMQ16 R4; each arrival ≥ 100 px outside its gate's range.
- [ ] Barrens → F1 → Barrens carries the body with no settlement; a fall on F1 after entering by the
      door rises at the entry arrival (FS-JMQ16 respawn at the way in).
- [ ] 9 knights spawn as `undead_knight`; the two elite posts are always elite with a Varnhold prefix.
- [ ] `make test` in `game-server/game-service`: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/varnhold_floors.go` (new) + `varnhold_floors_test.go`
- `game-server/game-service/internal/game/barrens_map.go` (the door gate)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: `FieldPlaces`)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: interior constants)
- `varnhold_golden_test.go`, `varnhold.golden.json` (generated)

## Blocked By

- I-94CK3-1: the floor kit.
- I-94CK3-4: the Barrens, for the door's other side.
- I-JMQ16-2: crossing a gate carrying the journey.
- I-JMQ16-3: respawn at the way in.

## Spec Reference

FS-94CK3 §A R1, R3, R5–R6, §F R27–R28, R32–R33, §K R60–R61; D6–D8, D11, D15; User Stories 11, 12,
15, 17, 18, 20; Edge State "Death on F1 after arriving from the Barrens".

## TDD Approach

- RED: `VarnholdHall()` passes the kit's tiling, flood, budget and clearance helpers. GREEN: the plan.
- RED: crossing Barrens → F1 lands at (1 200, 1 580). GREEN: the door pair.
