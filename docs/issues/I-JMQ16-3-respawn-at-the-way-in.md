---
id: I-JMQ16-3
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-2]
labels: []
title: "FS-JMQ16 slice 3: a fallen player rises at the way in they entered this world by (game-service)"
---
Implements FS-JMQ16 §D (R18–R20), Decision log D11

**Lane: agent (AFK).**

## Files owned

- `game-server/game-service/internal/game/field_visit.go`: record the body's way in on seating
  from the hub (the place's hub-gate arrival) and on adopting from a crossing (B's gate-back
  arrival); drop it when the body leaves.
- `game-server/game-service/internal/game/field_death.go`: rise each fallen body at its own way in.
- `game-server/game-service/internal/systems/field_respawn.go`: the respawn system takes a point
  per body (a lookup by entity) instead of one arrival point.
- `game-server/game-service/internal/gameserver/fields.go`: the `fallen` words become "You have
  fallen. You will rise where you came in."
- Tests: `field_death_test.go`, `systems/field_respawn` tests.

## What to Build

Each body in a field remembers the arrival point it entered that world at. When it falls it rises
there after 3 s at full health and resource, as it rises at the entrance today. Entering from the
hub, that is the hub gate's arrival point, so nothing changes for today's fields.

## Acceptance Criteria

- [ ] Entering from the hub and falling: rises at the hub-gate arrival point after 3 s, full health
      and resource (existing field death tests unchanged).
- [ ] Entering B from A and falling: rises at B's gate-to-A arrival point; crossing on to C and
      falling there: rises at C's way in.
- [ ] Two players in one world with different ways in each rise at their own.
- [ ] The `fallen` refusal's message is the new line.
- [ ] `make test` passes in `game-server/game-service`.

## Blocked By

I-JMQ16-2.

## Spec Reference

FS-JMQ16 §D R18–R20; Acceptance Criteria "Way in"; Edge States "Crossing while fallen"; user
stories 11, 12, 21.

## TDD Approach

- RED: two linked test places; cross A→B, kill the body in B, step 3 s, assert it stands at B's
  gate-to-A arrival point.
- GREEN: the per-body way in and the respawn system's lookup.
