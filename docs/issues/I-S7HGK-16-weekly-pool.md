---
id: I-S7HGK-16
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-11]
labels: [ready-for-agent]
title: "FS-S7HGK slice 16: the six weekly board quests (content)"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X24–X27)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

Six definition files in `game-server/game-service/internal/quest/definitions/`, each `giver: notice_board`, `cadence: weekly`, with the poster, tier, objective, count and reward of X24's table, a header comment naming the FS requirement (as the daily files do), offer / in-progress / turn-in lines in the poster's voice, an objective note per objective, talk lines on every talk step, a source line on each collecting objective, and a description ending in a "Where:" line:

- `board_weekly_wolves_at_the_fold` (tier one, kill 50 `wolf` in `gentle_meadows`, `drover`, 600 gold + 2 Restoring Draughts)
- `board_weekly_bristle_for_the_goodwife` (tier one, 15 Boar Bristles, icon `generic`, chance 0.5, `boar` in `gentle_meadows`, `goodwife`, 650 gold + 2 Restoring Draughts)
- `board_weekly_the_alewifes_feast` (tier one, `in_order`: talk `alewife`, talk `chandler`, kill 20 `boar` in `gentle_meadows`, talk `smith`; `alewife`; 700 gold + 3 Restoring Draughts)
- `board_weekly_fifty_on_the_third_floor` (tier two, kill 50 on `place: spire`, `floor: "3"`, `gravedigger`, 1400 gold + 2 Grand Heal Potions)
- `board_weekly_three_times_past_the_third` (tier two, `floor_passed` floor 3 count 3, `veteran`, 1300 gold + 1 Grand Heal Potion; the description says it takes three climbs)
- `board_weekly_ash_for_the_confessor` (tier two, 20 Barrow Ash, icon `pouch`, chance 0.4, any monster on `place: spire`, `floor: "2"`, `confessor`, 1500 gold + 2 Grand Heal Potions)

`goldenKnown` gains NPC `goodwife` and item template `aa900000-0000-0000-0000-000000000004` (Grand Heal Potion); regenerate the golden. The client's `npcNames` already names `goodwife`; update `boardQuests.fixture.ts`'s comment counting the shipped pool if it counts it.

## Acceptance Criteria

- [x] The six load with the real known set (`config/quests_test.go`) and are in the golden with `cadence: weekly`; none gives experience.
- [x] Each tier holds the kinds X24 names (a test reading the pool's weekly quests by tier and commission kind).
- [x] A level 1–4 character's weekly posting is one of the tier-one three, a level 5+ one of the tier-two three.
- [x] game-service `make test`; client vitest (`npcNames.test.ts` holds every named NPC) green.

## Expected files

- `game-server/game-service/internal/quest/definitions/board_weekly_*.yaml` (6)
- `game-server/game-service/internal/quest/golden_test.go` (`goldenKnown`), `samples_test.go` or `board_test.go` (the pool test)
- `game-client/src/data/quests.golden.json` (regenerated), `game-client/src/data/boardQuests.fixture.ts` (comment only, if needed)

## Blocked By

I-S7HGK-11

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X24–X27. Acceptance Criteria "Content". X25 records the climb-count fact.

## TDD Approach

- RED: the weekly pool test (six, three per tier, kinds per X24, no experience) fails with no files.
- GREEN: the six files; then `go test ./internal/quest -run TestDefinitions_MatchTheGolden -update`.
