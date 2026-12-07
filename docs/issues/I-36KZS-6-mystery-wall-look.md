---
id: I-36KZS-6
status: done
implements: FS-36KZS
blocked_by: [I-36KZS-5]
labels: [ready-for-agent]
title: "FS-36KZS slice 6: the mystery wall's look: a seam in the wall theme, dust and cracks while worked, sinking on opening, and its gallery card (game-client art)"
---
Implements FS-36KZS §F (Requirement 37)

**Lane: agent (AFK).** Art, behind the renderer: it swaps the working look I-36KZS-5 ships and
never blocks the logic. Visual calls are the developer's (the owner's standing art rule), judged
on the gallery card and a screenshot; the final look may be picked with `/variants` in parallel.

## What to Build

- A look module of its own (e.g. `src/render/world/mysteryWall.ts`) handed a mystery wall's state
  and its wall pieces: nothing while undetected (it is rock, drawn as rock); once detected, a
  hairline seam over the section in the floor's wall theme; while the player works it (their own
  `timed_open` naming it with `shift`; a teammate's is not on the wire, FS-MQYEX R19), dust sifting and cracks spreading; on `open`, the section
  sinks into the floor in a short animation, then the re-sent floor map shows the chamber.
  Reduced motion: no dust, no sink.
- Swap `seal.ts`'s working seam for it through the look seam, touching no reveal, mark or bar
  logic.
- Dev gallery: a card showing the wall shut, detected, worked and opening; `families.ts` gains the
  family if it is a tracked one.

Expected files: new `game-client/src/render/world/mysteryWall.ts` (+ test);
`src/render/world/seal.ts` (the swap only); `src/scenes/BarrowspireScene.ts` (feeding it the
worked state, if the look cannot read it from what `seal.ts` gets); `src/dev/gallery/` (a card and
its registration, `families.ts` + test); palette names in `src/utils/canvasPalette.ts` if new ones
are needed (tokens only, ADR-0013).

## Acceptance Criteria

- [x] The look swaps without touching the reveal, the marks or the bar; their tests pass unchanged.
- [x] Undetected: nothing drawn; detected: the seam; worked: dust and cracks; opened: the sink then gone.
- [x] Reduced motion plays no dust and no sink.
- [x] The gallery card shows the four states.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-36KZS-5 (the working look and its seam)

## Spec Reference

FS-36KZS §F R37; user story 13, 28.

## TDD Approach

- RED: `mysteryWall.test.ts`: the look's state for a detected shut wall is `seam`, for a worked one `worked`, for an open one `sinking` then `gone`, and under reduced motion `gone` at once.
- GREEN: the state machine, then the drawing and the card.
