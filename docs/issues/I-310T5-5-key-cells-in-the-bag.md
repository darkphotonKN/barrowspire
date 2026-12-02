---
id: I-310T5-5
status: done
implements: FS-310T5
blocked_by: [I-310T5-2]
labels: [ready-for-agent]
title: "FS-310T5 slice 5: the carried keys as key cells in the bag, with their icons, tip and count (game-client)"
---
Implements FS-310T5 §B (Requirements 9–15), §E (Requirement 26)

**Lane: agent (AFK).** Client only. Blocked by I-310T5-2: the count it shows must be the one
game-service refuses by.

## What to Build

- A pure module (e.g. `src/ui/keyCells.ts`): the run state's flags (`seal.key_carried`,
  `reliquary_key_carried`, `cage_key_carried`) → the carried keys in R9's order (stair, reliquary,
  cage), each with R14's name, opens line and stays line.
- Code-drawn key icons (e.g. `src/render/art/keyIcons.ts`, the currency icons' way): the stair key
  iron and heavy, the reliquary key small and brass, the cage key a rough iron ring-key; tokens only,
  built in code (ADR-0021). The art is the developer's call, judged on the gallery.
- The run scene hands the keys to the gear with each tick (`ui.gear({ kind: "seen", ... })`,
  `BarrowspireScene.ts` ~4556; the `GearMessage` / `CarriedState` shape in `uiBridge.ts`), and
  `uiSceneGear.ts` passes them on.
- `GearOverlay.ts` draws a key cell per key in the wells right after the last item. The `N / 30`
  label reads items + keys (`bagCountLabel`); past 30 the over-capacity tone and grown, tinted rows
  as FS-HRH2J R23 draws them (`gearOverlayLayout.ts`), a key's well among them.
- `EquipmentHud.roomForOne` (the unequip and take pre-checks) reads items + keys, so it refuses
  what game-service refuses.
- A key cell takes nothing: no drag (no trash, no destroy confirm), no right-click or E, no press,
  no compare, no chat link. Hovering shows R14's three lines in the item tip's ground and type
  (`itemTip.ts`), the name in vellum, the stays line muted.
- The cell (and a hovered tip) goes on the broadcast its flag clears.
- The dev gallery's item icon grid (`itemIconCells.ts` / `ItemIconGrid.tsx`) shows the three key
  icons beside the currency icons (tracked family `item-icons`).

Expected files: new `game-client/src/ui/keyCells.ts`, `game-client/src/render/art/keyIcons.ts` (+
tests); `game-client/src/ui/{bag,GearOverlay,gearOverlayLayout,EquipmentHud,uiSceneGear,uiBridge}.ts`
and their tests; `game-client/src/scenes/BarrowspireScene.ts` (the gear `seen` site only);
`game-client/src/dev/gallery/{itemIconCells.ts,ItemIconGrid.tsx}` (+ test). Hotspots:
`GearOverlay.ts`, `BarrowspireScene.ts`.

## Acceptance Criteria

- [ ] One key cell per carried key, in R9's order, after the items, in every member's bag; none in the hub, a field, or a run with no flag; it goes when its flag clears.
- [ ] 29 items and a key read `30 / 30` and refuse an unequip and a take client-side with "Your bag is full."; 30 items and a key read `31 / 30` in the over-capacity tone, the key in a grown, tinted row.
- [ ] Drag, right-click, E and a press over a key cell do nothing (no trash light, no destroy confirm, no equip sent); hovering shows the three R14 lines.
- [ ] The gallery's item icon grid shows the three key icons; its tests pass.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-310T5-2 (game-service counts the keys)

## Spec Reference

FS-310T5 §B R9–R15, §E R26; user stories 20–28, 43.

## TDD Approach

- RED: `keyCells.test.ts`: a state with `reliquary_key_carried` and `seal.key_carried` gives the stair key then the reliquary key.
- GREEN: the module; then the count, the overlay's cells, the tip, the gallery.
