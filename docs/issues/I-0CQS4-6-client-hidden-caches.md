---
id: I-0CQS4-6
status: done
implements: FS-0CQS4
blocked_by: [I-0CQS4-5]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 6: the client draws a hidden cache, E opens it, Far Hand aims at it, the reveal key outlines it"
---
Implements FS-0CQS4 §G (R39, R40, R44)

**Lane: AFK (game-client).** The wire is pinned in FS-0CQS4 (`containers[]` with `kind:
"hidden_cache"`, sent only once detected), so this is built against fixtures; I-0CQS4-1 is needed
only for a live run.

## What to Build

- `ContainerKind` gains `hidden_cache` (and `CONTAINER_KINDS`), so `placedKind` no longer reads it
  as a chest.
- Its look in its own module: the sack's sprite and `closed`/`open` frames, tinted `palette.wall`,
  scaled about 0.7, stood, sorted and occluded as a sack; the open frame is the looted hollow.
- E: it joins the nearest-in-reach container choice and the timed open's ring as a sack does; the
  container view opens on it. `aimInteractables` names a shut one as `chest`. The reveal key's list
  includes it (slice 5's container rule; pin with a test).
- No pickup notice of its own: FS-T60CR's lines cover the gold.

## Files expected

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/render/world/hiddenCache.ts` (new: look + drawn set) + test
- `game-client/src/scenes/aimInteractables.ts` (+ test), `game-client/src/scenes/chestReach.ts` if the
  reach lives there, `game-client/src/scenes/BarrowspireScene.ts`
- Not expected: any server file, new art or sheets

## Acceptance Criteria

- [ ] A `hidden_cache` container draws the sack's closed frame tinted and scaled; open, the open frame.
- [ ] E in reach starts its timed open; Far Hand's aim names it when shut; the reveal key outlines
      it while shut or holding items.
- [ ] The look is in its own module.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-0CQS4-5 (the reveal key's list and the shared scene wiring)

## Spec Reference

FS-0CQS4 §G R39, R40, R44; user stories 3, 8, 19; Edge States: a client from before this FS.

## TDD Approach

- RED: `placedKind({kind: "hidden_cache"})` is `hidden_cache`; the drawn set given a shut one shows
  the tinted closed frame.
- GREEN: the kind, the look module, then the reach and the aim.
