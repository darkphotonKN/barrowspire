---
id: I-310T5-7
status: done
implements: FS-310T5
blocked_by: [I-310T5-6]
labels: [ready-for-agent]
title: "FS-310T5 slice 7: hovering a map mark names it, in the normal and enlarged minimap (game-client)"
---
Implements FS-310T5 §D (Requirements 24–25)

**Lane: agent (AFK).** Client only. Blocked by I-310T5-6 (the marks, their seats and
`minimap.ts`).

## What to Build

- The names: one pure table (R25), by object kind, today's fixtures included (e.g. in
  `minimapMarks.ts`, or a `minimapMarkNames.ts`).
- `minimap.ts`: a hit test, the mark whose seated glyph box holds a panel point (the later drawn
  where two would), in the normal and enlarged modes only; none in the overlay.
- A tip (e.g. `src/ui/minimapTip.ts`): the map mode icon's hint look (FS-56CKV D7: the item tip's
  ground, tokens only), left of the map (right edge at the map's left − 6), its middle at the mark's
  height, kept in the view, taking no pointer events.
- `BarrowspireScene.ts` pointer move (~4033): over the map in normal or enlarged, show the hovered
  mark's tip; the map mode icon's hit area wins; the tip goes when the pointer leaves the box, the
  mark drops off, the mode changes or the minimap hides.

Expected files: `game-client/src/ui/minimap.ts` (+ test), `game-client/src/ui/minimapMarks.ts` (or
a new names module) (+ test), new `game-client/src/ui/minimapTip.ts` (+ test),
`game-client/src/scenes/BarrowspireScene.ts` (the pointer-move site only). Hotspots: `minimap.ts`,
`BarrowspireScene.ts`.

## Acceptance Criteria

- [ ] Hovering a mark in normal or enlarged shows its R25 name, left of the map at the mark's height, in the mode hint's look.
- [ ] The overlay shows no tip; over the map mode icon the icon's hint wins.
- [ ] The tip goes when the pointer leaves, the mark drops off, the mode changes or the map hides.
- [ ] The town's and fields' minimap are unchanged.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-310T5-6

## Spec Reference

FS-310T5 §D R24–R25; user stories 40–41.

## TDD Approach

- RED: `minimap.test.ts`: a point inside a seated trap glyph's box in normal mode hits that mark; the same point in the overlay hits nothing.
- GREEN: the hit test, the names, the tip, then the scene's wiring.
