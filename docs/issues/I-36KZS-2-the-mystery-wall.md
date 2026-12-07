---
id: I-36KZS-2
status: done
implements: FS-36KZS
blocked_by: [I-36KZS-1]
labels: [ready-for-agent]
title: "FS-36KZS slice 2: a mystery wall over each chamber, detected within 2 cells, opened by a 5 s timed interact, the chamber hidden until then (game-service)"
---
Implements FS-36KZS §C (Requirements 18-25)

**Lane: agent (AFK).** Server work is In under the hidden-escape charter. Built and tested through an
injected `dungeonGenerator` that returns a layout with a chamber; slices 3 and 4 make live floors
ask for one.

## What to Build

- `internal/components/seal.go`: `BarrierMysteryWall BarrierKind = "mystery_wall"`.
  `internal/components/timed_open.go`: `TimedTargetShift TimedTargetKind = "shift"`.
- New `internal/game/mystery_wall.go`: `MysteryWallDuration = 5.0`; laying a `mystery_wall` barrier
  over each chamber's wall row (`layBarrier`) with a `DetectableComponent` whose spots are the wall
  cells' centres (not `Sensed`, so the 2-cell `DetectionSystem` radius), concealing everything that
  stands in the chamber by it (`conceal`, R21); the reach (shut: start a `shift` timed interact;
  open: quiet `door_open`); the open on completion: open the barrier, unconceal, `publishFloorMap`
  and `sendFloorMap` (R23), as `openSecretDoor` does.
- Route it: `reachBarrier` (`seal.go`) sends a mystery wall to the new reach; `advanceTimedOpens`
  (`timed_open.go`) dispatches `TimedTargetShift`.
- The floor map while shut (R22): `shownRegions` (`hidden_room.go`) leaves out a shut chamber's
  region; the floor map's walls (`floor_map.go`) are the layout's rock-left shell while a chamber is
  shut and the carved shell once it opens, while collision keeps the carved shell plus the barrier.
  Verify the serializer sends barriers by detection, not by kind (`internal/serializer`).
- Keep it clear (R24): `newDungeonFloor` marks the host floor cells before each wall row as doorways
  (as it marks a shortcut's mouths); every placement keeps out of chamber regions
  (`dungeon_population.go` corridor segments, as `isPassageRegion` does; hidden caches, wall clues,
  traps and containers through the doorway mark and the region).
- Leave it alone (R25): confirm `isSecretDoor` keeps book reveals and the Cutthroats' tip off it;
  wall clues never target it.
- `layDungeon` (`dungeon_floor.go`) lays the mystery walls after any fixture that stands in a
  chamber (slices 3 and 4) and before the containers.

Expected files: new `game-server/game-service/internal/game/mystery_wall.go`, `mystery_wall_test.go`;
`internal/components/seal.go`, `internal/components/timed_open.go`; `internal/game/seal.go`
(`reachBarrier`), `timed_open.go` (`advanceTimedOpens`), `hidden_room.go` (`shownRegions`),
`floor_map.go`, `dungeon_floor.go` (`newDungeonFloor`, `layDungeon`), `dungeon_population.go`;
possibly `wall_clue.go` and `internal/serializer/state_serializer.go` (only if barriers are filtered
by kind). Hotspots: `dungeon_floor.go`, `timed_open.go`.

## Acceptance Criteria

- [x] Until a delver's body centre is within 160 px of a wall cell's centre: the barrier is not serialized, the chamber's region is not on the floor map, nothing in the chamber is sent, and the floor map's walls equal the rock-left shell.
- [x] From that tick the barrier is sent to every member, for the floor's life.
- [x] An interact in reach on a detected shut wall starts a 5 s `shift` timed interact; moving, a hit, attacking, leaving reach, going out of play and a floor change each cancel it.
- [x] Two delvers working it: the first to complete opens it once; the other's ends that tick.
- [x] On completion bodies and monster paths pass, the concealed things are sent, and every member gets the floor map again with the chamber's region and the carved shell.
- [x] An open wall is refused quietly with `door_open`; a concealed thing is not found; Far Hand cannot target the wall.
- [x] The host cells before the wall row and the chamber hold nothing the floor build places; no monster spawns in a chamber.
- [x] Book reveals and the Cutthroats' tip never touch a mystery wall; no wall clue points at one.
- [x] `make test` (game-service) green.

## Blocked By

I-36KZS-1 (the layout's chambers and rock-left shell)

## Spec Reference

FS-36KZS §C R18-R25; user stories 8-14, 22, 23.

## TDD Approach

- RED: `mystery_wall_test.go`: a floor from an injected layout with one chamber; a delver 3 cells off sees no barrier in the serialized state; at 2 cells the barrier appears.
- GREEN: lay, detect, conceal; then the timed interact, the open, the floor map and the clear cells.
