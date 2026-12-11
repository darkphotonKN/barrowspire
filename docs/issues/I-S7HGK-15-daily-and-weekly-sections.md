---
id: I-S7HGK-15
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-11]
labels: [ready-for-agent]
title: "FS-S7HGK slice 15: the board's card in Daily and Weekly sections, and its mark over both (client)"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X22, X23)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

*(Owner, 2026-12-12, during the build: Daily and Weekly are two tabs on the board card, not two sections
with headings. Built as tabs: the card opens on Daily, Tab or a press flips them, each tab's rows in R22's
order, a tab wears "?" or "!" over its own quests, an empty tab shows a faint line ("No notices today." /
"No notices this week."), a fresh list keeps the tab. No heading row kind. The criteria below were ticked
against the tab version: "heading" reads "tab".)*

- `boardRows` splits by each quest's golden `cadence`: a `heading` row "Daily", the daily rows in R22's order (ready, in progress, available, done), then a `heading` row "Weekly" and the weekly rows in the same order. A section with no rows has no heading. "Leave" after, as now.
- A new `heading` row kind: drawn faint, never picked, sends nothing (as the `done` row).
- The board's mark (`render/markers/quest.ts`, X23): unchanged rule over both cadences; add tests proving a ready weekly quest gives "?" and an available weekly one "!".

## Acceptance Criteria

- [x] A view with daily ready/in progress/available/done and weekly available/done gives: Daily, the four daily rows in order, Weekly, the two weekly rows.
- [x] Only weekly rows → no "Daily" heading; none at all → no headings.
- [x] A heading row takes no press and sends nothing.
- [x] Mark: "?" for a ready weekly quest, else "!" for an available weekly one, else none.
- [x] Every other NPC's rows unchanged; client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- `game-client/src/scenes/questTalk.ts` (`QuestRow`, `boardRows`, the row drawing), `questTalk.test.ts`
- `game-client/src/scenes/telling.ts` if the faint row is drawn there
- `game-client/src/render/markers/quest.ts` tests
- `game-client/src/data/boardQuests.fixture.ts` (a weekly fixture quest)

## Blocked By

I-S7HGK-11

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X22, X23. Acceptance Criteria "The list, the push, the client" 4–5.

## TDD Approach

- RED: `questTalk.test.ts` the mixed-cadence board view's rows in order with headings.
- GREEN: the cadence split and the heading row kind.
