---
id: I-KHVYR-7
status: done
implements: FS-KHVYR
blocked_by: [I-KHVYR-6]
labels: [ready-for-agent]
title: "FS-KHVYR slice 7: the three appearance pickers and the turning preview on step 2 (game-client)"
---
Implements FS-KHVYR §F (Requirements 27, 29)

**Lane: agent** (game-client). Phase A.

**Hotspots:** `game-client/src/scenes/CharacterCreationScene.ts`;
`game-client/src/render/art/menuFigure.ts` (shared with FS-4X983's later work). Serialize with
I-KHVYR-6.

## What to Build

- **Three appearance pickers** on step 2 (R27): Hairstyle, Hair colour, Skin shade, each stepping
  (and wrapping) through the chosen race's count from the catalogue, labelled "Hairstyle 2 / 3"
  (1-based in the label, 0-based on the wire). They start at the class's backfill picks (R29);
  changing race keeps each pick, held into the new race's range. The picks are what CONFIRM sends.
- **The turning preview** (R27): the step 2 figure turns through the eight facings, one step every
  0.8 s, idle clip. It draws the chosen class's base sheet (`MenuFigure`) until FS-4X983 lands;
  the menu figure gains what it needs to face a given `Facing8` (e.g. `setFacing`), keeping the
  class → sheet rule it shares with the run (FS-2325V §F). The figure ignores race, gender and
  appearance in this slice.

## Acceptance Criteria

- [ ] Each picker steps through its race's count and wraps; the label is 1-based.
- [ ] The pickers start at the class's backfill picks; a race change keeps them within range.
- [ ] CONFIRM sends the picked appearance.
- [ ] The preview turns through all eight facings every 0.8 s on the chosen class's base sheet,
      and stops with the scene.
- [ ] Step 1's plinth figure still faces the viewer as today.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-KHVYR-6 (step 2 exists).

## Spec Reference

FS-KHVYR §F R27 (the pickers and the turning preview), R29 (starting picks, kept across a race
change).

## TDD Approach

- RED: picker model test — stepping hairstyle past 2 on a count of 3 wraps to 0; a race change
  clamps a pick into the new range.
- GREEN: the pickers, then the menu figure's facing and the preview's timer.
