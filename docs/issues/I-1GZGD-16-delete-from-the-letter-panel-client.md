---
id: I-1GZGD-16
status: done
implements: FS-1GZGD
blocked_by: [I-1GZGD-14, I-1GZGD-15]
labels: [ready-for-agent]
title: "FS-1GZGD change slice: a Delete button beside Take, faint while enclosures wait, and the next letter opens after a delete (game-client)"
---
Implements FS-1GZGD §Change: Delete letters, §API surface

**Author: agent** (the owner asked for letter delete to be built by agents, game-server included, 2026-12-11). Client lane.

## What to Build

Every open letter shows "Delete" in the panel's carved button style: left of Take at the right
end of the Enclosed row, or where Take would stand on a letter without enclosures. Pressable when
the letter has no enclosures, is taken (`claimed`), or is expired (I-1GZGD-15's rule); faint
otherwise, where a press sends nothing and shows "Take what is enclosed first." in the warning
line. A press sends `DELETE /api/mail/letters/{letterId}` at once (no confirm) through
`apiClient.deleteLetter` (I-1GZGD-14). On `204` or `404` the letter leaves the list, the next
older letter opens (else the newer, else "No letters wait for you."), opening it marks it read,
the seal drops by what the letter still counted, and one summary fetch confirms it.
`LETTER_HAS_ENCLOSURES` → "Take what is enclosed first."; any other failure → "The letter could
not be deleted. Try again."; the letter stays open. One Delete at a time; while it is in flight
neither Delete nor Take can be pressed, and while a Take is in flight Delete cannot be pressed.

## Files expected to touch

- `game-client/src/mailbox/mailbox.ts` (deletable rule, a delete view beside `takeView`, the
  copy constants, a delete outcome by code, the next-letter choice), `mailbox.test.ts`
- `game-client/src/stores/mailboxStore.ts` (`MailboxApi.delete`, a `deleting` flag, the
  `delete` action, the app store's wiring to `apiClient.deleteLetter`), `mailboxStore.test.ts`
- `game-client/src/ui/LetterPanel.ts` (the Delete button, faint state, press), `LetterPanel.test.ts`
- `game-client/src/ui/letterPanelLayout.ts` (the Delete rect beside Take, and on a letter
  without enclosures), `letterPanelLayout.test.ts`

## Acceptance Criteria

- [x] Every open letter shows Delete beside Take (or alone where Take would stand); it is faint on
      a non-expired letter with untaken enclosures, and a press there sends nothing and shows "Take
      what is enclosed first."
- [x] A press on a pressable Delete sends the request at once, no dialog; on `204` or `404` the
      letter leaves the list and the next older letter opens (else the newer, else "No letters
      wait for you."); one summary fetch follows.
- [x] `LETTER_HAS_ENCLOSURES` shows "Take what is enclosed first."; any other failure shows "The
      letter could not be deleted. Try again."; the letter stays open either way.
- [x] While a Delete is in flight neither Delete nor Take can be pressed; while a Take is in
      flight Delete cannot be pressed.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass in game-client.

## Blocked By

I-1GZGD-14 (the route and `apiClient.deleteLetter`), I-1GZGD-15 (the expired rule Delete reads).

## Spec Reference

FS-1GZGD §Change: Delete letters, L18–L23, §API surface (the client's use of the route) and the
remaining game-client acceptance criteria but the owner's check.

## TDD Approach

- RED: the store's `delete` of the open letter, answered `204`, removes it and selects the
  next older; a press on a faint Delete calls nothing and sets the hint.
- GREEN: `deletable(letter, now)` and the store action, then the panel's button.
