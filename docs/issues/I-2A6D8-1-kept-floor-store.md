---
id: I-2A6D8-1
status: done
implements: FS-2A6D8
blocked_by: []
labels: [ready-for-agent]
title: "FS-2A6D8 slice 1: a left floor is kept in the run's store and restored exactly on return (game-service)"
---
Implements FS-2A6D8 §A, §B, §C (R13–R15, R17–R19), §I R44

**Lane: agent (AFK), server work In under the hidden-escape charter.** game-service only. No wire
change in this slice (the `floor_change` count is kept on the floor component here; it reaches the wire
in I-2A6D8-2).

## What to Build

The floor change stops being "wipe and build". Leaving a floor moves its floor entities out of the
live manager into a per-session **kept-floor store** keyed by depth; arriving on a floor with an
entry restores it; only a floor never visited is built.

- `internal/ecs/manager.go`: one way to re-add an existing `*Entity` (same id) to a manager. Nothing
  else in `ecs` changes.
- New `internal/game/kept_floors.go`: the store (`map[int]*keptFloor` on the Session, its own,
  never shared), holding per floor: the moved entities (same pointers, components as they stand)
  and the per-floor session state as left: `dungeon`, `navGrid`, `floorPool`, `mapWidth/Height`,
  the floor's cell size, `objectOccupiedPlaceAreas`, and the per-floor `exitDoorEntityID` /
  `switchEntityIDs` as they exist when this lands (FS-36KZS may reshape them; keep whatever
  per-floor field exists). A lookup of a kept entity by id (§A R7) for run-wide effects.
- `session.go`: generalise `regenerateFloor` into a floor change to a target depth (up or down;
  this slice drives it up through the stairs as today, and a test drives it down directly).
  Order (§B R10): remove the delver-set effects of §A R5 (book effects incl. the archer's hound,
  projectiles, burning trails, arrow rains); store every other floor entity (the complement of
  `persistentEntityIDs`) and the per-floor state; reset the interaction caches; ready the party
  (`settlePartyOnNewFloor`, unchanged here); then restore the target (re-add entities, put back the
  per-floor state through `setFloorLayout`'s path with the kept layout, a fresh monster AI over
  the kept grid, set depth and cell size, empty its entry, `publishFloorMap`) or `buildFloor` it.
  `applyRequestedFloorChange` still drops a request whose stairs are not in the live manager.
- `components/floor.go`: a `FloorChange` count (1 once the first floor stands, +1 per change;
  renamed from `Arrival` 2026-12-06, FS-2A6D8 §A R8); fix the "only ever goes up" comment.
- FS-36KZS (I-36KZS-3) removes `exitDoorEntityID` / `switchEntityIDs` for a run-level escape plan
  and names one function that sets the escape door's lock from the plan "on every arrival on the
  door's floor". If it has landed, the restore calls that function before the first state is sent
  and stores no door/switch ids; if this lands first, store the two fields and I-36KZS-3 wires its
  function into the restore path.
- Restoring places the party with today's `gatherParty` for now; the exact arrival spot beside the
  stairs lands in I-2A6D8-2.

Expected files: `game-server/game-service/internal/ecs/manager.go`,
`internal/game/{kept_floors,session}.go` (`regenerateFloor`, `applyRequestedFloorChange`,
`persistentEntityIDs`, region ~3898–4060), `internal/game/party_spawn.go` (only if the restore
needs a hook), `internal/game/floor_map.go` (read; touched only if publishing needs a depth
source), `internal/components/floor.go`, tests `internal/game/kept_floors_test.go` (+ an `ecs`
manager test). **Hotspot: `session.go`** (the floor change region). Does not touch
`dungeon_floor.go`.

## Acceptance Criteria

- [ ] Up from floor 2 to 3, then a floor change down to 2: the live manager holds floor 2's
      entities with the same ids and every component value equal to the moment of leaving (a test
      compares them); floor 3 is in the store; the live manager never holds both.
- [ ] A monster left at half health mid-chase, a trap's age, a corpse's burst fuse and an opened
      barrier's nav cells are as left on return; the monster AI paths over the kept grid.
- [ ] A return adds no entity and rolls nothing: container, merchant, fountain, seal, trap,
      encounter, challenge and altar state are unchanged; `buildFloor` runs once per depth per run
      (a test counts it), climbing back up to a visited floor included.
- [ ] Book effects, a hound, a projectile, a burning trail and an arrow rain present at leaving are
      gone on return.
- [ ] The re-published floor map of a restored floor shows its regions as left (an opened hidden
      room stays shown) and is sent before its first broadcast.
- [ ] A floor change request naming stairs on a stored floor is dropped.
- [ ] A timed open in progress at the change ends with nothing; on return the container is as
      before the reach.
- [ ] The floor component's `FloorChange` counts 1, 2, 3 across two changes.
- [ ] `make test`, `make lint` and `make check` in game-service are green.

## Blocked By

None

## Spec Reference

FS-2A6D8 §A R1–R8 (the store, moved entities, kept layout, frozen floors, the lookup, the
floor-change count), §B R9–R12, §C R13–R15, R17–R19, §I R44 (FS-F6F88 R10, R12, R13 as changed); user stories
2–6, 13, 16, 18, 25–28.

## TDD Approach

- RED: `kept_floors_test.go`: a run on floor 2 with a known monster's health set, change up then
  down; assert the same entity id with the same health and position.
- GREEN: the manager re-add, the store, and the generalised floor change.
