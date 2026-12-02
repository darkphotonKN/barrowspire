---
id: I-HRH2J-10
status: done
implements: FS-HRH2J
blocked_by: [I-HRH2J-9]
labels: []
title: "FS-HRH2J slice 10: at the stash chest, drag a bag item onto the stash to store it and a stash item onto the bag to take it out (game-client)"
---
Implements FS-HRH2J §Change: Double-click and drag (§B G11–G15, §C G16, G23–G28, §D G32–G35)

**Lane: agent (AFK).** Client only. Ends with the player at the town's stash chest dragging items
between the bag and the stash, a drop anywhere on the other grid counting.

Blocked by I-HRH2J-9: it builds on that slice's drag sources and drop, in the same file.

## What to Build

- `GearOverlay.ts`:
  - `dragFrom` also allows a stash item from its cell in stash mode, under the same refusals (G11,
    G12); its cell draws it faint while it drags and the ghost is the same (G13);
  - the drop in `onPointerUp`, in stash mode: a bag item on the stash grid's rectangle
    (`stashGrid.grid`) → `move(item, "stash")`; a stash item on the bag grid's rectangle →
    `move(item, "bag")` (G23, G24). A worn item on the stash grid, a stash item on a slot, the
    trash or its own grid, and a bag item on the bag grid snap back (G23, G26, G27);
  - the accepting grid is outlined while the pointer is over it during a drag it accepts: the stash
    grid for a bag item, the bag grid for a stash item (G25);
  - a drag of a stash item ends silently when `updateStash` no longer holds it, when stash mode
    ends, and through `cancelDrag` (G15);
  - `move` itself is not changed: `mayMove`, the optimistic draw to the end of the other list and
    `onMove` are as right-click's (G28).
- `HubGear.ts`, `stash.ts` and the layout are not expected to change; if one seems needed, stop and
  say why.
- If anything seems to need a server, proto, API or generated-client change, stop and report (G33).

Expected files: `game-client/src/ui/GearOverlay.ts` (+ `GearOverlay.test.ts`). **Hotspot:**
`GearOverlay.ts`.

## Acceptance Criteria

- [ ] In stash mode a left press on a stash item that moves past 6 px starts a drag with the same ghost, its cell faint; outside stash mode there is no stash cell to drag.
- [ ] A bag item dropped on a full stash cell, an empty stash cell and a gap between stash cells each hands `onMove(item, "stash")` once; the item is at the end of the stash list.
- [ ] A stash item dropped anywhere on the bag grid's rectangle hands `onMove(item, "bag")` once; the item is at the end of the bag list.
- [ ] With `mayMove` false the drop hands nothing on and both lists are as they were (the source's notice is its own: "Your stash is full.", "Your bag is full.", "That item is not free to move.").
- [ ] A worn item dropped on the stash grid hands nothing on. A stash item dropped on a worn slot, on the trash or on the stash grid hands nothing on, and the trash does not light for it. A bag item dropped on the bag grid hands nothing on.
- [ ] A worn item dropped on the bag grid in stash mode still hands `onUnequip` (slice 9).
- [ ] A bag item dropped on the trash in stash mode still reaches `onDestroyAsk`.
- [ ] The stash grid is outlined only while a dragged bag item's pointer is over it, the bag grid only while a dragged stash item's is.
- [ ] No slot is edged while a bag or stash item drags in stash mode, and a drop on a fitting slot wears nothing.
- [ ] A dragged stash item's drag ends, nothing handed on, when `updateStash` no longer holds it, on `blur`, on `setInert(true)` and when the overlay closes.
- [ ] No drag starts from a stash cell under a status line; a drop under one that came up mid-drag hands nothing on.
- [ ] With Sort by type on, the dragged stash item is the one its cell drew, and a moved item is drawn in its group on the other side.
- [ ] Every existing stash-mode test passes unchanged.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

I-HRH2J-9

## Spec Reference

FS-HRH2J §Change: Double-click and drag: G11–G16a, G23–G28, G32–G35, the stash's parts; Edge States
("Empty bag, empty stash", "Scrolled or over-capacity grid", "The dragged item leaves mid-drag",
"Stash mode closes, or the world changes, mid-drag", "Two tabs, or a refusal from the server");
user stories 17–21, 26–27, 29.

## TDD Approach

- RED: in `GearOverlay.test`, stash mode, press on a bagged ring, move 10 px, release over an empty stash cell: `onMove` is handed the ring and `"stash"`; today nothing is handed on.
- GREEN: the bag-to-stash drop; then the stash source and the bag area, the outline, and each case that must hand nothing on.
