---
id: I-PG5A4-5
status: done
implements: FS-PG5A4
blocked_by: [I-PG5A4-4]
labels: [ready-for-agent]
title: "FS-PG5A4 slice 5: the Left Alt card the first time a chest or a detected trap is in view in a run (game-client)"
---
Implements FS-PG5A4 §E (Requirements 31), §C (R19)

**Lane: agent (AFK).** game-client only. Touches `BarrowspireScene.ts`, an FS-310T5 hotspot: one
writer per wave.

## What to Build

1. **The trigger, pure** (`src/scenes/tutorialTriggers.ts`): `revealCardDue(state, inView)` is true
   when, by the reveal key's own in-view rule (`revealTargets.ts`, FS-0CQS4 R34: on the camera and in
   a visible region), a chest is in view (a container with `placedKind() === "chest"` that the reveal
   would outline: shut, or open still holding plunder; a sack, drop pile or hidden cache never) or any
   trap in `state.traps` is (all are detected). Reuse `revealTargets` and `inView` rather
   than restating them.
2. **The wiring** (`src/scenes/BarrowspireScene.ts`): judged on the run's frame while the player is
   alive (not dead, spectating or escaped); when true, the run asks the UI scene for `reveal_key` (the
   slice-4 gate keeps it once per account); while the floor's arrival card plays it reports
   `WorldBlockers.tutorial` (R19). Keep the scene's change to the call and the blocker.

Expected files: `src/scenes/tutorialTriggers.ts` (+ `tutorialTriggers.test.ts`),
`src/scenes/BarrowspireScene.ts` (+ a case in `BarrowspireScene.test.ts` if the wiring is testable
there), `src/scenes/revealTargets.ts` only to export what is reused.

## Acceptance Criteria

- [ ] A shut chest in a visible region on the camera → due; the same chest in an explored-but-not-visible region → not due.
- [ ] A detected trap in view → due; a sack, a drop pile, a hidden cache → not due.
- [ ] Dead, spectating or escaped → never judged.
- [ ] The card waits for the floor's arrival card; seen once per account (through slice 4's gate).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-PG5A4-4 (the seen-state gate the run's ask goes through).

## Spec Reference

FS-PG5A4 §E R31, §C R19; user story 3.

## TDD Approach

- RED: `revealCardDue` over a state with one shut chest in a visible region → true; in an explored region → false; a sack → false; a trap → true.
- GREEN: the helper over `revealTargets`, then the scene's call.
