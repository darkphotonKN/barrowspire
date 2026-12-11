---
id: I-1GZGD-15
status: done
implements: FS-1GZGD
blocked_by: [I-1GZGD-13]
labels: [ready-for-agent]
title: "FS-1GZGD change slice: the letter panel shows an expired letter grey and \"Expired\", its Take held, and no longer crumbles it on Take (game-client)"
---
Implements FS-1GZGD §Change: Delete letters

**Author: agent** (the owner asked for letter delete to be built by agents, game-server included, 2026-12-11). Client lane.

## What to Build

The client counts a letter expired when `expiresAt` is at or before its now, or once a Take of
it answered `LETTER_EXPIRED` (the store keeps that per letter). Its list row is grey with
"Expired" in place of its time, no lit seal dot, its glyph dim. The open letter's days-left line
reads "Expired" in grey; the Enclosed row's slots are faded; Take is held (drawn, not pressable);
a taken expired letter keeps the Taken stamp and no Take. Opening an expired unread letter marks
it read but lowers no count locally; `initialLetter` skips expired letters when looking for the
first unread. A Take answered `LETTER_EXPIRED` keeps the letter in the list, shown expired, no
warning line, then confirms the summary. The crumbled line stays only for a mark read answered
`LETTER_EXPIRED`.

## Files expected to touch

- `game-client/src/mailbox/mailbox.ts` (an `expired` judgement, `letterRow`, `letterDetail`,
  `expiryLine`, `takeView`, `takeOutcome`, `initialLetter`, `afterRead`), `mailbox.test.ts`
- `game-client/src/stores/mailboxStore.ts` (an expired-by-answer mark; `take`'s
  `LETTER_EXPIRED` path; `select`'s local count), `mailboxStore.test.ts`
- `game-client/src/ui/LetterPanel.ts` (grey row, "Expired", faded slots, held Take),
  `LetterPanel.test.ts`
- `game-client/src/ui/letterPanelLayout.ts` only if the held Take or row label needs a rect

## Acceptance Criteria

- [x] An expired letter's row is grey with "Expired"; its open view shows "Expired", faded
      enclosures, and a Take that cannot be pressed.
- [x] Opening an expired unread letter lowers no count; opening the panel skips expired letters
      when choosing the first unread.
- [x] A Take answered `LETTER_EXPIRED` leaves the letter in the list, shown expired, with no
      crumbled line; one summary fetch follows.
- [x] A mark read answered `LETTER_EXPIRED` still crumbles the letter as before.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass in game-client.

## Blocked By

I-1GZGD-13 (the server lists expired letters and lets them be read; the presenter can be built
against the store's fake API first, but the panel only shows them once 13 lands).

## Spec Reference

FS-1GZGD §Change: Delete letters, L15–L17 (and the first three game-client acceptance criteria).

## TDD Approach

- RED: `letterRow` of a letter whose `expiresAt` is before now has the expired look and
  "Expired"; `takeView` of it holds the button.
- GREEN: one `expired(letter, now)` rule the row, the detail and the Take view all read.
