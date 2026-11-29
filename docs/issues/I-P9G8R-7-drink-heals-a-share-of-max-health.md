---
id: I-P9G8R-7
status: done
implements: FS-P9G8R
blocked_by: [I-P9G8R-6]
labels: [ready-for-agent]
title: "FS-P9G8R slice 7: a drink heals the potion's percent of the drinker's max health"
---
Implements FS-P9G8R §Change: Potion sizes

**Lane: agent** (game-service).

## What to Build
- `HealPercent` on `types.ItemConfig` and `components.ItemComponent`; the item pool reads
  `GetHealPercent()` from the template (S9); the factory copies it.
- A stored loadout potion takes `HealPercent` from the session's catalogue by its template id
  (`loadoutItemConfig` or its caller gets the pool); a template the catalogue lacks gives 0 and logs
  at warn (Edge States).
- `isHealthPotion` becomes consumable with `HealPercent > 0` (S10).
- `PotionSystem.Drink` heals `round(MaxHealth × HealPercent / 100)`, at least 1, capped at max
  (S11). Key, slot order, cooldown, refusals and the consumed record unchanged.
- Merchant wares built from templates carry `HealPercent` (no stock change: that is FS-9JV5K's).
- No WebSocket field change (S14).

## Acceptance Criteria
- [ ] The FS section's game-service heal criteria: the heal table (115 → 12, Grand 613 → 429,
      Superior cap, Lesser on max 4 → 1), the loadout Greater at 30 %, a catalogue-less template
      refused, a `HealPercent` 0 consumable skipped for the next slot.
- [ ] The parent FS's drink tests pass (fixtures given a `HealPercent`).
- [ ] `make test` (lint and check) passes in game-service.

## Blocked By
I-P9G8R-6 (the `heal_percent` proto field)

## Spec Reference
FS-P9G8R §Change: Potion sizes S9–S11, S14; User Stories 1–3, 8–10; Acceptance Criteria
(game-service, heal rows); Edge States (over-heal, gear swap, template missing, rollout order).

## TDD Approach
- RED: a table test in `systems` for the heal amounts above.
- GREEN: the percent heal in `Drink`; then a pool/loadout test that a Greater loadout instance
  hydrates with `HealPercent` 30.

## Files it expects to touch
`game-server/game-service/internal/types/game.go`, `internal/components/item.go`,
`internal/game/{item_pool,factory,loadout_item,merchant}.go` (and where loadouts are hydrated),
`internal/systems/potion.go`, with their tests.
