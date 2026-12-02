---
id: I-HRH2J-8
status: done
implements: FS-HRH2J
blocked_by: []
labels: []
title: "FS-HRH2J slice 8: a double left click does what right-click does, and the hints say so (game-client)"
---
Implements FS-HRH2J §Change: Double-click and drag (§A G1–G10, §D G31, G33–G35)

**Lane: agent (AFK).** Client only. Ends with the player double-clicking a bag item to wear it, a
worn item to take it off, and at the stash chest an item to send it across, in every world, with
right-click and `E` as they were. No new drag yet.

Runs on `feat/gear-bag-sort`, over Sort by type's work (I-HRH2J-5, I-HRH2J-6). Slices 8, 9 and 10
all change `GearOverlay.ts`, so they run one after another, never side by side.

## What to Build

- `GearOverlay.ts`:
  - a named constant for the 350 ms (G2), and a clock handed to the overlay when it is built, the
    browser's by default (G9, as `EquipmentHud` takes `now`);
  - in `onPointerDown`'s left-button branch, after the link press, the × and the sort button: the
    press is the second of a pair when the last counted left press was on the same item in the
    same kind of place (bag cell, stash cell, worn slot, anvil; by `entity_id`, read through
    `itemOf`), no more than 350 ms before, with no drag started since. Then it calls `act()`, the
    one path right-click and `E` use, arms no drag and forgets the pair (G1, G3, G5). Otherwise it
    is remembered as a first press and arms a drag as today (G4);
  - the waiting first press is forgotten by everything G6 lists: another button, `E`
    (`handleEquipKey`), a link press, a press on nothing or on another item, a press under another
    UI piece, a drag starting (`startDrag`), `setInert`, and the overlay closing;
  - no new branch for refusals, the forge, drinking or the stash: `act` already decides (G7, G8);
  - the hints: `GEAR_HINT`, `DRINK_HINT` and `STASH_HINT` begin "Double-click, right-click or E:",
    the stash's reading "Double-click, right-click or E: store, take out or take off" (G31).
- `forge.ts`: `FORGE_HINT` begins the same way (G31).
- `HINT_H` and the layout do not change. If a hint needs a fourth line at any size
  `gearOverlayLayout.test.ts` uses, shorten it after its colon and report it (G31).
- If anything seems to need a server, proto, API or generated-client change, stop and report (G33).
- No known approach for a Phaser input detail → search the official Phaser docs, don't guess.

Expected files: `game-client/src/ui/GearOverlay.ts` (+ `GearOverlay.test.ts`),
`game-client/src/ui/forge.ts` (+ `forge.test.ts`), `game-client/src/ui/gearOverlayLayout.test.ts`
(only if its hint case needs the new words), `game-client/src/ui/gearPieces.ts` only if the clock is
passed in there. **Hotspot:** `GearOverlay.ts`.

## Acceptance Criteria

- [ ] Two left presses on the same bag item within 350 ms hand `onEquip` that item and its `equipSlotFor` slot, the worn item going to the end of the bag; on an antidote where the overlay drinks, `onDrink`; on a worn slot, `onUnequip`; in stash mode `onMove` to the other side from either grid; in forge mode they lay, and on the laid item or the anvil take back.
- [ ] Two presses 351 ms apart, on two different items, or on an empty cell or slot hand nothing on. A single left click hands nothing on, and no timer is waited on anywhere.
- [ ] A third press right after a double-click does not act; the press after it does, on the item then under the pointer.
- [ ] A link press (Ctrl+Alt, Cmd+Option) links once and is neither half of a pair; a right press or `E` between two left presses breaks the pair (and acts once itself, as today).
- [ ] The second press arms no drag: moving past 6 px after it drags nothing.
- [ ] A first press that became a drag, then a second press on the same item within 350 ms, does not act.
- [ ] A double-click hands nothing on under a status line, on a destroy-pending item, under another UI piece and while inert; with `mayEquip`, `mayUnequip`, `mayMove` or `mayLay` false it hands nothing on, the check having been asked once.
- [ ] With Sort by type on, a double-click acts on the item its cell drew.
- [ ] Right-click and `E` behave as before; every existing `GearOverlay.test` passes with only the hint words changed.
- [ ] The four hints begin "Double-click, right-click or E:"; each fits three lines at every tested size; `HINT_H` is unchanged.
- [ ] `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

None (after I-HRH2J-5 and I-HRH2J-6, both done, on the same branch)

## Spec Reference

FS-HRH2J §Change: Double-click and drag: Facts; G1–G10, G31, G33–G35; Edge States ("The cell
changes between the two presses", "The first press's move starts a drag", "A double-click whose
change is in flight in town", "Double-click on an antidote, twice quickly", "A trackpad's light
double tap"); user stories 1–9, 24, 26, 28–29.

## TDD Approach

- RED: in `GearOverlay.test`, with a clock the test steps, two left presses 200 ms apart on the first bag cell hand `onEquip` the sword; today nothing is handed on.
- GREEN: the pair in `onPointerDown`; then the 351 ms case, the spent pair, each thing that forgets it, stash and forge mode, and the hints.
