---
id: I-310T5-6
status: done
implements: FS-310T5
blocked_by: []
labels: [ready-for-agent]
title: "FS-310T5 slice 6: the minimap marks the floor's found objects, a glyph per family, and their gallery card (game-client)"
---
Implements FS-310T5 §C (Requirements 16–23), §E (Requirement 27)

**Lane: agent (AFK).** Client only.

## What to Build

- A pure module (e.g. `src/ui/minimapMarks.ts`): this broadcast's state → the marks R16 lists
  (traps at their cell's middle, seal pieces, barriers at their cells' middle, the fountain, the
  hallowed altar, the tome, the altar, cages, the cage key lying, hidden caches), each with its
  family and its place, plus today's fixtures. Never monsters, NPCs, the merchant, chests (the locked
  reliquary included), drop piles, unknown kinds (`knownTrap`, `knownSealPiece`, `knownBarrier`).
  `revealed: true` on a trap or barrier makes it told (R17).
- `minimap.ts`: `MinimapFixture` / `MapMarkKind` gain the families; `minimapContent`'s region rule
  places a piece whose cells lie in no region by a neighbouring cell (R17); `GLYPH_ART` gains one
  7 × 7 glyph per family (R18), drawn by `glyphRects` at every mode's scale; non-interactable
  families (trap, pit) ink in an existing non-amber token, the rest `palette.interactable` (R19); the
  run's seat layout spreads overlapping marks as `spreadSeats` does (R20), today's fixtures first;
  the marks redraw only when a mark's kind or place changes (R21). `WorldMinimap` and the town's
  and fields' marks are untouched (R23).
- `BarrowspireScene.ts` `showMinimap` (~5085) builds its fixtures from the new module.
- Dev gallery: `families.ts` (and its test) gains `map-marks`; a card shows every run glyph,
  today's four and the new families, at the normal and enlarged scale through the minimap's own
  glyph drawing, each named.

Families, art and inks are the developer's call (charter C2), judged on the card. Art never blocks:
ship a plain starting glyph rather than wait.

Expected files: new `game-client/src/ui/minimapMarks.ts` (+ test); `game-client/src/ui/minimap.ts`,
`minimap.test.ts`; `game-client/src/scenes/BarrowspireScene.ts` (`showMinimap` only);
`game-client/src/dev/gallery/{families.ts,families.test.ts}`, a new gallery panel or sheet for the
map marks (e.g. `mapMarks.ts` + `MapMarksPanel.tsx`) and its registration in `Gallery.tsx`.
Hotspots: `minimap.ts`, `BarrowspireScene.ts`.

## Acceptance Criteria

- [ ] The marks function returns a mark per R16 object in a seen region or told, and none for the excluded kinds; a shut secret door or shortcut beside a seen region is marked; a revealed trap or barrier anywhere.
- [ ] An object no longer sent drops off; a moved block moves its mark; the layer redraws only on a change.
- [ ] Every new glyph's rects lie in its box with whole-px edges at render scales 1, 1.5 and 2; trap and pit ink non-amber.
- [ ] Overlapping run marks stand side by side; the town's and fields' minimap tests pass unchanged.
- [ ] `families.ts` lists `map-marks`; its card shows every run glyph at both scales; registry and families tests pass.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-310T5 §C R16–R23, §E R27; user stories 29–39, 42–43, 45.

## TDD Approach

- RED: `minimapMarks.test.ts`: a state with a detected trap in an explored region and a monster gives one trap mark and nothing for the monster.
- GREEN: the module, then the glyphs, the layout, the scene, the gallery card.
