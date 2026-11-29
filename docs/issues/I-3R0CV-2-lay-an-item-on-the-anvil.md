---
id: I-3R0CV-2
status: done
implements: FS-3R0CV
blocked_by: [I-3R0CV-1]
labels: [ready-for-agent]
title: "FS-3R0CV slice 2: lay a bag item on the anvil and take it back"
---
Implements FS-3R0CV §B R6 (a laid item), §C (R10-R15), §D (R18-R19)

**Lane: AFK (game-client only).** Client-side state only: laying, swapping and taking back send
no REST call and no socket message, and nothing about the item changes. **Light visuals:** the
well, icon, rarity colour, tip and `UNAVAILABLE_ALPHA` are the overlay's own; no new art.

## What to Build

In forge mode, right-click or `E` on a bag item lays it on the anvil when it is gear (weapon,
armour or ring by `getItemType`) and `AVAILABLE`. A pure rule in `src/ui/forge.ts`
(`mayLay(item)` → ok or the refusal words) decides it: a consumable is refused with
`Only gear can go on the anvil.`; a non-`AVAILABLE` item with its standing's existing words
(`IN_RUN_NOTICE`, `LISTED_NOTICE`, `SETTLING_NOTICE`); an item above the character's level is not
refused. The hub's notice shows a refusal, routed like the stash's `mayMove` pre-check.

A laid item: the anvil well shows its icon, its name in rarity colour under it and its tip on
hover; its bag cell stays where it is, drawn at `UNAVAILABLE_ALPHA`; bag count and order never
change. Laying a second item returns the first to plain. Right-click or `E` on the anvil, or on
the laid item's faint bag cell, takes it back. Right-click or `E` on a worn slot still takes it
off to the bag as in stash mode. Closing empties the anvil (slice 1's close ends the mode; nothing
is remembered). When a load answers, the laid item stays laid if an `AVAILABLE` gear item with
its id is still in the bag, else the anvil empties without a notice. Shift-compare and chat links
on the bag and worn slots work as today; a link press on the anvil does nothing.

## Files expected

- `game-client/src/ui/forge.ts` (`mayLay`, the refusal copy; the anvil's state helpers: lay, swap,
  take back, keep-after-reload) and `forge.test.ts`
- `game-client/src/ui/GearOverlay.ts` (the gesture in forge mode; the laid well and the faint bag
  cell; the anvil's hover target) and `GearOverlay.test.ts`
- `game-client/src/ui/HubGear.ts` (the refusal notice; keep or empty the anvil after a load) and
  `HubGear.test.ts`
- Not expected: `HubScene.ts`, `uiBridge.ts`, any REST call, anything under `game-server/`

## Acceptance Criteria

- [ ] An `AVAILABLE` weapon, armour or ring in the bag is laid by right-click or `E`: the anvil
      shows its icon, name in rarity colour and tip; its bag cell stays in place, drawn faint.
- [ ] A consumable is refused with "Only gear can go on the anvil."; listed, settling and in-delve
      items with their existing words; nothing is laid. An over-level item can be laid.
- [ ] Laying, swapping and taking back make no `HubGearApi` call (asserted on the fake API).
- [ ] A second lay swaps: the first is plain in the bag again, the second is on the anvil.
- [ ] Right-click or `E` on the anvil or the faint cell takes it back.
- [ ] A worn slot's right-click/`E` in forge mode takes it off to the bag (one `updateLoadout`).
- [ ] Closing empties the anvil; reopening shows it empty.
- [ ] After a load, a laid item still in the bag stays laid; one gone empties the anvil, no notice.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-3R0CV-1 (forge mode and the anvil well)

## Spec Reference

FS-3R0CV §B R6, §C R10-R15, §D R18-R19; user stories 6-12, 15; Edge States: a take-off in flight,
a take-off into a full bag, the laid item listed elsewhere, no gear in the bag.

## TDD Approach

- RED: `mayLay` passes an `AVAILABLE` weapon, armour and ring, refuses a potion with the gear
  words and a `LISTED` sword with `LISTED_NOTICE`; the anvil helper's lay-then-lay swaps; the
  keep-after-reload helper empties for a missing id.
- GREEN: the rule and helpers, then the overlay gesture and drawing, then HubGear's notice and
  reload hook.
