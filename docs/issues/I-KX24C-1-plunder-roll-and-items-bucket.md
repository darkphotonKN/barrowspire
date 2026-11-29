---
id: I-KX24C-1
status: done
implements: FS-KX24C
blocked_by: []
labels: [ready-for-agent]
title: FS-KX24C slice 1: the plunder roll and the scarce items bucket, containers and kills
---
Implements FS-KX24C §A R1–R4, R9–R10, §B R11 (items column), §E R19–R21, §F R22–R23

## What to Build
Every Spire loot source rolls a **plunder** (items, then potion, gold, gem slot, R1) through its row
(R2): sack, chest, reward chest, fodder, brute, elite, boss, Vorsk. This slice builds the plunder value
and the items bucket only; the potion, gold and gem buckets come in slices 2 and 3 and are empty here.

- `loot_tuning.go`: the items column of §B per row. Containers: count weights (sack 1 at 5%; chest
  0/1/2 at 50/45/5; reward chest 1/2 at 85/15) replacing `EmptyChance`/`MinItems`/`MaxItems`, with a
  `ContainerRolls` row for `containerKindBetterChest` (the reward chest, one rarity step up via
  `BetterChestRaritySteps`). Kills: fodder 0.02, brute 0.05, elite 0.25, one item each; boss 2–3 and
  Vorsk 3–4 unchanged. Consumables leave the splits (R4): chest weapon/armor 20/30, kill
  30/40/10 with rings; the demon split unchanged.
- `container_roll.go`, `session.go` (`generateItemsAt`), `forest_chests.go` (`rollChest`): the
  container roll returns a plunder; a reward chest rolls its own row. The unguarded chest and the
  guarded treasure chest share the chest row; Fabled only on the guarded one, as today (R9).
- `monster_drops.go`: the kill roll returns a plunder; a pile is laid only when it holds an item or a
  potion (R19). The contract mark still rolls nothing.
- `timed_open.go` (`openContainer`): plunder items become the item list as today; gold/gem go to one
  session currency seam (R20) with the source and taker, which logs at debug and keeps nothing until
  FS-T60CR fills it. Same seam from the kill consumer.
- `field_drops.go`: field kills and containers roll the same rows' items at the place's drop factor,
  `keepEach` unchanged; a field roll never has currency (R22).
- Draw order per R10, pinned by seeded tests.

## Acceptance Criteria
- [ ] Seeded tests pin each row's item count distribution; no non-boss row ever yields more than 2
- [ ] No item from a container or kill is a consumable; splits as R4
- [ ] A reward chest (better chest) rolls 1 or 2 items, one rarity step up; a hidden room's and the pilgrims' better chest both roll it
- [ ] Fabled constants unchanged; the guarded treasure chest's Fabled only on floor 6+ with guards placed
- [ ] A kill with no item lays no pile; a contract mark rolls nothing
- [ ] The currency seam exists, is called with the source when gold or gem is non-zero, and is a no-op with a debug log
- [ ] Field kills and field containers derive from the new rows at the drop factor
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
None

## Spec Reference
FS-KX24C §A R1–R4, R9–R10; §B items column; §E R19–R21; §F R22–R23. User stories 1, 3, 4, 7–9, 15–18, 20–22.

## TDD Approach
- RED: a seeded sack roll over many trials gives 1 item about 5% and never 2; a chest never 3
- GREEN: count weights per container row, the plunder return
