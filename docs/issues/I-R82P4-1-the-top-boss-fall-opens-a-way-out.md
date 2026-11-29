---
id: I-R82P4-1
status: done
implements: FS-R82P4
blocked_by: []
labels: [ready-for-agent]
title: "FS-R82P4 slice 1: the top boss's fall opens a way out, broadcast, and stepping through escapes"
---
Implements FS-R82P4 §A (R1-R6), §B (R7-R9), §C (R10-R16), §D (R17)

**Lane: AFK (game-service).** No client change; slice 2 draws it. No schema, no HTTP contract,
never the matchmaker or match_queue. **Hotspot:** `internal/game/session.go` (the interact
handler only), shared with other charter items; keep the new logic in its own file.

## What to Build

The boss the top floor places in the demon's stead (its champion, or Daa'gon on a Master Spire) is
marked when it is made, on both the dungeon path and the floor-of-buildings path, and the mark
rides its kill record. A new kill consumer, subscribed for runs beside `monsterDrops`, opens one way
out on the tick a marked boss dies, whoever dealt the blow, at most once a run. The way out stands
`WayOutOffset` (96 px) from the fall point in the first walkable of N, NE, E, SE, S, SW, W, NW (an
open dungeon cell; on a floor of buildings, in-map ground clear of buildings), else on the fall
point. It never moves, never closes, never collides.

An interact with it in reach calls `handlePlayerEscape`, the escape door's own call, so settlement,
the escaped count, the run result, XP and `match.ended` follow unchanged (and FS-T60CR's banking
later, with no change here). Out of reach replies "too far away to interact"; out-of-play
delvers are refused as every interact is; it keeps no per-target cooldown, so several delvers can
step through on one tick. `farHandWorks` refuses it by name beside the stairs and escape door.

The game state gains `way_out` (`{entity_id, position}`), absent until it opens, then every tick to
every recipient of the run's state, dead and escaped included; `escape_doors` is untouched.

## Files expected

- `game-server/game-service/internal/components/way_out.go` (new: `WayOutComponent`) and
  `internal/ecs/entity.go` (`ComponentTypeWayOut`)
- `game-server/game-service/internal/components/monster.go` (the top-boss mark), `internal/game/factory.go`
  (`MonsterConfig` carries it), `internal/systems/combat.go` (`KillRecord` and `recordKill` carry it)
- `game-server/game-service/internal/game/monster_population.go` (`rollDemon`'s top-floor result is marked)
- `game-server/game-service/internal/game/way_out.go` (new: the kill consumer, `WayOutOffset`, the compass
  placement, the interact branch's body) and `way_out_test.go`
- `game-server/game-service/internal/game/session.go` (subscribe the consumer for runs; the interact handler's
  `isWayOut` branch calling into `way_out.go`)
- `game-server/game-service/internal/game/class_book_far_hand.go` (`farHandWorks` refuses the way out) and its test
- `game-server/game-service/internal/types/game.go` (`WayOutState`), `internal/types/messages.go`
  (`ClientGameState` / backend state `WayOut *WayOutState` with `json:"way_out,omitempty"`)
- `game-server/game-service/internal/serializer/state_serializer.go` (emit it; reset it with the rest) and its test
- Not expected: `internal/matchmaker`, `internal/match_queue`, `cmd/server/main.go`, any migration,
  `api-gateway`, any client file

## Acceptance Criteria

- [ ] FS-R82P4 §Acceptance Criteria "Server (`game-service`)", every box.
- [ ] A contract mark (`Champion: true`) dying opens none: the mark, not the `Champion` flag, decides.
- [ ] An escape through the way out leaves the escape door's lock and open state as they were.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

None

## Spec Reference

FS-R82P4 §A R1-R6, §B R7-R9, §C R10-R16, §D R17; user stories 1-8, 11-19, 21; Edge States: the
last delver dying on the kill tick, mid-reconnect, the boss against a wall, the escape door still
locked, the dev test room and room trial.

## TDD Approach

- RED: a kill record for the marked top boss given to the consumer leaves one way out entity 96 px
  north of the fall point on an open floor; a second record leaves still one.
- GREEN: the mark on `rollDemon`'s top-floor result, through `MonsterConfig`, `MonsterComponent`
  and `KillRecord`; the consumer; the compass placement.
- RED: an interact in reach escapes the delver (`Escape` true, settled); out of reach is refused.
- GREEN: the interact branch calling `handlePlayerEscape`; the Far Hand refusal; the serializer.
