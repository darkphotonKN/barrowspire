---
id: I-J08ZC-8
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 8: copses, hedgerows and low hills past the Road's edge (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §D R22–R26 (Wayfarers' Road row of R25)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Draws stand-ins for any new sheet that is not baked yet; never waits on a bake issue.

## What to Build

Fill the Wayfarers' Road's edge kit in `render/world/edgeKits/road.ts`, the empty file I-J08ZC-4
seeded and already registered. Use the pieces in FS-J08ZC R25's Wayfarers' Road row: the sheet, the stand-in
where the sheet is new, weights, bands (`thicket` / `wild`), `low` and `flat` marks, clustering and
any `BARROW_HEX` tint (R26, ADR-0116). Only sheets in the Wayfarers' Road's loaded groups (`SCENE_ART`, plus
the resident `nature` and `forest`) or stand-ins for new ones.

Low hills are `wild_hill` with a stand-in cluster of `bush` and `rock` until I-J08ZC-2 lands.

## Acceptance Criteria

- [ ] The Wayfarers' Road's kit matches its R25 row. Every sheet is loaded for that world or is a new sheet
      with a loaded stand-in (test).
- [ ] The planner's property tests pass for the Wayfarers' Road with this kit: determinism, thicket
      coverage outside gate corridors, cap, `WILD_SHOWN_MAX`, and the south/east occlusion rule
      (R13) with stand-in frame sizes and with baked ones where they exist.
- [ ] With `wild_hill` unbaked, its entries draw their stand-in cluster.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/road.ts` + `road.test.ts` (this issue's alone)

## Blocked By

I-J08ZC-4 (the planner, the registry and the seeded kit file).

## Spec Reference

FS-J08ZC §D R22–R26 (Wayfarers' Road row); R13 for its south and east edges; User Stories 10, 13, 15.
