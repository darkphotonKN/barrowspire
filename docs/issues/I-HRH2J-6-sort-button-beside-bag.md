---
id: I-HRH2J-6
status: done
implements: FS-HRH2J
blocked_by: [I-HRH2J-5]
labels: []
title: "FS-HRH2J slice 6: the sort button beside BAG turns sorting on and off and is remembered (game-client)"
---
Implements FS-HRH2J §Change: Sort by type (§A S1–S9, §B S12, §D S18, §E S25, §F S27)

**Lane: agent (AFK).** Client only. Ends with the player pressing a knockout icon right of "BAG"
to sort the bag (and the stash at the chest) and finding the choice kept on the next visit.

## What to Build

- `gearOverlayLayout.ts`: where the button's box goes needs the drawn width of the word "BAG", so
  either a small helper taking that width (`sortBeside(header, wordWidth)`) or a `sort: Rect` on
  `GearPanelLayout` filled from it: a 20 px square, 8 px right of the word's end, centred on the
  word's line, inside the 24 px header row (S2). The grid, the trash, the purse and the hint do not
  move; the existing layout tests stay green.
- New `knockoutSort.ts`: the picture for the shared `knockout.ts` renderer (three bars, each
  shorter than the one above, left edges in line) and its line glyph for where the texture cannot
  be made, as `knockoutTrash.ts` has (S3, ADR-0080). Tokens only.
- `GearOverlay.ts`:
  - draws the button wherever the inventory shows the bag (town plain, stash and forge mode, a
    run, a field), as the trash is drawn and dropped (S1); none by "STASH" (S18);
  - its looks: at rest off; lit under the pointer with a hand cursor; on, lit with a 1 px
    `palette.interactable` rounded outline round its box (S4);
  - "Sort by type" in the item tip's chrome while the pointer rests on it, as the trash's label
    (S5);
  - a left press on it calls slice 5's set method with the other value and plays
    `menu_toggle_on` / `menu_toggle_off`; any other button, and a press with the link modifiers
    held, does nothing; the press never starts a drag (S6). No key (S7);
  - it answers nothing while `inert` (the destroy confirm) or during a drag, and shows no label
    then; a press under another UI piece is not its own (S8); it answers under a status line (S9);
  - after the press the hover is read again from the pointer (S25).
- `gearPieces.ts` / `uiSceneGear.ts`: only what is needed to hand the overlay a way to play the two
  toggle sounds, if the overlay's `wrapper` cannot.

Expected files: `game-client/src/ui/GearOverlay.ts` (+ test), `game-client/src/ui/gearOverlayLayout.ts`
(+ test), new `game-client/src/ui/knockoutSort.ts` (+ test), possibly `game-client/src/ui/gearPieces.ts`
and `game-client/src/ui/uiSceneGear.ts` (+ tests) for the sound. **Hotspot:** `GearOverlay.ts`.

## Acceptance Criteria

- [ ] The button's box is 20 px square, 8 px right of the word "BAG", inside the header row, clear of the count, at 1080 × 720 and 1280 × 720; the grid, the trash, the purse line and the hint are where they were.
- [ ] It draws in the town (plain, stash, forge), a run and a field; not with only the character panel open; there is none by "STASH".
- [ ] Off it is at rest; under the pointer it is lit; on it is lit with its box outlined; where the texture cannot be made its lines draw in the same inks.
- [ ] Resting on it shows "Sort by type"; the label is gone during a drag and while the destroy confirm is open.
- [ ] A left press turns sorting on and both grids redraw sorted; the next press turns it off and both show their lists' order; each press writes `barrowspire_bag_sort` and plays its toggle sound.
- [ ] A right press, a press with the link modifiers held, a press while inert, a press during a drag and a press under another UI piece change nothing; a press on the button never starts a drag and is never the world's.
- [ ] Under a status line the press still toggles.
- [ ] A new overlay built over a store holding `"type"` opens sorted with the button shown on.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

I-HRH2J-5

## Spec Reference

FS-HRH2J §Change: Sort by type: S1–S9, S12, S18, S25, S27; Edge States ("Empty bag or stash", "Two
tabs", "Pressed while the town's load is in flight", "Pressed while a move, equip or destroy is
pending", "Scrolled grid", "Small window", "Texture cannot be made", "World switch or resize while
open", "Character panel alone open"); user stories 1–4, 7, 13, 22–23, 25.

## TDD Approach

- RED: in `GearOverlay.test`, a left press at the button's box with a ring before a sword in the bag redraws the sword in the first cell and writes `"type"` to the store.
- GREEN: the box and the press; then the looks, the label and each case that must answer nothing.
