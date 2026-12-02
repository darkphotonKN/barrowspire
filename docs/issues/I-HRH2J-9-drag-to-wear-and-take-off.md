---
id: I-HRH2J-9
status: done
implements: FS-HRH2J
blocked_by: [I-HRH2J-8]
labels: []
title: "FS-HRH2J slice 9: drag a bag item onto a slot to wear it, a worn item onto the bag to take it off (game-client)"
---
Implements FS-HRH2J §Change: Double-click and drag (§B G11–G15, §C G16–G22, G24–G30, §D G32–G35)

**Lane: agent (AFK).** Client only. Ends with the player dragging a bag item onto a lit slot to
wear it and a worn item onto the bag to take it off, in the town, a run and a field, the drag to
the trash as it was. The stash's drags are slice 10.

Blocked by I-HRH2J-8 only because both change `GearOverlay.ts` (the press branch in
`onPointerDown`); the slices run in sequence.

## What to Build

- `GearOverlay.ts`:
  - `dragFrom` also allows a worn item from its slot, under the same refusals: no status line, not
    pending its destroy (G11, G12). The anvil, an empty cell and an empty slot still drag nothing.
    `pressed` and `drag` keep where the item came from (bag or which slot) as well as its id;
  - `startDrag` finds the item in its source by id and builds the same ghost (`icon()` at a bag
    cell's side, `GHOST_ALPHA`), and the source place draws the item faint: a worn slot as a cell
    does through `faintInCell` (G13);
  - while a bag item drags in the plain inventory (not stash mode, not forge mode), each slot
    `getValidSlotsForItem` names has its well edged in `palette.interactable`, and the one under
    the pointer the hover ring's fill; none in forge mode (G18, G19; stash mode lights and wears, owner 2026-12-02);
  - while the pointer is over the bag grid's rectangle (`gear.grid`) with a worn item dragged, a
    1 px `palette.interactable` outline round it; off it, none (G24, G25);
  - `moveDrag` lights the trash only for a dragged bag item (G27);
  - the drop in `onPointerUp`, after the ghost is gone and the cells are drawn again, and only with
    no status line and not inert (G28): a bag item on the trash → as today; a bag item on a slot it
    fits, in the plain inventory → `equip(item)`, the slot being `equipSlotFor`'s and never the one
    dropped on (G17, G20), an antidote too (G21); a worn item on the bag grid's rectangle →
    `unequip(item, slot)` in every mode (G22); anything else snaps back (G16a, G26). The item is
    found again by id where it came from, as it stands at the release;
  - a drag of a worn item ends silently when `updateEquipment` no longer holds that item in that
    slot, and through `cancelDrag` as a bag item's does (G15);
  - nothing new is played or said by the overlay (G32).
- `equip`, `unequip`, `EquipmentHud.ts`, `HubGear.ts`, `gearPieces.ts`, `uiSceneGear.ts` and the
  layout are not expected to change; if one seems needed, stop and say why.
- If anything seems to need a server, proto, API or generated-client change, stop and report (G33).
- No known approach for a Phaser input detail → search the official Phaser docs, don't guess.

Expected files: `game-client/src/ui/GearOverlay.ts` (+ `GearOverlay.test.ts`). **Hotspot:**
`GearOverlay.ts`.

## Acceptance Criteria

- [ ] A left press on a worn item that moves past 6 px starts a drag: the trash drag's ghost at the pointer, the slot's item drawn faint; within 6 px none starts. An empty slot and the anvil drag nothing.
- [ ] No drag starts from a slot under a status line, for a destroy-pending item, on a link press or while inert.
- [ ] While a bag item is dragged in the plain inventory, exactly the slots `getValidSlotsForItem` names are edged (a ring: both ring slots; an unknown type: none), and the edges are gone when the drag ends; in stash and forge mode none is edged.
- [ ] A bag item dropped on a slot it fits hands `onEquip` the item and `equipSlotFor`'s slot once: a ring dropped on ring 2 with ring 1 empty is handed with `ring_1`; the item worn there before is at the end of the bag.
- [ ] With every consumable slot full, a consumable dropped on one shows "All consumable slots are full" and hands nothing on. An antidote dropped on an empty consumable slot hands `onEquip`, not `onDrink`.
- [ ] With `mayEquip` false the drop hands nothing on and the bag is as it was.
- [ ] A bag item dropped on a slot it does not fit, on the bag grid, on a panel's ground or on the world hands nothing on; in stash mode and forge mode a drop on a fitting slot hands nothing on.
- [ ] A worn item dropped on a full bag cell, an empty bag cell and a gap between cells each hands `onUnequip` once, the item at the end of the bag; with `mayUnequip` false it stays worn. The same in stash mode and forge mode.
- [ ] A worn item dropped on a slot, the trash, the header, the purse line or the world hands nothing on; the trash does not light for it.
- [ ] The bag grid is outlined only while a dragged worn item's pointer is over it.
- [ ] A bag item dropped on the trash still reaches `mayDestroy` then `onDestroyAsk`, in every mode; every FS-DQ0VV drag test passes unchanged.
- [ ] A dragged worn item's drag ends, nothing handed on, when `updateEquipment` no longer holds it there, on `blur`, on `pointerupoutside`, on `setInert(true)` and when the overlay closes.
- [ ] A drop under a status line that came up mid-drag hands nothing on.
- [ ] During the drag no tip, ring or label shows, the sort button answers nothing, `E` and a right press do nothing, and a release of another button does not end it.
- [ ] With Sort by type on, the dragged item is the one its cell drew and an item taken off is drawn in its group.
- [ ] Through `EquipmentHud` (a run, a field) the drops send `equip` / `unequip` with `item_entity_id` only, and `gearChanged` is told once per sent change, never on a snap back.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

I-HRH2J-8 (same file, in sequence)

## Spec Reference

FS-HRH2J §Change: Double-click and drag: Facts; G11–G22, G24–G30, G32–G35, less the stash's parts
(slice 10); Edge States ("Empty bag", "Scrolled or over-capacity grid", "A ring dropped on ring 2",
"An item above the character's level", "Bag full, a bag item dropped on a worn slot", "The dragged
item leaves mid-drag", "The status line appears mid-drag", "The menu or another screen-owning piece
opens mid-drag", "Released off the canvas", "Release of another button", "Forge mode", "Small
window"); user stories 10–16, 18–20, 22–27, 29.

## TDD Approach

- RED: in `GearOverlay.test`, press on a bagged sword, move 10 px, release over the weapon slot: `onEquip` is handed the sword and `weapon`; today nothing is handed on.
- GREEN: the drop on a fitting slot; then the lit slots, the ring and consumable rules, the worn source and the bag area, and each case that must hand nothing on.
