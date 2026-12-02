---
id: I-DQ0VV-3
status: done
implements: FS-DQ0VV
blocked_by: []
labels: [ready-for-agent]
title: "FS-DQ0VV slice 3: the trash beside the bag and dragging a bag item onto it (game-client)"
---
Implements FS-DQ0VV §A (Requirements 1–6), §B (Requirements 7–15), §G R39

**Lane: agent (AFK).** Client only. Ends at a drop on the trash handing the item to a hook the
confirm (I-DQ0VV-4) fills; until then a free item's drop does nothing visible.

## What to Build

- `gearOverlayLayout.ts`: `GearPanelLayout` gains `trash: Rect`, one cell, one gap right of the last
  shown row's last cell (past the scroll bar while the rows scroll), centred on that row
  (`trashBeside()`). The grid does not move: its place and cell size are as without the trash; the
  trash may stand in the panel's inner padding, keeps 4 px off the panel's outer edge, and shrinks
  where that room is short of a cell (R2). 1080 × 720 and 1280 × 720 keep 44 px cells (existing
  C13 tests stay green; at 1080 × 720 there are 53 px right of the grid against 48 needed).
  *(Amended 2026-12-02, owner, FS-DQ0VV R2; was: "The grid and the trash are centred across the
  inner width together; the cell's width bound counts six columns plus the trash (R2).")*
- New `knockoutTrash.ts`: a lidded refuse bin picture for the shared `knockout.ts` renderer, at rest
  in `BRONZE`, lit toward `palette.interactableBright` while a dragged item is over it (R3–R4,
  ADR-0080). Tokens only; `npm run lint:fence` stays green.
- `GearOverlay.ts`:
  - draws the trash in a run, in the hub (plain, stash and forge mode) and in a field world
    (R1, R6) *(amended 2026-12-02; was: "never in a field world (the overlay's `world`)")*;
  - the trash's label "Drag an item here to destroy it." in the item tip's chrome on a rest with no
    drag (R5);
  - the drag: left press, link modifiers not held, on a bag item, then a move past
    `DRAG_THRESHOLD` (6 logical px) with the button down; a ghost of the icon at ~0.6 alpha follows
    the pointer; the source cell faint; tips and ring hidden; the drag owns the pointer until it
    ends so nothing reaches the world (R7–R9, R15);
  - release over the trash → the pre-checks (R11: `listed` / `settling` → "A listed item cannot be
    destroyed."; hub `inRun` → `IN_RUN_NOTICE`, through the existing `mayX` / notice path), then
    a new hook, e.g. `onDestroyAsk?(item)`; anywhere else → nothing (R10);
  - no drag under a status line, nor of an item marked pending (R12); a `markDestroying(id)` /
    clear API that draws an item faint and inert while its destroy is pending, for slices 5–6;
  - the drag ends silently on close, relayout, world leave, the item leaving the bag, window blur,
    or the menu opening (R13);
  - right-click, `E`, Shift-compare, the link press and a plain left click unchanged (R14).
- `stash.ts` (or beside the other notices): `LISTED_DESTROY_NOTICE = "A listed item cannot be destroyed."`.

Expected files: `game-client/src/ui/GearOverlay.ts` (+ test), `game-client/src/ui/gearOverlayLayout.ts`
(+ test), new `game-client/src/ui/knockoutTrash.ts` (+ test), `game-client/src/ui/stash.ts`.
**Hotspot:** `GearOverlay.ts`.

## Acceptance Criteria

- [ ] The layout puts the trash right of the last shown cell on its row, inside the panel and 4 px off its outer edge, clear of the purse row and the hint, at 1080 × 720, 1280 × 720 and a small window; the grid's place and cell size are as without the trash (44 px at the two common sizes); on a small window the trash shrinks, the grid does not move. *(Amended 2026-12-02; was: "inside the inner width … cells stay 44 px at the two common sizes", under the centred block.)*
- [ ] The trash draws in the hub, stash mode, forge mode, a run and a field world. *(Amended 2026-12-02; was: "not in a field".)*
- [ ] Press + move past 6 px on a bag item drags a ghost; under 6 px it is a plain click; a worn slot, stash cell, anvil or empty cell drags nothing; Ctrl+Alt / Cmd+Option press links and never drags.
- [ ] Over the trash the knockout lights; off it, at rest.
- [ ] A drop on the trash of a free item calls the hook once with that item; a listed or settling item shows the listed line instead; a hub in-delve item shows "That item is still in a delve."; a drop elsewhere calls nothing and sends nothing.
- [ ] A drag ends silently on each R13 case.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

None

## Spec Reference

FS-DQ0VV §A R1–R6, §B R7–R15, §G R39, §Edge States ("Item gone mid-drag", "Over-capacity bag in
town", "A small window"); user stories 3–6, 19–23.

## TDD Approach

- RED: `gearPanelLayout` at 1080 × 720 returns a `trash` rect right of cell 30, inside the panel, 44 px, with the grid where it was without the trash (amended 2026-12-02).
- GREEN: the layout; then the overlay's drag state machine tested through pointer events on a stub scene, as GearOverlay.test does.
