---
id: I-6J5F3-2
status: done
implements: FS-6J5F3
blocked_by: [I-6J5F3-1]
labels: []
title: "FS-6J5F3 slice 2: talk-only residents in field worlds, told the Elder's way through one shared telling, and Old Mosswick (game-service + game-client)"
---
Implements FS-6J5F3 §B (R11–R18), §D (R25, R27), §E (R33)

**Lane: agent (AFK).** Old Mosswick stands in the open at his hut's middle in this slice; slice 3
builds the hut round him. His look is slice 4; until then he is the default villager.

## What to Build

Server: `FieldLayout` gains `Residents` (name, appearance, point), each created by
`CreateFixedResidentEntity` (function `""`, no wander, no velocity, NPC talk range), its entry type
shared with or generalised from `hubFixedResident`, never copied. `npcs[]` carries them unchanged.
A new tuning constant `ResidentSpawnClearance` (400). Layout tests over every field place: at most
one resident (R13); a resident on reachable ground (R25, flood fill from the hub gate's arrival);
every spawn point at least the clearance from every resident, and for a place with a resident the
constant at least its creatures' largest aggro radius plus `NPCInteractRange` (R27). Tests pin R12:
a monster beside a resident never targets it; an area attack over one leaves it as it was. The
Meadows gains Old Mosswick (`hermit`, at (260, 160)).

Client: the hub's `telling` and its dialogue plumbing (show, pick, close, the card's keys, the bust,
`dialog_open`) move into one module both scenes use (e.g. `src/scenes/telling.ts`); the hub's tests
pass unchanged. A pure residents table (e.g. `src/scenes/fieldResidents.ts`) keyed by exact name:
role, passages, facing; no entry → "They nod, and say nothing." with *Farewell*. Mosswick's starting
telling from §E R33. The field scene draws each NPC as town folk (`folkLook`, idle clip, the ambient
plate `palette.markerHub`, facing from the table), drops one no longer sent, and turns it to the
player while its card is open. The reach module gains residents (within 80): E with a resident
nearest opens its telling, sending nothing. While the card is open movement, attacks, abilities
and E are held; it closes on *Farewell*, Esc, a health drop, falling, the resident leaving the state,
or leaving the world. The field reports its dialogue to the UI bridge as the hub does.

## Files

- `game-server/game-service/internal/game/field_place.go`, `meadows_map.go` **(hotspot)**,
  `hub_map.go` (the fixed resident's entry type only) **(hotspot)**, `factory.go`,
  `common/constants/game.go` (the clearance), the field layout rules test, a combat/monster test.
- `game-client/src/scenes/HubScene.ts` **(hotspot: move-only)**, new `src/scenes/telling.ts`, new
  `src/scenes/fieldResidents.ts`, `src/scenes/fieldReach.ts`, `src/scenes/FieldScene.ts`
  **(hotspot)**, tests beside each (`HubScene.test.ts` unchanged in substance).

## Acceptance Criteria

- [ ] A field channel creates each layout resident as a fixed resident sent in `npcs`; a monster beside one and an area attack over one leave it untouched.
- [ ] Layout tests hold R13, R25 and R27 over every field place; the Meadows holds Old Mosswick.
- [ ] The field draws him as town folk with the ambient plate; E within 80 (nearest wins) opens his telling: *Go on* pages, the last offers only *Farewell*, the first passage every time; nothing is sent; he faces the player while it is open.
- [ ] While open, movement, attacks, abilities and E are held; a hit, a fall, his leaving the state, Esc or *Farewell* close it.
- [ ] The hub's Elder and town folk tell exactly as before through the shared module.
- [ ] `make test` and `make check` green; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-6J5F3-1 (the layout's lists in `field_place.go`, the field's reach module and the field scene's
E: same files, built first).

## Spec Reference

FS-6J5F3 §B R11–R18, §D R25, R27, §E R33; user stories 6–13, 22, 25, 27, 28.

## TDD Approach

- RED: a field built from a layout with one resident sends an `npcs` entry with its name, appearance and position, and a spawn point 300 px from it fails the clearance test.
- GREEN: the layout list and the shared entry; then the telling move (hub tests green first), the residents table, the drawing, the reach and the card's holds.
