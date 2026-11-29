---
id: I-P9G8R-8
status: done
implements: FS-P9G8R
blocked_by: [I-P9G8R-7]
labels: [ready-for-agent]
title: "FS-P9G8R slice 8: a rolled potion is Normal, its size drawn by the size weights"
---
Implements FS-P9G8R §Change: Potion sizes

**Lane: agent** (game-service loot roll).

## What to Build
- One pure size pick (injected rand) in a new `potion_roll.go` (S13): the catalogue's health potion
  templates ordered by heal percent ascending, weighted by the session rarities' base
  `drop_rate_multiplier` in ladder order (Normal, Uncommon, Rare, Runed), no item-level, floor,
  elite, demon or Blessing factor; k potions take the first k weights; none yields no potion.
  FS-KX24C's potion bucket (I-KX24C-2) calls this pick and does not build its own; until it lands,
  today's consumable pick (the item-type split in the chest and drop rolls) calls it in place of its
  uniform `pickBase`.
- A roll yielding a health potion gives it at Normal, its template's name, base stats unscaled,
  item level 1, required level 1, no affixes; `RaritySteps` and a Fabled-with-no-unique fallback
  never lift it (S12). A Fabled hit on a consumable drop still becomes a unique.
- The antidote and the Restoring Draught still never drop.

## Acceptance Criteria
- [ ] The FS section's game-service roll criteria (Normal potion under any source or step; the
      size pick over a seeded rand in weight proportion; a two-potion pool 1.00 / 0.40; none with
      no potion template; today's consumable drop uses the pick).
- [ ] `make test` (lint and check) passes in game-service.

## Blocked By
I-P9G8R-7 (`HealPercent` decides what a health potion is, and both touch the item config)

## Spec Reference
FS-P9G8R §Change: Potion sizes S12–S13; User Stories 4, 17–18, 20; Acceptance Criteria
(game-service, roll rows); Edge States (fields).

## TDD Approach
- RED: `rollDrop` over a consumables pool with `RaritySteps: 2` from an elite source returns a
  Normal potion with base healing and item level 1.
- GREEN: the potion branch in the roll; then the size-draw distribution test.

## Files it expects to touch
a new `game-server/game-service/internal/game/potion_roll.go`, `internal/game/{loot_roll,chest_loot}.go` (and the monster
drop roll if it picks consumables separately), with their tests.
