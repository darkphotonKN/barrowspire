---
id: I-36KZS-5
status: done
implements: FS-36KZS
blocked_by: []
labels: [ready-for-agent]
title: "FS-36KZS slice 5: the client finds, outlines and opens mystery walls, with the timed interact's bar and their lore lines (game-client)"
---
Implements FS-36KZS §F (Requirements 33-36)

**Lane: agent (AFK).** Client only. Builds against §F R33's wire with fixtures; the end-to-end
check waits for I-36KZS-2. The look here is a plain working one (the secret door's cracks
pattern, `seal.ts`); the real look is I-36KZS-6 and never blocks this slice.

## What to Build

- Types (R33, `src/types/gameState.ts`): `BarrierKind` and `BARRIER_KINDS` gain `mystery_wall`;
  `TimedTargetKind` gains `shift`. Unknown kinds still parse.
- Outlined (R34): a detected shut mystery wall is already a reveal target (`revealTargets.ts` lists
  every shut barrier not a pit or portcullis); add a test that proves it, and that an open one is
  not. The minimap (`minimapMarks.ts`): `BARRIER_FAMILY` maps it to the secret-door family, named
  "Shifting wall" on hover; no mark once open.
- Opened (R35): the interact goes out as for any barrier; a `shift` timed interact shows the timed
  interact's own progress bar for its duration, as a search does (not the countdown bar). On a
  wall's `open` turning true the scene raises "You have shifted the balance of magick in the air."
  (`lore` tone, once).
- The switch (R36): `loreCopy.ts`'s `switch_thrown` line becomes "Far off, stone grinds on stone. A
  way out has woken." in the `hope` tone.
- A working look in `src/render/world/seal.ts`: a detected shut mystery wall gets a seam over its
  wall pieces, as a secret door gets its cracks, behind a look seam I-36KZS-6 can swap.

Expected files: `game-client/src/types/gameState.ts`, `src/scenes/revealTargets.test.ts`,
`src/ui/minimapMarks.ts` (+ test), `src/ui/loreCopy.ts` (+ test), `src/scenes/BarrowspireScene.ts`
(the wall-opened line and the bar's `shift` case; wherever the timed-open bar reads `target_kind`,
e.g. `chestReach.ts`), `src/render/world/seal.ts` (+ test). Hotspot: `BarrowspireScene.ts`.

## Acceptance Criteria

- [x] `mystery_wall` and `shift` are known kinds; an unknown kind still parses.
- [x] A detected shut mystery wall is a reveal target with its cells; an open one is not.
- [x] The minimap marks a detected shut one in the secret-door family, named on hover; none once open.
- [x] A `shift` timed interact shows the timed interact's progress bar for its duration.
- [x] A wall's `open` turning true raises its lore line once; the switch's flip raises the new `hope` line.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None (builds against FS-36KZS §F R33; end-to-end after I-36KZS-2)

## Spec Reference

FS-36KZS §F R33-R36; user stories 5, 9, 10, 13, 14.

## TDD Approach

- RED: `minimapMarks.test.ts`: a state with a detected shut `mystery_wall` barrier gives one secret-door mark named "Shifting wall"; with `open: true`, none.
- GREEN: the types, the marks, the bar case, the lines, the working look.
