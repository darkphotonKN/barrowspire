---
id: I-HRH2J-5
status: done
implements: FS-HRH2J
blocked_by: []
labels: []
title: "FS-HRH2J slice 5: the bag and the stash shown sorted by type, every action on the item its cell shows (game-client)"
---
Implements FS-HRH2J §Change: Sort by type (§B S10–S12, §C S13–S16, §D S17–S20, §E S21–S25, §F S26, S28)

**Lane: agent (AFK).** Client only. Ends with the overlay drawing both grids in the sorted order
whenever the remembered choice is on, and a method the button (I-HRH2J-6) will call. No button
yet: until slice 6 the choice is turned on only through the store or the method, in tests.

## What to Build

- New `game-client/src/ui/bagSort.ts`, no Phaser in it (S28):
  - the comparison of S13: type by `getItemType` (weapon, armor, ring, consumable, unknown);
    armour by `armor_slot` (head, chest, gloves, legs, then none or unknown); rarity by
    `rarityOf(shownRarity(item)).rank` from `@/marketplace/rarity`, higher first; name A to Z by
    one fixed English, case-insensitive collation; then the list's own order (stable);
  - `shownItems(items, on)`: a new sorted array when on, the list itself (same order) when off;
    never mutates its input (S11);
  - the remembered choice as `minimapMode.ts` keeps its mode: key `barrowspire_bag_sort`, `"type"`
    for on, a lazy store of `KeyValueStore | null`, `read…` and `remember…` each in `try`/`catch`,
    anything else read as off (S12).
- `GearOverlay.ts`:
  - holds the choice, read from the store when the overlay is built (the store injected, the
    browser's by default), and a method to set it that remembers it and redraws both grids;
  - one function gives a grid's shown list, and both positional reads use it: `itemGrid`
    (`items[cell.index]`) and `itemOf` (`this.inventory[at.index]` / `this.stash?.[at.index]`), for
    the bag and the stash (S21). `this.inventory` and `this.stash` are never reordered; `move`,
    `equip`, `unequip` keep appending; `updateInventory`'s same-list check is untouched (S24);
  - nothing handed out changes: `onEquip`, `onUnequip`, `onMove`, `onDrink`, `onLink`,
    `onDestroyAsk` and the `may…` checks still take the item (S23).
- No change to `EquipmentHud.ts`, `HubGear.ts`, `uiSceneGear.ts`, `stash.ts` or `ContainerView.ts`
  is expected; if one seems needed, stop and say why (S19, S23).
- If anything seems to need a server, proto, API or generated-client change, stop and report (S26).

Expected files: new `game-client/src/ui/bagSort.ts` (+ `bagSort.test.ts`),
`game-client/src/ui/GearOverlay.ts` (+ `GearOverlay.test.ts`), `game-client/src/ui/gearPieces.ts`
only if the store is passed in there. **Hotspot:** `GearOverlay.ts`.

## Acceptance Criteria

- [ ] `bagSort`: a mixed list comes out weapons, armour (head, chest, gloves, legs, no slot), rings, consumables, unknown; within those higher rarity first (a sized potion as normal, no tier last), then name A to Z ignoring case, then input order; the input array is unchanged; off returns the input order.
- [ ] The remembered choice: `"type"` reads on; nothing, another value, a store that throws on read, and no store all read off; a store that throws on write throws nothing.
- [ ] With the choice on, each bag cell draws the item of the sorted list, and for every cell the item the tip names, the item right-click or `E` hands to `onEquip` / `onDrink` / the anvil / `onMove`, the item a drag to the trash hands to `onDestroyAsk`, and the item a link press hands to `onLink` is the item drawn there. The same for the stash's cells.
- [ ] With the choice on, the listed mark, the unsafe mark and the faint of a laid, dragged or destroy-pending item are in the cell that shows that item.
- [ ] With the choice on, an item entering by `updateInventory`, an unequip, an equip's swap, a move from the stash or `updateStash` is drawn in its group on that draw.
- [ ] The overlay's bag and stash lists, read back after turning the choice on and off, are in the order they were given; with the choice off every existing `GearOverlay.test` passes unchanged.
- [ ] Rows past capacity are tinted by place and the counts are unchanged, sorted or not.
- [ ] `ContainerView` is untouched; `git diff` touches nothing under `game-server/` or `game-client/src/api/generated/`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

None

## Spec Reference

FS-HRH2J §Change: Sort by type: Facts; S10–S25, S26, S28; Edge States ("Storage blocked", "An older
or foreign value", "A pickup still pending", "The item under the pointer moves away", "An equip that
swaps", "An item whose rarity or name changes"); user stories 5–6, 8–21, 24, 26.

## TDD Approach

- RED: `shownItems([potion, ring, rareSword, normalSword, helm], true)` returns rareSword, normalSword, helm, ring, potion, and the input array is as it was.
- GREEN: the comparison; then the store; then, in `GearOverlay.test`, the choice on and a right-click on the first cell hands `onEquip` the sorted first item, not `inventory[0]`.
