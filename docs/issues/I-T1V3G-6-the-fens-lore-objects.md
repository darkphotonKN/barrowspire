---
id: I-T1V3G-6
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1, I-T1V3G-3, I-6J5F3-1]
labels: []
title: "FS-T1V3G slice 6: eleven lore objects tell how the fen took Hollowmere (game-service layout + game-client copy)"
---
Implements FS-T1V3G §D (R32, R34)

**Lane: agent (AFK).** Content on FS-6J5F3's lore-object mechanism; this slice adds no mechanism.

## What to Build

1. **Placement**: the eleven lore objects of R32 at their reserved points in `fen_map.go` (from
   slice 1), each with its key and prop look, through whatever FS-6J5F3 makes a lore object.
2. **Copy**: the eleven lines of R32, keyed `fen_*`, in the client's lore copy beside FS-6J5F3's
   other field lore.
3. **Props**: the signpost, Corran's post (`fence_post` + unlit `lamp_post` head), grave mounds,
   the tally board, spades in the water, old crowned stones, `drowned_saint`, the lectern (`tome`
   on `altar`), `fallen_bell`. A missing small prop (spades, crowned stones) is built in code in
   the `fen` group.

## Acceptance Criteria

- [ ] Eleven lore objects are in the Fen's state at their points, keys as R32; each is reachable on foot (flood fill from slice 1 extended).
- [ ] Clicking each in range shows its R32 line; out of range shows nothing (per FS-6J5F3).
- [ ] No spawn point stands within the lore clearance FS-6J5F3 sets.
- [ ] `make test` and `npm test`, lint, `npx tsc --noEmit`: no new failures.

## Files expected

- `game-server/game-service/internal/game/fen_map.go` + test (**hotspot**: slices 7, 9)
- the client lore copy file FS-6J5F3 names (e.g. `game-client/src/ui/loreCopy.ts`; **shared** with every zone's lore slice)
- `game-client/tools/bake/page/models/*`, `catalogue.js`, `public/art/*` (only if a new small prop is needed; **shared**)

## Blocked By

I-T1V3G-1, I-T1V3G-3 (the bell and saint props), and I-6J5F3-1 (FS-6J5F3 lore objects in fields).

## Spec Reference

FS-T1V3G §D R32, R34; stories 10, 11.
