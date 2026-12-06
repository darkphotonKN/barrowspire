---
id: I-36KZS-4
status: done
implements: FS-36KZS
blocked_by: [I-36KZS-1, I-36KZS-2]
labels: [ready-for-agent]
title: "FS-36KZS slice 4: reward chambers, 25% on floors 2 to top-1, the merchant or a better chest behind a mystery wall, additive (game-service)"
---
Implements FS-36KZS §E (Requirements 30-32)

**Lane: agent (AFK).** Server work is In under the hidden-escape charter.

## What to Build

- New `internal/game/reward_chamber.go`: `RewardChamberFloorChance = 0.25`,
  `RewardChamberMerchantShare = 0.5`, a stream constant apart from `roomContentsStream` and
  `hiddenCacheStream`. The roll (R31-R32): inside `generateDungeonFloor`'s try loop, once the seed
  is drawn, a PCG seeded from that seed and the depth decides whether floors 2..top-1 ask the
  generator for a reward chamber, and what it holds: the merchant or the better chest at 50/50,
  the chest whenever `floorDraw.merchant` is set. No draw from `s.spawnRand`.
- Laying (R30): on the chamber's back-row middle cell, `layBetterChest` for the chest; for the
  merchant, FS-9JV5K's NPC and stock (the tome offer included) laid at that spot, falling back to
  a fixture search over the chamber. Laid before the mystery walls so slice 2 conceals it.
- A floor whose generator found no fitting room for it has none, logged at debug.

Expected files: new `game-server/game-service/internal/game/reward_chamber.go`,
`reward_chamber_test.go`; `internal/game/dungeon_floor.go` (`generateDungeonFloor`, `layDungeon`),
`merchant.go` (lay the merchant at a given spot, if `layMerchant` cannot be reused as is).
Hotspot: `dungeon_floor.go` (slice 3 and FS-2A6D8 edit it too; take it after slice 3).

## Acceptance Criteria

- [ ] Over many seeded floors 2..top-1 the reward-chamber rate is 25% within tolerance; floor 1 and the top never ask.
- [ ] The merchant and the chest split about 50/50; a floor that drew its own merchant always gets the chest.
- [ ] A seeded floor's room contents, encounter, challenge, merchant, fountain and seals are identical with the reward roll forced on and forced off.
- [ ] The merchant behind the wall sells FS-9JV5K's stock; the chest is a better chest; both are concealed until the wall opens.
- [ ] A floor can hold its owed chamber and a reward chamber in different rooms.
- [ ] `make test` (game-service) green.

## Blocked By

I-36KZS-1 (reward chambers in the layout), I-36KZS-2 (the wall that hides them)

## Spec Reference

FS-36KZS §E R30-R32; user stories 16-19.

## TDD Approach

- RED: `reward_chamber_test.go`: forcing the roll on a seeded floor 2 lays a better chest in its chamber, concealed; the floor's room contents equal the same seed's with the roll off.
- GREEN: the roll, the ask, the laying.
