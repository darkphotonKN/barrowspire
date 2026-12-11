---
id: I-S7HGK-6
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-2, I-S7HGK-3]
labels: [ready-for-agent]
title: "FS-S7HGK slice 6: the six tier-one board quests, levels 1 to 4 (game-service content)"
---
Implements FS-S7HGK §F Requirements 25, 26, 28 (tier one), 29

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

Six definitions under `internal/quest/definitions/`, giver and turn-in `notice_board`, `max_level: 4`, each with:
- a poster;
- offer, turn-in and in-progress lines in the poster's voice;
- an objective note per objective;
- a "Where:" line ending the description where the player must go.

One quest of each kind:
- **Kill:** the Cottar's wolves. 5 `wolf` in `gentle_meadows`. 130 gold and 1 Restoring Draught.
- **Collect:** Boar Tusks for the Smith. 4 Boar Tusks, icon `generic`, chance 0.5, from `boar` in `gentle_meadows`, source line "Pried from boars in the Gentle Meadows.". 150 gold and 2 Restoring Draughts.
- **Delivery:** the Chandler's parcel. A Wrapped Parcel, icon `pouch`, delivered to `alewife` with her line. 100 gold.
- **Errand:** the Widower's question to `gravedigger`, with his line. 80 gold.
- **Climb:** `floor_passed` floor 1, poster `veteran`. 120 gold and 1 Restoring Draught.
- **Wager:** `run_escaped` once, poster `drover`. 140 gold.

Restoring Draught is `aa900000-0000-0000-0000-000000000002`. Ids are not to collide with shipped ones (the Warden's `the_first_stair` exists): use a `board_` prefix. No experience.

Extend `goldenKnown` with the NPCs and archetypes they name (`wolf`, the new NPC ids). Regenerate the golden. Extend `samples_test` for their shape and `config/quests_test.go`'s count and place checks (wolves and boars in the Meadows). Update client tests that count shipped quests.

## Acceptance Criteria

- [ ] All six load at startup against the real `questKnown()`; each names only ids the game holds.
- [ ] Their kinds are six distinct commission kinds; every one is in tier one (`max_level: 4`).
- [ ] Gold and items as above; none gives experience.
- [ ] The golden is regenerated; game-service `make test` and client vitest green.

## Expected files

- `game-server/game-service/internal/quest/definitions/board_*.yaml` (six new)
- `game-server/game-service/internal/quest/golden_test.go` (`goldenKnown`), `samples_test.go`
- `game-server/game-service/config/quests_test.go`
- `game-client/src/data/quests.golden.json` (regenerated), any client test counting quests

## Blocked By

I-S7HGK-2, I-S7HGK-3

## Spec Reference

FS-S7HGK §F R25, R26, R28, R29. Acceptance Criteria "Content" 1–2. User stories 10, 11, 20.

## TDD Approach

- RED: `samples_test` rows for the six (kind, tier, rewards); the config count.
- GREEN: the YAML files and `goldenKnown`.
