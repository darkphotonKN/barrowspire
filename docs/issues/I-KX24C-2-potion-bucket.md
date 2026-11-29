---
id: I-KX24C-2
status: done
implements: FS-KX24C
blocked_by: [I-KX24C-1, I-P9G8R-8]
labels: [ready-for-agent]
title: FS-KX24C slice 2: potions roll as their own bucket, the size drawn by the rarity weights
---
Implements FS-KX24C §A R5, R8 (potion chance), R10, §B R11 (potion column), §F R22

## What to Build
The potion bucket on every row (§B potion column): sack 10%, chest 25%, reward chest 25%, fodder 1%,
brute 2%, elite 5%, boss and Vorsk 0. A hit makes exactly one health potion from the session's
consumable pool (the antidote and the Restoring Draught stay apart, never rolled). Its size: the pool's
potions in ascending heal percent take the rarity weights in ascending rarity order (Normal, Uncommon,
Rare, Runed) from `item_rarities`; a pool of k potions uses the first k weights. Made Normal, no affixes,
required level 1, any item level, never Fabled, never stepped up by the reward chest.

A kill's potion chance takes the floor factor and the Blessing (the party bonus is slice 4), capped at
1. Field rolls: the row's potion at the place's drop factor (kills) or kept by `keepEach` (containers).
The potion draws sit after the items' and before gold's (R10).

Files: `loot_tuning.go` (potion chances), a new `potion_roll.go` (the size pick, pure, injected rand),
`container_roll.go`, `monster_drops.go`, `field_drops.go`, tests beside each.

Needs the FS-P9G8R §Change: Potion sizes catalogue slice (four size templates with a heal percent on the
template) to order the pool by heal percent. Before it lands, the pick must not assume four sizes.

## Acceptance Criteria
- [ ] Seeded tests pin each row's potion chance; boss and Vorsk never roll one
- [ ] The size pick gives the 10% size at weight 1.00, 30% at 0.40, 50% at 0.15, 70% at 0.05; a two-potion pool rolls 1.00/0.40
- [ ] A rolled potion is Normal, required level 1, never Fabled, never stepped up
- [ ] No potion in the pool: nothing made, logged, other buckets still roll
- [ ] A kill's potion chance takes the floor factor and the Blessing, capped at 1
- [ ] Field potions follow the drop factor
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-KX24C-1, and the FS-P9G8R §Change: Potion sizes slice that puts heal percent on the size templates

## Spec Reference
FS-KX24C §A R5, R8, R10; §B potion column; §F R22. User stories 5, 6.

## TDD Approach
- RED: the size pick over a four-potion pool with a fixed rand returns the sizes in weight proportion
- GREEN: the pure pick in `potion_roll.go`, then the bucket on each row
