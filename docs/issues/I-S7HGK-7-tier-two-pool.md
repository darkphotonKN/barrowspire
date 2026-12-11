---
id: I-S7HGK-7
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-6]
labels: [ready-for-agent]
title: "FS-S7HGK slice 7: the six tier-two board quests, level 5 and up (game-service content)"
---
Implements FS-S7HGK §F Requirements 25, 27, 28 (tier two), 29

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

Six definitions, giver and turn-in `notice_board`, `min_level: 5`, written as in slice 6:
- **Kill:** a marked one. 1 elite on floor 2 (`place: spire`, `floor: 2`, `elite: true`), a plain notice with no poster. 300 gold and 1 Superior Heal Potion.
- **Kill:** the third floor. 15 monsters on floor 3 (`place: spire`, `floor: 3`), poster `gravedigger`. 320 gold.
- **Collect:** Bone Shards for the Pilgrim. 6 Bone Shards, icon `skull`, chance 0.4, from `place: spire`, source line "Taken from the Spire's dead, on any floor.". 300 gold and 1 Superior Heal Potion.
- **Delivery:** the Penitent's confession. A Sealed Confession, icon `scroll`, delivered to `confessor` with his line. 200 gold.
- **Climb:** `floor_passed` floor 2, poster `veteran`. 250 gold.
- **Errand, in order:** the Bellringer's debt. Talk to `bellringer` with his line, then 10 monsters on floor 2; the return is the turn-in. Poster `bellringer`. 400 gold and 2 Superior Heal Potions.

Superior Heal Potion is `aa900000-0000-0000-0000-000000000003`. Every run is at least 3 floors high (`spireHeightOdds`), and elites roll on every floor (`eliteChance`). Regenerate the golden; extend `samples_test` and `config/quests_test.go`.

## Acceptance Criteria

- [ ] All six load against the real `questKnown()`; floor values 2 and 3 and `elite: "true"` pass validation.
- [ ] Kinds: two kills, collect, delivery, climb, errand. All are tier two (`min_level: 5`). The draw's kind walk (slice 3) never posts both kills while another kind is eligible.
- [ ] Gold and items as above; none gives experience.
- [ ] The golden is regenerated; game-service `make test` and client vitest green.

## Expected files

- `game-server/game-service/internal/quest/definitions/board_*.yaml` (six new)
- `game-server/game-service/internal/quest/golden_test.go`, `samples_test.go`
- `game-server/game-service/config/quests_test.go`
- `game-client/src/data/quests.golden.json` (regenerated)

## Blocked By

I-S7HGK-6 (one golden regeneration at a time; the same test files)

## Spec Reference

FS-S7HGK §F R25, R27, R28, R29. Acceptance Criteria "Content" 1–2. User stories 7, 10, 11, 20.

## TDD Approach

- RED: `samples_test` rows for the six; the config count.
- GREEN: the YAML files.
