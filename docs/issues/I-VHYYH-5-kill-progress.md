---
id: I-VHYYH-5
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-1, I-VHYYH-4]
labels: [blocked]
title: "FS-VHYYH slice 5: kills advance held quests at once, shown on the tick and saved (game-service)"
---
Implements FS-VHYYH §B Requirements 15–17; §C Requirement 23; §D Requirement 29; §E Requirements 32–35, 37

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

The tracker: a seated character's held objectives and progress, loaded at the seat, changed by accept and abandon. The quest module subscribes to the fact outlet; a matching fact raises progress on the world's loop, never past the count, and the new progress is sent on that tick. A quest becomes ready to turn in when its last objective is met. Saving: periodically (5 s, a tunable) while there are unsaved changes, at once when an objective is met, and before the character leaves a world, is handed off or is released. A save never lowers progress or moves a state backwards.

## Acceptance Criteria

- [x] A matching kill raises the objective's progress and the client receives it on that tick.
- [x] A kill matching no filter changes nothing; a filter on `elite`, `boss` or `top_boss` matches only such kills.
- [x] Progress stops at the count; all objectives of a quest count at once.
- [x] Progress is kept when the delver dies.
- [x] The quest becomes ready to turn in on the fact that meets its last objective, and that is saved at once.
- [x] Progress is saved within the interval and before leaving a world; a second pod loads what the first counted.
- [x] A save carrying a lower progress than the stored one changes nothing.
- [x] A character whose quest state cannot be loaded is seated, counts nothing, gets `try_again` on quest commands, and is loaded at the next seat.
- [x] No database call on the loop.
- [x] Tests pass

## Blocked By

I-VHYYH-1, I-VHYYH-4

## Spec Reference

FS-VHYYH §B Requirements 15–17; §C Requirement 23; §D Requirement 29; §E Requirements 32–35, 37: R15–R17, R23, R29, R32–R35, R37; stories 4, 6–8.

## TDD Approach

- RED: a held kill quest at 9 of 10, one matching fact, state is ready and a save was requested at once.
- GREEN: the tracker and the save path.
