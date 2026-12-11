---
id: I-S7HGK-13
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-12]
labels: [ready-for-agent]
title: "FS-S7HGK slice 13: the rollover push fires at the daily and weekly rollovers and withdraws before it sends (game-service)"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X10's push, X15)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- `armRollover` arms to the nearer of the next daily and weekly rollover (still at most `rolloverStep` at a time); `rolledOver` fires when either has passed.
- `pushLists` becomes: for each seat with a loaded tracker, under the member's guard, save the tracker's unsaved progress, withdraw its ended board quests (slice 12's withdrawal), then `sendList`. A failed save skips that seat's withdrawal (its list is still sent). The work runs off `Run`'s timer path without blocking a world loop or the message hub's loop; a guard held by a command is waited for, not refused.
- Monday 00:00 (both rollovers) is one push and one list per seat.

## Acceptance Criteria

- [x] Fake clock crossing a daily rollover: a seat's ended daily quest is withdrawn (ready → one letter) and its list sent without it; a weekly quest of the current week is untouched.
- [x] Crossing a weekly rollover alone (tunables moved apart): the weekly quest is withdrawn.
- [x] Both at once: one list per seat.
- [x] A seat with no tracker is skipped; a seat whose save fails is sent its list but not withdrawn.
- [x] Existing rollover tests (re-arm, early fire, step) still hold; game-service `make test` green.

## Expected files

- `game-server/game-service/internal/quest/board_rollover.go`, `board_rollover_test.go`
- `game-server/game-service/internal/quest/module.go` (seats, guards), `saver.go` if the save path is shared

## Blocked By

I-S7HGK-12

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X10 (push), X15. Acceptance Criteria "The list, the push, the client" 1. Edge States: inside a run at midnight, the card open at the rollover, handed to another pod. ADR-0128 Decision 2.

## TDD Approach

- RED: `board_rollover_test.go` two seats on a fake clock, one holding an ended ready daily quest and a current weekly one; assert the store's withdrawals and one list each.
- GREEN: the two-cadence timer and the withdraw-then-send push.
