---
id: I-S7HGK-11
status: open
implements: FS-S7HGK
blocked_by: []
labels: [ready-for-agent]
title: "FS-S7HGK slice 11: a board quest's cadence, weekly periods and the weekly posting (game-service, golden)"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X1–X6, X17, X18)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **Cadence.** Definitions read `cadence` (`daily` default, or `weekly`) into `Definition`. The board's period tunables become per cadence: daily as today (`defaultBoardPeriods`, posted count 3), weekly with rollover offset 96 h, zone UTC+8, length 7 days, posted count 1 (X2). Keep `number`/`start` as the one formula.
- **Postings per cadence.** `posting` draws from one cadence's pool with that cadence's period number and posted count; `postingOf` (and every caller: `availableTo`, accept, `listOfLocked`) uses the quest's own cadence. Accept stores the current period of the quest's cadence as its completion number (X4).
- **`board_done` per cadence** (X17): done under the current period of the quest's own cadence.
- **Faults** (X5): cadence neither daily nor weekly; cadence on a quest that is no board quest; a board quest rewarding experience; a board quest with more than 9 reward items.
- **Golden** (X6): `goldenQuest` carries `cadence` (`daily`/`weekly` for board quests, empty otherwise); regenerate with `-update`. The client's quest definition type and reader take `cadence` (X18).

No weekly content yet: tests use fixture definitions. The shipped twelve stay daily and their postings unchanged.

## Acceptance Criteria

- [ ] Weekly period numbers: 2026-12-14 00:00 UTC+8 is 2971, one second earlier 2970; the tunables move the boundary.
- [ ] A fixture pool with daily and weekly quests: the daily posting never holds a weekly quest and vice versa; at most 3 daily and 1 weekly; each deterministic for the same period, character, level and pool.
- [ ] A weekly quest accepted in weekly period w stores completion w; it is not available again until weekly period w+1; done in w it is in `board_done` until w+1; it counts toward the cap.
- [ ] A daily quest's behaviour, keys and posting are unchanged (existing board tests green untouched).
- [ ] Each X5 fault stops the load with the file and fault named.
- [ ] The golden carries `cadence`; the client's golden reader and its tests accept it.
- [ ] game-service `make test`; client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- `game-server/game-service/internal/quest/board.go` (per-cadence periods and posting), `board_test.go`
- `game-server/game-service/internal/quest/definition.go`, `load.go` (`cadence`, faults), `load_test.go`
- `game-server/game-service/internal/quest/state.go` (`availableTo`, `listOfLocked`), `module.go` (`postingOf`, accept)
- `game-server/game-service/internal/quest/golden_test.go`, `game-client/src/data/quests.golden.json` (regenerated)
- `game-client/src/data/quests.ts`, `quests.test.ts`

## Blocked By

None

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X1–X6, X17, X18. Acceptance Criteria "Cadence and weekly periods". ADR-0128 Decision 5, 6; ADR-0127.

## TDD Approach

- RED: `board_test.go` weekly period number at the Monday boundary; a mixed fixture pool's two postings; `load_test.go` one case per X5 fault.
- GREEN: the cadence field, per-cadence periods and posting, the faults; then the golden.
