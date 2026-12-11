---
id: I-1GZGD-13
status: done
implements: FS-1GZGD
blocked_by: []
labels: [ready-for-agent]
title: "FS-1GZGD change slice: an expired letter stays in its member's mailbox, counted nowhere, readable (notification-service)"
---
Implements FS-1GZGD §Change: Delete letters

**Author: agent** (the owner asked for letter delete to be built by agents, game-server included, 2026-12-11). Server lane, built by an agent at the owner's direct request. No contract shape
change: only the list and mark-read operations' descriptions in the gateway move.

## What to Build

notification-service stops hiding expired letters. `ListLetters` returns every letter addressed
to the member or to all that is not expired, or is expired and either addressed to the member
alone or a broadcast the member has a `letter_states` row for; newest first, at most 50
(`mailboxSize`). The summary is unchanged (expired letters already count nowhere). Mark read of
an expired letter in the member's mailbox succeeds; mark read of an expired broadcast with no
state row is still refused `LETTER_EXPIRED` and creates no row. The claim is unchanged
(`LETTER_EXPIRED` for any expired letter). Keep one definition of "in the member's mailbox" in
the repository, so the delete (I-1GZGD-14) reuses it.

## Files expected to touch

- `game-server/notification-service/internal/mailbox/repository.go` (the list's visibility
  predicate; a lookup that says whether an expired letter is in the member's mailbox)
- `game-server/notification-service/internal/mailbox/service.go` (`MarkLetterRead`; the
  `Repository` interface if a method is added)
- `game-server/notification-service/internal/mailbox/repository_trace.go` (regenerated with
  `go generate -run gowrap ./...` if the interface changes; never hand-edited)
- `game-server/notification-service/internal/mailbox/repository_test.go`,
  `service_test.go` (and `claim_db_test.go` or a new `*_db_test.go` for the DB cases)
- `game-server/api-gateway/internal/gateway/mailbox/typed.go` (the list-my-letters and
  mark-letter-read descriptions: "non-expired" and "an expired one is refused" no longer hold)
- `game-server/api-gateway/openapi.yaml`, `game-client/src/api/generated/schema.d.ts`
  (regenerated with `make openapi client` for the description change; never hand-edited)

## Acceptance Criteria

- [x] An expired one-member letter appears in its member's mailbox, newest-first among the rest,
      and a claim of it is refused `LETTER_EXPIRED`; nothing is granted or credited.
- [x] An expired broadcast appears for a member with a state row for it and not for a member
      without one; a member who signs up after it expired never sees it.
- [x] With 50 newer letters, an expired letter falls off the bottom of the mailbox.
- [x] An expired letter, read or unread, claimed or not, counts in no summary number and never
      sets `newestLetterAt`.
- [x] Mark read of an expired letter in the mailbox succeeds and sets `read_at`; mark read of an
      expired broadcast the member has no row for is refused `LETTER_EXPIRED` and creates no row.
- [x] `make test` in notification-service and api-gateway pass; `make test-db` (opt-in DB tests,
      `docs/db-tests-guide.md`) passes for the new DB cases.

## Blocked By

None

## Spec Reference

FS-1GZGD §Change: Delete letters, L1–L5 (and its first five notification-service acceptance
criteria).

## TDD Approach

- RED: a DB test with a member's expired personal letter, an expired broadcast the member read,
  and an expired broadcast they never touched: the list holds the first two, not the third.
- GREEN: the list's `WHERE` keeps an expired letter when it is the member's own or has their
  state row.
