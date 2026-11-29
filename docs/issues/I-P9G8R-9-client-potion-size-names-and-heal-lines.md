---
id: I-P9G8R-9
status: done
implements: FS-P9G8R
blocked_by: []
labels: [ready-for-agent]
title: "FS-P9G8R slice 9: the client knows a potion's size and says what it heals"
---
Implements FS-P9G8R §Change: Potion sizes

**Lane: agent** (game-client).

## What to Build
- One size table, `potionSize(item)`: the four template names → size, percent (10 / 30 / 50 / 70)
  and a key for its look; anything else → none (S15). Pure, tested without a canvas.
- A sized potion shows as Normal everywhere: no rarity label, tint or FS-QE2QW emphasis, whatever
  `rarity` the wire carries (S16).
- The heal line: summary "Heals 30%", stat list "Heals 30% of max health" for a sized potion in
  `itemDetail` / `itemView`, the marketplace detail's `itemStats`, the relic picker and chat item
  links; an unsized healer keeps "+N HP" / "Healing N" (S17).
- The ability bar's potion square is untouched (S19).

## Acceptance Criteria
- [ ] The FS section's game-client criteria for the size table, rarity off and the heal lines.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By
None (the four names and percents are fixed by the FS, S2)

## Spec Reference
FS-P9G8R §Change: Potion sizes S15–S17, S19; User Stories 5, 7, 12, 15–16, 24; Acceptance Criteria
(game-client, rows 1–3 and 5).

## TDD Approach
- RED: `potionSize({ name: "Grand Heal Potion" })` is Grand at 70; `itemView` of a Rare Greater
  potion has no rarity and summary "Heals 30%".
- GREEN: the table, then each formatter reading it.

## Files it expects to touch
A new `game-client/src/items/potionSize.ts` (+ test), `src/items/itemView.ts`,
`src/marketplace/detail.ts`, `src/marketplace/listRelic.ts`, `src/chat/itemLinks.ts` (if it
formats the heal itself), and wherever an item's rarity label/emphasis is chosen, with tests.
