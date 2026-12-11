---
id: I-S7HGK-4
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-3]
labels: [ready-for-agent]
title: "FS-S7HGK slice 4: a board quest done in an earlier period is taken again as a fresh instance (game-service)"
---
Implements FS-S7HGK §C Requirements 9 (done below n), 11 (over a done state); §Amends FS-VHYYH (R20, R27); ADR-0127 Decision 3

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

A board quest in the posting is also available when the character's state for it is done with a completion number below the current period n.

Accepting it there turns the stored row into a fresh instance in one conditional write in the repository: state in progress, every objective at 0, a new acceptance id, completion n. The write applies only `WHERE state = 'done' AND completion = <the number the tracker read>`. If it matches no row, accept refuses `not_available` and resyncs the tracker, as the "already stored" path does. The tracker takes the new instance. A stale tracker of the old instance can never save over it: saves match by acceptance id, and the load replaces on a different acceptance id (state.go). No schema change. A done row under n stays unavailable until the next period.

## Acceptance Criteria

- [ ] Done under n−1 and posted in n: available; accept makes it in progress at 0 with completion n and a new acceptance id.
- [ ] Done under n: not available.
- [ ] Two accepts racing for one done row (repository test, two stores): one applies; the other gets `not_available`.
- [ ] One board quest done in two periods is paid in full both times: distinct keys, the second credit and grant not already applied (turn-in test with fake payers).
- [ ] A save from a tracker holding the old instance changes nothing.
- [ ] The earlier completion's owed-reward rows are untouched.
- [ ] game-service `make test` green; `make test-db` in common if the repository tests need the database (docs/db-tests-guide.md).

## Expected files

- `game-server/game-service/internal/quest/repository.go` (`Store` gains a repeat accept), `repository_test.go`
- `game-server/game-service/internal/quest/module.go` (`Store` interface, accept), `module_test.go`
- `game-server/game-service/internal/quest/state.go` (`availableTo`)
- `game-server/game-service/internal/quest/turn_in_test.go`

## Blocked By

I-S7HGK-3

## Spec Reference

FS-S7HGK §C R9, R11; amends FS-VHYYH R20, R27. Acceptance Criteria "Postings" 5, "Commands and keys" 2, 3, 5. User stories 16, 17, 18.

## TDD Approach

- RED: the module test "done under n−1, accept, fresh instance at completion n"; the repository race test.
- GREEN: the conditional update and the availability rule.
