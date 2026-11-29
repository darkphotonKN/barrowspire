---
id: I-9JV5K-10
status: done
implements: FS-9JV5K
blocked_by: [I-P9G8R-10]
labels: [ready-for-agent]
title: "FS-9JV5K slice 10: the wares panel shows the two potion sizes and says the pouch pays first"
---
Implements FS-9JV5K §Change: Pouch and potion sizes at the merchant

**Lane: agent** (game-client).

## What to Build
The client half (P12–P14).

- `WareKind` in `types/gameState.ts` gains `greater_health_potion` and `superior_health_potion` and
  drops `health_potion`; the fallback name table in `ui/wares.ts` follows (Greater Heal Potion,
  Superior Heal Potion).
- The two rows draw as any ware: the name from `item`, the icon with its size's tint and scale
  (FS-P9G8R S18, from I-P9G8R-10's look file), price and *"N left"*. Buy sends the row's kind;
  *"Paying…"* on that row only.
- One copy line under the rows: *"Your pouch pays first. Your purse pays the rest."* (layout in
  `waresLayout.ts`). The purse line stays banked gold, read as today; no pouch line in the panel.
- Refusal lines unchanged.

## Acceptance Criteria
- [ ] The panel shows a Greater and a Superior row with the size's name, tinted and scaled icon, price and left
- [ ] Buy sends `greater_health_potion` / `superior_health_potion`; *"Paying…"* shows on that row only
- [ ] The pouch-first line shows under the rows; the purse line is unchanged
- [ ] Tests that named `health_potion` use the new kinds
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` pass

## Blocked By
I-P9G8R-10 (it edits `ui/wares.ts` for the size tint; serialized). The wire is fixed by the FS, so
this does not wait on I-9JV5K-8; a live check does.

## Spec Reference
FS-9JV5K §Change: Pouch and potion sizes at the merchant P12–P14; Acceptance Criteria (game-client).

## TDD Approach
- RED: `waresRows` over a merchant with both sizes gives two rows named Greater and Superior Heal
  Potion, and Paying… only on the one in flight.
- GREEN: the kinds, the names, the copy line.

## Files it expects to touch
`game-client/src/types/gameState.ts` (+ `gameState.test.ts`), `src/ui/wares.ts` (+ `wares.test.ts`),
`src/ui/WaresPanel.ts` (+ `WaresPanel.test.ts`), `src/ui/waresLayout.ts` (+ `waresLayout.test.ts`),
`src/scenes/BarrowspireScene.test.ts` (fixtures naming `health_potion`).
