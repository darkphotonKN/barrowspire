---
id: I-JMQ16-7
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-6]
labels: [ready-for-agent]
title: "FS-JMQ16 slice 7: a field's walls ride its world_entered, the client keeps them in its store and the field scene draws them from there (game-service + game-client)"
---
Implements FS-JMQ16 §G (R30, R30d–R30f), §H (R35b), Decision log D6, D15, D26, D27 (Amendment
2026-12-05 (2))

**Re-scoped again 2026-12-05 [coordinator ruling 2, charter].** The first re-scope sent the walls
in each recipient's first field state after arrival, tracked by a per-recipient "walls owed" mark.
Code review found that state can be lost: `SeatVisitor`/`AdoptBody` make the body a recipient
before `world_entered` is queued, states and `world_entered` share one per-connection queue, the
field scene subscribes only in `create()` and the socket buffers nothing, so the walls-bearing
state can reach the hub scene or the old field scene, the mark clears, and the field never draws
its walls. The ruling: walls travel in the field's `world_entered`, the client keeps them in its
store (as it keeps a run's floor map, ADR-0060 Decision 3, FS-KE075 §H R40), and the field scene
draws from the store. The walls-owed machinery is removed. The file name is kept (issue ids and
paths never change). The earlier re-scope (walls once per state) and the parked wall-cut patch are
both superseded.

**Lane: agent (AFK).** Server and client.

**Already landed:** the per-world wall-budget test, `TestFieldPlaces_EachWorldKeepsItsWallBudget`
(`internal/game/field_place_test.go`, Forest = `levelgen.ForestParams.WallBudget` = 64). It stays.

## Files owned

- `game-server/game-service/internal/game/session.go` **(hotspot; shared with I-JMQ16-2 and
  I-JMQ16-5)**: remove the walls-owed code (`wallsOwed`, `arrivals`, `oweWallsLocked`,
  `wallsHandedOver`, `wallsOwedLocked`, the broadcast's per-recipient nil-ing). Leave
  `broadcastFullState` as it was before the mark. Keep I-JMQ16-2's `buildMu` and record-write
  changes untouched.
- `game-server/game-service/internal/game/field_visit.go`: remove the `oweWallsLocked` call in
  `AdoptBody`; nothing else.
- `game-server/game-service/internal/game/floor_map.go` (or a small new file in `internal/game`):
  a session method giving a field's walls, whole, as `[]*types.WallState`, false outside a field.
- `game-server/game-service/internal/gameserver/hub.go`: `worldEnteredMessage` adds `walls` for a
  field (every path that sends a field's `world_entered` goes through it: `enter_field`, the
  `leave_field { to }` crossing, `worldEntryMessages`). Hub and run messages unchanged.
- `game-server/game-service/internal/serializer/state_serializer.go`: field states leave `walls`
  out (only the hub's carry them); the hub path stays byte-for-byte the same.
- `game-server/game-service/internal/types/messages.go`: the `ClientGameState.Walls` comment.
- `game-client/src/assets/types/client.ts`: `WorldEnteredPayload.walls?`.
- `game-client/src/types/gameState.ts`: the `ClientGameState.walls` comment.
- `game-client/src/stores/gameStore.ts`: `fieldWalls`, set from the field `world_entered` in
  `setWorld`.
- `game-client/src/utils/class/SocketManager.ts`: pass the payload's walls to `setWorld`.
- `game-client/src/scenes/FieldScene.ts`: read the walls from the store at start; draw ground
  litter, keep-outs and the map's walls from them, never from a state. Keep I-THHST-7's boss-frame
  hook and I-6J5F3-1's lore hook intact.
- Tests beside each.

## What to Build

Server: every `world_entered` for a field carries `walls`, every wall of that world, whole, in
today's `WallState` shape, an empty list when none. It is sent on every arrival: hub → field and
each gate crossing (A → B, B → A). Field states never carry the `walls` key. A respawn sends
nothing. The hub's `world_entered` and states are unchanged; runs are unchanged.

Client: the store keeps the field's walls from its `world_entered` (cleared on entering any other
kind of world). The field scene reads them when it starts and draws them, all together and once,
with its first state; no state's `walls` is read. A re-arrival (the scene restarted on a new
`world_entered`) draws them again.

## Acceptance Criteria

- [ ] Server: the `world_entered` for a field, on `enter_field` and on a crossing (A → B and back
      B → A), carries every wall of that world however far; a field with no walls sends `[]`.
- [ ] Server: no field state carries `walls` (JSON key absent), for any recipient, the arrival's
      first state included; a respawn at the way in sends no walls.
- [ ] Server: the hub's `world_entered` has no `walls`; every hub state still carries the hub's
      walls (existing hub serializer and broadcast tests pass unchanged).
- [ ] Server: the walls-owed code and its tests are gone; `TestFieldPlaces_EachWorldKeepsItsWallBudget`
      still passes.
- [ ] Client: a field `world_entered` puts its walls in the store; a hub or run one empties them; a
      field one without `walls` keeps none.
- [ ] Client: the field scene draws its keep-outs from the store with its first state though no
      state carries `walls`, once; the map's walls are the store's.
- [ ] Client: a re-arrival (scene started again) draws the walls again.
- [ ] The Meadows and the Forest look as before (the walls arrive all at once, as today).
- [ ] `make test` (game-service) and `npm test`, `npm run lint`, `npm run lint:fence`,
      `npx tsc --noEmit` (game-client) pass.

## Blocked By

I-JMQ16-6 (landed; same serializer function). I-JMQ16-2 (crossing) is in the tree; the crossing's
`world_entered` goes through `worldEnteredMessage`, so it carries walls with no change to
`AdoptBody`/`TakeBodyThrough` logic.

## Spec Reference

FS-JMQ16 Amendment 2026-12-05 (2): §G R30 (budget, landed), R30d–R30f, §H R35b, D6, D15, D26, D27;
Acceptance Criteria "Nearness" (`world_entered` and field-state bullets, hub bullets), "Client"
(store and draw bullets); Edge States "A field state reaches the client before its
`world_entered`", "A respawn at the way in", "Two arrivals by one player in a row", "A
`world_entered` held during the boot chain"; user stories 19, 30.

## TDD Approach

- RED (server): `worldEnteredMessage(field)` carries every wall; the hub's has no `walls` key;
  `enter_field` and a crossing each send a field `world_entered` with walls.
- RED (server): a field state serialized for any recipient has `Walls == nil`; a hub state keeps
  its walls.
- RED (client): `setWorld` with field walls keeps them; with hub empties them.
- RED (client): the field scene with walls in the store and states without `walls` draws the
  keep-outs once; restarted, draws them again.
- GREEN: the session's field walls in `worldEnteredMessage`; the serializer leaves field walls out;
  the store field; the field scene reads the store.
