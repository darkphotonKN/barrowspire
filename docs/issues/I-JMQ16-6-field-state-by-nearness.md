---
id: I-JMQ16-6
status: done
implements: FS-JMQ16
blocked_by: []
labels: [ready-for-agent]
title: "FS-JMQ16 slice 6: a field sends each player only the monsters, containers, NPCs and lore objects near them (game-service)"
---
Implements FS-JMQ16 §G (R27, R29), Decision log D14, D23

**Lane: agent (AFK).** Walls are slice 7 (they need the client change in the same slice); this
slice leaves a field's walls whole.

## Files owned

- `game-server/game-service/internal/serializer/state_serializer.go` **(hotspot; shared with
  I-JMQ16-7, which follows this one)**: `FormatStateToClientState` applies the existing
  `interestCentres` / `nearAny` cut in a field world to `Monsters`, `Containers`, `NPCs` and
  `SealPieces` (lore objects). Players, gates and walls stay whole. The run branch is unchanged.
- `game-server/game-service/internal/serializer/` tests (a new field interest test beside
  `state_serializer_test.go`; the bench may gain a field case).

## What to Build

In a field world each recipient is sent the monsters, containers (piles, chests, sacks), NPCs and
lore objects within 1600 px of their body in play, else of any body in play; with nobody in play
nothing is cut. Players and gates are always whole. The hub's and a run's state are exactly what
they were.

## Acceptance Criteria

- [ ] In a field, a monster, a pile, an NPC and a lore piece 1700 px from the only body are left out
      and ones 1500 px away are sent; every player and gate is sent regardless.
- [ ] With every body fallen, nothing is cut.
- [ ] Hub and run states for the same entities are unchanged (existing serializer tests pass
      untouched).
- [ ] The cut never shares memory with the backend state's lists (the pool's rule).
- [ ] `make test` passes in `game-server/game-service`.

## Blocked By

None.

## Spec Reference

FS-JMQ16 §G R27, R29; Acceptance Criteria "Nearness" (all but the wall bullets); Edge States "All
recipients fallen in a big field"; user story 18.

## TDD Approach

- RED: a field backend state with one body and a near and a far monster; assert only the near one
  is in that recipient's client state.
- GREEN: widen the culling branch to `WorldTypeField` for those four lists.
