---
id: I-310T5-1
status: done
implements: FS-310T5
blocked_by: []
labels: [ready-for-agent]
title: "FS-310T5 slice 1: the reason-less interact refusals name their reason, door_locked and too_far (game-service)"
---
Implements FS-310T5 §F (Requirements 28–29)

**Lane: agent (AFK), by the owner's override "do the server work" (charter A5, 2026-12-02).**
game-service only. No proto, gateway or generated-code change: the reply's `reason` field already
exists (`sendRefusalToPlayer`).

## What to Build

Every interact refusal that today sends only free text sends a stable reason beside its unchanged
message, through `sendRefusalToPlayer`:

- the locked escape door (`session.go` ~2703, "escape door is locked") → `door_locked`;
- every "too far away to interact" site → `too_far`: `session.go` ~2458, ~2525, ~2600, ~2625,
  ~2688, ~2764; `seal.go` ~534; `tome.go` ~350; `way_out.go` ~132; `class_book_draught.go` ~34;
  `run_currency.go` ~124.

The two reasons are named constants beside the other refusal reasons (`RefusalDoorLocked`,
`RefusalTooFar`, e.g. in `errors.go` or beside `RefusalBagFull`). The returned errors
(`ErrOutOfRange`, the locked door's) are unchanged. Log with `slog`, as the sites do. After this,
`sendErrorToPlayer` has no caller with the interact action.

Expected files: `game-server/game-service/internal/game/{session,seal,tome,way_out,class_book_draught,run_currency,errors}.go`
and their tests (`session_test.go` or a new `interact_reasons_test.go`). Touches `session.go`,
which I-310T5-2 also touches (other regions): not in the same wave.

## Acceptance Criteria

- [ ] Each former "too far away to interact" site replies `success: false`, `reason: "too_far"`, `message: "too far away to interact"`, and returns `ErrOutOfRange` as before.
- [ ] The locked escape door replies `reason: "door_locked"`, `message: "escape door is locked"`.
- [ ] No interact refusal is sent without a reason (a test or a source check that `sendErrorToPlayer` has no `ActionInteract` caller).
- [ ] The field world's same reaches carry the same reason; field tests pass unchanged.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

## Blocked By

None

## Spec Reference

FS-310T5 §F R28 (the reasons, the message kept), R29 (no reason-less interact refusal left);
user story 19 (Kranti: every refusal named). The client's lines for them are I-310T5-4.

## TDD Approach

- RED: a table test over a door, a container, the stairs and a seal piece out of reach, asserting the reply's `reason` is `too_far`; one for the locked escape door asserting `door_locked`.
- GREEN: swap each `sendErrorToPlayer` site for `sendRefusalToPlayer` with the constant.
