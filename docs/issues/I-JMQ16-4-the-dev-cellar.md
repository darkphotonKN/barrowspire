---
id: I-JMQ16-4
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-2]
labels: []
title: "FS-JMQ16 slice 4: the dev cellar, two interior worlds under the dev test room joined by a door and stairs (game-service)"
---
Implements FS-JMQ16 §B (R13), §E (R21–R22), Decision log D7, D21, D22

**Lane: agent (AFK).** Gives the browser check (I-JMQ16-10) and the client slices a real door and
real stairs to walk through.

## Files owned

- `game-server/game-service/internal/game/dev_cellar.go` (new): `dev_cellar_1` and `dev_cellar_2`
  as places (900 × 600 px each, a handful of keep-outs, no creatures, no chests), their gates: cellar
  1 back to `dev_test_room` and stairs to cellar 2; cellar 2 stairs back to cellar 1.
- `game-server/game-service/internal/game/field_place.go`: the two `FieldID` constants.
- `game-server/game-service/internal/game/dev_test_room.go`: the dev test room gains its door gate
  to `dev_cellar_1` (gates 300 px or more apart, arrivals outside ranges).
- `game-server/game-service/internal/gameserver/fields.go`: `layOutFields` adds the two cellars
  only when the dev test room is on.
- Tests beside each.

## What to Build

With the dev test room on, a pod builds two more field channels, the cellars, and the dev test room
gets a door down to cellar 1; cellar 1 has stairs on to cellar 2. They pass slice 1's graph check.
A journey begun in the dev room that crosses into the cellars settles nothing. With the room off,
none of it exists.

## Acceptance Criteria

- [ ] Dev room on: the dev room's gates are `hub` and `dev_cellar_1`; cellar 1's are
      `dev_test_room` and `dev_cellar_2`; cellar 2's is `dev_cellar_1`; the graph check passes.
- [ ] Dev room off: no cellar channel and no gate to one; `leave_field { to: "dev_cellar_1" }` from
      any field is refused `unknown_gate`.
- [ ] hub → dev room → cellar 1 → cellar 2 → cellar 1 → dev room → hub writes no settlement and
      leaves the record's level and experience unchanged.
- [ ] `make test` passes in `game-server/game-service`.

## Blocked By

I-JMQ16-2.

## Spec Reference

FS-JMQ16 §B R13, §E R21–R22; Acceptance Criteria "Crossing" (dev cellar bullet), "Journey" (dev
bullet); Edge States "Dev test room off in production"; user stories 3, 5, 27, 28.

## TDD Approach

- RED: a server built `WithDevTestRoom(true)` has field sessions for both cellars and the dev room's
  gate index has `dev_cellar_1`; one built with it off has neither.
- GREEN: the places, the door, the `layOutFields` branch.
