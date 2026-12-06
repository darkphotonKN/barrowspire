---
id: I-T1V3G-9
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1, I-THHST-3]
labels: []
title: "FS-T1V3G slice 9: three patrols drift the Long Boardwalk and both arms (game-service)"
---
Implements FS-T1V3G §E

**Lane: agent (AFK).** Content on FS-THHST's patrol placements; no new mechanism.

## What to Build

In `fen_map.go`, three of the 24 standard spawn points become FS-THHST patrols (R35): one along
the Long Boardwalk, one on each arm, each a closed loop of 3–4 route points on boardwalk or mud
bank, THHST's pauses, rolling from the place's `Creatures` with `StandardElites`.

## Acceptance Criteria

- [ ] The Fen has 21 standard spawn points and 3 patrols; every route point keeps R9's spacing and clearances and is reachable (flood fill).
- [ ] A Fen patrol walks its loop, aggros and fights, and on leash returns to its nearest route point (THHST's tests cover the behaviour; this slice asserts the data).
- [ ] `make test`: no new failures.

## Files expected

- `game-server/game-service/internal/game/fen_map.go` + test (**hotspot**)

## Blocked By

I-T1V3G-1, I-THHST-3 (FS-THHST §D patrol routes).

## Spec Reference

FS-T1V3G §E R35; story 20.
