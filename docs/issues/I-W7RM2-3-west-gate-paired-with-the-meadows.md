---
id: I-W7RM2-3
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-1, I-JMQ16-2]
labels: []
title: "FS-W7RM2 slice 3: the Road's west gate, landing in one change with the Meadows' east gate (game-service)"
---
Implements FS-W7RM2 §B (R5–R8, west gate)

**Lane: agent (AFK).** **Lands together with I-X2F2H-17** (the Meadows' east gate): FS-JMQ16 R4's
boot check refuses a field→field gate with no gate back, so neither half can merge alone. One
developer may build both, or the two slices merge in one wave; agree the two arrival constants.

## What to Build

1. **The gate** (R5, R7): an FS-JMQ16 gate at the west road end (mid-west edge), destination
   `gentle_meadows`, range `FieldEntranceRange`, its arrival point just inside it and outside its
   range (R6). The reachability origin (slice 1) becomes, or coincides with, this arrival point.
2. **Quiet arrival** (R8): the test holds no reserved camp site within 600 px and no loose point
   within 400 px of the arrival point.
3. **Round trip test** with I-X2F2H-17 in the tree: cross Meadows → Road arrives at this arrival
   point carrying the body; cross back arrives at the Meadows east gate's own; a fall on the Road
   respawns here (FS-JMQ16's way in).

## Acceptance Criteria

- [ ] Boot passes FS-JMQ16's graph check with both halves present.
- [ ] The round trip and the way-in respawn behave as above (server tests).
- [ ] No other gate on the Road; it names no hub gate.
- [ ] `make test` in `game-server/game-service` passes.

## Files expected

- `game-server/game-service/internal/game/wayfarers_road_map.go` + test
- (with I-X2F2H-17) `meadows_map.go`, a cross-field test beside the FS-JMQ16 crossing tests

## Blocked By

- I-W7RM2-1: the place.
- I-JMQ16-2: crossing a gate into another field.
- Merges with I-X2F2H-17 (not a blocker: a co-landing).

## Spec Reference

FS-W7RM2 §B R5–R8; User Stories 1, 2, 9, 29; Acceptance Criteria 3, 5; Edge States "Dying on the Road", "Two players at one gate".

## TDD Approach

- RED: the Road's place has one gate to `gentle_meadows` whose arrival lies outside its range.
- GREEN: the gate entry; then the round-trip test once I-X2F2H-17 is in.
