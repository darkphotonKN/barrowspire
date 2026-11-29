---
id: I-9TR4A-1
status: done
implements: FS-9TR4A
blocked_by: [I-KX24C-1, I-KX24C-5]
labels: [ready-for-agent]
title: "FS-9TR4A slice 1: the challenge draw, and the locked reliquary opened by its key"
---
Implements FS-9TR4A §A (R1-R12), §B (R13-R16), §E (R31, R32 reliquary_key, R34)

**Lane: AFK (game-service).** Builds the challenge framework every kind uses, and the reliquary's
key path end to end. Forcing and Pick the Lock are slice 2. **Hotspots:** `dungeon_floor.go` and
`room_contents.go` (I-KX24C-5), `session.go` interact routing, `state_serializer.go` (I-R82P4-1,
I-T60CR-3). Blocked by I-KX24C-1 so the reward-chest row exists when the chest is laid (charter
order: KX24C reward chest → 9TR4A), and by I-KX24C-5 for `dungeon_floor.go`.

## What to Build

- **The draw (R1-R8).** On a floor with stairs, `challengeFloorChance` (0.6) on its own stream
  (`challengeStream`, layout seed ^ stream, depth: as `roomContentsStream`). On a hit, list the kinds
  that fit and pick one uniformly. This slice registers only the reliquary; slices 3 and 4 add their
  kinds to the list. The plan runs after the encounter's and before `planContents`. The challenge room
  becomes a role room (`isRoleRoom`) and the key room a claimed room (`isClaimed`). An ordinary room
  is also neither of a secret shortcut's two rooms (FS-0CQS4 §E R26, its `dungeonFloor` helper from
  I-0CQS4-2). Whichever of this slice and I-0CQS4-2 lands second wires the skip in.
  `challengeFloorChance` and `forcedChallengeKind` join `floorTuning`. A forced kind that does not
  fit logs a warning and lays none. Never the start room, never the top floor, never a fallback floor
  of buildings.
- **No ambush in a challenge room (R12):** `ambushRooms` leaves challenge rooms out.
- **The challenge entity (R11):** a floor entity with `ChallengeComponent{Kind, Chest, KeyCarried, …}`
  (new `components/challenge.go`, a new ecs component type), and `ChallengePieceComponent{Kind,
  Challenge}` for its pieces.
- **`layBetterChest` returns the entity** it laid (R10). Every challenge chest is laid through it.
- **`reliquaryFits(d) (room, keyRoom, ok)` and `layReliquary(d, room, keyRoom) error` (R4, R9):**
  separate functions, callable on any dungeon floor without the draw or a contents plan (the room
  trial, FS-JKGJF, calls `layReliquary` directly). The locked better chest (`Locked` on the
  container, an `AmbushComponent` for slice 2) goes at a fixture spot in `room`, and the
  `reliquary_key` piece at a fixture spot in `keyRoom`. On a missing spot it lays nothing and returns
  an error.
- **The key (R14-R15):** an interact in reach takes it. It leaves the world, the challenge's
  `KeyCarried` is set, and nothing wakes. `d.reliquaryKey() (room int, at point, ok bool)` exposes it
  for FS-0CQS4's clue: false with none or once taken. `d.isChallengeRoom(room) bool` is true for the
  challenge room. I-0CQS4-4 reads both, laying hidden caches and wall clues after the challenge rooms
  and the key, never in a challenge room.
- **The key opens it (R16):** an interact on the locked reliquary with the key carried clears
  `Locked` and starts the usual 1.5 s timed open in the same press. **Without the key in this
  slice**, the interact is refused `reliquary_locked` as a stand-in. Slice 2 replaces that refusal
  with the force, so the reason never reaches the client spec.
- **Wire (R31, R32, R34):** `ContainerState.locked` (omitempty), the key in `seal_pieces` as kind
  `reliquary_key`, `reliquary_key_carried` on the state beside `cage_key_carried`.

## Files expected

- `game-server/game-service/internal/game/challenge.go` (new: draw, plan, fits, entity, key; or split
  `challenge_reliquary.go`), `challenge_tuning.go` (new constants), `seal_tuning.go` (`floorTuning`
  fields only)
- `game-server/game-service/internal/game/dungeon_floor.go` (the plan call), `room_contents.go`
  (`isRoleRoom`, `isClaimed`), `hidden_room.go` (`layBetterChest` returns the entity), `ambush.go`
  (`ambushRooms`), `session.go` (interact routing for the key and the locked chest)
- `game-server/game-service/internal/components/challenge.go` (new), `components/container.go`
  (`Locked`), `internal/ecs` component type constants
- `game-server/game-service/internal/types/game.go` (`ContainerState.Locked`), `types/messages.go`
  (`ReliquaryKeyCarried`), `internal/serializer/state_serializer.go`
- Tests beside each: `challenge_test.go`, a census over seeds, `ambush_test.go`, serializer test
- Not expected: `levelgen` (slice 3), `timed_open.go` (slice 2), any `systems/book*` file

## Acceptance Criteria

- [ ] Over many seeds, about 60% of floors 1..top−1 hold one reliquary. None on the top floor or a
      fallback floor. Never the start room. No floor holds two.
- [ ] With the draw on or off, the floor's other rolls (contents, population, containers) are the
      same for the same seed.
- [ ] The reliquary room rolls no content and holds no monster, container or trap but its chest. The
      key room holds nothing rolled.
- [ ] No ambush spawns in a challenge room.
- [ ] `layReliquary` on a hand-built dungeon floor lays a locked better chest and the key, with no
      `generateDungeonFloor`/`layDungeon`. Given a room with no spot, it lays nothing and errors.
- [ ] Taking the key removes the entity, sets `reliquary_key_carried`, and wakes nothing. It stays
      set after the taker dies.
- [ ] With the key, the interact clears `locked` and starts a 1.5 s timed open. The chest opens as a
      better chest.
- [ ] `d.reliquaryKey()` returns the key's room and spot, and false once taken. `d.isChallengeRoom`
      is true for the reliquary's room only.
- [ ] If I-0CQS4-2's shortcut helper is in the tree, no challenge or key room is a secret shortcut's
      room. If it is not, leave a test-held seam for it to fill.
- [ ] `forcedChallengeKind = reliquary` with `challengeFloorChance` 1 lays one on every fitting floor.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Blocked By

I-KX24C-1 (the reward-chest roll row), I-KX24C-5 (`dungeon_floor.go`, `room_contents.go`)

## Spec Reference

FS-9TR4A §A R1-R12, §B R13-R16, §E R31, R32, R34. User stories 1, 2, 4, 7, 19, 20, 21, 22, 23, 24.
Edge States: no kind fits, key holder dies, opened before the key is found.

## TDD Approach

- RED: `layReliquary` on a fixture floor yields one locked better chest and one key piece. A
  census over 200 seeds keeps the draw share near 0.6 and never picks the start room.
- GREEN: the component, the lay, then the draw and the plan hook, then the interact and the wire.
