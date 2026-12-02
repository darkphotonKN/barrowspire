---
id: I-PG5A4-4
status: done
implements: FS-PG5A4
blocked_by: [I-PG5A4-2, I-PG5A4-3]
labels: [ready-for-agent]
title: "FS-PG5A4 slice 4: the account's seen cards read and marked, and the welcome card the first time a character stands in the town (game-client)"
---
Implements FS-PG5A4 §C (Requirements 16–17), §D (R21–R24), §E (R34), §API surface (REST, consumed)

**Lane: agent (AFK).** game-client only, over the routes slice 2 adds (the generated `paths`, never a
hand-written type).

## What to Build

1. **The calls** (`src/utils/api.ts`): `listSeenTutorialCards()` → `GET /api/member/tutorials`, and
   `markTutorialCardSeen(id)` → `POST /api/member/tutorials/{cardId}/seen`, through `authed(...)` as
   the other member calls.
2. **The seen set** (`src/stores/tutorialStore.ts`, the `mailboxStore.ts` pattern): read once per
   load after sign-in; until it answers nothing is due and triggers are held, then judged if still
   true (R17); a failed read leaves nothing due this load, logged, never shown (R24); a card shown
   this load is never due again this load (R16); the press adds the id at once and sends the mark; a
   failed mark is logged and not retried in the load (R23). Dropped on sign-out. Ids it does not know
   are ignored.
3. **The gate**: the UI scene's `tutorialDue(id)` from slice 3 consults the store (unseen, not shown
   this load, read answered) before queuing; its `onPressed(id)` marks.
4. **The welcome's trigger** (`src/scenes/HubScene.ts`): on the town's first state with the player
   standing, the town asks for `welcome`; while its arrival card plays it reports
   `WorldBlockers.tutorial` so the card waits (R19). Any character of the account; never a field or a
   run.

Expected files: `src/utils/api.ts` (+ a `api.tutorials.test.ts`), `src/stores/tutorialStore.ts` (+
test), `src/ui/uiSceneTutorial.ts` (the gate), `src/scenes/HubScene.ts` (the trigger and the blocker)
(+ `HubScene.test.ts` or a small pure `welcomeDue` helper with its test). Does not touch
BarrowspireScene.ts.

## Acceptance Criteria

- [ ] With the read answering `[]`, a character standing in the town sees the welcome after the arrival card; pressing it sends `POST …/welcome/seen`.
- [ ] With the read answering `["welcome"]`, no welcome.
- [ ] Before the read answers, no card; a trigger held meanwhile is judged when it answers.
- [ ] A failed read: no card this load. A failed mark: not shown again this load; shown on the next load.
- [ ] A field world or a run never raises the welcome.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-PG5A4-2 (the routes and the regenerated client), I-PG5A4-3 (the card piece and its queue).

## Spec Reference

FS-PG5A4 §C R16–R17, §D R21–R24, §E R34; ADR-0111 4; user stories 1, 2, 10, 11, 14, 15.

## TDD Approach

- RED: a store test: read `[]` → `welcome` due; press → mark sent and not due again; mark rejects → still not due this load.
- GREEN: the store and the two calls, then the gate and HubScene's trigger.
