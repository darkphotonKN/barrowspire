---
id: I-2A6D8-5
status: done
implements: FS-2A6D8
blocked_by: [I-2A6D8-4]
labels: [ready-for-agent]
title: "FS-2A6D8 slice 5: each floor's explored fog is kept for the run and shown again on return (game-client)"
---
Implements FS-2A6D8 §G R39, R41, §I R45

**Lane: agent (AFK).** game-client only. No wire change.

## What to Build

- The run scene keeps each floor's `Exploration` for the run being played, by floor number:
  `leaveFloor` keeps the left floor's exploration before `dropDungeon`; `enterDungeon` for a floor
  with a kept exploration carries it onto the re-sent map's grid with `Exploration.carried` (as a
  secret door's re-sent map is carried today), so every region explored before is explored at
  once and the minimap shows it. A floor never visited starts unexplored, as today.
- The memory belongs to the run's session: it is dropped when the scene leaves that run (a new
  session id, the hub, a field) and on a fresh scene; a reconnect starts over, as today.
- Update the module comment of `src/render/world/exploration.ts` ("a new floor map ... starts
  over") to the new rule.
- Done-state includes **`game-client/CONTEXT.md` "Fog of war"**: replace "reset on reconnect and
  on a floor change" with: kept per floor for the run, reset on reconnect (and a fresh scene) only.

Expected files: `game-client/src/scenes/BarrowspireScene.ts` (`leaveFloor` ~5327, `enterDungeon`
~4877, `dropDungeon` ~4897), `src/render/world/exploration.ts` (comment; a pure helper for the
per-floor memory may live beside it, with its test), `src/scenes/BarrowspireScene.test.ts`,
`game-client/CONTEXT.md` ("Fog of war" entry only). **Hotspot: `BarrowspireScene.ts`** (after
I-2A6D8-4, same regions). `CONTEXT.md` may be edited by sibling FSs' issues: one writer at a time.

## Acceptance Criteria

- [x] Explore part of floor 2, change to floor 3 (arrival up), change back to floor 2: every region
      explored before is `explored` at once and the minimap draws them; floor 3 starts unexplored
      on its first visit.
- [x] A secret door opened before leaving: the returned map's new regions carry the kept
      exploration (the opened room as it was seen).
- [x] A new session (another run) starts every floor unexplored; a fresh scene starts over.
- [x] `game-client/CONTEXT.md` "Fog of war" says fog is kept per floor for the run and resets on
      reconnect only.
- [x] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` are green.

## Blocked By

I-2A6D8-4 (floor change by `floor_change`, so a return is seen as a floor change).

## Spec Reference

FS-2A6D8 §G R39 (per-floor fog kept for the run), R41 (CONTEXT.md), §I R45 (FS-SRA9J §B.6 as
changed); user story 11.

## TDD Approach

- RED: a scene test: explore region A on floor 2, arrive on 3, arrive on 2 again: assert A is
  `explored`.
- GREEN: the per-floor memory kept on leave and carried on enter.
