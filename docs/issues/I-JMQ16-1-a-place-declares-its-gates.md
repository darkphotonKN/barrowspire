---
id: I-JMQ16-1
status: done
implements: FS-JMQ16
blocked_by: []
labels: [ready-for-agent]
title: "FS-JMQ16 slice 1: a field place declares a list of gates, and boot refuses a broken gate graph (game-service)"
---
Implements FS-JMQ16 §A (R1–R5), Decision log D3, D18, D19

**Lane: agent (AFK).** Foundation for every other server slice. No player-visible change.

## Files owned

- `game-server/game-service/internal/game/field_place.go`: `FieldPlace` loses `Entrance`,
  `EntranceRange`, `Arrival` for a `Gates []FieldGate` (position, range, destination, arrival in
  its own world); `HubGate` stays. `InitialFieldMapObjects` places and indexes every gate.
- `game-server/game-service/internal/game/factory.go`: `CreateFieldEntranceEntity` becomes a
  field-gate factory taking a destination and an arrival.
- `game-server/game-service/internal/game/meadows_map.go`, `forest_map.go` (or wherever
  `ForlornForest()` is built), `dev_test_room.go`: each place declares its one hub gate at today's
  numbers.
- `game-server/game-service/internal/game/field_death.go`, `field_visit.go`: read the hub gate's
  arrival where they read `place.Arrival` (behaviour unchanged; slice 3 replaces the respawn point).
- `game-server/game-service/internal/game/field_gates.go` (new, if wanted): the graph check.
- `game-server/game-service/internal/gameserver/fields.go`: `layOutFields` runs the graph check over
  the laid-out places and fails boot on it.
- Tests beside each.

## What to Build

A place's gates become data: a list, each gate with where it stands, its range, its destination
(`hub` or a field id, as a `components.GateDestination`) and its arrival point in its own world.
The Meadows, Forest and dev test room keep their single hub gate, same position, range and arrival
point. Every gate is placed as an entity, recorded as occupied space and indexed in `gateIndex` as
the entrance is today. At boot, before any channel is built, a check over every laid-out place
rejects: a field→field gate with no gate back in its destination; a destination that is neither
`hub` nor a laid-out field; an arrival point inside its own gate's range; two gates in one world to
one destination. A failure is an error naming field and gate; `NewServer` fails as it does for an
unbuildable Forest.

## Acceptance Criteria

- [ ] The Meadows, Forest and dev test room each declare exactly one gate, to `hub`, at today's
      position, range and arrival point; `enter_field`, `leave_field`, respawn and every existing
      gate/field test pass unchanged.
- [ ] A test place with two gates gets two gate entities, both indexed and both in the state's
      `gates` with their destinations.
- [ ] The graph check rejects each of the four broken shapes with an error naming field and gate,
      and accepts a valid two-field linked pair.
- [ ] `make test` passes in `game-server/game-service` (lint and check included).

## Blocked By

None.

## Spec Reference

FS-JMQ16 §A R1–R5; Acceptance Criteria "Gates"; Edge States "Arrival point inside its gate";
user stories 2, 24, 29.

## TDD Approach

- RED: a test laying out two test places A↔B with paired gates and asserting both gates are indexed
  in A; a test that an unpaired A→B gate fails the graph check.
- GREEN: the `Gates` list, the factory, and the check in `layOutFields`.
