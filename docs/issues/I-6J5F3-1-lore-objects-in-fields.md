---
id: I-6J5F3-1
status: done
implements: FS-6J5F3
blocked_by: [I-JMQ16-1]
labels: []
title: "FS-6J5F3 slice 1: lore objects in field worlds, read with E as lore lines, and the Meadows' three (game-service + game-client)"
---
Implements FS-6J5F3 §A (R1–R10), §D (R30, R31), §E (R34)

**Lane: agent (AFK).** One vertical slice across both sides: a lore object nobody can read is
not a behaviour. Foundation for slices 2 and 3 (the layout's lists, the field's E reach).

## What to Build

Server: `FieldLayout` gains `LoreObjects` (key, point). `InitialFieldMapObjects` stands one lore
piece per entry through `CreateLorePieceEntity`, with a new `LoreKind` `lore_object` and a new
`Key` on `LorePieceComponent`; its point is recorded as occupied. `lorePieceState` carries the key
in a new optional `SealPieceState.Key` (`json:"key,omitempty"`). `readLore` answers a
`lore_object` in reach with `{ success: true, reason: "lore_object", key }` to the reader alone; out
of reach, `too_far` as today. The Meadows' layout gains §E R34's three entries. Layout tests over
every field place hold R30 (on reachable ground, outside every gate's range) and R31 (unique keys).

Client: `seal_pieces[].key` on `SealPieceState`. A pure lore table beside `loreCopy.ts` (e.g.
`src/ui/fieldLore.ts`): key → look (an existing baked prop sheet, optional token tint) and line
(text, tone); unknown key → `headstone` and "Weathered past reading.". `loreCopy.ts` routes the
`lore_object` reason to it. The field scene draws each `lore_object` seal piece as its look,
depth-sorted, with the amber interactable mark (the developer's call), and drops one no longer sent.
A pure reach module (e.g. `src/scenes/fieldReach.ts`) picks the nearest of piles, chests, sacks
(from `fieldPiles`, its nearest shared, not copied) and lore objects within their own range (60);
E sends `interact { entity_id }` for a lore object. The field's interact listener says a
`lore_object` reply, or a `too_far` reply to a reading, as a lore line through the UI scene's lore
slot (`this.ui.lore({ world: "field", kind: "say", line })`, as the run does), never a HUD notice;
a reading whose line is showing or queued adds none. A client test holds the table to a
hand-mirrored list of the server layouts' keys.

## Files

- `game-server/game-service/internal/game/field_place.go` **(hotspot: I-JMQ16-1 reshapes
  `FieldPlace` first)**, `meadows_map.go` **(hotspot: shared with FS-X2F2H §Change: A sprawling
  Meadows)**, `factory.go`, `seal.go` (`readLore`), a new field lore file if wanted, tests (a new
  field layout rules test, `meadows_map_test.go`).
- `game-server/game-service/internal/components/seal.go`, `internal/types/game.go`,
  `internal/serializer/state_serializer.go` (`lorePieceState` only) **(hotspot)**.
- `game-client/src/types/gameState.ts`, `src/ui/loreCopy.ts`, new `src/ui/fieldLore.ts`, new
  `src/scenes/fieldReach.ts`, `src/scenes/fieldPiles.ts` (expose its nearest only),
  `src/scenes/FieldScene.ts` **(hotspot: also touched by I-JMQ16-7/-8/-9 and slices 2, 3, 5)**, and
  tests beside each.

## Acceptance Criteria

- [ ] A field channel stands one `lore_object` piece per layout entry with its key; it rides `seal_pieces` with `key`; no other piece carries `key`; the Forest's layout has none.
- [ ] An interact in reach answers the reader alone `{ success: true, reason: "lore_object", key }` and changes no other state; out of reach `too_far`.
- [ ] Layout tests hold R30 and R31 over every field place; the Meadows holds the three §E R34 objects.
- [ ] The field draws each as its table look with the amber mark; an unknown key draws a headstone.
- [ ] E reaches the nearest of piles, chests, sacks and lore objects in range; a reading's reply is a lore line (unknown key "Weathered past reading.", `too_far` "Out of reach. Come closer."), never a HUD notice; a repeat reading of a showing or queued line adds none.
- [ ] The client table holds every server layout key (mirror test).
- [ ] `make test` and `make check` green in `game-server/game-service`; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green in `game-client`.

## Blocked By

I-JMQ16-1 (a field place declares its gates: `FieldPlace` and the Meadows' map change shape first,
and R30 reads every gate's range).

## Spec Reference

FS-6J5F3 §A R1–R10, §D R30–R31, §E R34; user stories 1–5, 13, 19, 21, 25, 27.

## TDD Approach

- RED: a field channel built from a layout with one lore object sends a `seal_pieces` entry of kind `lore_object` with its key; a read in reach replies `reason: "lore_object"` with the key.
- GREEN: the layout list, the kind and key, `readLore`'s case, `lorePieceState`; then the client table, the reach module, the drawing and the line.
