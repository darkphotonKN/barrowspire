---
id: I-X2F2H-17
status: done
implements: FS-X2F2H
blocked_by: [I-X2F2H-12, "FS-JMQ16 §gates between fields (a field place with several gates, each naming a destination field and its arrival point)", "FS-W7RM2 (the Road's place registered on the pod, with its west gate's arrival point)"]
labels: []
title: "FS-X2F2H slice 17: an east gate from the Meadows to the Wayfarers' Road, with its signpost (game-service + game-client)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK).** Data on FS-JMQ16's gate mechanism. FS-W7RM2's west gate arrives at this
gate's arrival point and this gate arrives at the Road's west arrival: agree the two points with
that slice (constants, no shared code needed).

## What to Build

1. **The gate** (R84, W6): an FS-JMQ16 field gate at the east edge's vertical middle, destination
   the Wayfarers' Road (FS-W7RM2's field id), naming the Road's west arrival; its own arrival point
   just inside it, outside its range.
2. **The hub's way stays** (R85): the west entrance is still the only way to the hub.
3. **Client** (R89): the east edge draws a road leaving the map with a signpost naming the
   Wayfarers' Road (FS-JMQ16's gate label, the display name from the field id); the west gate's
   road home unchanged.

## Acceptance Criteria

- [ ] The east gate is on the east edge at the vertical middle, leads to the Road, its arrival point inside the map and outside its range (server test).
- [ ] Walking into it crosses to the Road; coming back arrives at its arrival point; falling after coming back respawns there (FS-JMQ16's rules, exercised on the Meadows).
- [ ] The west entrance still leads to the hub and nothing else does.
- [ ] The signpost names the Wayfarers' Road (client test).
- [ ] `make test` and the client checks: no new failures.

## Files expected

- `game-server/game-service/internal/game/meadows_map.go`, `meadows_map_test.go` (**hotspot**)
- `game-client/src/render/world/fieldDressing.ts` + test (the east road and signpost), FS-JMQ16's gate-label / display-name table

## Blocked By

- I-X2F2H-12: the bigger map and its clear east-edge spot.
- FS-JMQ16 §gates between fields.
- FS-W7RM2: the Road's place exists on the pod.

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §N R84–R85, §O R89; M4, W6.

## TDD Approach

- RED: the Meadows' place has the east gate to the Road with a valid arrival.
- GREEN: the gate entry, the signpost.
