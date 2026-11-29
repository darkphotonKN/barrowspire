---
id: I-JKGJF-7
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-1, I-0CQS4-3, I-JKGJF-6]
labels: [ready-for-agent]
title: "FS-JKGJF slice 7: the trial lays one wall clue through its FS-0CQS4 builder"
---
Implements FS-JKGJF §B (R13, R14, R22)

**Lane: AFK (game-service).** One row in the trial's kinds table. No client change: the kind's
looks are FS-0CQS4's own client issues. **Hotspot:** every per-kind slice (I-JKGJF-3 to -8) edits
`internal/game/dev_room_trial.go` and its test: run them one at a time.

**Blocked on a sibling id:** `I-0CQS4-3` stands for *the FS-0CQS4 issue that builds the wall clue* (its builder
and lay call). The coordinator replaces it with that issue's id once FS-0CQS4 is sliced.

## What to Build

Add the wall clue's row to the trial's kinds table, calling the builder that FS-0CQS4's issue lands,
forced on: no roll, no per-floor gating or count, exactly one. The builder picks its room (and any
second room it needs) by its own fit rules, never the start room and never a room an earlier row
took. Whatever floor state the builder reads that the Spire's floor build would have set for it
(a planned room content, a hidden room, run state such as a key), the trial sets the same way for
this kind only. Do not copy or restate the kind's mechanics here.

FS-0CQS4's clue always points at a real target. In the trial its target is one the trial already
holds (the cache, or the reliquary's key once I-JKGJF-3 is in), picked by the clue's builder.
Blocked on I-JKGJF-6 so a target exists.

If the fixed layout has no room that fits, change the trial's seed or parameter set
(`Tunes FS-JKGJF`, R10) so every row so far fits, and say so in the PR.

## Files expected

- `game-server/game-service/internal/game/dev_room_trial.go` (one kinds-table row, any per-kind
  setup) and `dev_room_trial_test.go`
- Maybe: the trial's seed / params table in the same file
- Not expected: the kind's own files (its builder is FS-0CQS4's), `session.go`, any client file,
  `internal/matchmaker`, `internal/match_queue`

## Acceptance Criteria

- [ ] A built trial holds exactly one wall clue, in a room of its own, not the start room, laid by
  FS-0CQS4's builder; every earlier row's kind is still there.
- [ ] Its mechanics work in the trial as on a Spire floor (one test through the kind's own
  happy path, using its public behaviour, not its internals).
- [ ] The trial still settles nothing (I-JKGJF-1's test green).
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-1; the FS-0CQS4 issue that builds the wall clue (`I-0CQS4-3`, coordinator fills), I-JKGJF-6.

## Spec Reference

FS-JKGJF §B R13 (wall clue row), R14, R22. User stories 2, 7, 8, 15. Edge states: a kind's builder
finds no room; a kind not yet built.
