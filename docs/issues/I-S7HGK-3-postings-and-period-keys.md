---
id: I-S7HGK-3
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-2]
labels: [ready-for-agent]
title: "FS-S7HGK slice 3: per-character postings by board period, accept keyed by the period, board_done in the list (game-service)"
---
Implements FS-S7HGK §C Requirements 9, 10, 11 (accept over no state), 12, 13, 14; §D Requirement 16; ADR-0127

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

The board's rotation, in the quest module, with nothing stored (ADR-0127).

- **Periods.** Tunables: the rollover hour (0), the zone offset (+8 h), the period length (24 h) and the posted count (3). `periodNumber(t)` is R9's formula, with the clock injectable.
- **Commission kind.** `commissionKind(def)` is read from the first objective (R10).
- **The posting.** `posting(n, characterID, level)` is a pure function. Take the board quests whose level range holds the level and order them by 64-bit FNV-1a of `"<n>:<character id>:<quest id>"`, ties broken by id. Walk that order taking a quest of a kind not yet taken until the count is reached, then fill short from the rest in order. With fewer eligible than the count, all are posted.
- **Availability.** A board quest is available when it is in the character's posting and the character has no state for it. This slice keeps a done one unavailable; repeats are I-S7HGK-4.
- **Accept.** Accepting a board quest stores completion number n, the current period, instead of 1. The reward keys (`rewardKeyOf`) then carry n unchanged in format, and a later turn-in keeps n.
- **The list.** The quest list gains `board_done`: the ids of board quests done under the current period.

The level read is the character's current level (`Game.CharacterLevel`), as the list and accept already read it. This is the charter default in R10.

## Acceptance Criteria

- [x] The period number at 23:59:59 and 00:00:00 UTC+8 differs by one; the tunables move the boundary.
- [x] The posting is at most 3, stable for the same (n, character, level, pool), and generally different between characters.
- [x] The posting takes no two of one kind while another kind is eligible; with fewer than 3 eligible it holds them all.
- [x] A posted board quest with no state is in `available`; one not posted, held, or done is not.
- [x] Accept stores completion n; a turn-in in period n+2 pays under `quest:<character>:<quest>:<n>`.
- [x] Abandon deletes as ever. Accepting again the same period stores n again.
- [x] A held board quest that leaves the posting stays held and is turned in at the board.
- [x] `board_done` lists a board quest done under n and not one done earlier.
- [x] Board quests count toward the cap.
- [x] game-service `make test` green.

## Expected files

- `game-server/game-service/internal/quest/board.go` (new: period, kind, posting, tunables), `board_test.go`
- `game-server/game-service/internal/quest/state.go` (`availableTo`, `listOfLocked`, `QuestList` + `payload`)
- `game-server/game-service/internal/quest/module.go` (accept: completion n; the clock)
- `game-server/game-service/internal/quest/module_test.go`, `turn_in_test.go` (key carries n)
- `game-client/src/stores/questStore.ts` (accept and keep `board_done` from `quest_list`; a malformed one dropped as now), `questStore.test.ts`

## Blocked By

I-S7HGK-2

## Spec Reference

FS-S7HGK §C R9–R14, §D R16; ADR-0127 Decisions 1, 2, 4. Acceptance Criteria "Postings" and "Commands and keys" 1, 4, 6–8. User stories 7–9, 15, 18, 19, 28, 29.

## TDD Approach

- RED: `periodNumber` at the boundary; `posting` stability and the kind walk, table-driven; accept stores completion n.
- GREEN: `board.go`, then `availableTo` and accept.
