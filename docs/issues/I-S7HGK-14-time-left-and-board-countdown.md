---
id: I-S7HGK-14
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-11]
labels: [ready-for-agent]
title: "FS-S7HGK slice 14: board_rollovers on the quest list, time-left labels in the tracker and log, the card's countdown"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X16, X19–X21)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **Server** (X16): `QuestList` gains `BoardRollovers` (daily, weekly: the start of the next period of each, unix ms, by the module's clock) and `payload` sends `board_rollovers: {daily, weekly}` on the WebSocket `quest_list`. No HTTP or OpenAPI change.
- **Client store**: `questStore` keeps `board_rollovers` (an absent or malformed `board_rollovers` means none; the rest of the list is taken or dropped as today).
- **Time left** (X19, X20): one pure formatter (`<d>d <h>h`, `<h>h <m>m`, `<m>m`, `<1m`, rounded down, never negative) and a label "<Daily|Weekly> · <time> left" for a held board quest in progress or ready, by its golden `cadence` and the matching rollover moment against `Date.now()`. Shown in the quest tracker under the quest's name and in the quest log's pane under the name after "Posted by". None for paying out, non-board quests, or without `board_rollovers`. Redrawn at least once a minute while shown.
- **Card countdown** (X21): the board's card shows "New notices in <time>" under "New notices are pinned at dawn.", to the daily rollover; redrawn with the rows and at least once a minute while open; absent `board_rollovers`, the opening line alone.

## Acceptance Criteria

- [ ] Server: the list payload carries `board_rollovers` equal to the next daily and weekly period starts for a fake clock (a module test).
- [ ] Formatter cases: 3d 4h, 3h 12m, 12m, 59 s → "<1m", past → "<1m".
- [ ] Tracker and log models give the label for an in-progress and a ready daily and weekly board quest; none for paying out, a non-board quest, or no `board_rollovers`.
- [ ] The board's dialogue has the countdown line under its opening line, and none without `board_rollovers`.
- [ ] game-service `make test`; client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- `game-server/game-service/internal/quest/state.go` (`QuestList`, `payload`), `module.go` (`sendList`), their tests
- `game-client/src/stores/questStore.ts` (+ test), `game-client/src/types/gameState.ts` if the list type lives there
- a new `game-client/src/ui/boardTimeLeft.ts` (formatter + label, + test)
- `game-client/src/ui/questTrackerModel.ts`, `QuestTracker.ts`, `questLogModel.ts`, `QuestLogPanel.ts` (+ tests)
- `game-client/src/scenes/HubScene.ts` (`NPC_DIALOGUE.notice_board`), `scenes/telling.ts` if the line needs refreshing support

## Blocked By

I-S7HGK-11

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X16, X19–X21. Acceptance Criteria "The list, the push, the client" 2–4. Edge State: the client's clock is off.

## TDD Approach

- RED: the formatter table test; `questTrackerModel.test.ts` label for a held weekly quest with a fixed `now`; a module test for the payload's `board_rollovers`.
- GREEN: the field on the list, the store, the formatter, the models, the card line.
