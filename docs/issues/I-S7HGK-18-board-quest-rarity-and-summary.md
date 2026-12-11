---
id: I-S7HGK-18
status: open
implements: FS-S7HGK
blocked_by: []
labels: [ready-for-agent]
title: "FS-S7HGK slice 18: a board quest's rarity and summary, their startup faults, the eighteen authored values, the golden and the client's definitions"
---
Implements FS-S7HGK §Change: The notice board window (Requirements W1–W5, W20, W21)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **Definitions** (W1, W2): `definitionFile` reads `rarity` and `summary`; `Definition` gains `Rarity` (a type with the five values `common`, `uncommon`, `rare`, `epic`, `legendary`, lowest first) and `Summary`. Nothing on the server reads them but the check and the golden; the draw (`board.go`) is untouched.
- **Faults** (W3), beside `checkCadence` in `checkBoard`, each naming the file: a board quest with no rarity; with no or a blank summary; a rarity outside the five; a rarity or a summary on a quest that is not a board quest; a summary over 60 characters (`utf8.RuneCountInString`, not `len`) or holding a line break.
- **Content** (W20): add `rarity:` and `summary:` to each of the eighteen `board_*.yaml` files exactly as W20's table has them.
- **Golden** (W4): `goldenQuest` carries `rarity` and `summary` (empty strings on every quest that is not a board quest); regenerate with `-update`.
- **Client** (W4): `QuestDef` gains `rarity: QuestRarity` (`""` or one of the five) and `summary: string`; `questGoldenFaults` knows both keys, refuses an unknown rarity and a summary that is not a string. Add both to the test fixtures that build a `QuestDef` (`boardQuests.fixture.ts`, `questItems.fixture.ts`, and any test literal the type check finds).
- No proto, WebSocket, HTTP or migration change (W5).

## Acceptance Criteria

- [ ] Each W3 fault stops the load with the file and the fault named (one `load_test.go` case each); a non-board quest with neither field loads.
- [ ] A 60-character summary loads; 61 characters is refused; a summary of 60 multi-byte characters loads.
- [ ] The eighteen board quests load with W20's rarity and summary (a test reads the catalogue and holds each id to its rarity).
- [ ] The golden carries `rarity` and `summary` for every quest, empty on the seven non-board quests; `TestGoldenOf_*` holds it.
- [ ] The client's `questGoldenFaults` passes the shipped golden and names an unknown rarity; `tsc --noEmit` passes with the new fields.
- [ ] game-service `make test`; client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- `game-server/game-service/internal/quest/definition.go`, `load.go`, `load_test.go`
- `game-server/game-service/internal/quest/definitions/board_*.yaml` (the eighteen)
- `game-server/game-service/internal/quest/golden_test.go`, `game-client/src/data/quests.golden.json` (regenerated, never hand-edited)
- `game-client/src/data/quests.ts`, `quests.test.ts`, `boardQuests.fixture.ts`, `questItems.fixture.ts`

## Blocked By

None

## Spec Reference

FS-S7HGK §Change: The notice board window: W1–W5, W20, W21. Acceptance Criteria "Definitions and the golden". game-service CONTEXT "Rarity", "Summary".

## TDD Approach

- RED: `load_test.go` one case per W3 fault, and a summary-length table (60, 61, 60 multi-byte); the client's `quests.test.ts` case for an unknown rarity.
- GREEN: the two fields, the faults, the eighteen files' values; then the golden and the client type.
