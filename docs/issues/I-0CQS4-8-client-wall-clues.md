---
id: I-0CQS4-8
status: done
implements: FS-0CQS4
blocked_by: [I-0CQS4-5]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 8: the client draws a wall clue, E reads it, and its lore line names the way"
---
Implements FS-0CQS4 §G (R42, R43)

**Lane: AFK (game-client).** The wire is pinned in FS-0CQS4 (`seal_pieces[]` with `kind:
"wall_clue"`; the interact reply `reason: "wall_clue"`, `target`, `toward {x, y}`), so this is built
against fixtures; I-0CQS4-3 is needed only for a live run.

## What to Build

- `SealPieceKind` gains `wall_clue`; `sealLooks.ts` gives it the mural's sprite scaled about 0.5 and
  tinted vellum; E reads it in reach as a shrine is read.
- The reply: `wall_clue` joins the handled reasons; a pure function names `toward` as the nearest of
  eight screen directions through the run's projection ("north" up on the screen), and picks the
  line by `target` (FS-0CQS4 §G R43's three lines; an unknown target reads the hidden room's), tone
  `waiting`, said as a lore line.
- The reveal key outlines it (slice 5's lore-piece rule; pin with a test).

## Files expected

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/render/world/sealLooks.ts` (+ test), `render/world/seal.ts` (reach)
- `game-client/src/ui/clueLines.ts` (new: direction naming + copy) + `clueLines.test.ts`, or
  `ui/sealLines.ts` if it fits there; `game-client/src/scenes/BarrowspireScene.ts` (the reply route)
- Not expected: any server file, new art

## Acceptance Criteria

- [ ] A `wall_clue` piece draws the mural's sprite scaled and tinted; E in reach sends `interact`.
- [ ] A reply `{reason: "wall_clue", target: "hidden_cache", toward}` says the hidden cache's line
      with the screen direction of `toward`; each target kind has its line; an unknown target reads
      the hidden room's.
- [ ] Each of the eight screen directions is named for a vector that projects onto it.
- [ ] The reveal key outlines a wall clue.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-0CQS4-5 (the reveal key's list)

## Spec Reference

FS-0CQS4 §G R42, R43 (and §D R20 for the reply); user stories 11-13; Edge States: a clue whose
target is found, no reliquary.

## TDD Approach

- RED: the world vector that projects to straight up on screen is named "north"; the line for
  `hidden_room` contains it.
- GREEN: the direction function, the copy, then the look and the reply route.
