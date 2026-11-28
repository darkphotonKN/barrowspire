---
id: I-4X983-11
status: open
implements: FS-4X983
blocked_by: [I-4X983-4, I-4X983-6]
labels: [blocked]
title: "FS-4X983 slice 11 (Phase A): the creator's preview draws any race, gender and appearance, bareheaded, at ×1.5 (game-client)"
---
Implements FS-4X983 §F (Requirement 34)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. The creator's
controls (race, gender and appearance pickers, step order, the turning preview's timing) are
FS-KHVYR's (I-KHVYR-7): this slice gives `MenuFigure` what they call, including a facing to turn
through all eight.

## What to Build

1. **`MenuFigure` takes an appearance, a facing and a bareheaded option** (race, gender,
   appearance; any of the eight facings; `bareheaded: true`). Bareheaded resolves the male knight's and the archer's (both genders)
   base looks to their preview bodies (I-4X983-6) and hair-on heads; the female knight, the
   wizard and the mercenary are bareheaded already (the female knight by FS-4X983 D2's exception,
   corrected 2026-11-29 for the pick). Changing any pick re-dresses between one frame and the next and recolours.
2. **The creator's preview** uses it, at its ×1.5, with the default appearance until FS-KHVYR's
   controls set one.

## Acceptance Criteria

- [ ] For each class, gender and race, in each of the eight facings, the preview shows the head with its hair and ears, no helm
      or cowl, and both layers aligned at ×1.5 (tests on the resolution; browser check).
- [ ] Changing race, gender, hairstyle, colour or shade updates the preview with no flash of the
      placeholder.
- [ ] The main menu's roster and hero still draw the character in its gear (not bareheaded).
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/src/render/art/menuFigure.ts`, `menuFigure.test.ts`, `animationSelect.ts`
- `game-client/src/scenes/CharacterCreationScene.ts`

## Hotspots

`CharacterCreationScene.ts` (FS-KHVYR's creator slices rewrite it: coordinate), `menuFigure.ts`.

## Blocked By

- I-4X983-4: the recolour.
- I-4X983-6: the knight's and the archer's preview bodies and hair-on heads.

## Spec Reference

FS-4X983 §F R34; Decisions S3; User Stories 9, 10.

## TDD Approach

- RED: `MenuFigure` with `bareheaded` resolves the preview body and a hair-on head for the knight.
- GREEN: the option, the creator's default.
