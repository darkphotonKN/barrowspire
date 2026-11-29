---
id: I-0CQS4-7
status: done
implements: FS-0CQS4
blocked_by: [I-0CQS4-5]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 7: the client draws a detected secret shortcut's cracks and E searches it"
---
Implements FS-0CQS4 §G (R41)

**Lane: AFK (game-client).** The wire is pinned in FS-0CQS4 (`barriers[]` with `kind:
"secret_shortcut"`; the passage arrives in the floor map once open), so this is built against
fixtures; I-0CQS4-2 is needed only for a live run.

## What to Build

- `BarrierKind` gains `secret_shortcut` (and `BARRIER_KINDS`).
- `seal.ts`: a detected shut `secret_shortcut` draws the secret door's cracks (`cracksLook`) over
  the wall pieces at its cells, and joins E's in-reach list as a search target; an open one draws
  no cracks. Revealed ones join the minimap's revealed doors only if the secret door's rule already
  covers any revealed barrier (do not add a new minimap mark).
- Opening: nothing new; the re-sent floor map carries the passage, so walls, fog and the minimap
  redraw from it (pin with a fixture floor map that gains the region).
- The reveal key outlines a detected shut one (slice 5's barrier rule; pin with a test).

## Files expected

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/render/world/seal.ts` (+ `seal.test.ts`), `render/world/sealLooks.ts` only if the
  cracks look needs a kind entry
- `game-client/src/scenes/revealTargets.ts` (+ test) if slice 5's rule names `secret_door` only
- Not expected: any server file, new art

## Acceptance Criteria

- [ ] A detected shut `secret_shortcut` draws the cracks at its cells; E in reach sends `interact`
      with its id; once open no cracks draw.
- [ ] A floor map with the passage region redraws it as floor.
- [ ] The reveal key outlines a detected shut one, never an open one.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-0CQS4-5 (the reveal key's list)

## Spec Reference

FS-0CQS4 §G R41 (and §E R29-R30 for the wire); user stories 15, 16; Edge States: found from one
end, a reconnect.

## TDD Approach

- RED: the seal set given a detected shut `secret_shortcut` lists a crack decal per wall face in its cells.
- GREEN: the kind, then the crack and reach rules widened from `secret_door`.
