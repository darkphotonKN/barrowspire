---
id: I-S7HGK-5
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-3]
labels: [ready-for-agent]
title: "FS-S7HGK slice 5: at the rollover every seated player is sent their own fresh quest list (game-service)"
---
Implements FS-S7HGK §D Requirement 15

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

The quest module's `Run` loop also waits on a timer to the next rollover (from `periodNumber` and the injectable clock). When it fires, every seat on this pod with a loaded tracker is sent its own quest list through `sendList`, off every world loop and the message hub's loop. A seat with no tracker (a failed load) is skipped. The timer re-arms for the next rollover. Shutdown (`ctx` done) stops it. The clock and timer are injectable so the test needs no real midnight.

## Acceptance Criteria

- [x] With a fake clock crossing a rollover, each seated member with a tracker gets one `quest_list` carrying the new period's posting; a seat without a tracker gets none.
- [x] The timer re-arms; two rollovers send two lists.
- [x] `Run` still saves on its interval and stops on `ctx` done.
- [x] game-service `make test` green.

## Expected files

- `game-server/game-service/internal/quest/saver.go` (`Run`) or a new `board_rollover.go`, with its test
- `game-server/game-service/internal/quest/module.go` (iterate `seats`)

## Blocked By

I-S7HGK-3

## Spec Reference

FS-S7HGK §D R15. Acceptance Criteria "The list, the push, the card" 2. User story 16.

## TDD Approach

- RED: the fake-clock rollover test with two seats, one without a tracker.
- GREEN: the timer in `Run`.
