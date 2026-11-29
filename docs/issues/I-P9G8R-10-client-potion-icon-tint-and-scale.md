---
id: I-P9G8R-10
status: done
implements: FS-P9G8R
blocked_by: [I-P9G8R-9]
labels: [ready-for-agent]
title: "FS-P9G8R slice 10: each potion size draws the potion icon in its own tint and scale"
---
Implements FS-P9G8R §Change: Potion sizes

**Lane: agent** (game-client art and drawers). Light visual per the charter Bounds: no new bake, no
contact sheet, no /variants.

## What to Build
- One look file under `game-client/src/render/art/` beside `itemIcons.ts`: per size a multiply tint
  and a scale (Lesser untinted 0.80 · Greater `#ffb0a8` 0.88 · Superior `#e0a0ff` 0.95 · Grand
  `#ffd870` 1.00), keyed by `potionSize` (S18). Logic never names a colour.
- Every icon drawer applies it to a sized potion: the canvas drawers (bag, containers, gear overlay,
  wares: Phaser tint and scale) and the DOM `ItemIcon` (stash, marketplace, mailbox: a multiply
  tint that keeps the icon's alpha, and the scale). The resolver still returns `potion_health`; a
  non-potion icon draws as before.
- The dev gallery's item icon cells show the four sizes if it lists icons by item.

## Acceptance Criteria
- [ ] The FS section's game-client icon criterion; the ability bar's potion square unchanged.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By
I-P9G8R-9 (`potionSize`)

## Spec Reference
FS-P9G8R §Change: Potion sizes S18; User Stories 6, 23; Acceptance Criteria (game-client, row 4).

## TDD Approach
- RED: the look of each size is its tint and scale; a drawer given a Superior potion applies
  `#e0a0ff` at 0.95 (pure drawer helpers, no canvas).
- GREEN: the look file, then each drawer.

## Files it expects to touch
A new `game-client/src/render/art/potionLooks.ts` (+ test), `src/components/ItemIcon.tsx`,
`src/ui/ContainerView.ts`, `src/ui/wares.ts` and the gear overlay's icon drawer,
`src/dev/gallery/itemIconCells.ts`.
