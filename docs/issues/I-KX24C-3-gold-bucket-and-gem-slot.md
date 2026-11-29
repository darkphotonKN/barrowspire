---
id: I-KX24C-3
status: done
implements: FS-KX24C
blocked_by: [I-KX24C-1]
labels: [ready-for-agent]
title: FS-KX24C slice 3: gold amounts scaled by floor and the one-gem slot, handed to the currency seam
---
Implements FS-KX24C §A R6–R7, R10, §B R11 (gold, diamond, fulgurite columns), R12, §F R22, §G R24–R25

## What to Build
The gold bucket and the gem slot on every Spire row, per §B:
- Gold: chance (sack 60%, chest 90%, reward 100%, fodder 25%, brute 40%, elite 80%, boss and Vorsk
  100%) then an integer uniform in the row's range (3–8, 15–30, 25–50, 1–4, 3–8, 8–16, 150–300), × the
  gold floor scale `1 + 0.15 × (floor − 1)` (its own knob in `loot_tuning.go`), rounded half up, at least
  1 on a hit. The party bonus multiplier is a hook left at 1 here (slice 4 fills it). No draw for a chance
  of 1.
- Gem slot: fulgurite tested first (top boss: champion and Daa'gon 0.1%, Vorsk 0.1%, reward chest on
  floor 6+ 0.02%), then diamond (chest 3%, reward 5%, elite 0.5%, boss 25%, Vorsk 35%); at most one; a
  Blood Demon never fulgurite. No floor factor, Blessing or party bonus on gems. No draw for a 0 chance.
- Both land in the plunder and reach the currency seam from slice 1 with the source.
- Fields roll no gold and no gem and draw nothing for them.
- The endgame test run gets no override: a test that a floor-6 endgame source scales gold by 1.75.

Files: `loot_tuning.go`, a new `currency_roll.go` (pure gold and gem draws), `container_roll.go`,
`monster_drops.go`, `field_drops.go` (assert none), `dev_endgame_run_test.go` or the nearest test,
tests beside each.

## Acceptance Criteria
- [ ] Seeded tests pin each row's gold chance and range; floor 1 unscaled, floor 5 × 1.6, rounded half up, ≥1
- [ ] A boss and a reward chest always roll gold
- [ ] At most one gem per source; fulgurite before diamond; Blood Demon and a reward chest below floor 6 never fulgurite
- [ ] Gem chances take no multiplier
- [ ] Non-zero gold or a gem reaches the currency seam with its source; a kill with only currency lays no pile
- [ ] A field roll carries no currency and makes no currency draws (draw count pinned)
- [ ] The endgame run's sources follow the tables, no override
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-KX24C-1

## Spec Reference
FS-KX24C §A R6, R7, R10; §B gold and gem columns, R12; §F R22; §G R24–R25. User stories 2, 7, 9–12, 17, 19, 20.

## TDD Approach
- RED: `rollGold` with a fixed rand at floor 5 returns round(range draw × 1.6)
- GREEN: the pure draws in `currency_roll.go`, then the rows
