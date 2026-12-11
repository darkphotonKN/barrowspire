---
id: I-S7HGK-2
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-1]
labels: [ready-for-agent]
title: "FS-S7HGK slice 2: board quest definitions, max_level and poster, validated and in the golden (game-service + client golden)"
---
Implements FS-S7HGK §B Requirements 4–8; §Amends FS-VHYYH (R3)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

Definitions learn two optional fields:
- `max_level` in prerequisites, for any quest. Availability holds only from `min_level` to `max_level` inclusive, 0 meaning no bound. This is applied in `availableTo` for every quest.
- `poster`, an NPC id checked as a giver's is.

A board quest is one whose giver is `notice_board` (a `Definition` helper, e.g. `IsBoardQuest()`). Startup refuses each fault of R8, naming the file and the fault, as the existing faults do:
- `max_level` below `min_level` or below 0;
- quest prerequisites on a board quest;
- a board quest's turn-in NPC not the board;
- the board as turn-in NPC under another giver;
- a board quest with no in-progress line;
- an `npc_talked` objective naming the board;
- a poster unknown, or the board itself;
- a poster on a quest that is not a board quest.

Every objective kind, `in_order` and quest items stay allowed on a board quest. The golden carries `prerequisites.max_level` and `poster` (empty when none). Regenerate it with `-update`; never hand-edit it. The client's golden types in `src/data/quests.ts` read both fields, and its test holds them.

No shipped definition changes; the pool comes in I-S7HGK-6 and I-S7HGK-7.

## Acceptance Criteria

- [x] A test definition with `max_level` loads; a level above it is not available, a level at it is.
- [x] Each R8 fault stops startup with its file and fault (load_test table rows).
- [x] A board quest with talk, delivery, collect, `floor_passed`, `run_escaped` objectives and `in_order` loads.
- [x] The golden carries `max_level` and `poster`; the client test reads them.
- [x] game-service `make test` and client vitest and typecheck green.

## Expected files

- `game-server/game-service/internal/quest/definition.go`
- `game-server/game-service/internal/quest/load.go`, `load_test.go`
- `game-server/game-service/internal/quest/state.go` (`availableTo`: `max_level`)
- `game-server/game-service/internal/quest/golden_test.go` (golden fields; `goldenKnown` gains `notice_board`)
- `game-client/src/data/quests.golden.json` (regenerated)
- `game-client/src/data/quests.ts`, `quests.test.ts`

## Blocked By

I-S7HGK-1 (the board's NPC id must be known)

## Spec Reference

FS-S7HGK §B R4–R8; amends FS-VHYYH R3, R8. Acceptance Criteria "Definitions" 1–3. User stories 24–26.

## TDD Approach

- RED: load_test rows for each R8 fault; an availability test at `max_level` and above.
- GREEN: the fields, the checks, the golden fields.
