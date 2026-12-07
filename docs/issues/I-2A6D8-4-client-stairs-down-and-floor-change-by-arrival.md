---
id: I-2A6D8-4
status: done
implements: FS-2A6D8
blocked_by: []
labels: [ready-for-agent]
title: "FS-2A6D8 slice 4: the client draws and reaches the stairs down, and changes floor by floor_change either way (game-client)"
---
Implements FS-2A6D8 §G (R36–R38, R40), §H R42, §I R44 (the client's late-frame rule)

**Lane: agent (AFK).** game-client only. Built against the wire FS-2A6D8 §F names (`stairs_down`,
`floor_change`); the fixtures stand in for the server until I-2A6D8-2 lands, which a live demo needs.

## What to Build

- `src/types/gameState.ts`: the run state's `stairs_down?: StairsState[]` and `floor_change?: number`;
  the floor map's `floor_change`.
- Floor change by `floor_change` (§G R38): a broadcast or map with a higher `floor_change` than
  the one held is a floor change (`leaveFloor`, then build the arrived floor with today's climb
  veil and floor card, naming the floor arrived on); one with a lower `floor_change` is late and
  dropped, whatever its floor number. Replace the floor-number rules in `handleGameStateUpdate` (the late-frame check and
  `climbed()` in `src/ui/floor.ts`) and `receiveFloorMap` in `src/stores/gameStore.ts`. A state
  without `floor_change` (an older server) keeps today's floor-number behaviour.
- Stairs down (§G R36–R37): a second `StairsSet` (or a sibling in `src/render/world/stairs.ts`)
  synced from `stairs_down`, drawn with a code-drawn placeholder texture `stairs_down`, readable as
  a way down and distinct from `stairs_up` at a glance (§H R42; art never blocks, the baked prop is
  I-2A6D8-6). The interact key reaches it at `INTERACT_RANGE` and sends the same interact; the
  `party_not_gathered` and out-of-range refusals read as for the stairs up. Hover and the minimap
  name it "Stairs Down" (`src/ui/minimapMarks.ts`); the minimap marks it with a glyph of its own
  (`src/ui/minimap.ts`) once its region is explored. The reveal key outlines it like the stairs up.
- Reappearing entities (§G R40): a kept floor's entities come back by the same ids; each is drawn
  as the broadcast says it stands now, with no fall, open, reveal or spring animation replayed.
  `leaveFloor` already empties the id maps; check every one-shot effect keyed by id (monster
  deaths, chest opens, secret door and mystery wall reveals, trap springs, the switch's and escape
  door's change notices) treats a first sight after a floor change as a baseline.

Expected files: `game-client/src/types/gameState.ts`, `src/stores/gameStore.ts` (+ test),
`src/ui/floor.ts` (+ test), `src/render/world/stairs.ts` (+ test), `src/ui/minimapMarks.ts`,
`src/ui/minimap.ts` (+ tests), `src/scenes/BarrowspireScene.ts` (`handleGameStateUpdate` ~4549,
`leaveFloor` ~5327, the stairs placeholder ~2827 and drawing ~5803, the interact ~3988),
`src/scenes/BarrowspireScene.test.ts`, `src/scenes/floorMapWait.ts` only if it compares floors.
**Hotspot: `BarrowspireScene.ts`**, which FS-36KZS's and FS-544VP's client issues may also edit:
not in the same wave as them.

## Acceptance Criteria

- [x] A `stairs_down` entry draws the placeholder at its position; the interact key in range sends
      `interact` with its `entity_id`; a `party_not_gathered` refusal reads as for the stairs up.
- [x] Hover and the minimap say "Stairs Down"; the minimap draws its own glyph once its region is
      explored.
- [x] A state with a higher `floor_change` and a lower `floor` leaves the old floor and builds the new
      one with the climb's veil and floor card; a state or map with a lower `floor_change` is dropped.
- [x] `receiveFloorMap` keeps a map with a higher `floor_change` for a lower floor and drops one
      with a lower `floor_change`.
- [x] A returned-to floor's dead monster draws as a corpse, an opened chest open, a sprung trap
      sprung, an opened secret door open, with no animation replayed.
- [x] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` are green.

## Blocked By

None (built against FS-2A6D8 §F; a live demo needs I-2A6D8-2).

## Spec Reference

FS-2A6D8 §G R36–R38, R40, §H R42, §I R44 (the late-frame rule replaced); user stories 7, 9, 10,
12, 22.

## TDD Approach

- RED: `floor.test.ts`: a floor change is a higher `floor_change`, a lower `floor` included; a
  lower `floor_change` is late.
- GREEN: the `floor_change` comparison, threaded through the store and the scene.
