---
id: I-JKGJF-3
status: done
implements: FS-JKGJF
blocked_by: [I-JKGJF-1, I-9TR4A-1]
labels: [ready-for-agent]
title: "FS-JKGJF slice 3: the trial lays one locked reliquary through its FS-9TR4A builder"
---
Implements FS-JKGJF §B (R13, R14, R22)

**Lane: AFK (game-service).** One row in the trial's kinds table. No client change: the kind's
looks are FS-9TR4A's own client issues. **Hotspot:** every per-kind slice (I-JKGJF-3 to -8) edits
`internal/game/dev_room_trial.go` and its test: run them one at a time.

**Blocked on a sibling id:** `I-9TR4A-1` stands for *the FS-9TR4A issue that builds the locked reliquary* (its builder
and lay call). The coordinator replaces it with that issue's id once FS-9TR4A is sliced.

## What to Build

Add the locked reliquary's row to the trial's kinds table, calling the builder that FS-9TR4A's issue lands,
forced on: no roll, no per-floor gating or count, exactly one. The builder picks its room (and any
second room it needs) by its own fit rules, never the start room and never a room an earlier row
took. Whatever floor state the builder reads that the Spire's floor build would have set for it
(a planned room content, a hidden room, run state such as a key), the trial sets the same way for
this kind only. Do not copy or restate the kind's mechanics here.

The reliquary's key room and its forcing ambush are FS-9TR4A's; the ambush stands at the seated
level (20) for one living delver.

If the fixed layout has no room that fits, change the trial's seed or parameter set
(`Tunes FS-JKGJF`, R10) so every row so far fits, and say so in the PR.

## Files expected

- `game-server/game-service/internal/game/dev_room_trial.go` (one kinds-table row, any per-kind
  setup) and `dev_room_trial_test.go`
- Maybe: the trial's seed / params table in the same file
- Not expected: the kind's own files (its builder is FS-9TR4A's), `session.go`, any client file,
  `internal/matchmaker`, `internal/match_queue`

## Acceptance Criteria

- [x] A built trial holds exactly one locked reliquary, in a room of its own, not the start room, laid by
  FS-9TR4A's builder; every earlier row's kind is still there.
- [x] Its mechanics work in the trial as on a Spire floor (one test through the kind's own
  happy path, using its public behaviour, not its internals).
- [x] The trial still settles nothing (I-JKGJF-1's test green).
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

I-JKGJF-1; the FS-9TR4A issue that builds the locked reliquary (`I-9TR4A-1`, coordinator fills).

## Spec Reference

FS-JKGJF §B R13 (locked reliquary row), R14, R22. User stories 2, 7, 8, 15. Edge states: a kind's builder
finds no room; a kind not yet built.
