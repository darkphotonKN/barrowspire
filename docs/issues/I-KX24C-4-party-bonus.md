---
id: I-KX24C-4
status: done
implements: FS-KX24C
blocked_by: [I-KX24C-2, I-KX24C-3]
labels: [ready-for-agent]
title: FS-KX24C slice 4: the party bonus on kill drop chances and gold amounts
---
Implements FS-KX24C §C R13–R15, §A R6, R8

## What to Build
The party bonus `1 + 0.2 × min(2, n − 1)`, n = delvers in play on the floor at the moment of the roll
(`systems.InPlay`: alive, not escaped, not left behind). Allies, captives and the hound never count.
It multiplies a kill's item chance and potion chance (after the floor factor and the Blessing, capped at
1) and every Spire gold amount (before the rounding). Never a container's item weights or potion chance,
never a gem chance. A field never takes it.

The count is read where the roll is made: at a container's first open (`openContainer`), and on the
tick in the kill consumer, from the entity manager as `killerBlessed` reads it (no session lock).

Files: `loot_tuning.go` (`PartyBonusPerMember` 0.2, `PartyBonusMaxExtra` 2), a new `party_bonus.go`,
`monster_drops.go`, `container_roll.go` / `currency_roll.go` (fill the slice-3 hook), tests.

## Acceptance Criteria
- [ ] Bonus is 1.0 solo, 1.2 with two in play, 1.4 with three; a fourth would not raise it
- [ ] An escaped, dead or left-behind delver, an ally and a captive never count
- [ ] A kill's item and potion chances and every gold amount take it; container weights, container potion and gem chances do not
- [ ] An elite on floor 10, blessed, party of 3: item chance 0.25 × 1.25 × 1.10 × 1.4, capped at 1
- [ ] A field roll never takes it
- [ ] `make test` (with lint and check) passes in game-service

## Blocked By
I-KX24C-2, I-KX24C-3

## Spec Reference
FS-KX24C §C R13–R15; §A R6, R8. User stories 13, 14.

## TDD Approach
- RED: `partyBonus` over entity sets of 1, 2, 3, 4 delvers in play plus one escaped and one ally
- GREEN: the count, then wire it into the kill chances and the gold amount
