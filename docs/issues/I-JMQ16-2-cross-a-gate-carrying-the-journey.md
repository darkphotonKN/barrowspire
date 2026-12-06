---
id: I-JMQ16-2
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-1]
labels: []
title: "FS-JMQ16 slice 2: leave_field { to } crosses into the next field carrying the body, and a journey settles once (game-service)"
---
Implements FS-JMQ16 §B (R6–R12), §C (R14–R17), Decision log D5, D8–D10, D20, D21

**Lane: agent (AFK).** The heart of the FS. Proved with test places here; the dev cellar (slice 4)
gives it a walkable pair.

## Files owned

- `game-server/game-service/internal/game/field_visit.go`: `FieldVisit` generalised into the
  journey (rename the type and its comments to the journey; carries the hub gate it left by,
  `BeganInDevRoom`, the field it is in). A "take body" step (under A's lock: the player entity, its
  held item entities and the journey come out, nothing settles) and an "adopt body" step (under B's
  lock: the same entities go in at the arrival point of B's gate back to A, the journey goes in).
- `game-server/game-service/internal/ecs/manager.go`: adopt an existing entity into a manager
  (keeps its id and components).
- `game-server/game-service/internal/game/session.go` **(hotspot, 4,200 lines; shared with
  I-JMQ16-5)**: only the per-player bookkeeping an adopted body needs (`playerIDToEntitiesID`,
  `playerEntityIDToPlayerID`, tokens). Do not touch the tick loop. **Note 2026-12-05:** an adopted
  body is an arrival and owes B's walls (FS-JMQ16 R30a–R30b); if I-JMQ16-7 has landed, set its
  walls-owed mark in `AdoptBody`, clear it when the body is taken from A, and test A → B → A.
  **Superseded 2026-12-05 (2)** (FS-JMQ16 R30d, D27): there is no walls-owed mark; the crossing's
  `world_entered` carries B's walls (I-JMQ16-7), and `AdoptBody` sets nothing for walls.
- `game-server/game-service/internal/gameserver/fields.go`: `CrossGate` (refusal order
  `not_in_field`, `unknown_gate`, `not_at_gate`, `fallen`; take, adopt, `moveRecordOnConn`; a
  refused move ends the journey in B and settles it); `comeHome` falls back to the journey's hub
  gate (D20); `settleVisit` skips any journey begun in the dev room (D21) instead of keying on the
  field id; the new `errUnknownGate` with words "That way is shut.".
- `game-server/game-service/internal/gameserver/hub.go` **(hotspot)**: the `ActionLeaveField` case
  reads `to`; absent or `hub` is today's `LeaveField`, otherwise `CrossGate`, then `world_entered`
  for B.
- `game-server/game-service/internal/game/service.go`: `PublishFieldVisit` takes the journey (same
  event shape).
- Tests beside each (`field_settlement_test.go`, `publish_field_visit_test.go`, gameserver field
  tests).

## What to Build

`leave_field { to: <field id> }` at a gate to that field moves the player's body, as the same
entities with every component untouched, from field A to field B at the arrival point of B's gate
back to A, and tells the client `world_entered { world_type: "field", field: B }`. No items-service
call and no outbox write. The journey record travels with the body: deaths and XP accumulate across
worlds, its id is the one minted at `enter_field`. It settles once, through the existing outbox
path, only on the road home, a disconnect, `leave_hub` or `enter_hub`, with `field` = the field it
ended in. Every race between those and a crossing settles exactly once and leaves no orphan body. A
monster that was chasing the player in A is left with no target; their piles stay in A.

## Acceptance Criteria

- [ ] `leave_field {}` and `{ to: "hub" }` behave exactly as today (existing tests unchanged).
- [ ] With test places A↔B: a crossing moves the body to B's gate-back arrival point; A holds
      neither the body nor its item entities; B holds both; health, resource, equipment and satchel
      item ids, level, experience and buff/cooldown values are unchanged.
- [ ] A spy items client and a spy settler see no call during a crossing.
- [ ] Refusals in order `not_in_field`, `unknown_gate`, `not_at_gate`, `fallen`, each with message
      and reason.
- [ ] hub → A → B → A → hub writes one settlement: `session_id` = the `enter_field` id, `field` =
      A, deaths and XP summed over A and B, equipment and satchel as at the end.
- [ ] A disconnect in a field with no hub gate settles once and seats the player at the arrival
      point of the hub gate the journey left by.
- [ ] Races: a disconnect, `leave_hub` and `enter_hub` interleaved before, during and after a
      crossing each settle once and leave no body seated for nobody (run under `-race`).
- [ ] A journey begun in the dev test room settles nothing wherever it ends.
- [ ] `make test` passes in `game-server/game-service`.

## Blocked By

I-JMQ16-1.

## Spec Reference

FS-JMQ16 §B R6–R12, §C R14–R17; Acceptance Criteria "Crossing" (except the dev cellar bullet) and
"Journey"; Edge States "Disconnect mid-crossing", "`leave_hub` mid-crossing", "Crossing with a
monster chasing", "Gate destination unknown at runtime"; user stories 1, 6–10, 17, 22, 25, 26, 28.

## TDD Approach

- RED: a gameserver test with two linked test places: enter A from the hub, stand at the gate to
  B, send `leave_field { to: B }`, assert `world_entered` names B and the body's components are
  the same pointers' values.
- GREEN: take/adopt, `CrossGate`, the hub case. Then the settle-once and race tests.
