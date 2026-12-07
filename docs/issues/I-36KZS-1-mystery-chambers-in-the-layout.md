---
id: I-36KZS-1
status: done
implements: FS-36KZS
blocked_by: []
labels: [ready-for-agent]
title: "FS-36KZS slice 1: the dungeon generator carves mystery chambers beside rooms when asked, and proves them (game-service levelgen)"
---
Implements FS-36KZS §B (Requirements 9-16)

**Lane: agent (AFK).** Server work is In under the hidden-escape charter. Pure `internal/levelgen`;
nothing in `internal/game` asks for a chamber yet, so every live floor is unchanged.

## What to Build

- A new `internal/levelgen/chamber.go`: the `Chamber` type (host room, cells, wall row as a
  one-cell-thick `CellRect`, region id, owed or reward) and the named constants
  `ChamberWidth = 3`, `ChamberDepth = 3` (R10).
- `DungeonParams` gains two asks: an owed chamber (bool) and a reward chamber (bool) (R13).
  `DungeonLayout` gains `Chambers []Chamber` (server only, as the roles are) and the shell walls
  with every chamber left rock beside today's `Walls` (R15).
- The fit rule (R11): the wall row on the 3 rock cells behind 3 straight host-floor cells, none a
  doorway nor a shortcut mouth; the chamber and its one-cell ring (bar the host floor at the wall
  row) all rock, inside the grid, 8-adjacent to no walkable cell but the host's floor there, clear
  of the shortcut's passage.
- The host draw (R12): never the start room, the stairs room or a hidden room; at most one chamber
  a room; host uniform among the rooms that can take one, then the spot uniform among the host's
  fitting spots. Draws from a PCG seeded from the attempt seed apart from the layout's own rng
  (R14), so a passing attempt's rooms, edges, regions, doorways, distances, barred rooms and roles
  are untouched.
- Carving (R14): in `buildDungeon` after the secret shortcut, owed first then reward, each its own
  region of kind `corridor` appended last, the shell walls redrawn as `carveShortcut` does. An
  owed chamber with no fitting room fails the attempt (`errInvalidLayout`); a reward chamber with
  none is simply absent.
- `dungeon_validate.go`: assert R9-R14 for every chamber, and that the stairs and hidden rooms are
  still dead ends (R16).
- The 1 000-seed property test (R16): owed asked gives exactly one valid chamber; reward asked
  gives a valid one or none; nothing asked gives the same layout as today for the same seed.

Expected files: new `game-server/game-service/internal/levelgen/chamber.go`, `chamber_test.go`;
`internal/levelgen/dungeon.go` (params, layout fields, `buildDungeon`), `dungeon_validate.go`,
`dungeon_test.go`. Do NOT touch `roles.go` (slice 3 retires the escape roles). Hotspot:
`dungeon.go` (slice 3 edits it after this one).

## Acceptance Criteria

- [x] Asked for an owed chamber, `GenerateDungeon` returns exactly one chamber meeting R9-R14 on every one of 1 000 seeds (attempts without a fit are retried).
- [x] Asked for a reward chamber, it returns one meeting R9-R14 or none; with both asked, they stand in different rooms.
- [x] No host is the start, the stairs or a hidden room; the stairs and hidden rooms stay dead ends behind their barriers.
- [x] Asked for nothing, every seed's layout equals today's.
- [x] On seeds where both pass, a layout with a chamber equals the one without in rooms, edges, the regions before the chamber, doorways, distances, barred rooms and roles.
- [x] The rock-left shell equals the shell of the same layout without the chamber; the carved shell walls the chamber round.
- [x] `make test` (game-service) green.

## Blocked By

None

## Spec Reference

FS-36KZS §B R9-R16; user stories 24, 26, 29.

## TDD Approach

- RED: `chamber_test.go`: a hand-built layout with one room and open rock east of it; asking for a chamber carves a 3 x 3 region whose west row touches 3 of the room's floor cells.
- GREEN: the fit rule, the draw, the carve, then validation and the property test.
